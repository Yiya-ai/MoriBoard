import test from 'node:test'
import assert from 'node:assert/strict'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'

const pen = {id:'ink', type:'freedraw', x:10, y:30, points:[[0,0],[6,4],[28,19]]}
const scene = (...elements)=>fromExcalidraw({type:'excalidraw', elements})

test('Excalidraw 原生等宽和防抖参数往返，过滤失效压感', async()=>{
  const strokeOptions = {variability:'constant', streamline:0}
  const {children, flattened} = scene({...pen, strokeOptions, simulatePressure:false, pressures:[]})
  assert.equal(flattened,0)
  assert.equal(children[0].moriPressure,'constant')
  assert.equal(children[0].moriDynamics.streamline,0)
  const {data,simplified}=await toExcalidraw({children})
  assert.equal(simplified,0)
  assert.deepEqual(data.elements[0].strokeOptions,strokeOptions)
  assert.equal(data.elements[0].customData,undefined)
})

test('经典笔尖与自定义压感采用扩展数据往返，各计一次第三方渲染差异', async()=>{
  const moriDynamics = {streamline:0.8,smoothing:0.3,thinning:0.92}
  const {children}=scene({...pen, simulatePressure:false, pressures:[0.1,0.8,0.3]},pen)
  Object.assign(children[0],{moriBrush:'classic',moriDynamics})
  Object.assign(children[1],{moriDynamics})
  const {data,simplified}=await toExcalidraw({children})
  assert.equal(simplified,2)
  const round=fromExcalidraw(JSON.parse(JSON.stringify(data)))
  assert.equal(round.flattened,0)
  assert.deepEqual(round.children.map(e=>e.moriDynamics),[moriDynamics,moriDynamics])
  assert.deepEqual(round.children[0].pressures,children[0].pressures)
  assert.equal(round.children[0].moriBrush,'classic')
  assert.equal(round.children[1].moriBrush,undefined)
})

test('外部笔刷设置仅接受白名单字段及安全数值',()=>{
  const {children}=scene({...pen,strokeOptions:{streamline:88,variability:'other'},
    customData:{moriBrush:{engine:'classic',smoothing:'bad',thinning:-2,other:true}}})
  assert.deepEqual(children[0].moriDynamics,{streamline:1,smoothing:0.5,thinning:0})
  assert.equal(children[0].moriPressure,undefined)
  assert.equal(children[0].other,undefined)
})
