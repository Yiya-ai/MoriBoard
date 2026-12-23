import { useEffect, useRef, useState } from 'react'
import { BoardTransforms, PlaitPointerType, type PlaitBoard } from '@plait/core'
import { BoardCreationMode, setCreationMode } from '@plait/common'
import { ArrowLineShape, BasicShapes, VectorLinePointerType } from '@plait/draw'
import { MindPointerType } from '@plait/mind'
import { FreehandShape } from '../packages/drawnix/src/plugins/freehand/type'
import { startGesture, stopGesture } from './GestureTools'
import { Icon } from './icons'
import './commands.css'

type Action = [name:string, shortcut:string, run:()=>void, disabled?:boolean]
const recentKey='mori-recent-commands'
function recent() {
  try {
    const values=JSON.parse(localStorage.getItem(recentKey)||'[]')
    if(Array.isArray(values))return values.filter(s=>typeof s==='string').slice(0,5) as string[]
  } catch { /* command history is optional */ }
  return []
}

// Excalidraw CommandPalette: keyboard traversal, grouped tools and recent commands.
export function CommandMenu({commands,board,close}:{commands:Action[];board:PlaitBoard;close:()=>void}) {
  const [query,setQuery]=useState('')
  const [index,setIndex]=useState(0)
  const [latest]=useState(recent)
  const list=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const tool=(pointer:string)=>()=>{
    stopGesture(board)
    BoardTransforms.updatePointerType(board,pointer)
    setCreationMode(board,pointer===BasicShapes.text || pointer===MindPointerType.mind
      ? BoardCreationMode.dnd : BoardCreationMode.drawing)
  }
  const tools:Action[]=[
    ['选择','V',tool(PlaitPointerType.selection)],['套索选择','',()=>startGesture(board,'lasso')],
    ['抓手','H',tool(PlaitPointerType.hand)],['画笔','P',tool(FreehandShape.feltTipPen)],
    ['橡皮擦','E',tool(FreehandShape.eraser)],['矩形','R',tool(BasicShapes.rectangle)],
    ['菱形','D',tool(BasicShapes.diamond)],['椭圆','O',tool(BasicShapes.ellipse)],
    ['线条','L',tool(VectorLinePointerType.vectorLine)],['箭头','A',tool(ArrowLineShape.straight)],
    ['文字','T',tool(BasicShapes.text)],['思维导图','M',tool(MindPointerType.mind)],
    ['手绘转形状','Shift X',()=>startGesture(board,'shape')],['油漆桶填充','B',()=>startGesture(board,'bucket')],
  ]
  const matches=(action:Action)=>!action[3] && (action[0]+' '+action[1]).toLowerCase().includes(query.trim().toLowerCase())
  const all=[...commands,...tools].filter(matches)
  const previous=query ? [] : latest.flatMap(name=>all.filter(c=>c[0]===name))
  const groups:[string,Action[]][]=[['最近使用',previous],['画布',commands],['工具',tools]]
  const results=groups.flatMap(([group,items])=>items.filter(c=>matches(c) &&
    (items===previous || !previous.includes(c))).map(action=>({group,action})))
  useEffect(()=>{ search.current?.focus() },[])
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})
  },[index,query])
  function run(action:Action) {
    try { localStorage.setItem(recentKey,JSON.stringify([action[0],...latest.filter(s=>s!==action[0])].slice(0,5))) }
    catch { /* do not block the action */ }
    close()
    action[2]()
  }
  return <div className="command-menu" onKeyDown={e=>{
    if(e.nativeEvent.isComposing || !results.length) return
    if(e.key==='ArrowDown' || e.key==='ArrowUp'){
      e.preventDefault()
      setIndex((index+(e.key==='ArrowDown'?1:-1)+results.length)%results.length)
    } else if(e.key==='Enter' && e.target===search.current && results[index]) {
      e.preventDefault()
      run(results[index].action)
    }
  }}>
    <label><Icon name="search" size={19}/>
      <input ref={search} role="combobox" aria-controls="command-results" aria-expanded="true"
        aria-activedescendant={results[index]?'cmd-'+index:undefined} aria-label="搜索命令" value={query}
        placeholder="搜索工具、画布操作或快捷键" onChange={e=>{setQuery(e.target.value);setIndex(0)}}/>
    </label>
    <div ref={list} role="listbox" aria-label="可用命令" id="command-results">
      {results.map(({action,group},i)=><div key={action[0]}>
        {group!==results[i-1]?.group && <h4>{group}</h4>}
        <button type="button" role="option" id={'cmd-'+i} aria-selected={index===i} onPointerMove={e=>{
          if(e.pointerType==='mouse')setIndex(i)
        }} onClick={()=>run(action)}>
          <span>{action[0]}</span>{action[1] && <kbd>{action[1]}</kbd>}
        </button>
      </div>)}
      {!results.length && <p>未找到命令</p>}
    </div>
  </div>
}
