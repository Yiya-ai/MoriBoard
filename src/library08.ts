import type { PlaitBoard, PlaitElement } from '@plait/core'
import { fromExcalidraw } from './excalidraw'
import { toExcalidraw } from './exchange'
import { uid } from './uid'
import { validateElements } from './validate'

export type Favorite = { id: string; name: string; elements: PlaitElement[] }
const portable = new Set(['geometry', 'freehand', 'arrow-line', 'vector-line'])
const supported = (element: PlaitElement) => portable.has(element.type ?? '')
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

// Plait inserts fragments relative to the drop point. Library coordinates can
// be anywhere in their original scene, so center the whole item as one unit.
function center(elements: PlaitElement[]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const element of elements) {
    for (const [x, y] of element.points ?? []) {
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
    }
  }
  const x = (left + right) / 2, y = (top + bottom) / 2
  for (const element of elements) {
    element.points = element.points?.map(([px, py]) => [px - x, py - y])
  }
}

// The converter allocates new ids each time. Compare the editable content,
// including the targets of connectors, independently of names or new ids.
function signature(elements: PlaitElement[]) {
  const ids = new Map(elements.map((e, i) => [e.id, i]))
  return JSON.stringify(elements, (key, value) =>
    key === 'id' ? undefined : key === 'boundId' || key === 'moriFrameId' ? ids.get(value) : value,
  )
}

export async function readLibrary(file: File, existing: Favorite[]) {
  if (file.size > 32 * 1024 * 1024) throw Error('素材库超过 32 MB，请分批导入')
  const data: unknown = JSON.parse(await file.text())
  if (!record(data) || data.type !== 'excalidrawlib') throw Error('请选择 Excalidraw 素材库文件')
  const items = data.libraryItems ?? data.library
  if (!Array.isArray(items) || !items.length) throw Error('素材库中没有可读取的内容')
  if (items.length > 5000) throw Error('单次最多导入 5000 个素材')
  const currentIds = new Set(existing.map(f => f.id))
  const known = new Set(existing.filter(f => f.elements.every(supported))
    .map(f => signature(f.elements)))
  const added: Favorite[] = []
  const prefix = file.name.replace(/\.excalidrawlib$/i, '').trim().slice(0, 40) || '素材'
  let duplicate = 0, skipped = 0, omitted = 0, flattened = 0
  for (const [index, item] of items.entries()) {
    const raw = Array.isArray(item) ? item : record(item) ? item.elements : null
    if (!Array.isArray(raw) || !raw.length) {
      skipped++
      continue
    }
    try {
      const result = fromExcalidraw({ type: 'excalidraw', elements: raw })
      validateElements(result.children)
      center(result.children)
      const key = signature(result.children)
      if (known.has(key) || (data.source === 'MoriBoard' && record(item) &&
          typeof item.id === 'string' && currentIds.has(item.id))) {
        duplicate++
        continue
      }
      known.add(key)
      const title = record(item) && typeof item.name === 'string' ? item.name.trim() : ''
      added.push({
        id: uid(), name: title.slice(0, 50) || prefix + ' ' + (index + 1), elements: result.children,
      })
      omitted += result.skipped
      flattened += result.flattened
    } catch {
      skipped++
    }
  }
  if (existing.length + added.length > 5000) throw Error('收藏总数将超过 5000，请先整理素材库')
  const note = [
    '导入 ' + added.length + ' 项',
    duplicate && '重复 ' + duplicate + ' 项',
    skipped && '无效或不支持 ' + skipped + ' 项',
    omitted && '跳过 ' + omitted + ' 个元素',
    flattened && '简化 ' + flattened + ' 个元素',
  ].filter(Boolean).join('，')
  return { added, note }
}

// Excalidraw packages/excalidraw/data/json.ts serializes libraryItems without
// a files map. Only pass self-contained fragments to the scene converter.
export async function writeLibrary(favorites: Favorite[]) {
  const libraryItems = []
  let skipped = 0, simplified = 0
  for (const favorite of favorites) {
    const children = favorite.elements.filter(supported)
    skipped += favorite.elements.length - children.length
    if (!children.length) continue
    // Only mind-map export needs board layout. Detached fragments have none.
    const result = await toExcalidraw({ children } as PlaitBoard)
    simplified += result.simplified
    if (!result.data.elements.length) continue
    libraryItems.push({
      id: favorite.id, status: 'unpublished', created: Date.now(),
      name: favorite.name, elements: result.data.elements,
    })
  }
  const note = [
    '导出 ' + libraryItems.length + ' 项',
    skipped && '跳过图片、导图等 ' + skipped + ' 个元素',
    simplified && '简化 ' + simplified + ' 个元素',
  ].filter(Boolean).join('，')
  const blob = libraryItems.length ? new Blob([
    JSON.stringify({ type: 'excalidrawlib', version: 2, source: 'MoriBoard', libraryItems }),
  ], { type: 'application/vnd.excalidrawlib+json' }) : null
  return { blob, note }
}
