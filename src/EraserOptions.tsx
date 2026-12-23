import { useState } from 'react'
import { eraseMode, setEraseMode } from '../packages/drawnix/src/plugins/freehand/erase-mode'
import './eraserOptions.css'

export function EraserOptions() {
  const [objects, setObjects] = useState(eraseMode)
  return <div role="group" aria-label="橡皮擦范围" className="eraser-options plait-board-attached">
    {['仅笔迹','对象'].map((label,i)=><button key={label} type="button" aria-pressed={objects===!!i}
      title={i?'擦除笔迹、图形、连线和图片，按住 Alt 划回可取消标记':'只擦除经过的笔迹，其他图形保持不变'}
      onClick={()=>{setEraseMode(!!i);setObjects(!!i)}}>{label}</button>)}
  </div>
}
