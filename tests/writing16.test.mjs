import test from 'node:test'
import assert from 'node:assert/strict'
import { steadyPoints, writingPressure, previewLead } from '../packages/drawnix/src/plugins/freehand/handwriting.ts'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'

test('快写防抖不磨平横折、回钩，不移动首尾或直线的不等距采样',()=>{
  const raw=[[0,0],[2,0],[20,0],[20,16],[17,12]]
  assert.deepEqual(steadyPoints(raw,1),raw)
  const wobbly=[[0,0],[6,1],[12,0]]
  assert.ok(steadyPoints(wobbly,.8)[1][1]<.6)
  assert.deepEqual(steadyPoints(wobbly,0),wobbly)
})

test('压感平滑隔离掉压，控制起笔和收笔，保留短点与原始数据',()=>{
  const input=[.5,.6,0,.64,.55,0]
  const points=input.map((_,i)=>[i*5,0])
  const live=writingPressure(points,input,.75,2,false)
  const done=writingPressure(points,input,.75,2,true)
  assert.ok(done[0]<.5 && done[2]>=.59 && done.at(-1)<.2)
  assert.equal(live[4],.55)
  assert.deepEqual(input,[.5,.6,0,.64,.55,0])
  assert.deepEqual(writingPressure([[0,0],[.001,0]],[.7,0],1,5,true),[.7,0])
})

test('快速直线预览提前量有界，停顿、折返和异常预测不越过笔尖',()=>{
  const p=(clientX,timeStamp,clientY=0)=>({clientX,clientY,timeStamp})
  const a=p(1,1), b=p(10,5), c=p(20,9)
  assert.deepEqual(previewLead(a,b,c,p(400,15)),[4,0])
  assert.deepEqual(previewLead(a,b,c),[2.5,0])
  assert.equal(previewLead(a,b,p(10,9,6)),undefined)
  assert.equal(previewLead(a,b,p(20,51)),undefined)
  assert.equal(previewLead(a,b,c,p(-20,16)),undefined)
})

test('新旧笔触混合导出 Excalidraw 再导入，版本、压感和自定义参数不串用',async()=>{
  const children=[1,2].map(v=>({type:'freehand',shape:'feltTipPen',id:'ink'+v,
    points:[[2,5],[10,6],[17,9]],pressures:[.3,.8,0],moriInkVersion:v,
    moriDynamics:{streamline:.42,smoothing:.63,thinning:.51},strokeWidth:2,strokeColor:'#111111'}))
  const {data}=await toExcalidraw({children})
  const result=fromExcalidraw(data).children
  for(const [i,item] of result.entries()){
    assert.equal(item.moriInkVersion,i+1)
    assert.deepEqual(item.moriDynamics,children[i].moriDynamics)
    assert.deepEqual(item.pressures,children[i].pressures)
  }
  assert.equal(result.length,2)
})
