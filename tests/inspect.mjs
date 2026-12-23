import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
for (const [name, width, height] of [
  ['desktop', 1440, 900],
  ['phone', 390, 844],
]) {
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 400))
  })
  page.on('pageerror', (err) => console.log(err.stack.slice(0, 650)))
  await page.goto(process.env.URL || 'http://127.0.0.1:7281', {
    waitUntil: 'networkidle',
    timeout: 60000,
  })
  await page.waitForTimeout(650)
  console.log((await page.locator('body').innerText()).slice(0, 500))
  await page.screenshot({ path: 'docs/' + name + '.png' })
  await page.close()
}
await browser.close()
