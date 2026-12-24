import { preferences } from './profile.ts'
import { fitTablet } from './fitTablet'
import { SceneLayers, installSceneTools } from './SceneTools'
import { useEffect, useRef, useState } from 'react'
import { Drawnix } from '@drawnix/drawnix'
import {
  BoardTransforms,
  PlaitBoard,
  PlaitPointerType,
  getViewportOrigination,
  type PlaitElement,
  type Viewport,
  type ThemeColorMode,
} from '@plait/core'
import { download } from './storage'
import { serializeAsJSON } from '../packages/drawnix/src/data/json'
import { Icon } from './icons'
import { type Paper, sticky, insert } from './scene'
import { validateElements } from './validate'
import './room.css'
import { PenSwitch } from './PenSwitch'

type Peer = { id: string; cursor: [number, number] | null }
type Update = {
  revision: number
  theme: ThemeColorMode
  title: string
  children?: PlaitElement[]
  users: Peer[]
  conflict: boolean
}
type DocumentState = {
  children: PlaitElement[]
  theme: ThemeColorMode
  title: string
  epoch: number
  viewport?: Viewport
}
class InvalidRoom extends Error {}
async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch('/api/rooms/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.headers.get('Content-Type')?.includes('application/json'))
    throw new InvalidRoom('当前服务未启用协作，或需要先登录部署站点。')
  const result = await response.json()
  if ([400, 401, 403, 404].includes(response.status)) throw new InvalidRoom(result.error)
  if (!response.ok) throw Error(result.error)
  return result
}

const roomUrl = (token: string) => location.origin + location.pathname + '#room=' + token

function CopyLink({ url }: { url: string }) {
  const [label, setLabel] = useState('复制链接')
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url)
          setLabel('已复制')
          setTimeout(() => setLabel('复制链接'), 1800)
        } catch {
          window.prompt('复制协作链接', url)
        }
      }}
    >
      <Icon name="link" />
      {label}
    </button>
  )
}

