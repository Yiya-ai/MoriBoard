// Excalidraw 9743fa54 components/Actions.tsx (SelectedShapeActions) and
// icons.tsx. The native Plait selection and command history own all edits.
import { FrameActions } from './Frames'
import { EmbedActions } from './Embeds'
import { toggleSelectionLock, isLocked } from './objectLocks'
import { LockedIcon, UnlockedIcon, RectangleIcon, DiamondIcon, EllipseIcon } from '../packages/drawnix/src/components/toolbar/draw-toolbar/icons'
import { canSwitchShapes, shapeKind, switchShapes } from './shapeSwitch'
import { applyTextContainer, canMirror, mirrorSelection, textContainerAction } from './selectionActions'
import { useState, type ReactNode } from 'react'
import {
  canAddGroup, canRemoveGroup, deleteFragment, duplicateElements, getSelectedElements, PlaitBoard, Transforms,
  type PlaitElement,
} from '@plait/core'
import { PropertyTransforms, StrokeStyle } from '@plait/common'
import { getMemorizeKey, PlaitDrawElement } from '@plait/draw'
import { MindElement } from '@plait/mind'
import { TextTransforms } from '@plait/text-plugins'
import { Island } from '../packages/excalidraw/ui/Island'
import { RadioSelection } from '../packages/excalidraw/ui/RadioSelection'
import { ColorPicker } from '../packages/excalidraw/ui/ColorPicker'
import { getCurrentFill, getCurrentFontColor, getCurrentStrokeColor } from '../packages/drawnix/src/utils/property'
import { setStrokeColor, setFillColor } from '../packages/drawnix/src/transforms/property'
import { cornerOf, inkOf, textureOf, type Appearance } from '../packages/react-board/src/ink'
import { FontControls } from './FontControls'
import { ElementLinkButton } from './elementLink'
import { StyleIcon, targets } from './InkPanel'
import { ArrangeControls } from './ArrangeControls'
import { ImageTools } from './ImageTools'
import { Range } from '../packages/excalidraw/ui/Range'
import { setDrawingStyle, draftElement } from './drawingDefaults'
import { canTransferStyle, usePropertyKeys } from './propertyKeys'
import './selection.css'
import { TabletProperties, useTabletProperties } from './TabletProperties'

type Choice = [string, React.JSX.Element, () => void, boolean?]

function Buttons({label,choices,children}:{label:string;choices:Choice[];children?:ReactNode}) {
  return <fieldset><legend>{label}</legend><div className="buttonList">
    <RadioSelection type="button" value={null}
      options={choices.map(([text, icon, value, active])=>({text,icon,value,active}))}
      onClick={action=>action()}/>
    {children}
  </div></fieldset>
}
function line(d:string, width=1.6, size=24) {
  return <svg aria-hidden="true" width="20" height="20" viewBox={'0 0 '+size+' '+size} fill="none"
    stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg>
}

function Opacity({board,items,onDraft}:{board:PlaitBoard;items:PlaitElement[];onDraft?:(opacity:number)=>void}) {
  const value = Math.round((items[0].opacity ?? 1)*100)
  const apply = (n:number) => {
    if(onDraft) return onDraft(n/100)
    const selected=getSelectedElements(board)
    for (const e of selected) {
      if (typeof e.opacity === 'number' && e.opacity === n/100) continue
      Transforms.setNode(board,{opacity:n/100},PlaitBoard.findPath(board,e))
    }
  }
  return <div className="ex-opacity">
    <Range label="透明度" value={value} step={1} onChange={apply}
      hasCommonValue={items.every(e => (e.opacity ?? 1) === (items[0].opacity ?? 1))}/>
    <output className="ex-live" aria-hidden={onDraft?true:undefined}>{value}%</output>
  </div>
}

