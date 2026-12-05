import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  AdRow,
  AttributionMode,
  DimensionSummaryRow,
  MonthDescriptor,
  MonthlySummaryRow,
  SalesRow,
} from '@/src/types/instamart';
import {
  type AdDimensionKey,
  buildDimensionSummary,
  buildMonthlySummaryRows,
  getPriorRawMonth,
  isAdjacentCalendarMonth,
} from '@/src/analytics/analytics';
import { exportMomWorkbook } from '@/src/utils/excelExport';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank, resolveCpcOrCpm } from '@/src/utils/formatters';
import { DataTable, type TableColumn } from '@/src/components/DataTable';

interface MomAnalyticsTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
}

const DIMENSION_OPTIONS: Array<{ key: AdDimensionKey; label: string }> = [
  { key: 'PRODUCT_CATEGORY', label: 'Product Category' },
  { key: 'PRODUCT_SUBTYPE', label: 'Product Type' },
  { key: 'PRODUCT_NAME', label: 'Product / SKU' },
  { key: 'CAMPAIGN_NAME', label: 'Campaign' },
  { key: 'Ad Type Combined', label: 'Ad Property / Match Type' },
  { key: 'L1_CATEGORY', label: 'L1 Category' },
  { key: 'L2_CATEGORY', label: 'L2 Category' },
  { key: 'CITY', label: 'City' },
];

