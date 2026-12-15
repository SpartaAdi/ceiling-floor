/** Block details are a short to-do list: one per line, or separated by dots. */
export const DETAILS_MAX = 240

export function detailItems(details?: string | null): string[] {
  return (details ?? '')
    .split(/\n|•/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** One line for rows and banners: "Outline • Draft intro" */
export const detailLine = (details?: string | null) => detailItems(details).join(' • ')
