import { useEffect, useState } from 'react'
import type { MindElement } from '@plait/mind'
import { Icon } from './icons'

type Details = MindElement['data'] & { moriNote?: string }
const priorities = ['①', '②', '③']
const tasks = ['☐', '✅']

export function getNote(node: MindElement) {
  const note = (node.data as Details).moriNote
  return typeof note === 'string' ? note : ''
}

export function topicMarkers(node: MindElement) {
  return (node.data.emojis ?? []).filter(({ name }) => priorities.includes(name) || tasks.includes(name))
}

export function MindDetails({node, disabled, update}: {
  node: MindElement
  disabled: boolean
  update: (patch: Partial<Details>) => void
}) {
  const [open,setOpen] = useState(false)
  const note = getNote(node)
  const [draft,setDraft] = useState(note)
  useEffect(() => setDraft(note),[note])
  const emojis = node.data.emojis ?? []

  function marker(group: string[], name: string, label: string) {
    const active = emojis.some(item => item.name === name)
    return <button type="button" key={name} title={label} aria-label={label}
      aria-pressed={active} disabled={disabled} onClick={() => {
        const next = emojis.filter(item => !group.includes(item.name))
        if (!active) next.push({ name })
        update({ emojis: next.length ? next : undefined })
      }}>{label}</button>
  }

  return <div className="mind-details">
    <div className="mind-marker-row" role="group" aria-label="主题标记">
      {priorities.map((mark, i) => marker(priorities, mark, 'P' + (i+1)))}
      <span />
      {marker(tasks, tasks[0], '待办')}
      {marker(tasks, tasks[1], '完成')}
      <button type="button" aria-label="主题备注" aria-expanded={open}
        className={note ? 'has-note' : ''} onClick={() => setOpen(!open)}>
        <Icon name="note" size={15}/>备注
      </button>
    </div>
    {open && <textarea aria-label="编辑主题备注" value={draft} onChange={e=>setDraft(e.target.value)}
      placeholder="为当前主题添加备注" maxLength={10000} autoFocus readOnly={disabled}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') {
          setDraft(note)
          e.currentTarget.value = note
        }
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      onBlur={e => {
        const value = e.currentTarget.value
        if (!disabled && value !== note) update({ moriNote: value || undefined })
      }}/>}
  </div>
}
