import { uid } from './uid.ts'
import { plainLabel, readMapXml, topicMarkers } from './mindXml.ts'

export type Topic = {
  title: string
  children: Topic[]
  note?: string
  priority?: number
  done?: boolean
  collapsed?: boolean
}


class XmindError extends Error {}

const MB = 1024 * 1024
const limit = 8 * MB
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const invalid = 'XMind 文件损坏或格式不受支持'
const tooLarge = 'XMind 主题数据不能超过 8 MB'

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function topicBudget() {
  let count = 0
  return (depth: number) => {
    if (++count > 5000 || depth > 64) throw new XmindError('最多支持 5000 个主题，层级不能超过 64 层')
  }
}

async function inflate(bytes: Uint8Array<ArrayBuffer>, size: number) {
  if (typeof DecompressionStream === 'undefined')
    throw new XmindError('请使用新版浏览器导入压缩的 XMind 文件')
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const output = new Uint8Array(size)
  let pos = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if (pos + value.length > size) {
      await reader.cancel()
      throw new XmindError(invalid)
    }
    output.set(value, pos)
    pos += value.length
  }
  if (pos !== size) throw new XmindError(invalid)
  return output
}

// Read one named document only. Skip embedded assets and accept ZIP data descriptors.
async function content(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const view = new DataView(bytes.buffer)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  let end = bytes.length - 22
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break
  }
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 4) || u16(end + 6))
    throw new XmindError(invalid)
  let entry = u32(end + 16)
  const central = entry
  for (let i = 0; i < u16(end + 10); i++) {
    if (entry + 46 > end || u32(entry) !== 0x02014b50) throw new XmindError(invalid)
    const nameSize = u16(entry + 28)
    const next = entry + 46 + nameSize + u16(entry + 30) + u16(entry + 32)
    if (next > end) throw new XmindError(invalid)
    if (nameSize === name.length && bytes[entry+46] === name.charCodeAt(0) &&
        new TextDecoder().decode(bytes.subarray(entry+46,entry+46+nameSize)) === name) {
      if (u16(entry + 8) & 1) throw new XmindError('暂不支持加密的 XMind 文件')
      const method = u16(entry + 10)
      const compressed = u32(entry + 20)
      const size = u32(entry + 24)
      const local = u32(entry + 42)
      if (size > limit) throw new XmindError(tooLarge)
      if (u32(local) !== 0x04034b50 || u16(local + 8) !== method) throw new XmindError(invalid)
      const start = local + 30 + u16(local + 26) + u16(local + 28)
      if (start + compressed > central) throw new XmindError(invalid)
      const payload = bytes.subarray(start, start + compressed)
      if (method !== 0 && method !== 8) throw new XmindError('暂不支持此 XMind 压缩方式')
      const data = method === 8 ? await inflate(payload, size) : payload
      if (data.length !== size || crc32(data) !== u32(entry + 16)) throw new XmindError(invalid)
      return decoder.decode(data)
    }
    entry = next
  }
  return null
}

export async function readMindManager(file: Blob) {
  if (file.size > 64 * MB) throw Error('MindManager 文件不能超过 64 MB')
  let xml: string | null
  try {
    xml = await content(new Uint8Array(await file.arrayBuffer()), 'Document.xml')
  } catch {
    throw Error('无法读取 MindManager 文档，请检查压缩格式和文件大小')
  }
  if (!xml) throw Error('MindManager 文件缺少 Document.xml')
  return readMapXml(xml,'mmap')
}

type SourceTopic = {
  title?: string
  notes?: { plain?: { content?: string }; realHTML?: { content?: string } }
  markers?: {markerId:string}[]
  branch?: string
  children?: { attached?: SourceTopic[]; detached?: SourceTopic[] }
}

