function pad(n: number) {
  return String(n).padStart(2, '0');
}

/**
 * 服务端 SQLite datetime('now') 返回的是 UTC 且不带时区：
 *   2026-12-01 03:09:11
 * 直接截字符串会显示成 03:09。这里统一解析成 Date，再按本机时区显示。
 */
export function formatTime(value?: string | null): string {
  const raw = String(value || '').trim();
  if (!raw) return '';

  let iso = raw;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)) {
    // SQLite UTC：空格换成 T，并补 Z
    iso = raw.replace(' ', 'T');
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/.test(iso)) iso += 'Z';
  }

  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return raw.replace('T', ' ').slice(5, 16);
  }
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
