import { preferences } from './profile.ts'
// PenModeIcon and first-contact behavior adapted from Excalidraw 9743fa54 (MIT).
import { useEffect, useState } from 'react'
import { hasTouchInput } from '../packages/react-board/src/touch'

export function PenSwitch() {
  const [active, setActive] = useState(() => preferences.getItem('mori-pen-only') === '1')
  const [touched, setTouched] = useState(false)
  useEffect(()=>{
    if(!hasTouchInput())return
    function sync() {
      setActive(preferences.getItem('mori-pen-only') === '1')
      setTouched(true)
    }
    window.addEventListener('mori-input-change',sync)
    return ()=>window.removeEventListener('mori-input-change',sync)
  },[])
  if (!hasTouchInput()) return null
  return (
    <button
      className="pen-switch"
      title={active ? '双指平移或捏合，轻点允许手指书写' : '轻点开启仅用笔绘制，双指移动画布'}
      aria-label="仅用笔绘制"
      data-tip="仅用笔绘制"
      aria-pressed={active}
      onClick={() => {
        preferences.setItem('mori-pen-only', active ? '0' : '1')
        window.dispatchEvent(new Event('mori-input-change'))
      }}
    >
      <svg
        width="21"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 17v-12c0 -1.121 -.879 -2 -2 -2s-2 .879 -2 2v12l2 2l2 -2z M16 7h4 M18 19h-13a2 2 0 1 1 0 -4h4a2 2 0 1 0 0 -4h-3" />
      </svg>
      {touched && (
        <span role="status" key={String(active)}>
          {active ? '用笔书写 · 双指拖动或捏合' : '手指和笔均可绘制'}
        </span>
      )}
    </button>
  )
}
