import { useEffect, useState, type ComponentType } from 'react'
import { Drawnix } from '@drawnix/drawnix'
import { BoardTransforms, PlaitPointerType } from '@plait/core'
import { accountId,activeId,profileKey } from './profile'
import { load } from './storage'
import type { Space } from './scene'

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mori-local') : null
export function publish() {
  channel?.postMessage('saved')
}

function Preview({ space }: { space: Space }) {
  const current = space.boards.find((b) => b.id === space.current)!
  return (
    <div className="workspace watch">
      <Drawnix
        value={current.children}
        theme={current.theme}
        readOnly
        initialLanguage="zh"
        initialToolState={{ pointer: PlaitPointerType.hand }}
        afterInit={(b) => {
          if (current.children.length) BoardTransforms.fitViewport(b)
        }}
      />
      <div className="watch-info">
        <img src="/mori.svg" width="25" alt="" />
        <b>{current.title}</b>
        <span>本机实时预览</span>
        <small>关闭编辑页后可在此继续编辑</small>
      </div>
    </div>
  )
}

// A second tab follows the last committed board. The browser grants the next
// waiting tab the write lock when the editor closes, including abnormal exits.
export function Session({ editor: Editor }: { editor: ComponentType<{ start: Space }> }) {
  const [active, setActive] = useState(false)
  const [data, setData] = useState<{ space: Space; seq: number }>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let stopped = false,
      editing = false,
      seq = 0,
      release: (() => void) | undefined
    const controller = new AbortController()
    async function read() {
      if(activeId()!==accountId){location.reload();return}
      const version = ++seq
      try {
        const space = await load()
        if (stopped || version !== seq) return
        setData({ space, seq: version })
        setActive(editing)
      } catch {
        if (!stopped) setFailed(true)
      }
    }
    const update = () => {
      if (!editing) void read()
    }
    // A read-only tab must release the previous account's preview as well.
    const switched=(e:StorageEvent)=>{if(e.key===profileKey && activeId()!==accountId)location.reload()}
    window.addEventListener('storage',switched)
    channel?.addEventListener('message', update)
    if (!navigator.locks) {
      editing = true
      void read()
    } else {
      void read()
      void navigator.locks
        .request('MoriBoard.writer', { signal: controller.signal }, async () => {
          if (stopped) return
          if(activeId()!==accountId){location.reload();return}
          editing = true
          await read()
          if (!stopped)
            await new Promise<void>((resolve) => {
              release = resolve
            })
        })
        .catch(() => {
          if (!stopped) setFailed(true)
        })
    }
    return () => {
      stopped = true
      controller.abort()
      release?.()
      window.removeEventListener('storage',switched)
      channel?.removeEventListener('message', update)
    }
  }, [])
  if (failed) return <p>无法读取本地工作空间，请检查浏览器存储权限后刷新。原有数据未覆盖。</p>
  if (!data) return null
  return active ? <Editor start={data.space} /> : <Preview key={data.seq} space={data.space} />
}
