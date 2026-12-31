import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()

async function load(p: Page, name: string, buffer: Buffer) {
  await button(p, '切换画布').click()
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button(p, '导入文件或备份').click()])
  await chooser.setFiles({ name, buffer, mimeType: 'application/octet-stream' })
  await expect(p.locator('.pane.projects')).toBeHidden()
}

async function save(p: Page, label: string) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.getByText(label, { exact: true }).click()])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

test('单点、原地重复采样和普通笔迹经 Excalidraw 再导入均保留笔压，零长度连线仍跳过', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  const ink = { type: 'freehand', shape: 'feltTipPen', strokeColor: '#1971c2', strokeWidth: 3 }
  const elements = [
    { ...ink, id: 'dot', points: [[80, 90]], pressures: [0.65] },
    { ...ink, id: 'still', points: [[120, 90], [120, 90]], pressures: [0.3, 0.6] },
    { ...ink, id: 'stroke', points: [[60, 130], [140, 135]], pressures: [0.2, 0.8] },
  ]
  await load(p, '笔记.drawnix', Buffer.from(JSON.stringify({ type: 'drawnix', viewport: {}, elements })))
  await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(3)
  await button(p, '导出').click()
  const scene = await save(p, 'Excalidraw 场景')
  expect(scene.name).toBe('笔记.excalidraw')
  const exported = JSON.parse(scene.bytes.toString()).elements
  expect(exported[0].pressures).toEqual([0.65, 0.65])
  for (const item of exported.slice(0, 2)) {
    expect(item.width).toBeGreaterThan(0)
    expect(item.width).toBeLessThan(0.01)
  }
  await load(p, scene.name, scene.bytes)
  await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(3)
  await button(p, '导出').click()
  const copy = JSON.parse((await save(p, '可编辑画布')).bytes.toString()).elements
  expect(copy).toHaveLength(3)
  expect(copy[0].points[0]).toEqual([80, 90])
  expect(copy[0].pressures[0]).toBe(0.65)
  expect(copy[1].pressures).toEqual([0.3, 0.6])
  expect(copy[2]).toMatchObject({ points: elements[2].points, pressures: elements[2].pressures })

  const dot = { type: 'freedraw', x: 15, y: 20, points: [[0, 0]], pressures: [0.5] }
  await load(p, '外部点迹.excalidraw', Buffer.from(JSON.stringify({ type: 'excalidraw',
    elements: [dot, { ...dot, type: 'line' }, { ...dot, type: 'arrow', points: [[0, 0], [0, 0]] }],
  })))
  await expect(p.locator('.message')).toContainText('跳过 2 项')
  await expect(p.locator('.element-host [plait-freehand]')).toHaveCount(1)
})

test('知识库下载 Markdown 并重导入，完整保留中文、链接、空行和换行', async ({ page: p }) => {
  await p.goto('/', { waitUntil: 'networkidle' })
  await button(p, '知识库').click()
  await button(p, '新建笔记').click()
  const body = '## 读书笔记\n\n- 练习 **双指缩放**\n- [[京都交通备忘]]\n'
  await p.getByPlaceholder('笔记标题', { exact: true }).fill('试读笔记')
  await p.getByLabel('笔记正文', { exact: true }).fill(body)
  const note = await save(p, '下载 Markdown')
  expect(note.name).toBe('试读笔记.md')
  expect(note.bytes.toString()).toBe(body)
  await button(p, '关闭面板').click()
  await load(p, '重新导入.md', note.bytes)
  await button(p, '知识库').click()
  await p.getByText('重新导入', { exact: true }).first().click()
  await expect(p.getByLabel('笔记正文', { exact: true })).toHaveValue(body)
})
