import {useEffect,useState} from 'react'
import type {PlaitBoard} from '@plait/core'

type Tool='frame'|'lasso'|'shape'|'bucket'
const events=new WeakMap<PlaitBoard,(tool?:Tool)=>void>()
export function useToolIndicator(board:PlaitBoard,tool?:Tool){
  useEffect(()=>{
    if(!tool)return
    events.get(board)?.(tool)
    return ()=>events.get(board)?.(undefined)
  },[board,tool])
}
export function useExtraTool(board:PlaitBoard){
  const [tool,show]=useState<Tool>()
  useEffect(()=>{
    events.set(board,show)
    return ()=>{events.delete(board)}
  },[board])
  return tool
}
