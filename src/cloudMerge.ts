import type {Space,Paper} from './scene'
import type {exportCollections} from './Assets'
import {favoritesKey,mergePens,parseFavorites} from './penPresets.ts'
import {type Settings} from './profile.ts'
import {uid} from './uid.ts'

export type CloudPaper=Omit<Paper,'source'> & {original?:{kind:string;data:string}}
export type Snapshot=Omit<Space,'boards'> & {
  boards:CloudPaper[]
  collections:Awaited<ReturnType<typeof exportCollections>>
  settings:Settings
}
export const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
function choose<T>(base:T,local:T,remote:T){
  return equal(local,base)?remote:local
}
function index<T extends {id:string}>(items:T[]){
  return new Map(items.map(item=>[item.id,item]))
}
// Local navigation and timestamps must not be mistaken for conflicting edits.
function content(row:unknown){
  if(!row || typeof row!=='object')return row
  const {viewport:_v,updated:_u,modified:_m,...rest}=row as Partial<Paper>&{modified?:number}
  return rest
}
export function reconcile(base:Snapshot|undefined,local:Snapshot,remote:Snapshot){
  let conflicts=0
  function rows<T extends {id:string}>(prior:T[],ours:T[],theirs:T[],copy:(row:T)=>T){
    const a=index(prior),b=index(ours),c=index(theirs)
    const result:T[]=[]
    for(const id of new Set([...b.keys(),...c.keys()])){
      const old=a.get(id),here=b.get(id),there=c.get(id)
      const match=(x?:T,y?:T)=>equal(content(x),content(y))
      const keep=match(here,there)?here:match(here,old)?there:match(there,old)?here:here??there
      if(keep)result.push(keep)
      if(here && there && !match(here,there) && !match(old,here) && !match(old,there)){
        result.push(copy(there))
        conflicts++
      }
    }
    return result
  }
  const fork=<T extends {id:string;title:string}>(row:T)=>({...row,id:uid(),title:row.title+'（冲突副本）'})
  const boards=rows(base?.boards??[],local.boards,remote.boards,fork)
  // Two devices may independently remove the other's last remaining board.
  if(!boards.length)boards.push(local.boards[0])
  const ids=new Set(boards.map(b=>b.id))
  const notes=rows(base?.notes??[],local.notes,remote.notes,fork)
    .map(note=>ids.has(note.boardId)?note:{...note,boardId:''})
  const settings:Settings={}
  for(const key of new Set([...Object.keys(local.settings),...Object.keys(remote.settings)])){
    if(key===favoritesKey){
      const pens=mergePens(parseFavorites(base?.settings[key]??null),parseFavorites(local.settings[key]),parseFavorites(remote.settings[key]))
      settings[key]=JSON.stringify(pens)
    }else{
      const value=choose(base?.settings[key],local.settings[key],remote.settings[key])
      if(value!==undefined)settings[key]=value
    }
  }
  const favorites=rows(base?.collections.favorites??[],local.collections.favorites,remote.collections.favorites,
    item=>({...item,id:uid()}))
  const slides=(s:Snapshot|undefined,id:string)=>s?.collections.frames.find(f=>f.boardId===id)?.slides??[]
  const frames=boards.map(({id})=>({boardId:id,slides:rows(slides(base,id),slides(local,id),slides(remote,id),
    item=>({...item,id:uid()}))})).filter(group=>group.slides.length)
  const merged:Snapshot={
    version:1,boards,notes,collections:{favorites,frames},settings,
    grid:choose(base?.grid,local.grid,remote.grid)??false,
    current:ids.has(local.current)?local.current:boards[0].id,
  }
  return {merged,conflicts}
}

// Preserve independent viewport, tab, and board ordering on each device.
export function equivalent(a:Snapshot,b:Snapshot){
  const sorted=<T extends {id:string}>(list:T[])=>list.slice().sort((x,y)=>x.id.localeCompare(y.id)).map(content)
  const comparable=(s:Snapshot)=>({
    grid:s.grid,boards:sorted(s.boards),notes:sorted(s.notes),
    settings:Object.keys(s.settings).sort().map(k=>[k,s.settings[k]]),
    favorites:sorted(s.collections.favorites),
    frames:s.collections.frames.slice().sort((x,y)=>x.boardId.localeCompare(y.boardId)),
  })
  return equal(comparable(a),comparable(b))
}
