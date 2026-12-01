import type { BuiltInCategory, Category, CustomCategory, FacetId } from '../types'
import { BUILT_IN_CATEGORIES, CATEGORY_META } from '../data/defaults'

/** Colours offered for your own categories (on-brand, readable in light and dark). */
export const CATEGORY_COLORS = ['#38BDF8', '#14B8A6', '#22C55E', '#EAB308', '#F97316', '#EF4444', '#EC4899', '#64748B']

/** Sleep powers the morning sleep check and overnight hours, so it can't be removed. */
export const LOCKED_CATEGORIES: string[] = ['rest']

let custom: CustomCategory[] = []
let hidden: string[] = []

/** Called by the store on every render with the synced settings. */
export function setCategorySettings(list: CustomCategory[] | undefined, hide: string[] | undefined) {
  custom = list ?? []
  hidden = hide ?? []
}

const isBuiltIn = (id: string): id is BuiltInCategory => id in CATEGORY_META

/** Label + colour for any block category; a deleted custom one shows as "Other". */
export function categoryMeta(id: Category): { label: string; color: string } {
  if (isBuiltIn(id)) return CATEGORY_META[id]
  const c = custom.find((x) => x.id === id)
  return c ? { label: c.label, color: c.color } : { label: 'Other', color: '#94A3B8' }
}

/** Categories shown in the block picker: built-ins you kept, then yours. */
export function pickerCategories(): { id: Category; label: string; color: string; custom: boolean }[] {
  return [
    ...BUILT_IN_CATEGORIES.filter((id) => !hidden.includes(id)).map((id) => ({ id, ...CATEGORY_META[id], custom: false })),
    ...custom.map((c) => ({ id: c.id, label: c.label, color: c.color, custom: true })),
  ]
}

/** Life area a custom category's hours count toward, if you chose one. */
export const customFacet = (id: Category): FacetId | undefined => custom.find((c) => c.id === id)?.facet

export const isCustomCategory = (id: Category) => !isBuiltIn(id)
