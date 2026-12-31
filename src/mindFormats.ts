import { readMindManager, readXmind, writeXmind, type Topic } from './xmind.ts'
import { freeMind, opml, plainLabel, readMapXml } from './mindXml.ts'
import { uid } from './uid.ts'

export const mapExtensions = ['xmind','mm','opml','mmap','smm','km','json','md','markdown','txt'] as const
export type MapExtension = typeof mapExtensions[number]
export type MapOutput = Exclude<MapExtension,'markdown'|'mmap'>
export const mapOutputs: Record<MapOutput,string> = {
  xmind:'XMind', mm:'FreeMind / Freeplane', opml:'OPML 大纲', md:'Markdown',
  txt:'缩进文本', smm:'思绪', km:'百度脑图', json:'Mind Elixir',
}

export function mapExtension(filename:string) {
  const ext=filename.split('.').pop()?.toLowerCase()
  return mapExtensions.find(name=>name===ext)
}

function quota() {
  let count=0
  return (depth:number)=>{
    if (++count>5000 || depth>64) throw Error('最多支持 5000 个主题和 64 层导图')
  }
}
const obj=(value:unknown):value is Record<string,unknown>=>
  !!value && typeof value==='object' && !Array.isArray(value)

export function isMapJSON(data:unknown) {
  if (!obj(data)) return false
  const root=obj(data.root)?data.root:data
  return obj(data.nodeData) || (obj(root.data) && typeof root.data.text==='string')
}

export function jsonTopics(data:unknown):Topic[] {
  if (!obj(data) || !isMapJSON(data)) throw Error('无法识别思绪、百度脑图或 Mind Elixir 的主题树')
  const elixir=obj(data.nodeData)
  const check=quota()
  function read(node:unknown,depth:number):Topic {
    check(depth)
    if (!obj(node)) throw Error('导图主题格式有误')
    const fields=elixir?node:node.data
    if (!obj(fields)) throw Error('缺少主题内容')
    const title=elixir?fields.topic:fields.text
    const children=node.children ?? []
    if (typeof title!=='string' || !Array.isArray(children)) throw Error('导图标题或子主题格式有误')
    const note=fields.note
    const priority=fields.priority
    const done=fields.done ?? (fields.progress===9 ? true : fields.progress===1 ? false : undefined)
    // Import a rich label as plain text. No markup is inserted into the board.
    return {
      title:fields.richText===true ? plainLabel(title) : title,
      children:children.map(child=>read(child,depth+1)),
      ...(typeof note==='string' && note && {note}),
      ...(typeof priority==='number' && [1,2,3].includes(priority) && {priority}),
      ...(typeof done==='boolean' && {done}),
      ...((fields.expand===false || fields.expandState==='collapse' || fields.expanded===false) && {collapsed:true}),
    }
  }
  return [read(elixir?data.nodeData:data.root??data,1)]
}

// Each heading starts a section. Indentation within that section controls list depth.
export function parseOutline(text:string,markdown=true):Topic[] {
  const roots:Topic[]=[]
  const headings:{level:number;item:Topic}[]=[]
  const list:{indent:number;item:Topic}[]=[]
  const check=quota()
  let fence=''
  for (const line of text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)) {
    if (!line.trim()) continue
    if (markdown) {
      const marker=line.trim().match(/^(```|~~~)/)?.[1]
      if (marker) { if (!fence || fence===marker) fence=fence?'':marker; continue }
      if (fence || /^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) continue
    }
    const heading=markdown ? line.match(/^ {0,3}(#{1,6})\s+(.+)/) : null
    const indent=line.match(/^\s*/)![0].replace(/\t/g,'  ').length
    let title=heading?heading[2]:line.trim()
    if (heading) {
      list.length=0
      while (headings.length && headings[headings.length-1].level>=heading[1].length) headings.pop()
    } else {
      while (list.length && list[list.length-1].indent>=indent) list.pop()
      if (markdown) title=title.replace(/^(?:[-+*]|\d+[.)])\s+/,'')
    }
    const task=markdown && title.match(/^\[([ xX])\]\s+(.+)/)
    if (task) title=task[2]
    check(headings.length+list.length+1)
    const item:Topic={title:title.trim(),children:[],...(task && {done:task[1]!==' '})}
    const parent=list[list.length-1]?.item ?? headings[headings.length-1]?.item
    const siblings = parent?.children ?? roots
    siblings.push(item)
    if (heading) headings.push({level:heading[1].length,item})
    else list.push({indent,item})
  }
  if (!roots.length) throw Error('请提供有内容的标题、列表或缩进大纲')
  return roots
}

export async function readMap(file: File, ext: MapExtension):Promise<Topic[]> {
  if (ext==='xmind') return readXmind(file)
  if (ext==='mmap') return readMindManager(file)
  if (file.size>8*1024*1024) throw Error('导图内容请控制在 8 MB 内')
  const source=await file.text()
  if (ext==='opml' || ext==='mm') return readMapXml(source,ext)
  if (ext==='md' || ext==='markdown' || ext==='txt') return parseOutline(source,ext!=='txt')
  return jsonTopics(JSON.parse(source))
}

function jsonMap(root:Topic,kind:'smm'|'km'|'json') {
  function encode(t:Topic):object {
    const children=t.children.map(encode)
    const details={note:t.note,priority:t.priority,done:t.done}
    if (kind==='json') return {id:uid(),topic:t.title,expanded:!t.collapsed,...details,children}
    const style=kind==='km' ? {expandState:t.collapsed?'collapse':'expand',
      progress:t.done===undefined?undefined:t.done?9:1} : {expand:!t.collapsed}
    return {data:{text:t.title,...details,...style},children}
  }
  const node=encode(root)
  return JSON.stringify(kind==='json'?{nodeData:node,direction:2}
    :kind==='km'?{root:node,template:'default',theme:'fresh-blue'}:node,null,2)
}

export function asOutline(roots:Topic[],markdown:boolean,depth=0):string {
  return roots.map(t=>{
    const prefix=markdown ? (depth?'  '.repeat(depth-1)+'- ':'# ') : '\t'.repeat(depth)
    const task=markdown && t.done!==undefined ? (t.done?'[x] ':'[ ] ') : ''
    return prefix+task+(t.title.replace(/[\r\n]+/g,' ').trim() || '未命名主题')+
      (t.children.length?'\n'+asOutline(t.children,markdown,depth+1):'')
  }).join('\n')
}

export function exportMap(kind:MapOutput,roots:Topic[],title:string) {
  if (!roots.length) throw Error('当前画布没有可导出的思维导图')
  if (kind==='xmind') return writeXmind(roots)
  const root=roots.length===1 ? roots[0] : {title,children:roots}
  const check=quota()
  const walk=(t:Topic,depth:number)=>{check(depth);t.children.forEach(item=>walk(item,depth+1))}
  if (kind==='opml' || kind==='md' || kind==='txt') roots.forEach(item=>walk(item,1))
  else walk(root,1)
  const output=kind==='opml' ? opml(roots,title)
    : kind==='md' || kind==='txt' ? asOutline(roots,kind==='md')
    : kind==='mm' ? freeMind(root) : jsonMap(root,kind)
  if (new Blob([output]).size>8*1024*1024) throw Error('导出文件超过 8 MB，请选择单张导图或减少内容')
  return output
}
