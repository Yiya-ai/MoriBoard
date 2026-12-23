import type { Topic } from './xmind.ts'

// Keep imported HTML inert, including embedded images and external links.
export function plainLabel(text:string) {
  return text.replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi,'\n').replace(/<[^>]+>/g,'')
    .replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
    .replace(/&#39;/g,"'").replace(/&amp;/g,'&').replace(/\n$/,'')
}

export function topicMarkers(ids: string[]): Partial<Topic> {
  const priority = ids.find(id => /^priority-[123]$/.test(id))
  const done = ids.includes('task-done')
  return {
    ...(priority && { priority: Number(priority.slice(-1)) }),
    ...((done || ids.includes('task-start')) && { done }),
  }
}

const children = (el: Element | undefined, name: string) =>
  el ? Array.from(el.children).filter(e=>e.localName===name) : []
const child = (el: Element | undefined, name: string) => children(el,name)[0]
function plain(el?: Element) {
  if (!el) return ''
  const paragraphs = Array.from(el.getElementsByTagNameNS('*','p'))
  return paragraphs.length ? paragraphs.map(p=>p.textContent).join('\n') : el.textContent || ''
}

// Treat markup as text only. Never load linked submaps, attachments or remote resources.
export function readMapXml(source: string, kind:'opml'|'mm'|'xmind'|'mmap'): Topic[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('请使用不包含 DTD 或实体声明的导图')
  const doc = new DOMParser().parseFromString(source,'application/xml')
  const root = doc.documentElement
  if (!root || doc.getElementsByTagNameNS('*','parsererror').length) throw Error('导图 XML 格式有误')
  let count=0
  const floating:Topic[]=[]
  function read(el:Element,depth:number):Topic {
    if (++count>5000 || depth>64) throw Error('最多支持 5000 个主题和 64 层导图')
    const nested=(node:Element)=>read(node,depth+1)
    const attrs = (key:string)=>el.getAttribute(key) ?? ''
    let title='', note='', collapsed=false, childrenList:Topic[]=[]
    let extra:Partial<Topic>={}
    if (kind==='mm') {
      const rich = children(el,'richcontent')
      title=attrs('TEXT') || plain(rich.find(e=>e.getAttribute('TYPE')==='NODE'))
      note=plain(rich.find(e=>e.getAttribute('TYPE')==='NOTE'))
      collapsed=attrs('FOLDED')==='true'
      const icons=children(el,'icon').map(e=>e.getAttribute('BUILTIN'))
      const priority=icons.find(i=>i && /^full-[1-3]$/.test(i))
      if(priority) extra.priority=Number(priority.slice(-1))
      if(icons.includes('button_ok') || icons.includes('unchecked')) extra.done=icons.includes('button_ok')
      childrenList=children(el,'node').map(nested)
    } else if (kind==='opml') {
      title=attrs('text') || attrs('title')
      note=attrs('_note') || attrs('note')
      collapsed=attrs('_collapsed')==='true'
      if (/^[1-3]$/.test(attrs('_priority'))) extra.priority=Number(attrs('_priority'))
      if (['true','false'].includes(attrs('_completed'))) extra.done=attrs('_completed')==='true'
      childrenList=children(el,'outline').map(nested)
    } else if (kind==='mmap') {
      title=child(el,'Text')?.getAttribute('PlainText') || plain(child(el,'Text'))
      const notes=child(el,'NotesGroup')
      note=plain(child(notes,'NotesXhtmlData'))
      childrenList=children(child(el,'SubTopics'),'Topic').map(nested)
    } else {
      title=plain(child(el,'title'))
      const notes=child(el,'notes')
      note=plain(child(notes,'plain')) || plain(child(notes,'html'))
      collapsed=attrs('branch')==='folded'
      extra=topicMarkers(children(child(el,'marker-refs'),'marker-ref').map(m=>m.getAttribute('marker-id')||''))
      for (const list of children(child(el,'children'),'topics')) {
        const type=list.getAttribute('type')
        if (!type || type==='attached') childrenList.push(...children(list,'topic').map(nested))
        if (type==='detached') floating.push(...children(list,'topic').map(nested))
      }
    }
    return {title,children:childrenList,...extra,...(note && {note}),...(collapsed && {collapsed:true})}
  }
  const roots=kind==='mm' && root.localName==='map' ? children(root,'node')
    : kind==='opml' && root.localName==='opml' ? children(child(root,'body'),'outline')
    : kind==='xmind' ? children(root,'sheet').flatMap(sheet=>children(sheet,'topic'))
    : kind==='mmap' ? Array.from(doc.getElementsByTagNameNS('*','OneTopic')).flatMap(group=>children(group,'Topic'))
    : []
  if (!roots.length) throw Error('没有找到可导入的导图主题')
  return [...roots.map(el=>read(el,1)),...floating]
}

const xml = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/\n/g,'&#10;').replace(/\r/g,'&#13;').replace(/\t/g,'&#9;')
const header='<?xml version="1.0" encoding="UTF-8"?>\n'

export function opml(roots:Topic[],title:string) {
  function outline(t:Topic):string {
    const props = [
      'text="'+xml(t.title)+'"', t.note && '_note="'+xml(t.note)+'"',
      t.priority && '_priority="'+t.priority+'"', t.done!==undefined && '_completed="'+t.done+'"',
      t.collapsed && '_collapsed="true"',
    ].filter(Boolean).join(' ')
    return '<outline '+props+'>'+t.children.map(outline).join('')+'</outline>'
  }
  return header+'<opml version="2.0"><head><title>'+xml(title)+'</title></head><body>'+
    roots.map(outline).join('')+'</body></opml>'
}

export function freeMind(root:Topic) {
  let i=0
  function node(t:Topic):string {
    const flags=(t.collapsed?' FOLDED="true"':'')
    const icons=[t.priority && 'full-'+t.priority,t.done!==undefined && (t.done?'button_ok':'unchecked')]
      .filter(Boolean).map(icon=>'<icon BUILTIN="'+icon+'"/>').join('')
    const note=t.note?'<richcontent TYPE="NOTE"><html><body><p>'+xml(t.note)+'</p></body></html></richcontent>':''
    return '<node ID="ID_'+(++i)+'" TEXT="'+xml(t.title)+'"'+flags+'>'+icons+note+t.children.map(node).join('')+'</node>'
  }
  return header+'<map version="1.0.1">'+node(root)+'</map>'
}
