import test from 'node:test'
import assert from 'node:assert/strict'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'

const base = { id: 'connector', type: 'arrow', x: 0, y: 0, points: [[0, 0], [80, 60]] }
const scene = (...elements) => fromExcalidraw({ type: 'excalidraw', elements })
const plain = data => JSON.parse(JSON.stringify(data))

test('九种端点导出可用的 Excalidraw 样式，原生端点双向还原', async () => {
  for (const [marker, native, simplified] of [
    ['none', null, 0], ['arrow', 'arrow', 0], ['solid-triangle', 'triangle', 0],
    ['hollow-triangle', 'triangle_outline', 0], ['open-triangle', 'arrow', 1],
    ['sharp-arrow', 'triangle', 1], ['one-side-up', 'arrow', 1],
    ['one-side-down', 'arrow', 1], ['single-slash', 'bar', 1],
  ]) {
    const line = { ...base, type: 'arrow-line', shape: 'straight', source: { marker }, target: { marker } }
    const result = await toExcalidraw({ children: [line] })
    const [element] = result.data.elements
    assert.equal(element.startArrowhead, native, marker)
    assert.equal(element.endArrowhead, native, marker)
    assert.equal(result.simplified, simplified, marker)
    if (!simplified) assert.equal(element.customData, undefined)
    const restored = fromExcalidraw(plain(result.data))
    assert.equal(restored.flattened, 0, marker)
    assert.equal(restored.children[0].source.marker, marker)
    assert.equal(restored.children[0].target.marker, marker)
  }
})

test('外部修改端点时不复用过时的扩展样式，忽略未知标记', async () => {
  const line = { ...base, type: 'arrow-line', shape: 'straight',
    source: { marker: 'one-side-up' }, target: { marker: 'sharp-arrow' } }
  const { data } = await toExcalidraw({ children: [line] })
  const [raw] = data.elements
  raw.endArrowhead = 'triangle_outline'
  const [edited] = scene(raw).children
  assert.equal(edited.source.marker, 'one-side-up')
  assert.equal(edited.target.marker, 'hollow-triangle')
  raw.customData.moriMarkers.source = '__proto__'
  assert.deepEqual(scene(raw).children[0].source, { marker: 'arrow' })
  assert.deepEqual(scene({ ...raw, startArrowhead: 'unsupported' }).children[0].source, { marker: 'arrow' })
})

test('仅 Excalidraw 支持的端点保留原格式，旧名称按上游规则升级', async () => {
  const heads = ['circle','circle_outline','diamond','diamond_outline','cardinality_many',
    'cardinality_one','cardinality_exactly_one','cardinality_zero_or_many','cardinality_zero_or_one',
    'cardinality_one_or_many','dot','crowfoot_one','crowfoot_many','crowfoot_one_or_many']
  const imported = scene(...heads.map((head, i) =>
    ({ ...base, id: 'edge'+i, startArrowhead:head, endArrowhead:'bar' })))
  assert.equal(imported.flattened, heads.length)
  assert.equal(imported.children[0].target.marker, 'single-slash')
  const { data } = await toExcalidraw(plain(imported))
  assert.deepEqual(data.elements.map(e => e.startArrowhead), [
    ...heads.slice(0, -4), 'circle', 'cardinality_one', 'cardinality_many', 'cardinality_one_or_many',
  ])
  assert.ok(data.elements.every(e => e.endArrowhead === 'bar'))
  imported.children[0].source.marker = 'none'
  assert.equal((await toExcalidraw(imported)).data.elements[0].startArrowhead, null)
})
