// Files and native SVG viewers often skip foreignObject. Retain Plait's vector
// paths but turn its HTML labels and bitmaps into ordinary SVG drawing nodes.
const ns = 'http://www.w3.org/2000/svg'
const styles = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
  'color', 'text-align', 'text-decoration', 'white-space', 'overflow-wrap', 'word-break']

// Measure only plain text and typographic styles, never mount the imported SVG.
function layoutText(source: Element, parent: HTMLElement) {
  for (const item of source.childNodes) {
    if (item.nodeType === Node.TEXT_NODE) {
      parent.append(item.textContent || '')
    } else if (item instanceof Element) {
      const tag = ['div','br','strong','b','em','i','u','s'].includes(item.localName) ? item.localName : 'span'
      const child = document.createElement(tag)
      for (const key of styles) {
        const value = (item as HTMLElement).style?.getPropertyValue(key)
        if (value) child.style.setProperty(key, value)
      }
      const size = Number(item.getAttribute('plait-font-size'))
      if (size > 0) child.style.fontSize = size + 'px'
      layoutText(item, child)
      parent.append(child)
    }
  }
}

function convertText(box: Element, measured: HTMLDivElement) {
  const doc = box.ownerDocument
  const group = doc.createElementNS(ns, 'g')
  const origin = measured.getBoundingClientRect()
  const x = parseFloat(box.getAttribute('x') || '0') - origin.left
  const y = parseFloat(box.getAttribute('y') || '0') - origin.top
  const walker = document.createTreeWalker(measured, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walker.nextNode()) {
    const node = walker.currentNode
    const value = node.textContent || ''
    const style = getComputedStyle(node.parentElement!)
    const size = parseFloat(style.fontSize)
    // Keep real browser wrapping, including Chinese line breaks. One text
    // element per visual line/run avoids reflow in viewers without HTML.
    const emit = (start: number, end: number) => {
      range.setStart(node, start)
      range.setEnd(node, end)
      const rect = range.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      if (end - start > 1 && range.getClientRects().length > 1) {
        let split = Math.floor((start + end) / 2)
        if (/[\uDC00-\uDFFF]/.test(value[split])) split++
        if (split < end) {
          emit(start, split)
          emit(split, end)
          return
        }
      }
      const text = doc.createElementNS(ns, 'text')
      text.setAttribute('x', String(x + rect.left))
      text.setAttribute('y', String(y + rect.top + rect.height / 2 + size * 0.35))
      text.setAttribute('font-size', String(size))
      text.setAttribute('font-family', style.fontFamily)
      text.setAttribute('font-weight', style.fontWeight)
      text.setAttribute('font-style', style.fontStyle)
      text.setAttribute('fill', style.color)
      text.setAttribute('textLength', String(rect.width))
      text.setAttribute('lengthAdjust', 'spacingAndGlyphs')
      text.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve')
      if (style.textDecorationLine !== 'none') text.setAttribute('text-decoration', style.textDecorationLine)
      text.textContent = value.slice(start,end)
      group.append(text)
    }
    emit(0,value.length)
  }
  if (box.hasAttribute('transform')) group.setAttribute('transform', box.getAttribute('transform')!)
  if (group.childElementCount) box.replaceWith(group)
}

export function portableSvg(svg: string) {
  if (!svg.includes('<foreignObject')) return svg
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;contain:strict'
  const shadow = host.attachShadow({mode:'closed'})
  const labels = new Map<Element, HTMLDivElement>()
  for (const box of doc.querySelectorAll('foreignObject')) {
    const src = box.querySelector('img')?.getAttribute('src')
    if (src?.startsWith('data:image/')) {
      const image = doc.createElementNS(ns, 'image')
      for (const attr of ['x','y','width','height','transform','clip-path','opacity']) {
        if (box.hasAttribute(attr)) image.setAttribute(attr, box.getAttribute(attr)!)
      }
      image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', src)
      image.setAttribute('preserveAspectRatio','none')
      box.replaceWith(image)
    } else if (box.querySelector('[data-slate-node]')) {
      const label = document.createElement('div')
      label.style.width = parseFloat(box.getAttribute('width') || '0') + 'px'
      layoutText(box, label)
      shadow.append(label)
      labels.set(box, label)
    }
  }
  if (labels.size) {
    document.body.append(host)
    try {
      labels.forEach((label, box) => convertText(box, label))
    } finally {
      host.remove()
    }
  }
  return new XMLSerializer().serializeToString(doc)
}
