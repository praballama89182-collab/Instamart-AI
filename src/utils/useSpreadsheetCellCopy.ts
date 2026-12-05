import { useCallback, useEffect, useRef, useState } from 'react';

export interface CellCoord {
  r: number;
  c: number;
}

export interface CellRange {
  start: CellCoord;
  end: CellCoord;
}

function normalizeRange(range: CellRange): { minR: number; maxR: number; minC: number; maxC: number } {
  return {
    minR: Math.min(range.start.r, range.end.r),
    maxR: Math.max(range.start.r, range.end.r),
    minC: Math.min(range.start.c, range.end.c),
    maxC: Math.max(range.start.c, range.end.c),
  };
}

function sanitizeClipboardCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
  }
  return String(val).replace(/[\t\r\n]+/g, ' ').trim();
}

async function writeTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function useSpreadsheetCellCopy(
  getCellValue: (rowIdx: number, colIdx: number) => string | number | null | undefined
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<CellRange | null>(null);
  const [cellCopiedNotice, setCellCopiedNotice] = useState(false);

  const clearSelection = useCallback(() => {
    setSelection(null);
  }, []);

  const handleCellClick = useCallback(
    (r: number, c: number, shiftKey: boolean) => {
      setSelection((prev) => {
        if (shiftKey && prev) {
          return { start: prev.start, end: { r, c } };
        }
        return { start: { r, c }, end: { r, c } };
      });
    },
    []
  );

  const isCellSelected = useCallback(
    (r: number, c: number): boolean => {
      if (!selection) return false;
      const { minR, maxR, minC, maxC } = normalizeRange(selection);
      return r >= minR && r <= maxR && c >= minC && c <= maxC;
    },
    [selection]
  );

  // Clear cell highlight when clicking outside the table container
  useEffect(() => {
    if (!selection) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setSelection(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelection(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const nativeSelection = window.getSelection()?.toString() || '';
        if (nativeSelection.length > 0) return;

        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl &&
          (targetEl.tagName === 'INPUT' ||
            targetEl.tagName === 'TEXTAREA' ||
            targetEl.isContentEditable)
        ) {
          return;
        }

        const { minR, maxR, minC, maxC } = normalizeRange(selection);
        const lines: string[] = [];
        for (let r = minR; r <= maxR; r++) {
          const cols: string[] = [];
          for (let c = minC; c <= maxC; c++) {
            cols.push(sanitizeClipboardCell(getCellValue(r, c)));
          }
          lines.push(cols.join('\t'));
        }
        const text = lines.join('\n');
        e.preventDefault();
        void writeTextToClipboard(text).then((ok) => {
          if (ok) {
            setCellCopiedNotice(true);
            window.setTimeout(() => setCellCopiedNotice(false), 1400);
          }
        });
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [selection, getCellValue]);

  const selectionSummary = selection
    ? (() => {
        const { minR, maxR, minC, maxC } = normalizeRange(selection);
        const count = (maxR - minR + 1) * (maxC - minC + 1);
        return count === 1 ? '1 cell selected (Ctrl+C)' : `${count} cells selected (Ctrl+C)`;
      })()
    : null;

  return {
    containerRef,
    selection,
    clearSelection,
    handleCellClick,
    isCellSelected,
    cellCopiedNotice,
    selectionSummary,
  };
}
