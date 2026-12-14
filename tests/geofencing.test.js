import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RSUD_AMI, MAX_RADIUS_METERS } from '../src/config/constants.js'
import { haversineMeter, periksaLokasi, dapatkanLokasi } from '../src/utils/geofencing.js'

function posisi(lat, lng, akurasi = 10) {
  return { coords: { latitude: lat, longitude: lng, accuracy: akurasi } }
}

test('haversineMeter menghitung jarak dasar', () => {
  assert.equal(
    haversineMeter(RSUD_AMI.lat, RSUD_AMI.lng, RSUD_AMI.lat, RSUD_AMI.lng),
    0,
  )
  const jarak = haversineMeter(RSUD_AMI.lat, RSUD_AMI.lng, RSUD_AMI.lat + 0.001, RSUD_AMI.lng)
  assert.ok(jarak > 110 && jarak < 112)
})

test('periksaLokasi menerima posisi di pusat rumah sakit', () => {
  const hasil = periksaLokasi(posisi(RSUD_AMI.lat, RSUD_AMI.lng))
  assert.equal(hasil.valid, true)
  assert.equal(hasil.kode, 'VALID')
  assert.ok(hasil.jarak < 1)
})

test('periksaLokasi menolak lokasi di luar radius 120 meter', () => {
  const hasil = periksaLokasi(posisi(RSUD_AMI.lat + 0.0011, RSUD_AMI.lng))
  assert.equal(hasil.valid, false)
  assert.equal(hasil.kode, 'LUAR_RADIUS')
})

test('periksaLokasi menerima lokasi ±95 meter (kasus kantor belakang)', () => {
  const hasil = periksaLokasi(posisi(RSUD_AMI.lat + 0.00085, RSUD_AMI.lng))
  assert.equal(hasil.valid, true)
  assert.equal(hasil.kode, 'VALID')
  assert.ok(hasil.jarak > 90 && hasil.jarak < 100)
})

test('batas 120 meter: 119 m diterima, 121 m ditolak', () => {
  // 1 derajat lintang ≈ 111.195 m pada R=6371000.
  const perLat = (meter) => meter / 111194.9
  const dalam = periksaLokasi(posisi(RSUD_AMI.lat + perLat(119), RSUD_AMI.lng))
  const luar = periksaLokasi(posisi(RSUD_AMI.lat + perLat(121), RSUD_AMI.lng))
  assert.equal(dalam.kode, 'VALID')
  assert.ok(dalam.jarak > 118 && dalam.jarak < 120)
  assert.equal(luar.kode, 'LUAR_RADIUS')
  assert.ok(luar.jarak > 120 && luar.jarak < 122)
})

test('periksaLokasi mengizinkan luar radius untuk pegawai dengan pengecualian', () => {
  const hasil = periksaLokasi(posisi(RSUD_AMI.lat + 0.002, RSUD_AMI.lng), {
    abaikanRadius: true,
  })
  assert.equal(hasil.valid, true)
  assert.equal(hasil.kode, 'VALID_LUAR_RADIUS')
  assert.ok(hasil.jarak > 120)
})

test('pengecualian radius tidak mematikan deteksi Fake GPS', () => {
  assert.equal(
    periksaLokasi(
      { coords: { ...posisi(RSUD_AMI.lat + 0.001, RSUD_AMI.lng).coords, isMocked: true } },
      { abaikanRadius: true },
    ).kode,
    'MOCK_LOCATION',
  )
  assert.equal(
    periksaLokasi(posisi(RSUD_AMI.lat + 0.001, RSUD_AMI.lng, 60), {
      abaikanRadius: true,
    }).kode,
    'AKURASI_BURUK',
  )
})

