import test from 'node:test'
import assert from 'node:assert/strict'
import { fromExcalidraw } from '../src/excalidraw.ts'
import { toExcalidraw } from '../src/exchange.ts'
import { validateElements } from '../src/validate.ts'
import { normalizeEmbedUrl,embedSource } from '../src/embedUrl.ts'

const rect={type:'rectangle',id:'r',x:20,y:30,width:200,height:100}
const convert=elements=>fromExcalidraw({type:'excalidraw',elements})

test('frame membership follows fresh ids across file exchange, including forward refs and locked cards',async()=>{
  const {children,flattened,skipped}=convert([
    {...rect,frameId:'owner',locked:true},
    {...rect,id:'url',type:'embeddable',link:'https://example.org/a?b=c',frameId:'owner'},
    {...rect,id:'owner',name:'备忘',type:'frame',width:900,height:400,customData:{moriClip:false}},
  ])
  assert.equal(flattened+skipped,0)
  validateElements(children)
  const {data,simplified}=await toExcalidraw({children})
  assert.equal(simplified,0)
  assert.equal(data.elements.find(e=>e.type==='rectangle').locked,true)
  assert.equal(data.elements.find(e=>e.type==='embeddable').frameId,data.elements.find(e=>e.type==='frame').id)
  const copy=fromExcalidraw(data).children
  validateElements(copy)
  const frame=copy.find(e=>e.moriFrame)
  assert.deepEqual(frame.moriFrame,{name:'备忘',clip:false})
  assert.notEqual(frame.id,children.find(e=>e.moriFrame).id)
  assert.equal(copy.filter(e=>e.moriFrameId===frame.id).length,2)
  assert.equal(copy.find(e=>e.locked).shape,'rectangle')
  assert.equal(copy.find(e=>e.moriEmbed).moriEmbed.url,'https://example.org/a?b=c')
})

test('community labels follow their geometry and remain editable after exchange',async()=>{
  const label={...rect,type:'text',id:'t',containerId:'r',text:'审批',fontSize:16}
  const {children}=convert([label,rect])
  assert.equal(children.length,1)
  assert.equal(children[0].text.children[0].text,'审批')
  const roundTrip=fromExcalidraw((await toExcalidraw({children})).data)
  assert.equal(roundTrip.children.length,1)
  assert.equal(roundTrip.children[0].text.children[0].text,'审批')
  assert.equal(convert([label,rect,{...label,id:'t2'}]).children.length,2)
})

test('skip invalid embeds without executing HTML, reject malformed local metadata',()=>{
  for(const url of ['data:text/html,test','javascript:alert(1)','https://user:pw@example.org/','file:///abc','<iframe>','https://a.test/'+'z'.repeat(4096)]){
    assert.equal(normalizeEmbedUrl(url),null)
    assert.equal(convert([rect,{...rect,type:'iframe',link:url}]).skipped,1)
    assert.throws(()=>validateElements([{...convert([rect]).children[0],moriEmbed:{url}}]),/网页地址/)
  }
  const item=convert([rect]).children[0]
  assert.throws(()=>validateElements([{...item,locked:1}]),/锁定状态/)
  assert.throws(()=>validateElements([{...item,moriFrame:{name:'a',clip:1}}]),/画框格式/)
  assert.equal(embedSource('https://youtu.be/ab_cd?t=2m10s'),'https://www.youtube-nocookie.com/embed/ab_cd?start=130')
  const other='https://youtube.com.example.org/watch?v=abc'
  assert.equal(embedSource(other),other)
})
