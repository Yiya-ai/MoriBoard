import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {dbName,configChanged} from './profile'
import localforage from 'localforage'
import { Drawnix } from '@drawnix/drawnix'
import {
  PlaitBoard,
  type PlaitElement,
  type Point,
  type Viewport,
  PlaitPointerType,
  Transforms,
  clearSelectedElement,
  getSelectedElements,
  getRectangleByElements,
  getViewportOrigination,
  WritableClipboardOperationType,
} from '@plait/core'
import { flow, insert, starterMind, sticky, uid, type Paper } from './scene'
import { Icon, type SymbolName } from './icons'
import { validateElements } from './validate'
import { readLibrary, writeLibrary, type Favorite } from './library08'
import { download } from './storage'
import './assets.css'
import './library08.css'
import { OnlineLibrary } from './onlineLibrary'

type Props = { board: PlaitBoard; paper: Paper; close: () => void; toast: (s: string) => void }
type Frame = { id: string; name: string; center: Point; width: number; height: number }
export const collectionDB=(id?:string)=>localforage.createInstance({ name: dbName(id), storeName: 'collections' })
const db=collectionDB()
export async function exportCollections(boardIds: string[],source=db) {
  const favorites = (await source.getItem<Favorite[]>('favorites')) ?? []
  const frames = await Promise.all(
    boardIds.map(async (boardId) => ({
      boardId,
      slides: (await source.getItem<Frame[]>('frames:' + boardId)) ?? [],
    })),
  )
  return { favorites, frames: frames.filter((item) => item.slides.length) }
}

function valid(ok: unknown): asserts ok {
  if (!ok) throw Error('备份中的素材或画框格式错误')
}
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const named = (value: unknown): value is Record<string, unknown> & { name: string } =>
  record(value) && typeof value.name === 'string' && !!value.name.trim() && value.name.length <= 50
const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Math.abs(value) <= 1e8

export async function importCollections(raw: unknown, ids: Map<string, string>) {
  if (raw === undefined) return
  valid(
    record(raw) &&
      Array.isArray(raw.favorites) &&
      raw.favorites.length <= 5000 &&
      Array.isArray(raw.frames) &&
      raw.frames.length <= ids.size,
  )
  const favorites: Favorite[] = raw.favorites.map((item: unknown) => {
    valid(named(item) && Array.isArray(item.elements) && item.elements.length > 0)
    // Plait stores copied subtrees as relative mind_child fragments. Check them
    // as roots before passing the original fragment to its paste handler.
    const elements = item.elements.map((el: unknown) =>
      record(el) && el.type === 'mind_child' ? { ...el, type: 'mind' } : el,
    )
    validateElements(elements)
    return { id: uid(), name: item.name, elements: item.elements }
  })
  const frames = new Map<string, Frame[]>()
  for (const group of raw.frames as unknown[]) {
    valid(
      record(group) &&
        typeof group.boardId === 'string' &&
        Array.isArray(group.slides) &&
        group.slides.length <= 2000,
    )
    const id = ids.get(group.boardId)
    valid(id && !frames.has(id))
    frames.set(
      id,
      group.slides.map((slide: unknown): Frame => {
        valid(
          named(slide) &&
            Array.isArray(slide.center) &&
            slide.center.length === 2 &&
            slide.center.every(coordinate) &&
            coordinate(slide.width) &&
            coordinate(slide.height) &&
            slide.width >= 1 &&
            slide.height >= 1,
        )
        return {
          id: uid(),
          name: slide.name,
          center: [slide.center[0], slide.center[1]],
          width: slide.width,
          height: slide.height,
        }
      }),
    )
  }
  // Publish favorites last. Frame keys belong exclusively to new board IDs.
  for (const [id, slides] of frames) await db.setItem('frames:' + id, slides)
  if (favorites.length) {
    const existing = (await db.getItem<Favorite[]>('favorites')) ?? []
    await db.setItem('favorites', [...existing, ...favorites])
  }
}
const presets: [SymbolName, string, () => PlaitElement[]][] = [
  ['mind', '分支导图', () => [starterMind()]],
  ['flow', '评审流程', flow],
  ['note', '待办清单', () => [sticky('待办事项\n□  收集资料\n□  确认时间\n□  完成复盘')]],
  [
    'board',
    '三栏看板',
    () =>
      ['待处理', '进行中', '已完成'].map((text, i) => ({
        ...sticky(text, (i - 1) * 190 - 84, -40, 168, 80),
        fill: ['#ffedcb', '#e5e7ff', '#d5f4e8'][i],
        strokeColor: ['#eeac53', '#8d92ec', '#4ebda0'][i],
      })),
  ],
]

