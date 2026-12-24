import { useSyncExternalStore } from 'react'
import { preferences } from './profile'
import { Icon } from './icons'
import './paperStyles.css'

const key = 'mori-paper-style-v1'
const styles = [
  ['paper-plain', '空白'],
  ['dotted', '点阵'],
  ['squared', '方格'],
  ['ruled', '横线'],
] as const
type Style = typeof styles[number][0]

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh)
  window.addEventListener(key, refresh)
  return () => {
    window.removeEventListener('storage', refresh)
    window.removeEventListener(key, refresh)
  }
}

// Keep the workspace grid flag so older boards and the shortcut still work.
// Blank temporarily hides the pattern, preserving the last visible choice.
function pattern() {
  const saved = preferences.getItem(key)
  return saved === 'squared' || saved === 'ruled' ? saved : 'dotted'
}
export function usePaperStyle(grid: boolean): Style {
  const style = useSyncExternalStore(subscribe, pattern)
  return grid ? style : 'paper-plain'
}

export function PaperStyles({value, onSelect}: {value: Style; onSelect: (grid: boolean) => void}) {
  return <div className="paper-options" role="group" aria-label="画布底纹">
    {styles.map(([id, label]) => (
      <button key={id} aria-pressed={id === value} onClick={() => {
        if (id !== 'paper-plain') {
          preferences.setItem(key, id)
          window.dispatchEvent(new Event(key))
        }
        onSelect(id !== 'paper-plain')
      }}>
        <span aria-hidden className={'paper-sample ' + id} />
        {label}
        {id === value && <Icon name="check" size={15} />}
      </button>
    ))}
  </div>
}