test('periksaLokasi menolak Fake GPS dan akurasi tidak wajar', () => {
  assert.equal(
    periksaLokasi({ coords: { ...posisi(RSUD_AMI.lat, RSUD_AMI.lng).coords, isMocked: true } }).kode,
    'MOCK_LOCATION',
  )
  assert.equal(periksaLokasi(posisi(RSUD_AMI.lat, RSUD_AMI.lng, 0)).kode, 'MOCK_LOCATION')
  assert.equal(periksaLokasi(posisi(RSUD_AMI.lat, RSUD_AMI.lng, 60)).kode, 'AKURASI_BURUK')
  assert.equal(periksaLokasi(posisi(RSUD_AMI.lat, RSUD_AMI.lng, null)).kode, 'AKURASI_TIDAK_SAH')
})

test('periksaLokasi menolak data lokasi yang tidak lengkap', () => {
  assert.equal(periksaLokasi(null).kode, 'LOKASI_TIDAK_SAH')
  assert.equal(periksaLokasi({ coords: { latitude: 'x', longitude: 1 } }).kode, 'LOKASI_TIDAK_SAH')
})

test('radius klien dan server sama-sama 120 meter', () => {
  assert.equal(MAX_RADIUS_METERS, 120)

  const baca = (p) => readFileSync(new URL(`../supabase/${p}`, import.meta.url), 'utf8')
  const migrasi = baca('migrations/44_radius_120_meter.sql')
  const schema = baca('schema.sql')

  const awalMigrasi = migrasi.indexOf('create or replace function public.submit_presensi(')
  assert.ok(awalMigrasi >= 0, 'submit_presensi tidak ditemukan di migrasi 44')
  assert.match(migrasi.slice(awalMigrasi), /v_jarak > 120/)
  assert.doesNotMatch(migrasi.slice(awalMigrasi), /v_jarak > 80|v_jarak > 200/)

  const akhirSchema = schema.lastIndexOf('create or replace function public.submit_presensi(')
  assert.ok(akhirSchema >= 0, 'submit_presensi tidak ditemukan di schema.sql')
  assert.match(schema.slice(akhirSchema), /v_jarak > 120/)
  assert.doesNotMatch(schema.slice(akhirSchema), /v_jarak > 80|v_jarak > 50|v_jarak > 200/)
})

test('dapatkanLokasi mengulang pembacaan GPS sebelum menyerah', async () => {
  const simpan = (nama) => Object.getOwnPropertyDescriptor(globalThis, nama)
  const asliNavigator = simpan('navigator')
  const asliWindow = simpan('window')
  let panggilan = 0

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      geolocation: {
        getCurrentPosition(sukses, gagal) {
          panggilan += 1
          if (panggilan < 3) gagal({ code: 3 })
          else sukses({ coords: { latitude: -0.23, longitude: 117.41, accuracy: 10 } })
        },
      },
    },
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { isSecureContext: true },
  })

  try {
    const hasil = await dapatkanLokasi()
    assert.equal(panggilan, 3)
    assert.equal(hasil.coords.latitude, -0.23)
  } finally {
    kembalikan('navigator', asliNavigator)
    kembalikan('window', asliWindow)
  }

  function kembalikan(nama, deskriptor) {
    if (deskriptor) Object.defineProperty(globalThis, nama, deskriptor)
    else delete globalThis[nama]
  }
})

test('dapatkanLokasi tidak mengulang bila izin lokasi ditolak', async () => {
  const asliNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const asliWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let panggilan = 0

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      geolocation: {
        getCurrentPosition(_sukses, gagal) {
          panggilan += 1
          gagal({ code: 1 })
        },
      },
    },
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { isSecureContext: true },
  })

  try {
    await assert.rejects(dapatkanLokasi(), /diblokir browser/i)
    assert.equal(panggilan, 1)
  } finally {
    if (asliNavigator) Object.defineProperty(globalThis, 'navigator', asliNavigator)
    else delete globalThis.navigator
    if (asliWindow) Object.defineProperty(globalThis, 'window', asliWindow)
    else delete globalThis.window
  }
})
