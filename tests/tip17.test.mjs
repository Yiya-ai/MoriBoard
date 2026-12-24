import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeTip,respond,tipDefaults,tipEnvelope,taperedSweep} from '../packages/drawnix/src/plugins/freehand/tip.ts'
import {parseFavorites} from '../src/penPresets.ts'
import {fromExcalidraw} from '../src/excalidraw.ts'
import {toExcalidraw} from '../src/exchange.ts'

const tip={start:.25,end:.75,sharpness:.8,sensitivity:.7}
test('起笔收笔独立，实时书写不提前收笔，点和短钩不消失',()=>{
  const line=[[0,0],[1,0],[5,0],[10,0],[14,0],[15,0]]
  const a=tipEnvelope(tip,line,2)
  assert.equal(a.start.taper,2)
  assert.equal(a.end.taper,6)
  assert.equal(tipEnvelope(tip,line,2,true).end.taper,0)
  assert.equal(tipEnvelope(tip,[[0,0],[.01,0]],5).start.taper,0)
  const edge=tipEnvelope({...tip,start:1,end:1},[[0,0],[3,0]],24)
  assert.ok(edge.start.taper+edge.end.taper<3)
  const values=line.map(()=>1)
  const result=taperedSweep(line,values,tip,2).widths
  assert.ok(result[1]>result.at(-2))
  assert.equal(result[2],1)
  assert.ok(result.every(n=>Number.isFinite(n) && n>0 && n<=1))
  assert.deepEqual(taperedSweep(line,values,{...tip,sharpness:0},2).widths,values)
  const straight=taperedSweep([[0,0],[100,0]],[4,4],tip,6)
  assert.deepEqual(straight.widths.slice(1,-1),[4,4])
  assert.deepEqual(straight.points,[[0,0],[6,0],[82,0],[100,0]])
})

test('压感灵敏度改变轻重响应，零压抬笔不回传到原始压感数组',()=>{
  const input=[.15,.4,.6,.9,0]
  const a=respond(input,0,true),b=respond(input,.5,true),c=respond(input,1,true)
  assert.ok(a[0]<b[0] && b[0]<c[0])
  assert.deepEqual(b,[.15,.4,.6,.9,.9])
  assert.equal(input.at(-1),0)
  assert.equal(respond([.5,0],.5,false)[1],0)
})

test('常用笔容错，坏数据不影响其他笔型及已有预设',()=>{
  const p={name:'钢笔',engine:'fountain',tip,strokeWidth:2,strokeColor:'#003399',fill:'transparent',opacity:80}
  assert.deepEqual(parseFavorites('{'),[])
  assert.equal(normalizeTip({...tip,sharpness:NaN}),undefined)
  assert.equal(parseFavorites(JSON.stringify([{...p,engine:'constructor'},{...p,tip:{}},null,p,p])).length,1)
  assert.ok(tipDefaults('brush').sharpness>tipDefaults('ballpoint').sharpness)
})

test('八种画笔的笔锋参数可往返，旧文件未设置时仍不添加笔锋',async()=>{
  const children=['classic','excalidraw','ballpoint','fountain','pencil','brush','marker','highlighter'].map((engine,i)=>({
    id:'pen'+i,type:'freehand',shape:'feltTipPen',points:[[0,0],[8,4],[16,8]],pressures:[.12,.82,0],
    strokeWidth:2,moriTip:tipDefaults(engine),moriInkVersion:2,moriAdaptiveInk:i===0?undefined:true,
    ...(i===0?{moriBrush:'classic'}:i>1?{moriNib:engine}:{})
  }))
  const {data}=await toExcalidraw({children})
  const out=fromExcalidraw(data).children
  assert.deepEqual(out.map(x=>x.moriTip),children.map(x=>x.moriTip))
  assert.deepEqual(out.map(x=>x.moriAdaptiveInk),children.map(x=>x.moriAdaptiveInk))
  delete data.elements[0].customData.moriBrush.tip
  data.elements[1].customData.moriBrush.tip={...tip,end:-1}
  const legacy=fromExcalidraw(data).children
  assert.equal(legacy[0].moriTip,undefined)
  assert.equal(legacy[1].moriTip,undefined)
})
