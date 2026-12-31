import { maxRasterScale, type Preview } from '../packages/drawnix/src/utils/board-snapshot'

export type PdfPaper = 'fit' | 'a4'

// Dimensions in PDF points. Keep paper size independent of raster resolution.
export function pdfLayout(width: number, height: number, paper: PdfPaper) {
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw Error('画布尺寸无效')
  const ratio = Math.min(72 / 96, 14400 / Math.max(width, height))
  const landscape = width > height
  const a4 = paper === 'a4'
  const pageWidth = a4 ? (landscape ? 841.89 : 595.28) : Math.max(1, width * ratio)
  const pageHeight = a4 ? (landscape ? 595.28 : 841.89) : Math.max(1, height * ratio)
  const scale = a4 ? Math.min((pageWidth - 48) / width, (pageHeight - 48) / height) : ratio
  const w = width * scale, h = height * scale
  return { pageWidth, pageHeight, w, h, x: (pageWidth - w) / 2, y: (pageHeight - h) / 2 }
}

// PDF expects RGB without the alpha byte. Compress in strips to avoid a second
// full-size RGBA copy on iPad. Older browsers can embed a JPEG instead.
async function encodeImage(ctx: CanvasRenderingContext2D) {
  const { canvas } = ctx
  const { width, height } = canvas
  if (typeof CompressionStream === 'undefined') {
    const bytes = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob?.type === 'image/jpeg' ? resolve(blob) : reject(Error('编码失败')), 'image/jpeg', 0.97))
    return { bytes, filter: 'DCTDecode' }
  }
  let row = 0
  const rgb = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const rows = Math.min(height - row, 64)
      const { data } = ctx.getImageData(0, row, width, rows)
      const chunk = new Uint8Array(width * rows * 3)
      for (let i = 0, j = 0; i < data.length; i += 4) {
        chunk[j++] = data[i]
        chunk[j++] = data[i+1]
        chunk[j++] = data[i+2]
      }
      controller.enqueue(chunk)
      row += rows
      if (row === height) controller.close()
    },
  })
  const bytes = await new Response(rgb.pipeThrough(new CompressionStream('deflate'))).blob()
  return { bytes, filter: 'FlateDecode' }
}

export function singlePagePdf(layout: ReturnType<typeof pdfLayout>, width: number, height: number,
  image: { bytes: Blob; filter: string }) {
  const { pageWidth, pageHeight, w, h, x, y } = layout
  const num = (n: number) => Number(n.toFixed(4)).toString()
  const commands = 'q\n' + [w, 0, 0, h, x, y].map(num).join(' ') + ' cm\n/Board Do\nQ\n'
  const parts: Blob[] = []
  // Offsets and stream lengths count bytes, including binary image data.
  const offsets: number[] = []
  let size = 0
  function append(...data: BlobPart[]) {
    const block = new Blob(data)
    parts.push(block)
    size += block.size
  }
  function object(...data: BlobPart[]) {
    offsets.push(size)
    append(offsets.length + ' 0 obj\n', ...data, '\nendobj\n')
  }
  append('%PDF-1.4\n%', new Uint8Array([226, 227, 207, 211]), '\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  object('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + num(pageWidth) + ' ' + num(pageHeight) +
    '] /Resources << /XObject << /Board 4 0 R >> >> /Contents 5 0 R >>')
  object('<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height +
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /' + image.filter +
    ' /Length ' + image.bytes.size + ' >>\nstream\n', image.bytes, '\nendstream')
  object('<< /Length ' + commands.length + ' >>\nstream\n' + commands + 'endstream')
  const xref = size, count = offsets.length + 1
  append('xref\n0 ' + count + '\n0000000000 65535 f \n',
    ...offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n'),
    'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n')
  return new Blob(parts, { type: 'application/pdf' })
}

export async function boardPdf(preview: Preview, paper: PdfPaper) {
  const { width, height, url } = preview
  const layout = pdfLayout(width, height, paper)
  const longest = Math.max(width, height)
  const scale = Math.min(4, Math.max(2, 3200 / longest), maxRasterScale(preview))
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw Error('无法生成画布')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const encoded = await encodeImage(ctx)
    return singlePagePdf(layout, canvas.width, canvas.height, encoded)
  } finally {
    canvas.width = canvas.height = 0
  }
}