type Bookmark = { token: string; title: string; time: number }
const bookmarkKey = 'mori-created-rooms'
function readRooms(): Bookmark[] {
  try {
    const list = JSON.parse(preferences.getItem(bookmarkKey) || '[]')
    return list
      .filter(
        (r: Bookmark) =>
          r && typeof r.title === 'string' && /^[a-f0-9]{32}$/.test(r.token) && Number.isFinite(r.time),
      )
      .slice(0, 10)
  } catch {
    return []
  }
}
export function RoomLauncher({ paper, close }: { paper: Paper; close: () => void }) {
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rooms, setRooms] = useState(readRooms)
  function remember(next: Bookmark[]) {
    try {
      preferences.setItem(bookmarkKey, JSON.stringify(next))
      setRooms(next)
    } catch {
      setError('本机无法更新房间记录，请另存链接。')
    }
  }
  async function create() {
    setLoading(true)
    setError('')
    try {
      validateElements(paper.children)
      const { token } = await post<{ token: string }>('create', {
        title: paper.title,
        children: paper.children,
        theme: paper.theme?.themeColorMode,
      })
      setUrl(roomUrl(token))
      remember([{ token, title: paper.title, time: Date.now() }, ...rooms].slice(0, 10))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="room-launch">
      <p>以「{paper.title}」创建独立协作副本，原画布保持不变。持有链接的人可以查看和编辑。</p>
      {!url ? (
        <button className="wide primary" disabled={loading} onClick={create}>
          {loading ? '正在创建…' : '创建协作房间'}
        </button>
      ) : (
        <>
          <input aria-label="房间链接" value={url} readOnly onFocus={(e) => e.target.select()} />
          <div>
            <CopyLink url={url} />
            <a href={url} onClick={close} target="_blank" rel="noreferrer">
              进入房间
            </a>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <p>使用本机地址时，只能在此电脑的浏览器中访问。请另存重要的房间链接。</p>
      {!url && rooms.length > 0 && (
        <>
          <hr />
          <h4>最近创建</h4>
          {rooms.map((r) => (
            <div className="room-bookmark" key={r.token}>
              <a href={'#room=' + r.token} target="_blank" rel="noreferrer" onClick={close}>
                <b>{r.title}</b>
                <small>{new Date(r.time).toLocaleString('zh-CN', { hour12: false })}</small>
              </a>
              <button
                aria-label="移除房间记录"
                title="仅从最近记录中移除"
                onClick={() => remember(rooms.filter((item) => item !== r))}
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

const colours = ['#7153ca', '#138071', '#c95138', '#2871bc', '#b63e81']
const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, '0')).join('')
function diff(old: PlaitElement[], items: PlaitElement[]) {
  const previous = new Map(old.map((e) => [e.id, JSON.stringify(e)]))
  const put = items.filter((e) => {
    const same = previous.get(e.id) === JSON.stringify(e)
    previous.delete(e.id)
    return !same
  })
  return { put, remove: [...previous.keys()] }
}

export function RoomEditor() {
  const token = location.hash.slice(6)
  const [client] = useState(randomId)
  const [state, setState] = useState<DocumentState>()
  const [status, setStatus] = useState('正在连接')
  const [peers, setPeers] = useState<Peer[]>([])
  const [backup, setBackup] = useState('')
  const board = useRef<PlaitBoard | null>(null)
  const [mountedBoard,setMountedBoard]=useState<PlaitBoard|null>(null)
  const dirty = useRef(false)
  const cursor = useRef<number[] | null>(null)
  useEffect(() => {
    let stopped = false,
      dragging = false,
      base = 0,
      confirmed: PlaitElement[] = [],
      timer = 0
    const down = () => {
      dragging = true
    }
    const up = () => {
      dragging = false
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('beforeunload', unload)
    const writing = () => dragging || (!!board.current && PlaitBoard.hasBeenTextEditing(board.current))
    async function poll() {
      let delay = 380
      try {
        const b = board.current
        // Keep a snapshot of what was sent. User edits may continue in flight.
        const sent = b && dirty.current && !writing() ? structuredClone(b.children) : null
        const patch = sent ? diff(confirmed, sent) : null
        const changed = patch && (patch.put.length || patch.remove.length)
        const response = await post<Update>('sync', {
          token,
          client,
          base,
          cursor: cursor.current,
          ...(changed ? patch : {}),
        })
        if (stopped) return
        setPeers(response.users.filter((p) => p.id !== client))
        if (sent && !response.conflict) {
          confirmed = sent
          if (changed) base++
          dirty.current = JSON.stringify(sent) !== JSON.stringify(b?.children)
        }
        if (response.children && (!dirty.current || response.conflict) && !writing()) {
          validateElements(response.children)
          const { theme, title, revision, children } = response
          if (response.conflict && b) setBackup(serializeAsJSON(b))
          if (!b || JSON.stringify(confirmed) !== JSON.stringify(children)) {
            const viewport = b
              ? { zoom: b.viewport.zoom, origination: getViewportOrigination(b) }
              : undefined
            board.current = null
            setState({ title, theme, epoch: revision, children: structuredClone(children), viewport })
          }
          confirmed = children
          base = revision
          dirty.current = false
        }
        setStatus(dirty.current ? '正在同步' : '已同步')
      } catch (error) {
        if (stopped) return
        if (error instanceof InvalidRoom) {
          setStatus(error.message)
          return
        }
        setStatus('连接中断，自动重试中')
        delay = 1800
      }
      if (!stopped) timer = window.setTimeout(poll, delay)
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('beforeunload', unload)
    }
  }, [client, token])
  const zoom = board.current?.viewport.zoom ?? 1
  const [x, y] = board.current ? (getViewportOrigination(board.current) ?? [0, 0]) : [0, 0]
  return (
    <div
      className="workspace dotted room"
      style={{ '--gap': '20px' } as React.CSSProperties}
      onPointerMove={(e) => {
        cursor.current = [x + e.clientX / zoom, y + e.clientY / zoom]
      }}
      onPointerLeave={() => {
        cursor.current = null
      }}
    >
      {state && (
        <Drawnix
          key={state.epoch}
          initialLanguage="zh"
          openWorkspaceFile={() => window.alert('请回到本地工作空间导入文件，再从新画布创建协作房间。')}
          initialToolState={{ pointer: PlaitPointerType.selection }}
          value={state.children}
          theme={{ themeColorMode: state.theme }}
          viewport={state.viewport}
          insertNote={() => board.current && insert(board.current, [sticky()])}
          afterInit={(b) => {
            board.current = b
            installSceneTools(b)
            setMountedBoard(b)
            if (!state.viewport && b.children.length)
              requestAnimationFrame(() => {
                if (board.current === b && !fitTablet(b)) BoardTransforms.fitViewport(b)
              })
          }}
          onValueChange={() => {
            dirty.current = true
            setStatus('正在同步')
          }}
        />
      )}
      {mountedBoard && <SceneLayers board={mountedBoard}/>}
      <div className="mori-ui">
        <div className="room-pen dock">
          <PenSwitch />
        </div>
        <div className="dock identity">
          <a href={location.pathname} title="回到本地工作空间">
            <Icon name="left" />
          </a>
          <strong>{state?.title || '协作房间'}</strong>
          <small role="status">{status}</small>
        </div>
        <div className="dock right">
          <span>{peers.length + 1} 人在线</span>
          <CopyLink url={roomUrl(token)} />
          <button
            title="下载当前画布"
            aria-label="下载当前画布"
            disabled={!state}
            onClick={() =>
              board.current && download(state!.title + '.drawnix', serializeAsJSON(board.current))
            }
          >
            <Icon name="download" />
          </button>
        </div>
        {backup && (
          <div className="room-conflict dock" role="alert">
            同一对象有并发修改，已显示房间版本。
            <button onClick={() => download('未合并的画布.drawnix', backup)}>下载我的副本</button>
            <button onClick={() => setBackup('')} aria-label="关闭">
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>
      {peers.map(
        (p) =>
          p.cursor && (
            <div
              key={p.id}
              className="room-cursor"
              style={{
                left: (p.cursor[0] - x) * zoom,
                top: (p.cursor[1] - y) * zoom,
                color: colours[parseInt(p.id.slice(0, 2), 16) % colours.length],
              }}
            >
              <svg width="20" height="22" viewBox="0 0 20 22">
                <path d="M1 1L5 20L9 13L18 12Z" fill="currentColor" stroke="white" />
              </svg>
              <span>访客 {p.id.slice(0, 4)}</span>
            </div>
          ),
      )}
    </div>
  )
}
