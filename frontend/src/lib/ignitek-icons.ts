/**
 * Ignitek / Devicon assets copied from:
 * C:\Projetos\Icones-site-ignitek\icons
 *
 * Add new entries here and copy the SVG into public/icons/ignitek/.
 */
export const IGNITEK_ICONS = {
  dashboard: '/icons/ignitek/dashboard.svg',
  xroad: '/icons/ignitek/niis-brand.svg',
  xroadDark: '/icons/ignitek/niis-white.svg',
  sign: '/icons/ignitek/sign.svg',
  certificates: '/icons/ignitek/certificates.svg',
  downloads: '/icons/ignitek/downloads.svg',
  audit: '/icons/ignitek/audit.svg',
  themeLight: '/icons/ignitek/theme-light.svg',
  themeDark: '/icons/ignitek/theme-dark.svg',
} as const;

export type IgnitekIconName = keyof typeof IGNITEK_ICONS;
