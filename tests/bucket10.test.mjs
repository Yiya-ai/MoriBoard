import test from 'node:test'
import assert from 'node:assert/strict'
import {bucketFace} from '../packages/excalidraw/bucket.ts'

function path(...points){
  return points.slice(1).map((point,i)=>({segment:[points[i],point],elementId:String(i)}))
}
const box=path([0,0],[300,0],[300,300],[0,300],[0,0])
function area(p){
  return Math.abs(p.reduce((sum,[x,y],i)=>i?sum+x*p[i-1][1]-y*p[i-1][0]:sum,0))/2
}
test('交叉长线与 T 接点切出最小区域，外侧不填',()=>{
  const split=[...box,...path([100,-30],[100,310]),...path([0,180],[300,180])]
  assert.equal(area(bucketFace(split,[210,260]).points),24000)
  assert.equal(area(bucketFace(split,[50,250]).points),12000)
  assert.equal(bucketFace(split,[400,250]),null)
})
test('短缝桥接不改变顶点，开放轮廓与过多线段安全退出',()=>{
  const gap=n=>path([0,0],[300,0],[300,300],[0,300],[0,n])
  assert.equal(area(bucketFace(gap(5),[80,80]).points),90000)
  assert.equal(bucketFace(gap(20),[80,80]),null)
  assert.equal(bucketFace(Array(2561).fill(box[0]),[0,0]),null)
})
test('凹多边形与两个独立孔洞保留桥接路径',()=>{
  const concave=path([0,0],[200,0],[200,200],[100,200],[100,100],[0,100],[0,0])
  assert.equal(area(bucketFace(concave,[70,70]).points),30000)
  assert.equal(bucketFace(concave,[70,170]),null)
  const first=path([30,30],[60,30],[60,90],[30,90],[30,30])
  const second=path([130,130],[160,130],[160,190],[130,190],[130,130])
  const nested=[...box,...first,...second]
  assert.equal(area(bucketFace(nested,[90,90]).points),86400)
  assert.equal(area(bucketFace(nested,[45,45]).points),1800)
})
