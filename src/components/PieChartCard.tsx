import React, { useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { fmtCompactCurrency, fmtPct } from '@/src/utils/formatters';

export interface PieSlice {
  label: string;
  value: number;
  secondaryValue?: number;
}

interface PieChartCardProps {
  title: string;
  subtitle?: string;
  slices: PieSlice[];
  valueFormat?: 'currency' | 'int';
  maxSlices?: number;
}

const BLUE_PALETTE = [
  '#1E3A8A',
  '#1D4ED8',
  '#0284C7',
  '#0891B2',
  '#3B82F6',
  '#38BDF8',
  '#64748B',
];

export const PieChartCard: React.FC<PieChartCardProps> = ({
  title,
  subtitle,
  slices,
  valueFormat = 'currency',
  maxSlices = 6,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  const positive = slices.filter((s) => s.value > 0).sort((a, b) => b.value - a.value);
  const top = positive.slice(0, maxSlices - 1);
  const rest = positive.slice(maxSlices - 1);
  const grouped =
    rest.length > 0
      ? [
          ...top,
          {
            label: `Others (${rest.length})`,
            value: rest.reduce((s, x) => s + x.value, 0),
          },
        ]
      : top;

  const total = grouped.reduce((s, x) => s + x.value, 0);

  const renderDonut = (size: number) => {
    if (total <= 0 || grouped.length === 0) {
      return (
        <div className="h-44 flex items-center justify-center text-xs text-slate-400">
          No breakdown data available.
        </div>
      );
    }

    const r = size * 0.36;
    const cx = size / 2;
    const cy = size / 2;
    const circumference = 2 * Math.PI * r;
    let accum = 0;

    return (
      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {grouped.map((slice, idx) => {
              const frac = slice.value / total;
              const dash = frac * circumference;
              const offset = -accum * circumference;
              accum += frac;
              const isHovered = hoveredIdx === idx;
              return (
                <circle
                  key={slice.label}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="transparent"
                  stroke={BLUE_PALETTE[idx % BLUE_PALETTE.length]}
                  strokeWidth={isHovered ? 24 : 20}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                  transform={`rotate(-90 ${cx} ${cy})`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="cursor-pointer transition-all duration-150"
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-3">
            <span className="text-[11px] text-slate-500 truncate max-w-[90px]">
              {hoveredIdx !== null ? grouped[hoveredIdx].label : 'Total'}
            </span>
            <span className="text-xs font-bold text-[#1E3A8A] tabular-nums">
              {valueFormat === 'currency'
                ? fmtCompactCurrency(hoveredIdx !== null ? grouped[hoveredIdx].value : total)
                : Math.round(hoveredIdx !== null ? grouped[hoveredIdx].value : total).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full divide-y divide-[#E2E8F0]">
          {grouped.map((slice, idx) => {
            const pct = (slice.value / total) * 100;
            return (
              <div
                key={slice.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`py-1.5 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                  hoveredIdx === idx ? 'bg-blue-50/50' : ''
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: BLUE_PALETTE[idx % BLUE_PALETTE.length] }}
                  />
                  <span className="text-slate-700 truncate" title={slice.label}>
                    {slice.label}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {valueFormat === 'currency'
                      ? fmtCompactCurrency(slice.value)
                      : Math.round(slice.value).toLocaleString('en-IN')}
                  </span>
                  <span className="text-slate-500 w-14 text-right">{fmtPct(pct)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-bold text-[#1E3A8A]">{title}</h4>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => setIsZoomed(true)}
            aria-label="Expand breakdown chart"
            className="p-1.5 text-slate-500 hover:text-[#1E3A8A] border border-[#E2E8F0] rounded-md transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
        {renderDonut(168)}
      </div>

      {isZoomed && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg w-full max-w-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[#1E3A8A]">{title}</h3>
                {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={() => setIsZoomed(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 border border-[#E2E8F0] rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderDonut(220)}
          </div>
        </div>
      )}
    </>
  );
};
