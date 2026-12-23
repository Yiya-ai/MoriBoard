import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, deflateRawSync } from 'node:zlib'
import { readXmind, writeXmind } from '../src/xmind.ts'

const leaf = (title) => ({ title, children: [] })
const roots = [
  { title: '旅行 🌏', children: [{ title: '杭州', children: [leaf('西湖'), leaf('')] }, leaf('上海')] },
  leaf('笔记'),
]

test('multi-sheet round trip with nested, empty and unicode titles', async () => {
  const file = writeXmind(roots)
  assert.deepEqual(await readXmind(file), roots)
  const bytes = Buffer.from(await file.arrayBuffer())
  let pos = 0
  const entries = {}
  while (bytes.readUInt32LE(pos) === 0x04034b50) {
    const start = pos + 30 + bytes.readUInt16LE(pos + 26)
    const data = bytes.subarray(start, start + bytes.readUInt32LE(pos + 18))
    assert.equal(crc32(data), bytes.readUInt32LE(pos + 14))
    entries[bytes.toString('utf8', pos + 30, start)] = JSON.parse(data)
    pos = start + data.length
  }
  assert.equal(entries['metadata.json'].activeSheetId, entries['content.json'][0].id)
  assert.deepEqual(Object.keys(entries['manifest.json']['file-entries']), [
    'content.json',
    'metadata.json',
  ])
})

test('deflated sheet with detached topic and ZIP data descriptor', async () => {
  const data = Buffer.from(
    JSON.stringify([{ rootTopic: { title: '主', children: { detached: [{ title: '浮动' }] } } }]),
  )
  const payload = deflateRawSync(data)
  const local = Buffer.alloc(42)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt16LE(12, 26)
  local.write('content.json', 30)
  const descriptor = Buffer.alloc(16)
  descriptor.writeUInt32LE(0x08074b50)
  descriptor.writeUInt32LE(crc32(data), 4)
  descriptor.writeUInt32LE(payload.length, 8)
  descriptor.writeUInt32LE(data.length, 12)
  const central = Buffer.alloc(58)
  central.writeUInt32LE(0x02014b50)
  local.copy(central, 6, 4, 30)
  descriptor.copy(central, 16, 4)
  central.write('content.json', 46)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(local.length + payload.length + descriptor.length, 16)
  const file = () => new Blob([local, payload, descriptor, central, end])
  assert.deepEqual(await readXmind(file()), [leaf('主'), leaf('浮动')])
  central.writeUInt32LE(1, 24)
  await assert.rejects(readXmind(file()), /损坏/)
  central.writeUInt32LE(9000000, 24)
  await assert.rejects(readXmind(file()), /8 MB/)
})

test('reject corrupt archives, empty workbooks and excessive depth', async () => {
  await assert.rejects(readXmind(new Blob(['bad'])), /损坏/)
  const bytes = new Uint8Array(await writeXmind(roots).arrayBuffer())
  bytes[50] ^= 1
  await assert.rejects(readXmind(new Blob([bytes])), /损坏/)
  assert.throws(() => writeXmind([]), /没有/)
  let tree = leaf('root')
  for (let i = 0; i < 100; i++) tree = { title: 'x', children: [tree] }
  assert.throws(() => writeXmind([tree]), /100 层/)
})
