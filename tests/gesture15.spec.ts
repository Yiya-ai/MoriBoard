import { expect, test, type Page } from '@playwright/test'

test.use({ hasTouch:true, isMobile:true, viewport:{width:1024,height:768} })

type Sample = ['down'|'move'|'up',number,number,number] | ['touchstart'|'touchmove'|'touchend',number[],number]
const ink = (page:Page) => page.locator('.element-host [plait-freehand]')
const zoom = (page:Page) => page.getByTestId('zoom-menu-trigger')

// Deliver a batch synchronously, before the next animation frame. Pointer 1 is
// Pencil, pointer 2 is a resting palm, 3 and 4 are the navigating fingers.
async function batch(page:Page, ...samples:Sample[]) {
  await page.locator('.board-host-svg').first().evaluate((svg,events)=>{
    for(const [phase,id,x,y] of events) {
      if(Array.isArray(id)) {
        const touches=id.map((clientX,i)=>new Touch({target:svg,identifier:i+10,clientX,clientY:x}))
        svg.dispatchEvent(new TouchEvent(phase,{bubbles:true,cancelable:true,touches,targetTouches:touches,changedTouches:touches}))
      } else {
        const size=id===2?85:10
        svg.dispatchEvent(new PointerEvent('pointer'+phase,{
          bubbles:true,cancelable:true,pointerType:id===1?'pen':'touch',pointerId:id,
          clientX:x,clientY:y,width:size,height:size,isPrimary:id===1||id===3,
          button:phase==='move'?-1:0,buttons:phase==='up'?0:1,pressure:phase==='up'?0:.5,
        }))
      }
    }
  },samples)
}

async function checkCenter(page:Page,x:number,y:number) {
  const box=(await ink(page).first().boundingBox())!
  expect(Math.abs(box.x+box.width/2-x)).toBeLessThan(4)
  expect(Math.abs(box.y+box.height/2-y)).toBeLessThan(4)
}

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('mori-pen-only','1'))
  await page.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布'])await page.getByRole('button',{name,exact:true}).first().tap()
  await expect(page.locator('.blank')).toBeVisible()
  await page.keyboard.press('7')
  await batch(page,['down',1,440,340],['move',1,460,340],['up',1,480,340])
  await expect(ink(page)).toHaveCount(1)
})

test('完整双指触摸与滞后单指指针同帧到达时，缩放和中点不回跳',async({page})=>{
  await batch(page,
    ['down',3,360,340],['down',4,560,340],['touchstart',[360,560],340],
    ['touchmove',[340,640],380],['move',3,340,380])
  await expect(zoom(page)).toHaveText('150%')
  await checkCenter(page,490,380)
  await batch(page,['up',3,340,380],['up',4,640,380],['touchend',[],380])
  await expect(zoom(page)).toHaveText('150%')
  await checkCenter(page,490,380)
})

test('偏离笔迹中心反复快速捏合与平移，缩放锚点不漂移',async({page})=>{
  for(let i=0;i<4;i++){
    await batch(page,['down',3,400,400],['down',4,600,400],
      ['move',3,390,370],['move',4,690,370],['up',3,390,370],['up',4,690,370])
    await expect(zoom(page)).toHaveText('150%')
    await checkCenter(page,480,280)
    await batch(page,['down',3,390,370],['down',4,690,370],
      ['move',3,400,400],['move',4,600,400],['up',3,400,400],['up',4,600,400])
    await expect(zoom(page)).toHaveText('100%')
    await checkCenter(page,460,340)
  }
  await expect(ink(page)).toHaveCount(1)
})

test('两笔之间滞留的手掌不和新手指配对，另两指可导航后继续写',async({page})=>{
  await batch(page,['down',1,450,420],['down',2,720,560],['move',1,475,420],['up',1,490,420],
    ['down',3,330,340],['move',2,680,540],['move',3,360,340],['touchmove',[680,360],340])
  await expect(ink(page)).toHaveCount(2)
  await expect(zoom(page)).toHaveText('100%')
  await checkCenter(page,460,340)
  await batch(page,['down',4,560,340],['move',3,310,340],['move',4,610,340],
    ['up',4,610,340],['up',3,310,340])
  await expect(zoom(page)).toHaveText('150%')
  await batch(page,['down',1,470,500],['move',2,650,520],['move',1,500,500],['up',1,510,500],['up',2,650,520])
  await expect(ink(page)).toHaveCount(3)
  await checkCenter(page,460,340)
})

test('双指平移时容忍两像素指距变化，中途落掌不打断导航或触发重做',async({page})=>{
  // Only one finger crosses the tap threshold on the first frame.
  await batch(page,['down',3,360,340],['down',4,560,340],['move',3,363,342],['move',4,565,342])
  await checkPan(464,342)
  await batch(page,['move',3,400,360],['move',4,602,360])
  await checkPan(501,360)
  await batch(page,['down',2,780,560],['move',2,690,480],['move',3,430,390],['move',4,630,390])
  await checkPan(530,390)
  await batch(page,['up',4,630,390],['up',3,430,390],['move',2,590,440],['up',2,590,440])
  await checkPan(530,390)
  await expect(ink(page)).toHaveCount(1)

  async function checkPan(x:number,y:number) {
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await expect(zoom(page)).toHaveText('100%')
    await checkCenter(page,x,y)
  }
})
