import { test, expect } from '@playwright/test'

test.use({ hasTouch:true, isMobile:true, viewport:{width:1024,height:768} })

test('平板快捷属性支持绘制前调色、选中后展开、旋转屏幕及复制删除',async({page:p})=>{
  await p.goto('/',{waitUntil:'networkidle'})
  for(const name of ['切换画布','新建画布','空白画布']) {
    await p.getByRole('button',{name,exact:true}).first().tap()
  }
  await p.keyboard.press('2')
  const rail=p.getByRole('toolbar',{name:'快捷属性'})
  const action=(name:string)=>rail.getByRole('button',{name,exact:true})
  const full=p.locator('.selected-shape-actions')
  await expect(rail).toHaveCSS('width','48px')
  await expect(full).toBeHidden()
  await expect(action('删除所选')).toHaveCount(0)
  await action('背景调色板').tap()
  const palette=rail.getByRole('dialog',{name:'背景调色板'})
  await expect(palette).toBeInViewport({ratio:0.99})
  await palette.getByRole('button',{name:'蓝色',exact:true}).tap()
  await palette.getByRole('button',{name:'关闭调色板'}).tap()
  await action('调整图形属性').tap()
  await full.getByRole('button',{name:'粗线',exact:true}).tap()
  await action('调整图形属性').tap()
  const client=await p.context().newCDPSession(p)
  for(let i=0;i<=12;i++) {
    await client.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:420+i*16,y:260+i*10}]})
  }
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  const shapes=p.locator('[plait-geometry]')
  await expect(shapes).toHaveCount(1)
  await action('调整图形属性').tap()
  await expect(full.getByRole('button',{name:'粗线',exact:true})).toHaveAttribute('aria-pressed','true')
  await p.setViewportSize({width:768,height:1024})
  await expect(rail).toBeInViewport({ratio:0.99})
  await action('描边调色板').tap()
  await expect(full).toBeHidden()
  await expect(rail.getByRole('dialog')).toBeInViewport({ratio:0.99})
  await action('关闭调色板').tap()
  await action('复制副本').tap()
  await expect(shapes).toHaveCount(2)
  await action('删除所选').tap()
  await expect(shapes).toHaveCount(1)
})
