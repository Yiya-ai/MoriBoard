import {accountId} from './profile'
import {useRef,useState} from 'react'
import {download} from './storage'
import {disconnect,saveFavorites,syncCode,synchronize,useFavorites,usePenSync} from './favoriteSync'
import {fileLimit,importPresets,mergePens,penLabel,presetFile,readFavorites,type Favorite,type PenStyle} from './penPresets'

export function FavoriteList({items,apply,remove,promote}:{
  items:Favorite[]
  apply:(p:Favorite)=>void
  promote?:(item:Favorite)=>void
  remove?:(name:string)=>void
}){
  const [confirm,setConfirm]=useState('')
  return <div className="saved-pens">
    {items.map(item=><div key={item.name} className="saved-pen">
      <button type="button" aria-label={'使用预设 '+item.name} onClick={()=>{setConfirm('');apply(item)}}>
        <span className="saved-ink" style={{background:item.strokeColor||'currentColor',opacity:item.opacity/100}}/>
        <span>{item.name}<small>{penLabel(item.engine)} · {item.strokeWidth} px</small></span>
      </button>
      {promote && items[0]!==item && confirm!==item.name && <button type="button" aria-label={'置顶预设 '+item.name}
        title="移动到第一位" onClick={()=>promote(item)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 4h14M12 21V9m-6 6 6-6 6 6"/>
        </svg>
      </button>}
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
  const items=useFavorites()
  const cloud=usePenSync()
  const picker=useRef<HTMLInputElement>(null)
  const [syncOpen,setSyncOpen]=useState(false)
  const [notice,setNotice]=useState('')
  const [open,setOpen]=useState(true)
  const [editing,setEditing]=useState(false)
  const [name,setName]=useState('')
  const [error,setError]=useState('')
  function save(next:Favorite[]){
    setNotice('')
    try { saveFavorites(next) }
    catch (e) { setError((e as Error).message); return false }
    setError('')
    setEditing(false)
    setOpen(true)
    return true
  }
  async function load(file:File){
    setNotice('')
    try{
      if(file.size>fileLimit)throw new Error()
      const incoming=importPresets(await file.text())
      const current=readFavorites()
      const merged=mergePens([],current,incoming)
      if(save(merged))setNotice('新增 '+(merged.length-current.length)+' 支，同名不同笔触已分开保留')
    }catch{setError('请选择有效的 MoriBoard 常用笔 JSON，最多 128 支。原预设未改变。')}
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
    <div className="pen-transfer">
      <input hidden ref={picker} aria-label="常用笔文件" type="file" accept=".json,application/json"
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void load(file)}}/>
      <button type="button" aria-label="导入常用笔" onClick={()=>picker.current?.click()}>导入</button>
      <button type="button" aria-label="导出常用笔" disabled={!items.length} onClick={()=>{
        try{
          download('MoriBoard-pens.json',new Blob([presetFile(items)],{type:'application/json'}))
          setError('');setNotice('已导出 '+items.length+' 支常用笔，不含同步码')
        }catch(e){setError((e as Error).message)}
      }}>导出</button>
      <button type="button" aria-label="云同步" aria-expanded={syncOpen} onClick={()=>accountId?window.dispatchEvent(new Event('mori-account-open')):setSyncOpen(!syncOpen)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true">
          <path d="M6 18a5 5 0 0 1-1-9.9 7 7 0 0 1 13.5 1A4.5 4.5 0 0 1 18 18M12 21V11m-4 4 4-4 4 4"/>
        </svg>
        {accountId?'账号同步':cloud.connected?(cloud.busy?'同步中':cloud.message==='已同步'?'已同步':'同步状态'):'云同步'}
      </button>
    </div>
    {syncOpen && <PenCloud/>}
    {notice && <small role="status">{notice}</small>}
    {error && <small role="alert">{error}</small>}
    {open && !!items.length && <FavoriteList items={items} apply={apply}
      promote={item=>save([item,...items.filter(p=>p.name!==item.name)])}
      remove={name=>save(items.filter(p=>p.name!==name))}/>}
  </div>
}

function PenCloud(){
  const {connected,busy,message}=usePenSync()
  const [input,setInput]=useState('')
  const [reveal,show]=useState(false)
  const [confirm,ask]=useState(false)
  const [copied,copy]=useState('')
  return <section className="pen-cloud" aria-label="常用笔云同步">
    <small>{connected?'仅同步常用笔。请妥善保存同步码，关闭标签页后需重新连接。':
      '仅上传加密的常用笔。用同步码连接另一台设备，两边的预设会合并。持码人可读写和删除云端副本。'}</small>
    {!connected ? <>
      <button type="button" disabled={busy} onClick={()=>{show(true);copy('');void synchronize('create')}}>创建同步码</button>
      <div>
        <input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="粘贴已有同步码"
          aria-label="已有同步码" value={input} onChange={e=>setInput(e.target.value)}
          onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter' && !busy && input.trim())void synchronize('join',input)}}/>
        <button type="button" disabled={busy||!input.trim()} onClick={()=>{show(false);void synchronize('join',input)}}>连接</button>
      </div>
    </> : <>
      <div>
        <button type="button" aria-expanded={reveal} onClick={()=>{show(!reveal);copy('')}}>{reveal?'隐藏同步码':'查看同步码'}</button>
        <button type="button" disabled={busy} onClick={()=>void synchronize()}>立即同步</button>
      </div>
      {reveal && <>
        <div>
          <input readOnly aria-label="本机同步码" value={syncCode()} onFocus={e=>e.target.select()}/>
          <button type="button" onClick={async()=>{
            try{await navigator.clipboard.writeText(syncCode());copy('已复制，请勿公开分享')}
            catch{copy('请选中同步码并手动复制')}
          }}>复制</button>
        </div>
        {copied && <small>{copied}</small>}
      </>}
      {confirm && <small>其他设备会失去同步权限。本机预设保留。</small>}
      <div>
        <button type="button" disabled={busy} onClick={()=>{if(confirm)ask(false);else{disconnect();setInput('')}}}>{confirm?'取消':'断开同步'}</button>
        <button type="button" disabled={busy} onClick={()=>{
          if(!confirm)return ask(true)
          ask(false);setInput('');void synchronize('delete')
        }}>{confirm?'确认删除云端副本':'删除云端副本'}</button>
      </div>
    </>}
    {message && <small role="status">{message}</small>}
  </section>
}
