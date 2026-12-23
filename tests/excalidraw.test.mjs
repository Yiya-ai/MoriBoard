import test from 'node:test'
import assert from 'node:assert/strict'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'
import { seedOf } from '../packages/excalidraw/seed.ts'

const box = { id: 'box', type: 'rectangle', x: 20, y: 10, width: 100, height: 80 }
const scene = (elements, files = {}) => fromExcalidraw({ type: 'excalidraw', elements, files })

test('shapes and connectors retain each ink preset on round trip', async () => {
  const arrow = {
    type: 'arrow',
    x: 0,
    y: 0,
    points: [
      [0, 0],
      [60, 40],
    ],
  }
  const { children, flattened } = scene(
    [0, 1, 2].flatMap((roughness) => [
      { ...box, roughness },
      { ...arrow, roughness },
    ]),
  )
  assert.deepEqual(
    children.map((e) => e.moriInk),
    ['clean', 'clean', 'ink', 'ink', 'sketch', 'sketch'],
  )
  assert.equal(flattened, 4)
  const { data } = await toExcalidraw({ children })
  assert.deepEqual(
    data.elements.map((e) => e.roughness),
    [0, 0, 1, 1, 2, 2],
  )
})

test('retains seeded strokes, round corners, fills and arrowheads across file exchange', async () => {
  const points = [[0, 0], [45, 10], [90, 0]]
  const style = { roughness: 1, strokeStyle: 'dashed', opacity: 78 }
  const { children, flattened } = scene([
    { ...box, ...style, seed: 1800234567, fillStyle: 'cross-hatch', backgroundColor: '#add8ff', roundness: { type: 3 } },
    { ...style, type: 'arrow', seed: 777, x: 0, y: 0, points, startArrowhead: 'triangle', endArrowhead: null, roundness: { type: 2 } },
    { ...box, seed: 0 },
    { ...box, seed: 'invalid' },
  ])
  assert.equal(flattened, 0)
  assert.deepEqual(children.map(e => e.moriSeed), [1800234567, 777, undefined, undefined])
  assert.equal(children[1].shape, 'curve')
  const { data: { elements } } = await toExcalidraw({ children })
  assert.deepEqual(elements.map(e => e.seed), [1800234567, 777, seedOf(children[2].id), seedOf(children[3].id)])
  assert.equal(elements[0].fillStyle, 'cross-hatch')
  assert.equal(elements[0].backgroundColor, '#add8ff')
  assert.equal(elements[0].roundness.type, 3)
  assert.equal(elements[1].roundness.type, 2)
  assert.equal(elements[1].type, 'arrow')
  assert.equal(elements[1].startArrowhead, 'triangle')
  assert.equal(elements[1].endArrowhead, null)
  assert.equal(elements[1].strokeStyle, 'dashed')
  assert.equal(elements[1].opacity, 78)
})

test('preserves stylus pressures and ignores stale values in simulated-pressure mode', async () => {
  const pen = { type: 'freedraw', x: 2, y: 0, points: [[0, 0], [3, 4]], pressures: [0.1, 0.9] }
  const { children, flattened } = scene([
    { ...pen, simulatePressure: false },
    { ...pen, simulatePressure: true },
    { ...pen, simulatePressure: false, pressures: [-1, 1] },
  ])
  assert.equal(flattened, 1)
  const { data: { elements } } = await toExcalidraw({ children })
  assert.deepEqual(elements.map(e => e.simulatePressure), [false, true, true])
  assert.deepEqual(elements.map(e => e.pressures), [pen.pressures, [], []])
})

test('mind map children and their connectors inherit the root ink without styling labels', async () => {
  const topic = { children: [{ text: '主题' }] }
  const child = { id: 'child', type: 'mind_child', data: { topic }, children: [] }
  const root = { ...child, id: 'root', type: 'mind', moriInk: 'sketch', children: [child] }
  const { data } = await toExcalidraw({
    children: [root],
    getRectangle: (node) => ({ x: node === root ? 0 : 140, y: 0, width: 90, height: 40 }),
  })
  assert.deepEqual(
    data.elements.map((e) => [e.type, e.roughness]),
    [
      ['rectangle', 2],
      ['text', 0],
      ['line', 2],
      ['rectangle', 2],
      ['text', 0],
    ],
  )
})

