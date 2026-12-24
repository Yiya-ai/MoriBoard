import test from 'node:test'
import assert from 'node:assert/strict'
import { adaptiveSamples } from '../packages/drawnix/src/plugins/freehand/handwriting.ts'
import { getFreeDrawSvgPath } from '../packages/drawnix/src/plugins/freehand/excalidraw-stroke.ts'
import { tipDefaults } from '../packages/drawnix/src/plugins/freehand/tip.ts'

test('short accents retain their pressure peak and ignore the zero lift',()=>{
  const points=[[1,1],[3,2],[5,2],[7,3]]
  const raw=[.18,.9,.2,0]
  const {pressures}=adaptiveSamples(points,raw,.9,2,true)
  assert.ok(pressures[1]>.65)
  assert.equal(pressures.at(-1),0)
  assert.deepEqual(raw,[.18,.9,.2,0])
  assert.deepEqual(adaptiveSamples(points,raw,0,2,true).pressures,raw)
})

test('pressure changes blend over nearby samples, preserve linear ramps and recover dropouts',()=>{
  const points=[[0,0],[1,0],[2,0],[3,0],[4,0]]
  const run=raw=>adaptiveSamples(points,raw,1,3,false).pressures
  const eased=run([.2,.2,.8,.8,.8])
  assert.ok(eased[1]>.2 && eased[2]<.8 && eased[1]<eased[2])
  assert.ok(run([.6,.6,0,.6,.6])[2]>.58)
  assert.deepEqual(run([.1,.3,.5,.7,.9]).map(x=>+x.toFixed(3)),[.1,.3,.5,.7,.9])
})

test('corner supports stay on their original segments and never mutate stored samples',()=>{
  const points=[[0,0],[20,0],[20,14],[12,8]]
  const raw=[.2,.6,.8,0]
  const line=adaptiveSamples(points,raw,.5,2,true)
  const at=line.points.findIndex(([x,y])=>x===20 && y===0)
  assert.ok(at>1 && line.points[at-1][0]>=18 && line.points[at+1][1]<=2)
  assert.deepEqual(line.points.at(-1),points.at(-1))
  assert.equal(line.points.length,line.pressures.length)
  assert.equal(line.pressures.at(-1),0)
  assert.ok(line.pressures.at(-2)>.7)
  assert.equal(points.length,4)
  assert.equal(adaptiveSamples(points,undefined,.5,2,true).pressures,undefined)
})

test('short Pencil marks have a closed visible outline, legacy paths stay distinct',()=>{
  const stroke={points:[[100,100],[102,100]],pressures:[.5,.5],simulatePressure:false,strokeWidth:2,tip:tipDefaults('excalidraw')}
  const legacy=getFreeDrawSvgPath(stroke)
  const path=getFreeDrawSvgPath({...stroke,adaptive:true})
  assert.notEqual(path,legacy)
  assert.ok(path.endsWith('Z') && !/NaN|Infinity/.test(path))
  const xs=[...path.matchAll(/([\d.]+),[\d.]+/g)].map(match=>Number(match[1]))
  assert.ok(Math.min(...xs)<100 && Math.max(...xs)>102)
  assert.equal(getFreeDrawSvgPath(stroke),legacy)
})

test('two-point strokes retain pressure, including at the end of a quick flick',()=>{
  const path=p=>getFreeDrawSvgPath({points:[[0,0],[40,0]],pressures:[.2,p],adaptive:true,simulatePressure:false,strokeWidth:2})
  assert.notEqual(path(.1),path(.9))
})

test('only opted-in quick strokes use the new rendering after file exchange',async()=>{
  const { toExcalidraw } = await import('../src/exchange.ts')
  const { fromExcalidraw } = await import('../src/excalidraw.ts')
  const children=[1,2,2].map((moriInkVersion,i)=>({
    id:'ink'+i,type:'freehand',shape:'feltTipPen',points:[[1,2],[6,7],[8,9]],pressures:[.1,.8,0],
    strokeWidth:2,strokeColor:'#112233',moriInkVersion,moriAdaptiveInk:i!==1 ? true : undefined,
  }))
  const {data}=await toExcalidraw({children})
  const out=fromExcalidraw(data).children
  assert.deepEqual(out.map(s=>s.moriAdaptiveInk),[undefined,undefined,true])
  assert.deepEqual(out.map(s=>s.pressures),children.map(s=>s.pressures))
})
