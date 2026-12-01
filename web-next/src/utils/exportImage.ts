import JSZip from 'jszip';

export interface ExportItem {
  id: number;
  name: string;
  artOld?: boolean;
  gold?: boolean;
}

function safeName(name: string) {
  return String(name || 'card').replace(/[\\/:*?"<>|]/g, '_');
}

export function imagePath(item: ExportItem, gold: boolean) {
  const variant = gold ? 'g' : 'n';
  if (item.artOld) return `/data/images/${item.id}-old-${variant}.webp`;
  return `/data/images/${item.id}-${variant}.webp`;
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`图片不存在：${url}`);
  return res.blob();
}

export async function toPng(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建画布');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 转换失败'))), 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function pngFor(item: ExportItem, gold: boolean): Promise<Blob> {
  let blob: Blob;
  try {
    blob = await fetchBlob(imagePath(item, gold));
  } catch {
    if (gold) blob = await fetchBlob(imagePath(item, false));
    else throw new Error(`缺少卡图：${item.name}`);
  }
  return toPng(blob);
}

export async function exportOne(item: ExportItem, gold = false) {
  const blob = await pngFor(item, gold);
  downloadBlob(blob, `${item.id}-${safeName(item.name)}${gold ? '-金色' : ''}.png`);
}

export type ImageVariant = 'normal' | 'gold';

export async function exportZipVariants(
  items: ExportItem[],
  variants: ImageVariant[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  if (!items.length || !variants.length) return 0;
  const zip = new JSZip();
  let done = 0;
  const total = items.length * variants.length;
  for (const item of items) {
    for (const variant of variants) {
      const blob = await pngFor(item, variant === 'gold');
      zip.file(`${item.id}-${safeName(item.name)}${variant === 'gold' ? '-金色' : ''}.png`, blob);
      done += 1;
      onProgress?.(done, total);
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const tag = variants.length > 1 ? '普通+金色' : variants[0] === 'gold' ? '金色' : '普通';
  downloadBlob(blob, `TavernCas-卡图-${items.length}张-${tag}-${new Date().toISOString().slice(0, 10)}.zip`);
  return total;
}

