import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseOutline, asOutline, exportMap, jsonTopics, mapExtension } from '../src/mindFormats.ts'

const roots=[{title:'计划 & 时间',children:[{title:'研究',done:true,children:[
  {title:'文档',done:false,children:[]},
]}]},{title:'其他',children:[]}]

test('Markdown 多张导图、任务及缩进文本的层级可往返',()=>{
  assert.deepEqual(parseOutline('# 计划 & 时间\n- [x] 研究\n  1. [ ] 文档\n```js\nskip\n```\n# 其他'),roots)
  assert.deepEqual(parseOutline(asOutline(roots,true)),roots)
  assert.equal(asOutline(roots,false),'计划 & 时间\n\t研究\n\t\t文档\n其他')
  assert.equal(parseOutline(asOutline(roots,false),false)[0].children[0].children[0].title,'文档')
  assert.equal(mapExtension('Note.SMM'),'smm')
})

test('思绪、百度脑图与 Mind Elixir 单根导图保留备注、任务与优先级，多根自动加共同根',()=>{
  const items=[{...roots[0],priority:3,collapsed:true,note:'收集\n资料'}]
  for (const kind of ['smm','km','json']) {
    assert.deepEqual(jsonTopics(JSON.parse(exportMap(kind,items,'项目'))),items)
    assert.deepEqual(jsonTopics(JSON.parse(exportMap(kind,roots,'项目'))),[{title:'项目',children:roots}])
  }
  assert.deepEqual(jsonTopics({root:{data:{text:'<b>日程</b>&amp;清单',richText:true,progress:9}}}),
    [{title:'日程&清单',done:true,children:[]}])
})

test('导图格式检查在转换前拒绝有误的子节点、空大纲和超限输入',()=>{
  assert.throws(()=>jsonTopics({nodeData:{topic:'root',children:[{}]}}),/标题/)
  assert.throws(()=>parseOutline('  '),/大纲/)
  assert.throws(()=>parseOutline('item\n'.repeat(5001)),/5000/)
  assert.throws(()=>parseOutline(Array.from({length:65},(_,i)=>' '.repeat(i)+'x').join('\n')),/64/)
  assert.throws(()=>exportMap('xmind',[],'空白'),/没有/)
  const many=Array(5000).fill({title:'主题',children:[]})
  assert.throws(()=>exportMap('smm',many,'目录'),/5000/)
  assert.doesNotThrow(()=>exportMap('opml',many,'目录'))
})


test('空白标题导出非空大纲，可重新导入',()=>{
  for(const kind of ['txt','md']){
    const data=exportMap(kind,[{title:'  ',children:[]}],'空白主题')
    assert.equal(parseOutline(data,kind==='md')[0].title,'未命名主题')
  }
})
