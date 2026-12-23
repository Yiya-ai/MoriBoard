import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('独立文本切换自动宽度后重新测量并固定右边缘，一次撤销恢复原宽度', async ({page}) => {
  const text = {
    id:'shortNote',type:'geometry',shape:'text',autoSize:false,points:[[0,0],[350,38]],
    text:{type:'paragraph',align:'right',children:[{text:'自动排版','font-size':'18'}]},
  }
  await page.goto('/',{waitUntil:'networkidle'})
  await page.locator('input[accept*=".drawnix,"]').first().setInputFiles({
    name:'宽度.drawnix',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({type:'drawnix',viewport:{zoom:1},elements:[text]})),
  })
  const box = page.locator('.element-host [plait-data-id="shortNote"] foreignObject').first()
  await expect(box).toBeVisible()
  const width = async () => (await box.boundingBox())!.width
  const before = await width()
  await page.getByText('自动排版',{exact:true}).first().click()
  const button = page.getByRole('button',{name:'自动宽度',exact:true})
  await expect(button).toHaveAttribute('aria-pressed','false')
  await page.keyboard.press('Alt+w')
  await expect(button).toHaveAttribute('aria-pressed','true')
  await expect.poll(width).toBeLessThan(before * .6)
  await page.keyboard.press('Control+z')
  await expect(button).toHaveAttribute('aria-pressed','false')
  await expect.poll(width).toBeCloseTo(before)
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed','true')
  await page.getByRole('button',{name:'导出',exact:true}).first().click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByText('可编辑画布',{exact:true}).click()])
  const {elements:[saved]} = JSON.parse(await readFile(await file.path(),'utf8'))
  expect(saved).toMatchObject({id:text.id,autoSize:true,text:text.text})
  expect(saved.points[0][0]).toBeGreaterThan(150)
  expect(saved.points[1][0]).toBeCloseTo(350)
})
