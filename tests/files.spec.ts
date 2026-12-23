import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function exportFile(page: Page, label: string, suffix: string) {
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: label }).click(),
  ])
  expect(download.suggestedFilename().toLowerCase()).toMatch(new RegExp('\\.' + suffix + '$'))
  expect(await download.failure()).toBeNull()
  return readFile(await download.path())
}

async function importFile(page: Page, name: string, buffer: Buffer, message: string) {
  await page.getByRole('button', { name: '切换画布' }).click()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '导入文件或备份' }).click(),
  ])
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer })
  await expect(page.getByText(message, { exact: false })).toBeVisible()
}

async function workspace(page: Page) {
  return JSON.parse((await exportFile(page, '备份全部画布和笔记', 'json')).toString())
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '切换画布' })).toBeVisible()
})

test('XMind portable hierarchy survives reimport', async ({ page }) => {
  const outline = await exportFile(page, '.md', 'md')
  expect(outline.toString()).toMatch(/\n\s*- /)
  const zip = await exportFile(page, 'XMind 主题树', 'xmind')
  expect(zip.subarray(0, 2).toString()).toBe('PK')
  await importFile(page, '重建导图.xmind', zip, '已导入 XMind 主题和层级')
  await expect(page.getByRole('button', { name: '切换画布' })).toContainText('重建导图')
  expect((await exportFile(page, '下载导入原件', 'xmind')).equals(zip)).toBe(true)
  expect((await exportFile(page, '.md', 'md')).toString()).toEqual(outline.toString())
})

test('Drawnix opens on a separate editable board', async ({ page }) => {
  const drawing = await exportFile(page, '可编辑画布', 'drawnix')
  const { elements } = JSON.parse(drawing.toString())
  expect(elements.length).toBeGreaterThan(0)
  await importFile(page, '可编辑副本.drawnix', drawing, '已在新画布打开 Drawnix 文件')
  await expect(page.getByRole('button', { name: '切换画布' })).toContainText('可编辑副本')
  const copy = JSON.parse((await exportFile(page, '可编辑画布', 'drawnix')).toString())
  expect(copy.elements.map(({ id }: { id: string }) => id)).toEqual(
    elements.map(({ id }: { id: string }) => id),
  )
})

test('workspace merge remaps note references and keeps originals', async ({ page }) => {
  await page.getByText('行前清单', { exact: false }).first().click({ force: true })
  await page.getByLabel('素材与演示').click()
  await page.getByLabel('素材名称').fill('京都便签')
  await page.getByText('收藏选区', { exact: true }).click()
  await expect(page.locator('.asset-use')).toContainText('京都便签')
  await page.getByText('画框演示', { exact: true }).click()
  await page.getByLabel('画框名称').fill('封面')
  await page.getByText('保存当前视角').click()
  await expect(page.locator('.asset-use')).toContainText('封面')
  const backup = await exportFile(page, '备份全部画布和笔记', 'json')
  const before = JSON.parse(backup.toString())
  expect(before.collections.favorites[0].name).toBe('京都便签')
  expect(before.notes.length).toBeGreaterThan(0)
  await importFile(page, '工作区.mori.json', backup, '已合并备份')
  const after = await workspace(page)
  expect(after.boards).toHaveLength(before.boards.length * 2)
  expect(after.notes).toHaveLength(before.notes.length * 2)
  expect(after.current).not.toEqual(before.current)
  expect(after.collections.frames.map((g: { boardId: string }) => g.boardId)).toEqual([
    after.current,
    before.current,
  ])
  expect(after.collections.frames[0].slides[0].name).toEqual('封面')
  expect(after.collections.favorites.some((f: { name: string }) => f.name === '京都便签')).toBe(true)
  expect(after.notes).toEqual(expect.arrayContaining(before.notes))
  const ids = after.boards.map(({ id }: { id: string }) => id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const note of before.notes) {
    const index = before.boards.findIndex(({ id }: { id: string }) => id === note.boardId)
    expect(after.notes).toContainEqual({
      ...note,
      id: expect.not.stringMatching(new RegExp('^' + note.id + '$')),
      boardId: ids[index],
    })
  }
})

test('Excalidraw import reports degraded and unsupported elements', async ({ page }) => {
  const box = { x: 1, y: 2, width: 80, height: 60 }
  const scene = {
    type: 'excalidraw',
    elements: [
      { ...box, id: 'rect', type: 'rectangle', roughness: 1 },
      { ...box, id: 'circle', x: 200, type: 'ellipse' },
      { ...box, id: 'unsupported', type: 'video' },
    ],
  }
  await importFile(
    page,
    '外部图形.excalidraw',
    Buffer.from(JSON.stringify(scene)),
    '导入 2 项，简化 1 项，跳过 1 项',
  )
  const { boards } = await workspace(page)
  expect(boards[0].title).toBe('外部图形')
  expect(boards[0].children).toHaveLength(2)
  const backup = await exportFile(page, '备份全部画布和笔记', 'json')
  await importFile(page, '原件.mori.json', backup, '已合并备份')
  await expect(page.getByLabel('已保存到本机')).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  expect((await exportFile(page, '下载导入原件', 'excalidraw')).toString()).toBe(JSON.stringify(scene))
})

test('export downloads PNG and SVG image data', async ({ page }) => {
  const png = await exportFile(page, '高清图片', 'png')
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.readUInt32BE(16)).toBeGreaterThan(0)
  expect(png.readUInt32BE(20)).toBeGreaterThan(0)
  const svg = await exportFile(page, '矢量图片', 'svg')
  expect(svg.toString()).toMatch(/<svg\b[\s\S]+<\/svg>/)
})
