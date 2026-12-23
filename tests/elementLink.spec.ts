import { expect, test } from '@playwright/test'

test('本机对象链接支持跨画布、重新打开和失效提示，不复制查询参数', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => { sessionStorage.setItem('test-link',value) } },
    })
  })
  await page.goto('/?source=example',{waitUntil:'networkidle'})
  const button = (name:string) => page.getByRole('button',{name,exact:true}).first()
  for (const name of ['切换画布','新建画布','流程图']) await button(name).click()
  const target = page.getByText('发布上线',{exact:true}).first()
  await target.click()
  const copy = button('复制本机对象链接')
  await copy.click()
  await expect(page.getByText('已复制对象链接，仅本机同一浏览器可用')).toBeVisible()
  const link = new URL((await page.evaluate(()=>sessionStorage.getItem('test-link')))!)
  expect(link.search).toBe('')
  expect(link.hash).toMatch(/^#local-board=[^&]+&element=.+/)
  for (const name of ['切换画布','新建画布','空白画布']) await button(name).click()
  await expect(target).toHaveCount(0)
  await page.evaluate(hash=>{ location.hash=hash },link.hash)
  await expect(copy).toBeVisible()
  await expect(target).toBeInViewport()
  await expect.poll(async()=>{
    const bounds = await target.boundingBox()
    return Math.abs(bounds!.x+bounds!.width/2-page.viewportSize()!.width/2)
  }).toBeLessThan(36)
  await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
  await page.goto(link.href,{waitUntil:'networkidle'})
  await expect(copy).toBeVisible()
  await expect(target).toBeInViewport()
  await page.evaluate(hash=>{ location.hash=hash },link.hash.replace(/element=.*/,'element=gone'))
  await expect(page.getByText(/本机找不到该对象/)).toBeVisible()
  await expect(target).toBeInViewport()
})
