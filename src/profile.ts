// The namespace is fixed for the life of an editor, including delayed saves
// that finish while switching accounts. The original guest keys stay intact.
export const profileKey='mori-active-profile-v1'
export function activeId(){
  const value=localStorage.getItem(profileKey)
  return value && /^[a-f0-9]{32}$/.test(value) ? value : ''
}
export const accountId=typeof window==='undefined'?'':activeId()
export const dbName=(id=accountId)=>'MoriBoard'+(id?'-'+id:'')
export const prefKey=(key:string,id=accountId)=>id?'mori@'+id+':'+key:key
export const configChanged='mori-config-change'
const allowed=/^mori-(?:quick-ink-v1|toolbar-mode|toolbar-layout-(?:full|simple)-v1|paper-style-v1|laser-settings|pen-only|snap|minimap|hints|preference|tool|lang|explicit-fine-width|brush-(?:engine|pressure|fill|opacity)|(?:tip|dynamics|nib|quick-writing)-(?:classic|excalidraw|fountain|brush|ballpoint|pencil|marker|highlighter))$/
export function syncable(key:string){
  return allowed.test(key)||key==='mori:color-favorites:v1'||key==='mori-favorite-pens-v1'
}
export const preferences={
  getItem:(key:string)=>localStorage.getItem(prefKey(key)),
  setItem(key:string,value:string){
    if(this.getItem(key)===value)return
    localStorage.setItem(prefKey(key),value)
    if(accountId && syncable(key))window.dispatchEvent(new Event(configChanged))
  },
  removeItem(key:string){
    if(this.getItem(key)===null)return
    localStorage.removeItem(prefKey(key))
    if(accountId && syncable(key))window.dispatchEvent(new Event(configChanged))
  },
}
export type Settings=Record<string,string>
export function settingsOf(id:string){
  const prefix=prefKey('',id)
  const settings:Settings={}
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i)
    if(!key?.startsWith(prefix))continue
    const name=key.slice(prefix.length)
    if(!syncable(name))continue
    const value=localStorage.getItem(key)!
    if(name==='mori-tool'){
      // Active pointer and selection are local, only tool configuration travels.
      const {pointer:_pointer,...config}=JSON.parse(value)
      settings[name]=JSON.stringify(config)
    }else settings[name]=value
  }
  return settings
}
export function applySettings(id:string,settings:Settings){
  const prev=settingsOf(id)
  for(const key of new Set([...Object.keys(prev),...Object.keys(settings)])){
    if(!syncable(key) || prev[key]===settings[key])continue
    const name=prefKey(key,id)
    if(settings[key]===undefined)localStorage.removeItem(name)
    else localStorage.setItem(name,settings[key])
    if(id===accountId)window.dispatchEvent(new StorageEvent('storage',{key:name}))
  }
}
