const chineseDigits = "零一二三四五六七八九";
export const numberPattern = "(?:\\d[\\d,]*(?:\\.\\d+)?[千万]?|[零〇一二两三四五六七八九十百千万]+)";

export function readNumber(value: string): number {
  const normalized = value.replaceAll(",", "").replaceAll("两", "二").replaceAll("〇", "零");
  if (/^\d/.test(normalized)) {
    const unit = normalized.at(-1);
    return parseFloat(normalized) * (unit === "万" ? 10_000 : unit === "千" ? 1000 : 1);
  }
  if (!/[十百千万]/.test(normalized)) return Number([...normalized].map(d => chineseDigits.indexOf(d)).join(""));
  let total = 0;
  let section = 0;
  let digit = 0;
  for (const c of normalized) {
    if (c === "万") {
      total += (section + digit) * 10_000;
      section = digit = 0;
    } else if ("十百千".includes(c)) {
      section += (digit || 1) * ({ 十: 10, 百: 100, 千: 1000 }[c] ?? 1);
      digit = 0;
    } else digit = chineseDigits.indexOf(c);
  }
  return total + section + digit;
}
