import { useState } from 'react'
import type { Note, Space } from './scene'
import { Icon } from './icons'

export const states = ['待整理', '进行中', '已完成'] as const
type Props = {
  space: Space
  results: Note[]
  open: (n: Note) => void
  patch: (id: string, fields: Partial<Note>) => void
}
export function Knowledge({ space, results, open, patch }: Props) {
  const [mode, setMode] = useState<'list' | 'table'>('list')
  const [stage, setStage] = useState('')
  const [linked, setLinked] = useState(false)
  const [sort, setSort] = useState<'recent' | 'title'>('recent')
  const rows = results.filter(
    (n) => (!stage || (n.stage || states[0]) === stage) && (!linked || n.boardId === space.current),
  )
  rows.sort((a, b) =>
    sort === 'title' ? a.title.localeCompare(b.title, 'zh-CN') : (b.modified || 0) - (a.modified || 0),
  )
  return (
    <>
      <div className="views">
        <h4>笔记 · {rows.length}</h4>
        <button
          title="仅当前画布"
          aria-label="仅当前画布"
          aria-pressed={linked}
          onClick={() => setLinked(!linked)}
        >
          <Icon name="link" size={16} />
        </button>
        <button
          title="列表视图"
          aria-label="列表视图"
          aria-pressed={mode === 'list'}
          onClick={() => setMode('list')}
        >
          <Icon name="outline" size={16} />
        </button>
        <button
          title="表格视图"
          aria-label="表格视图"
          aria-pressed={mode === 'table'}
          onClick={() => setMode('table')}
        >
          <Icon name="table" size={16} />
        </button>
      </div>
      <div className="filters">
        <select aria-label="按状态筛选" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">全部状态</option>
          {states.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="笔记排序"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
        >
          <option value="recent">最近修改</option>
          <option value="title">标题排序</option>
        </select>
      </div>
      {!rows.length ? (
        <p>暂无匹配笔记</p>
      ) : mode === 'table' ? (
        <div className="notetable">
          <div>
            <b>笔记</b>
            <b>状态</b>
            <b>关联画布</b>
          </div>
          {rows.map((n) => (
            <div key={n.id}>
              <button onClick={() => open(n)}>{n.title || '未命名笔记'}</button>
              <select
                aria-label={'状态 ' + n.title}
                value={n.stage || states[0]}
                onChange={(e) => patch(n.id, { stage: e.target.value })}
              >
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label={'画布 ' + n.title}
                value={n.boardId}
                onChange={(e) => patch(n.id, { boardId: e.target.value })}
              >
                <option value="">无</option>
                {space.boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      ) : (
        rows.map((n) => (
          <button key={n.id} className="preview" onClick={() => open(n)}>
            <Icon name="page" />
            <span>
              <b>{n.title || '未命名笔记'}</b>
              <small>{n.body.replace(/[#\n-]/g, ' ') || '暂无正文'}</small>
            </span>
            {n.stage && (
              <small className={'state state-' + states.indexOf(n.stage as (typeof states)[number])}>
                {n.stage}
              </small>
            )}
          </button>
        ))
      )}
    </>
  )
}
