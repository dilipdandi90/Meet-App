import { useSyncExternalStore } from 'react'

export const EASE_SMOOTH = [0.22, 1, 0.36, 1]

export const SPRINGS = {
  card: { duration: 0.26, ease: EASE_SMOOTH },
  snappy: { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 },
  gentle: { duration: 0.26, ease: EASE_SMOOTH },
  drawer: { duration: 0.26, ease: EASE_SMOOTH },
  pop: { type: 'spring', stiffness: 460, damping: 30, mass: 0.65 },
}

const COMPACT_QUERY = '(max-width: 820px)'

function subscribeMedia(cb) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mql = window.matchMedia(COMPACT_QUERY)
  mql.addEventListener?.('change', cb)
  return () => mql.removeEventListener?.('change', cb)
}

function getCompactSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(COMPACT_QUERY).matches
}

export function useCompactDrawer() {
  return useSyncExternalStore(subscribeMedia, getCompactSnapshot, () => false)
}
