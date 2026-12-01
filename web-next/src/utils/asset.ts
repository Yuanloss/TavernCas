/** 公共资产路径：dev 为 /assets/，构建后为 ./assets/（相对 /next/） */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}assets/${path}`;
}
