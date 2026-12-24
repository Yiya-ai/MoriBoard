import { expect, test } from '@playwright/test'

test('离线重开本机白板，新增导图并刷新，缓存中仅包含静态资源', async ({ page, context }) => {
  test.skip(process.env.MORI_BUILT !== '1', '离线入口只随生产构建生成')
  await page.goto('/')
  await expect(page.locator('.identity')).toBeVisible()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15000 })
  await page.evaluate(async () => {
    await Promise.all(['/healthz', '/api/account/session', '/api/rooms/sync', '/index.html?upgrade=1'].map(path =>
      fetch(path, {method: path.startsWith('/api/') ? 'POST' : 'GET'})))
  })
  await context.setOffline(true)
  try {
    const response = await page.reload({waitUntil:'domcontentloaded'})
    expect(response?.fromServiceWorker()).toBe(true)
    for (const name of ['切换画布','新建画布','思维导图'])
      await page.getByRole('button',{name, exact:true}).click()
    await expect(page.getByText('子主题 1',{exact:true}).first()).toBeVisible()
    await expect(page.getByLabel('已保存到本机')).toHaveCount(1)
    const reopened = await context.newPage()
    await page.close()
    await reopened.goto('/index.html', {waitUntil:'domcontentloaded'})
    await expect(reopened.getByText('子主题 1',{exact:true}).first()).toBeVisible()
    const entries = await reopened.evaluate(async () => {
      const names = (await caches.keys()).filter(n => n.startsWith('moriboard-shell-'))
      const requests = await Promise.all(names.map(async n => (await caches.open(n)).keys()))
      return requests.flat().map(r => new URL(r.url).pathname + new URL(r.url).search)
    })
    expect(entries).toContain('/index.html')
    expect(entries.every(path => /^\/(?:index\.html|mori\.svg|assets\/[\w.-]+|fonts\/[\w-]+\/[\w-]+\.woff2)$/.test(path))).toBe(true)
  } finally {
    await context.setOffline(false)
  }
})