export async function readXmind(file: Blob): Promise<Topic[]> {
  if (file.size > 64 * MB) throw new XmindError('XMind 文件不能超过 64 MB')
  const budget = topicBudget()
  function parse(node: SourceTopic, depth: number): Topic {
    budget(depth)
    if (!node || typeof node !== 'object' || Array.isArray(node)) throw new XmindError(invalid)
    const children = node.children?.attached ?? []
    if (!Array.isArray(children) || (node.title != null && typeof node.title !== 'string'))
      throw new XmindError(invalid)
    const html = node.notes?.realHTML?.content
    const note = node.notes?.plain?.content || (typeof html==='string' && plainLabel(html))
    return {
      title: node.title ?? '', children: children.map((child) => parse(child, depth + 1)),
      ...(typeof note==='string' && note && { note }),
      ...(node.branch === 'folded' && { collapsed:true }),
      ...topicMarkers((node.markers || []).map(m => m.markerId)),
    }
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const json = await content(bytes, 'content.json')
    if (json === null) {
      const legacy = await content(bytes,'content.xml')
      if (legacy) return readMapXml(legacy,'xmind')
      throw new XmindError('文件缺少 content.json 或 content.xml')
    }
    const sheets = JSON.parse(json)
    if (!Array.isArray(sheets) || !sheets.length) throw new XmindError(invalid)
    return sheets.flatMap(({ rootTopic }) => {
      const root = parse(rootTopic, 1)
      const floating = rootTopic.children?.detached ?? []
      if (!Array.isArray(floating)) throw new XmindError(invalid)
      return [root, ...floating.map((node: SourceTopic) => parse(node, 1))]
    })
  } catch (error) {
    if (error instanceof XmindError) throw error
    throw new XmindError(invalid)
  }
}

// ZIP STORE keeps export synchronous, with one local and one central header per file.
function archive(files: Record<string, unknown>) {
  const parts: BlobPart[] = []
  const directory: BlobPart[] = []
  let offset = 0
  let length = 0
  for (const [path, value] of Object.entries(files)) {
    const name = encoder.encode(path)
    const data = encoder.encode(JSON.stringify(value))
    if (data.length > limit) throw new XmindError(tooLarge)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(12, 33, true) // DOS date 1980-01-01
    local.setUint32(14, crc32(data), true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    const central = new DataView(new ArrayBuffer(46))
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6)
    central.setUint32(42, offset, true)
    parts.push(local, name, data)
    directory.push(central, name)
    offset += 30 + name.length + data.length
    length += 46 + name.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, directory.length / 2, true)
  end.setUint16(10, directory.length / 2, true)
  end.setUint32(12, length, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end], { type: 'application/vnd.xmind.workbook' })
}

export function writeXmind(roots: Topic[]): Blob {
  if (!roots.length) throw new XmindError('当前画布没有可导出的思维导图')
  const budget = topicBudget()
  function encode(node: Topic, depth: number): object {
    budget(depth)
    return {
      id: uid(),
      class: 'topic',
      title: node.title,
      ...(node.note && { notes:{ plain:{ content:node.note } } }),
      ...(node.collapsed && { branch:'folded' }),
      ...((node.priority || node.done !== undefined) && { markers:[
        ...(node.priority ? [{markerId:'priority-' + node.priority}] : []),
        ...(node.done !== undefined ? [{markerId:node.done?'task-done':'task-start'}] : []),
      ] }),
      ...(depth === 1 && { structureClass: 'org.xmind.ui.map.clockwise' }),
      ...(node.children.length && {
        children: { attached: node.children.map((child) => encode(child, depth + 1)) },
      }),
    }
  }
  const sheets = roots.map((root, i) => ({
    id: uid(),
    class: 'sheet',
    title: root.title || `画布 ${i + 1}`,
    coreVersion: '2.100.0',
    extensions: [],
    rootTopic: encode(root, 1),
  }))
  return archive({
    'content.json': sheets,
    'metadata.json': {
      dataStructureVersion: '2',
      creator: { name: 'MoriBoard' },
      layoutEngineVersion: '3',
      activeSheetId: sheets[0].id,
    },
    'manifest.json': { 'file-entries': { 'content.json': {}, 'metadata.json': {} } },
  })
}
