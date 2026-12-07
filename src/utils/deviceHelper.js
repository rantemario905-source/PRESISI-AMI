/**
 * ==========================================================================
 * Device Binding — Penguncian Perangkat Pegawai
 * --------------------------------------------------------------------------
 * Menghasilkan `device_token` unik (UUID) yang disimpan di dua tempat pada
 * origin yang sama: `localStorage` (utama) dan cookie (cadangan). Token ini
 * mengikat satu akun ke satu perangkat: akun tidak dapat diabsenkan dari
 * perangkat lain karena token tersebut tidak terdaftar / belum disetujui
 * Admin IT di database.
 *
 * Cadangan cookie menutup kasus `localStorage` dibersihkan browser (data
 * situs, mode hemat, pembersih cache) yang sebelumnya membuat token baru
 * sehingga perangkat yang sah terbaca sebagai perangkat asing.
 *
 * Kebijakan: 1 pegawai = 1 perangkat aktif (disetujui Admin IT).
 * ==========================================================================
 */

const KUNCI_TOKEN = 'presisi_ami:device_token'
// Cookie tidak boleh memuat titik dua, jadi nama kuncinya dibedakan.
const KUNCI_COOKIE = 'presisi_ami_device_token'
const UMUR_COOKIE = 63072000 // 2 tahun (detik)

/** Token cadangan bila localStorage dan cookie sama-sama tidak tersedia */
let tokenSesi = null

/** Fallback bila crypto.randomUUID tidak tersedia (browser lama) */
function buatUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function bacaLokal() {
  try {
    return window.localStorage.getItem(KUNCI_TOKEN) || null
  } catch {
    return null
  }
}

function tulisLokal(token) {
  try {
    window.localStorage.setItem(KUNCI_TOKEN, token)
    return true
  } catch {
    // localStorage diblokir (mode privat) → andalkan cookie.
    return false
  }
}

function bacaCookie() {
  try {
    const cocok = document.cookie.match(
      new RegExp(`(?:^|; )${KUNCI_COOKIE}=([^;]*)`),
    )
    return cocok ? decodeURIComponent(cocok[1]) : null
  } catch {
    return null
  }
}

function tulisCookie(token) {
  try {
    // `Secure` hanya di HTTPS agar cookie tetap tersimpan saat pengembangan
    // di localhost (HTTP).
    const aman =
      typeof location !== 'undefined' && location.protocol === 'https:'
        ? '; Secure'
        : ''
    document.cookie = `${KUNCI_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${UMUR_COOKIE}; SameSite=Lax${aman}`
    return bacaCookie() === token
  } catch {
    return false
  }
}

function hapusCookie() {
  try {
    document.cookie = `${KUNCI_COOKIE}=; path=/; max-age=0; SameSite=Lax`
  } catch {
    /* abaikan */
  }
}

/**
 * Mengambil device_token; dipulihkan dari cookie bila localStorage kosong.
 * Token baru hanya dibuat bila localStorage dan cookie sama-sama kosong.
 * @returns {string} device_token (UUID)
 */
export function ambilDeviceToken() {
  const diLokal = bacaLokal()
  if (diLokal) {
    if (bacaCookie() !== diLokal) tulisCookie(diLokal)
    return diLokal
  }

  const diCookie = bacaCookie()
  if (diCookie) {
    tulisLokal(diCookie)
    return diCookie
  }

  const token = buatUuid()
  const tersimpanLokal = tulisLokal(token)
  const tersimpanCookie = tulisCookie(token)
  if (!tersimpanLokal && !tersimpanCookie) {
    // Keduanya diblokir: token hanya berlaku selama sesi berjalan.
    if (!tokenSesi) tokenSesi = buatUuid()
    return tokenSesi
  }
  return token
}

/**
 * Ringkasan identitas perangkat (untuk pencatatan admin).
 * @returns {string} maksimal 250 karakter
 */
export function infoPerangkat() {
  try {
    const ua = navigator.userAgent
    return ua.length > 250 ? `${ua.slice(0, 247)}...` : ua
  } catch {
    return 'Tidak diketahui'
  }
}

/**
 * Menghapus token perangkat dari perangkat ini (hanya untuk keperluan
 * debug/perbaikan mandiri; penguncian resmi tetap melalui Admin IT).
 * Kedua salinan dihapus agar token lama tidak hidup lagi dari cookie.
 */
export function hapusDeviceToken() {
  try {
    window.localStorage.removeItem(KUNCI_TOKEN)
  } catch {
    /* abaikan */
  }
  hapusCookie()
  tokenSesi = null
}
