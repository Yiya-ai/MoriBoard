// Excalidraw 9743fa54 FontPickerList, FontPickerTrigger and keyboardNavHandlers
// (MIT), adapted to local font faces and Slate selections.
import { useEffect, useId, useRef, useState } from 'react'
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react'
import { fontChoices } from '../packages/react-text/src/fontChoices'

export function FontPicker({ value, sample, onChange }: {
  value?: string
  sample: string
  onChange: (family: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [cursor, setCursor] = useState(0)
  const root = useRef<HTMLSpanElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const { refs, floatingStyles } = useFloating({
    open, placement: 'right-start', strategy: 'fixed', whileElementsMounted: autoUpdate,
    middleware: [offset(22), flip(), shift({ padding: 10, crossAxis: true })],
  })
  const results = fontChoices.filter(({ name, description }) =>
    (name + ' ' + description).toLowerCase().includes(search.trim().toLowerCase()))
  const current = results[cursor]
  const selected = fontChoices.find(f => f.family === value)
  function close() {
    setOpen(false)
    root.current?.querySelector('button')?.focus({ preventScroll: true })
  }
  function select(family: string) {
    if (family !== value) onChange(family)
    close()
  }
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'f' ||
          e.repeat || e.isComposing || (e.target as Element)?.closest?.('input, textarea, [contenteditable=true], .mori-ui, [role=dialog]') ||
          !root.current?.getClientRects().length) return
      e.preventDefault()
      e.stopPropagation()
      if (open) input.current?.focus()
      else setOpen(true)
    }
    window.addEventListener('keydown', hotkey, true)
    return () => window.removeEventListener('keydown', hotkey, true)
  }, [open])
  useEffect(() => {
    if (!open) return
    setSearch('')
    setCursor(Math.max(0, fontChoices.findIndex(f => f.family === value)))
    input.current?.focus({ preventScroll: true })
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
    }
  }, [open, value])
  useEffect(() => {
    if (open) document.getElementById(listId + cursor)?.scrollIntoView({ block: 'nearest' })
  }, [open, listId, cursor, search])

  return <span ref={root}>
    <button type="button" ref={refs.setReference} aria-label="更多字体"
      aria-haspopup="listbox" aria-expanded={open} title={(selected?.name || '更多字体') + ' · Shift+F'}
      aria-pressed={open || !!selected?.extra} onClick={() => setOpen(!open)}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
    {open && <span ref={refs.setFloating} className="mori-font-picker" style={floatingStyles}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') close()
        else if (e.key === 'Enter' && current) select(current.family)
        else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length)
          setCursor((cursor + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
        else return
        e.preventDefault()
      }}>
      <input type="search" role="combobox" aria-label="搜索字体" placeholder="搜索字体"
        aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={current ? listId + cursor : undefined}
        ref={input} value={search} onChange={e => {setSearch(e.target.value); setCursor(0)}} />
      <span role="listbox" aria-label="字体列表" id={listId}>
        {results.map(({ family, name, css }, i) => (
          <button key={name} id={listId + i} role="option" type="button" tabIndex={-1}
            aria-selected={value === family} style={{fontFamily: css}}
            data-highlighted={i === cursor} onPointerMove={e => {
              if (e.pointerType !== 'touch') setCursor(i)
            }} onClick={() => select(family)}>
            {name}{family === value && <span aria-hidden="true">✓</span>}
          </button>
        ))}
        {!current && <span role="status">未找到字体</span>}
      </span>
      {current && <span className="mori-font-sample" style={{fontFamily: current.css}}>
        {sample.trim().slice(0, 50) || 'Aa 白板 123'}
      </span>}
    </span>}
  </span>
}
