import React, { useMemo, useState } from 'react';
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
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank, fmtSignedPct, resolveCpcOrCpm } from '@/src/utils/formatters';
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
  const [selectedDimension, setSelectedDimension] = useState<AdDimensionKey>('CAMPAIGN_NAME');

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
      key: 'spend',
      header: 'Ad Spend',
      align: 'right',
      sortValue: (r) => r.kpis.adSpend,
      renderCell: (r) => fmtCurrency(r.kpis.adSpend),
      exportValue: (r) => r.kpis.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'spendMom',
      header: 'Spend MoM %',
      align: 'right',
      sortValue: (r) => r.spendMomPct,
      renderCell: (r) => (
        <span className={r.spendMomPct !== null && r.spendMomPct > 0 ? 'text-slate-900' : 'text-slate-600'}>
          {fmtSignedPct(r.spendMomPct)}
        </span>
      ),
      exportValue: (r) => r.spendMomPct,
      excelFormat: 'pct',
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
      key: 'adSalesMom',
      header: 'Ad GMV MoM %',
      align: 'right',
      sortValue: (r) => r.adSalesMomPct,
      renderCell: (r) => (
        <span
          className={`font-semibold ${
            r.adSalesMomPct === null
              ? 'text-slate-400'
              : r.adSalesMomPct >= 0
              ? 'text-emerald-700'
              : 'text-rose-700'
          }`}
        >
          {fmtSignedPct(r.adSalesMomPct)}
        </span>
      ),
      exportValue: (r) => r.adSalesMomPct,
      excelFormat: 'pct',
    },
    {
      key: 'overallSales',
      header: 'Overall Sales',
      align: 'right',
      sortValue: (r) => r.kpis.overallSales,
      renderCell: (r) => fmtCurrency(r.kpis.overallSales),
      exportValue: (r) => r.kpis.overallSales,
      excelFormat: 'currency',
    },
    {
      key: 'roas',
      header: 'Ad ROAS',
      align: 'right',
      sortValue: (r) => r.kpis.adRoas,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.kpis.adRoas)}x</span>,
      exportValue: (r) => r.kpis.adRoas,
      excelFormat: 'decimal2',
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
    {
      key: 'acos',
      header: 'ACOS %',
      align: 'right',
      sortValue: (r) => r.kpis.acos,
      renderCell: (r) => fmtPct(r.kpis.acos),
      exportValue: (r) => r.kpis.acos,
      excelFormat: 'pct',
    },
    {
      key: 'tacos',
      header: 'TACOS %',
      align: 'right',
      sortValue: (r) => r.kpis.tacos,
      renderCell: (r) => fmtPct(r.kpis.tacos),
      exportValue: (r) => r.kpis.tacos,
      excelFormat: 'pct',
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
  ];

  const dimCols: TableColumn<DimensionSummaryRow>[] = [
    {
      key: 'dim',
      header: DIMENSION_OPTIONS.find((d) => d.key === selectedDimension)?.label || 'Dimension',
      sortValue: (r) => r.dimensionValue,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[280px] truncate" title={r.dimensionValue}>
            {r.dimensionValue}
          </div>
          {r.secondaryLabel && <div className="text-[11px] text-slate-500">{r.secondaryLabel}</div>}
        </div>
      ),
      exportValue: (r) => r.dimensionValue,
      excelFormat: 'text',
    },
    {
      key: 'spend',
      header: 'Ad Spend',
      align: 'right',
      sortValue: (r) => r.kpis.adSpend,
      renderCell: (r) => fmtCurrency(r.kpis.adSpend),
      exportValue: (r) => r.kpis.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'spendMom',
      header: 'Spend MoM %',
      align: 'right',
      sortValue: (r) => r.momSpendPct,
      renderCell: (r) => fmtSignedPct(r.momSpendPct),
      exportValue: (r) => r.momSpendPct,
      excelFormat: 'pct',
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
      key: 'salesMom',
      header: 'Ad GMV MoM %',
      align: 'right',
      sortValue: (r) => r.momSalesPct,
      renderCell: (r) => (
        <span
          className={`font-semibold ${
            r.momSalesPct === null
              ? 'text-slate-400'
              : r.momSalesPct >= 0
              ? 'text-emerald-700'
              : 'text-rose-700'
          }`}
        >
          {fmtSignedPct(r.momSalesPct)}
        </span>
      ),
      exportValue: (r) => r.momSalesPct,
      excelFormat: 'pct',
    },
    {
      key: 'tacos',
      header: 'TACOS %',
      align: 'right',
      sortValue: (r) => r.kpis.tacos,
      renderCell: (r) => fmtPct(r.kpis.tacos),
      exportValue: (r) => r.kpis.tacos,
      excelFormat: 'pct',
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
              ? 'text-emerald-700'
              : 'text-rose-700'
          }
        >
          {r.momRoasDelta === null ? '—' : `${r.momRoasDelta > 0 ? '+' : ''}${r.momRoasDelta.toFixed(2)}`}
        </span>
      ),
      exportValue: (r) => r.momRoasDelta,
      excelFormat: 'decimal2',
    },
    {
      key: 'acos',
      header: 'ACOS %',
      align: 'right',
      sortValue: (r) => r.kpis.acos,
      renderCell: (r) => fmtPct(r.kpis.acos),
      exportValue: (r) => r.kpis.acos,
      excelFormat: 'pct',
    },
    {
      key: 'ctr',
      header: 'CTR %',
      align: 'right',
      sortValue: (r) => r.kpis.ctr,
      renderCell: (r) => fmtPct(r.kpis.ctr),
      exportValue: (r) => r.kpis.ctr,
      excelFormat: 'pct',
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
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.kpis.adOrders,
      renderCell: (r) => fmtInt(r.kpis.adOrders),
      exportValue: (r) => r.kpis.adOrders,
      excelFormat: 'int',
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
  ];

  const focusLabel =
    monthsAsc.find((m) => m.yearMonth === activeFocusYm)?.sequenceLabel || activeFocusYm || 'All';
  const priorLabel =
    monthsAsc.find((m) => m.yearMonth === priorYm)?.sequenceLabel || priorYm || 'None';
  const exactAdjacent = activeFocusYm ? isAdjacentCalendarMonth(activeFocusYm, priorYm) : false;

  return (
    <div className="flex flex-col gap-5">
      <DataTable
        title="Chronological Month-over-Month Trajectory"
        subtitle="Calendar-ordered monthly performance (sorted by year and month) with MoM deltas"
        data={monthlySummary}
        columns={monthlyCols}
        defaultSortKey="month"
        defaultSortDir="asc"
        exportFileName="Instamart_Monthly_MoM"
      />

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] rounded-lg px-4 py-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-semibold text-slate-500 mr-1">Dimension Breakdown:</span>
          {DIMENSION_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setSelectedDimension(opt.key)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDimension === opt.key
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0] hover:text-[#1E3A8A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate-600">
          Comparing <span className="font-semibold text-[#1E3A8A]">{focusLabel}</span>
          {priorYm ? (
            <>
              {' '}
              vs. <span className="font-semibold text-slate-800">{priorLabel}</span>
              {!exactAdjacent && ' (nearest prior month in dataset)'}
            </>
          ) : (
            ' (upload 2+ months for MoM comparison)'
          )}
        </div>
      </div>

      <DataTable
        title={`${DIMENSION_OPTIONS.find((d) => d.key === selectedDimension)?.label} MoM Performance`}
        subtitle="Includes MoM Spend %, GMV %, and ROAS Δ against the prior period"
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
