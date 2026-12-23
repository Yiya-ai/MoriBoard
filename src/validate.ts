import { normalizeEmbedUrl } from './embedUrl.ts'
import type { PlaitElement } from '@plait/core'
import type { Space } from './scene'

type Item = Record<string, unknown>
const object = (v: unknown): v is Item => !!v && typeof v === 'object' && !Array.isArray(v)
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w.:-]{1,200}$/.test(v)
const number = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= 1e8
const point = (v: unknown) => Array.isArray(v) && v.length === 2 && number(v[0]) && number(v[1])
function check(ok: unknown, message = '画布元素格式错误'): asserts ok {
  if (!ok) throw new Error(message)
}

// Limit extension fields too, since Plait may clone them with the rest of a node.
function checkTree(value: unknown, depth = 0) {
  check(depth <= 150, '文件结构过深')
  if (Array.isArray(value)) {
    for (const child of value) checkTree(child, depth + 1)
  } else if (object(value)) {
    for (const key of Object.keys(value)) {
      check(key !== '__proto__' && key !== 'constructor' && key !== 'prototype', '文件包含无效字段')
      checkTree(value[key], depth + 1)
    }
  }
}

// Mirror the basic, flowchart and UML shape engines registered by @plait/draw.
const geometry = new Set(
  `rectangle ellipse diamond roundRectangle parallelogram text triangle leftArrow
  trapezoid rightArrow cross star pentagon hexagon octagon pentagonArrow processArrow twoWayArrow
  comment roundComment cloud process decision data connector terminal manualInput preparation
  manualLoop merge delay storedData or summingJunction predefinedProcess offPage document multiDocument
  database hardDisk internalStorage noteCurlyRight noteCurlyLeft noteSquare display actor useCase container
  note simpleClass activityClass branchMerge port package combinedFragment class interface object
  component componentBox template activation deletion assembly providedInterface requiredInterface`.split(
    /\s+/,
  ),
)

function image(url: unknown) {
  check(
    typeof url === 'string' &&
      url.length <= 32_000_000 &&
      /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|svg\+xml);base64,[a-z\d+/]+={0,2}$/i.test(url),
    '只支持内嵌图片',
  )
}

