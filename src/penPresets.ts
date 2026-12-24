import { normalizeDynamics, type BrushDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics.ts'
import { isNib, nibLabel, type InkPattern } from '../packages/drawnix/src/plugins/freehand/nibs.ts'
import { normalizeTip, type PenEngine, type Tip } from '../packages/drawnix/src/plugins/freehand/tip.ts'

export type PenStyle = {
  engine: PenEngine
  strokeColor?: string
  strokeWidth: number
  opacity: number
  fill: string
  variable: boolean
  straight: boolean
  pattern: InkPattern
  dynamics: BrushDynamics
  tip: Tip
  quick: boolean
}
export type Favorite = PenStyle & {name:string}

export const favoritesKey = 'mori-favorite-pens-v1'
export const penLabel = (pen:PenEngine)=>isNib(pen) ? nibLabel(pen) : pen==='classic' ? 'Drawnix 经典' : 'Excalidraw'
const color=(c:unknown):c is string=>typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c)

export function parseFavorites(raw:string|null):Favorite[] {
  if(!raw) return []
  let saved:unknown
  try { saved=JSON.parse(raw) } catch { return [] }
  if(!Array.isArray(saved))return []
  const result:Favorite[]=[]
  for(const value of saved){
    if(!value || typeof value!=='object')continue
    const {name,engine,strokeWidth,strokeColor,opacity,fill,pattern,variable,straight,quick}=value
    const tip=normalizeTip(value.tip)
    if(!tip || typeof name!=='string' || !name.trim() || name.length>32 || result.some(p=>p.name===name))continue
    if(!isNib(engine) && engine!=='classic' && engine!=='excalidraw')continue
    if(!Number.isFinite(strokeWidth) || strokeWidth<1 || strokeWidth>24 ||
       !Number.isFinite(opacity) || opacity<0 || opacity>100 ||
       (strokeColor!==undefined && !color(strokeColor)) || (fill!=='transparent' && !color(fill)))continue
    result.push({
      name,engine,strokeWidth,strokeColor,opacity,fill,tip,quick:quick!==false,
      variable:variable===true,straight:engine==='highlighter' && straight===true,
      pattern:engine==='ballpoint' && (pattern==='dotted' || pattern==='dashed') ? pattern : 'solid',
      dynamics:normalizeDynamics(engine==='classic',value.dynamics),
    })
  }
  return result
}
export function readFavorites(){
  try { return parseFavorites(localStorage.getItem(favoritesKey)) } catch { return [] }
}
