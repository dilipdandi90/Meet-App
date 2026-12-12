/**
 * Stealth tab camouflage (tab title + dynamic SVG favicon) and work decoy presets.
 * Ensures browser tabs look like normal everyday work tabs.
 */

export const STEALTH_PRESETS = [
  {
    id: 'sheets',
    label: 'Spreadsheet',
    title: 'Q4 Budget & Planning - Sheets',
    decoyKind: 'spreadsheet',
    iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="6" fill="#0f9d58"/>
      <rect x="7" y="8" width="18" height="16" rx="2" fill="none" stroke="#fff" stroke-width="2"/>
      <line x1="7" y1="14" x2="25" y2="14" stroke="#fff" stroke-width="1.8"/>
      <line x1="7" y1="19" x2="25" y2="19" stroke="#fff" stroke-width="1.8"/>
      <line x1="14" y1="8" x2="14" y2="24" stroke="#fff" stroke-width="1.8"/>
    </svg>`,
  },
  {
    id: 'docs',
    label: 'Project Notes',
    title: 'Weekly Team Notes - Docs',
    decoyKind: 'doc',
    iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="6" fill="#2563eb"/>
      <line x1="8" y1="10" x2="24" y2="10" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="8" y1="16" x2="24" y2="16" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="8" y1="22" x2="18" y2="22" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'tasks',
    label: 'Task Board',
    title: 'Q4 Tasks & Roadmap',
    decoyKind: 'doc',
    iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="6" fill="#18181b"/>
      <polyline points="9,16 14,21 23,11" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'cinema',
    label: 'Normal (Velvet)',
    title: 'Velvet · Private Watch Room',
    decoyKind: 'spreadsheet',
    iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
      <rect width="32" height="32" rx="8" fill="#18121e"/>
      <path d="M12 10 L23 16 L12 22 Z" fill="#f43f5e"/>
    </svg>`,
  },
]

export function applyTabDisguise(presetId, customTitle = '') {
  const preset = STEALTH_PRESETS.find((p) => p.id === presetId) || STEALTH_PRESETS[0]
  const finalTitle = customTitle.trim() || preset.title
  document.title = finalTitle

  const encoded = encodeURIComponent(preset.iconSvg.replace(/\s+/g, ' ').trim())
  const dataUri = `data:image/svg+xml,${encoded}`

  let link = document.querySelector("link[rel~='icon']")
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  link.type = 'image/svg+xml'
  link.href = dataUri
}
