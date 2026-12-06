import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import type {
  AdRow,
  AttributionMode,
  GrowthMatrixItem,
  GrowthQuadrant,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import { computeGrowthMatrix, type GrowthDimension } from '@/src/analytics/growthMatrixAnalytics';
import { exportGrowthMatrixWorkbook } from '@/src/utils/excelExport';
import {
  fmtCurrency,
  fmtDecimal2,
  fmtInt,
  fmtPct,
  fmtRank,
  fmtSignedPct,
  resolveCpcOrCpm,
} from '@/src/utils/formatters';
import { DataTable, type TableColumn } from '@/src/components/DataTable';
import { useVoice } from '@/src/voice/VoiceContext';

interface GrowthMatrixTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
}

const QUADRANT_META: Record<
  GrowthQuadrant,
  { color: string; border: string; bg: string; desc: string }
> = {
  Stars: {
    color: '#1D4ED8',
    border: 'border-blue-200',
    bg: 'bg-blue-50/40',
    desc: 'High Growth · High ROAS',
  },
  'Cash Cows': {
    color: '#0891B2',
    border: 'border-cyan-200',
    bg: 'bg-cyan-50/40',
    desc: 'Steady Growth · High ROAS',
  },
  'Question Marks': {
    color: '#D97706',
    border: 'border-amber-200',
    bg: 'bg-amber-50/40',
    desc: 'High Growth · Lower ROAS',
  },
  'Dogs / Watchlist': {
    color: '#64748B',
    border: 'border-slate-200',
    bg: 'bg-slate-50/60',
    desc: 'Lower Growth · Lower ROAS',
  },
};

