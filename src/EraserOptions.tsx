import { useState } from 'react'
import { eraseMode, setEraseMode } from '../packages/drawnix/src/plugins/freehand/erase-mode'
import './eraserOptions.css'

export function EraseScope({erasing,activate,tablet=false}:{erasing:boolean;activate:()=>void;tablet?:boolean}) {
  const [objects, setObjects] = useState(eraseMode)
  return <div role="group" aria-label="橡皮擦范围" className={tablet?'tablet-erase-options':'eraser-options'}>
    {['仅笔迹','对象'].map((label,i)=><button key={label} type="button" aria-pressed={erasing && objects===!!i}
      title={i?'擦除笔迹、图形、连线和图片，按住 Alt 划回可取消标记':'只擦除经过的笔迹，其他图形保持不变'}
      onClick={()=>{setEraseMode(!!i);setObjects(!!i);activate()}}>
      {tablet && <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 14 14 4a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-8 8H8l-4-4Z M9 9l8 6"/>
        <path d={i?'M16 19h5v-5':'M2 21q3-3 5 0t5 0'}/>
      </svg>}
      {label}</button>)}
  </div>
}
