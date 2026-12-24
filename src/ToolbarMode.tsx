import { preferences } from './profile.ts'
import { createContext, useSyncExternalStore } from 'react'
import './workspaceTools.css'

const key = 'mori-toolbar-mode'
const changed = 'mori-toolbar-change'
function subscribe(refresh:()=>void) {
  window.addEventListener(changed,refresh)
  window.addEventListener('storage',refresh)
  return ()=>{
    window.removeEventListener(changed,refresh)
    window.removeEventListener('storage',refresh)
  }
}
export function useSimpleToolbar() {
  return useSyncExternalStore(subscribe,()=>preferences.getItem(key)==='simple')
}

export const customizeToolbar='mori-customize-toolbar'
export function ToolbarMode({onCustomize}:{onCustomize?:()=>void}) {
  const simple=useSimpleToolbar()
  return <div className="mori-modes" role="group" aria-label="工具栏模式">
    <button type="button" className="edit-toolbar" aria-label="自定义工具栏" onClick={()=>{
      onCustomize?.()
      window.dispatchEvent(new Event(customizeToolbar))
    }}>自定义工具栏</button>
    <div>
      {(['simple','full'] as const).map(mode=>{
        const label=mode==='simple'?'精简':'完整'
        return <button type="button" aria-label={label+'工具栏'} key={mode}
          aria-pressed={(mode==='simple')===simple}
          onClick={()=>{
            preferences.setItem(key,mode)
            window.dispatchEvent(new Event(changed))
          }}>{label}</button>
      })}
    </div>
  </div>
}

export const WorkspaceTools = createContext<{
  find:()=>void
  minimap:boolean
  toggleMap:()=>void
  laser:boolean
  toggleLaser:()=>void
  hints:boolean
  toggleHints:()=>void
} | null>(null)
