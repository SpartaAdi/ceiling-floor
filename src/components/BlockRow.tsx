import type { AppData, Block } from '../types'
import { areaOf, blockLen, endMin } from '../../supabase/functions/_shared/rules.ts'
import { clockLabel, detailText, dur } from '../lib/format'
import { colorVars, useSwipe } from './ui'

interface Props {
  data: AppData
  block: Block
  onOpen: () => void
  /** Only for days you can mark */
  mark?: { status?: 'completed' | 'missed'; minutes?: number; set: (minutes: number | null | undefined, swiped?: boolean) => void }
  /** Minutes since midnight when this is the current block */
  now?: number
}

/** One block. Tap the circle for done, tap the name for more; on a phone swipe right for done, left for missed. */
export function BlockRow({ data, block, onOpen, mark, now }: Props) {
  const len = blockLen(block)
  const status = mark?.status
  const swipe = useSwipe((dir) => mark?.set(dir === 'right' ? len : null, true), true)
  const part = status === 'completed' && mark?.minutes !== undefined ? `${dur(mark.minutes)} of ${dur(len)}` : dur(len)
  const note = now !== undefined && !status ? `Now, ${dur(endMin(block) - now)} left` : [status === 'missed' ? 'Missed' : part, detailText(block.details)].filter(Boolean).join(', ')
  return (
    <li className={`block ${status ?? ''} ${now !== undefined ? 'now' : ''}`}>
      <div {...(mark ? swipe.props : {})} style={swipe.dx ? { transform: `translateX(${swipe.dx}px)`, transition: 'none' } : undefined}>
        <time>{clockLabel(block.start)}</time>
        <i className="bar" style={colorVars(data, areaOf(data.settings, block.category))} />
        <button type="button" className="text" aria-label={`${block.title}, ${note}`} onClick={onOpen}>
          <b>{block.title}</b>
          <span>{note}</span>
        </button>
        {mark && (
          <button type="button" className="tick" aria-label={`${block.title} done`} aria-pressed={status === 'completed'} onClick={() => mark.set(status ? undefined : len)}>
            <i>{status === 'completed' ? '✓' : status === 'missed' ? '✕' : ''}</i>
          </button>
        )}
      </div>
    </li>
  )
}
