/**
 * Rich dark gradient palettes for participant cards and avatars.
 */

export const USER_CARD_PALETTES = [
  {
    id: 'midnight',
    cardBg: 'linear-gradient(145deg, #0F172A 0%, #1E3A8A 100%)',
    cardBorder: '#1E40AF',
    avatarBg: 'linear-gradient(135deg, #1D4ED8 0%, #3B82F6 100%)',
    avatarInk: '#F8FAFC',
  },
  {
    id: 'forest',
    cardBg: 'linear-gradient(145deg, #062822 0%, #065F46 100%)',
    cardBorder: '#047857',
    avatarBg: 'linear-gradient(135deg, #059669 0%, #10B981 100%)',
    avatarInk: '#F8FAFC',
  },
  {
    id: 'plum',
    cardBg: 'linear-gradient(145deg, #1E1035 0%, #5B21B6 100%)',
    cardBorder: '#6D28D9',
    avatarBg: 'linear-gradient(135deg, #6D28D9 0%, #8B5CF6 100%)',
    avatarInk: '#F8FAFC',
  },
  {
    id: 'crimson',
    cardBg: 'linear-gradient(145deg, #2A0A14 0%, #881337 100%)',
    cardBorder: '#9F1239',
    avatarBg: 'linear-gradient(135deg, #BE123C 0%, #F43F5E 100%)',
    avatarInk: '#F8FAFC',
  },
  {
    id: 'graphite',
    cardBg: 'linear-gradient(145deg, #111827 0%, #334155 100%)',
    cardBorder: '#475569',
    avatarBg: 'linear-gradient(135deg, #334155 0%, #64748B 100%)',
    avatarInk: '#F8FAFC',
  },
  {
    id: 'umber',
    cardBg: 'linear-gradient(145deg, #271307 0%, #7C2D12 100%)',
    cardBorder: '#9A3412',
    avatarBg: 'linear-gradient(135deg, #C2410C 0%, #EA580C 100%)',
    avatarInk: '#F8FAFC',
  },
]

function hashString(str) {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0
  }
  return hash
}

export function getUserCardPalette(seed = '', avoidIndex = -1) {
  const clean = String(seed || '').trim()
  let idx = clean ? hashString(clean) % USER_CARD_PALETTES.length : 0
  if (idx === avoidIndex) {
    idx = (idx + 1) % USER_CARD_PALETTES.length
  }
  return { ...USER_CARD_PALETTES[idx], index: idx }
}
