import { test, expect, type Page } from '@playwright/test'
import { inflateSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { button, openNested } from './frameExport10.fixture'

async function downloadPdf(p: Page, touch = false) {
  const pending = p.waitForEvent('download')
  const save = button(p, '下载 PDF')
  if (touch) await save.tap()
  else await save.click()
  const file = await pending
  // Latin-1 preserves the original byte offsets used by the cross-reference table.
  const pdf = (await readFile(await file.path())).toString('latin1')
  expect(pdf.startsWith('%PDF-1.4')).toBe(true)
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  expect(pdf).toMatch(/\/Subtype\s*\/Image\b/)
  const stream = pdf.match(/\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/)
  expect(stream).not.toBeNull()
  const start = stream!.index! + stream![0].length
  const pixels = inflateSync(Buffer.from(pdf.slice(start, start + Number(stream![1])), 'latin1'))
  expect(pixels.some(value => value < 190), 'PDF 应有可见图形，不能只有白底').toBe(true)
  const offset = pdf.match(/startxref\s+(\d+)\s+%%EOF\s*$/)
  expect(offset).not.toBeNull()
  expect(pdf.slice(Number(offset![1]), Number(offset![1]) + 4)).toBe('xref')
  const box = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/)
  expect(box).not.toBeNull()
  return { name: file.suggestedFilename(), width: Number(box![1]), height: Number(box![2]) }
}

test.describe('平板触控导出', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } })
  test('中文思维导图全图 PDF 按内容宽高比生成', async ({ page: p }) => {
    await p.goto('/', { waitUntil: 'networkidle' })
    for (const name of ['切换画布', '新建画布', '思维导图']) await button(p, name).tap()
    await expect(p.locator('.element-host')).toContainText('分支主题 1')
    await button(p, '切换画布').tap()
    await button(p, '导出').tap()
    await p.getByRole('button', { name: /导出 PDF/ }).tap()
    await expect(p.getByLabel('仅导出选区')).not.toBeChecked()
    const ratio = await p.getByAltText('导出图片预览').evaluate(async (image: HTMLImageElement) => {
      await image.decode()
      return image.naturalWidth / image.naturalHeight
    })
    const { name, width, height } = await downloadPdf(p, true)
    expect(name).toBe('思维导图.pdf')
    expect(width / height).toBeCloseTo(ratio, 2)
  })
})

test('选中旋转画框后 PDF 按画框本地朝向适配横向 A4', async ({ page: p }) => {
  await openNested(p)
  await button(p, '导出').click()
  await p.getByRole('button', { name: /导出 PDF/ }).click()
  await expect(p.getByLabel('仅导出画框')).toBeChecked()
  await button(p, 'A4').click()
  const { name, width, height } = await downloadPdf(p)
  expect(name).toMatch(/-外框\.pdf$/)
  expect([width, height]).toEqual([841.89, 595.28])
})

test('仅导出竖向矩形选区时忽略远处图形，自动选择纵向 A4', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  for (const name of ['切换画布', '新建画布', '空白画布']) await button(p, name).click()
  for (const x of [300, 850]) {
    await p.locator('.draw-toolbar').getByRole('button', { name: /长方形/ }).click()
    await p.mouse.move(x, 280)
    await p.mouse.down()
    await p.mouse.move(x + 80, 490, { steps: 12 })
    await p.mouse.up()
  }
  await expect(p.locator('.element-host [plait-geometry]')).toHaveCount(2)
  await button(p, '导出').click()
  await p.getByRole('button', { name: /导出 PDF/ }).click()
  await expect(p.getByLabel('仅导出选区')).toBeChecked()
  await button(p, 'A4').click()
  const { name, width, height } = await downloadPdf(p)
  expect(name).toBe('未命名画布-选区.pdf')
  expect([width, height]).toEqual([595.28, 841.89])
})
