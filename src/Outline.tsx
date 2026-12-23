import { useState } from 'react'
import { usePanelViewport } from './usePanelViewport'
import { addSelectedElement, BoardTransforms, clearSelectedElement, getSelectedElements, PlaitBoard, PlaitHistoryBoard, Transforms } from '@plait/core'
import { createMindElement, getMindElementCenter, getRootLayout, type MindElement, MindTransforms, PlaitMind } from '@plait/mind'
import { layouts } from '../packages/drawnix/src/components/toolbar/popup-toolbar/mind-actions'
import { getNote, MindDetails, topicMarkers } from './mindTools'
import { isLocked } from './objectLocks'
import { Node, Text } from 'slate'
import { Icon, type SymbolName } from './icons'
import { insert, starterMind, type Paper } from './scene'
import './outline.css'

type Props = { board: PlaitBoard; paper: Paper; toast: (message: string) => void }
type Row = { node: MindElement; path: number[]; parent?: Row }

function rowsFor(paper: Pick<Paper, 'children'>) {
  const rows: Row[] = []
  function add(row: Row) {
    rows.push(row)
    row.node.children.forEach((node, index) => add({ node, path: [...row.path, index], parent: row }))
  }
  paper.children.forEach((node, i) => {
    if (PlaitMind.isMind(node)) add({ node, path: [i] })
  })
  return rows
}

// Keep existing runs and link wrappers intact when changing a topic from the outline.
function renamedTopic(node: MindElement, next: string) {
  const topic = structuredClone(node.data.topic)
  const old = Node.string(topic)
  let start = 0,
    suffix = 0
  while (start < old.length && old[start] === next[start]) start++
  while (
    suffix < Math.min(old.length, next.length) - start &&
    old[old.length - 1 - suffix] === next[next.length - 1 - suffix]
  )
    suffix++
  let offset = 0,
    inserted = false
  for (const [leaf] of Node.texts(topic)) {
    const end = offset + leaf.text.length
    const replacement = !inserted && start <= end ? next.slice(start, next.length - suffix) : ''
    if (start <= end) inserted = true
    leaf.text =
      leaf.text.slice(0, Math.max(0, start - offset)) +
      replacement +
      leaf.text.slice(Math.max(0, old.length - suffix - offset))
    offset = end
  }
  return topic
}

function deepest(node: MindElement): number {
  return node.children.reduce((n, child) => Math.max(n, 1 + deepest(child)), 0)
}

function newTopic(sibling?: MindElement) {
  const fresh = createMindElement('新主题', {})
  if (sibling) {
    const { fill, branchColor, branchWidth, branchShape, strokeColor, shape } = sibling
    Object.assign(fresh, { fill, branchColor, branchWidth, branchShape, strokeColor, shape })
    const leaf = sibling.data.topic.children[0]
    if (Text.isText(leaf)) Object.assign(fresh.data.topic.children[0], leaf, { text: '新主题' })
  }
  return fresh
}

