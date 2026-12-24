import test from 'node:test'
import assert from 'node:assert/strict'
import {mergePens,presetFile,importPresets} from '../src/penPresets.ts'

const pen=(name,strokeWidth=2)=>({
  name,engine:'fountain',strokeWidth,strokeColor:'#007acc',opacity:99,fill:'transparent',
  tip:{start:.2,end:.6,sharpness:.7,sensitivity:.7},quick:true,
  variable:true,straight:false,pattern:'solid',dynamics:{streamline:.4,smoothing:.5,thinning:.7},
})
const a=pen('横'),b=pen('竖'),c=pen('撇')
test('three-way pen merge propagates deletion but keeps edits and pin order',()=>{
  assert.deepEqual(mergePens([a,b],[b],[a,b]),[b])
  assert.deepEqual(mergePens([a,b],[a,b],[b]),[b])
  const edit=pen('横',3)
  assert.deepEqual(mergePens([a,b],[edit,b],[b]),[edit,b])
  assert.deepEqual(mergePens([a,b],[c,a,b],[b,a]),[c,b,a])
})
test('two edits keep both styles, repeated import does not create another copy',()=>{
  const first=pen('横',4),second=pen('横',7)
  const merged=mergePens([a],[first],[second])
  assert.deepEqual(merged,[first,pen('横 (2)',7)])
  assert.deepEqual(mergePens([],merged,[second]),merged)
  assert.deepEqual(importPresets(presetFile(merged)),merged)
})
test('invalid import is rejected as a whole',()=>{
  for(const data of [[a,a],[a,{...b,opacity:-1}],[a,{...b,tip:null}],[a,{...b,quick:'false'}]])
    assert.throws(()=>importPresets(presetFile(data)))
  assert.throws(()=>importPresets('{"format":"MoriBoard.pens","version":9,"pens":[]}'))
})