export function SelectionPanel({board,draft,onToolChange,dockRight,hasFill,hasText,hasStroke,extras,mindActions,arrowActions}:{
  onToolChange?:(patch:Parameters<typeof setDrawingStyle>[1])=>void
  draft?:PlaitElement
  board: PlaitBoard
  dockRight:boolean
  hasFill:boolean
  hasText:boolean
  hasStroke:boolean
  extras:ReactNode
  mindActions:ReactNode
  arrowActions:ReactNode
}) {
  const [expanded,setExpanded] = useState(false)
  const [collapsed,setCollapsed] = useState(false)
  const tablet = useTabletProperties()
  const {message,transfer,hasStyle,autoWidth,widthMode}=usePropertyKeys(board,!!draft)
  const [,refresh]=useState(0)
  const setDraft=(patch:Parameters<typeof setDrawingStyle>[1])=>{
    if(onToolChange)return onToolChange(patch)
    setDrawingStyle(board,patch)
    // Draft settings are separate from the current selection.
    refresh(n=>n+1)
  }
  const selected = draft?[onToolChange?draft:draftElement(board) ?? draft]:getSelectedElements(board)
  const first = selected[0]
  if (!first) return null
  const frame=!draft && selected.length===1 && first.moriFrame
  const locked=!draft && selected.some(e=>isLocked(board,e))
  const mind = selected.some(e=>MindElement.isMindElement(board,e))
  const region=selected.every(e=>e.moriRegion)
  if(region){hasFill=true;hasStroke=false}
  const illustration = draft?[{index:-1,element:first}]:region?
    selected.map(element=>({element,index:board.children.indexOf(element)})):targets(board).filter(t=>t.selected)
  const change = (patch:Appearance) => {
    if(draft)return setDraft(patch)
    for (const {index,element} of illustration) {
      if (Object.entries(patch).some(([k,v])=>element[k]!==v)) Transforms.setNode(board,patch,[index])
    }
  }
  const stroke = selected.find(e=>!PlaitDrawElement.isImage(e) && !PlaitDrawElement.isText(e)) ?? first
  const text = selected.find(e=>MindElement.isMindElement(board,e) || e.text || e.texts?.length)
  const showDetails = hasText && !!text && (mind || PlaitDrawElement.isText(text) ||
    selected.some(e => e.texts?.length || e.text?.children?.some((leaf:{text?:string}) => leaf.text)))
  const rect = selected.some(e=>['rectangle','roundRectangle','process','decision','diamond'].includes(e.shape))
  const arrows = selected.every(e=>PlaitDrawElement.isArrowLine(e))
  const labelAction = draft ? undefined : textContainerAction(board,selected)
  const fillColor = hasFill ? getCurrentFill(board,first) : undefined
  const background = !fillColor || fillColor.toLowerCase().endsWith('00') && fillColor.length===9 ? 'transparent' : fillColor
  const canShade = illustration.length>0 && hasFill && background!=='transparent'
  const currentStyle = stroke.strokeStyle || StrokeStyle.solid
  const strokeProps = {getMemorizeKey}
  const setWidth=(strokeWidth:number)=>draft?setDraft({strokeWidth}):PropertyTransforms.setStrokeWidth(board,strokeWidth,strokeProps)
  const setLine=(strokeStyle:StrokeStyle)=>draft?setDraft({strokeStyle}):PropertyTransforms.setStrokeStyle(board,strokeStyle,strokeProps)
  const width = stroke.strokeWidth ?? 1
  const layerActions:Choice[]=[
    ['置于底层',line('M5 20h14M12 3v13m-5-5 5 5 5-5'),()=>Transforms.moveToBottom(board)],
    ['下移一层',line('M12 4v16m-5-5 5 5 5-5'),()=>Transforms.moveDown(board)],
    ['上移一层',line('M12 20V4m-5 5 5-5 5 5'),()=>Transforms.moveUp(board)],
    ['置于顶层',line('M5 4h14M12 21V8m-5 5 5-5 5 5'),()=>Transforms.moveToTop(board)],
  ]
  const strokePicker = hasStroke && <ColorPicker board={board} label="描边" color={getCurrentStrokeColor(board,stroke)||'#1e1e1e'}
    onChange={c=>draft?setDraft({strokeColor:c}):setStrokeColor(board,c)}/>
  const fillPicker = hasFill && <ColorPicker board={board} label="背景" background color={background}
    pickLabel={region && draft?'填充':undefined}
    onChange={c=>{
      const fill=c==='transparent'?'#00000000':c
      if(draft)setDraft({fill})
      else if(region)for(const {index} of illustration)Transforms.setNode(board,{fill},[index])
      else setFillColor(board,fill)
    }}/>
  const textPicker = showDetails && <ColorPicker board={board} label="文字颜色" color={getCurrentFontColor(board,text)||'#1e1e1e'}
    onChange={c=>TextTransforms.setTextColor(board,c)}/>
  return <aside className={'ex-properties plait-board-attached'+(dockRight?' dock-right':'')+(expanded?' expanded':'')+(collapsed?' collapsed':'')+(tablet?' tablet-properties':'')}
    aria-label={draft?"绘制属性":"图形属性"} onKeyDown={e=>{
      if (e.key==='Escape') {setExpanded(false);setCollapsed(true)}
      if (e.target instanceof HTMLInputElement || e.key==='Escape' || e.key==='Tab') e.stopPropagation()
    }}
    onMouseDown={e=>{if ((e.target as Element).closest('button')) e.preventDefault()}}>
    {tablet ? <TabletProperties board={board} drawing={!!draft} expanded={expanded}
      setExpanded={setExpanded} stroke={strokePicker || textPicker} fill={fillPicker}/> :
    <button type="button" aria-label="展开图形属性" title="图形属性" className="ex-open"
      onClick={()=>{setExpanded(true);setCollapsed(false)}}>
      {line('M4 6h7m5 0h4M4 12h2m5 0h9M4 18h9m5 0h2M16 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M11 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0')}
    </button>}
    {(!tablet || expanded) && <Island className="selected-shape-actions" data-viewport-ui={dockRight ? "right" : "left"} data-viewport-ui-name="properties">
      <button type="button" className="ex-close" aria-label="收起图形属性" title="收起图形属性"
        onClick={()=>{setExpanded(false);setCollapsed(true)}}>{line('M6 6l12 12M6 18 18 6')}</button>
      {mindActions && <Buttons label="思维导图" choices={[]}>{mindActions}</Buttons>}
      {frame && <FrameActions key={first.id} board={board} element={first}/>}
      {!draft && selected.length===1 && first.moriEmbed && <EmbedActions board={board} element={first}/>}
      {!frame && <>
      {!draft && canSwitchShapes(board,selected) && <Buttons label="切换形状" choices={[
        ['切换为矩形',RectangleIcon,()=>switchShapes(board,'rectangle'),selected.every(e=>shapeKind(e)==='rectangle')],
        ['切换为菱形',DiamondIcon,()=>switchShapes(board,'diamond'),selected.every(e=>shapeKind(e)==='diamond')],
        ['切换为椭圆',EllipseIcon,()=>switchShapes(board,'ellipse'),selected.every(e=>shapeKind(e)==='ellipse')],
      ]}/>}
      {strokePicker}
      {fillPicker}
      {canShade && <Buttons label="填充" choices={[
        ['斜线填充',<StyleIcon name="hachure"/>,()=>change({moriFill:'hachure'}),illustration.every(t=>textureOf(t.element)==='hachure')],
        ['交叉线填充',<StyleIcon name="cross-hatch"/>,()=>change({moriFill:'cross-hatch'}),illustration.every(t=>textureOf(t.element)==='cross-hatch')],
        ['纯色填充',<StyleIcon name="solid"/>,()=>change({moriFill:'solid'}),illustration.every(t=>textureOf(t.element)==='solid')],
      ]}/>}
      {hasStroke && <Buttons label="描边宽度" choices={[
        ['细线',line('M4.167 10h11.666',1.25,20),()=>setWidth(1),width===1],
        ['中线',line('M5 10h10',2.5,20),()=>setWidth(2),width===2],
        ['粗线',line('M5 10h10',3.75,20),()=>setWidth(4),width===4],
      ]}/>}
      {hasStroke && !selected.some(e=>e.type==='freehand') && <Buttons label="边框样式" choices={[
        ['实线',line('M4 12H20',2),()=>setLine(StrokeStyle.solid),currentStyle===StrokeStyle.solid],
        ['虚线',line('M5 12h2M17 12h2M11 12h2',2),()=>setLine(StrokeStyle.dashed),currentStyle===StrokeStyle.dashed],
        ['点线',line('M4 12v.01M8 12v.01M12 12v.01M16 12v.01M20 12v.01',2),()=>setLine(StrokeStyle.dotted),currentStyle===StrokeStyle.dotted],
      ]}/>}
      {!region && !!illustration.length && <Buttons label={mind?'笔触 · 整棵导图':'线条风格'} choices={[
        ['标准笔触',<StyleIcon name="clean"/>,()=>change({moriInk:'clean'}),illustration.every(t=>inkOf(t.element)==='clean')],
        ['手绘笔触',<StyleIcon name="ink"/>,()=>change({moriInk:'ink'}),illustration.every(t=>inkOf(t.element)==='ink')],
        ['漫画草稿笔触',<StyleIcon name="sketch"/>,()=>change({moriInk:'sketch'}),illustration.every(t=>inkOf(t.element)==='sketch')],
      ]}/>}
      {(rect || mind || arrows && first.shape==='elbow') && <Buttons label="边角" choices={[
        ['直角边框',<StyleIcon name="square"/>,()=>change({moriCorner:'square'}),illustration.every(t=>cornerOf(t.element)==='square')],
        ['圆角边框',<StyleIcon name="round"/>,()=>change({moriCorner:'round'}),illustration.every(t=>cornerOf(t.element)==='round')],
        ['原始边角',<StyleIcon name="native"/>,()=>change({moriCorner:'native'}),illustration.every(t=>cornerOf(t.element)==='native')],
      ]}/>}
      {!draft && arrows && <Buttons label="连线路径" choices={[
        ['直线连接',line('M4 19 20 5M11 5h9v9'),()=>PropertyTransforms.setProperty(board,{shape:'straight'}),first.shape==='straight'],
        ['曲线连接',line('M4 19C4 6 20 18 20 4m-5 5 5-5 3 6'),()=>PropertyTransforms.setProperty(board,{shape:'curve'}),first.shape==='curve'],
        ['折线连接',line('M3 18h9V6h9m-4-4 4 4-4 4'),()=>PropertyTransforms.setProperty(board,{shape:'elbow'}),first.shape==='elbow'],
      ]}/>}
      {arrowActions && <Buttons label="箭头端点" choices={[]}>{arrowActions}</Buttons>}
      {showDetails && <>
        {textPicker}
        <FontControls board={board}/>
        {!draft && widthMode!==undefined && <Buttons label="文本宽度" choices={[
          ['自动宽度',line('M3 5v14M21 5v14M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4'),autoWidth,widthMode],
        ]}/>}
      </>}
      {!mind && <Opacity board={board} items={selected} onDraft={draft?opacity=>setDraft({opacity}):undefined}/>}
      </>}
      {!draft && <>
        {selected.some(el=>canTransferStyle(board,el)) && <div role="group" aria-label="样式传递" className="ex-style-transfer">
          <button type="button" className="ex-option" title="复制样式 · Ctrl/⌘ Alt C"
            aria-keyshortcuts="Control+Alt+C Meta+Alt+C" onClick={()=>transfer('copy')}>
            {line('M4 4h14v6H4zM18 7h3v7H11v3M9 17h4v5H9z')}复制样式
          </button>
          <button type="button" className="ex-option" title="粘贴样式 · Ctrl/⌘ Alt V" disabled={!hasStyle}
            aria-keyshortcuts="Control+Alt+V Meta+Alt+V" onClick={()=>transfer('paste')}>
            {line('M8 5H5v16h14V5h-3M8 3h8v4H8zM8 14l3 3 5-6')}粘贴样式
          </button>
        </div>}
        {selected.length===1 && PlaitDrawElement.isImage(first) && <ImageTools key={first.id} board={board} element={first}/>}
        {labelAction && <button type="button" className="ex-option text-container-action" onClick={()=>applyTextContainer(board)}>
          {line(labelAction==='分离文字' ? 'M9 3h12v11M3 10v11h12M8 8h8M12 8v8' : 'M2 4h20v16H2zM8 8h8M12 8v8')} {labelAction}
        </button>}
        {canMirror(board,selected) && <Buttons label="翻转" choices={[
          ['水平翻转',line('M12 2v3m0 4v6m0 4v3M2 18h7V6zM22 18h-7V6z'),()=>mirrorSelection(board,true)],
          ['垂直翻转',line('M2 12h3m4 0h6m4 0h3M6 2v7h12zM6 22v-7h12z'),()=>mirrorSelection(board,false)],
        ]}/>}
        {!mind && !frame && <ArrangeControls board={board}/>}
        {!mind && (canAddGroup(board)||canRemoveGroup(board)) && <Buttons label="组合" choices={[
          ...(canAddGroup(board)?[['组合所选',line('M3 3h18v18H3zM7 7h6v6H7zM11 13v4h6v-6h-4'),()=>Transforms.addGroup(board)] as Choice]:[]),
          ...(canRemoveGroup(board)?[['取消组合',line('M3 3h8v8H3zM13 13h8v8h-8zM14 3h7v7M3 14v7h7'),()=>Transforms.removeGroup(board)] as Choice]:[]),
        ]}/>}
        {!mind && <Buttons label="图层" choices={layerActions}/>}
        <Buttons label="操作" choices={[
          [locked?'解锁所选':'锁定对象',locked?UnlockedIcon:LockedIcon,()=>toggleSelectionLock(board)],
          ...(!tablet?[
          ['复制副本',line('M9 9h11v11H9zM5 15H3V3h12v2'),()=>duplicateElements(board)],
          ['删除所选',line('M4 6h16M10 6V3h4v3M6 6l1 15h10l1-15M10 10v7m4-7v7'),()=>deleteFragment(board)],
          ] as Choice[]:[]),
        ]}>{selected.length===1 && <ElementLinkButton element={first}/>}{extras}</Buttons>
      </>}
    </Island>}
    {message && <div role="status" className="ex-status">{message}</div>}
  </aside>
}
