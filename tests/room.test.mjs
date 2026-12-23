import test from 'node:test'
import assert from 'node:assert/strict'
import { initialState, applyPatch, createRoomApi } from '../rooms.mjs'
import { Readable } from 'node:stream'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('persisted room opens with the last accepted objects after service restart', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'moriboard-room-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  async function post(api, method, body) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      url: '/api/rooms/' + method,
    })
    let result, status
    await api(req, {
      writeHead(code) {
        status = code
      },
      end(json) {
        result = JSON.parse(json)
      },
    })
    assert.ok(status === 201 || status === 200, result?.error)
    return result
  }
  const first = createRoomApi(directory)
  const { token } = await post(first, 'create', { title: '发布计划', children: [] })
  const update = { token, client: 'abcdabcdabcdabcd', base: 1, put: [item('a', 'review')], remove: [] }
  const saved = await post(first, 'sync', update)
  const loaded = await post(createRoomApi(directory), 'sync', {
    token,
    client: 'abcdabcdabcd1234',
    base: 0,
  })
  assert.equal(loaded.revision, saved.revision)
  assert.equal(loaded.title, '发布计划')
  assert.deepEqual(loaded.children, update.put)
})
const item = (id, text) => ({ id, type: 'geometry', text })
const scene = initialState({ children: [item('a', 'old'), item('b', 'old')] })
test('room merges separate edits and refuses competing edits atomically', () => {
  const one = applyPatch(scene, { base: 1, put: [item('a', 'new')], remove: [] })
  const two = applyPatch(one, { base: 1, put: [item('b', 'mine')], remove: [] })
  assert.deepEqual(two.children, [item('a', 'new'), item('b', 'mine')])
  assert.equal(applyPatch(two, { base: 1, put: [item('a', 'another')], remove: ['b'] }), null)
  assert.equal(two.revision, 3)
})
test('room tombstones guard deletes and identical retries converge', () => {
  const one = applyPatch(scene, { base: 1, put: [], remove: ['a'] })
  assert.equal(applyPatch(one, { base: 1, put: [item('a', 'stale')], remove: [] }), null)
  assert.deepEqual(applyPatch(one, { base: 1, put: [], remove: ['a'] }).children, [item('b', 'old')])
  assert.throws(() => applyPatch(one, { base: 10, put: [], remove: [] }))
})
