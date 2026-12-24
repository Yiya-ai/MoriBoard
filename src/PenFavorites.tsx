import {useState} from 'react'
import {favoritesKey,penLabel,readFavorites,type Favorite,type PenStyle} from './penPresets'

export function FavoriteList({items,apply,remove}:{
  items:Favorite[]
  apply:(p:Favorite)=>void
  remove?:(name:string)=>void
}){
  const [confirm,setConfirm]=useState('')
  return <div className="saved-pens">
    {items.map(item=><div key={item.name} className="saved-pen">
      <button type="button" aria-label={'使用预设 '+item.name} onClick={()=>{setConfirm('');apply(item)}}>
        <span className="saved-ink" style={{background:item.strokeColor||'currentColor',opacity:item.opacity/100}}/>
        <span>{item.name}<small>{penLabel(item.engine)} · {item.strokeWidth} px</small></span>
      </button>
      {remove && (confirm===item.name ? <>
        <button type="button" onClick={()=>{remove(item.name);setConfirm('')}}>确认删除</button>
        <button type="button" onClick={()=>setConfirm('')}>取消</button></> :
        <button type="button" aria-label={'删除预设 '+item.name} onClick={()=>setConfirm(item.name)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
            <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>
          </svg>
        </button>)}
    </div>)}
  </div>
}

export function PenFavorites({style,apply}:{style:PenStyle; apply:(p:Favorite)=>void}){
  const [items,setItems]=useState(readFavorites)
  const [open,setOpen]=useState(true)
  const [editing,setEditing]=useState(false)
  const [name,setName]=useState('')
  const [error,setError]=useState('')
  function save(next:Favorite[]){
    try { localStorage.setItem(favoritesKey,JSON.stringify(next)) }
    catch { setError('无法保存到此浏览器，请检查可用空间'); return }
    setError('')
    setItems(next)
    setEditing(false)
    setOpen(true)
  }
  const label=name.trim()
  const existing=items.some(p=>p.name===label)
  function submit(){
    if(label) save([{...style,name:label},...items.filter(p=>p.name!==label)])
  }
  return <div className="pen-favorites">
    <div className="favorite-actions">
      <button type="button" disabled={!items.length} aria-expanded={open && !!items.length}
        onClick={()=>setOpen(!open)}>常用笔{items.length?' · '+items.length:''}</button>
      <button type="button" onClick={()=>{setEditing(true);setName('');setError('')}}>保存为常用笔</button>
    </div>
    {editing && <div className="favorite-editor">
      <input autoFocus aria-label="预设名称" value={name} maxLength={32} placeholder={penLabel(style.engine)+' · 小字'}
        onChange={e=>setName(e.target.value)}
        onKeyDown={e=>{
          e.stopPropagation()
          if(e.key==='Escape')setEditing(false)
          if(e.key==='Enter' && !e.nativeEvent.isComposing && !existing)submit()
        }}/>
      <button type="button" onClick={()=>setEditing(false)}>取消</button>
      <button type="button" disabled={!label} onClick={submit}>{existing?'更新预设':'保存预设'}</button>
    </div>}
    {error && <small role="alert">{error}</small>}
    {open && !!items.length && <FavoriteList items={items} apply={apply}
      remove={name=>save(items.filter(p=>p.name!==name))}/>}
  </div>
}
