import test from 'node:test'
import assert from 'node:assert/strict'
import { validateElements, validateSpace } from '../src/validate.ts'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { postcard } from '../src/postcard.ts'

const points = [
  [-100, 10],
  [50, 20],
]
const text = { type: 'paragraph', children: [{ text: '主题' }] }
const mind = { id: 'root', type: 'mind', data: { topic: text }, points: [[0, 0]], children: [] }
const box = { type: 'geometry', shape: 'diamond', id: 'a', points, text }
const board = {
  id: 'p',
  title: '测试',
  updated: Date.now(),
  children: [],
  viewport: { zoom: 1, origination: [-1, 0] },
}
const space = {
  version: 1,
  current: 'p',
  boards: [board],
  grid: true,
  notes: [{ id: 'n', title: '', body: '', boardId: 'p' }],
}

test('accepts workspace roundtrip with SVG, group, mind map, freehand and bound arrow', () => {
  const children = [
    { ...box, groupId: 'g' },
    { id: 'g', type: 'group' },
    { id: 'im', type: 'image', url: postcard, points },
    { ...mind, children: [{ id: 't', type: 'mind_child', data: mind.data, children: [] }] },
    { id: 'f', type: 'freehand', shape: 'feltTipPen', points },
    {
      id: 'l',
      type: 'arrow-line',
      shape: 'elbow',
      points,
      texts: [],
      source: { marker: 'none' },
      target: { marker: 'arrow', boundId: 'a', connection: [0, 0.5] },
    },
  ]
  validateSpace(JSON.parse(JSON.stringify({ ...space, boards: [{ ...board, children }] })))
  validateSpace(space)
  validateElements(
    fromExcalidraw({
      type: 'excalidraw',
      elements: [
        { type: 'text', text: '标题', x: 2, y: 3, width: 30, height: 10 },
        { type: 'arrow', x: 0, y: 0, points },
      ],
    }).children,
  )
})

test('rejects malformed or duplicate scene objects, cyclic groups and invalid coordinates', () => {
  for (const value of [
    [box, box],
    [null],
    [{}],
    [{ ...box, type: 'javascript' }],
    [
      {
        ...box,
        points: [
          [0, NaN],
          [1, 2],
        ],
      },
    ],
    [{ ...mind, data: {} }],
    [{ ...box, type: 'image', url: 'https://example.org' }],
    [{ ...box, type: 'arrow-line' }],
    [{ type: 'group', id: 'g', groupId: 'g' }],
    [JSON.parse('{"type":"group","id":"x","__proto__":{}}')],
  ]) {
    assert.throws(() => validateElements(value))
  }
})

test('rejects excessive depth or count and broken workspaces', () => {
  let children = []
  for (let i = 0; i < 66; i++) children = [{ ...mind, id: String(i), children }]
  assert.throws(() => validateElements(children))
  assert.throws(() =>
    validateElements(Array.from({ length: 10001 }, (_, i) => ({ ...box, id: String(i) }))),
  )
  for (const changes of [
    { version: 2 },
    { current: 'absent' },
    { boards: [] },
    { notes: [null] },
    { boards: [board, board] },
    { boards: [{ ...board, viewport: { zoom: 0 } }] },
  ]) {
    assert.throws(() => validateSpace({ ...space, ...changes }))
  }
})
