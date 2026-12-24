import {dbName} from './profile'
import localforage from 'localforage'
import { originalBlob, savePapers } from './originals'
import { initial, type Space, type Paper, page, uid, buildMind } from './scene'
import { fromExcalidraw } from './excalidraw'
import type { Topic } from './xmind'
import { isMapJSON, jsonTopics, mapExtension, mapExtensions, readMap, type MapExtension } from './mindFormats'
import { validateSpace, validateElements } from './validate'
import { importCollections } from './Assets'
import { isValidDrawnixData } from '../packages/drawnix/src/data/json'

export const workspaceDB=(id?:string)=>localforage.createInstance({ name: dbName(id), storeName: 'workspace' })
const db=workspaceDB()
export function loadStored() {
  return db.getItem<Space>('workspace-v1')
}
export function load() {
  return loadStored().then((value) => value ?? initial())
}
export function store(space: Space) {
  return savePapers(space.boards,boards=>db.setItem('workspace-v1',{...space,boards}))
}
export function download(name: string, data: string | Blob) {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data
  const link = document.createElement('a')
  link.download = name.replace(/[\\/:*?"<>|]/g, '-')
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
// Keep opaque originals out of the editor and collaboration payload. IndexedDB
// stores Blob handles, so ordinary autosaves need no binary-to-text conversion.
const maxBackup = 64 * 1024 * 1024
function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}
export async function portableBackup(space: Space, collections: unknown) {
  const boards = space.boards.map(({ source: _source, ...paper }) => paper)
  const base = { ...space, boards, collections }
  const size = new Blob([JSON.stringify(base)]).size
  if (size > maxBackup) throw Error('工作空间超过 64 MB，请按画布与笔记分别导出')
  const originals: { id: string; kind: string; data: string }[] = []
  const files = space.boards.filter((b) => b.source)
  if (!files.length) return { data: JSON.stringify(base), omitted: false }
  const total=files.reduce((len,b)=>{
    const data=b.source!.blob
    return len+Math.ceil((data instanceof Blob ? data.size : data.byteLength)/3)*4+320
  },size)
  if (total > maxBackup)
    return { data: JSON.stringify(base), omitted: true }
  for (const b of files)
    originals.push({ id: b.id, kind: b.source!.kind, data: await encode(originalBlob(b.source!.blob)) })
  return { data: JSON.stringify({ ...base, originals }), omitted: false }
}
export function originalsOf(raw: unknown, ids: Map<string, string>) {
  const result = new Map<string, Paper['source']>()
  if (raw === undefined) return result
  const invalid = () => new Error('备份中的原始文件无效')
  if (!Array.isArray(raw) || raw.length > ids.size) throw invalid()
  for (const file of raw) {
    if (
      !file ||
      !ids.has(file.id) ||
      result.has(file.id) ||
      ![...mapExtensions, 'excalidraw'].includes(file.kind) ||
      typeof file.data !== 'string' ||
      !file.data
    )
      throw invalid()
    try {
      const binary = atob(file.data)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
      result.set(file.id, { kind: file.kind, blob: new Blob([bytes]) })
    } catch {
      throw invalid()
    }
  }
  return result
}
export function mapElements(roots:Topic[]) {
  let y=0
  const height=(t:Topic):number=>Math.max(65,t.children.reduce((sum,child)=>sum+height(child),0))
  const elements=roots.map(root=>{
    const size=height(root)
    const node=buildMind(root,[0,y+size/2])
    y+=size+120
    return node
  })
  validateElements(elements)
  return elements
}

export async function importFile(file: File, space: Space): Promise<[Space, string]> {
  const title = file.name.replace(/\.[^.]+$/, '') || '导入的画布'
  const add = (paper: Paper): Space => ({ ...space, current: paper.id, boards: [paper, ...space.boards] })
  if (file.size > 64 * 1024 * 1024) throw Error('请选择小于 64 MB 的文件')
  if (/\.(md|markdown)$/i.test(file.name)) {
    if (file.size > 1024 * 1024) throw Error('Markdown 文件请控制在 1 MB 内')
    const body = await file.text()
    const note = { id: uid(), title, body, modified: Date.now(), boardId: space.current }
    return [{ ...space, notes: [note, ...space.notes] }, '已将 Markdown 导入知识库']
  }
  const mapPaper = (roots:Topic[],kind:MapExtension):[Space,string] => [
    add({ ...page(title,mapElements(roots)), source:{kind,blob:file} }),
    kind==='xmind'?'已导入 XMind 主题和层级，样式与附件保留在原文件中':'已在新画布导入可编辑思维导图',
  ]
  const ext=mapExtension(file.name)
  if (ext && ext!=='json') return mapPaper(await readMap(file,ext),ext)
  if (/\.excalidraw$/i.test(file.name) && file.size > 32 * 1024 * 1024)
    throw Error('Excalidraw 文件请控制在 32 MB 以内')
  const data = JSON.parse(await file.text())
  if (data?.type === 'excalidraw') {
    const { children, skipped, flattened } = fromExcalidraw(data)
    validateElements(children)
    return [
      add({ ...page(title, children), source: { kind: 'excalidraw', blob: file } }),
      `导入 ${children.length} 项，简化 ${flattened} 项，跳过 ${skipped} 项`,
    ]
  }
  if (isValidDrawnixData(data)) {
    validateElements(data.elements)
    return [add({ ...page(title, data.elements), theme: data.theme }), '已在新画布打开 Drawnix 文件']
  }
  if (isMapJSON(data) && !Array.isArray(data.boards)) return mapPaper(jsonTopics(data),'json')
  return [await mergeBackup(data, space), '已合并备份，原有数据已保留']
}

// Both file imports and local protocol upgrades use the same validation and
// ID remapping. A fresh HTTPS origin has no example boards to merge into.
export async function mergeBackup(data: unknown, existing: Space | null): Promise<Space> {
  validateSpace(data)
  const space = existing ?? { version: 1 as const, grid: data.grid, boards: [], notes: [] }
  const ids = new Map(data.boards.map((b: Paper) => [b.id, uid()]))
  const originals = originalsOf((data as Space & { originals?: unknown }).originals, ids)
  const boards = data.boards.map((b: Paper) => ({
    ...b,
    id: ids.get(b.id)!,
    source: originals.get(b.id),
  }))
  const notes = data.notes.map((n) => ({ ...n, id: uid(), boardId: ids.get(n.boardId) || '' }))
  await importCollections((data as Space & { collections?: unknown }).collections, ids)
  return {
    ...space,
    boards: [...boards, ...space.boards],
    notes: [...notes, ...space.notes],
    current: ids.get(data.current) ?? boards[0].id,
  }
}