export const GrowthMatrixTab: React.FC<GrowthMatrixTabProps> = ({
  adRows,
  salesRows,
  monthsAsc,
  globalMonth,
  attributionMode,
}) => {
  const [dimension, setDimension] = useState<GrowthDimension>('PRODUCT_CATEGORY');
  const [quadrantFilter, setQuadrantFilter] = useState<'ALL' | GrowthQuadrant | 'STRONG_OVERALL_WEAK_ADS'>('ALL');
  const [isExporting, setIsExporting] = useState(false);
  const { subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    if (subViewRequest?.tab === 'growth') {
      const sv = subViewRequest.subView;
      if (
        sv === 'PRODUCT_CATEGORY' ||
        sv === 'PRODUCT_SUBTYPE' ||
        sv === 'PRODUCT_NAME' ||
        sv === 'CAMPAIGN_NAME' ||
        sv === 'CITY'
      ) {
        setDimension(sv);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

  const matrix = useMemo(
    () => computeGrowthMatrix(adRows, monthsAsc, globalMonth, dimension, attributionMode, salesRows),
    [adRows, monthsAsc, globalMonth, dimension, attributionMode, salesRows]
  );

  const displayedItems = useMemo(() => {
    if (quadrantFilter === 'ALL') return matrix.items;
    if (quadrantFilter === 'STRONG_OVERALL_WEAK_ADS') {
      return matrix.items.filter((item) => item.isStrongOverallWeakAds);
    }
    return matrix.items.filter((item) => item.quadrant === quadrantFilter);
  }, [matrix.items, quadrantFilter]);

  const quadrantStats = useMemo(() => {
    const stats: Record<
      GrowthQuadrant,
      { count: number; sales: number; spend: number; roas: number }
    > = {
      Stars: { count: 0, sales: 0, spend: 0, roas: 0 },
      'Cash Cows': { count: 0, sales: 0, spend: 0, roas: 0 },
      'Question Marks': { count: 0, sales: 0, spend: 0, roas: 0 },
      'Dogs / Watchlist': { count: 0, sales: 0, spend: 0, roas: 0 },
    };
    for (const item of matrix.items) {
      const bucket = stats[item.quadrant];
      bucket.count += 1;
      bucket.sales += item.currentSales;
      bucket.spend += item.currentSpend;
    }
    for (const q of Object.keys(stats) as GrowthQuadrant[]) {
      stats[q].roas = stats[q].spend > 0 ? stats[q].sales / stats[q].spend : 0;
    }
    return stats;
  }, [matrix.items]);

  const strongOverallWeakAdsSummary = useMemo(() => {
    const matched = matrix.items.filter((i) => i.isStrongOverallWeakAds);
    const overallSales = matched.reduce((s, i) => s + (i.overallSales ?? 0), 0);
    const adSpend = matched.reduce((s, i) => s + i.currentSpend, 0);
    const adSales = matched.reduce((s, i) => s + i.currentSales, 0);
    return {
      count: matched.length,
      overallSales,
      adSpend,
      roas: adSpend > 0 ? adSales / adSpend : 0,
    };
  }, [matrix.items]);

  const handleExportTab = async () => {
    setIsExporting(true);
    try {
      await exportGrowthMatrixWorkbook({
        adRows,
        salesRows,
        monthsAsc,
        globalMonth,
        mode: attributionMode,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const showOverallSalesCols = salesRows.length > 0 && dimension !== 'CAMPAIGN_NAME';

  const cols: TableColumn<GrowthMatrixItem>[] = [
    {
      key: 'name',
      header: 'Entity',
      sortValue: (r) => r.name,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[230px] truncate" title={r.name}>
            {r.name}
          </div>
          {r.subLabel && <div className="text-[10.5px] text-slate-500 truncate max-w-[230px]">{r.subLabel}</div>}
        </div>
      ),
      exportValue: (r) => r.name,
      excelFormat: 'text',
    },
    {
      key: 'quadrant',
      header: 'Quadrant',
      sortValue: (r) => r.quadrant,
      renderCell: (r) => (
        <span className="font-semibold" style={{ color: QUADRANT_META[r.quadrant].color }}>
          {r.quadrant}
        </span>
      ),
      exportValue: (r) => r.quadrant,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.impressions ?? 0,
      renderCell: (r) => fmtInt(r.impressions ?? 0),
      exportValue: (r) => r.impressions ?? 0,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.currentSpend,
      renderCell: (r) => fmtCurrency(r.currentSpend),
      exportValue: (r) => r.currentSpend,
      excelFormat: 'currency',
    },
    {
      key: 'curSales',
      header: `Ad GMV`,
      align: 'right',
      sortValue: (r) => r.currentSales,
      renderCell: (r) => fmtCurrency(r.currentSales),
      exportValue: (r) => r.currentSales,
      excelFormat: 'currency',
    },
    ...(showOverallSalesCols
      ? [
          {
            key: 'overallSales',
            header: 'Overall Sales',
            align: 'right' as const,
            sortValue: (r: GrowthMatrixItem) => r.overallSales ?? 0,
            renderCell: (r: GrowthMatrixItem) => (
              <span className="font-semibold text-slate-900">{fmtCurrency(r.overallSales ?? 0)}</span>
            ),
            exportValue: (r: GrowthMatrixItem) => r.overallSales ?? 0,
            excelFormat: 'currency' as const,
          },
        ]
      : []),
    {
      key: 'roas',
      header: 'ROAS',
      align: 'right',
      sortValue: (r) => r.roas,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.roas)}x</span>,
      exportValue: (r) => r.roas,
      excelFormat: 'decimal2',
    },
    {
      key: 'cpcCpm',
      header: 'CPC / CPM',
      align: 'right',
      sortValue: (r) =>
        resolveCpcOrCpm({
          clicks: r.clicks ?? 0,
          impressions: r.impressions ?? 0,
          adSpend: r.currentSpend,
          cpc: r.cpc,
          cpm: r.cpm,
        }).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm({
          clicks: r.clicks ?? 0,
          impressions: r.impressions ?? 0,
          adSpend: r.currentSpend,
          cpc: r.cpc,
          cpm: r.cpm,
        });
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) =>
        resolveCpcOrCpm({
          clicks: r.clicks ?? 0,
          impressions: r.impressions ?? 0,
          adSpend: r.currentSpend,
          cpc: r.cpc,
          cpm: r.cpm,
        }).value,
      excelFormat: 'currency',
    },
    {
      key: 'rank',
      header: 'Avg Rank',
      align: 'right',
      sortValue: (r) => r.avgRank,
      renderCell: (r) => fmtRank(r.avgRank),
      exportValue: (r) => r.avgRank,
      excelFormat: 'rank1',
    },
    {
      key: 'prevSales',
      header: 'Prior GMV',
      align: 'right',
      sortValue: (r) => r.previousSales,
      renderCell: (r) => fmtCurrency(r.previousSales),
      exportValue: (r) => r.previousSales,
      excelFormat: 'currency',
    },
    {
      key: 'growth',
      header: 'Growth%',
      align: 'right',
      sortValue: (r) => r.salesGrowthPct,
      renderCell: (r) => (
        <span className={r.salesGrowthPct >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
          {fmtSignedPct(r.salesGrowthPct)}
        </span>
      ),
      exportValue: (r) => r.salesGrowthPct,
      excelFormat: 'pct',
    },
    ...(showOverallSalesCols
      ? [
          {
            key: 'tacos',
            header: 'TACOS%',
            align: 'right' as const,
            sortValue: (r: GrowthMatrixItem) => r.tacos ?? 0,
            renderCell: (r: GrowthMatrixItem) => fmtPct(r.tacos ?? 0),
            exportValue: (r: GrowthMatrixItem) => r.tacos ?? 0,
            excelFormat: 'pct' as const,
          },
          {
            key: 'diagnostic',
            header: 'Overall vs Ads Signal',
            sortValue: (r: GrowthMatrixItem) => (r.isStrongOverallWeakAds ? 1 : 0),
            renderCell: (r: GrowthMatrixItem) =>
              r.isStrongOverallWeakAds ? (
                <span className="px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded">
                  {r.diagnosticNote}
                </span>
              ) : (
                <span className="text-[11px] text-slate-600">{r.diagnosticNote || '—'}</span>
              ),
            exportValue: (r: GrowthMatrixItem) => r.diagnosticNote || '',
            excelFormat: 'text' as const,
          },
        ]
      : []),
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.orders,
      renderCell: (r) => fmtInt(r.orders),
      exportValue: (r) => r.orders,
      excelFormat: 'int',
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Growth Matrix Portfolio</h2>
          <p className="text-xs text-slate-500">
            Quadrant classification benchmarking Ad GMV growth against ROAS efficiency and Overall vs. Ads gaps
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export Growth Matrix (.xlsx)'}
        </button>
      </div>

      {/* Controls bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-semibold text-slate-500 mr-1">Analyze by:</span>
          {(
            [
              { id: 'PRODUCT_CATEGORY', label: 'Product Category' },
              { id: 'PRODUCT_SUBTYPE', label: 'Product Type' },
              { id: 'PRODUCT_NAME', label: 'Products' },
              { id: 'CAMPAIGN_NAME', label: 'Campaigns' },
              { id: 'L1_CATEGORY', label: 'L1 Category' },
              { id: 'L2_CATEGORY', label: 'L2 Category' },
              { id: 'CITY', label: 'Cities' },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                setDimension(d.id);
                if (d.id === 'CAMPAIGN_NAME' && quadrantFilter === 'STRONG_OVERALL_WEAK_ADS') {
                  setQuadrantFilter('ALL');
                }
              }}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                dimension === d.id
                  ? 'bg-[#1D4ED8] text-white shadow-xs'
                  : 'bg-blue-50/70 text-[#1E3A8A] border border-blue-200/80 hover:bg-blue-100/70'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setQuadrantFilter('ALL')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
              quadrantFilter === 'ALL'
                ? 'bg-[#1E3A8A] text-white'
                : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0]'
            }`}
          >
            All ({matrix.items.length})
          </button>
          {(['Stars', 'Cash Cows', 'Question Marks', 'Dogs / Watchlist'] as const).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuadrantFilter(q)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                quadrantFilter === q
                  ? 'bg-[#1E3A8A] text-white'
                  : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0]'
              }`}
            >
              {q} ({quadrantStats[q].count})
            </button>
          ))}
          {showOverallSalesCols && (
            <button
              type="button"
              onClick={() =>
                setQuadrantFilter(
                  quadrantFilter === 'STRONG_OVERALL_WEAK_ADS' ? 'ALL' : 'STRONG_OVERALL_WEAK_ADS'
                )
              }
              className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer flex items-center gap-1 ${
                quadrantFilter === 'STRONG_OVERALL_WEAK_ADS'
                  ? 'bg-amber-600 text-white'
                  : 'bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Strong Overall · Weak Ads ({strongOverallWeakAdsSummary.count})</span>
            </button>
          )}
        </div>
      </div>

      {/* Quadrant Summary Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#1E3A8A]">
              Growth vs. Efficiency Quadrants ({matrix.currentPeriodLabel} vs. {matrix.previousPeriodLabel})
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Benchmarked at {matrix.growthThresholdPct.toFixed(1)}% Ad GMV growth and {matrix.roasThreshold.toFixed(2)}x ROAS.
              {showOverallSalesCols &&
                ` Overall Sales median: ${fmtCurrency(matrix.overallSalesThreshold)}.`}
            </p>
          </div>
          {quadrantFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setQuadrantFilter('ALL')}
              className="px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
            >
              Show All Items
            </button>
          )}
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 ${showOverallSalesCols ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-3`}>
          {(['Stars', 'Cash Cows', 'Question Marks', 'Dogs / Watchlist'] as const).map((q) => {
            const meta = QUADRANT_META[q];
            const st = quadrantStats[q];
            const isSelected = quadrantFilter === q;
            return (
              <button
                key={q}
                type="button"
                onClick={() => setQuadrantFilter(isSelected ? 'ALL' : q)}
                className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#1D4ED8] bg-blue-50/70 ring-1 ring-[#1D4ED8]'
                    : `${meta.border} ${meta.bg} hover:border-[#1D4ED8]/60`
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold" style={{ color: meta.color }}>
                    {q}
                  </span>
                  <span className="text-xs font-bold text-slate-800 tabular-nums">
                    {fmtInt(st.count)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{meta.desc}</div>
                <div className="mt-2.5 pt-2 border-t border-slate-200/70 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div>
                    <div className="text-slate-500">Ad GMV</div>
                    <div className="font-semibold text-slate-900">{fmtCurrency(st.sales)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Spend · ROAS</div>
                    <div className="font-semibold text-slate-900">
                      {fmtCurrency(st.spend)} · {fmtDecimal2(st.roas)}x
                    </div>
                  </div>
                </div>
              </button>
            );
          })}

          {showOverallSalesCols && (
            <button
              type="button"
              onClick={() =>
                setQuadrantFilter(
                  quadrantFilter === 'STRONG_OVERALL_WEAK_ADS' ? 'ALL' : 'STRONG_OVERALL_WEAK_ADS'
                )
              }
              className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                quadrantFilter === 'STRONG_OVERALL_WEAK_ADS'
                  ? 'border-amber-600 bg-amber-50 ring-1 ring-amber-600'
                  : 'border-amber-200 bg-amber-50/50 hover:border-amber-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800">Strong Overall · Weak Ads</span>
                <span className="text-xs font-bold text-amber-900 tabular-nums">
                  {fmtInt(strongOverallWeakAdsSummary.count)}
                </span>
              </div>
              <div className="text-[11px] text-amber-700 mt-0.5">
                Above-median Overall Sales · Low ROAS
              </div>
              <div className="mt-2.5 pt-2 border-t border-amber-200/70 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                <div>
                  <div className="text-amber-700">Overall Sales</div>
                  <div className="font-semibold text-slate-900">
                    {fmtCurrency(strongOverallWeakAdsSummary.overallSales)}
                  </div>
                </div>
                <div>
                  <div className="text-amber-700">Spend · ROAS</div>
                  <div className="font-semibold text-slate-900">
                    {fmtCurrency(strongOverallWeakAdsSummary.adSpend)} · {fmtDecimal2(strongOverallWeakAdsSummary.roas)}x
                  </div>
                </div>
              </div>
            </button>
          )}
        </div>
      </div>

      <DataTable
        title="Growth Matrix Classification Table"
        subtitle={
          showOverallSalesCols
            ? 'Includes current-period Overall Sales, TACOS %, and Strong Overall · Weak Ads opportunity flags'
            : 'Ad-only metrics (Overall Sales cannot be backtracked to Campaigns)'
        }
        data={displayedItems}
        columns={cols}
        searchPlaceholder="Filter entity or signal..."
        searchFilter={(r, q) =>
          r.name.toLowerCase().includes(q) ||
          (r.subLabel || '').toLowerCase().includes(q) ||
          (r.diagnosticNote || '').toLowerCase().includes(q)
        }
        defaultSortKey={showOverallSalesCols ? 'overallSales' : 'curSales'}
        exportFileName="Instamart_Growth_Matrix"
      />
    </div>
  );
};
