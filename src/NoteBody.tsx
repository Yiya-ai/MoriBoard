import { useRef, useState } from 'react'
import type { Note } from './scene'
import './note.css'

const reference = /\[\[([^[\]\r\n]{1,100})\]\]/g
const inline = /(\[\[[^[\]\r\n]{1,100}\]\]|\*\*[^*\n]+\*\*|`[^`\n]+`)/g

type Props = {
  note: Note
  notes: Note[]
  write: (patch: Partial<Note>) => void
  open: (n: Note) => void
}

export function NoteBody({ note, notes, write, open }: Props) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [preview, setPreview] = useState(false)
  const byTitle = new Map<string, Note | null>()
  for (const item of notes) {
    const key = item.title.trim()
    if (key && !/[[\]\r\n]/.test(key)) byTitle.set(key, byTitle.has(key) ? null : item)
  }
  const others = notes.filter((item) => item.id !== note.id)
  const choices = others.filter((item) => byTitle.get(item.title.trim()) === item)
  const backlinks = others.filter((item) => {
    for (const match of item.body.matchAll(reference)) {
      if (byTitle.get(match[1].trim()) === note) return true
    }
    return false
  })

  function insert(id: string) {
    const area = input.current
    const target = choices.find((item) => item.id === id)
    if (!area || !target) return
    const token = '[[' + target.title.trim() + ']]'
    const start = area.selectionStart
    write({ body: note.body.slice(0, start) + token + note.body.slice(area.selectionEnd) })
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + token.length, start + token.length)
    })
  }

  function renderLine(line: string, index: number) {
    const prefix = /^(#{1,6}|[-*+] |\d+\. )/.exec(line.trimStart())?.[0] ?? ''
    const heading = prefix.startsWith('#') && line.trimStart()[prefix.length] === ' '
    const bullet = prefix.endsWith(' ')
    const text = heading || bullet ? line.trimStart().slice(prefix.length).trimStart() : line
    const parts = text.split(inline).map((part, i) => {
      if (i % 2 === 0) return part
      if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
      if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
      const title = part.slice(2, -2).trim()
      const target = byTitle.get(title)
      if (!target)
        return (
          <span
            key={i}
            className="missing"
            title={target === null ? '多篇笔记同名，请修改标题' : '没有找到这篇笔记'}
          >
            {part}
          </span>
        )
      return (
        <button key={i} type="button" onClick={() => open(target)}>
          {title}
        </button>
      )
    })
    if (heading)
      return (
        <div key={index} role="heading" aria-level={prefix.length}>
          {parts}
        </div>
      )
    return (
      <div key={index}>
        {bullet && <span className="marker">{/^\d/.test(prefix) ? prefix : '• '}</span>}
        {parts}
      </div>
    )
  }

  return (
    <div className="note-body">
      <div className="note-tools">
        <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
          编辑
        </button>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
          预览
        </button>
        {!preview && (
          <select
            aria-label="插入笔记链接"
            value=""
            disabled={!choices.length}
            title="用 [[笔记标题]] 引用其他笔记，标题须唯一"
            onChange={(e) => insert(e.target.value)}
          >
            <option value="" disabled>
              插入笔记链接
            </option>
            {choices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {preview ? (
        <div className="note-preview" aria-label="Markdown 预览">
          {note.body ? note.body.split(/\r?\n/).map(renderLine) : '暂无正文'}
        </div>
      ) : (
        <textarea
          ref={input}
          aria-label="笔记正文"
          placeholder="写下想法，用 ## 和 - 组织大纲…"
          value={note.body}
          onChange={(e) => write({ body: e.target.value })}
        />
      )}
      {backlinks.length > 0 && (
        <div className="note-backlinks">
          <span>反向链接 · {backlinks.length}</span>
          {backlinks.map((item) => (
            <button key={item.id} type="button" onClick={() => open(item)}>
              {item.title || '未命名笔记'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
