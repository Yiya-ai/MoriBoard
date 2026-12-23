import test from 'node:test'
import assert from 'node:assert/strict'
import { initialState, applyPatch, createRoomApi } from '../rooms.mjs'
import { Readable } from 'node:stream'
import { renameSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function post(api, method, body, expected = method === 'create' ? 201 : 200) {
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
  assert.equal(status, expected, result?.error)
  return result
}

test('persisted room opens with the last accepted objects after service restart', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'moriboard-room-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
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
// Simulate sharing violations on every OS without relying on antivirus timing.
for (const [platform, failures, expected, attempts] of [
  ['win32', ['EPERM', 'EBUSY', 'EACCES'], 200, 4],
  ['win32', Array(4).fill('EPERM'), 500, 4],
  ['win32', ['ENOSPC'], 500, 1],
  ['linux', ['EPERM'], 500, 1],
]) {
  test(`room replacement on ${platform} after ${failures.join(',')} returns ${expected}`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'moriboard-room-replace-'))
    t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 3 }))
    const { token } = await post(createRoomApi(directory), 'create', { children: [item('a', 'old')] })
    const calls = []
    const api = createRoomApi(directory, {
      platform,
      rename(from, to) {
        calls.push([from, to])
        const code = failures[calls.length - 1]
        if (code) throw Object.assign(new Error('injected'), { code })
        renameSync(from, to)
      },
    })
    const read = { token, client: 'abcdabcdabcdabcd', base: 0 }
    const saved = await post(api, 'sync', { ...read, base: 1, put: [item('a', 'new')], remove: [] }, expected)
    assert.equal(calls.length, attempts)
    assert.ok(calls.every(([from, to]) => from === calls[0][0] && to === calls[0][1]))
    if (expected === 500) assert.deepEqual(saved, { error: '房间存储暂不可用' })
    for (const instance of [api, createRoomApi(directory)]) {
      const current = await post(instance, 'sync', read)
      assert.equal(current.revision, expected === 200 ? 2 : 1)
      assert.deepEqual(current.children, [item('a', expected === 200 ? 'new' : 'old')])
    }
  })
}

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
