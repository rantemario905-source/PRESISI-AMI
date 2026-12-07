import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ambilDeviceToken,
  hapusDeviceToken,
} from '../src/utils/deviceHelper.js'

const KUNCI_TOKEN = 'presisi_ami:device_token'
const KUNCI_COOKIE = 'presisi_ami_device_token'

/** Memalsukan window/document/location seperti peramban sungguhan. */
function pasangPeramban({ localStorageAktif = true, cookieAktif = true } = {}) {
  const simpanan = new Map()
  const cookieJar = new Map()

  const localStorage = {
    getItem: (kunci) => (simpanan.has(kunci) ? simpanan.get(kunci) : null),
    setItem: (kunci, nilai) => simpanan.set(kunci, String(nilai)),
    removeItem: (kunci) => simpanan.delete(kunci),
  }

  globalThis.window = localStorageAktif ? { localStorage } : {}
  globalThis.document = cookieAktif
    ? {
        get cookie() {
          return [...cookieJar]
            .map(([nama, nilai]) => `${nama}=${nilai}`)
            .join('; ')
        },
        set cookie(mentah) {
          const [pasangan, ...atribut] = mentah.split(';')
          const [nama, nilai = ''] = pasangan.split('=')
          const kedaluwarsa = atribut.some((a) => /max-age=0\b/.test(a.trim()))
          if (!nilai || kedaluwarsa) cookieJar.delete(nama.trim())
          else cookieJar.set(nama.trim(), nilai)
        },
      }
    : {}
  globalThis.location = { protocol: 'https:' }

  return { simpanan, cookieJar }
}

function bersihkanPeramban() {
  delete globalThis.window
  delete globalThis.document
  delete globalThis.location
}

test('dua penyimpanan kosong: token baru ditulis ke localStorage dan cookie', (t) => {
  const { simpanan, cookieJar } = pasangPeramban()
  t.after(bersihkanPeramban)

  const token = ambilDeviceToken()

  assert.match(token, /^[0-9a-f-]{36}$/)
  assert.equal(simpanan.get(KUNCI_TOKEN), token)
  assert.equal(cookieJar.get(KUNCI_COOKIE), token)
  assert.equal(ambilDeviceToken(), token)
})

test('localStorage dibersihkan: token dipulihkan dari cookie', (t) => {
  const { simpanan, cookieJar } = pasangPeramban()
  t.after(bersihkanPeramban)
  cookieJar.set(KUNCI_COOKIE, 'token-lama-yang-sudah-disetujui')

  const token = ambilDeviceToken()

  assert.equal(token, 'token-lama-yang-sudah-disetujui')
  assert.equal(simpanan.get(KUNCI_TOKEN), 'token-lama-yang-sudah-disetujui')
})

test('cookie hilang: localStorage dijadikan acuan dan cookie diisi ulang', (t) => {
  const { simpanan, cookieJar } = pasangPeramban()
  t.after(bersihkanPeramban)
  simpanan.set(KUNCI_TOKEN, 'token-lokal')

  const token = ambilDeviceToken()

  assert.equal(token, 'token-lokal')
  assert.equal(cookieJar.get(KUNCI_COOKIE), 'token-lokal')
})

test('localStorage dan cookie berbeda: localStorage menang dan cookie disamakan', (t) => {
  const { simpanan, cookieJar } = pasangPeramban()
  t.after(bersihkanPeramban)
  simpanan.set(KUNCI_TOKEN, 'token-baru')
  cookieJar.set(KUNCI_COOKIE, 'token-lama')

  const token = ambilDeviceToken()

  assert.equal(token, 'token-baru')
  assert.equal(cookieJar.get(KUNCI_COOKIE), 'token-baru')
})

test('localStorage diblokir: cookie menyimpan token secara permanen', (t) => {
  const { cookieJar } = pasangPeramban({ localStorageAktif: false })
  t.after(bersihkanPeramban)

  const pertama = ambilDeviceToken()
  const kedua = ambilDeviceToken()

  assert.equal(pertama, kedua)
  assert.equal(cookieJar.get(KUNCI_COOKIE), pertama)
})

test('hapusDeviceToken membersihkan localStorage dan cookie', (t) => {
  const { simpanan, cookieJar } = pasangPeramban()
  t.after(bersihkanPeramban)
  const token = ambilDeviceToken()

  hapusDeviceToken()

  assert.equal(simpanan.has(KUNCI_TOKEN), false)
  assert.equal(cookieJar.has(KUNCI_COOKIE), false)
  assert.notEqual(ambilDeviceToken(), token)
})

test('tanpa peramban sama sekali: tidak melempar dan token sesi stabil', (t) => {
  t.after(bersihkanPeramban)

  assert.doesNotThrow(() => ambilDeviceToken())
  assert.equal(ambilDeviceToken(), ambilDeviceToken())
})
