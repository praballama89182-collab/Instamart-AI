/**
 * Strips decorative emojis, symbols, and status glyphs so pasted tables
 * render cleanly as pure text and numbers in Excel / Google Sheets.
 */
export function cleanCellForClipboard(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  return String(value)
    // Remove unicode emoji / pictographs / symbols
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '')
    // Remove decorative arrows/triangles often placed beside deltas
    .replace(/[▲▼↗↘↑↓●○◆◇■□★☆]/g, '')
    // Collapse tabs/newlines inside cells so TSV structure stays intact
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function copyTableToClipboard(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): Promise<boolean> {
  const cleanHeaders = headers.map((h) => cleanCellForClipboard(h)).join('\t');
  const cleanRows = rows.map((row) => row.map((cell) => cleanCellForClipboard(cell)).join('\t'));
  const tsv = [cleanHeaders, ...cleanRows].join('\n');

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(tsv);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = tsv;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const cleaned = cleanCellForClipboard(text);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(cleaned);
      return true;
    }
  } catch {
    // Fallback below
  }
  return false;
}
