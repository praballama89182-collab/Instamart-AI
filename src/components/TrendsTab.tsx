import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { AdRow, AttributionMode, MonthDescriptor, SalesRow } from '@/src/types/instamart';
import {
  buildDailySeries,
  buildDayOfWeekSeries,
  buildMtdDayComparison,
  buildWeeklySeries,
  filterAdRows,
  filterSalesRows,
} from '@/src/analytics/analytics';
import { exportTrendsWorkbook } from '@/src/utils/excelExport';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank, resolveCpcOrCpm } from '@/src/utils/formatters';
import { LocalPeriodFilterBar } from '@/src/components/LocalPeriodFilterBar';
import { BarTrendChart } from '@/src/components/BarTrendChart';
import { DataTable, type TableColumn } from '@/src/components/DataTable';
import { useVoice } from '@/src/voice/VoiceContext';

type TrendGranularity = 'daily' | 'mtd' | 'weekly' | 'dow';

interface TrendsTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

export const TrendsTab: React.FC<TrendsTabProps> = ({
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
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [isExporting, setIsExporting] = useState(false);
  const { reportTrendHover, subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  React.useEffect(() => {
    if (subViewRequest?.tab === 'trends') {
      const sv = subViewRequest.subView;
      if (sv === 'daily' || sv === 'mtd' || sv === 'weekly' || sv === 'dow') {
        setGranularity(sv);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

  const filteredAds = useMemo(
    () => filterAdRows(adRows, localMonths, startDate, endDate),
    [adRows, localMonths, startDate, endDate]
  );
  const filteredSales = useMemo(
    () => filterSalesRows(salesRows, localMonths, startDate, endDate),
    [salesRows, localMonths, startDate, endDate]
  );

  const daily = useMemo(
    () => buildDailySeries(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const weekly = useMemo(
    () => buildWeeklySeries(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const dow = useMemo(
    () => buildDayOfWeekSeries(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const mtdRows = useMemo(
    () => buildMtdDayComparison(adRows, salesRows, monthsAsc, attributionMode),
    [adRows, salesRows, monthsAsc, attributionMode]
  );

  const handleExportTab = async () => {
    setIsExporting(true);
    try {
      await exportTrendsWorkbook({
        adRows: filteredAds,
        salesRows: filteredSales,
        allAdRows: adRows,
        allSalesRows: salesRows,
        monthsAsc,
        mode: attributionMode,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const chartPoints = useMemo(() => {
    if (granularity === 'weekly') {
      return weekly.map((w) => ({
        label: w.weekKey,
        subLabel: w.weekLabel,
        adSpend: w.adSpend,
        adSales: w.adSales,
        overallSales: w.overallSales,
        roas: w.roas,
        acos: w.acos,
        tacos: w.tacos,
        impressions: w.impressions,
        clicks: w.clicks,
        orders: w.adOrders,
      }));
    }
    if (granularity === 'dow') {
      return dow.map((d) => ({
        label: d.dayName,
        adSpend: d.adSpend,
        adSales: d.adSales,
        overallSales: d.overallSales,
        roas: d.roas,
        acos: d.acos,
        tacos: d.tacos,
        impressions: d.impressions,
        clicks: d.clicks,
        orders: d.adOrders,
      }));
    }
    return daily.map((d) => ({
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
    }));
  }, [granularity, daily, weekly, dow]);

  const dailyCols: TableColumn<(typeof daily)[number]>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.date,
      renderCell: (r) => <span className="font-medium text-slate-900">{r.date}</span>,
      exportValue: (r) => r.date,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.impressions,
      renderCell: (r) => fmtInt(r.impressions),
      exportValue: (r) => r.impressions,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.adSpend,
      renderCell: (r) => fmtCurrency(r.adSpend),
      exportValue: (r) => r.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'adSales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.adSales,
      renderCell: (r) => fmtCurrency(r.adSales),
      exportValue: (r) => r.adSales,
      excelFormat: 'currency',
    },
    {
      key: 'overallSales',
      header: 'Overall Sales',
      align: 'right',
      sortValue: (r) => r.overallSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.overallSales)}</span>,
      exportValue: (r) => r.overallSales,
      excelFormat: 'currency',
    },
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
      sortValue: (r) => resolveCpcOrCpm(r).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm(r);
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) => resolveCpcOrCpm(r).value,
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
      key: 'clicks',
      header: 'Clicks',
      align: 'right',
      sortValue: (r) => r.clicks,
      renderCell: (r) => fmtInt(r.clicks),
      exportValue: (r) => r.clicks,
      excelFormat: 'int',
    },
    {
      key: 'ctr',
      header: 'CTR%',
      align: 'right',
      sortValue: (r) => r.ctr,
      renderCell: (r) => fmtPct(r.ctr),
      exportValue: (r) => r.ctr,
      excelFormat: 'pct',
    },
    {
      key: 'acos',
      header: 'ACOS%',
      align: 'right',
      sortValue: (r) => r.acos,
      renderCell: (r) => fmtPct(r.acos),
      exportValue: (r) => r.acos,
      excelFormat: 'pct',
    },
    {
      key: 'tacos',
      header: 'TACOS%',
      align: 'right',
      sortValue: (r) => r.tacos,
      renderCell: (r) => fmtPct(r.tacos),
      exportValue: (r) => r.tacos,
      excelFormat: 'pct',
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.adOrders,
      renderCell: (r) => fmtInt(r.adOrders),
      exportValue: (r) => r.adOrders,
      excelFormat: 'int',
    },
  ];

  const weeklyCols: TableColumn<(typeof weekly)[number]>[] = [
    {
      key: 'week',
      header: 'ISO Week (Mon–Sun)',
      sortValue: (r) => r.weekKey,
      renderCell: (r) => <span className="font-medium text-slate-900">{r.weekLabel}</span>,
      exportValue: (r) => r.weekLabel,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.impressions,
      renderCell: (r) => fmtInt(r.impressions),
      exportValue: (r) => r.impressions,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.adSpend,
      renderCell: (r) => fmtCurrency(r.adSpend),
      exportValue: (r) => r.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'adSales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.adSales,
      renderCell: (r) => fmtCurrency(r.adSales),
      exportValue: (r) => r.adSales,
      excelFormat: 'currency',
    },
    {
      key: 'overall',
      header: 'Overall Sales',
      align: 'right',
      sortValue: (r) => r.overallSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.overallSales)}</span>,
      exportValue: (r) => r.overallSales,
      excelFormat: 'currency',
    },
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
      sortValue: (r) => resolveCpcOrCpm(r).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm(r);
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) => resolveCpcOrCpm(r).value,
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
      key: 'clicks',
      header: 'Clicks',
      align: 'right',
      sortValue: (r) => r.clicks,
      renderCell: (r) => fmtInt(r.clicks),
      exportValue: (r) => r.clicks,
      excelFormat: 'int',
    },
    {
      key: 'acos',
      header: 'ACOS%',
      align: 'right',
      sortValue: (r) => r.acos,
      renderCell: (r) => fmtPct(r.acos),
      exportValue: (r) => r.acos,
      excelFormat: 'pct',
    },
    {
      key: 'tacos',
      header: 'TACOS%',
      align: 'right',
      sortValue: (r) => r.tacos,
      renderCell: (r) => fmtPct(r.tacos),
      exportValue: (r) => r.tacos,
      excelFormat: 'pct',
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.adOrders,
      renderCell: (r) => fmtInt(r.adOrders),
      exportValue: (r) => r.adOrders,
      excelFormat: 'int',
    },
  ];

  const dowCols: TableColumn<(typeof dow)[number]>[] = [
    {
      key: 'day',
      header: 'Day of Week',
      sortValue: (r) => r.dayIndex,
      renderCell: (r) => <span className="font-semibold text-slate-900">{r.dayName}</span>,
      exportValue: (r) => r.dayName,
      excelFormat: 'text',
    },
    {
      key: 'impr',
      header: 'Impr',
      align: 'right',
      sortValue: (r) => r.impressions,
      renderCell: (r) => fmtInt(r.impressions),
      exportValue: (r) => r.impressions,
      excelFormat: 'int',
    },
    {
      key: 'spend',
      header: 'Spend',
      align: 'right',
      sortValue: (r) => r.adSpend,
      renderCell: (r) => fmtCurrency(r.adSpend),
      exportValue: (r) => r.adSpend,
      excelFormat: 'currency',
    },
    {
      key: 'adSales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.adSales,
      renderCell: (r) => fmtCurrency(r.adSales),
      exportValue: (r) => r.adSales,
      excelFormat: 'currency',
    },
    {
      key: 'overall',
      header: 'Overall Sales',
      align: 'right',
      sortValue: (r) => r.overallSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.overallSales)}</span>,
      exportValue: (r) => r.overallSales,
      excelFormat: 'currency',
    },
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
      sortValue: (r) => resolveCpcOrCpm(r).value,
      renderCell: (r) => {
        const res = resolveCpcOrCpm(r);
        if (res.value === null) return <span className="text-slate-400">—</span>;
        return (
          <span className="inline-flex items-baseline gap-1">
            <span>{fmtCurrency(res.value)}</span>
            <span className="text-[10px] font-semibold text-slate-400">{res.kind}</span>
          </span>
        );
      },
      exportValue: (r) => resolveCpcOrCpm(r).value,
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
      key: 'clicks',
      header: 'Clicks',
      align: 'right',
      sortValue: (r) => r.clicks,
      renderCell: (r) => fmtInt(r.clicks),
      exportValue: (r) => r.clicks,
      excelFormat: 'int',
    },
    {
      key: 'ctr',
      header: 'CTR%',
      align: 'right',
      sortValue: (r) => r.ctr,
      renderCell: (r) => fmtPct(r.ctr),
      exportValue: (r) => r.ctr,
      excelFormat: 'pct',
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (r) => r.adOrders,
      renderCell: (r) => fmtInt(r.adOrders),
      exportValue: (r) => r.adOrders,
      excelFormat: 'int',
    },
  ];

  const mtdCols: TableColumn<(typeof mtdRows)[number]>[] = useMemo(() => {
    const base: TableColumn<(typeof mtdRows)[number]>[] = [
      {
        key: 'day',
        header: 'Day of Month',
        sortValue: (r) => r.day,
        renderCell: (r) => <span className="font-semibold text-slate-900">Day {r.day}</span>,
        exportValue: (r) => r.day,
        excelFormat: 'int',
      },
    ];
    for (const m of monthsAsc) {
      base.push({
        key: `sales_${m.yearMonth}`,
        header: `${m.shortLabel} Sales`,
        align: 'right',
        sortValue: (r) => r.byMonth[m.yearMonth]?.overallSales || 0,
        renderCell: (r) => fmtCurrency(r.byMonth[m.yearMonth]?.overallSales || 0),
        exportValue: (r) => r.byMonth[m.yearMonth]?.overallSales || 0,
        excelFormat: 'currency',
      });
      base.push({
        key: `spend_${m.yearMonth}`,
        header: `${m.shortLabel} Spend`,
        align: 'right',
        sortValue: (r) => r.byMonth[m.yearMonth]?.adSpend || 0,
        renderCell: (r) => fmtCurrency(r.byMonth[m.yearMonth]?.adSpend || 0),
        exportValue: (r) => r.byMonth[m.yearMonth]?.adSpend || 0,
        excelFormat: 'currency',
      });
      base.push({
        key: `roas_${m.yearMonth}`,
        header: `${m.shortLabel} ROAS`,
        align: 'right',
        sortValue: (r) => r.byMonth[m.yearMonth]?.roas || 0,
        renderCell: (r) => `${fmtDecimal2(r.byMonth[m.yearMonth]?.roas || 0)}x`,
        exportValue: (r) => r.byMonth[m.yearMonth]?.roas || 0,
        excelFormat: 'decimal2',
      });
    }
    return base;
  }, [monthsAsc]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Performance Trends &amp; Pacing</h2>
          <p className="text-xs text-slate-500">
            Daily ledger, Day 1–31 MTD cross-month comparison, ISO weekly &amp; Day-of-Week seasonality
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export Trends (.xlsx)'}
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
      />

      {/* Granularity selector */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-lg p-1 shadow-xs">
          {(
            [
              { id: 'daily', label: 'Daily Trend' },
              { id: 'mtd', label: 'Day 1–31 MTD Comparison' },
              { id: 'weekly', label: 'Weekly (Mon–Sun)' },
              { id: 'dow', label: 'Day of Week' },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGranularity(g.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                granularity === g.id
                  ? 'bg-[#1D4ED8] text-white shadow-xs'
                  : 'bg-blue-50/50 text-[#1E3A8A] hover:bg-blue-100/70'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {granularity !== 'mtd' && (
        <BarTrendChart
          title={
            granularity === 'weekly'
              ? 'Weekly Performance Trend (Monday–Sunday)'
              : granularity === 'dow'
              ? 'Day-of-Week Seasonality (Mon–Sun)'
              : 'Daily Performance Trend & Moving Average'
          }
          data={chartPoints}
        />
      )}

      {granularity === 'daily' && (
        <DataTable
          title="Daily Performance Ledger"
          data={daily}
          columns={dailyCols}
          defaultSortKey="date"
          defaultSortDir="asc"
          exportFileName="Instamart_Daily_Trends"
          pageSize={31}
          onRowHover={(r) => {
            if (!r) {
              reportTrendHover(null, null);
              return;
            }
            const summary = `${r.date}: Sales ${fmtCurrency(r.overallSales)} | Spend ${fmtCurrency(r.adSpend)} | ROAS ${fmtDecimal2(r.roas)}x`;
            const speech = `${r.date}: overall sales ${Math.round(r.overallSales)} rupees, ad spend ${Math.round(r.adSpend)} rupees, ROAS ${r.roas.toFixed(2)} times.`;
            reportTrendHover(summary, speech);
          }}
        />
      )}

      {granularity === 'weekly' && (
        <DataTable
          title="Weekly Performance (Monday–Sunday ISO Weeks)"
          data={weekly}
          columns={weeklyCols}
          defaultSortKey="week"
          defaultSortDir="asc"
          exportFileName="Instamart_Weekly_Trends"
          onRowHover={(r) => {
            if (!r) {
              reportTrendHover(null, null);
              return;
            }
            const summary = `${r.weekLabel}: Sales ${fmtCurrency(r.overallSales)} | Spend ${fmtCurrency(r.adSpend)} | ROAS ${fmtDecimal2(r.roas)}x`;
            const speech = `Week ${r.weekLabel}: overall sales ${Math.round(r.overallSales)} rupees, ad spend ${Math.round(r.adSpend)} rupees, ROAS ${r.roas.toFixed(2)} times.`;
            reportTrendHover(summary, speech);
          }}
        />
      )}

      {granularity === 'dow' && (
        <DataTable
          title="Day-of-Week Breakdown"
          data={dow}
          columns={dowCols}
          defaultSortKey="day"
          defaultSortDir="asc"
          exportFileName="Instamart_DayOfWeek_Trends"
          onRowHover={(r) => {
            if (!r) {
              reportTrendHover(null, null);
              return;
            }
            const summary = `${r.dayName}: Sales ${fmtCurrency(r.overallSales)} | Spend ${fmtCurrency(r.adSpend)} | ROAS ${fmtDecimal2(r.roas)}x`;
            const speech = `${r.dayName}: overall sales ${Math.round(r.overallSales)} rupees, ad spend ${Math.round(r.adSpend)} rupees, ROAS ${r.roas.toFixed(2)} times.`;
            reportTrendHover(summary, speech);
          }}
        />
      )}

      {granularity === 'mtd' && (
        <DataTable
          title="Day-of-Month MTD Comparison (Day 1 to Day 31)"
          subtitle="Compare identical calendar day performance across uploaded months"
          data={mtdRows}
          columns={mtdCols}
          defaultSortKey="day"
          defaultSortDir="asc"
          exportFileName="Instamart_MTD_Day_Comparison"
          pageSize={31}
          onRowHover={(r) => {
            if (!r) {
              reportTrendHover(null, null);
              return;
            }
            const monthBits = monthsAsc
              .map((m) => {
                const cell = r.byMonth[m.yearMonth];
                if (!cell) return null;
                return `${m.shortLabel}: ${fmtCurrency(cell.overallSales)} (${fmtDecimal2(cell.roas)}x)`;
              })
              .filter(Boolean)
              .join(' | ');
            const summary = `Day ${r.day}${monthBits ? ` — ${monthBits}` : ''}`;
            const speech = `Day ${r.day}: ${monthsAsc
              .map((m) => {
                const cell = r.byMonth[m.yearMonth];
                if (!cell) return null;
                return `${m.shortLabel} sales ${Math.round(cell.overallSales)} rupees, ROAS ${cell.roas.toFixed(2)} times`;
              })
              .filter(Boolean)
              .join(', ')}.`;
            reportTrendHover(summary, speech);
          }}
        />
      )}
    </div>
  );
};
