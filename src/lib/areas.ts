import type { AppData, LifeArea } from '../types'

/** Up to this many areas can have a floor and a ceiling. */
export const MAX_AREAS = 5

/** Checked for colour-blind separation; names always sit beside them. */
export const AREA_COLORS = [
  { name: 'Blue', light: '#3b74e6', dark: '#7aa5ff' },
  { name: 'Green', light: '#0c8f72', dark: '#7fe0c8' },
  { name: 'Yellow', light: '#b98500', dark: '#ffd15c' },
  { name: 'Purple', light: '#8a55d7', dark: '#c4a5ff' },
  { name: 'Rose', light: '#c4467c', dark: '#ff9fc4' },
]
export const REST_COLOR = { light: '#5b6b65', dark: '#b9c4bf' }

/** An area's colour on a white page, and on the dark panel or in dark mode. */
export const areaColor = (hex: string): { light: string; dark: string } => {
  const c = AREA_COLORS.find((x) => x.light.toLowerCase() === hex.toLowerCase())
  return c ? { light: c.light, dark: c.dark } : { light: hex, dark: `color-mix(in oklab, ${hex} 55%, white)` }
}

export const areaList = (data: AppData): LifeArea[] => (data.settings.lifeAreas ?? []).filter((a) => !a.hidden)

export const areaById = (data: AppData, id: string | null) => (data.settings.lifeAreas ?? []).find((a) => a.id === id)

export const areaLabel = (data: AppData, id: string | null) => areaById(data, id)?.label ?? 'Everything else'

/** What a block stores when you pick an area for it. */
export const categoryFor = (data: AppData, id: string | null) => areaById(data, id)?.categories[0] ?? 'other'
