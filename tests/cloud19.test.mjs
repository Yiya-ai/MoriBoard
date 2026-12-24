import test from 'node:test'
import assert from 'node:assert/strict'
import {equivalent,reconcile} from '../src/cloudMerge.ts'
import {seal,unseal,unlock} from '../src/accountVault.ts'
import {syncable} from '../src/profile.ts'
import {randomUUID} from 'node:crypto'

function example(){
  return {version:1,grid:false,current:'a',
    boards:['a','b'].map(id=>({id,title:id,updated:1,children:[]})),
    notes:[{id:'n',boardId:'a',title:'备忘',body:'第一版'}],
    settings:{'mori-toolbar-mode':'full'},collections:{favorites:[],frames:[]}}
}
test('互不覆盖不同设备的画布、导图、工具栏、笔记；平移不算编辑冲突',()=>{
  const base=example(),local=example(),remote=example()
  local.current='b'
  local.boards[0].viewport={zoom:3}
  local.boards[0].updated=20
  local.notes[0].body='我的笔记'
  local.boards[1].title='新画布'
  remote.boards[0].children.push({id:'root',type:'mind'})
  remote.settings['mori-toolbar-mode']='simple'
  const {merged,conflicts}=reconcile(base,local,remote)
  assert.equal(conflicts,0)
  assert.equal(merged.boards[0].children[0].type,'mind')
  assert.equal(merged.boards[1].title,'新画布')
  assert.equal(merged.current,'b')
  assert.equal(merged.notes[0].body,'我的笔记')
  assert.equal(merged.settings['mori-toolbar-mode'],'simple')
  assert.ok(equivalent(merged,reconcile(base,remote,local).merged))
})
test('同时修改同一文档保留双方的内容，删除画布后解除笔记引用',()=>{
  const base=example(),local=example(),remote=example()
  local.boards[1].title='甲'
  remote.boards[1].title='乙'
  local.notes[0].body='离线改动'
  remote.notes[0].body='在线改动'
  remote.boards.shift()
  const {merged,conflicts}=reconcile(base,local,remote)
  assert.equal(conflicts,2)
  assert.deepEqual(merged.boards.map(b=>b.title),['甲','乙（冲突副本）'])
  assert.equal(new Set(merged.boards.map(b=>b.id)).size,2)
  assert.deepEqual(merged.notes.map(n=>n.body),['离线改动','在线改动'])
  assert.ok(merged.notes.every(n=>!n.boardId))
  assert.equal(merged.current,'b')
})
test('账号密钥不可导出，压缩后的加密工作区可还原，其他账号无法混用',async()=>{
  const data=example(),password=randomUUID(),salt=randomUUID()
  const key=await unlock(password,salt)
  assert.equal(key.extractable,false)
  const first=await seal(data,key,'a')
  assert.notEqual(first,await seal(data,key,'a'))
  assert.deepEqual(await unseal(first,await unlock(password,salt),'a'),data)
  await assert.rejects(unseal(first,key,'b'))
  assert.equal(syncable('mori-pen-checkpoint-v1'),false)
  assert.equal(syncable('mori-created-rooms'),false)
  assert.equal(syncable('mori-active-profile-v1'),false)
  assert.equal(syncable('mori-quick-ink-v1'),true)
  assert.equal(syncable('mori-favorite-pens-v1'),true)
})
