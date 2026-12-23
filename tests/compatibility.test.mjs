import test from 'node:test'
import assert from 'node:assert/strict'
import { validateElements, validateSpace } from '../src/validate.ts'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { ancestors } from '../src/frameGeometry.ts'

const box = { id: 'leaf', type: 'geometry', shape: 'rectangle', points: [[0, 0], [40, 40]] }
const frame = { ...box, id: 'parent', moriFrame: { name: '画框', clip: true } }

test('0.9 standalone favorites and backups can retain an absent frame id', () => {
  const children = [{ ...box, moriFrameId: frame.id }]
  const backup = {
    version: 1, current: 'a', grid: true, notes: [],
    boards: [
      { id: 'a', title: '原画布', updated: 1, children: [frame] },
      { id: 'b', title: '副本', updated: 2, children },
    ],
  }
  const original = structuredClone(backup)
  validateElements(children)
  validateSpace(backup)
  assert.deepEqual(backup, original)
  assert.deepEqual(ancestors(children, children[0]), [])
})

test('legacy allowance excludes malformed ids, non-frame owners, orphan frames and cycles', () => {
  for (const invalid of [
    [{ ...box, moriFrameId: '' }],
    [{ ...box, moriFrameId: box.id }],
    [{ ...box, moriFrameId: 'peer' }, { ...box, id: 'peer' }],
    [{ ...frame, moriFrameId: 'missing' }],
    [{ ...frame, moriFrameId: 'nested' }, { ...frame, id: 'nested', moriFrameId: frame.id }],
  ]) assert.throws(() => validateElements(invalid), /画框/)
})

test('Excalidraw missing frame keeps the child and reports simplification', () => {
  const result = fromExcalidraw({ type: 'excalidraw', elements: [
    { id: 'box', type: 'rectangle', x: 5, y: 4, width: 40, height: 40, frameId: 'missing' },
  ] })
  validateElements(result.children)
  assert.equal(result.children.length, 1)
  assert.equal(result.children[0].moriFrameId, undefined)
  assert.equal(result.flattened, 1)
})
