import { preferences } from './profile.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { InkPanel, useInkDefaults } from './InkPanel'
import { PenSwitch } from './PenSwitch'
import { SceneLayers, installSceneTools } from './SceneTools'
import { ToolbarMode, WorkspaceTools } from './ToolbarMode'
import { CanvasFind } from './CanvasFind'
import { ElementLinks, locateElement } from './elementLink'
import { ImageExport } from './ImageExport'
import { Overview, Laser } from './WorkspaceTools'
import './offline'
import { AccountLink,AccountPanel } from './AccountPanel'
import { attachAccount,markDirty } from './accountSync'
import { CanvasGuide, CanvasStats, installViewTools, switchView } from './viewTools'
import { Drawnix } from '@drawnix/drawnix'
import {
  BoardTransforms, canAddGroup, canRemoveGroup, Transforms,
  type PlaitBoard,
  type PlaitElement,
  getViewportOrigination,
  type ThemeColorMode,
  PlaitPointerType,
} from '@plait/core'
import { saveAsPng, saveAsSvg } from '../packages/drawnix/src/utils/image'
import { serializeAsJSON } from '../packages/drawnix/src/data/json'
import { Icon, type SymbolName } from './icons'
import {
  page,
  flow,
  kyoto,
  starterMind,
  sticky,
  insert,
  uid,
  getTopics,
  markdown,
  type Space,
  type Paper,
  type Note,
} from './scene'
import { exportMap } from './mindFormats'
import { store, download, importFile, mapElements, portableBackup } from './storage'
import { MapFiles } from './MapFiles'
import { originalBlob } from './originals'
import { CommandMenu } from './CommandMenu'
import { Session, publish } from './session'
import { LocalUpgrade } from './LocalUpgrade'
import { NoteBody } from './NoteBody'
import { Assets, exportCollections } from './Assets'
import { Outline } from './Outline'
import { Knowledge, states } from './Knowledge'
import { History, record } from './History'
import { RoomLauncher, RoomEditor } from './Room'
import { toExcalidraw } from './exchange'
import './style.css'
import './studio.css'
import './tablet.css'
import './ipad.css'
import { PaperStyles, usePaperStyle } from './PaperStyles'

import { fitTablet } from './fitTablet'
import { hasTouchInput } from '../packages/react-board/src/touch'
type Panel =
  | 'account'
  | 'projects'
  | 'maps'
  | 'commands'
  | 'find'
  | 'export'
  | 'help'
  | 'library'
  | 'note'
  | 'theme'
  | 'paper'
  | 'ink'
  | 'rename'
  | 'templates'
  | 'assets'
  | 'outline'
  | 'history'
  | 'room'
  | null
