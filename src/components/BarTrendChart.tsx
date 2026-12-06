import React, { useMemo, useState } from 'react';
import { Maximize2, Volume2, VolumeX, X } from 'lucide-react';
import { fmtCompactCurrency, fmtDecimal2, fmtInt, fmtPct } from '@/src/utils/formatters';
import { useVoice } from '@/src/voice/VoiceContext';

export type ComboChartMode = 'revenue' | 'efficiency' | 'volume';

export interface ComboChartPoint {
  label: string;
  subLabel?: string;
  adSpend: number;
  adSales: number;
  overallSales: number;
  roas: number;
  acos: number;
  tacos: number;
  impressions: number;
  clicks: number;
  orders: number;
  movingAvgSales?: number | null;
}

interface BarTrendChartProps {
  title: string;
  subtitle?: string;
  data: ComboChartPoint[];
  defaultMode?: ComboChartMode;
}

export const BarTrendChart: React.FC<BarTrendChartProps> = ({
  title,
  subtitle,
  data,
  defaultMode = 'revenue',
}) => {
  const [mode, setMode] = useState<ComboChartMode>(defaultMode);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const { hoverVoiceEnabled, setHoverVoiceEnabled, reportTrendHover } = useVoice();

  const handleHoverPoint = (idx: number | null) => {
    setHoveredIdx(idx);
    if (idx === null || !data[idx]) {
      reportTrendHover(null, null);
      return;
    }
    const pt = data[idx];
    const labelStr = pt.subLabel ? `${pt.label} (${pt.subLabel})` : pt.label;
    const summary = `${labelStr}: Overall Sales ₹${fmtDecimal2(pt.overallSales)}, Ad GMV ₹${fmtDecimal2(pt.adSales)}, Ad Spend ₹${fmtDecimal2(pt.adSpend)}, ROAS ${fmtDecimal2(pt.roas)}x, ACOS ${fmtPct(pt.acos)}, Orders ${fmtInt(pt.orders)}`;
    const speech = `${pt.label}: overall sales ${Math.round(pt.overallSales)} rupees, ad spend ${Math.round(pt.adSpend)} rupees, ROAS ${pt.roas.toFixed(2)} x, ${pt.orders} orders.`;
    reportTrendHover(summary, speech);
  };

  const renderChartBody = (heightPx: number) => {
    if (data.length === 0) {
      return (
        <div className="h-56 flex items-center justify-center text-xs text-slate-400">
          No trend points available for the active filter.
        </div>
      );
    }

    const svgWidth = Math.max(760, data.length * 36);
    const svgHeight = heightPx;
    const padL = 62;
    const padR = 58;
    const padT = 20;
    const padB = 42;
    const plotW = svgWidth - padL - padR;
    const plotH = svgHeight - padT - padB;

    const { leftMax, rightMax } = useMemo(() => {
      if (mode === 'revenue') {
        const lm = Math.max(
          100,
          ...data.map((d) => Math.max(d.overallSales, d.adSales, d.adSpend, d.movingAvgSales || 0))
        );
        const rm = Math.max(100, ...data.map((d) => d.adSpend));
        return { leftMax: lm * 1.12, rightMax: rm * 1.25 };
      }
      if (mode === 'efficiency') {
        const lm = Math.max(1, ...data.map((d) => d.roas));
        const rm = Math.max(10, ...data.map((d) => Math.max(d.acos, d.tacos)));
        return { leftMax: lm * 1.2, rightMax: Math.min(200, rm * 1.15) };
      }
      const lm = Math.max(10, ...data.map((d) => d.clicks));
      const rm = Math.max(5, ...data.map((d) => d.orders));
      return { leftMax: lm * 1.15, rightMax: rm * 1.2 };
    }, [data, mode]);

    const step = plotW / data.length;
    const barW = Math.min(22, Math.max(6, step * 0.48));

    const yLeft = (v: number) => padT + plotH - (Math.min(v, leftMax) / (leftMax || 1)) * plotH;
    const yRight = (v: number) => padT + plotH - (Math.min(v, rightMax) / (rightMax || 1)) * plotH;
    const xCenter = (i: number) => padL + i * step + step / 2;

    const linePath = (vals: number[], yFn: (v: number) => number) =>
      vals
        .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xCenter(i).toFixed(1)} ${yFn(v).toFixed(1)}`)
        .join(' ');

    const labelEvery = data.length > 24 ? Math.ceil(data.length / 12) : data.length > 14 ? 2 : 1;

    const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

    return (
      <div className="relative">
        <div className="overflow-x-auto custom-scrollbar">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto select-none"
            style={{ minWidth: Math.min(svgWidth, 620) }}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
              const y = padT + plotH * (1 - t);
              const lVal = leftMax * t;
              const rVal = rightMax * t;
              return (
                <g key={idx}>
                  <line
                    x1={padL}
                    x2={svgWidth - padR}
                    y1={y}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#64748B"
                    className="tabular-nums"
                  >
                    {mode === 'revenue'
                      ? fmtCompactCurrency(lVal).replace('₹', '')
                      : mode === 'efficiency'
                      ? `${lVal.toFixed(1)}x`
                      : fmtInt(lVal)}
                  </text>
                  <text
                    x={svgWidth - padR + 8}
                    y={y + 4}
                    textAnchor="start"
                    fontSize="10"
                    fill="#64748B"
                    className="tabular-nums"
                  >
                    {mode === 'revenue'
                      ? fmtCompactCurrency(rVal).replace('₹', '')
                      : mode === 'efficiency'
                      ? `${rVal.toFixed(0)}%`
                      : fmtInt(rVal)}
                  </text>
                </g>
              );
            })}

            {/* Bars + Hover bands */}
            {data.map((d, i) => {
              const cx = xCenter(i);
              let barVal = d.overallSales;
              let barColor = '#1D4ED8';
              if (mode === 'efficiency') {
                barVal = d.roas;
                barColor = '#0284C7';
              } else if (mode === 'volume') {
                barVal = d.clicks;
                barColor = '#0891B2';
              }
              const topY = yLeft(barVal);
              const barH = Math.max(1, padT + plotH - topY);

              return (
                <g
                  key={i}
                  onMouseEnter={() => handleHoverPoint(i)}
                  onMouseLeave={() => handleHoverPoint(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={padL + i * step}
                    y={padT}
                    width={step}
                    height={plotH}
                    fill={hoveredIdx === i ? 'rgba(29, 78, 216, 0.06)' : 'transparent'}
                  />
                  <rect
                    x={cx - barW / 2}
                    y={topY}
                    width={barW}
                    height={barH}
                    rx={2}
                    fill={barColor}
                    opacity={hoveredIdx === null || hoveredIdx === i ? 0.9 : 0.45}
                  />
                  {/* Secondary nested bar for Ad GMV inside Overall Sales */}
                  {mode === 'revenue' && d.adSales > 0 && d.overallSales > d.adSales && (
                    <rect
                      x={cx - barW / 2}
                      y={yLeft(d.adSales)}
                      width={barW}
                      height={Math.max(1, padT + plotH - yLeft(d.adSales))}
                      rx={2}
                      fill="#0284C7"
                      opacity={0.95}
                    />
                  )}
                  {i % labelEvery === 0 && (
                    <text
                      x={cx}
                      y={padT + plotH + 16}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#475569"
                    >
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Overlay Lines */}
            {mode === 'revenue' && (
              <>
                <path
                  d={linePath(
                    data.map((d) => d.adSpend),
                    yRight
                  )}
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth={2}
                />
                {data.some((d) => d.movingAvgSales !== undefined && d.movingAvgSales !== null) && (
                  <path
                    d={linePath(
                      data.map((d) => d.movingAvgSales ?? d.overallSales),
                      yLeft
                    )}
                    fill="none"
                    stroke="#0891B2"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                  />
                )}
              </>
            )}

            {mode === 'efficiency' && (
              <>
                <path
                  d={linePath(
                    data.map((d) => d.acos),
                    yRight
                  )}
                  fill="none"
                  stroke="#1E3A8A"
                  strokeWidth={2}
                />
                <path
                  d={linePath(
                    data.map((d) => d.tacos),
                    yRight
                  )}
                  fill="none"
                  stroke="#0891B2"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
              </>
            )}

            {mode === 'volume' && (
              <path
                d={linePath(
                  data.map((d) => d.orders),
                  yRight
                )}
                fill="none"
                stroke="#1E3A8A"
                strokeWidth={2.2}
              />
            )}
          </svg>
        </div>

        {/* Tooltip strip below/above when hovered */}
        <div className="mt-2 min-h-[28px] px-3 py-1.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-xs flex flex-wrap items-center justify-between gap-2">
          {hovered ? (
            <>
              <span className="font-semibold text-[#1E3A8A]">
                {hovered.label}
                {hovered.subLabel ? ` · ${hovered.subLabel}` : ''}
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums text-slate-700">
                <span>Spend: ₹{fmtDecimal2(hovered.adSpend)}</span>
                <span>Ad GMV: ₹{fmtDecimal2(hovered.adSales)}</span>
                <span>Overall Sales: ₹{fmtDecimal2(hovered.overallSales)}</span>
                <span>ROAS: {fmtDecimal2(hovered.roas)}x</span>
                <span>ACOS: {fmtPct(hovered.acos)}</span>
                <span>Orders: {fmtInt(hovered.orders)}</span>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-4 text-slate-600">
              {mode === 'revenue' && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#1D4ED8]" /> Overall Sales (Bar)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0284C7]" /> Ad GMV (Inner Bar)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#0F172A]" /> Ad Spend (Right Axis)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#0891B2]" /> 7d Moving Avg Sales
                  </span>
                </>
              )}
              {mode === 'efficiency' && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0284C7]" /> Ad ROAS (Bar)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#1E3A8A]" /> ACOS % (Right Axis)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#0891B2]" /> TACOS % (Right Axis)
                  </span>
                </>
              )}
              {mode === 'volume' && (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0891B2]" /> Clicks (Bar)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#1E3A8A]" /> Ad Orders (Right Axis)
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h4 className="text-sm font-bold text-[#1E3A8A]">{title}</h4>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-0.5">
              {(
                [
                  { id: 'revenue', label: 'Revenue & Spend' },
                  { id: 'efficiency', label: 'ROAS / ACOS' },
                  { id: 'volume', label: 'Volume' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === m.id
                      ? 'bg-white text-[#1E3A8A] shadow-xs border border-[#E2E8F0]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHoverVoiceEnabled(!hoverVoiceEnabled)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer ${
                hoverVoiceEnabled
                  ? 'bg-[#0284C7] text-white border-[#0284C7]'
                  : 'bg-[#F8FAFC] text-slate-600 border-[#E2E8F0] hover:text-[#1E3A8A] hover:border-[#1D4ED8]'
              }`}
              title="Toggle spoken readout while hovering over chart bars"
            >
              {hoverVoiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{hoverVoiceEnabled ? 'Voice On' : 'Speak Hover'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsZoomed(true)}
              aria-label="Expand chart"
              className="p-1.5 text-slate-500 hover:text-[#1E3A8A] border border-[#E2E8F0] rounded-md transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {renderChartBody(270)}
      </div>

      {isZoomed && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg w-full max-w-6xl p-5 shadow-xl">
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
            {renderChartBody(400)}
          </div>
        </div>
      )}
    </>
  );
};
