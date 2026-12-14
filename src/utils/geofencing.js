/**
 * ==========================================================================
 * Logika Geofencing & Proteksi Mock Location
 * --------------------------------------------------------------------------
 * 1. Haversine       → jarak akurat (meter) GPS pengguna vs RSUD AMI
 * 2. Mock Location   → tolak jika isMocked=true ATAU accuracy===0
 * 3. Radius 120 m    → tolak jika berada di luar radius rumah sakit, kecuali
 *                      pegawai yang diizinkan server (bebas_radius)
 *
 * Validasi ini adalah lapisan UX; validasi otoritatif (keamanan ketat)
 * dilakukan ulang di sisi server melalui RPC `submit_presensi`
 * (lihat supabase/schema.sql).
 * ==========================================================================
 */
import {
  RSUD_AMI,
  MAX_RADIUS_METERS,
  MAX_AKURASI_METERS,
} from '../config/constants.js'

/**
 * Menghitung jarak antara dua koordinat GPS memakai rumus Haversine.
 * @returns {number} jarak dalam METER
 */
export function haversineMeter(lat1, lng1, lat2, lng2) {
  const R = 6371000 // radius bumi dalam meter
  const toRad = (derajat) => (derajat * Math.PI) / 180

  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2

  return 2 * R * Math.asin(Math.sqrt(a))
}

/**
 * Memvalidasi posisi hasil Geolocation API terhadap aturan absensi.
 *
 * @param {GeolocationPosition} position - objek posisi dari browser
 * @param {{ abaikanRadius?: boolean }} [opsi] - `abaikanRadius` hanya untuk
 *   pegawai yang diizinkan absen dari luar area (flag server).
 * @returns {{
 *   valid: boolean,
 *   kode: 'VALID'|'VALID_LUAR_RADIUS'|'MOCK_LOCATION'|'AKURASI_TIDAK_SAH'|'AKURASI_BURUK'|'LUAR_RADIUS'|'LOKASI_TIDAK_SAH',
 *   pesan: string,
 *   jarak?: number,
 *   koordinat?: { lat: number, lng: number },
 *   akurasi?: number
 * }}
 */
export function periksaLokasi(position, opsi = {}) {
  const abaikanRadius = opsi?.abaikanRadius === true
  const coords = position?.coords

  if (!coords || typeof coords.latitude !== 'number' || typeof coords.longitude !== 'number') {
    return {
      valid: false,
      kode: 'LOKASI_TIDAK_SAH',
      pesan: 'Data lokasi dari perangkat tidak dapat dibaca. Pastikan layanan lokasi aktif lalu coba lagi.',
    }
  }

  const koordinat = { lat: coords.latitude, lng: coords.longitude }
  const akurasi = coords.accuracy

  // (a) Deteksi Fake GPS / Mock Location
  if (coords.isMocked === true || akurasi === 0) {
    return {
      valid: false,
      kode: 'MOCK_LOCATION',
      pesan: 'Terdeteksi menggunakan Fake GPS / Mock Location. Absensi dibatalkan.',
      koordinat,
      akurasi,
    }
  }

  if (akurasi === null || akurasi === undefined) {
    return {
      valid: false,
      kode: 'AKURASI_TIDAK_SAH',
      pesan: 'Perangkat tidak melaporkan akurasi GPS. Absensi tidak dapat diverifikasi.',
      koordinat,
    }
  }

  // Akurasi tidak wajar (mis. emulator) → tolak
  if (akurasi > MAX_AKURASI_METERS) {
    return {
      valid: false,
      kode: 'AKURASI_BURUK',
      pesan: `Akurasi GPS tidak wajar (${Math.round(akurasi)} m). Pindah ke ruang terbuka dan coba lagi.`,
      koordinat,
      akurasi,
    }
  }

  // (b) Cek radius 120 meter
  const jarak = haversineMeter(RSUD_AMI.lat, RSUD_AMI.lng, koordinat.lat, koordinat.lng)

  if (jarak > MAX_RADIUS_METERS) {
    if (abaikanRadius) {
      return {
        valid: true,
        kode: 'VALID_LUAR_RADIUS',
        pesan: `Lokasi di luar radius ${MAX_RADIUS_METERS} meter. Jarak ${Math.round(
          jarak,
        )} meter dari rumah sakit — absensi tetap diizinkan.`,
        jarak,
        koordinat,
        akurasi,
      }
    }

    return {
      valid: false,
      kode: 'LUAR_RADIUS',
      pesan: `Anda berada di luar radius ${MAX_RADIUS_METERS} meter dari RSUD AMI. Jarak Anda ${Math.round(
        jarak,
      )} meter, akurasi GPS ±${Math.round(akurasi)} m.`,
      jarak,
      koordinat,
      akurasi,
    }
  }

  // (c) Lolos seluruh validasi
  return {
    valid: true,
    kode: 'VALID',
    pesan: `Lokasi terverifikasi — berada ${Math.round(jarak)} meter dari pusat rumah sakit.`,
    jarak,
    koordinat,
    akurasi,
  }
}

const PESAN_GALAT_LOKASI = {
  1:
    'Akses lokasi diblokir browser. Klik ikon gembok/pengaturan di sebelah kiri address bar → ' +
    'Izin Lokasi → Izinkan, lalu muat ulang halaman. Pastikan juga layanan lokasi perangkat aktif.',
  2: 'Posisi perangkat tidak tersedia. Pastikan GPS/layanan lokasi aktif.',
  3: 'Waktu membaca lokasi habis. Berdiri di area terbuka lalu tekan absen lagi.',
}

/**
 * Urutan percobaan pembacaan lokasi. Percobaan kedua dan ketiga boleh memakai
 * titik berumur ≤ 60 detik agar absen tidak gagal hanya karena GPS perangkat
 * lambat memperoleh titik baru (parkiran beratap, malam hari, hemat baterai).
 */
const PERCOBAAN_LOKASI = [
  { timeout: 15000, maximumAge: 0 },
  { timeout: 10000, maximumAge: 60000 },
  { timeout: 10000, maximumAge: 60000 },
]

function bacaPosisi({ timeout, maximumAge }) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout,
      maximumAge,
    })
  })
}

/**
 * Meminta izin & membaca posisi GPS perangkat (dengan percobaan ulang).
 * @returns {Promise<GeolocationPosition>}
 */
export async function dapatkanLokasi() {
  if (!('geolocation' in navigator)) {
    throw new Error('Perangkat/browser ini tidak mendukung pembacaan lokasi.')
  }

  // Geolocation hanya berjalan di konteks aman (HTTPS / localhost / 127.0.0.1).
  // Membuka lewat IP jaringan (mis. http://192.168.1.5:5173) akan diblokir browser.
  if (!window.isSecureContext) {
    throw new Error(
      'Akses lokasi diblokir karena alamat tidak aman. Buka aplikasi melalui http://localhost:5173 ' +
        '(bukan alamat IP jaringan), atau gunakan HTTPS.',
    )
  }

  let galat = null
  for (const opsi of PERCOBAAN_LOKASI) {
    try {
      return await bacaPosisi(opsi)
    } catch (err) {
      galat = err
      // Izin ditolak tidak akan berubah bila diulang.
      if (err?.code === 1) break
    }
  }

  throw new Error(PESAN_GALAT_LOKASI[galat?.code] || 'Gagal membaca lokasi perangkat.')
}
