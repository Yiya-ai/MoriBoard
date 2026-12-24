import { preferences } from './profile.ts'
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
  try { return parseFavorites(preferences.getItem(favoritesKey)) } catch { return [] }
}

const maxPens=128
export const fileLimit=88*1024

export function presetFile(items:Favorite[]){
  if(items.length>maxPens)throw new Error('一次最多同步或导出 128 支常用笔')
  return JSON.stringify({format:'MoriBoard.pens',version:1,pens:items})
}

export function importPresets(raw:string):Favorite[]{
  const file=JSON.parse(raw)
  if(file?.format!=='MoriBoard.pens' || file.version!==1 || !Array.isArray(file.pens) ||
    file.pens.length>maxPens || new Blob([raw]).size>fileLimit)throw new Error('不支持的常用笔文件')
  const items=parseFavorites(JSON.stringify(file.pens))
  if(items.length!==file.pens.length || file.pens.some((p:Favorite)=>
    p.name.trim()!==p.name || Array.from(p.name).some(c=>c.charCodeAt(0)<32) ||
    !['solid','dotted','dashed'].includes(p.pattern) ||
    [p.quick,p.variable,p.straight].some(v=>typeof v!=='boolean') ||
    [p.dynamics?.streamline,p.dynamics?.thinning,p.dynamics?.smoothing].some(n=>!Number.isFinite(n)||n<0||n>1)
  ))throw new Error('常用笔文件含无效或重复的预设')
  return items
}

export function samePens(a:Favorite[],b:Favorite[]){
  return JSON.stringify(a)===JSON.stringify(b)
}

// Compare each named pen with the last shared version. An unchanged side
// accepts a deletion. Simultaneous edits retain both styles under unique names.
export function mergePens(base:Favorite[],local:Favorite[],remote:Favorite[]){
  const byName=(items:Favorite[])=>new Map(items.map(p=>[p.name,p]))
  const before=byName(base), here=byName(local), there=byName(remote)
  const common=(names:Map<string,Favorite>)=>Array.from(names.keys()).filter(n=>before.has(n)&&here.has(n)&&there.has(n))
  const original=JSON.stringify(common(before))
  const remoteMoved=JSON.stringify(common(there))!==original && JSON.stringify(common(here))===original
  const names=remoteMoved || samePens(local,base)
    ? new Set([...Array.from(here.keys()).filter(n=>!before.has(n)),...there.keys(),...here.keys()])
    : new Set([...here.keys(),...there.keys()])
  const chosen:Favorite[]=[]
  const copies:Favorite[]=[]
  for(const name of names){
    const prev=before.get(name),a=here.get(name),b=there.get(name)
    const equal=(x?:Favorite,y?:Favorite)=>JSON.stringify(x)===JSON.stringify(y)
    const keep=equal(a,prev) ? b : equal(b,prev) ? a : a??b
    if(keep)chosen.push(keep)
    if(a && b && !equal(a,b) && !equal(a,prev) && !equal(b,prev))copies.push(b)
  }
  for(const p of copies){
    for(let n=2;;n++){
      const suffix=' ('+n+')'
      const name=p.name.slice(0,32-suffix.length).replace(/[\ud800-\udbff]$/,'')+suffix
      const copy={...p,name}
      const prior=chosen.find(item=>item.name===name)
      if(!prior){chosen.push(copy);break}
      if(samePens([prior],[copy]))break
    }
  }
  return chosen
}
