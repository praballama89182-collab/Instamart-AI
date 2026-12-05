import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { AttributionMode, MonthDescriptor } from '@/src/types/instamart';

interface LocalPeriodFilterBarProps {
  monthsAsc: MonthDescriptor[];
  selectedMonths: string[];
  onChangeSelectedMonths: (months: string[]) => void;
  startDate: string;
  endDate: string;
  onChangeStartDate: (val: string) => void;
  onChangeEndDate: (val: string) => void;
  attributionMode?: AttributionMode;
  onChangeAttributionMode?: (mode: AttributionMode) => void;
  onReset: () => void;
  minDate?: string;
  maxDate?: string;
}

export const LocalPeriodFilterBar: React.FC<LocalPeriodFilterBarProps> = ({
  monthsAsc,
  selectedMonths,
  onChangeSelectedMonths,
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  attributionMode,
  onChangeAttributionMode,
  onReset,
  minDate,
  maxDate,
}) => {
  const isAll = selectedMonths.length === 0 || selectedMonths.includes('ALL');

  const toggleMonth = (ym: string) => {
    if (ym === 'ALL') {
      onChangeSelectedMonths(['ALL']);
      return;
    }
    const base = isAll ? [] : [...selectedMonths];
    const exists = base.includes(ym);
    const next = exists ? base.filter((m) => m !== ym) : [...base, ym];
    onChangeSelectedMonths(next.length === 0 ? ['ALL'] : next);
  };

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      {/* Month chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-xs font-semibold text-slate-500 mr-1">Period:</span>
        <button
          type="button"
          onClick={() => toggleMonth('ALL')}
          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isAll
              ? 'bg-[#1D4ED8] text-white'
              : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0] hover:text-[#1E3A8A]'
          }`}
        >
          All Months
        </button>
        {monthsAsc.map((m) => {
          const active = !isAll && selectedMonths.includes(m.yearMonth);
          return (
            <button
              key={m.yearMonth}
              type="button"
              onClick={() => toggleMonth(m.yearMonth)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0] hover:text-[#1E3A8A]'
              }`}
            >
              {m.sequenceLabel}
            </button>
          );
        })}
      </div>

      {/* Date range & Attribution selector */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <div className="flex items-center gap-1.5 text-xs">
          <label htmlFor="local-start-date" className="text-slate-500">
            From
          </label>
          <input
            id="local-start-date"
            type="date"
            value={startDate}
            min={minDate}
            max={endDate || maxDate}
            onChange={(e) => onChangeStartDate(e.target.value)}
            className="px-2 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded text-slate-800 tabular-nums focus:outline-none focus:border-[#1D4ED8]"
          />
          <label htmlFor="local-end-date" className="text-slate-500">
            To
          </label>
          <input
            id="local-end-date"
            type="date"
            value={endDate}
            min={startDate || minDate}
            max={maxDate}
            onChange={(e) => onChangeEndDate(e.target.value)}
            className="px-2 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded text-slate-800 tabular-nums focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        {attributionMode && onChangeAttributionMode && (
          <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-0.5">
            {(
              [
                { id: 'total', label: 'Total GMV' },
                { id: '7d', label: '7d Direct' },
                { id: '14d', label: '14d Direct' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeAttributionMode(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  attributionMode === opt.id
                    ? 'bg-white text-[#1E3A8A] shadow-xs border border-[#E2E8F0]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onReset}
          className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-[#1E3A8A] border border-[#E2E8F0] rounded flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>
    </div>
  );
};
