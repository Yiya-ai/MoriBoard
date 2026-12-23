import { getSelectedElements, getTemporaryElements, Transforms, WritableClipboardOperationType, type PlaitBoard, type PlaitElement } from '@plait/core'
import { buildClipboardData } from '@plait/common'
import { Freehand } from '../packages/drawnix/src/plugins/freehand/type'
import { descendants } from './frameGeometry'

export function installFrameClipboard(board: PlaitBoard) {
  const {buildFragment, insertFragment} = board
  board.buildFragment = (context, rect, operation, origin) => {
    const selected = origin?.length ? origin : getSelectedElements(board)
    const frames = new Set(selected.filter(e => e.moriFrame).map(e => e.id))
    // Cut removes only the selected elements. Do not duplicate retained contents.
    let members: PlaitElement[] = []
    if (frames.size && operation !== WritableClipboardOperationType.cut) {
      const ids = new Set(selected.map(e => e.id))
      // Include nested frames and leaves once, in scene stacking order.
      const subtree = new Set<string>()
      for (const id of frames) for (const item of descendants(board,id)) subtree.add(item.id)
      members = board.children.filter(e => subtree.has(e.id) && !ids.has(e.id))
    }
    const result = buildFragment(context, rect, operation, members.length ? [...selected, ...members] : origin)
    if (!result) return result
    // Drawnix's freehand plugin reads the live selection instead of originData.
    const strokes = members.filter(Freehand.isFreehand)
    if (strokes.length)
      result.elements.push(...buildClipboardData(board, strokes, rect ? [rect.x, rect.y] : [0, 0]) as PlaitElement[])
    // A detached child or subframe is a valid standalone library item.
    // Never strip the reference from the element still on the original board.
    const included = new Set(result.elements.filter(e=>e.moriFrame).map(e=>e.id))
    result.elements = result.elements.map(e => {
      if (!e.moriFrameId || included.has(e.moriFrameId)) return e
      const copy = {...e}
      delete copy.moriFrameId
      return copy
    })
    return result
  }

  board.insertFragment = (data, point, operation) => {
    if (!data?.elements?.some(e => e.moriFrameId)) return insertFragment(data, point, operation)
    // Plait replaces ids and coordinates in place, preserving array slots even
    // when its group plugin replaces the element objects. Keep the source reusable.
    const fragment = {...data, elements: structuredClone(data.elements)}
    const frames = new Map<string, number>()
    fragment.elements.forEach((e, i) => { if (e.moriFrame) frames.set(e.id, i) })
    for (const e of fragment.elements) {
      if (e.moriFrameId && !frames.has(e.moriFrameId)) delete e.moriFrameId
    }
    const start = board.children.length
    insertFragment(fragment, point, operation)
    const selection = getTemporaryElements(board)
    const positions = new Map(selection?.map((e, i) => [e.id, i]))
    // Native draw, mind and freehand handlers append in different orders.
    // Only repair links inside this insertion, in the same undo batch.
    for (let i = start; i < board.children.length; i++) {
      const member = board.children[i]
      const slot = frames.get(member.moriFrameId)
      if (slot === undefined) continue
      const owner = fragment.elements[slot]
      if (owner?.moriFrame && owner.id !== member.moriFrameId) {
        Transforms.setNode(board, {moriFrameId: owner.id}, [i])
        // setNode replaces the object. Plait resolves its temporary paste
        // selection by reference on the next change, not by element id.
        const pos = positions.get(member.id)
        if (selection && pos !== undefined) selection[pos] = board.children[i]
      }
    }
  }
}