type ActionProps = {
  icon: SymbolName
  children: ReactNode
  onClick: () => void
  hint?: string
  disabled?: boolean
}
function Action({ icon, children, onClick, hint, disabled }: ActionProps) {
  return (
    <button className="action" onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
      <span>{children}</span>
      {hint && <small>{hint}</small>}
    </button>
  )
}
const themes = [
  ['default', '默认', '#6e64d3'],
  ['colorful', '缤纷', '#e7756d'],
  ['soft', '柔和', '#8ebfa4'],
  ['retro', '复古', '#d89b60'],
  ['dark', '暗夜', '#2d2c39'],
  ['starry', '星空', '#244372'],
]
const shortcuts = [
  ['命令面板', 'Ctrl /'],
  ['打开文件', 'Ctrl O'],
  ['水平 / 垂直翻转', 'Shift H / V'],
  ['专注模式', 'Alt Z / Ctrl Shift F'],
  ['切换网格', "Ctrl '"],
  ['只读浏览', 'Alt R'],
  ['画布统计', 'Alt /'],
  ['对象吸附', 'Alt S'],
  ['版本历史', 'Alt H'],
  ['导图大纲', 'Alt O'],
  ['移动画布', '空格或鼠标中键 + 拖动'],
  ['选择 / 抓手', 'V / H'],
  ['思维导图 / 文本', 'M / T'],
  ['同级 / 子主题', 'Enter / Tab'],
  ['修改文字', '双击节点'],
  ['矩形 / 椭圆', 'R / O'],
  ['连线 / 画笔', 'A / P'],
  ['橡皮擦', 'E'],
  ['连续绘制', 'Q'],
  ['容器画框', 'F'],
  ['锁定所选', 'Ctrl Shift L'],
  ['油漆桶填充', 'B'],
  ['手绘转形状', 'Shift X'],
  ['创建流程分支', 'Ctrl + 方向键'],
  ['切换相连节点', 'Alt + 方向键'],
  ['描边 / 背景调色板', 'S / G'],
  ['画布取色（调色板内）', 'I'],
  ['复制 / 应用图形样式', 'Ctrl Alt C / V'],
  ['下移 / 上移一层', 'Ctrl [ / ]'],
  ['选择字体', 'Shift F'],
  ['独立文本自动宽度', 'Alt W'],
  ['适应画布 / 选区', 'Shift 1 / 2'],
  ['重置缩放', 'Shift 0'],
  ['撤销 / 重做', 'Ctrl Z / Ctrl Shift Z'],
  ['知识库搜索', 'Ctrl K'],
  ['查找画布文字', 'Ctrl F'],
  ['激光笔', 'K'],
  ['组合 / 取消组合', 'Ctrl G / Ctrl Shift G'],
]
function App({ start }: { start: Space }) {
  const [space, setSpace] = useState(start)
  const paperStyle = usePaperStyle(space.grid)
  const [syncEpoch,resetEditor]=useState(0)
  const [panel, setPanel] = useState<Panel>(null)
  const [status, setStatus] = useState('正在保存')
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [selectedNote, setNote] = useState('')
  const [name, setName] = useState('')
  const current = space.boards.find((b) => b.id === space.current)!
  const note = space.notes.find((n) => n.id === selectedNote)
  const board = useRef<PlaitBoard | null>(null)
  const [mountedBoard,setMountedBoard]=useState<PlaitBoard|null>(null)
  const mountedPaper = useRef('')
  const [destination, setDestination] = useState<{paper:string; element:string} | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [mapTab,setMapTab] = useState<'open'|'save'>('open')
  function mapFiles(tab:'open'|'save') {
    setMapTab(tab)
    setPanel('maps')
  }
  const root = useRef<HTMLDivElement>(null)
  const latest = useRef(start)
  const connectInk = useInkDefaults(latest)
  useEffect(() => {
    if (!hasTouchInput()) return
    let size = innerWidth
    let timer = 0
    const rotate = () => {
      if (innerWidth === size) return
      size = innerWidth
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (board.current) fitTablet(board.current)
      }, 160)
    }
    window.addEventListener('resize', rotate)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', rotate)
    }
  }, [])
  const timer = useRef(0)
  const inFlight = useRef(Promise.resolve())
  const [savingError, setSavingError] = useState(false)
  const [zen, setZen] = useState(false)
  const [viewOnly, setViewOnly] = useState(false)
  const [stats, setStats] = useState(false)
  const snap = useRef(preferences.getItem('mori-snap') !== '0')
  const [, refreshSelection] = useState(0)
  const [guide, setGuide] = useState(false)
  function toggleView() {
    const b = board.current
    if (!b) return
    setPanel(null)
    setGuide(false)
    setZen(false)
    setLaser(false)
    setViewOnly(switchView(b))
    setTool(b.pointer)
  }
  function toggleStats() {
    setPanel(null)
    setZen(false)
    setStats(v => !v)
  }
  function toggleSnap() {
    snap.current = !snap.current
    preferences.setItem('mori-snap', snap.current ? '1' : '0')
    setPanel(null)
    toast(snap.current ? '已开启对象吸附' : '已关闭对象吸附')
  }
  const [laser,setLaser]=useState(false)
  const [minimap,setMap]=useState(()=>preferences.getItem('mori-minimap')==='1')
  const [hints,setHints]=useState(()=>preferences.getItem('mori-hints')!=='0')
  function find() {
    setLaser(false)
    setZen(false)
    setPanel('find')
    document.querySelector<HTMLInputElement>('.canvas-find input')?.select()
  }
  function toggleLaser() {
    setPanel(null)
    setZen(false)
    setLaser(v=>!v)
  }
  function toggleMap() {
    preferences.setItem('mori-minimap',minimap?'0':'1')
    setMap(!minimap)
  }
  function toggleHints() {
    preferences.setItem('mori-hints',hints?'0':'1')
    setHints(!hints)
  }
  const [tool, setTool] = useState<string>(PlaitPointerType.selection)
  const lastVersion = useRef(new Map<string, number>())
  function checkpoint(entity: Paper | Note) {
    const now = Date.now()
    if (now - (lastVersion.current.get(entity.id) || 0) < 120000) return
    lastVersion.current.set(entity.id, now)
    void record(entity, '自动快照').catch(() => toast('自动快照未保存，请检查存储空间'))
  }
  const [busy, setBusy] = useState(false)
  function toast(text: string) {
    clearTimeout(timer.current)
    setMessage(text)
    timer.current = window.setTimeout(() => setMessage(''), 3400)
  }
  function flush(){
    const snapshot=latest.current
    const write=inFlight.current.then(async()=>{await store(snapshot);publish()})
    inFlight.current=write.catch(()=>{})
    return write
  }
  useEffect(()=>attachAccount({
    space:()=>latest.current,flush,open:()=>setPanel('account'),
    replace(next,resetTools){
      const before=latest.current
      const visible=(s:Space)=>s.boards.find(b=>b.id===s.current)
      const previous=visible(before),following=visible(next)
      const changed=before.current!==next.current || JSON.stringify(previous?.children)!==JSON.stringify(following?.children)
        || JSON.stringify(previous?.theme)!==JSON.stringify(following?.theme) || previous?.title!==following?.title
        || previous?.defaultCorner!==following?.defaultCorner || previous?.defaultFill!==following?.defaultFill || previous?.defaultInk!==following?.defaultInk
      if(!changed)next.boards=next.boards.map(b=>b.id===next.current?visible(before)!:b)
      latest.current=next
      setSpace(next)
      if(changed||resetTools)resetEditor(value=>value+1)
      if(resetTools){
        snap.current=preferences.getItem('mori-snap')!=='0'
        setHints(preferences.getItem('mori-hints')!=='0')
        setMap(preferences.getItem('mori-minimap')==='1')
      }
    },
  }),[])
  function commit(next: Space) {
    markDirty()
    latest.current = next
    setSpace(next)
  }
  useEffect(() => {
    function follow() {
      if (!location.hash.startsWith('#local-board=')) return
      const params = new URLSearchParams(location.hash.slice(1))
      const paper = params.get('local-board'), element = params.get('element')
      // Consume the fragment so reopening the same link can navigate again.
      history.replaceState(history.state, '', location.pathname + location.search)
      const snapshot = latest.current
      if (!paper || !element || !snapshot.boards.some(b => b.id === paper)) {
        setDestination(null)
        toast('本机找不到链接中的画布或对象')
        return
      }
      setLaser(false)
      setPanel(null)
      setGuide(false)
      if (snapshot.current !== paper) commit({ ...snapshot, current: paper })
      setDestination({ paper, element })
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  useEffect(() => {
    if (!destination || !mountedBoard || mountedPaper.current !== destination.paper) return
    const frame = requestAnimationFrame(() => {
      if (board.current !== mountedBoard || latest.current.current !== destination.paper) return
      if (!locateElement(mountedBoard, destination.element)) toast('本机找不到该对象，可能已删除或折叠')
      setDestination(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [destination, mountedBoard])
  function update(patch: Partial<Paper>, id = latest.current.current) {
    const s = latest.current
    if (s.current !== id) return
    const previous = s.boards.find((b) => b.id === id)!
    if (patch.title || (patch.children && patch.children !== previous.children)) checkpoint(previous)
    commit({
      ...s,
      boards: s.boards.map((b) => (b.id === id ? { ...b, ...patch, updated: Date.now() } : b)),
    })
  }
  useEffect(() => {
    document.title = current.title + ' · 森屿白板'
  }, [current.title])
  useEffect(() => {
    setStatus('正在保存')
    const save = () => {
      const snapshot = latest.current
      inFlight.current = inFlight.current.then(async () => {
        try {
          await store(snapshot)
          publish()
          if (snapshot === latest.current) {
            setStatus('已保存到本机')
            setSavingError(false)
          }
        } catch {
          setStatus('保存失败，请导出备份')
          setSavingError(true)
        }
      })
    }
    const t = window.setTimeout(save, 160)
    const hidden = () => {
      if (document.hidden) save()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', save)
    }
  }, [space])
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.mori-laser,.laser-command,.pen-switch')) setLaser(false)
      if (!(e.target as HTMLElement).closest('.mori-ui'))
        setPanel((v) => (v === 'outline' || v === 'assets' ? v : null))
    }
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const viewing = board.current?.options.readonly
      if (board.current && !(e.target as Element)?.closest('input,textarea,select,[contenteditable=true]') &&
          !document.querySelector('[aria-modal=true],.frame-create,.gesture-layer,.ex-color-popup') &&
          ((e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
            (['KeyR','Slash'].includes(e.code) || (!viewing && e.code === 'KeyS'))) ||
           (viewing && e.key === 'Escape'))) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) {
          if (e.code === 'Slash') toggleStats()
          else if (e.code === 'KeyS') toggleSnap()
          else toggleView()
        }
        return
      }
      if (viewing) {
        // Keep browser shortcuts, but prevent editor hotkeys from changing tools or undo history.
        if (!(e.target as Element)?.closest('input,select,textarea') && !['Tab','Enter',' '].includes(e.key)) e.stopPropagation()
        return
      }
      const mod=e.ctrlKey || e.metaKey
      if (!(e.target as Element)?.closest('textarea,[contenteditable=true],input,select') &&
          !document.querySelector('[aria-modal=true],.frame-create,.gesture-layer,.ex-color-popup') &&
          ((mod && !e.altKey && ((!e.shiftKey && ['Slash','KeyO','Quote'].includes(e.code)) ||
            (e.shiftKey && e.code==='KeyP'))) || (e.altKey && !mod && !e.shiftKey && e.code==='KeyZ'))) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if(e.repeat) return
        setLaser(false)
        if(e.code==='KeyO') input.current?.click()
        else if(e.code==='Quote') commit({...latest.current,grid:!latest.current.grid})
        else if(e.code==='KeyZ') {setPanel(null);setZen(v=>!v)}
        else {setZen(false);setPanel(p=>p==='commands'?null:'commands')}
        return
      }
      if ((e.metaKey||e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase()==='f' &&
          !(e.target as Element)?.closest('textarea,[contenteditable=true],input:not(.canvas-find input),[role=dialog]')) {
        e.preventDefault()
        find()
        return
      }
      if (e.key === 'Escape' && !(e.target as Element)?.closest('.outline-row input,.mind-details textarea')) {
        setGuide(false)
        setPanel(null)
        setZen(false)
      }
      if ((e.target as Element)?.closest('input,textarea,[contenteditable=true]')) return
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.key.toLowerCase()==='k' &&
          !document.querySelector('[aria-modal=true]')) {
        if (!e.repeat) toggleLaser()
        e.preventDefault()
        return
      }
      if ((!e.repeat && e.key.length===1) || e.key==='Escape') setLaser(false)
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase()==='g' &&
          board.current && !document.querySelector('.mori-ui .pane,[aria-modal=true]')) {
        const b=board.current
        if(e.shiftKey ? canRemoveGroup(b) : canAddGroup(b)) {
          e.preventDefault()
          e.stopPropagation()
          if(e.shiftKey) Transforms.removeGroup(b)
          else Transforms.addGroup(b)
        }
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setPanel(null)
        setZen((v) => !v)
        return
      }
      if (e.altKey && ['h', 'o'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        setZen(false)
        setPanel(e.key.toLowerCase() === 'h' ? 'history' : 'outline')
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setQuery('')
        setPanel('library')
      }
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', keys, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', keys, true)
    }
  }, [])
  function toggle(p: Panel) {
    setQuery('')
    setPanel(panel === p ? null : p)
  }
  function change(id: string) {
    commit({ ...space, current: id })
    setPanel(null)
  }
  function add(title: string, children: PlaitElement[] = []) {
    const next = page(title, children)
    if (!children.length) {
      next.defaultInk = 'ink'
      next.defaultCorner = 'round'
    }
    commit({ ...space, current: next.id, boards: [next, ...space.boards] })
    setPanel(null)
  }
  function restore(entity: Paper | Note) {
    const s = latest.current
    if ('body' in entity) {
      const n = {
        ...entity,
        id: uid(),
        title: (entity.title || '未命名笔记') + ' · 恢复',
        boardId: s.boards.some((b) => b.id === entity.boardId) ? entity.boardId : '',
      }
      commit({ ...s, notes: [n, ...s.notes] })
      editNote(n)
    } else {
      const restored = {
        ...structuredClone(entity),
        id: uid(),
        updated: Date.now(),
        title: entity.title + ' · 恢复',
      }
      commit({ ...s, current: restored.id, boards: [restored, ...s.boards] })
      setPanel(null)
    }
    toast('已恢复为副本')
  }
  async function remove() {
    if (!confirm('移除「' + current.title + '」？关联笔记将保留。')) return
    try {
      await record(current, '已移入回收站', true)
    } catch {
      toast('无法写入回收站，已取消删除')
      return
    }
    const spaceNow = latest.current
    if (spaceNow.current !== current.id) return
    const boards = spaceNow.boards.filter((b) => b.id !== current.id)
    if (!boards.length) boards.push(page('未命名画布'))
    commit({
      ...spaceNow,
      boards,
      current: boards[0].id,
      notes: spaceNow.notes.map((n) => (n.boardId === current.id ? { ...n, boardId: '' } : n)),
    })
    setPanel(null)
  }
  function editNote(n?: Note) {
    const next = n ?? { id: uid(), title: '', boardId: space.current, body: '' }
    if (!n) commit({ ...space, notes: [next, ...space.notes] })
    setNote(next.id)
    setPanel('note')
  }
  function patchNote(id: string, patch: Partial<Note>) {
    const s = latest.current
    const old = s.notes.find((n) => n.id === id)
    if (!old) return
    if (old.title || old.body) checkpoint(old)
    commit({
      ...s,
      notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, modified: Date.now() } : n)),
    })
  }
  function write(patch: Partial<Note>) {
    patchNote(selectedNote, patch)
  }
  async function pasteNote(asMap: boolean) {
    const target = board.current
    if (!target || !note) return
    try {
      const title = note.title || '未命名笔记'
      if (asMap) {
        const { parseMarkdownToDrawnix } = await import('@plait-board/markdown-to-drawnix')
        const mind = parseMarkdownToDrawnix('# ' + title + '\n' + note.body.replace(/^# /gm, '## '))
        mind.points = [[0, 0]]
        if (!mind.children.length && note.body.trim())
          throw Error('请用 ## 标题或 - 列表组织正文后再转换')
        if (target !== board.current) return
        insert(target, [mind])
      } else {
        const text = title + '\n' + note.body.replace(/^#+ /gm, '')
        if (text.length > 500) throw Error('便签限 500 字，请减少正文或转为导图')
        const lines = text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 14)), 0)
        insert(target, [sticky(text, 0, 0, 296, Math.max(140, lines * 28 + 36))])
      }
      setPanel(null)
      toast('已插入可编辑副本')
    } catch (err) {
      toast(err instanceof Error ? err.message : '转换失败')
    }
  }
  async function openFile(file: File) {
    setBusy(true)
    try {
      const s = latest.current
      const [next, info] = await importFile(file, s)
      // Every importer prepends new documents. Keep edits made during file I/O.
      const now = latest.current
      const boards = next.boards.slice(0, next.boards.length - s.boards.length)
      const notes = next.notes.slice(0, next.notes.length - s.notes.length)
      if (!boards.length && !now.boards.some((b) => b.id === s.current)) {
        for (const n of notes) n.boardId = ''
      }
      commit({
        ...now,
        boards: [...boards, ...now.boards],
        notes: [...notes, ...now.notes],
        current: boards.length ? next.current : now.current,
      })
      toast(info)
      setPanel(null)
    } catch (err) {
      toast(err instanceof SyntaxError ? '文件格式有误' : String((err as Error).message))
    } finally {
      setBusy(false)
    }
  }
  async function exportFile(kind: string) {
    const b = board.current!
    try {
      if (kind === 'png') await saveAsPng(b, current.title)
      if (kind === 'svg') await saveAsSvg(b, current.title)
      if (kind === 'excalidraw') {
        const { data, simplified } = await toExcalidraw(b)
        download(current.title + '.excalidraw', JSON.stringify(data))
        if (simplified) toast('已转换 ' + simplified + ' 个对象的样式或结构，原始画布仍保留')
      }
      if (kind === 'drawnix') download(current.title + '.drawnix', serializeAsJSON(b))
      if (kind === 'source' && current.source)
        download(current.title + '.原始.' + current.source.kind, originalBlob(current.source.blob))
      if (kind === 'mori') {
        const collections = await exportCollections(space.boards.map((b) => b.id))
        const { data, omitted } = await portableBackup(space, collections)
        download('森屿工作空间.mori.json', data)
        if (omitted) toast('已备份编辑内容。原文件合计超限，请另存导入原件')
      }
      if (kind === 'xmind' || kind === 'md') {
        download(current.title + '.' + kind, exportMap(kind, getTopics(b.children), current.title))
      }
      setPanel(null)
    } catch (err) {
      toast(['mori','xmind','md'].includes(kind) && err instanceof Error ? err.message : '文件导出失败，请检查内容')
    }
  }
  const hasMaps = current.children.some((el) => el.type === 'mind' || el.type === 'mindmap')
  const filter = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const found = space.notes.filter((n) => filter(n.title + ' ' + n.body))
  const papers = space.boards.filter(
    (b) =>
      filter(b.title) ||
      (query.trim() &&
        b.children.some(function matches(e: PlaitElement): boolean {
          function textOf(node: unknown): string {
            if (typeof node === 'string') return node
            if (Array.isArray(node)) return node.map(textOf).join(' ')
            if (!node || typeof node !== 'object') return ''
            if ('text' in node) return textOf(node.text)
            return 'children' in node && Array.isArray(node.children)
              ? node.children.map(textOf).join('')
              : ''
          }
          return filter(textOf([e.text, e.texts, e.data?.topic])) || !!e.children?.some(matches)
        })),
  )
  const activeTheme = current.theme?.themeColorMode || 'default'
  const zoom = current.viewport?.zoom ?? 1
  const gap = zoom * 20 * Math.pow(2, Math.round(-Math.log2(zoom)))
  return (
    <div
      ref={root}
      className={
        'workspace studio ' +
        paperStyle + ' ' +
        activeTheme +
        (viewOnly ? ' view-only' : '') +
        (zen ? ' zen' : '') +
        (panel ? ' panel-open' : '') +
        (hints ? '' : ' hints-off') +
        (laser ? ' laser-on' : '')
      }
      onDragOver={(e) => {
        if (
          Array.from(e.dataTransfer.items).some((i) => i.kind === 'file' && !i.type.startsWith('image/'))
        )
          e.preventDefault()
      }}
      onDropCapture={(e) => {
        if (viewOnly) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
        const file = e.dataTransfer.files[0]
        if (file && /\.(drawnix|json|excalidraw|md|markdown|xmind|opml|mm|mmap|smm|km|txt)$/i.test(file.name)) {
          e.preventDefault()
          e.stopPropagation()
          void openFile(file)
        }
      }}
      style={{ '--gap': gap + 'px' } as React.CSSProperties}
    >
      <WorkspaceTools.Provider value={{find,minimap,toggleMap,laser,toggleLaser,hints,toggleHints}}>
      <ElementLinks.Provider value={{paper:current.id,toast}}>
      <Drawnix
        key={current.id+':'+syncEpoch}
        readOnly={viewOnly}
        onSelectionChange={stats ? () => refreshSelection(v => v + 1) : undefined}
        value={current.children}
        viewport={current.viewport}
        initialToolState={{
          ...JSON.parse(preferences.getItem('mori-tool') || '{}'),
          pointer: PlaitPointerType.selection,
        }}
        onToolStateChange={(v) => {
          setTool(v.pointer)
          preferences.setItem('mori-tool', JSON.stringify(v))
        }}
        openWorkspaceFile={() => input.current?.click()}
        theme={current.theme}
        initialLanguage={(preferences.getItem('mori-lang') as 'zh') || 'zh'}
        onLanguageChange={(lang) => preferences.setItem('mori-lang', lang)}
        initialPreference={JSON.parse(preferences.getItem('mori-preference') || '{}')}
        onPreferenceChange={(v) => preferences.setItem('mori-preference', JSON.stringify(v))}
        insertNote={() => insert(board.current!, [sticky()])}
        afterInit={(b) => {
          board.current = b
          mountedPaper.current = current.id
          setMountedBoard(b)
          connectInk(b)
          installSceneTools(b)
          installViewTools(b, () => snap.current)
          if (!current.viewport && current.children.length) {
            requestAnimationFrame(() => {
              if (board.current !== b) return
              if (fitTablet(b)) return
              BoardTransforms.fitViewport(b)
              if (b.viewport.zoom > 1.28) BoardTransforms.updateZoom(b, 1.28)
            })
          }
        }}
        onChange={({ children, viewport, theme, operations }) => {
          if (!operations.length || operations.every((o) => o.type === 'set_selection')) return
          const b = board.current
          update(
            {
              children,
              theme,
              viewport: {
                ...viewport,
                origination: b ? getViewportOrigination(b) : viewport.origination,
              },
            },
            current.id,
          )
        }}
      />
      </ElementLinks.Provider>
      </WorkspaceTools.Provider>
      {mountedBoard && <SceneLayers board={mountedBoard}/>}
      {laser && mountedBoard && <Laser board={mountedBoard} close={()=>setLaser(false)}/>}
      <div
        className="mori-ui plait-board-attached"
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape' && !(e.target as Element).closest('.outline-row input,.mind-details textarea')) setPanel(null)
        }}
        onKeyUp={(e) => e.stopPropagation()}
      >
        {viewOnly && (
          <div className="view-exit dock">
            <button onClick={toggleView} title="Esc · Alt R"><Icon name="eye" />退出只读浏览</button>
            <button onClick={toggleStats} aria-label="画布统计" aria-pressed={stats} title="画布统计 · Alt /">
              <Icon name="table" />
            </button>
          </div>
        )}
        {stats && mountedBoard && !panel && !laser && !zen &&
          <CanvasStats board={mountedBoard} close={toggleStats} />}
        {!viewOnly && <>
        <button className="exit-focus dock" onClick={() => setZen(false)}>
          <Icon name="focus" />
          退出专注
        </button>
        <div className="identity dock">
          <button aria-label="切换画布" title="我的画布" onClick={() => toggle('projects')}>
            <svg className="tablet-only" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h12"/></svg>
            <img width="28" src="/mori.svg" alt="森屿" />
            <strong>{current.title}</strong>
            <Icon name="down" size={16} />
          </button>
          <span className={'saved' + (savingError ? ' error' : '')} title={status} aria-label={status}>
            <Icon name="save" size={19} />
            {savingError && status}
          </span>
        </div>
        <div className="side-tools dock">
          <PenSwitch />
          {(
            [
              ['outline', '导图大纲', 'outline'],
              ['assets', '素材与演示', 'assets'],
              ['history', '版本历史', 'history'],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              data-tip={label}
              aria-label={label}
              aria-pressed={panel === key}
              onClick={() => toggle(key)}
            >
              <Icon name={icon} size={19} />
            </button>
          ))}
          <button
            data-tip="专注模式"
            aria-label="专注模式"
            onClick={() => {
              setPanel(null)
              setZen(true)
            }}
          >
            <Icon name="focus" size={19} />
          </button>
        </div>
        <div className="right">
          <button
            className="dock collaborate"
            aria-label="协作"
            aria-pressed={panel === 'room'}
            onClick={() => toggle('room')}
          >
            <Icon name="people" size={19} />
            <span>协作</span>
          </button>
          <button
            className="dock asset-toggle"
            aria-label="打开素材库"
            title="素材与演示"
            aria-pressed={panel === 'assets'}
            onClick={() => toggle('assets')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden>
              <rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/>
            </svg>
          </button>
          <button
            className="dock library"
            aria-label="知识库"
            aria-pressed={panel === 'library' || panel === 'note'}
            title="知识库 · Ctrl K"
            onClick={() => toggle('library')}
          >
            <Icon name="book" size={19} />
            <span>知识库</span>
          </button>
          <button className="dock primary" onClick={() => toggle('export')}>
            <Icon name="export" />
            导出
          </button>
        </div>
        <div className="foot">
          <div className="dock settings with-paper">
            <button
              aria-label="图形风格"
              title="图形风格"
              aria-pressed={panel === 'ink'}
              onClick={() => toggle('ink')}
            >
              <Icon name="ink" size={19} />
            </button>
            <button
              title="画布样式 · 点阵、方格、横线"
              aria-label="画布样式"
              aria-expanded={panel === 'paper'}
              className={'paper-trigger' + (space.grid || panel === 'paper' ? ' chosen' : '')}
              onClick={() => toggle('paper')}
            >
              <Icon name="grid" size={16} />
            </button>
            <button aria-label="画布主题" title="画布主题" onClick={() => toggle('theme')}>
              <Icon name="theme" size={19} />
            </button>
          </div>
          <button className="dock help" title="快捷键" aria-label="快捷键" onClick={() => toggle('help')}>
            <Icon name="help" size={20} />
          </button>
        </div>
        <input
          hidden
          ref={input}
          type="file"
          accept=".xmind,.excalidraw,.drawnix,.json,.md,.markdown,.opml,.mm,.mmap,.smm,.km,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void openFile(f)
          }}
        />
        {minimap && !panel && !zen && !laser && mountedBoard && <Overview board={mountedBoard} close={toggleMap}/>}
        {panel==='find' && board.current && <CanvasFind key={current.id} board={board.current} onClose={()=>setPanel(null)}/>}
        {panel && panel!=='find' && (
          <section className={'pane dock ' + panel} aria-label="工作空间面板">
            <header>
              {['rename', 'templates', 'note'].includes(panel) && (
                <button
                  aria-label="返回"
                  onClick={() => setPanel(panel === 'note' ? 'library' : 'projects')}
                >
                  <Icon name="left" />
                </button>
              )}
              <b>
                {
                  {
                    account:'账号与同步',
                    history: '版本历史',
                    commands: '命令面板',
                    maps: '思维导图文件',
                    outline: '导图大纲',
                    room: '实时协作',
                    assets: '素材与演示',
                    projects: '我的画布',
                    templates: '新建画布',
                    rename: '重命名',
                    export: '导出',
                    library: '知识库',
                    note: '笔记',
                    help: '快捷键',
                    theme: '画布主题',
                    paper: '画布样式',
                    ink: '图形风格',
                  }[panel]
                }
              </b>
              <button aria-label="关闭面板" onClick={() => setPanel(null)}>
                <Icon name="close" />
              </button>
            </header>
            {panel === 'account' && <AccountPanel space={space} flush={flush}/>}
            {panel === 'ink' && board.current && (
              <InkPanel board={board.current} paper={current} setDefault={(patch) => update(patch)} />
            )}
            {panel === 'room' && <RoomLauncher paper={current} close={() => setPanel(null)} />}
            {panel === 'assets' && board.current && (
              <Assets board={board.current} paper={current} close={() => setPanel(null)} toast={toast} />
            )}
            {panel === 'commands' && board.current && <CommandMenu board={board.current}
              close={()=>setPanel(null)} commands={[
                ['打开文件','Ctrl O',()=>input.current?.click()],
                ['保存可编辑画布','Ctrl S',()=>void exportFile('drawnix')],
                ['新建画布','',()=>setPanel('templates')],
                ['导入思维导图','',()=>mapFiles('open')],
                ['导出思维导图','',()=>mapFiles('save'),!hasMaps],
                ['导图大纲','Alt O',()=>setPanel('outline')],
                ['查找画布文字','Ctrl F',find],
                ['导出图片与文件','',()=>setPanel('export')],
                ['版本历史','Alt H',()=>setPanel('history')],
                ['知识库','Ctrl K',()=>setPanel('library')],
                ['实时协作','',()=>setPanel('room')],
                ['素材与演示','',()=>setPanel('assets')],
                ['激光笔','K',toggleLaser],
                ['只读浏览','Alt R',toggleView],
                ['画布统计','Alt /',toggleStats],
                ['对象吸附','Alt S',toggleSnap],
                ['切换网格',"Ctrl '",()=>commit({...space,grid:!space.grid})],
                ['专注模式','Alt Z',()=>setZen(true)],
                ['缩略图','',toggleMap],
                ['画布主题','',()=>setPanel('theme')],
                ['画布样式','',()=>setPanel('paper')],
                ['图形风格','',()=>setPanel('ink')],
                ['快捷键与帮助','',()=>setPanel('help')],
              ]}/>}
            {panel === 'maps' && <MapFiles initial={mapTab} title={current.title} topics={getTopics(current.children)}
              complete={()=>setPanel(null)}
              apply={({title,roots,source},append)=>{
                const elements=mapElements(roots)
                if (append) {
                  if (!board.current || board.current.options.readonly) throw Error('请先退出只读浏览')
                  insert(board.current,elements)
                } else {
                  const next={...page(title,elements),source}
                  const now=latest.current
                  commit({...now,current:next.id,boards:[next,...now.boards]})
                }
                setPanel(null)
                toast(append?'已将导图插入当前画布':'已在新画布导入可编辑思维导图')
              }}/>}
            {panel === 'outline' && board.current && <>
              <Outline board={board.current} paper={current} toast={toast} />
              <div className="map-links">
                <button onClick={()=>mapFiles('open')}><Icon name="upload" size={16}/>导入导图</button>
                <button disabled={!hasMaps} onClick={()=>mapFiles('save')}><Icon name="export" size={16}/>导出导图</button>
              </div>
            </>}
            {panel === 'history' && <History paper={current} restore={restore} toast={toast} />}
            {panel === 'projects' && (
              <>
                <AccountLink/>
                <button className="primary wide" onClick={() => setPanel('templates')}>
                  <Icon name="plus" />
                  新建画布
                </button>
                <ToolbarMode onCustomize={()=>setPanel(null)}/>
                <Action icon="more" onClick={()=>setPanel('commands')} hint="Ctrl /">命令面板</Action>
                <Action icon="mind" onClick={()=>mapFiles('open')}>导入思维导图</Action>
                <Action icon="search" onClick={find} hint="Ctrl F">查找画布文字</Action>
                <Action icon="eye" onClick={toggleView} hint="Alt R">只读浏览</Action>
                <Action icon="table" onClick={toggleStats} hint="Alt /">{stats ? '隐藏画布统计' : '画布统计'}</Action>
                <Action icon="fit" onClick={toggleSnap} hint="Alt S">{snap.current ? '关闭对象吸附' : '开启对象吸附'}</Action>
                <Action icon="help" onClick={() => { setPanel(null); setGuide(true) }}>新手引导</Action>
                <div className="tablet-only tablet-projects">
                  <Action icon="export" onClick={()=>toggle('export')}>导出</Action>
                  <Action icon="outline" onClick={()=>toggle('outline')}>导图大纲</Action>
                  <Action icon="assets" onClick={()=>toggle('assets')}>素材与演示</Action>
                  <Action icon="history" onClick={()=>toggle('history')}>版本历史</Action>
                  <Action icon="focus" onClick={()=>{setPanel(null);setZen(true)}}>专注模式</Action>
                  <Action icon="ink" onClick={()=>toggle('ink')}>图形风格</Action>
                  <Action icon="grid" onClick={()=>commit({...space,grid:!space.grid})}>{space.grid?'隐藏网格':'显示网格'}</Action>
                  <Action icon="theme" onClick={()=>toggle('theme')}>画布主题</Action>
                </div>
                <div className="pages">
                  {space.boards.map((b) => (
                    <Action
                      key={b.id}
                      icon={b === current ? 'check' : 'board'}
                      onClick={() => change(b.id)}
                    >
                      {b.title}
                    </Action>
                  ))}
                </div>
                <hr />
                <Action
                  icon="pen"
                  onClick={() => {
                    setName(current.title)
                    setPanel('rename')
                  }}
                >
                  重命名
                </Action>
                <Action
                  icon="dup"
                  onClick={() => add(current.title + ' 副本', structuredClone(current.children))}
                >
                  复制画布
                </Action>
                <Action
                  icon="eye"
                  onClick={() => {
                    setPanel(null)
                    window.open(location.href, '_blank', 'noopener')
                  }}
                >
                  在新窗口实时预览
                </Action>
                <Action icon="upload" onClick={() => input.current?.click()}>
                  导入文件或备份
                </Action>
                <p>可以拖入白板、导图或备份。普通 Markdown 文件进入知识库，转成导图请选「导入思维导图」。</p>
                <hr />
                <Action icon="trash" onClick={remove}>
                  删除当前画布
                </Action>
              </>
            )}
            {panel === 'templates' && (
              <>
                <Action icon="plus" onClick={() => add('未命名画布')}>
                  空白画布
                </Action>
                <Action icon="mind" onClick={() => add('思维导图', [starterMind()])}>
                  思维导图
                </Action>
                <Action icon="flow" onClick={() => add('方案评审流程', flow())}>
                  流程图
                </Action>
                <Action icon="gallery" onClick={() => add('京都旅行计划', kyoto())}>
                  旅行计划示例
                </Action>
              </>
            )}
            {panel === 'rename' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim()) {
                    update({ title: name.trim() })
                    setPanel(null)
                  }
                }}
              >
                <input
                  autoFocus
                  maxLength={80}
                  value={name}
                  aria-label="画布名称"
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setName(e.target.value)}
                />
                <button className="wide primary" disabled={!name.trim()}>
                  保存
                </button>
              </form>
            )}
            {panel === 'export' && (
              <>
                {board.current && !!current.children.length && <ImageExport board={board.current} title={current.title} close={()=>setPanel(null)} toast={toast}/>}
                <Action icon="board" hint=".drawnix" onClick={() => exportFile('drawnix')}>
                  可编辑画布
                </Action>
                {current.source && (
                  <Action
                    icon="download"
                    hint={'.' + current.source.kind}
                    onClick={() => exportFile('source')}
                  >
                    下载导入原件
                  </Action>
                )}
                <Action
                  icon="pen"
                  hint=".excalidraw"
                  disabled={!current.children.length}
                  onClick={() => exportFile('excalidraw')}
                >
                  Excalidraw 场景
                </Action>
                <Action
                  icon="gallery"
                  hint=".png"
                  disabled={!current.children.length}
                  onClick={() => exportFile('png')}
                >
                  高清图片
                </Action>
                <Action
                  icon="gallery"
                  hint=".svg"
                  disabled={!current.children.length}
                  onClick={() => exportFile('svg')}
                >
                  矢量图片
                </Action>
                <hr />
                <Action icon="mind" hint=".xmind" disabled={!hasMaps} onClick={() => exportFile('xmind')}>
                  XMind 主题树
                </Action>
                <Action icon="outline" hint=".md" disabled={!hasMaps} onClick={() => exportFile('md')}>
                  Markdown 大纲
                </Action>
                <Action icon="files" disabled={!hasMaps} onClick={()=>mapFiles('save')}>更多导图格式</Action>
                <p>{hasMaps ? '可选择单张或全部导图，支持 FreeMind、OPML、思绪等格式。' : '插入思维导图后可导出大纲。'}</p>
                <hr />
                <Action icon="download" hint=".json" onClick={() => exportFile('mori')}>
                  备份全部画布和笔记
                </Action>
                <p>含收藏和画框，空间允许时附导入原件。历史与协作房间单独保存在本机。</p>
              </>
            )}
            {panel === 'library' && (
              <>
                <label className="find">
                  <Icon name="search" />
                  <input
                    placeholder="搜索笔记和画布"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                  />
                </label>
                <button className="wide primary" onClick={() => editNote()}>
                  <Icon name="plus" />
                  新建笔记
                </button>
                <Knowledge results={found} space={space} open={editNote} patch={patchNote} />
                <h4>画布 · {papers.length}</h4>
                {papers.map((b) => (
                  <Action
                    key={b.id}
                    icon="board"
                    hint={current === b ? '当前' : ''}
                    onClick={() => change(b.id)}
                  >
                    {b.title}
                  </Action>
                ))}
                {hasMaps && (
                  <>
                    <hr />
                    <Action
                      icon="outline"
                      onClick={() => {
                        const n = {
                          id: uid(),
                          title: current.title + ' · 大纲',
                          body: markdown(getTopics(current.children)),
                          boardId: current.id,
                        }
                        commit({ ...space, notes: [n, ...space.notes] })
                        editNote(n)
                      }}
                    >
                      提取当前导图为笔记
                    </Action>
                  </>
                )}
              </>
            )}
            {panel === 'note' && note && (
              <>
                <input
                  className="title"
                  value={note.title}
                  maxLength={100}
                  placeholder="笔记标题"
                  autoFocus
                  onChange={(e) => write({ title: e.target.value })}
                />
                <div className="note-meta">
                  状态
                  <select
                    aria-label="笔记状态"
                    value={note.stage || states[0]}
                    onChange={(e) => write({ stage: e.target.value })}
                  >
                    {states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <NoteBody key={note.id} note={note} notes={space.notes} write={write} open={editNote} />
                <div className="assoc">
                  <Icon name="link" />
                  <select
                    aria-label="关联画布"
                    value={note.boardId}
                    onChange={(e) => write({ boardId: e.target.value })}
                  >
                    <option value="">未关联画布</option>
                    {space.boards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                  {note.boardId && <button onClick={() => change(note.boardId)}>前往</button>}
                </div>
                <hr />
                <Action icon="mind" onClick={() => void pasteNote(true)}>
                  转为导图插入当前画布
                </Action>
                <Action icon="note" onClick={() => void pasteNote(false)}>
                  在当前画布贴便签
                </Action>
                <Action
                  icon="download"
                  onClick={() => download((note.title || '笔记') + '.md', note.body)}
                >
                  下载 Markdown
                </Action>
                <Action
                  icon="trash"
                  onClick={async () => {
                    if (confirm('确认将这篇笔记移到回收站？')) {
                      try {
                        await record(note, '已移入回收站', true)
                      } catch {
                        toast('未能保存至回收站，已取消删除')
                        return
                      }
                      commit({
                        ...latest.current,
                        notes: latest.current.notes.filter((n) => n.id !== note.id),
                      })
                      setPanel('library')
                    }
                  }}
                >
                  删除笔记
                </Action>
              </>
            )}
            {panel === 'paper' && (
              <>
                <PaperStyles value={paperStyle} onSelect={grid => {
                  if (grid !== space.grid) commit({ ...space, grid })
                  setPanel(null)
                }} />
                <Action icon="grid" hint="Ctrl '" onClick={() => {
                  commit({ ...space, grid: !space.grid })
                  setPanel(null)
                }}>{space.grid ? '隐藏网格' : '显示网格'}</Action>
              </>
            )}
            {panel === 'theme' &&
              themes.map(([mode, title, color]) => (
                <button
                  className="action"
                  key={mode}
                  onClick={() => {
                    BoardTransforms.updateThemeColor(board.current!, mode as ThemeColorMode)
                    setPanel(null)
                  }}
                >
                  <i style={{ background: color }} />
                  <span>{title}</span>
                  {activeTheme === mode && <Icon name="check" />}
                </button>
              ))}
            {panel === 'help' && (
              <>
                <p>
                  双指拖动或捏合画布，双指轻点撤销，三指轻点重做。首次检测到笔尖时自动开启「仅用笔绘制」，抬笔后双指移动画布。手形工具仍可单指平移，选择工具可单指编辑。点笔形按钮可恢复手指绘制。
                </p>
                {shortcuts.map(([action, key]) => (
                  <div className="keys" key={action}>
                    {action}
                    <kbd>{key}</kbd>
                  </div>
                ))}
                <hr />
                <p>
                  森屿白板 · 本地工作空间
                  <br />
                  文件只保存在此浏览器，请定期导出备份。
                </p>
              </>
            )}
          </section>
        )}
        {!current.children.length && !panel && !laser && tool === PlaitPointerType.selection && (
          <div className="blank">
            <img width="48" src="/mori.svg" alt="" />
            <h2>从一个想法开始</h2>
            <button className="dock" onClick={() => insert(board.current!, [starterMind()])}>
              <Icon name="mind" />
              思维导图
            </button>
            <button className="dock" onClick={() => insert(board.current!, flow())}>
              <Icon name="flow" />
              流程图
            </button>
          </div>
        )}
        {!panel && !laser && !zen && (guide || (!current.children.length && hints && tool === PlaitPointerType.selection)) &&
          <CanvasGuide key={current.id} requested={guide} close={() => setGuide(false)} />}
        </>}
        {(message || busy) && (
          <div className="message" role="status">
            {busy ? '正在读取文件…' : message}
          </div>
        )}
      </div>
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
const route = location.hash
window.addEventListener('hashchange', () => {
  if (route.startsWith('#room=') || location.hash.startsWith('#room=')) location.reload()
})
root.render(
  route.startsWith('#room=') ? <RoomEditor /> :
    new URLSearchParams(location.search).get('upgrade') === '1' ? <LocalUpgrade /> : <Session editor={App} />,
)
