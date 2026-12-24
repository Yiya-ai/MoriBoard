import {useState} from 'react'
import {accountId} from './profile'
import type {Space} from './scene'
import {openAccount,signIn,signOut,statusText,syncNow,useAccount} from './accountSync'
import './account.css'

function CloudIcon(){
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6.5 18H6a5 5 0 0 1-.6-9.97A7 7 0 0 1 18.6 9a4.5 4.5 0 0 1-.6 9h-.5M12 21V11m-4 4 4-4 4 4"/>
  </svg>
}
export function AccountLink(){
  const {username,message}=useAccount()
  return <button type="button" className="account-entry" aria-label="账号与同步" onClick={openAccount}>
    <CloudIcon/><span>{username||'账号与同步'}</span><small>{accountId?message:'登录'}</small>
  </button>
}
export function AccountPanel({space,flush}:{space:Space;flush:()=>Promise<void>}){
  const cloud=useAccount()
  const [register,setRegister]=useState(false)
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [copy,setCopy]=useState(true)
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  async function submit(exit=false){
    if(pending)return
    setPending(true)
    setError('')
    try{
      await flush()
      if(exit)await signOut()
      else await signIn(register?'register':'login',accountId?cloud.username:username.trim(),password,copy,space)
    }catch(e){
      setError(statusText(e))
      setPending(false)
    }
  }
  return <div className="account-pane">
    {accountId && <>
      <div className="cloud-user"><CloudIcon/><div><b>{cloud.username||'我的账号'}</b>
        <small role="status">{cloud.message}</small></div></div>
      <div className="account-count"><span>{space.boards.length} 张画布</span><span>{space.notes.length} 篇笔记</span></div>
      {!!cloud.time && <small>上次同步 {new Date(cloud.time).toLocaleString('zh-CN')}</small>}
      {cloud.conflicts>0 && <small>已保留 {cloud.conflicts} 份冲突副本，请在列表中核对。</small>}
      {!cloud.expired && <>
        <p>画布、思维导图、知识库、素材、工具栏和常用笔自动同步。断网时可继续编辑，联网后自动合并。</p>
        <button className="primary" type="button" disabled={pending||cloud.busy} onClick={syncNow}>立即同步</button>
      </>}
    </>}
    {(!accountId||cloud.expired) && <form onSubmit={e=>{e.preventDefault();void submit()}}>
      {!accountId && <div className="account-tabs">
        {['登录','注册'].map((text,i)=><button type="button" key={text} aria-pressed={register===!!i}
          onClick={()=>{setRegister(!!i);setError('')}}>{text}</button>)}
      </div>}
      <label>用户名<input required aria-label="用户名" autoComplete="username" autoCapitalize="none" spellCheck={false}
        maxLength={40} readOnly={!!accountId} value={accountId?cloud.username:username}
        placeholder="3–40 个字符，支持中文" onChange={e=>setUsername(e.target.value)}/></label>
      <label>密码<input required aria-label="密码" type="password" autoComplete={register?'new-password':'current-password'}
        minLength={10} maxLength={128} placeholder="至少 10 个字符" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      {register && <label className="account-copy"><input type="checkbox" checked={copy} onChange={e=>setCopy(e.target.checked)}/>
        复制本机画布、笔记、素材和设置</label>}
      <button className="primary" type="submit" disabled={pending}>{pending?'正在连接…':register?'注册并同步':'登录并同步'}</button>
      <small>{register?'本机原件会保留。请妥善保管密码，暂不支持找回。':'登录后打开独立的账号空间。本机访客内容保留在此浏览器。'}</small>
    </form>}
    {accountId && <small>退出后会回到访客空间。账号的离线副本仍保留在此浏览器。</small>}
    {accountId && <button type="button" disabled={pending||cloud.busy} onClick={()=>void submit(true)}>退出登录</button>}
    {error && <small role="alert">{error}</small>}
  </div>
}
