import { PlaitBoard, RectangleClient, toSvgData, type ToImageOptions } from '@plait/core';
import { descendants } from '../../../../src/frameGeometry';

// Export only subsets used by this selection. The CSSOM is also the browser's
// source for unicode ranges, so the font manifest is not duplicated.
function usedFaces(svg: Document) {
  const byFamily = new Map<string, Set<number>>();
  for (const span of svg.querySelectorAll('[data-mori-font]')) {
    const family = span.getAttribute('data-mori-font');
    if (!family) continue;
    const names = family === 'Comic Shanns' ? [family] : [family, 'Xiaolai'];
    for (const name of names) {
      const codes = byFamily.get(name) ?? new Set<number>();
      for (const ch of span.textContent || '') codes.add(ch.codePointAt(0)!);
      byFamily.set(name, codes);
    }
  }
  const faces = new Map<string, {name: string; range: string}>();
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style.getPropertyValue('font-family').replace(/['"]/g, '');
      const codes = byFamily.get(name);
      if (!codes) continue;
      const range = rule.style.getPropertyValue('unicode-range');
      const used = range.split(',').some(part => {
        const [lo, hi = lo] = part.trim().slice(2).split('-').map(s => parseInt(s, 16));
        for (const code of codes) if (code >= lo && code <= hi) return true;
        return false;
      });
      if (!used) continue;
      const src = rule.style.getPropertyValue('src').match(/url\(["']?([^'")]+)/)?.[1];
      if (!src) continue;
      const url = new URL(src, sheet.href || document.baseURI);
      if (url.origin !== location.origin || !/^\/fonts\/(Xiaolai|Excalifont|ComicShanns|Nunito|Lilita|Virgil|Cascadia)\/[\w-]+\.woff2$/.test(url.pathname)) continue;
      faces.set(url.pathname, {name, range});
    }
  }
  return faces;
}

async function fontRule(path: string, family: string, range: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('字体文件加载失败 ' + path);
  const data = await response.blob();
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(data.slice(0, data.size, 'font/woff2'));
  });
  return '@font-face{font-family:"' + family + '";unicode-range:' + range + ';src:url(' + src + ') format("woff2")}';
}

// Plait clones only element groups, so selection handles, HTML titles and
// toolbar controls cannot leak into a frame export. Keep the scene's z-order.
async function exportScene(board: PlaitBoard, options: ToImageOptions) {
  const selection = options.elements;
  if (!selection?.some(e => e.moriFrame)) return toSvgData(board, options);
  const ids = new Set(selection.map(e => e.id));
  const frame = selection.length === 1 ? selection[0] : undefined;
  for (const root of selection) {
    if (root.moriFrame) for (const item of descendants(board, root.id)) ids.add(item.id);
  }
  // Excalidraw scene/export.ts suppresses frame outlines when exporting a
  // single frame. Preserve inner clip paths, even when outlines are omitted.
  const elements = board.children.filter(e => ids.has(e.id) && !(frame && e.moriFrame));
  if (!frame?.points) return toSvgData(board, { ...options, elements });
  const { x, y, width, height } = RectangleClient.getRectangleByPoints(frame.points);
  const source = elements.length
    ? await toSvgData(board, { ...options, elements })
    : '<svg xmlns="http://www.w3.org/2000/svg"/>';
  const svg = new DOMParser().parseFromString(source, 'image/svg+xml').querySelector('svg')!;
  if (frame.angle && svg.firstElementChild) {
    // World-space geometry and ancestor clips rotate together. Keep the
    // outer SVG (including any subsequently added background) axis aligned.
    const content = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
    content.setAttribute('transform', `rotate(${-frame.angle * 180 / Math.PI} ${x + width / 2} ${y + height / 2})`);
    content.append(...Array.from(svg.children));
    svg.append(content);
  }
  svg.setAttribute('viewBox', [x, y, width, height].join(' '));
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('overflow', 'hidden');
  svg.style.width = width + 'px';
  svg.style.height = height + 'px';
  svg.style.backgroundColor = options.fillStyle ?? '';
  return new XMLSerializer().serializeToString(svg);
}

export async function boardToSvg(board: PlaitBoard, options: ToImageOptions) {
  const data = await exportScene(board, options);
  if (!data.includes('data-mori-font=')) return data;
  const svg = new DOMParser().parseFromString(data, 'image/svg+xml');
  const faces = usedFaces(svg);
  if (!faces.size) return data;
  const rules = await Promise.all(Array.from(faces, ([path, {name, range}]) => fontRule(path, name, range)));
  const style = svg.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = rules.join('\n');
  const licenses = Array.from(new Set(Array.from(faces.keys(), path => path.split('/')[2])));
  const metadata = svg.createElementNS('http://www.w3.org/2000/svg', 'metadata');
  metadata.textContent = (await Promise.all(licenses.map(async family => {
    const response = await fetch('/fonts/' + family + '/LICENSE.txt');
    if (!response.ok) throw new Error('字体许可文件加载失败 ' + family);
    return family + '\n' + await response.text();
  }))).join('\n');
  svg.documentElement.prepend(metadata, style);
  return new XMLSerializer().serializeToString(svg);
}

// Plait's toImage serializes and rasterizes internally. Its SVG clone only
// contains inline styles, so render the same font-embedded SVG as file export.
export async function rasterizeBoard(board: PlaitBoard, options: ToImageOptions) {
  const svg = await boardToSvg(board, { ...options, fillStyle: '' });
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth * (options.ratio ?? 2);
  canvas.height = image.naturalHeight * (options.ratio ?? 2);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = options.fillStyle || 'transparent';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