test('preserves order, absolute points, forward bindings and markers', () => {
  const arrow = {
    type: 'arrow',
    x: 0,
    y: 50,
    points: [
      [0, 0],
      [20, 0],
    ],
    endBinding: { elementId: 'box' },
  }
  const { children, skipped, flattened } = scene([
    arrow,
    box,
    { ...box, type: 'ellipse', id: 'oval' },
    { ...box, type: 'diamond', id: 'diamond' },
    { ...arrow, type: 'line' },
  ])
  assert.equal(skipped + flattened, 0)
  assert.deepEqual(
    children.map((c) => c.shape),
    ['straight', 'rectangle', 'ellipse', 'diamond', 'straight'],
  )
  assert.deepEqual(children[0].points, [
    [0, 50],
    [20, 50],
  ])
  assert.notEqual(children[1].id, 'box')
  assert.deepEqual(children[0].target, { marker: 'arrow', boundId: children[1].id, connection: [0, 0.5] })
  assert.equal(children[4].target.marker, 'none')
})

test('counts each simplified item once, excludes deleted items, preserves editable text and freehand', () => {
  const { children, skipped, flattened } = scene([
    {
      ...box,
      type: 'text',
      text: '引言',
      fontFamily: 1,
      fontSize: 20,
      groupIds: ['g'],
      containerId: 'box',
    },
    {
      type: 'freedraw',
      x: -1,
      y: 2,
      points: [
        [0, 0],
        [2, 3],
      ],
      pressures: [0.2, 0.9],
    },
    { type: 'frame', x: 0, y: 0 },
    { ...box, isDeleted: true },
    null,
  ])
  assert.equal(flattened, 1)
  assert.equal(skipped, 2)
  assert.equal(children.length, 2)
  assert.equal(children[0].text.children[0].text, '引言')
  assert.equal(children[1].type, 'freehand')
  assert.deepEqual(children[1].points, [
    [-1, 2],
    [1, 5],
  ])
})

test('filters external URLs, SVG, missing files and untrusted style fields', () => {
  const url = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='
  const images = ['gif', 'svg', 'external', 'missing'].map((fileId) => ({
    ...box,
    type: 'image',
    fileId,
  }))
  const { children, skipped } = scene([...images, { ...box, strokeColor: 'url(https://example.org)' }], {
    gif: { dataURL: url },
    svg: { dataURL: 'data:image/svg+xml;base64,WA==' },
    external: { dataURL: 'https://example.org' },
  })
  assert.equal(skipped, 3)
  assert.equal(children[0].url, url)
  assert.equal(children[1].strokeColor, '#1e1e1e')
})

test('rejects invalid scenes, geometry and excessive input', () => {
  assert.throws(() => fromExcalidraw({ elements: [box] }))
  assert.throws(() =>
    scene([
      { ...box, x: Infinity },
      {
        ...box,
        type: 'line',
        points: [
          [0, 0],
          [null, 2],
        ],
      },
    ]),
  )
  assert.throws(() => scene(Array(10001).fill(box)))
})

test('maps editable Excalidraw family IDs into Slate and back', async () => {
  const families = [5, 8, 2]
  const { children, flattened } = scene(families.map((fontFamily, i) => ({
    ...box, type: 'text', id: 'label-' + i, text: 'Hello 你好', fontSize: 20, fontFamily,
  })))
  assert.equal(flattened, 0)
  assert.deepEqual(children.map(e => e.text.children[0]['font-family']), ['Excalifont', 'Comic Shanns', undefined])
  const {data} = await toExcalidraw({children})
  assert.deepEqual(data.elements.map(e => e.fontFamily), families)
})
