import type { Block } from '../types'
import type { firstClash } from '../lib/now'

/** Two blocks at the same time: nothing moves until you say so. */
export function ClashBar({ clash, hidden, onPush }: { clash: ReturnType<typeof firstClash>; hidden: boolean; onPush: (moved: Block[], message: string) => void }) {
  if (!clash) return null
  const n = clash.moved.length
  return (
    // While you slide it keeps its place, so the page does not get shorter
    <div className="clash-bar" style={hidden ? { visibility: 'hidden' } : undefined}>
      <p>{clash.second.title} overlaps {clash.first.title}</p>
      {n > 0 && <button type="button" className="btn" onClick={() => onPush(clash.moved, `${n} ${n === 1 ? 'block' : 'blocks'} moved later`)}>Push the rest later</button>}
    </div>
  )
}
