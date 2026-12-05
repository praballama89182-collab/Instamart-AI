import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  AdRow,
  AttributionMode,
  DimensionSummaryRow,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import {
  buildDailySeries,
  buildDimensionSummary,
  computeKpiMetrics,
  filterAdRows,
  filterSalesRows,
  getPriorRawMonth,
} from '@/src/analytics/analytics';
import { exportOverviewWorkbook } from '@/src/utils/excelExport';
import {
  fmtCurrency,
  fmtDecimal2,
  fmtInt,
  fmtPct,
  fmtRank,
  resolveCpcOrCpm,
} from '@/src/utils/formatters';
import { LocalPeriodFilterBar } from '@/src/components/LocalPeriodFilterBar';
import { KpiCardGrid } from '@/src/components/KpiCardGrid';
import { BarTrendChart } from '@/src/components/BarTrendChart';
import { PieChartCard } from '@/src/components/PieChartCard';
import { DataTable, type TableColumn } from '@/src/components/DataTable';

interface OverviewTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  adRows,
  salesRows,
  monthsAsc,
  globalMonth,
  attributionMode,
  onChangeAttributionMode,
}) => {
  const [localMonths, setLocalMonths] = useState<string[]>([globalMonth]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  const dateBounds = useMemo(() => {
    const dates = [...adRows.map((r) => r.Date), ...salesRows.map((s) => s.Date_str)].sort();
    return { min: dates[0] || '', max: dates[dates.length - 1] || '' };
  }, [adRows, salesRows]);

  const filteredAds = useMemo(
    () => filterAdRows(adRows, localMonths, startDate, endDate),
    [adRows, localMonths, startDate, endDate]
  );
  const filteredSales = useMemo(
    () => filterSalesRows(salesRows, localMonths, startDate, endDate),
    [salesRows, localMonths, startDate, endDate]
  );

  const { priorKpis, priorLabel } = useMemo(() => {
    let targetYm: string | null = null;
    if (localMonths.length === 1 && localMonths[0] !== 'ALL') {
      targetYm = localMonths[0];
    } else if (monthsAsc.length >= 2) {
      targetYm = monthsAsc[monthsAsc.length - 1].yearMonth;
    }
    if (!targetYm) return { priorKpis: null, priorLabel: null };

    const priorYm = getPriorRawMonth(targetYm, monthsAsc);
    if (!priorYm) return { priorKpis: null, priorLabel: null };

    const pAds = adRows.filter((r) => r.YearMonth === priorYm);
    const pSales = salesRows.filter((s) => s.YearMonth === priorYm);
    const label = monthsAsc.find((m) => m.yearMonth === priorYm)?.shortLabel || priorYm;
    return {
      priorKpis: computeKpiMetrics(pAds, pSales, attributionMode),
      priorLabel: label,
    };
  }, [adRows, salesRows, localMonths, monthsAsc, attributionMode]);

  const currentKpis = useMemo(
    () => computeKpiMetrics(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const dailySeries = useMemo(
    () => buildDailySeries(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const productCategorySummary = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'PRODUCT_CATEGORY', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const productSubtypeSummary = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'PRODUCT_SUBTYPE', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const citySummary = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'CITY', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const scopeLabel = useMemo(() => {
    if (localMonths.includes('ALL') || localMonths.length === 0) return 'All Months';
    return localMonths
      .map((ym) => monthsAsc.find((m) => m.yearMonth === ym)?.shortLabel || ym)
      .join(', ');
  }, [localMonths, monthsAsc]);

  const handleExportOverview = async () => {
    setIsExporting(true);
    try {
      await exportOverviewWorkbook({
        adRows: filteredAds,
        salesRows: filteredSales,
        monthsAsc,
        mode: attributionMode,
        scopeLabel,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const cityColumns: TableColumn<DimensionSummaryRow>[] = [
    {
      key: 'city',
      header: 'City',
      sortValue: (r) => r.dimensionValue,
      renderCell: (r) => <span className="font-semibold text-slate-900">{r.dimensionValue}</span>,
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
      key: 'organicSales',
      header: 'Organic Sales',
      align: 'right',
      sortValue: (r) => r.kpis.organicSales,
      renderCell: (r) => fmtCurrency(r.kpis.organicSales),
      exportValue: (r) => r.kpis.organicSales,
      excelFormat: 'currency',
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
      header: currentKpis.hasExternalSales ? 'Units' : 'Orders',
      align: 'right',
      sortValue: (r) => r.kpis.totalUnitsSold,
      renderCell: (r) => fmtInt(r.kpis.totalUnitsSold),
      exportValue: (r) => r.kpis.totalUnitsSold,
      excelFormat: 'int',
    },
    {
      key: 'share',
      header: 'Share%',
      align: 'right',
      sortValue: (r) => r.salesSharePct,
      renderCell: (r) => fmtPct(r.salesSharePct),
      exportValue: (r) => r.salesSharePct,
      excelFormat: 'pct',
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Executive Overview</h2>
          <p className="text-xs text-slate-500">
            Portfolio KPIs, daily pacing, category mix &amp; city performance ({scopeLabel})
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportOverview()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export Overview (.xlsx)'}
        </button>
      </div>

      <LocalPeriodFilterBar
        monthsAsc={monthsAsc}
        selectedMonths={localMonths}
        onChangeSelectedMonths={setLocalMonths}
        startDate={startDate}
        endDate={endDate}
        onChangeStartDate={setStartDate}
        onChangeEndDate={setEndDate}
        attributionMode={attributionMode}
        onChangeAttributionMode={onChangeAttributionMode}
        onReset={() => {
          setLocalMonths(['ALL']);
          setStartDate('');
          setEndDate('');
        }}
        minDate={dateBounds.min}
        maxDate={dateBounds.max}
      />

      {!currentKpis.hasExternalSales && (
        <div className="px-4 py-2.5 bg-sky-50/70 border border-sky-200 rounded-lg text-xs text-slate-700">
          Operating in <span className="font-semibold text-[#1E3A8A]">Ad GMV Mode</span> — Overall Sales uses Instamart Ad GMV. Upload an optional Overall Sales report above to unlock true Organic vs. Ad revenue split and TACOS.
        </div>
      )}

      <KpiCardGrid current={currentKpis} previous={priorKpis} priorLabel={priorLabel} />

      <BarTrendChart
        title="Daily Revenue, Ad Spend & 7-Day Moving Average"
        subtitle="Toggle between Revenue/Spend, ROAS/ACOS/TACOS efficiency, and Clicks/Orders volume"
        data={dailySeries.map((d) => ({
          label: d.label,
          subLabel: d.date,
          adSpend: d.adSpend,
          adSales: d.adSales,
          overallSales: d.overallSales,
          roas: d.roas,
          acos: d.acos,
          tacos: d.tacos,
          impressions: d.impressions,
          clicks: d.clicks,
          orders: d.adOrders,
          movingAvgSales: d.movingAvgSales,
        }))}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PieChartCard
          title="Revenue Share by Product Category"
          subtitle="Selfie Sticks vs. Ring Lights (Overall / Ad GMV)"
          slices={productCategorySummary.map((r) => ({
            label: r.dimensionValue,
            value: currentKpis.hasExternalSales ? r.kpis.overallSales : r.kpis.adSales,
          }))}
        />
        <PieChartCard
          title="Revenue Share by Product Sub-Type"
          subtitle="Selfie Stick with Tripod · Ring Light with Stand · Ring Light without Stand"
          slices={productSubtypeSummary.map((r) => ({
            label: r.dimensionValue,
            value: currentKpis.hasExternalSales ? r.kpis.overallSales : r.kpis.adSales,
          }))}
        />
      </div>

      <DataTable
        title="City Performance Breakdown"
        subtitle="Ad Spend, Ad GMV, Overall Sales, Organic Sales, ROAS, and TACOS across delivery cities"
        data={citySummary}
        columns={cityColumns}
        searchPlaceholder="Search city..."
        searchFilter={(r, q) => r.dimensionValue.toLowerCase().includes(q)}
        defaultSortKey="overallSales"
        exportFileName="Instamart_City_Overview"
        pageSize={15}
      />
    </div>
  );
};
