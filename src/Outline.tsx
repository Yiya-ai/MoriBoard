import { useState } from 'react'
import { usePanelViewport } from './usePanelViewport'
import { BoardTransforms, clearSelectedElement, PlaitBoard, Transforms } from '@plait/core'
import { createMindElement, getMindElementCenter, PlaitMind, type MindElement } from '@plait/mind'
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

export function Outline({ board, paper, toast }: Props) {
  const [active, setActive] = useState('')
  const [editing, setEditing] = useState('')
  const [folded, setFolded] = useState(new Set<string>())
  const rows = rowsFor(paper)
  const selected = rows.find((r) => r.node.id === active) ?? rows[0]
  const current = (id: string) => rowsFor(board).find((r) => r.node.id === id)

  usePanelViewport(board)

  function reveal(row: Row) {
    setFolded((prev) => {
      const next = new Set(prev)
      for (let r: Row | undefined = row; r; r = r.parent) next.delete(r.node.id)
      return next
    })
    for (let r: Row | undefined = row; r; r = r.parent) {
      if (r.node.isCollapsed) Transforms.setNode(board, { isCollapsed: false }, r.path)
    }
  }

  function focusNode(row: Row) {
    setActive(row.node.id)
    if (row.parent) reveal(row.parent)
    requestAnimationFrame(() => {
      const item = current(row.node.id)
      if (!item || !document.querySelector('.outline-tree')) return
      const [x, y] = getMindElementCenter(item.node)
      const bounds = PlaitBoard.getBoardContainer(board).getBoundingClientRect()
      const width = document.querySelector('.outline-tree')?.closest('.pane')?.clientWidth ?? 0
      const zoom = Math.max(0.75, board.viewport.zoom)
      const visible = bounds.width - width > 180 ? bounds.width - width : bounds.width
      BoardTransforms.updateViewport(board, [x - visible / 2 / zoom, y - bounds.height / 2 / zoom], zoom)
      clearSelectedElement(board)
      Transforms.addSelectionWithTemporaryElements(board, [item.node])
    })
  }

  function rename(id: string, text: string) {
    setEditing('')
    const row = current(id)
    if (!row || !text.trim() || text === Node.string(row.node.data.topic)) return
    const data = { ...row.node.data, topic: renamedTopic(row.node, text.trim()) }
    Transforms.setNode(board, { data }, row.path)
  }
  function insertAt(parent: Row, index: number) {
    if (parent.path.length >= 64) return toast('导图层级已达上限')
    reveal(parent)
    clearSelectedElement(board)
    const sibling = parent.node.children[index - 1] ?? parent.node.children[0]
    const fresh = createMindElement('新主题', {})
    if (sibling) {
      const { fill, branchColor, branchWidth, branchShape, strokeColor, shape } = sibling
      Object.assign(fresh, { fill, branchColor, branchWidth, branchShape, strokeColor, shape })
      const leaf = sibling.data.topic.children[0]
      if (Text.isText(leaf)) Object.assign(fresh.data.topic.children[0], leaf, { text: '新主题' })
    }
    Transforms.insertNode(board, fresh, [...parent.path, index])
    setActive(fresh.id)
    setEditing(fresh.id)
  }
  function adjust(direction: 'in' | 'out' | 'delete' | 'child' | 'sibling') {
    const row = current(selected.node.id)
    if (!row) return
    const { parent, path, node } = row
    const index = path[path.length - 1]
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
    if (direction === 'in' && index > 0) {
      const prev = parent.node.children[index - 1]
      reveal({ node: prev, path: [...parent.path, index - 1], parent })
      Transforms.moveNode(board, path, [...parent.path, index - 1, prev.children.length])
    } else if (direction === 'out' && parent.parent) {
      Transforms.moveNode(board, path, [...parent.parent.path, path[path.length - 2] + 1])
    }
  }
  function action(label: string, icon: SymbolName, run: () => void, disabled = false) {
    return (
      <button type="button" title={label} aria-label={label} disabled={disabled} onClick={run}>
        <Icon name={icon} size={16} />
      </button>
    )
  }
  function hidden(row: Row) {
    for (let r = row.parent; r; r = r.parent) if (folded.has(r.node.id)) return true
    return false
  }
  return (
    <div className="outline-tree" onKeyDown={(e) => e.stopPropagation()}>
      <div className="outline-actions">
        {selected && (
          <>
            {action('编辑主题', 'pen', () => setEditing(selected.node.id))}
            {action('新增子主题', 'mind', () => adjust('child'))}
            {action('新增同级主题', 'plus', () => adjust('sibling'), !selected.parent)}
            {action('提升层级', 'left', () => adjust('out'), !selected.parent?.parent)}
            {action(
              '降低层级',
              'left',
              () => adjust('in'),
              !selected.parent || selected.path[selected.path.length - 1] === 0,
            )}
            {action('删除主题', 'trash', () => adjust('delete'))}
          </>
        )}
        <button className="outline-new" onClick={() => insert(board, [starterMind()])}>
          新建导图
        </button>
      </div>
      {!selected && <p>当前画布没有导图。新建一张后，可在这里编辑主题。</p>}
      <div className="outline-list">
        {rows
          .filter((r) => !hidden(r))
          .map((row) => {
            const { node, path } = row
            const title = Node.string(node.data.topic)
            const closed = folded.has(node.id)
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
                    onClick={() => {
                      const next = new Set(folded)
                      if (closed) next.delete(node.id)
                      else next.add(node.id)
                      setActive(node.id)
                      setFolded(next)
                    }}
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
                    title={title}
                    onClick={() => focusNode(row)}
                    onDoubleClick={() => setEditing(node.id)}
                  >
                    {title || '未命名主题'}
                  </button>
                )}
              </div>
            )
          })}
      </div>
      {selected && <p>单击定位，双击编辑。更改会同步到画布。</p>}
    </div>
  )
}
