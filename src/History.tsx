import {dbName} from './profile'
import localforage from 'localforage'
import { useEffect, useState } from 'react'
import { type Paper, type Note, uid } from './scene'
import { Icon } from './icons'
import { savePapers } from './originals'

type Revision = { key: string; time: number; reason: string; entity: Paper | Note; deleted: boolean }
const log = localforage.createInstance({ name: dbName()+'History', storeName: 'revisions' })
let pending = Promise.resolve()
export function record(entity: Paper | Note, reason: string, deleted = false) {
  const rev: Revision = { key: uid(), time: Date.now(), entity: structuredClone(entity), reason, deleted }
  const job = pending.then(async () => {
    // Cap automatic entries per document. Keep named revisions and recovered files until explicitly removed.
    const keys = await log.keys()
    const prefix = entity.id + '/auto/'
    const auto = reason === '自动快照'
    const key = (auto ? prefix : entity.id + '/saved/') + rev.time + '-' + rev.key
    if ('body' in rev.entity) await log.setItem(key, { ...rev, key })
    else await savePapers([rev.entity],([entity])=>log.setItem(key,{...rev,key,entity}))
    if (auto) {
      const older = keys
        .filter((k) => k.startsWith(prefix))
        .sort()
        .reverse()
        .slice(9)
      for (const item of older) await log.removeItem(item)
    }
  })
  pending = job.catch(() => {})
  return job
}
export function History({
  paper,
  restore,
  toast,
}: {
  paper: Paper
  restore: (entity: Paper | Note) => void
  toast: (m: string) => void
}) {
  const [list, setList] = useState<Revision[]>([])
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'this' | 'all' | 'deleted'>('this')
  const [busy, setBusy] = useState(false)
  async function refresh() {
    await pending
    const items: Revision[] = []
    await log.iterate<Revision, void>((value) => {
      items.push(value)
    })
    setList(items.sort((a, b) => b.time - a.time))
  }
  useEffect(() => {
    void refresh().catch(() => toast('无法读取历史记录'))
  }, [paper.id])
  async function save() {
    setBusy(true)
    try {
      await record(paper, name.trim() || '手动保存')
      setName('')
      setScope('this')
      await refresh()
      toast('已保存当前版本')
    } catch {
      toast('版本保存失败，请检查本机存储空间')
    } finally {
      setBusy(false)
    }
  }
  const visible = list.filter((r) =>
    scope === 'deleted' ? r.deleted : !r.deleted && (scope === 'all' || r.entity.id === paper.id),
  )
  return (
    <>
      <form
        className="version-save"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <input
          placeholder="版本说明（可选）"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="primary" disabled={busy}>
          保存版本
        </button>
      </form>
      <div className="segments">
        {(['this', 'all', 'deleted'] as const).map((s, i) => (
          <button aria-pressed={scope === s} key={s} onClick={() => setScope(s)}>
            {['当前画布', '全部版本', '回收站'][i]}
          </button>
        ))}
      </div>
      {visible.length === 0 && (
        <p>{scope === 'deleted' ? '暂无删除记录' : '尚未保存版本。可先保存当前画布，再继续编辑。'}</p>
      )}
      {visible.map((r) => (
        <div className="revision" key={r.key}>
          <Icon name={'body' in r.entity ? 'page' : 'board'} />
          <div>
            <b>{r.entity.title || '未命名'}</b>
            <small>
              {r.reason} ·{' '}
              {'body' in r.entity ? r.entity.body.length + ' 字' : r.entity.children.length + ' 个对象'}
            </small>
            <small>{new Date(r.time).toLocaleString('zh-CN', { hour12: false })}</small>
          </div>
          <button className="restore" onClick={() => restore(r.entity)}>
            恢复副本
          </button>
          <button
            title="永久删除记录"
            aria-label="永久删除记录"
            onClick={async () => {
              if (!confirm('永久删除这条记录？该操作无法撤销。')) return
              try {
                await log.removeItem(r.key)
                await refresh()
              } catch {
                toast('无法删除记录')
              }
            }}
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      <p>每份内容保留最近 10 个自动快照。手动版本与回收站单独保存在此浏览器。恢复会创建副本。</p>
    </>
  )
}
