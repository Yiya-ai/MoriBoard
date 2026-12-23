// CompactShapeActions and Tabler icon paths from Excalidraw 9743fa54 (MIT).
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { deleteFragment, duplicateElements, type PlaitBoard } from '@plait/core'
import { MoreOptionsButton } from '../packages/drawnix/src/components/toolbar/popup-toolbar/more-options-button'
import './tabletProperties.css'

const media = matchMedia('(pointer: coarse) and (min-width: 700px) and (min-height: 520px)')
function subscribe(notify: () => void) {
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
export function useTabletProperties() {
  return useSyncExternalStore(subscribe, () => media.matches)
}

type Props = {
  board: PlaitBoard
  drawing: boolean
  expanded: boolean
  setExpanded: (open: boolean) => void
  stroke: ReactNode
  fill: ReactNode
}

function icon(d:string, size=20) {
  return <svg aria-hidden="true" width="17" height="17" viewBox={'0 0 '+size+' '+size} fill="none"
    stroke="currentColor" strokeWidth={size/16} strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>
}

export function TabletProperties({board, drawing, expanded, setExpanded, stroke, fill}:Props) {
  useEffect(() => {
    if (!expanded) return
    function dismiss(e: PointerEvent) {
      // Drawnix renders arrow and layout popovers in a sibling portal.
      if (!(e.target instanceof Element) || e.target.closest('.ex-properties,.excalidraw-eye-dropper-backdrop,[data-floating-ui-portal]')) return
      setExpanded(false)
    }
    document.addEventListener('pointerdown',dismiss,true)
    return () => document.removeEventListener('pointerdown',dismiss,true)
  },[expanded,setExpanded])

  return <div role="toolbar" aria-label="快捷属性" aria-orientation="vertical" className="compact-shape-actions">
    {stroke && <div className="compact-stroke" onClick={()=>setExpanded(false)}>{stroke}</div>}
    {fill && <div className="compact-fill" onClick={()=>setExpanded(false)}>{fill}</div>}
    <button type="button" className="compact-action-button" aria-label="调整图形属性" aria-expanded={expanded}
      onClick={()=>setExpanded(!expanded)}>
      {icon('M14 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 6h8M16 6h4M8 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 12h2M10 12h10M17 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 18h11M19 18h1',24)}
    </button>
    {!drawing && <>
      <button type="button" className="compact-action-button" aria-label="复制副本" onClick={()=>duplicateElements(board)}>
        {icon('M14.375 6.458H8.958a2.5 2.5 0 0 0-2.5 2.5v5.417a2.5 2.5 0 0 0 2.5 2.5h5.417a2.5 2.5 0 0 0 2.5-2.5V8.958a2.5 2.5 0 0 0-2.5-2.5ZM11.667 3.125c.517 0 .986.21 1.325.55.34.338.55.807.55 1.325v1.458H8.333c-.485 0-.927.185-1.26.487-.343.312-.57.75-.609 1.24l-.005 5.357H5a1.87 1.87 0 0 1-1.326-.55 1.87 1.87 0 0 1-.549-1.325V5c0-.518.21-.987.55-1.326.338-.34.807-.549 1.325-.549h6.667Z')}
      </button>
      <button type="button" className="compact-action-button" aria-label="删除所选" onClick={()=>deleteFragment(board)}>
        {icon('M3.333 5.833h13.334M8.333 9.167v5M11.667 9.167v5M4.167 5.833l.833 10c0 .92.746 1.667 1.667 1.667h6.666c.92 0 1.667-.746 1.667-1.667l.833-10M7.5 5.833v-2.5c0-.46.373-.833.833-.833h3.334c.46 0 .833.373.833.833v2.5')}
      </button>
      <MoreOptionsButton board={board}/>
    </>}
  </div>
}