function capture(board: PlaitBoard, name: string): Frame {
  const [x, y] = getViewportOrigination(board) ?? [0, 0]
  const host = PlaitBoard.getBoardContainer(board)
  const width = host.clientWidth / board.viewport.zoom
  const height = host.clientHeight / board.viewport.zoom
  return { id: uid(), name, center: [x + width / 2, y + height / 2], width, height }
}

function fit(frame: Frame): Viewport {
  const zoom = Math.min(innerWidth / frame.width, innerHeight / frame.height)
  return {
    zoom,
    origination: [frame.center[0] - innerWidth / zoom / 2, frame.center[1] - innerHeight / zoom / 2],
  }
}

// Keep the live editor mounted. A fresh read-only view prevents slide navigation
// from entering its undo stack or persisting an unwanted viewport.
function Slides({ frames, paper, exit }: { frames: Frame[]; paper: Paper; exit: () => void }) {
  const [index, setIndex] = useState(0)
  const [size, setSize] = useState(0)
  const [scene] = useState(() => structuredClone(paper.children))
  const frame = frames[index]
  const dialog = useRef<HTMLDivElement>(null)
  const next = () => setIndex((i) => Math.min(i + 1, frames.length - 1))
  const prev = () => setIndex((i) => Math.max(i - 1, 0))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape') exit()
      if (['ArrowLeft', 'PageUp'].includes(e.key)) prev()
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        next()
      }
      if (e.key === 'Home') setIndex(0)
      if (e.key === 'End') setIndex(frames.length - 1)
      if (e.key === 'Tab') {
        e.preventDefault()
        const buttons = Array.from(
          dialog.current!.querySelectorAll<HTMLButtonElement>('nav button:enabled'),
        )
        const i = buttons.findIndex((b) => b === document.activeElement)
        buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus()
      }
    }
    const resize = () => setSize((n) => n + 1)
    const fullscreen = () => {
      if (!document.fullscreenElement) exit()
    }
    dialog.current?.focus()
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', resize)
    document.addEventListener('fullscreenchange', fullscreen)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', resize)
      document.removeEventListener('fullscreenchange', fullscreen)
    }
  }, [frames.length, exit])
  return createPortal(
    <div
      ref={dialog}
      className="mori-ui mori-slides"
      role="dialog"
      aria-modal="true"
      aria-label="画框演示"
      tabIndex={-1}
    >
      <div className="slide-scene" aria-hidden>
        <Drawnix
          key={frame.id + size}
          value={scene}
          theme={paper.theme}
          viewport={fit(frame)}
          readOnly
          initialLanguage="zh"
          initialToolState={{ pointer: PlaitPointerType.hand }}
        />
      </div>
      <nav className="dock">
        <button aria-label="上一页" disabled={!index} onClick={prev}>
          <Icon name="left" />
        </button>
        <span aria-live="polite">
          {index + 1} / {frames.length} · {frame.name}
        </span>
        <button aria-label="下一页" disabled={index === frames.length - 1} onClick={next}>
          <Icon name="left" />
        </button>
        <button aria-label="退出演示" onClick={exit}>
          <Icon name="close" />
        </button>
      </nav>
    </div>,
    document.body,
  )
}

