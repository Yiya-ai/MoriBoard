import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { crc32, deflateRawSync } from 'node:zlib'

// Generate real DEFLATE archives without keeping any user workbooks as fixtures.
function archive(name: string, xml: string) {
  const data = Buffer.from(xml)
  const payload = deflateRawSync(data)
  const entry = Buffer.from(name)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50)
  local.writeUInt16LE(20, 4)
  local.writeUInt16LE(8, 8)
  local.writeUInt32LE(crc32(data), 14)
  local.writeUInt32LE(payload.length, 18)
  local.writeUInt32LE(data.length, 22)
  local.writeUInt16LE(entry.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50)
  central.writeUInt16LE(20, 4)
  local.copy(central, 6, 4, 30)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length + entry.length, 12)
  end.writeUInt32LE(local.length + entry.length + payload.length, 16)
  return Buffer.concat([local, entry, payload, central, entry, end])
}

async function open(page: Page, name: string, buffer: Buffer, message: string) {
  const trigger = page.getByRole('button', { name: '导入文件或备份' })
  if (!(await trigger.isVisible())) await page.getByRole('button', { name: '切换画布' }).click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger.click()])
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer })
  await expect(page.locator('.message')).toContainText(message)
}

async function save(page: Page, label: string) {
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: label }).click(),
  ])
  return readFile(await download.path())
}

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
})

test('旧版 XMind 的命名空间、备注、标记、折叠分支和浮动主题均保留', async ({ page }) => {
  const file = archive('content.xml', `<xmap-content xmlns="urn:xmind:xmap:xmlns:content:2.0">
    <sheet><topic><title>旅行 &amp; 预算</title>
      <notes><plain>带上地图</plain></notes>
      <children>
        <topics type="attached"><topic branch="folded"><title>交通</title>
          <marker-refs><marker-ref marker-id="priority-2"/><marker-ref marker-id="task-done"/></marker-refs>
          <children><topics type="attached"><topic><title>火车</title></topic></topics></children>
        </topic></topics>
        <topics type="detached"><topic><title>备选路线</title>
          <notes><html><body><p>备选计划</p></body></html></notes>
        </topic></topics>
      </children>
    </topic></sheet>
  </xmap-content>`)
  await open(page, '旧版导图.xmind', file, '已导入 XMind 主题和层级')
  const { elements } = JSON.parse((await save(page, '可编辑画布')).toString())
  expect(elements).toHaveLength(2)
  expect(elements[0]).toMatchObject({
    type: 'mind', data: { topic: { children: [{ text: '旅行 & 预算' }] }, moriNote: '带上地图' },
    children: [{
      isCollapsed: true,
      data: { topic: { children: [{ text: '交通' }] }, emojis: [{ name: '②' }, { name: '✅' }] },
      children: [{ data: { topic: { children: [{ text: '火车' }] } } }],
    }],
  })
  expect(elements[1]).toMatchObject({ type: 'mind', data: { moriNote:'备选计划',topic: { children: [{ text: '备选路线' }] } } })
  expect((await save(page, '下载导入原件')).equals(file)).toBe(true)
})

test('新版 XMind 仅含富文本的备注以纯文本保留',async({page})=>{
  const file=archive('content.json',JSON.stringify([{rootTopic:{title:'项目',notes:{
    realHTML:{content:'<p>第一行</p><p>资料 &amp; 清单</p>'},
  }}}]))
  await open(page,'富文本备注.xmind',file,'已导入 XMind 主题和层级')
  const {elements}=JSON.parse((await save(page,'可编辑画布')).toString())
  expect(elements[0].data.moriNote).toBe('第一行\n资料 & 清单')
})

test('MindManager 读取带前缀的主题树与多段 XHTML 备注，刷新后仍能下载原件', async ({ page }) => {
  const file = archive('Document.xml', `<ap:Map xmlns:ap="http://schemas.mindjet.com/MindManager/Application/2003"
    xmlns:xhtml="http://www.w3.org/1999/xhtml">
    <ap:OneTopic><ap:Topic><ap:Text PlainText="规划"/>
      <ap:NotesGroup><ap:NotesXhtmlData><xhtml:body>
        <xhtml:p>阶段 <xhtml:b>A</xhtml:b></xhtml:p><xhtml:p>阶段 B</xhtml:p>
      </xhtml:body></ap:NotesXhtmlData></ap:NotesGroup>
      <ap:SubTopics>
        <ap:Topic><ap:Text PlainText="准备"/><ap:SubTopics>
          <ap:Topic><ap:Text PlainText="收集材料"/></ap:Topic>
        </ap:SubTopics></ap:Topic>
        <ap:Topic><ap:Text PlainText="交付"/></ap:Topic>
      </ap:SubTopics>
    </ap:Topic></ap:OneTopic>
  </ap:Map>`)
  await open(page, '计划.mmap', file, '已在新画布导入可编辑思维导图')
  await expect(page.getByLabel('已保存到本机')).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  const { elements } = JSON.parse((await save(page, '可编辑画布')).toString())
  expect(elements).toMatchObject([{
    type: 'mind', data: { moriNote: '阶段 A\n阶段 B', topic: { children: [{ text: '规划' }] } },
    children: [
      { data: { topic: { children: [{ text: '准备' }] } },
        children: [{ data: { topic: { children: [{ text: '收集材料' }] } } }] },
      { data: { topic: { children: [{ text: '交付' }] } } },
    ],
  }])
  expect((await save(page, '下载导入原件')).equals(file)).toBe(true)
})

test('损坏的导图和含 DTD 的 XML 被拒绝，当前画布与其他画布均不变', async ({ page }) => {
  const snapshot = async () => {
    const { current, boards } = JSON.parse((await save(page, '备份全部画布和笔记')).toString())
    return { current, boards: boards.map(({ id, children }: { id: string; children: unknown[] }) => ({ id, children })) }
  }
  const before = await snapshot()
  await open(page, '缺文件.mmap', archive('other.xml', '<Map/>'), '缺少 Document.xml')
  await open(page, '损坏.mmap', archive('Document.xml', '<Map><OneTopic></Map>'), '导图 XML 格式有误')
  await open(page, '无效.mm', Buffer.from('<!DOCTYPE map><map><node TEXT="忽略"/></map>'), 'DTD')
  await page.keyboard.press('Escape')
  expect(await snapshot()).toEqual(before)
})
