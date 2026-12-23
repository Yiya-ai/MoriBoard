import { test, expect, type Page } from '@playwright/test'

const host = 'whiteboard.test:7281'
const old = 'http://' + host
const secure = 'https://' + host

// Intercept both origins so the browser exercises real storage separation,
// popup messaging and Web Locks without using the network or a test CA.
test.beforeEach(async ({ context, baseURL }) => {
  await context.route(url => url.host === host, async route => {
    const { pathname, search } = new URL(route.request().url())
    const response = await route.fetch({ url: baseURL + pathname + search })
    await route.fulfill({ response })
  })
})

// Wait for in-flight redirected assets before Playwright disposes the
// context request client. A visible canvas may still have pending fonts.
test.afterEach(async ({ context }) => {
  await context.unrouteAll({ behavior: 'wait' })
})

async function workspace(page: Page) {
  return page.evaluate(() => new Promise<{ boards: { id: string }[], current: string, notes: unknown[] }>((resolve, reject) => {
    const request = indexedDB.open('MoriBoard')
    request.onsuccess = () => {
      const db = request.result
      const record = db.transaction('workspace').objectStore('workspace').get('workspace-v1')
      record.onsuccess = () => { resolve(record.result); db.close() }
      record.onerror = () => reject(record.error)
    }
    request.onerror = () => reject(request.error)
  }))
}

test('空旧站点直接打开 HTTPS 白板', async ({ page }) => {
  await page.goto(old + '/index.html?upgrade=1')
  await expect(page).toHaveURL(secure + '/')
  await expect(page.locator('.board-host-svg')).toBeVisible()
})

test('旧版工作区经确认合并，HTTPS 编辑锁及两个来源的原有内容均保留', async ({ page, context }) => {
  const existing = await context.newPage()
  for (const [p, url] of [[page,old+'/index.html'],[existing,secure+'/']] as const) {
    await p.goto(url, { waitUntil: 'networkidle' })
    await expect(p.getByLabel('已保存到本机')).toHaveCount(1)
  }
  const before = await workspace(page)
  const prior = await workspace(existing)
  await page.goto(old + '/index.html?upgrade=1')
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: '迁移到 HTTPS' }).click(),
  ])
  const confirm = popup.getByRole('button', { name: '确认合并' })
  await confirm.click()
  await expect(popup.getByRole('status')).toContainText('请先关闭其他 HTTPS')
  await existing.close()
  await confirm.click()
  await expect(popup).toHaveURL(secure + '/')
  await expect(page.getByRole('heading', { name: '迁移完成' })).toBeVisible()
  const after = await workspace(popup)
  expect(after.boards).toHaveLength(before.boards.length + prior.boards.length)
  expect(after.notes).toHaveLength(before.notes.length + prior.notes.length)
  expect(after.boards.slice(-prior.boards.length)).toEqual(prior.boards)
  expect(await workspace(page)).toEqual(before)
})
