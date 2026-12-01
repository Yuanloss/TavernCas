import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
} from 'docx';
import { imagePath, toPng, downloadBlob, type ExportItem } from './exportImage';

export type WordVariant = 'normal' | 'gold';

export interface WordCard extends ExportItem {
  type?: string;
  tier?: number;
  attack?: number | null;
  health?: number | null;
  races?: string;
  keywords?: string;
  text?: string;
  rating?: string;
  note?: string;
  diff?: {
    before?: string;
    after?: string;
    oldStats?: string;
    newStats?: string;
  };
}

export interface WordDocOptions {
  title: string;
  meta?: string;
  items: WordCard[];
  variants: WordVariant[];
  includeNotes?: boolean;
  filename: string;
  onProgress?: (done: number, total: number) => void;
}

const FONT = 'Microsoft YaHei';

function plain(s?: string) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

async function imageBytes(item: WordCard, variant: WordVariant): Promise<Uint8Array | null> {
  try {
    const blob = await fetch(imagePath(item, variant === 'gold')).then((r) => {
      if (!r.ok) throw new Error('missing');
      return r.blob();
    });
    const png = await toPng(blob);
    return new Uint8Array(await png.arrayBuffer());
  } catch {
    if (variant === 'gold') return imageBytes(item, 'normal');
    return null;
  }
}

function statLine(c: WordCard) {
  const parts: string[] = [];
  if (c.type) parts.push(c.type);
  if (c.tier) parts.push(`${c.tier} 星`);
  if (c.attack !== null && c.attack !== undefined) parts.push(`${c.attack}/${c.health ?? '?'}`);
  if (c.races) parts.push(c.races);
  if (c.keywords) parts.push(c.keywords);
  return parts.join(' · ');
}

function textPara(text: string, opts: { bold?: boolean; size?: number; color?: string } = {}) {
  return new Paragraph({
    spacing: { after: 80 },
    children: [
      new TextRun({
        text,
        font: FONT,
        size: opts.size ?? 21,
        bold: opts.bold,
        color: opts.color,
      }),
    ],
  });
}

export async function exportWordDoc(opts: WordDocOptions): Promise<void> {
  const variants = opts.variants.length ? opts.variants : (['normal'] as WordVariant[]);
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [new TextRun({ text: opts.title, font: FONT, bold: true, size: 34 })],
    }),
  ];
  if (opts.meta) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 50 },
        children: [new TextRun({ text: opts.meta, font: FONT, size: 19, color: '6b5a42' })],
      })
    );
  }
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({ text: `共 ${opts.items.length} 张`, font: FONT, size: 20, color: '8a5a12' }),
      ],
    })
  );

  let done = 0;
  const total = Math.max(1, opts.items.length * variants.length);

  for (const item of opts.items) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 40 },
        children: [
          new TextRun({
            text: `${item.name}${statLine(item) ? `（${statLine(item)}）` : ''}`,
            font: FONT,
            bold: true,
            size: 26,
          }),
        ],
      })
    );

    const images: Array<{ variant: WordVariant; bytes: Uint8Array }> = [];
    for (const variant of variants) {
      const bytes = await imageBytes(item, variant);
      done += 1;
      opts.onProgress?.(Math.min(done, total), total);
      if (bytes) images.push({ variant, bytes });
    }

    if (images.length) {
      const two = images.length > 1;
      const width = two ? 130 : 160;
      const height = Math.round((width * 558) / 404);
      const runs: ImageRun[] = [];
      images.forEach((img, index) => {
        if (index) runs.push(new TextRun({ text: '    ', font: FONT }));
        runs.push(
          new ImageRun({
            type: 'png',
            data: img.bytes,
            transformation: { width, height },
          })
        );
      });
      children.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 60 }, children: runs }));
      children.push(
        textPara(
          images.map((i) => (i.variant === 'gold' ? '金色' : '普通')).join(' / '),
          { size: 17, color: '8a5a12' }
        )
      );
    } else {
      children.push(textPara('（卡图缺失）', { size: 18, color: 'a33b2e' }));
    }

    if (item.text) children.push(textPara(plain(item.text)));
    if (item.rating || item.note) {
      const lines: string[] = [];
      if (item.rating) lines.push(`我的评分：${item.rating}`);
      if (item.note) lines.push(`我的批注：${item.note}`);
      children.push(
        textPara(lines.join('\n'), { size: 19, color: '6d440a' })
      );
    }
    if (item.diff) {
      const d = item.diff;
      if (d.oldStats || d.newStats) {
        children.push(textPara(`改动前属性：${d.oldStats || '—'}  →  改动后属性：${d.newStats || '—'}`, { size: 18 }));
      }
      if (d.before || d.after) {
        children.push(textPara(`改动前：${plain(d.before) || '—'}`, { size: 18, color: '6b5a42' }));
        children.push(textPara(`改动后：${plain(d.after) || '—'}`, { size: 18, color: '6d440a' }));
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } },
        },
        children,
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, opts.filename);
}

export function buildWordText(opts: {
  title: string;
  meta?: string;
  items: WordCard[];
  includeNotes?: boolean;
}): string {
  const lines: string[] = [];
  lines.push(opts.title, opts.meta || '', `共 ${opts.items.length} 张`, '='.repeat(36), '');
  for (const item of opts.items) {
    const bits = [item.name];
    if (statLine(item)) bits.push(statLine(item));
    lines.push(`【${bits.join(' · ')}】`);
    if (item.text) lines.push(`原文：${plain(item.text)}`);
    if (opts.includeNotes !== false && item.rating) lines.push(`我的评分：${item.rating}`);
    if (opts.includeNotes !== false && item.note) lines.push(`我的批注：${item.note}`);
    if (item.diff) {
      if (item.diff.oldStats || item.diff.newStats) {
        lines.push(`改动前属性：${item.diff.oldStats || '—'} → 改动后属性：${item.diff.newStats || '—'}`);
      }
      if (item.diff.before) lines.push(`改动前：${plain(item.diff.before)}`);
      if (item.diff.after) lines.push(`改动后：${plain(item.diff.after)}`);
    }
    lines.push('-'.repeat(30), '');
  }
  return lines.join('\n');
}

export function downloadWordText(text: string, filename: string) {
  downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
}
