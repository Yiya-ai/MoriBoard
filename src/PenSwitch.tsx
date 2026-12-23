// PenModeIcon and first-contact behavior adapted from Excalidraw 9743fa54 (MIT).
import { useEffect, useState } from 'react'

export function PenSwitch() {
  const [active, setActive] = useState(() => localStorage.getItem('mori-pen-only') === '1')
  const [touched, setTouched] = useState(false)
  useEffect(()=>{
    if(!navigator.maxTouchPoints)return
    function firstPen(e:PointerEvent) {
      if(e.pointerType!=='pen'||!(e.target as Element)?.closest?.('.board-host-svg')||
        localStorage.getItem('mori-pen-only')!==null)return
      localStorage.setItem('mori-pen-only','1')
      setActive(true)
      setTouched(true)
      window.dispatchEvent(new Event('mori-input-change'))
    }
    window.addEventListener('pointerdown',firstPen,true)
    return ()=>window.removeEventListener('pointerdown',firstPen,true)
  },[])
  if (!navigator.maxTouchPoints) return null
  return (
    <button
      className="pen-switch"
      title="仅用笔绘制"
      aria-label="仅用笔绘制"
      data-tip="仅用笔绘制"
      aria-pressed={active}
      onClick={() => {
        localStorage.setItem('mori-pen-only', active ? '0' : '1')
        window.dispatchEvent(new Event('mori-input-change'))
        setActive(!active)
        setTouched(true)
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
          {active ? '仅用笔绘制 · 单指平移' : '手指和笔均可绘制'}
        </span>
      )}
    </button>
  )
}
