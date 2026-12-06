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
  buildDimensionSummary,
  computeKpiMetrics,
  filterAdRows,
  filterSalesRows,
} from '@/src/analytics/analytics';
import {
  buildSalesAreaBreakdown,
  exportProductAnalysisWorkbook,
  type SalesAreaSummaryRow,
} from '@/src/utils/excelExport';
import {
  fmtCurrency,
  fmtDecimal2,
  fmtInt,
  fmtPct,
  fmtRank,
  resolveCpcOrCpm,
} from '@/src/utils/formatters';
import { LocalPeriodFilterBar } from '@/src/components/LocalPeriodFilterBar';
import { PieChartCard } from '@/src/components/PieChartCard';
import { DataTable, type TableColumn } from '@/src/components/DataTable';
import { useVoice } from '@/src/voice/VoiceContext';

type ProductSubView = 'PRODUCT_CATEGORY' | 'PRODUCT_SUBTYPE' | 'PRODUCT_NAME' | 'L2_CATEGORY' | 'AREA';

interface ProductAnalysisTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

export const ProductAnalysisTab: React.FC<ProductAnalysisTabProps> = ({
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
  const [view, setView] = useState<ProductSubView>('PRODUCT_CATEGORY');
  const [isExporting, setIsExporting] = useState(false);
  const { subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  React.useEffect(() => {
    if (subViewRequest?.tab === 'product') {
      const sv = subViewRequest.subView;
      if (
        sv === 'PRODUCT_CATEGORY' ||
        sv === 'PRODUCT_SUBTYPE' ||
        sv === 'PRODUCT_NAME' ||
        sv === 'L2_CATEGORY' ||
        sv === 'AREA'
      ) {
        setView(sv);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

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

  const kpis = useMemo(
    () => computeKpiMetrics(filteredAds, filteredSales, attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );

  const prodCategories = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'PRODUCT_CATEGORY', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const prodSubTypes = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'PRODUCT_SUBTYPE', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const prodSkus = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'PRODUCT_NAME', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const l2Categories = useMemo(
    () => buildDimensionSummary(filteredAds, filteredSales, 'L2_CATEGORY', attributionMode),
    [filteredAds, filteredSales, attributionMode]
  );
  const areaRows = useMemo(() => buildSalesAreaBreakdown(filteredSales), [filteredSales]);

  // SKU metadata (SKU_CODE + Weighted Avg Base MRP)
  const skuMetaMap = useMemo(() => {
    const map = new Map<string, { skuCode: string; mrpSum: number; mrpW: number }>();
    for (const r of filteredAds) {
      const k = r.PRODUCT_NAME.trim().toLowerCase();
      const cur = map.get(k) || { skuCode: r.SKU_CODE || '', mrpSum: 0, mrpW: 0 };
      if (!cur.skuCode && r.SKU_CODE) cur.skuCode = r.SKU_CODE;
      map.set(k, cur);
    }
    for (const s of filteredSales) {
      const k = s.ProductName.trim().toLowerCase();
      const cur = map.get(k) || { skuCode: s.SkuCode || '', mrpSum: 0, mrpW: 0 };
      if (!cur.skuCode && s.SkuCode) cur.skuCode = s.SkuCode;
      if (s.BaseMrp && s.BaseMrp > 0) {
        const w = s._qty > 0 ? s._qty : 1;
        cur.mrpSum += s.BaseMrp * w;
        cur.mrpW += w;
      }
      map.set(k, cur);
    }
    return map;
  }, [filteredAds, filteredSales]);

  const portfolioMrp = useMemo(() => {
    let sum = 0;
    let w = 0;
    for (const s of filteredSales) {
      if (s.BaseMrp && s.BaseMrp > 0) {
        const weight = s._qty > 0 ? s._qty : 1;
        sum += s.BaseMrp * weight;
        w += weight;
      }
    }
    return w > 0 ? sum / w : null;
  }, [filteredSales]);

  const portfolioAsp = kpis.totalUnitsSold > 0 ? kpis.overallSales / kpis.totalUnitsSold : 0;

  const scopeLabel = useMemo(() => {
    if (localMonths.includes('ALL') || localMonths.length === 0) return 'All Months';
    return localMonths
      .map((ym) => monthsAsc.find((m) => m.yearMonth === ym)?.shortLabel || ym)
      .join(', ');
  }, [localMonths, monthsAsc]);

  const handleExportTab = async () => {
    setIsExporting(true);
    try {
      await exportProductAnalysisWorkbook({
        adRows: filteredAds,
        salesRows: filteredSales,
        mode: attributionMode,
        scopeLabel,
      });
    } finally {
      setIsExporting(false);
    }
  };

  const activeDimRows =
    view === 'PRODUCT_CATEGORY'
      ? prodCategories
      : view === 'PRODUCT_SUBTYPE'
      ? prodSubTypes
      : view === 'L2_CATEGORY'
      ? l2Categories
      : prodSkus;

  const viewTitle =
    view === 'PRODUCT_CATEGORY'
      ? 'Product Category'
      : view === 'PRODUCT_SUBTYPE'
      ? 'Product Sub-Type'
      : view === 'L2_CATEGORY'
      ? 'L2 Category'
      : 'Product / SKU';

  const dimCols: TableColumn<DimensionSummaryRow>[] = [
    {
      key: 'name',
      header: viewTitle,
      sortValue: (r) => r.dimensionValue,
      renderCell: (r) => {
        const meta = view === 'PRODUCT_NAME' ? skuMetaMap.get(r.dimensionValue.trim().toLowerCase()) : undefined;
        return (
          <div>
            <div className="font-semibold text-slate-900 max-w-[260px] truncate" title={r.dimensionValue}>
              {r.dimensionValue}
            </div>
            {(r.secondaryLabel || meta?.skuCode) && (
              <div className="text-[10.5px] text-slate-500 truncate max-w-[260px]">
                {[meta?.skuCode ? `SKU ${meta.skuCode}` : '', r.secondaryLabel || ''].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
        );
      },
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
      renderCell: (r) => (
        <span className="font-semibold text-slate-900">{fmtCurrency(r.kpis.overallSales)}</span>
      ),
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
      header: 'Organic',
      align: 'right',
      sortValue: (r) => r.kpis.organicSales,
      renderCell: (r) => fmtCurrency(r.kpis.organicSales),
      exportValue: (r) => r.kpis.organicSales,
      excelFormat: 'currency',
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
      key: 'units',
      header: kpis.hasExternalSales ? 'Units' : 'Orders',
      align: 'right',
      sortValue: (r) => r.kpis.totalUnitsSold,
      renderCell: (r) => fmtInt(r.kpis.totalUnitsSold),
      exportValue: (r) => r.kpis.totalUnitsSold,
      excelFormat: 'int',
    },
    {
      key: 'atcRate',
      header: 'ATC%',
      align: 'right',
      sortValue: (r) => r.kpis.atcRate,
      renderCell: (r) => fmtPct(r.kpis.atcRate),
      exportValue: (r) => r.kpis.atcRate,
      excelFormat: 'pct',
    },
    ...(view === 'PRODUCT_NAME' && kpis.hasExternalSales
      ? [
          {
            key: 'avgMrp',
            header: 'MRP',
            align: 'right' as const,
            sortValue: (r: DimensionSummaryRow) => {
              const meta = skuMetaMap.get(r.dimensionValue.trim().toLowerCase());
              return meta && meta.mrpW > 0 ? meta.mrpSum / meta.mrpW : null;
            },
            renderCell: (r: DimensionSummaryRow) => {
              const meta = skuMetaMap.get(r.dimensionValue.trim().toLowerCase());
              return meta && meta.mrpW > 0 ? fmtCurrency(meta.mrpSum / meta.mrpW) : '—';
            },
            exportValue: (r: DimensionSummaryRow) => {
              const meta = skuMetaMap.get(r.dimensionValue.trim().toLowerCase());
              return meta && meta.mrpW > 0 ? meta.mrpSum / meta.mrpW : null;
            },
            excelFormat: 'currency' as const,
          },
        ]
      : []),
  ];

  const areaCols: TableColumn<SalesAreaSummaryRow>[] = [
    {
      key: 'area',
      header: 'Area / Darkstore',
      sortValue: (r) => r.areaName,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{r.areaName}</div>
          <div className="text-[11px] text-slate-500">Store {r.storeId}</div>
        </div>
      ),
      exportValue: (r) => r.areaName,
      excelFormat: 'text',
    },
    {
      key: 'city',
      header: 'City',
      sortValue: (r) => r.city,
      renderCell: (r) => r.city,
      exportValue: (r) => r.city,
      excelFormat: 'text',
    },
    {
      key: 'skus',
      header: 'Active SKUs',
      align: 'right',
      sortValue: (r) => r.skuCount,
      renderCell: (r) => fmtInt(r.skuCount),
      exportValue: (r) => r.skuCount,
      excelFormat: 'int',
    },
    {
      key: 'units',
      header: 'Units Sold',
      align: 'right',
      sortValue: (r) => r.unitsSold,
      renderCell: (r) => fmtInt(r.unitsSold),
      exportValue: (r) => r.unitsSold,
      excelFormat: 'int',
    },
    {
      key: 'gmv',
      header: 'Overall GMV',
      align: 'right',
      sortValue: (r) => r.gmv,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtCurrency(r.gmv)}</span>,
      exportValue: (r) => r.gmv,
      excelFormat: 'currency',
    },
    {
      key: 'mrp',
      header: 'Avg Base MRP',
      align: 'right',
      sortValue: (r) => r.avgMrp,
      renderCell: (r) => (r.avgMrp !== null ? fmtCurrency(r.avgMrp) : '—'),
      exportValue: (r) => r.avgMrp,
      excelFormat: 'currency',
    },
    {
      key: 'asp',
      header: 'ASP',
      align: 'right',
      sortValue: (r) => r.asp,
      renderCell: (r) => fmtCurrency(r.asp),
      exportValue: (r) => r.asp,
      excelFormat: 'currency',
    },
  ];

  const organicPct = kpis.overallSales > 0 ? (kpis.organicSales / kpis.overallSales) * 100 : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Product &amp; Category Analysis</h2>
          <p className="text-xs text-slate-500">
            Mapped across Ad campaigns and Overall Sales (Selfie Sticks, Ring Lights, Tripod / Stand sub-types &amp; SKUs)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export Product Analysis (.xlsx)'}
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

      {/* Aligned Product KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Active SKUs',
            val: fmtInt(prodSkus.length),
            sub: `${prodCategories.length} categories · ${prodSubTypes.length} sub-types`,
          },
          {
            label: 'Overall Sales',
            val: fmtCurrency(kpis.overallSales),
            sub: kpis.hasExternalSales ? `Organic ${fmtPct(organicPct)}` : 'Ad GMV Baseline',
          },
          {
            label: 'Ad GMV',
            val: fmtCurrency(kpis.adSales),
            sub: `Spend ${fmtCurrency(kpis.adSpend)}`,
          },
          {
            label: 'Blended ROAS',
            val: `${fmtDecimal2(kpis.blendedRoas)}x`,
            sub: `Ad ROAS ${fmtDecimal2(kpis.adRoas)}x`,
          },
          {
            label: 'TACOS %',
            val: fmtPct(kpis.tacos),
            sub: `ACOS ${fmtPct(kpis.acos)}`,
          },
          {
            label: portfolioMrp ? 'Avg Base MRP' : 'Portfolio ASP',
            val: portfolioMrp ? fmtCurrency(portfolioMrp) : fmtCurrency(portfolioAsp),
            sub: `ASP ${fmtCurrency(portfolioAsp)} · ${fmtInt(kpis.totalUnitsSold)} units`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-col justify-start gap-1.5 min-h-[92px]"
          >
            <div className="h-4 flex items-center text-xs font-semibold text-slate-500 truncate">
              {card.label}
            </div>
            <div className="text-lg font-bold text-[#1E3A8A] tabular-nums tracking-tight leading-snug">
              {card.val}
            </div>
            <div className="mt-auto min-h-[16px] text-[11px] text-slate-500 tabular-nums truncate leading-4">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PieChartCard
          title="Revenue Share by Product Category"
          subtitle="Selfie Sticks vs. Ring Lights"
          slices={prodCategories.map((r) => ({
            label: r.dimensionValue,
            value: kpis.hasExternalSales ? r.kpis.overallSales : r.kpis.adSales,
          }))}
        />
        <PieChartCard
          title="Revenue Share by Product Sub-Type"
          subtitle="Selfie Stick with Tripod · Ring Light with Stand · Ring Light without Stand"
          slices={prodSubTypes.map((r) => ({
            label: r.dimensionValue,
            value: kpis.hasExternalSales ? r.kpis.overallSales : r.kpis.adSales,
          }))}
        />
      </div>

      {/* Product Sub-view Selector */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold text-[#1E3A8A]">Product Granularity:</span>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'PRODUCT_CATEGORY', label: `Product Category (${prodCategories.length})` },
              { id: 'PRODUCT_SUBTYPE', label: `Product Type (${prodSubTypes.length})` },
              { id: 'PRODUCT_NAME', label: `All SKUs (${prodSkus.length})` },
              { id: 'L2_CATEGORY', label: `L2 Category (${l2Categories.length})` },
              ...(areaRows.length > 0
                ? [{ id: 'AREA' as const, label: `Darkstore / Area (${areaRows.length})` }]
                : []),
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setView(opt.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                view === opt.id
                  ? 'bg-[#1D4ED8] text-white shadow-sm'
                  : 'bg-blue-50/70 text-[#1E3A8A] border border-blue-200/80 shadow-xs hover:bg-blue-100/80'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {view === 'AREA' ? (
        <DataTable
          title="Darkstore & Area Sales Breakdown"
          subtitle="Store-level Units Sold, Overall GMV, Avg Base MRP & ASP from Overall Sales report"
          data={areaRows}
          columns={areaCols}
          searchPlaceholder="Search area, store ID, or city..."
          searchFilter={(r, q) =>
            r.areaName.toLowerCase().includes(q) ||
            r.storeId.toLowerCase().includes(q) ||
            r.city.toLowerCase().includes(q)
          }
          defaultSortKey="gmv"
          exportFileName="Instamart_Darkstore_Area_Sales"
        />
      ) : (
        <DataTable
          title={`${viewTitle} Performance`}
          subtitle="Joined Ad Spend, Ad GMV, Overall Sales, Organic Sales, ROAS, TACOS %, ATC Rate %, and CPC / CPM"
          data={activeDimRows}
          columns={dimCols}
          searchPlaceholder={`Search ${viewTitle.toLowerCase()}...`}
          searchFilter={(r, q) =>
            r.dimensionValue.toLowerCase().includes(q) ||
            (r.secondaryLabel || '').toLowerCase().includes(q)
          }
          defaultSortKey="overallSales"
          exportFileName={`Instamart_${view}`}
        />
      )}
    </div>
  );
};
