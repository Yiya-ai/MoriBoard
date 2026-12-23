import type {PlaitBoard,PlaitElement,Point} from '@plait/core'
import {getHitConnection,getSnappingShape} from '@plait/draw'
import {visibleAt} from './frameGeometry'
import {isLocked} from './objectLocks'
import {ArrowLineMarkerType,ArrowLineShape,BasicShapes,createArrowLineElement,
  createGeometryElement,createVectorLineElement,VectorLineShape} from '@plait/draw'
import {fitGesture} from './gestureMath'

// Adapted from Excalidraw App.drawshape.ts, maybeUpgradeLineToArrow (MIT).
// Resolve bindings with Plait so moving a node updates its sketched connector.
function binding(board:PlaitBoard,p:Point){
  const e=getSnappingShape(board,p)
  if(!e || e.moriFrame || e.moriEmbed || isLocked(board,e) || !visibleAt(board,e,p))return
  const connection=getHitConnection(board,p,e)
  if(connection.every(Number.isFinite))return {boundId:e.id,connection}
}
export function createRecognized(points:Point[],world:(p:Point)=>Point,board?:PlaitBoard):PlaitElement|undefined{
  const fit=fitGesture(points)
  if(!fit)return
  const bounds:[Point,Point]=[world(fit.points[0]),world(fit.points[1])]
  const style={strokeColor:'#1e1e1e',strokeWidth:2,fill:'#00000000'}
  if(fit.type==='line'||fit.type==='arrow'){
    const start=board&&binding(board,bounds[0]),end=board&&binding(board,bounds[1])
    if(fit.type==='line' && start?.boundId===end?.boundId)
      return createVectorLineElement(VectorLineShape.straight,bounds,style)
    return createArrowLineElement(ArrowLineShape.straight,bounds,
      {...start,marker:ArrowLineMarkerType.none},{...end,marker:ArrowLineMarkerType.arrow},[],style)
  }
  const element=createGeometryElement(BasicShapes[fit.type],bounds,'',style)
  element.angle=fit.angle
  return element
}
