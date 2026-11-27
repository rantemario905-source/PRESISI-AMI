/**
 * Memantau media query agar hanya satu tata letak yang dibuat.
 *
 * Halaman yang merender tata letak HP dan desktop sekaligus menggandakan
 * pekerjaan React untuk bagian yang sebenarnya tidak terlihat. Dengan hook ini
 * tata letak yang tidak berlaku tidak pernah dibuat sama sekali.
 */
import { useCallback, useSyncExternalStore } from 'react'

/**
 * Berlangganan perubahan media query.
 *
 * `MediaQueryList.addEventListener` baru ada sejak Safari 14; HP lama hanya
 * punya `addListener`. Tanpa cadangan ini halaman gagal dirender (layar putih)
 * di peramban tersebut.
 */
export function berlanggananMedia(media, ubah) {
  if (typeof media?.addEventListener === 'function') {
    media.addEventListener('change', ubah)
    return () => media.removeEventListener('change', ubah)
  }
  if (typeof media?.addListener === 'function') {
    media.addListener(ubah)
    return () => media.removeListener(ubah)
  }
  return () => {}
}

export function cocokMedia(query) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia(query).matches
}

export function berlanggananQuery(query, ubah) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  return berlanggananMedia(window.matchMedia(query), ubah)
}

export function useMediaQuery(query) {
  const berlangganan = useCallback((ubah) => berlanggananQuery(query, ubah), [query])
  const baca = useCallback(() => cocokMedia(query), [query])
  return useSyncExternalStore(berlangganan, baca, () => false)
}