export const MomAnalyticsTab: React.FC<MomAnalyticsTabProps> = ({
  adRows,
  salesRows,
  monthsAsc,
  globalMonth,
  attributionMode,
}) => {
  const [selectedDimension, setSelectedDimension] = useState<AdDimensionKey>('PRODUCT_CATEGORY');
  const [isExporting, setIsExporting] = useState(false);

  const activeFocusYm = useMemo(() => {
    if (globalMonth !== 'ALL') return globalMonth;
    return monthsAsc.length > 0 ? monthsAsc[monthsAsc.length - 1].yearMonth : null;
  }, [globalMonth, monthsAsc]);

  const priorYm = useMemo(
    () => (activeFocusYm ? getPriorRawMonth(activeFocusYm, monthsAsc) : null),
    [activeFocusYm, monthsAsc]
  );

  const monthlySummary = useMemo(
    () => buildMonthlySummaryRows(adRows, salesRows, monthsAsc, attributionMode),
    [adRows, salesRows, monthsAsc, attributionMode]
  );

  const dimensionRows = useMemo(() => {
    const curAds = activeFocusYm ? adRows.filter((r) => r.YearMonth === activeFocusYm) : adRows;
    const curSales = activeFocusYm ? salesRows.filter((s) => s.YearMonth === activeFocusYm) : salesRows;
    const pAds = priorYm ? adRows.filter((r) => r.YearMonth === priorYm) : [];
    const pSales = priorYm ? salesRows.filter((s) => s.YearMonth === priorYm) : [];
    return buildDimensionSummary(curAds, curSales, selectedDimension, attributionMode, pAds, pSales);
  }, [adRows, salesRows, activeFocusYm, priorYm, selectedDimension, attributionMode]);

  const handleExportTab = async () => {
    setIsExporting(true);
    try {
      await exportMomWorkbook({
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

  const monthlyCols: TableColumn<MonthlySummaryRow>[] = [
    {
      key: 'month',
      header: 'Month',
      sortValue: (r) => r.yearMonth,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{r.sequenceLabel}</span>,
      exportValue: (r) => r.sequenceLabel,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.kpis.impressions,
      renderCell: (r) => fmtInt(r.kpis.impressions),
      exportValue: (r) => r.kpis.impressions,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.kpis.adSpend,
      renderCell: (r) => fmtCurrency(r.kpis.adSpend),
      exportValue: (r) => r.kpis.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'adSales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.kpis.adSales,
      renderCell: (r) => fmtCurrency(r.kpis.adSales),
      exportValue: (r) => r.kpis.adSales,
      excelFormat: 'currency',
    },
    {
      key: 'overallSales',
      header: 'Overall Sales',
      align: 'right',
      sortValue: (r) => r.kpis.overallSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.kpis.overallSales)}</span>,
      exportValue: (r) => r.kpis.overallSales,
      excelFormat: 'currency',
    },
    {
      key: 'roas',
      header: 'ROAS',
      align: 'right',
      sortValue: (r) => r.kpis.adRoas,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.kpis.adRoas)}x</span>,
      exportValue: (r) => r.kpis.adRoas,
      excelFormat: 'decimal2',
    },
    {
      key: 'cpcCpm',
      header: 'CPC / CPM',
      align: 'right',
      sortValue: (r) => resolveCpcOrCpm(r.kpis).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm(r.kpis);
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) => resolveCpcOrCpm(r.kpis).value,
      excelFormat: 'currency',
    },
    {
      key: 'rank',
      header: 'Avg Rank',
      align: 'right',
      sortValue: (r) => r.kpis.avgAdRank,
      renderCell: (r) => fmtRank(r.kpis.avgAdRank),
      exportValue: (r) => r.kpis.avgAdRank,
      excelFormat: 'rank1',
    },
    {
      key: 'clicks',
      header: 'Clicks',
      align: 'right',
      sortValue: (r) => r.kpis.clicks,
      renderCell: (r) => fmtInt(r.kpis.clicks),
      exportValue: (r) => r.kpis.clicks,
      excelFormat: 'int',
    },
    {
      key: 'ctr',
      header: 'CTR%',
      align: 'right',
      sortValue: (r) => r.kpis.ctr,
      renderCell: (r) => fmtPct(r.kpis.ctr),
      exportValue: (r) => r.kpis.ctr,
      excelFormat: 'pct',
    },
    {
      key: 'acos',
      header: 'ACOS%',
      align: 'right',
      sortValue: (r) => r.kpis.acos,
      renderCell: (r) => fmtPct(r.kpis.acos),
      exportValue: (r) => r.kpis.acos,
      excelFormat: 'pct',
    },
    {
      key: 'tacos',
      header: 'TACOS%',
      align: 'right',
      sortValue: (r) => r.kpis.tacos,
      renderCell: (r) => fmtPct(r.kpis.tacos),
      exportValue: (r) => r.kpis.tacos,
      excelFormat: 'pct',
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.kpis.adOrders,
      renderCell: (r) => fmtInt(r.kpis.adOrders),
      exportValue: (r) => r.kpis.adOrders,
      excelFormat: 'int',
    },
    {
      key: 'roasMom',
      header: 'ROAS Δ',
      align: 'right',
      sortValue: (r) => r.roasMomDelta,
      renderCell: (r) => (
        <span
          className={
            r.roasMomDelta === null
              ? 'text-slate-400'
              : r.roasMomDelta >= 0
              ? 'text-emerald-700 font-semibold'
              : 'text-rose-700 font-semibold'
          }
        >
          {r.roasMomDelta === null ? '—' : `${r.roasMomDelta > 0 ? '+' : ''}${r.roasMomDelta.toFixed(2)}`}
        </span>
      ),
      exportValue: (r) => r.roasMomDelta,
      excelFormat: 'decimal2',
    },
  ];

  const supportsOverallSales =
    selectedDimension !== 'CAMPAIGN_NAME' && selectedDimension !== 'Ad Type Combined';

  const dimCols: TableColumn<DimensionSummaryRow>[] = [
    {
      key: 'dim',
      header: DIMENSION_OPTIONS.find((d) => d.key === selectedDimension)?.label || 'Dimension',
      sortValue: (r) => r.dimensionValue,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[240px] truncate" title={r.dimensionValue}>
            {r.dimensionValue}
          </div>
          {r.secondaryLabel && <div className="text-[10.5px] text-slate-500">{r.secondaryLabel}</div>}
        </div>
      ),
      exportValue: (r) => r.dimensionValue,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.kpis.impressions,
      renderCell: (r) => fmtInt(r.kpis.impressions),
      exportValue: (r) => r.kpis.impressions,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.kpis.adSpend,
      renderCell: (r) => fmtCurrency(r.kpis.adSpend),
      exportValue: (r) => r.kpis.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'adSales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.kpis.adSales,
      renderCell: (r) => fmtCurrency(r.kpis.adSales),
      exportValue: (r) => r.kpis.adSales,
      excelFormat: 'currency',
    },
    ...(supportsOverallSales
      ? [
          {
            key: 'overallSales',
            header: 'Overall Sales',
            align: 'right' as const,
            sortValue: (r: DimensionSummaryRow) => r.kpis.overallSales,
            renderCell: (r: DimensionSummaryRow) => (
              <span className="font-semibold text-slate-900">{fmtCurrency(r.kpis.overallSales)}</span>
            ),
            exportValue: (r: DimensionSummaryRow) => r.kpis.overallSales,
            excelFormat: 'currency' as const,
          },
        ]
      : []),
    {
      key: 'roas',
      header: 'ROAS',
      align: 'right',
      sortValue: (r) => r.kpis.adRoas,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.kpis.adRoas)}x</span>,
      exportValue: (r) => r.kpis.adRoas,
      excelFormat: 'decimal2',
    },
    {
      key: 'cpcCpm',
      header: 'CPC / CPM',
      align: 'right',
      sortValue: (r) => resolveCpcOrCpm(r.kpis).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm(r.kpis);
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) => resolveCpcOrCpm(r.kpis).value,
      excelFormat: 'currency',
    },
    {
      key: 'rank',
      header: 'Avg Rank',
      align: 'right',
      sortValue: (r) => r.kpis.avgAdRank,
      renderCell: (r) => fmtRank(r.kpis.avgAdRank),
      exportValue: (r) => r.kpis.avgAdRank,
      excelFormat: 'rank1',
    },
    {
      key: 'clicks',
      header: 'Clicks',
      align: 'right',
      sortValue: (r) => r.kpis.clicks,
      renderCell: (r) => fmtInt(r.kpis.clicks),
      exportValue: (r) => r.kpis.clicks,
      excelFormat: 'int',
    },
    {
      key: 'ctr',
      header: 'CTR%',
      align: 'right',
      sortValue: (r) => r.kpis.ctr,
      renderCell: (r) => fmtPct(r.kpis.ctr),
      exportValue: (r) => r.kpis.ctr,
      excelFormat: 'pct',
    },
    {
      key: 'acos',
      header: 'ACOS%',
      align: 'right',
      sortValue: (r) => r.kpis.acos,
      renderCell: (r) => fmtPct(r.kpis.acos),
      exportValue: (r) => r.kpis.acos,
      excelFormat: 'pct',
    },
    ...(supportsOverallSales
      ? [
          {
            key: 'tacos',
            header: 'TACOS%',
            align: 'right' as const,
            sortValue: (r: DimensionSummaryRow) => r.kpis.tacos,
            renderCell: (r: DimensionSummaryRow) => fmtPct(r.kpis.tacos),
            exportValue: (r: DimensionSummaryRow) => r.kpis.tacos,
            excelFormat: 'pct' as const,
          },
        ]
      : []),
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.kpis.adOrders,
      renderCell: (r) => fmtInt(r.kpis.adOrders),
      exportValue: (r) => r.kpis.adOrders,
      excelFormat: 'int',
    },
    {
      key: 'roasDelta',
      header: 'ROAS Δ',
      align: 'right',
      sortValue: (r) => r.momRoasDelta,
      renderCell: (r) => (
        <span
          className={
            r.momRoasDelta === null
              ? 'text-slate-400'
              : r.momRoasDelta >= 0
              ? 'text-emerald-700 font-semibold'
              : 'text-rose-700 font-semibold'
          }
        >
          {r.momRoasDelta === null ? '—' : `${r.momRoasDelta > 0 ? '+' : ''}${r.momRoasDelta.toFixed(2)}`}
        </span>
      ),
      exportValue: (r) => r.momRoasDelta,
      excelFormat: 'decimal2',
    },
  ];

  const focusLabel =
    monthsAsc.find((m) => m.yearMonth === activeFocusYm)?.sequenceLabel || activeFocusYm || 'All';
  const priorLabel =
    monthsAsc.find((m) => m.yearMonth === priorYm)?.sequenceLabel || priorYm || 'None';
  const exactAdjacent = activeFocusYm ? isAdjacentCalendarMonth(activeFocusYm, priorYm) : false;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Month-over-Month Analytics</h2>
          <p className="text-xs text-slate-500">
            Calendar-ordered monthly trajectory and dimension comparison across uploaded months
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export MoM Analytics (.xlsx)'}
        </button>
      </div>

      <DataTable
        title="Chronological Month-over-Month Trajectory"
        subtitle="Compact metrics starting with Impressions, Spend, Ad GMV, Overall Sales, ROAS, CPC / CPM & Avg Rank"
        data={monthlySummary}
        columns={monthlyCols}
        defaultSortKey="month"
        defaultSortDir="asc"
        exportFileName="Instamart_Monthly_MoM"
      />

      {/* Light-tinted shadowed Dimension Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-blue-50/80 via-sky-50/70 to-white border border-blue-200/80 rounded-xl px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-[#1E3A8A] mr-1">Dimension Tabs:</span>
          {DIMENSION_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setSelectedDimension(opt.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDimension === opt.key
                  ? 'bg-[#1D4ED8] text-white shadow-sm ring-1 ring-[#1D4ED8]'
                  : 'bg-white text-[#1E3A8A] border border-blue-200/90 shadow-xs hover:bg-blue-50 hover:border-blue-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate-600 bg-white/90 px-2.5 py-1 rounded-md border border-blue-100">
          Comparing <span className="font-semibold text-[#1E3A8A]">{focusLabel}</span>
          {priorYm ? (
            <>
              {' '}
              vs. <span className="font-semibold text-slate-800">{priorLabel}</span>
              {!exactAdjacent && ' (nearest prior month)'}
            </>
          ) : (
            ' (upload 2+ months to compare)'
          )}
        </div>
      </div>

      <DataTable
        title={`${DIMENSION_OPTIONS.find((d) => d.key === selectedDimension)?.label} MoM Performance`}
        subtitle={
          supportsOverallSales
            ? 'Metrics ordered: Impr, Spend, Ad GMV, Overall Sales, ROAS, CPC / CPM, Avg Rank & efficiency breakdown'
            : 'Ad-only metrics (Impr, Spend, Ad GMV, ROAS, CPC / CPM, Avg Rank) — Overall Sales cannot be backtracked to Campaigns or Ad Properties'
        }
        data={dimensionRows}
        columns={dimCols}
        searchPlaceholder="Filter dimension..."
        searchFilter={(r, q) => r.dimensionValue.toLowerCase().includes(q)}
        defaultSortKey="adSales"
        exportFileName={`Instamart_MoM_${selectedDimension}`}
      />
    </div>
  );
};
