import {
  idCreator,
  getViewportOrigination,
  type PlaitBoard,
  type PlaitElement,
  type Point,
  type Viewport,
  type PlaitTheme,
  WritableClipboardOperationType,
} from '@plait/core'
import {
  ArrowLineMarkerType,
  ArrowLineShape,
  BasicShapes,
  createGeometryElement,
  createArrowLineElement,
} from '@plait/draw'
import { createMindElement, MindElementShape, type MindElement, PlaitMind } from '@plait/mind'
import { MindLayoutType } from '@plait/layouts'
import { Node } from 'slate'
import type { Topic } from './xmind'
import { asOutline } from './mindFormats'
import { postcard, arrow, shine, swash, flight } from './postcard'

export type Scene = { children: PlaitElement[]; viewport?: Viewport; theme?: PlaitTheme }
export type Paper = Scene & {
  defaultInk?: import('../packages/react-board/src/ink').Ink
  defaultFill?: import('../packages/react-board/src/ink').Texture
  defaultCorner?: import('../packages/react-board/src/ink').Corner
  id: string
  title: string
  updated: number
  source?: { kind: 'excalidraw' | import('./mindFormats').MapExtension; blob: Blob | ArrayBuffer }
}
export type Note = {
  id: string
  title: string
  body: string
  boardId: string
  stage?: string
  modified?: number
}
export type Space = { version: 1; boards: Paper[]; notes: Note[]; current: string; grid: boolean }
import { uid } from './uid.ts'
export { uid }
export function page(title: string, children: PlaitElement[] = []): Paper {
  return { id: uid(), title, updated: Date.now(), children }
}
const palette = [
  ['#f48991', '#ffe2e4', '#a43553'],
  ['#8d92ec', '#e5e7ff', '#4b4eaa'],
  ['#4ebda0', '#d5f4e8', '#237b67'],
  ['#eeac53', '#ffedcb', '#985517'],
]
export function buildMind(root: Topic, point: Point = [-80, -26]): PlaitMind {
  function branch(topic: Topic, depth = 0, index = 0): MindElement {
    const [stroke, fill, ink] = palette[index % palette.length]
    const node = createMindElement(
      topic.title || '未命名主题',
      depth === 0
        ? { fill: '#6857d9', strokeColor: '#6857d9', layout: MindLayoutType.right }
        : depth === 1
          ? {
              fill,
              strokeColor: fill,
              branchColor: stroke,
              branchWidth: 3,
              shape: MindElementShape.roundRectangle,
            }
          : {
              branchColor: stroke,
              branchWidth: 2,
              strokeColor: stroke,
              shape: MindElementShape.underline,
            },
    )
    Object.assign(node.data.topic.children[0], {
      'font-size': depth === 0 ? '25' : depth === 1 ? '19' : '17',
      color: depth === 0 ? '#ffffff' : depth === 1 ? ink : '#343547',
      bold: depth < 2,
    })
    if (topic.note) Object.assign(node.data,{moriNote:topic.note})
    if (topic.collapsed && topic.children.length) node.isCollapsed = true
    const symbols = [
      topic.priority && '①②③'[topic.priority-1],
      topic.done !== undefined && (topic.done?'✅':'☐'),
    ]
    const emojis = symbols.flatMap(name=>typeof name==='string' ? [{name}] : [])
    if (emojis.length) node.data.emojis = emojis
    node.children = topic.children.map((child, i) => branch(child, depth + 1, depth === 0 ? i : index))
    return node
  }
  return { ...branch(root), type: 'mind', points: [point] }
}
export function getTopics(elements: PlaitElement[]): Topic[] {
  const topic = (e: MindElement): Topic => {
    const note = (e.data as {moriNote?:string}).moriNote
    const icons = e.data.emojis?.map(item=>item.name) ?? []
    const priority = ['①','②','③'].findIndex(symbol=>icons.includes(symbol)) + 1
    return {
      title: Node.string(e.data.topic), children: e.children.map(topic),
      ...(note && { note }), ...(priority && { priority }),
      ...(e.isCollapsed && { collapsed:true }),
      ...((icons.includes('☐') || icons.includes('✅')) && { done:icons.includes('✅') }),
    }
  }
  return elements.filter(PlaitMind.isMind).map(topic)
}
export function markdown(roots: Topic[], level = 0): string {
  return asOutline(roots,true,level)
}
const tree = (title: string, sections: string[][]): Topic => ({
  title,
  children: sections.map(([title, ...items]) => ({
    title,
    children: items.map((title) => ({ title, children: [] })),
  })),
})
export function starterMind() {
  return buildMind(
    tree('中心主题', [
      ['分支主题 1', '子主题 1', '子主题 2'],
      ['分支主题 2', '子主题 3'],
      ['分支主题 3', '子主题 4'],
    ]),
    [-210, -22],
  )
}
function picture(url: string, x: number, y: number, w: number, h: number, angle = 0): PlaitElement {
  return {
    id: idCreator(),
    type: 'image',
    url,
    points: [
      [x, y],
      [x + w, y + h],
    ],
    angle,
  }
}
export function sticky(text = '双击编辑便签', x = -102, y = -68, w = 204, h = 136) {
  return createGeometryElement(
    BasicShapes.rectangle,
    [
      [x, y],
      [x + w, y + h],
    ],
    text,
    { fill: '#fff0a8', strokeColor: '#fff0a8', strokeWidth: 1 },
    { 'font-size': '18', color: '#514427' },
  )
}
export function kyoto(): PlaitElement[] {
  const plan = tree('京都四日漫游', [
    ['东山漫步', '清水寺 · 晨间散步', '二年坂和三年坂', '日落前的八坂塔'],
    ['岚山小径', '竹林小径', '渡月桥畔的咖啡', '嵯峨野小火车'],
    ['宇治茶旅', '平等院凤凰堂', '抹茶和菓子体验', '沿宇治川骑行'],
    ['市集寻味', '锦市场的早餐', '鸭川野餐', '京都站伴手礼'],
  ])
  const memo = sticky('行前清单\n\n□  预约小火车票\n□  带上胶片相机\n□  兑换日元现金', -404, 56, 212, 171)
  memo.angle = 0.064
  return [
    picture(postcard, -465, -250, 276, 270, -0.094),
    picture(flight, -146, -224, 202, 91, -0.03),
    picture(shine, -133, -74, 48, 43, -0.22),
    picture(swash, -80, 51, 144, 22),
    picture(arrow, -184, 83, 98, 77, 1.62),
    memo,
    buildMind(plan, [-103, -26]),
  ]
}
export function flow(): PlaitElement[] {
  const box = (
    shape: BasicShapes,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    fill: string,
    strokeColor: string,
  ) =>
    createGeometryElement(
      shape,
      [
        [x, y],
        [x + w, y + h],
      ],
      text,
      { fill, strokeColor, strokeWidth: 2 },
      { 'font-size': '17', color: '#36344b' },
    )
  const start = box(BasicShapes.roundRectangle, -410, -30, 152, 60, '提交方案', '#ebe6ff', '#8973db')
  const review = box(BasicShapes.diamond, -132, -75, 175, 150, '通过？', '#fff1cc', '#e3aa4e')
  const done = box(BasicShapes.roundRectangle, 190, -30, 155, 60, '发布上线', '#d4f3e6', '#5aac8b')
  const adjust = box(BasicShapes.rectangle, -123, 170, 157, 60, '完善方案', '#ffdfeb', '#dc809a')
  const line = (
    a: PlaitElement,
    b: PlaitElement,
    p: Point,
    q: Point,
    from: Point = [1, 0.5],
    to: Point = [0, 0.5],
  ) =>
    createArrowLineElement(
      ArrowLineShape.elbow,
      [p, q],
      { boundId: a.id, connection: from, marker: ArrowLineMarkerType.none },
      { boundId: b.id, connection: to, marker: ArrowLineMarkerType.arrow },
      [],
      { strokeColor: '#777993', strokeWidth: 2 },
    )
  return [
    start,
    review,
    done,
    adjust,
    line(start, review, [-258, 0], [-132, 0]),
    line(review, done, [43, 0], [190, 0]),
    line(review, adjust, [-44, 75], [-44, 170], [0.5, 1], [0.5, 0]),
    line(adjust, start, [-123, 200], [-334, 30], [0, 0.5], [0.5, 1]),
  ]
}
export function initial(): Space {
  const first = page('京都旅行计划', kyoto())
  return {
    version: 1,
    current: first.id,
    grid: false,
    boards: [first],
    notes: [
      {
        id: uid(),
        title: '京都交通备忘',
        body: '## 从关西机场出发\n- 搭乘 Haruka 到京都站\n- 在车站寄存大件行李\n\n## 岚山一日\n- 从京都站坐 JR 到嵯峨岚山\n- 出发前确认小火车班次',
        boardId: first.id,
      },
      {
        id: uid(),
        title: '拍摄地点清单',
        body: '## 清晨\n- 清水寺\n- 石板小路\n\n## 日落\n- 八坂塔\n- 鸭川河畔',
        boardId: first.id,
      },
    ],
  }
}
export function insert(board: PlaitBoard, elements: PlaitElement[], offset = 0) {
  const [x, y] = getViewportOrigination(board) ?? [0, 0]
  const z = board.viewport.zoom
  board.insertFragment(
    { elements },
    [x + (window.innerWidth / 2 - offset) / z, y + window.innerHeight / 2 / z],
    WritableClipboardOperationType.paste,
  )
}
