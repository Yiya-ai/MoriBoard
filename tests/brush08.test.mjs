import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, normalizeDynamics } from '../packages/drawnix/src/plugins/freehand/dynamics.ts'
import { getFreeDrawSvgPath } from '../packages/drawnix/src/plugins/freehand/excalidraw-stroke.ts'

const sample = {
  points: Array.from({length:80},(_,i)=>[i*2, 20+Math.sin(i/6)*12+Math.sin(i*2)]),
  pressures: Array.from({length:80},(_,i)=>0.1+Math.sin(i/27)*0.8),
  strokeWidth: 3, simulatePressure: false,
}
const draw = strokeOptions=>getFreeDrawSvgPath({...sample,strokeOptions})

test('未标记的历史笔迹保持默认渲染，非法设置不会污染渲染',()=>{
  assert.equal(draw(defaults(false)),draw(undefined))
  assert.deepEqual(normalizeDynamics(true,{streamline:NaN,thinning:2,smoothing:-1}),{streamline:0.7,smoothing:0,thinning:1})
  assert.deepEqual(normalizeDynamics(false,null),defaults(false))
})

test('三个画笔参数独立影响生成的真实 SVG，等宽最大防抖仍有轨迹',()=>{
  for(const key of ['streamline','smoothing','thinning']) {
    assert.notEqual(draw({[key]:0}),draw({[key]:1}), key)
  }
  const d=draw({streamline:1,variability:'constant'})
  assert.ok(d.length>200)
  assert.doesNotMatch(d,/NaN|Infinity/)
})
