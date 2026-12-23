import type { Paper } from './scene'

// WebKit in ephemeral contexts can reject nested Files and Blobs in IndexedDB.
// Retry the same complete transaction with their bytes, never omit the original.
let useBuffers=false
const cached=new WeakMap<Blob,ArrayBuffer>()

export function originalBlob(value:Blob | ArrayBuffer) {
  return value instanceof Blob ? value : new Blob([value])
}

async function withBytes(paper:Paper):Promise<Paper> {
  const file=paper.source?.blob
  if(!paper.source || !(file instanceof Blob))return paper
  const bytes=cached.get(file) ?? await file.arrayBuffer()
  cached.set(file,bytes)
  return {...paper,source:{...paper.source,blob:bytes}}
}

export async function savePapers(papers:Paper[],write:(items:Paper[])=>Promise<unknown>) {
  if(!papers.some(paper=>paper.source?.blob instanceof Blob)) {
    await write(papers)
    return
  }
  if(!useBuffers) {
    try {
      await write(papers)
      return
    } catch(error) {
      if(!(error instanceof DOMException) || !['UnknownError','DataCloneError','DataError'].includes(error.name))throw error
    }
  }
  await write(await Promise.all(papers.map(withBytes)))
  useBuffers=true
}