export function Outline({ board, paper, toast }: Props) {
  const [active, setActive] = useState(() => getSelectedElements(board)[0]?.id ?? '')
  const [editing, setEditing] = useState('')
  const rows = rowsFor(paper)
  function hidden(row: Row) {
    for (let r = row.parent; r; r = r.parent) if (r.node.isCollapsed) return true
    return false
  }
  const selected = rows.find(r => r.node.id === active && !hidden(r)) ?? rows[0]
  const root = paper.children[selected?.path[0]] as PlaitMind
  const index = selected?.path[selected.path.length - 1]
  const writable = (r: Row) => {
    const map = board.children[r.path[0]]
    return !!map && !PlaitBoard.isReadonly(board) && !isLocked(board,map)
  }
  const disabled = !selected || !writable(selected)
  const current = (id: string) => rowsFor(board).find((r) => r.node.id === id)

  usePanelViewport(board)

  function reveal(row: Row) {
    if (!writable(row)) return
    for (let r: Row | undefined = row; r; r = r.parent) {
      if (r.node.isCollapsed) Transforms.setNode(board, { isCollapsed: false }, r.path)
    }
  }

  function focusNode(row: Row) {
    setActive(row.node.id)
    if (row.parent) reveal(row.parent)
    requestAnimationFrame(() => {
      const item = current(row.node.id)
      if (!item || hidden(item) || !document.querySelector('.outline-tree')) return
      const [x, y] = getMindElementCenter(item.node)
      const bounds = PlaitBoard.getBoardContainer(board).getBoundingClientRect()
      const width = document.querySelector('.outline-tree')?.closest('.pane')?.clientWidth ?? 0
      const zoom = Math.max(0.75, board.viewport.zoom)
      const visible = bounds.width - width > 180 ? bounds.width - width : bounds.width
      BoardTransforms.updateViewport(board, [x - visible / 2 / zoom, y - bounds.height / 2 / zoom], zoom)
      clearSelectedElement(board)
      if (writable(item)) Transforms.addSelectionWithTemporaryElements(board, [item.node])
    })
  }

  function rename(id: string, text: string) {
    setEditing('')
    const row = current(id)
    if (!row || !writable(row) || !text.trim() || text === Node.string(row.node.data.topic)) return
    const data = { ...row.node.data, topic: renamedTopic(row.node, text.trim()) }
    Transforms.setNode(board, { data }, row.path)
  }
  function insertAt(parent: Row, index: number) {
    if (parent.path.length >= 64) return toast('导图层级已达上限')
    reveal(parent)
    clearSelectedElement(board)
    const sibling = parent.node.children[index - 1] ?? parent.node.children[0]
    const fresh = newTopic(sibling)
    Transforms.insertNode(board, fresh, [...parent.path, index])
    setActive(fresh.id)
    setEditing(fresh.id)
  }
  function updateDetails(changes: Partial<MindElement['data'] & { moriNote: string }>) {
    const row = current(selected.node.id)
    if (!row || !writable(row)) return
    const data = { ...row.node.data, ...changes }
    if (!data.emojis?.length) delete data.emojis
    if (!data.moriNote) delete data.moriNote
    Transforms.setNode(board, { data }, row.path)
  }

  function fold(row: Row, collapsed: boolean) {
    if (!writable(row)) return
    clearSelectedElement(board)
    setActive(row.node.id)
    Transforms.setNode(board, { isCollapsed: collapsed }, row.path)
  }

  function expandTo(depth: number) {
    const row = current(selected.node.id)
    if (!row || !writable(row)) return
    const root = row.path[0]
    const changes = rowsFor(board).filter(r => r.path[0] === root && r.node.children.length &&
      !!r.node.isCollapsed !== (r.path.length === depth))
    if (!changes.length) return
    clearSelectedElement(board)
    PlaitHistoryBoard.withNewBatch(board, () => {
      for (const r of changes) Transforms.setNode(board, { isCollapsed: r.path.length === depth }, r.path)
    })
    let next = row
    while (depth && next.parent && next.path.length > depth) next = next.parent
    setActive(next.node.id)
  }

  function setLayout(value: string) {
    const row = current(selected.node.id)
    const layout = layouts.find(option => option.value === value)
    if (!row || !layout || !writable(row)) return
    const root = board.children[row.path[0]]
    if (!PlaitMind.isMind(root) || getRootLayout(root) === layout.value) return
    clearSelectedElement(board)
    addSelectedElement(board, root)
    PlaitHistoryBoard.withNewBatch(board, () => MindTransforms.setLayout(board, layout.value))
    setActive(root.id)
  }

  function adjust(direction: 'in' | 'out' | 'delete' | 'child' | 'sibling' | 'parent' | 'up' | 'down') {
    const row = current(selected.node.id)
    if (!row || !writable(row)) return
    const { parent, path, node } = row
    const index = path[path.length - 1]
    if (['parent','child','sibling'].includes(direction) &&
        rows.length + board.children.filter(element => !PlaitMind.isMind(element)).length >= 10000) {
      return toast('当前画布已达到对象数量上限')
    }
    if (['in', 'parent'].includes(direction) && path.length + deepest(node) >= 64) {
      return toast('导图层级已达上限')
    }
    // Summaries reference a range of sibling indexes, which cannot be moved independently.
    const hasSummary = (r?: Row) => r?.node.children.some(child => child.start != null && child.end != null)
    if (hasSummary(direction === 'child' ? row : parent) || (direction === 'out' && hasSummary(parent?.parent))) {
      return toast('该层包含概要，请先在画布上调整概要范围')
    }
    if (direction === 'child') return insertAt(row, node.children.length)
    if (direction === 'sibling' && parent) return insertAt(parent, index + 1)
    if (direction === 'delete') {
      if ((!parent || node.children.length) && !confirm('删除此主题和全部子主题？')) return
      clearSelectedElement(board)
      Transforms.removeNode(board, path)
      setActive(parent?.node.id ?? '')
      return
    }
    if (!parent) return
    clearSelectedElement(board)
    PlaitHistoryBoard.withNewBatch(board, () => {
      if (direction === 'in' && index > 0) {
        const prev = parent.node.children[index - 1]
        reveal({ node: prev, path: [...parent.path, index - 1], parent })
        Transforms.moveNode(board, path, [...parent.path, index - 1, prev.children.length])
      } else if (direction === 'out' && parent.parent) {
        Transforms.moveNode(board, path, [...parent.parent.path, path[path.length - 2] + 1])
      } else if (direction === 'parent') {
        const outer = newTopic(node)
        outer.children = [node]
        Transforms.removeNode(board, path)
        Transforms.insertNode(board, outer, path)
        setActive(outer.id)
        setEditing(outer.id)
      } else if (direction === 'up' || direction === 'down') {
        // Move the earlier sibling after its neighbour to preserve the subtree and undo path.
        const first = direction === 'up' ? index - 1 : index
        if (first < 0 || first + 1 >= parent.node.children.length) return
        Transforms.moveNode(board, [...parent.path, first], [...parent.path, first + 1])
        requestAnimationFrame(() => document.querySelector('.outline-row[data-current="true"]')?.scrollIntoView({block:'nearest'}))
      }
    })
  }
  function action(label: string, icon: SymbolName, run: () => void, blocked = false) {
    return (
      <button type="button" title={label} aria-label={label} disabled={disabled || blocked} onClick={run}>
        <Icon name={icon} size={16} />
      </button>
    )
  }
  return (
    <div className="outline-tree" onKeyDown={(e) => e.stopPropagation()}>
      {selected && <div className="mind-map-controls">
        <select aria-label="导图布局" value={getRootLayout(root)} disabled={disabled}
          onChange={event => setLayout(event.target.value)}>
          {layouts.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <div role="group" aria-label="显示层级">
          {[2,3,0].map(depth => <button type="button" key={depth} disabled={disabled}
            aria-label={depth ? '展开至第' + depth + '层' : '展开全部主题'}
            onClick={() => expandTo(depth)}>{depth ? depth+' 层' : '全部展开'}</button>)}
        </div>
      </div>}
      <div className="outline-actions">
        {selected && <>
          {action('编辑主题', 'pen', () => setEditing(selected.node.id))}
          {action('新增子主题', 'mind', () => adjust('child'))}
          {action('新增同级主题', 'plus', () => adjust('sibling'), !selected.parent)}
          {action('插入父主题', 'flow', () => adjust('parent'), !selected.parent)}
          {action('提升层级', 'left', () => adjust('out'), !selected.parent?.parent)}
          {action('降低层级', 'left', () => adjust('in'), !selected.parent || index === 0)}
          {action('上移分支', 'down', () => adjust('up'), !selected.parent || index === 0)}
          {action('下移分支', 'down', () => adjust('down'), !selected.parent || index + 1 === selected.parent.node.children.length)}
          {action('删除主题', 'trash', () => adjust('delete'))}
        </>}
      </div>
      {selected && <MindDetails key={selected.node.id} node={selected.node} disabled={disabled} update={updateDetails}/>}
      {!selected && <p>当前画布没有导图。新建一张后，可在这里编辑主题。</p>}
      <div className="outline-list">
        {rows
          .filter((r) => !hidden(r))
          .map((row) => {
            const { node, path } = row
            const title = Node.string(node.data.topic)
            const closed = !!node.isCollapsed
            const markers = topicMarkers(node)
            const note = getNote(node)
            return (
              <div
                key={node.id}
                data-level={path.length}
                data-current={selected === row}
                className="outline-row"
                style={{ paddingLeft: Math.min(130, 13 * (path.length - 1)) }}
              >
                {node.children.length ? (
                  <button
                    className="outline-toggle"
                    aria-label={closed ? '展开主题' : '折叠主题'}
                    aria-expanded={!closed}
                    disabled={!writable(row)}
                    onClick={() => fold(row, !closed)}
                  >
                    <Icon name={closed ? 'left' : 'down'} size={14} />
                  </button>
                ) : (
                  <span className="outline-dot" style={{ color: node.branchColor || '#989ab1' }}>
                    •
                  </span>
                )}
                {editing === node.id ? (
                  <input
                    aria-label="主题名称"
                    defaultValue={title}
                    autoFocus
                    onFocus={(e) => {
                      e.target.select()
                      e.target.scrollIntoView({ block: 'nearest' })
                    }}
                    onBlur={(e) => rename(node.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return
                      if (e.key === 'Escape') e.currentTarget.value = title
                      if (e.key === 'Escape' || e.key === 'Enter') {
                        e.preventDefault()
                        e.currentTarget.blur()
                      }
                    }}
                  />
                ) : (
                  <button
                    className="outline-label"
                    title={note ? title + '\n' + note : title}
                    onClick={() => focusNode(row)}
                    onDoubleClick={() => writable(row) && setEditing(node.id)}
                  >
                    {title || '未命名主题'}
                  </button>
                )}
                {!!markers.length && <span className="mind-markers">{markers.map(mark=>mark.name).join(' ')}</span>}
                {note && <span className="mind-note-pin" title={note}><Icon name="note" size={14}/></span>}
              </div>
            )
          })}
      </div>
      <div className="mind-footer">
        <span>{disabled && selected ? '导图已锁定' : selected ? rows.length + ' 个主题 · 双击编辑' : ''}</span>
        <button type="button" className="outline-new" onClick={() => insert(board, [starterMind()])}>
          <Icon name="plus" size={15}/>新建导图
        </button>
      </div>
    </div>
  )
}
