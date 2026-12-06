import React, { useCallback, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, Download, Search } from 'lucide-react';
import { copyTableToClipboard } from '@/src/utils/clipboardCopy';
import { exportSingleSheetExcel, type ExcelColumnDef } from '@/src/utils/excelExport';
import { useSpreadsheetCellCopy } from '@/src/utils/useSpreadsheetCellCopy';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number | null;
  renderCell: (row: T) => React.ReactNode;
  exportValue: (row: T) => string | number | null;
  excelFormat?: ExcelColumnDef['format'];
  minWidth?: string;
}

interface DataTableProps<T> {
  title: string;
  subtitle?: string;
  data: T[];
  columns: TableColumn<T>[];
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  exportFileName?: string;
  pageSize?: number;
  maxBodyHeight?: string;
  showAllByDefault?: boolean;
  headerExtra?: React.ReactNode;
  onRowHover?: (row: T | null) => void;
}

export function DataTable<T>({
  title,
  subtitle,
  data,
  columns,
  searchPlaceholder = 'Search rows...',
  searchFilter,
  defaultSortKey,
  defaultSortDir = 'desc',
  exportFileName = 'instamart_table',
  pageSize = 25,
  maxBodyHeight,
  showAllByDefault = false,
  headerExtra,
  onRowHover,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string>(defaultSortKey || columns[0]?.key || '');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [showAll, setShowAll] = useState(showAllByDefault);
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchFilter) return data;
    return data.filter((row) => searchFilter(row, q));
  }, [data, query, searchFilter]);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col || !col.sortValue) return filtered;
    const getter = col.sortValue;
    return [...filtered].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const sa = String(av).toLowerCase();
      const sb = String(bv).toLowerCase();
      return sortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [filtered, columns, sortKey, sortDir]);

  const displayed = showAll ? sorted : sorted.slice(0, pageSize);

  const getCellValue = useCallback(
    (rowIdx: number, colIdx: number) => {
      const row = displayed[rowIdx];
      const col = columns[colIdx];
      if (!row || !col) return '';
      return col.exportValue(row);
    },
    [displayed, columns]
  );

  const {
    containerRef,
    handleCellClick,
    isCellSelected,
    clearSelection,
    cellCopiedNotice,
    selectionSummary,
  } = useSpreadsheetCellCopy(getCellValue);

  const handleSort = (key: string) => {
    clearSelection();
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleCopy = async () => {
    const headers = columns.map((c) => c.header);
    const rows = sorted.map((r) => columns.map((c) => c.exportValue(r)));
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExport = async () => {
    const excelCols: ExcelColumnDef[] = columns.map((c) => ({
      header: c.header,
      key: c.key,
      format: c.excelFormat || (c.align === 'right' ? 'decimal2' : 'text'),
    }));
    const excelRows = sorted.map((r) => {
      const obj: Record<string, string | number | null> = {};
      columns.forEach((c) => {
        obj[c.key] = c.exportValue(r);
      });
      return obj;
    });
    await exportSingleSheetExcel(title, exportFileName, excelCols, excelRows);
  };

  return (
    <div
      ref={containerRef}
      className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-[#1E3A8A]">{title}</h4>
            {cellCopiedNotice ? (
              <span className="px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                Copied selection
              </span>
            ) : selectionSummary ? (
              <span className="px-2 py-0.5 text-[10.5px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                {selectionSummary}
              </span>
            ) : null}
          </div>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerExtra}

          {searchFilter && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  clearSelection();
                  setQuery(e.target.value);
                }}
                placeholder={searchPlaceholder}
                className="pl-7 pr-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] w-44"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            disabled={sorted.length === 0}
            className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-[#1E3A8A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#0891B2]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Excel'}
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={sorted.length === 0}
            className="px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:text-white hover:bg-[#1D4ED8] bg-blue-50/50 border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export .xlsx
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="px-4 py-10 text-center text-xs text-slate-500">
          No matching records for the active filter selection.
        </div>
      ) : (
        <div className={`overflow-auto custom-scrollbar ${maxBodyHeight || ''}`}>
          <table className="w-full border-collapse text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_0_#E2E8F0]">
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                {columns.map((col) => {
                  const isSorted = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      style={col.minWidth ? { minWidth: col.minWidth } : undefined}
                      className={`px-2 py-2 align-middle font-semibold text-slate-600 whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {col.sortValue ? (
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          title="Click to sort highest to lowest / toggle"
                          className={`inline-flex items-center gap-1 hover:text-[#1E3A8A] cursor-pointer ${
                            isSorted ? 'text-[#1E3A8A] font-bold' : ''
                          }`}
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            sortDir === 'desc' ? (
                              <ArrowDown className="w-3 h-3 text-[#1D4ED8]" />
                            ) : (
                              <ArrowUp className="w-3 h-3 text-[#1D4ED8]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody
              className="divide-y divide-[#E2E8F0]"
              onMouseLeave={() => onRowHover?.(null)}
            >
              {displayed.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  onMouseEnter={() => onRowHover?.(row)}
                  className="hover:bg-blue-50/20 transition-colors"
                >
                  {columns.map((col, colIdx) => {
                    const selected = isCellSelected(rowIdx, colIdx);
                    return (
                      <td
                        key={col.key}
                        onClick={(e) => handleCellClick(rowIdx, colIdx, e.shiftKey)}
                        className={`px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                          col.align === 'right' ? 'text-right text-slate-800' : 'text-left text-slate-900'
                        } ${
                          selected
                            ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                            : 'hover:bg-sky-100/75'
                        }`}
                      >
                        {col.renderCell(row)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sorted.length > pageSize && (
        <div className="px-4 py-2 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Showing {displayed.length} of {sorted.length} rows
          </span>
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
          >
            {showAll ? `Show top ${pageSize}` : `Show all ${sorted.length} rows`}
          </button>
        </div>
      )}
    </div>
  );
}
