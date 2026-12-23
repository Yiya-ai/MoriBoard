import { useEffect, useRef, useState } from 'react'
import { exportCollections } from './Assets'
import { download, loadStored, mergeBackup, portableBackup, store } from './storage'
import './local-upgrade.css'

const secure = location.protocol === 'https:'
const https = 'https://' + location.host
const http = 'http://' + location.host
const ready = 'mori:upgrade-ready'
const done = 'mori:upgrade-done'
const transfer = 'mori:upgrade-backup'

type Copy = { data: string; omitted: boolean }
const explain = (e: unknown) => e instanceof Error ? e.message : '无法读取本机数据，请检查浏览器存储权限。'

function Source() {
  const popup = useRef<Window | null>(null)
  const [backup, setBackup] = useState<Copy>()
  const [status, setStatus] = useState('正在读取本机白板…')
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    async function prepare() {
      const space = await loadStored()
      if (!space) return location.replace(https + '/')
      const collections = await exportCollections(space.boards.map(b => b.id))
      setBackup(await portableBackup(space, collections))
      setStatus(`本机有 ${space.boards.length} 张画布、${space.notes.length} 篇笔记。迁移只在此浏览器内进行，无需上传。`)
    }
    void prepare().catch(e => setStatus(explain(e)))
  }, [])

  useEffect(() => {
    function reply(e: MessageEvent) {
      const receiver = popup.current
      if (!receiver || e.source !== receiver || e.origin !== https) return
      if (e.data === ready && backup) {
        receiver.postMessage({ type: transfer, ...backup }, https)
        setStatus('请在新打开的 HTTPS 页面确认合并。')
      } else if (e.data === done) {
        popup.current = null
        setFinished(true)
        setStatus('迁移完成。今后请使用 HTTPS 入口，旧版数据仍在本机。')
      }
    }
    window.addEventListener('message', reply)
    return () => window.removeEventListener('message', reply)
  }, [backup])

  function start() {
    popup.current = window.open(https + '/?upgrade=1', '_blank')
    setStatus(popup.current ? '正在连接 HTTPS 白板…' : '浏览器已拦截弹窗。请允许弹窗，或下载备份并在 HTTPS 白板中导入。')
  }

  return <>
    <h1>{finished ? '迁移完成' : '把白板带到 HTTPS'}</h1>
    <p role="status">{status}</p>
    {backup?.omitted && <p className="upgrade-warning">原附件合计超限，迁移和备份只含可编辑内容。请在旧版另存导入原件。</p>}
    {backup && <div className="upgrade-actions">
      {!finished && <button className="primary" onClick={start}>迁移到 HTTPS</button>}
      <button onClick={() => download('森屿工作空间.mori.json', backup.data)}>下载备份</button>
    </div>}
    <p className="upgrade-note">旧版的历史快照与画笔偏好保留在原地址。请先在其他旧版标签页保存修改，再刷新此页迁移。</p>
    <footer><a href="/index.html">打开旧版白板</a><a href={https + '/'}>直接进入 HTTPS</a></footer>
  </>
}

function Destination() {
  const [copy, setCopy] = useState<Copy>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('等待旧版白板发送备份…')
  const source = useRef<Window | null>(window.opener)

  useEffect(() => {
    const sender = source.current
    if (!sender) {
      setStatus('请从旧版白板发起迁移，或在 HTTPS 白板中导入下载的备份。')
      return
    }
    const timeout = window.setTimeout(() => setStatus('未收到备份。请返回旧版重试，或下载备份后手动导入。'), 20000)
    function receive(e: MessageEvent) {
      if (e.origin !== http || e.source !== sender || e.data?.type !== transfer) return
      window.clearTimeout(timeout)
      window.removeEventListener('message', receive)
      const { data, omitted } = e.data
      if (typeof data !== 'string' || typeof omitted !== 'boolean' || new Blob([data]).size > 64 * 1024 * 1024) {
        setStatus('备份无效或超过 64 MB，请返回旧版分别导出。')
        return
      }
      setCopy({ data, omitted })
      setStatus('将旧版画布、笔记和收藏添加到本机 HTTPS 白板。已有内容会保留，重复迁移会产生副本。')
    }
    window.addEventListener('message', receive)
    sender.postMessage(ready, http)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('message', receive)
    }
  }, [])

  async function confirm() {
    if (!copy || busy) return
    setBusy(true)
    try {
      if (!navigator.locks) throw Error('浏览器不支持安全合并。请下载备份后在 HTTPS 白板中导入。')
      await navigator.locks.request('MoriBoard.writer', { ifAvailable: true }, async lock => {
        if (!lock) throw Error('请先关闭其他 HTTPS 白板页面，然后再次确认合并。')
        const merged = await mergeBackup(JSON.parse(copy.data), await loadStored())
        await store(merged)
      })
      source.current?.postMessage(done, http)
      window.opener = null
      location.replace('/')
    } catch (error) {
      setStatus(explain(error))
      setBusy(false)
    }
  }

  return <>
    <h1>合并到 HTTPS 白板</h1>
    <p role="status">{busy ? '正在合并，请保持页面打开…' : status}</p>
    {copy?.omitted && <p className="upgrade-warning">未包含超限的原始附件，仍可从旧版另存。</p>}
    {copy && <div className="upgrade-actions"><button className="primary" disabled={busy} onClick={confirm}>确认合并</button></div>}
    <p className="upgrade-note">仅在你刚刚从本机旧版白板发起迁移时确认。合并不会删除原地址的数据。</p>
    {!busy && <footer><a href="/">直接进入 HTTPS</a></footer>}
  </>
}

export function LocalUpgrade() {
  return <main className="local-upgrade">
    <section>
      <header><img src="/mori.svg" width="32" height="32" alt="" />森屿白板</header>
      {secure ? <Destination /> : <Source />}
    </section>
  </main>
}
