// Adapted from Excalidraw 9743fa54, packages/element/src/embeddable.ts (MIT).
// Parse hostnames before provider-specific conversion. Raw HTML is never injected.
export function normalizeEmbedUrl(input:string):string|null {
  if(typeof input!=='string'||input.length>4096)return null
  const value=input.trim()
  if(!/^https?:\/\//i.test(value)||/[\s<>"\\]/.test(value))return null
  try {
    const url=new URL(value)
    if(!url.hostname||url.username||url.password||url.href.length>4096)return null
    return url.href
  }catch{return null}
}

function timestamp(url:URL){
  const time=url.searchParams.get('t')||url.searchParams.get('start')||''
  if(/^\d+$/.test(time))return parseInt(time,10)
  const match=time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if(!match)return 0
  const [,h='0',m='0',s='0']=match
  return +h*3600 + +m*60 + +s
}

export function embedSource(original:string){
  const url=new URL(original)
  const host=url.hostname.replace(/^www\./,'')
  const parts=url.pathname.split('/').filter(Boolean)
  const idPattern=/^[\w-]+$/
  if(['youtu.be','youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)){
    const list=url.searchParams.get('list')
    const id=host==='youtu.be'?parts[0]:parts[0]==='watch'?url.searchParams.get('v'):
      ['embed','shorts','live'].includes(parts[0])?parts[1]:null
    const start=timestamp(url)
    const target=id && idPattern.test(id) && id!=='videoseries'?id:
      list && idPattern.test(list)?'videoseries?list='+list:null
    if(target){
      const video=new URL('https://www.youtube-nocookie.com/embed/'+target)
      if(start>0 && Number.isSafeInteger(start))video.searchParams.set('start',String(start))
      return video.href
    }
  }
  if(host==='vimeo.com'||host==='player.vimeo.com'){
    const id=url.pathname.match(/^\/(?:video\/)?(\d+)\/?$/)?.[1]
    if(id)return 'https://player.vimeo.com/video/'+id+'?api=1'
  }
  if(host==='drive.google.com'){
    const id=url.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1]||url.searchParams.get('id')
    if(id && idPattern.test(id)){
      const preview=new URL('https://drive.google.com/file/d/'+id+'/preview')
      const key=url.searchParams.get('resourcekey')
      if(key && idPattern.test(key))preview.searchParams.set('resourcekey',key)
      if(timestamp(url)>0)preview.searchParams.set('t',timestamp(url)+'s')
      return preview.href
    }
  }
  if(host==='figma.com' && parts[0]!=='embed')
    return 'https://www.figma.com/embed?embed_host=share&url='+encodeURIComponent(original)
  return original
}
