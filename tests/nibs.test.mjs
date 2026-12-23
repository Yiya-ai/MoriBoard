import test from 'node:test'
import assert from 'node:assert/strict'
import { nibs, nibDefaults, smoothPressure, isNib } from '../packages/drawnix/src/plugins/freehand/nibs.ts'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'

test('所有新笔型在 Excalidraw 文件往返中保留样式、宽度和透明度',async()=>{
  const children=nibs.map(nib=>{
    const ink=nibDefaults(nib)
    return {type:'freehand',id:nib,shape:'feltTipPen',points:[[0,0],[5,6],[25,3]],...ink.presets[0],
      moriNib:nib,moriInkVersion:1,moriDynamics:ink.dynamics,opacity:ink.opacity/100,
      ...(nib==='ballpoint'?{moriPattern:'dotted'}:{}),
      ...(!ink.variable || nib==='ballpoint'?{moriPressure:'constant'}:{}),
      ...(nib!=='marker'?{pressures:[.2,.7,0]}:{})}
  })
  const {data,simplified}=await toExcalidraw({children})
  assert.equal(simplified,6)
  const after=fromExcalidraw(data).children
  assert.equal(after.length,6)
  children.forEach((before,i)=>{
    for(const k of ['moriNib','moriPressure','moriPattern','moriInkVersion','moriDynamics','opacity','strokeWidth','pressures'])
      assert.deepEqual(after[i][k],before[k],k)
  })
  assert.equal(isNib('constructor'),false)
  data.elements[0].customData.moriBrush.nib='bogus'
  assert.equal(fromExcalidraw(data).children[0].moriNib,undefined)
})

test('压感滤波克制孤立尖峰，保留原始样本、末端和零压抬笔',()=>{
  const samples=[.2,.51,.52,.02,.51,.42,0]
  const result=smoothPressure(samples,.6)
  assert.ok(result[3]>.4)
  assert.equal(samples[3],.02)
  assert.deepEqual(result.slice(-2),[.42,0])
  assert.equal(result[0],samples[0])
  assert.deepEqual(smoothPressure(samples,0),samples)
  assert.deepEqual(smoothPressure([.2,.7,0],1),[.2,.7,0])
})