export function Assets({ board, paper, close, toast }: Props) {
  const [tab, setTab] = useState<'items' | 'slides' | 'online'>('items')
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [frames, setFrames] = useState<Frame[]>([])
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState('')
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [report, setReport] = useState('')
  const libraryFile = useRef<HTMLInputElement>(null)
  const key = 'frames:' + paper.id
  useEffect(() => {
    let alive = true
    setReady(false)
    Promise.all([db.getItem<Favorite[]>('favorites'), db.getItem<Frame[]>(key)])
      .then(([items, list]) => {
        if (alive) {
          setFavorites(items ?? [])
          setFrames(list ?? [])
          setReady(true)
        }
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [key])
  const save = async (items: Favorite[] | Frame[], isFrame = false) => {
    setReady(false)
    try {
      await db.setItem(isFrame ? key : 'favorites', items)
      window.dispatchEvent(new Event(configChanged))
      if (isFrame) setFrames(items as Frame[])
      else setFavorites(items as Favorite[])
      setEditing('')
      setName('')
    } catch {
      toast('保存失败，请检查本机存储空间')
    } finally {
      setReady(true)
    }
  }
  function collect() {
    const selected = getSelectedElements(board)
    if (!selected.length) {
      toast('请先选中要收藏的画布内容')
      return
    }
    const bounds = getRectangleByElements(board, selected, false)
    const clip = board.buildFragment(null, bounds, WritableClipboardOperationType.copy, selected)
    if (!clip?.elements.length) {
      toast('当前选区无法收藏')
      return
    }
    const elements = structuredClone(clip.elements)
    setQuery('')
    void save([
      { id: uid(), name: name.trim() || '收藏 ' + (favorites.length + 1), elements },
      ...favorites,
    ])
  }
  async function transfer(file?: File, online = false) {
    if (!ready) return
    setReady(false)
    setReport('')
    try {
      if (file) {
        const { added, note } = await readLibrary(file, favorites)
        if (added.length) {
          const next = [...added, ...favorites]
          await db.setItem('favorites', next)
          window.dispatchEvent(new Event(configChanged))
          setFavorites(next)
          setQuery('')
        }
        setReport(note)
        if (online) setTab('items')
      } else {
        const { blob, note } = await writeLibrary(favorites)
        if (blob) download('森屿素材库.excalidrawlib', blob)
        setReport(note)
      }
    } catch (error) {
      setReport(error instanceof SyntaxError ? '文件内容无效，请选择 .excalidrawlib 素材库'
        : error instanceof Error && error.name === 'Error' ? error.message
        : '素材库操作失败，请检查文件和本机存储空间')
    } finally {
      setReady(true)
    }
  }
  function paste(elements: PlaitElement[]) {
    clearSelectedElement(board)
    insert(board, structuredClone(elements))
    close()
  }
  function move(i: number, delta: number) {
    const next = [...frames]
    next.splice(i + delta, 0, ...next.splice(i, 1))
    void save(next, true)
  }
  function start() {
    setPlaying(true)
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  function exit() {
    if (document.fullscreenElement === document.documentElement)
      void document.exitFullscreen().catch(() => {})
    setPlaying(false)
  }
  const list = tab === 'items'
    ? favorites.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()))
    : frames
  const subject = tab === 'items' ? '素材' : '画框'
  return (
    <div className="mori-assets">
      <div className="asset-tabs">
        <button
          aria-pressed={tab === 'items'}
          onClick={() => {
            setTab('items')
            setName('')
            setEditing('')
          }}
        >
          素材库
        </button>
        <button aria-pressed={tab === 'online'} onClick={() => {
          setTab('online')
          setName('')
          setEditing('')
          setReport('')
        }}>在线素材</button>
        <button
          aria-pressed={tab === 'slides'}
          onClick={() => {
            setTab('slides')
            setName('')
            setEditing('')
          }}
        >
          画框演示
        </button>
      </div>
      {tab === 'online' ? <>
        {failed && <p>无法访问本地存储。</p>}
        {report && <p role="status" className="asset-report">{report}</p>}
        <OnlineLibrary ready={ready} importFile={file=>transfer(file,true)}/>
      </> : <>
      {tab === 'items' && (
        <div className="asset-presets">
          {presets.map(([icon, title, create]) => (
            <button key={title} onClick={() => paste(create())}>
              <Icon name={icon} size={22} />
              {title}
            </button>
          ))}
        </div>
      )}
      <h4>
        {tab === 'items' ? '我的收藏' : '当前画布'} · {list.length}
        {tab === 'items' && query.trim() && ' / ' + favorites.length}
      </h4>
      {tab === 'items' && <>
        <div className="asset-transfer">
          <input hidden ref={libraryFile} type="file" accept=".excalidrawlib,application/vnd.excalidrawlib+json"
            aria-label="Excalidraw 素材库文件" onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void transfer(file)
            }}/>
          <button disabled={!ready} title="导入 .excalidrawlib" onClick={() => libraryFile.current?.click()}>
            <Icon name="download" size={16}/>导入素材库
          </button>
          <button disabled={!ready || !favorites.length} title="将全部收藏导出为 .excalidrawlib"
            onClick={() => void transfer()}>
            <Icon name="export" size={16}/>导出素材库
          </button>
        </div>
        {report && <p role="status" className="asset-report">{report}</p>}
      </>}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!ready) return
          if (editing) {
            if (!name.trim()) return
            if (tab === 'items')
              void save(favorites.map((f) => (f.id === editing ? { ...f, name: name.trim() } : f)))
            else
              void save(
                frames.map((f) => (f.id === editing ? { ...f, name: name.trim() } : f)),
                true,
              )
          } else if (tab === 'items') collect()
          else void save([...frames, capture(board, name.trim() || '画框 ' + (frames.length + 1))], true)
        }}
      >
        <input
          aria-label={subject + '名称'}
          maxLength={50}
          placeholder={subject + '名称'}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary" disabled={!ready}>
          {editing ? '确定' : tab === 'items' ? '收藏选区' : '保存当前视角'}
        </button>
        {editing && (
          <button
            type="button"
            aria-label="取消改名"
            onClick={() => {
              setName('')
              setEditing('')
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </form>
      {tab === 'items' && favorites.length > 0 && (
        <label className="asset-filter">
          <Icon name="search" size={16}/>
          <input type="search" aria-label="搜索收藏" placeholder="搜索收藏" value={query}
            onChange={event => setQuery(event.target.value)}/>
        </label>
      )}
      {failed ? (
        <p>无法访问本地存储。</p>
      ) : (
        !list.length && (
          <p>
            {tab === 'items' && favorites.length ? '没有匹配的素材。' : tab === 'items'
              ? '选中图形后收藏，可在其他画布中复用。'
              : '调整缩放与位置，再保存视角。演示时用方向键翻页，Esc 退出。'}
          </p>
        )
      )}
      {list.map((item, i) => (
        <div className="asset-row" key={item.id}>
          <button
            className="asset-use"
            title={'elements' in item ? '插入素材' : '定位画框'}
            onClick={() => {
              if ('elements' in item) paste(item.elements)
              else {
                Transforms.setViewport(board, fit(item))
                close()
              }
            }}
          >
            {'elements' in item ? <Icon name="gallery" /> : <small>{i + 1}</small>}
            <span>{item.name}</span>
          </button>
          {tab === 'slides' && (
            <>
              <button disabled={!i || !ready} aria-label="上移画框" onClick={() => move(i, -1)}>
                <Icon name="down" size={15} />
              </button>
              <button
                disabled={i === frames.length - 1 || !ready}
                aria-label="下移画框"
                onClick={() => move(i, 1)}
              >
                <Icon name="down" size={15} />
              </button>
            </>
          )}
          <button
            aria-label={'重命名' + subject}
            disabled={!ready}
            onClick={() => {
              setEditing(item.id)
              setName(item.name)
            }}
          >
            <Icon name="pen" size={15} />
          </button>
          <button
            aria-label={'删除' + subject}
            disabled={!ready}
            onClick={() => {
              if (!confirm('删除「' + item.name + '」？画布内容会保留。')) return
              if (tab === 'items') void save(favorites.filter((f) => f !== item))
              else
                void save(
                  frames.filter((f) => f !== item),
                  true,
                )
            }}
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      {tab === 'slides' && (
        <button className="primary wide" disabled={!ready || !frames.length} onClick={start}>
          <Icon name="board" />
          开始演示
        </button>
      )}
      {playing && <Slides frames={frames} paper={paper} exit={exit} />}
      </>}
    </div>
  )
}
