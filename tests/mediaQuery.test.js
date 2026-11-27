import test from 'node:test'
import assert from 'node:assert/strict'
import {
  berlanggananMedia,
  cocokMedia,
  berlanggananQuery,
} from '../src/hooks/useMediaQuery.js'

test('berlanggananMedia memakai addEventListener bila tersedia', () => {
  const dipanggil = []
  const media = {
    addEventListener: (jenis) => dipanggil.push(`tambah:${jenis}`),
    removeEventListener: (jenis) => dipanggil.push(`hapus:${jenis}`),
  }
  const lepas = berlanggananMedia(media, () => {})
  lepas()
  assert.deepEqual(dipanggil, ['tambah:change', 'hapus:change'])
})

test('berlanggananMedia memakai addListener pada peramban lama', () => {
  const dipanggil = []
  const media = {
    addListener: (ubah) => dipanggil.push(['tambah', typeof ubah]),
    removeListener: (ubah) => dipanggil.push(['hapus', typeof ubah]),
  }
  const lepas = berlanggananMedia(media, () => {})
  lepas()
  assert.deepEqual(dipanggil, [
    ['tambah', 'function'],
    ['hapus', 'function'],
  ])
})

test('berlanggananMedia tidak melempar bila tidak ada API apa pun', () => {
  assert.doesNotThrow(() => berlanggananMedia(undefined, () => {})())
  assert.doesNotThrow(() => berlanggananMedia({}, () => {})())
})

test('cocokMedia aman di luar browser dan tanpa matchMedia', () => {
  assert.equal(cocokMedia('(min-width: 768px)'), false)
  const lama = globalThis.window
  globalThis.window = {}
  try {
    assert.equal(cocokMedia('(min-width: 768px)'), false)
  } finally {
    globalThis.window = lama
  }
})

test('cocokMedia membaca hasil matchMedia', () => {
  const lama = globalThis.window
  globalThis.window = { matchMedia: () => ({ matches: true }) }
  try {
    assert.equal(cocokMedia('(min-width: 768px)'), true)
  } finally {
    globalThis.window = lama
  }
})

test('berlanggananQuery aman tanpa matchMedia', () => {
  assert.doesNotThrow(() => berlanggananQuery('(min-width: 768px)', () => {})())
})
