import { useState } from 'react'
import type { LifeArea } from '../types'
import { AREA_COLORS } from '../lib/areas'
import { Sheet } from './ui'

export function AreaDialog({ area, isNew, onSave, onRemove, onClose }: { area: LifeArea; isNew?: boolean; onSave: (v: { label: string; color: string }) => void; onRemove: () => void; onClose: () => void }) {
  const [label, setLabel] = useState(area.label)
  const [color, setColor] = useState(area.color)
  return (
    <Sheet label={isNew ? 'Add an area' : 'Edit area'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (label.trim()) onSave({ label: label.trim(), color })
        }}
      >
        <h2>{isNew ? 'Add an area' : 'Edit area'}</h2>
        <label>Name<input required maxLength={24} value={label} onChange={(e) => setLabel(e.target.value)} autoFocus={isNew} /></label>
        <div role="radiogroup" aria-label="Colour" className="colors">
          {AREA_COLORS.map((c) => (
            <label key={c.name} style={{ '--c': c.light, '--cd': c.dark } as React.CSSProperties}>
              <input type="radio" name="colour" aria-label={c.name} checked={color.toLowerCase() === c.light} onChange={() => setColor(c.light)} />
              <span />
            </label>
          ))}
        </div>
        {!isNew && <p className="hint">If you remove it, its blocks count as everything else from today. Earlier days stay as they were.</p>}
        <div className="actions">
          <button className="btn">Save</button>
          {!isNew && <button type="button" className="btn quiet" onClick={onRemove}>Remove</button>}
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  )
}
