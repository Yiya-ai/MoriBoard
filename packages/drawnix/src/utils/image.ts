import { getSelectedElements, PlaitBoard } from '@plait/core';
import { asSvg, rasterize, snapshot } from './board-snapshot';
import { download } from './common';
import { fileOpen } from '../data/filesystem';
import { IMAGE_MIME_TYPES } from '../constants';
import { insertImage } from '../data/image';
import type { DrawnixBoard } from '../hooks/use-drawnix';
import { i18nInsidePlaitHook, type Translations } from '../i18n';

type ClipboardImageFormat = 'svg' | 'png';

const CLIPBOARD_MIME_TYPES: Record<ClipboardImageFormat, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
};

const COPY_TOAST_KEYS: Record<ClipboardImageFormat, keyof Translations> = {
  svg: 'toast.copyToClipboard.svg',
  png: 'toast.copyToClipboard.png',
};

const hasClipboardWriteSupport = () => {
  // Keep the ClipboardItem check local until the shared helper also covers it.
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'
  );
};

const getClipboardItemSupports = () => {
  const clipboardItemWithSupports = ClipboardItem as typeof ClipboardItem & {
    supports?: (type: string) => boolean;
  };
  return clipboardItemWithSupports.supports;
};

export const canCopySelectionAs = (format: ClipboardImageFormat) => {
  if (!hasClipboardWriteSupport()) {
    return false;
  }
  const supports = getClipboardItemSupports();
  if (typeof supports === 'function') {
    return supports(CLIPBOARD_MIME_TYPES[format]);
  }
  return format === 'png';
};

const showCopySuccessToast = (
  board: PlaitBoard,
  format: ClipboardImageFormat,
  isTransparent: boolean
) => {
  const { t } = i18nInsidePlaitHook(board);

  (board as DrawnixBoard).showToast?.({
    type: 'success',
    message: t(COPY_TOAST_KEYS[format]),
    description: isTransparent ? t('toast.copyToClipboard.mode.transparent') : undefined,
  });
};

async function saveImage(board: PlaitBoard, format: ClipboardImageFormat, title?: string) {
  const selected = getSelectedElements(board);
  const transparent = !!(board as DrawnixBoard).appState?.exportTransparent;
  const preview = await snapshot(board, selected.length ? selected : undefined, transparent);
  const blob = format === 'svg' ? asSvg(preview) : await rasterize(preview);
  const name = title ? title.replace(/[\\/:*?"<>|]/g, '-') : 'drawnix-' + Date.now();
  download(blob, name + '.' + format);
}

export const saveAsPng = (board: PlaitBoard, title?: string) => saveImage(board, 'png', title);
export const saveAsSvg = (board: PlaitBoard, title?: string) => saveImage(board, 'svg', title);

async function copySelection(board: PlaitBoard, format: ClipboardImageFormat) {
  const elements = getSelectedElements(board);
  if (!elements.length || !canCopySelectionAs(format)) return;
  const transparent = !!(board as DrawnixBoard).appState?.copyTransparent;
  const preview = snapshot(board, elements, transparent);
  // WebKit needs clipboard.write during the gesture, before font/image decoding.
  const data: Record<string, Promise<Blob>> = { 'image/png': preview.then(p => rasterize(p)) };
  if (format === 'svg') data['image/svg+xml'] = preview.then(asSvg);
  await navigator.clipboard.write([new ClipboardItem(data)]);
  showCopySuccessToast(board, format, transparent);
}

export const copySelectionAsPng = (board: PlaitBoard) => copySelection(board, 'png');
export const copySelectionAsSvg = (board: PlaitBoard) => copySelection(board, 'svg');

export const addImage = async (board: PlaitBoard) => {
  try {
    const imageFile = await fileOpen({
      description: 'Image',
      extensions: Object.keys(IMAGE_MIME_TYPES) as (keyof typeof IMAGE_MIME_TYPES)[],
    });
    if (!PlaitBoard.isReadonly(board) && PlaitBoard.getBoardContainer(board)?.isConnected) {
      await insertImage(board, imageFile);
    }
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  }
};