function paragraph(v: unknown, depth = 0) {
  check(depth <= 10 && object(v) && Array.isArray(v.children) && v.children.length > 0, '文本结构错误')
  for (const child of v.children) {
    check(object(child), '文本节点错误')
    if (typeof child.text === 'string') continue
    check(
      child.type === 'link' &&
        typeof child.url === 'string' &&
        /^(https?:\/\/|mailto:|#)/i.test(child.url),
      '链接格式错误',
    )
    paragraph(child, depth + 1)
  }
}

function validateAppearance(ink: unknown, fill: unknown, corner: unknown) {
  check(ink == null || ink === 'clean' || ink === 'ink' || ink === 'sketch', '笔触风格无效')
  check(fill == null || fill === 'solid' || fill === 'hachure' || fill === 'cross-hatch', '填充纹理无效')
  check(
    corner == null || corner === 'native' || corner === 'round' || corner === 'square',
    '边角样式无效',
  )
}
function validateScene(value: unknown, budget: { nodes: number; points: number }) {
  check(Array.isArray(value), '缺少画布元素列表')
  const ids = new Set<string>()
  const groups = new Map<string, string | undefined>()
  function visit(node: unknown, depth: number) {
    check(++budget.nodes <= 50000 && ids.size < 10000 && depth <= 64, '画布元素过多或导图层级过深')
    check(object(node) && id(node.id) && !ids.has(node.id), '元素编号无效或重复')
    ids.add(node.id)
    const { type, points, shape, groupId } = node
    validateAppearance(node.moriInk, node.moriFill, node.moriCorner)
    check(groupId == null || id(groupId), '分组编号错误')
    check(node.locked==null || typeof node.locked==='boolean','锁定状态错误')
    check(node.moriFrameId==null || (id(node.moriFrameId)&&node.moriFrameId!==node.id),'画框编号错误')
    if(node.moriFrame!=null)check(type==='geometry' && shape==='rectangle' && Array.isArray(points) && points.length===2 &&
      object(node.moriFrame) && typeof node.moriFrame.name==='string' && node.moriFrame.name.length<=120 &&
      typeof node.moriFrame.clip==='boolean','画框格式错误')
    if(node.moriEmbed!=null)check(type==='geometry' && !node.moriFrame && object(node.moriEmbed) &&
      typeof node.moriEmbed.url==='string' && normalizeEmbedUrl(node.moriEmbed.url),'网页地址无效')
    check(node.angle === undefined || number(node.angle))
    if (points !== undefined || (type !== 'group' && !depth)) {
      check(Array.isArray(points) && points.length > 0 && points.every(point), '画布坐标无效')
      budget.points += points.length
      check(budget.points <= 1000000, '画布坐标数量过多')
    }
    if (depth || type === 'mind' || type === 'mindmap') {
      check(type === 'mind_child' || type === 'mind' || type === 'mindmap', '导图分支类型错误')
      check(object(node.data) && Array.isArray(node.children), '导图主题格式错误')
      paragraph(node.data.topic)
      check(node.data.moriNote == null || typeof node.data.moriNote === 'string','导图备注格式错误')
      if (node.data.emojis != null) {
        check(Array.isArray(node.data.emojis) && node.data.emojis.every(item=>object(item) &&
          typeof item.name === 'string'), '导图标记格式错误')
      }
      if (node.data.image != null) {
        check(object(node.data.image))
        image(node.data.image.url)
      }
      for (const child of node.children) visit(child, depth + 1)
      return
    }
    check(node.children == null || (Array.isArray(node.children) && !node.children.length))
    if (type === 'group') {
      groups.set(node.id, typeof groupId === 'string' ? groupId : undefined)
      return
    }
    check(Array.isArray(points) && (type === 'freehand' || points.length >= 2), '图形坐标不足')
    if (node.text != null) paragraph(node.text)
    if (node.texts != null) {
      check(Array.isArray(node.texts))
      for (const label of node.texts) {
        check(object(label))
        paragraph(label.text)
      }
    }
    switch (type) {
      case 'geometry':
        check(typeof shape === 'string' && geometry.has(shape), '不支持的图形')
        break
      case 'image':
        image(node.url)
        break
      case 'freehand':
        check(typeof shape === 'string')
        if (node.pressures != null)
          check(
            Array.isArray(node.pressures) &&
              node.pressures.length === points.length &&
              node.pressures.every((p) => typeof p === 'number' && p >= 0 && p <= 1),
            '笔压数据无效',
          )
        break
      case 'arrow-line':
        check(
          Array.isArray(node.texts) && (shape === 'straight' || shape === 'curve' || shape === 'elbow'),
        )
        for (const end of [node.source, node.target]) {
          check(object(end) && typeof end.marker === 'string', '连线端点错误')
          if (end.boundId != null) check(id(end.boundId) && point(end.connection), '连线绑定错误')
        }
        break
      case 'vector-line':
        check(shape === 'straight' || shape === 'curve')
        break
      case 'swimlane':
      case 'table':
        check(Array.isArray(node.rows) && Array.isArray(node.columns) && Array.isArray(node.cells))
        for (const part of [...node.rows, ...node.columns, ...node.cells]) {
          check(object(part) && id(part.id))
          if (part.text != null) paragraph(part.text)
        }
        break
      default:
        throw new Error('不支持的画布元素类型')
    }
  }
  for (const item of value) visit(item, 0)
  const frames=new Map<string,string|undefined>()
  for(const item of value)if(item.moriFrame)frames.set(item.id,item.moriFrameId)
  for(const item of value){
    // 0.9 favorites could keep the original frame id when copied alone.
    // Treat a missing owner as detached, as paste already does. A reference
    // to an existing non-frame or a broken nested frame remains invalid.
    let parent=item.moriFrameId
    if(!item.moriFrame && parent && !ids.has(parent))parent=undefined
    for(let depth=0;parent;depth++){
      check(depth<64 && frames.has(parent),'画框引用无效、存在循环或嵌套过深')
      parent=frames.get(parent)
    }
    if(item.moriRegion!=null)check(item.moriRegion===true && item.type==='freehand' &&
      item.points.length>=3 && typeof item.fill==='string' && /^#[a-f\d]{3,8}$/i.test(item.fill),'填色区域格式错误')
  }
  for (const parent of groups.values()) {
    let cursor = parent
    for (let i = 0; cursor; i++) {
      check(i < 64 && groups.has(cursor), '分组引用无效或循环')
      cursor = groups.get(cursor)
    }
  }
}

export function validateElements(value: unknown): asserts value is PlaitElement[] {
  validateScene(value, { nodes: 0, points: 0 })
  checkTree(value)
}

export function validateSpace(value: unknown): asserts value is Space {
  check(object(value) && value.version === 1 && typeof value.grid === 'boolean', '工作区格式或版本错误')
  check(
    Array.isArray(value.boards) &&
      value.boards.length > 0 &&
      value.boards.length <= 500 &&
      Array.isArray(value.notes) &&
      value.notes.length <= 10000,
    '画布或笔记列表无效',
  )
  const boards = new Set<string>(),
    notes = new Set<string>()
  const budget = { nodes: 0, points: 0 }
  for (const board of value.boards) {
    check(
      object(board) &&
        id(board.id) &&
        !boards.has(board.id) &&
        typeof board.title === 'string' &&
        Number.isFinite(board.updated),
      '画布信息错误或编号重复',
    )
    boards.add(board.id)
    const { viewport, theme } = board
    validateAppearance(board.defaultInk, board.defaultFill, board.defaultCorner)
    if (viewport != null) {
      check(
        object(viewport) &&
          number(viewport.zoom) &&
          viewport.zoom > 0 &&
          viewport.zoom <= 100 &&
          (viewport.origination == null || point(viewport.origination)),
        '画布视口无效',
      )
    }
    if (theme != null) check(object(theme) && typeof theme.themeColorMode === 'string', '画布主题无效')
    validateScene(board.children, budget)
  }
  check(id(value.current) && boards.has(value.current), '找不到当前画布')
  for (const note of value.notes) {
    check(
      object(note) &&
        id(note.id) &&
        !notes.has(note.id) &&
        typeof note.title === 'string' &&
        typeof note.body === 'string' &&
        (note.stage == null ||
          (['待整理', '进行中', '已完成'].includes(String(note.stage)) &&
            typeof note.stage === 'string')) &&
        (note.modified == null || Number.isFinite(note.modified)) &&
        typeof note.boardId === 'string' &&
        (!note.boardId || boards.has(note.boardId)),
      '笔记信息或关联画布错误',
    )
    notes.add(note.id)
  }
  checkTree(value)
}
