import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Download, Search } from 'lucide-react';
import type {
  AdRow,
  AttributionMode,
  DimensionSummaryRow,
  MonthDescriptor,
} from '@/src/types/instamart';
import { buildDimensionSummary, computeKpiMetrics, filterAdRows } from '@/src/analytics/analytics';
import { buildCampaignKeywordsHierarchy } from '@/src/analytics/campaignKeywordsAnalytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { copyTableToClipboard } from '@/src/utils/clipboardCopy';
import {
  buildCampaignEnrichedExportRows,
  exportCampaignsInsightsWorkbook,
  type CampaignEnrichedExportRow,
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
import { DataTable, type TableColumn } from '@/src/components/DataTable';

type InsightsSubView = 'campaigns' | 'adTypes' | 'hierarchy' | 'cannibalization';

interface InsightsTabProps {
  adRows: AdRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

export const InsightsTab: React.FC<InsightsTabProps> = ({
  adRows,
  monthsAsc,
  globalMonth,
  attributionMode,
  onChangeAttributionMode,
}) => {
  const [subView, setSubView] = useState<InsightsSubView>('campaigns');
  const [localMonths, setLocalMonths] = useState<string[]>([globalMonth]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, setQuery] = useState('');
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [expandedKeywords, setExpandedKeywords] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [isExportingTab, setIsExportingTab] = useState(false);

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  const dateBounds = useMemo(() => {
    const dates = adRows.map((r) => r.Date).sort();
    return { min: dates[0] || '', max: dates[dates.length - 1] || '' };
  }, [adRows]);

  const filteredAds = useMemo(
    () => filterAdRows(adRows, localMonths, startDate, endDate),
    [adRows, localMonths, startDate, endDate]
  );

  const summaryKpis = useMemo(
    () => computeKpiMetrics(filteredAds, [], attributionMode),
    [filteredAds, attributionMode]
  );

  const campaignSummaryRows = useMemo(
    () => buildCampaignEnrichedExportRows(filteredAds, attributionMode),
    [filteredAds, attributionMode]
  );

  const adTypeSummaryRows = useMemo(
    () => buildDimensionSummary(filteredAds, [], 'Ad Type Combined', attributionMode),
    [filteredAds, attributionMode]
  );

  const hierarchy = useMemo(
    () => buildCampaignKeywordsHierarchy(filteredAds, attributionMode),
    [filteredAds, attributionMode]
  );

  const cannibalization = useMemo(
    () => detectKeywordCannibalization(filteredAds, attributionMode),
    [filteredAds, attributionMode]
  );

  const filteredHierarchy = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return hierarchy;
    return hierarchy.filter(
      (c) =>
        c.campaignName.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.keyword.toLowerCase().includes(q))
    );
  }, [hierarchy, query]);

  const filteredCannibalization = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cannibalization;
    return cannibalization.filter(
      (item) =>
        item.keyword.toLowerCase().includes(q) ||
        item.campaigns.some((c) => c.campaignName.toLowerCase().includes(q))
    );
  }, [cannibalization, query]);

  const toggleCampaign = (name: string) => {
    setExpandedCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleKeyword = (kw: string) => {
    setExpandedKeywords((prev) => {
      const next = new Set(prev);
      if (next.has(kw)) next.delete(kw);
      else next.add(kw);
      return next;
    });
  };

  const handleExportTab = async () => {
    setIsExportingTab(true);
    try {
      await exportCampaignsInsightsWorkbook({
        adRows: filteredAds,
        mode: attributionMode,
      });
    } finally {
      setIsExportingTab(false);
    }
  };

  const handleCopyHierarchy = async () => {
    const headers = [
      'Campaign Name',
      'Keyword',
      'Match Type',
      'Ad Property',
      'Ad Spend',
      'Ad GMV',
      'ROAS',
      'ACOS %',
      'Impressions',
      'Clicks',
      'Branded Clicks',
      'CPC / CPM',
      'CTR %',
      'ATC',
      'ATC Rate %',
      'Orders',
      'Avg Rank',
      'Spend Share %',
    ];
    const rows: Array<Array<string | number | null>> = [];
    for (const c of filteredHierarchy) {
      for (const k of c.keywords) {
        const cpcCpmVal = resolveCpcOrCpm(k.kpis).value;
        rows.push([
          c.campaignName,
          k.keyword,
          k.matchType,
          k.adProperty,
          Number(k.kpis.adSpend.toFixed(2)),
          Number(k.kpis.adSales.toFixed(2)),
          Number(k.kpis.adRoas.toFixed(2)),
          Number(k.kpis.acos.toFixed(2)),
          Math.round(k.kpis.impressions),
          Math.round(k.kpis.clicks),
          Math.round(k.kpis.brandedClicks),
          cpcCpmVal !== null ? Number(cpcCpmVal.toFixed(2)) : null,
          Number(k.kpis.ctr.toFixed(2)),
          Math.round(k.kpis.atc),
          Number(k.kpis.atcRate.toFixed(2)),
          Math.round(k.kpis.adOrders),
          k.kpis.avgAdRank !== null ? Number(k.kpis.avgAdRank.toFixed(1)) : null,
          Number(k.spendShareInCampaignPct.toFixed(2)),
        ]);
      }
    }
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleCopyCannibalization = async () => {
    const headers = [
      'Keyword',
      'Competing Campaigns',
      'Severity',
      'Top Campaign Share %',
      'Total Spend',
      'Total Ad GMV',
      'Blended ROAS',
      'Campaign Name',
      'Campaign Spend',
      'Campaign GMV',
      'Campaign ROAS',
      'Campaign CPC / CPM',
      'Avg Rank',
    ];
    const rows: Array<Array<string | number | null>> = [];
    for (const item of filteredCannibalization) {
      for (const c of item.campaigns) {
        const campCpcCpm = resolveCpcOrCpm(c).value;
        rows.push([
          item.keyword,
          item.campaignCount,
          item.severity,
          Number(item.topCampaignSharePct.toFixed(2)),
          Number(item.totalSpend.toFixed(2)),
          Number(item.totalSales.toFixed(2)),
          Number(item.blendedRoas.toFixed(2)),
          c.campaignName,
          Number(c.adSpend.toFixed(2)),
          Number(c.adSales.toFixed(2)),
          Number(c.roas.toFixed(2)),
          campCpcCpm !== null ? Number(campCpcCpm.toFixed(2)) : null,
          c.avgRank !== null ? Number(c.avgRank.toFixed(1)) : null,
        ]);
      }
    }
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const campaignCols: TableColumn<CampaignEnrichedExportRow>[] = [
    {
      key: 'name',
      header: 'Campaign Name',
      sortValue: (r) => r.campaignName,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[230px] truncate" title={r.campaignName}>
            {r.campaignName}
          </div>
          <div className="text-[10.5px] text-slate-500 truncate max-w-[230px]">
            {r.adType} · {r.biddingType} · {r.status}
          </div>
        </div>
      ),
      exportValue: (r) => r.campaignName,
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
      key: 'sales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.kpis.adSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.kpis.adSales)}</span>,
      exportValue: (r) => r.kpis.adSales,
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
      key: 'atc',
      header: 'ATC',
      align: 'right',
      sortValue: (r) => r.kpis.atc,
      renderCell: (r) => fmtInt(r.kpis.atc),
      exportValue: (r) => r.kpis.atc,
      excelFormat: 'int',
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
      key: 'roi7d',
      header: '7d ROI',
      align: 'right',
      sortValue: (r) => r.roi7d,
      renderCell: (r) => `${fmtDecimal2(r.roi7d)}x`,
      exportValue: (r) => r.roi7d,
      excelFormat: 'decimal2',
    },
    {
      key: 'budget',
      header: 'Budget',
      align: 'right',
      sortValue: (r) => r.dailyBudget,
      renderCell: (r) => (r.dailyBudget > 0 ? fmtCurrency(r.dailyBudget) : '—'),
      exportValue: (r) => r.dailyBudget,
      excelFormat: 'currency',
    },
  ];

  const adTypeCols: TableColumn<DimensionSummaryRow>[] = [
    {
      key: 'adType',
      header: 'Ad Property & Match Type',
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
      key: 'sales',
      header: 'Ad GMV',
      align: 'right',
      sortValue: (r) => r.kpis.adSales,
      renderCell: (r) => <span className="font-semibold text-slate-900">{fmtCurrency(r.kpis.adSales)}</span>,
      exportValue: (r) => r.kpis.adSales,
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
      key: 'atc',
      header: 'ATC',
      align: 'right',
      sortValue: (r) => r.kpis.atc,
      renderCell: (r) => fmtInt(r.kpis.atc),
      exportValue: (r) => r.kpis.atc,
      excelFormat: 'int',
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
      key: 'share',
      header: 'Spend%',
      align: 'right',
      sortValue: (r) => r.spendSharePct,
      renderCell: (r) => fmtPct(r.spendSharePct),
      exportValue: (r) => r.spendSharePct,
      excelFormat: 'pct',
    },
  ];

  const roi7dTotal = summaryKpis.adSpend > 0 ? summaryKpis.directGmv7d / summaryKpis.adSpend : 0;
  const roi14dTotal = summaryKpis.adSpend > 0 ? summaryKpis.directGmv14d / summaryKpis.adSpend : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Campaigns Insights &amp; Ad Intelligence</h2>
          <p className="text-xs text-slate-500">
            Unified Campaign Summary, Ad Property / Match Type mix, Keyword Drilldown &amp; Cannibalization Overlap
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExportingTab}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExportingTab ? 'Exporting...' : 'Export Campaigns Insights (.xlsx)'}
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

      {/* Aligned Campaign KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Active Campaigns',
            val: fmtInt(campaignSummaryRows.length),
            sub: `${adTypeSummaryRows.length} ad property types`,
          },
          {
            label: 'Ad Spend',
            val: fmtCurrency(summaryKpis.adSpend),
            sub: `CPC ${fmtCurrency(summaryKpis.cpc)} · CPM ${fmtCurrency(summaryKpis.cpm)}`,
          },
          {
            label: 'Ad GMV',
            val: fmtCurrency(summaryKpis.adSales),
            sub: `ROAS ${fmtDecimal2(summaryKpis.adRoas)}x · ACOS ${fmtPct(summaryKpis.acos)}`,
          },
          {
            label: 'Direct 7d / 14d ROI',
            val: `${fmtDecimal2(roi7dTotal)}x / ${fmtDecimal2(roi14dTotal)}x`,
            sub: `7d ${fmtCurrency(summaryKpis.directGmv7d)}`,
          },
          {
            label: 'Clicks & Branded',
            val: fmtInt(summaryKpis.clicks),
            sub: `Branded ${fmtInt(summaryKpis.brandedClicks)} (${fmtPct(summaryKpis.brandedClickSharePct)})`,
          },
          {
            label: 'ATC & Avg Rank',
            val: fmtInt(summaryKpis.atc),
            sub: `ATC Rate ${fmtPct(summaryKpis.atcRate)} · Rank ${fmtRank(summaryKpis.avgAdRank)}`,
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

      {/* Sub-view Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'campaigns', label: `Campaign Summary (${campaignSummaryRows.length})` },
              { id: 'adTypes', label: `Ad Property & Match (${adTypeSummaryRows.length})` },
              { id: 'hierarchy', label: `Campaign-Keyword Drilldown (${hierarchy.length})` },
              { id: 'cannibalization', label: `Keyword Overlap (${cannibalization.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                subView === tab.id
                  ? 'bg-[#1D4ED8] text-white shadow-sm'
                  : 'bg-blue-50/70 text-[#1E3A8A] border border-blue-200/80 shadow-xs hover:bg-blue-100/80'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(subView === 'hierarchy' || subView === 'cannibalization') && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search campaign or keyword..."
                className="pl-7 pr-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] w-52"
              />
            </div>

            <button
              type="button"
              onClick={subView === 'hierarchy' ? handleCopyHierarchy : handleCopyCannibalization}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-[#1E3A8A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0891B2]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Excel'}
            </button>
          </div>
        )}
      </div>

      {subView === 'campaigns' && (
        <DataTable
          title="Campaign Performance Summary"
          subtitle="Full Instamart campaign table including Daily Budget, 7d/14d ROI, Branded Clicks, ATC Rate %, and CPC / CPM"
          data={campaignSummaryRows}
          columns={campaignCols}
          searchPlaceholder="Search campaign, status, or ad type..."
          searchFilter={(r, q) =>
            r.campaignName.toLowerCase().includes(q) ||
            r.adType.toLowerCase().includes(q) ||
            r.status.toLowerCase().includes(q)
          }
          defaultSortKey="sales"
          exportFileName="Instamart_Campaign_Summary"
        />
      )}

      {subView === 'adTypes' && (
        <DataTable
          title="Ad Property & Match Type Performance"
          subtitle="Efficiency breakdown across Keyword Based (Exact/Broad) and Guaranteed Top Slot / Display placements"
          data={adTypeSummaryRows}
          columns={adTypeCols}
          searchPlaceholder="Search ad property or match type..."
          searchFilter={(r, q) => r.dimensionValue.toLowerCase().includes(q)}
          defaultSortKey="spend"
          exportFileName="Instamart_Ad_Property_Match"
        />
      )}

      {subView === 'hierarchy' && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  <th className="px-2 py-2 text-left font-semibold min-w-[230px]">Campaign / Keyword</th>
                  <th className="px-2 py-2 text-left font-semibold">Placement / Match</th>
                  <th className="px-2 py-2 text-right font-semibold">Impr</th>
                  <th className="px-2 py-2 text-right font-semibold">Spend</th>
                  <th className="px-2 py-2 text-right font-semibold">Ad GMV</th>
                  <th className="px-2 py-2 text-right font-semibold">ROAS</th>
                  <th className="px-2 py-2 text-right font-semibold">CPC / CPM</th>
                  <th className="px-2 py-2 text-right font-semibold">Avg Rank</th>
                  <th className="px-2 py-2 text-right font-semibold">Clicks</th>
                  <th className="px-2 py-2 text-right font-semibold">CTR%</th>
                  <th className="px-2 py-2 text-right font-semibold">ACOS%</th>
                  <th className="px-2 py-2 text-right font-semibold">ATC</th>
                  <th className="px-2 py-2 text-right font-semibold">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredHierarchy.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-4 py-10 text-center text-slate-500">
                      No campaigns match your search or active filter.
                    </td>
                  </tr>
                ) : (
                  filteredHierarchy.map((camp) => {
                    const isOpen = expandedCampaigns.has(camp.campaignName);
                    const campCpcCpm = resolveCpcOrCpm(camp.kpis);
                    return (
                      <React.Fragment key={camp.campaignName}>
                        <tr
                          onClick={() => toggleCampaign(camp.campaignName)}
                          className="hover:bg-blue-50/40 cursor-pointer font-medium"
                        >
                          <td className="px-2 py-2 align-middle">
                            <div className="flex items-center gap-1.5">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{camp.campaignName}</span>
                              <span className="text-[10.5px] text-slate-500">
                                · {camp.keywordCount} kw
                              </span>
                            </div>
                          </td>
                          <td className="px-2 py-2 align-middle text-slate-600">{camp.adTypeCombined}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtInt(camp.kpis.impressions)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtCurrency(camp.kpis.adSpend)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums font-semibold text-slate-900">{fmtCurrency(camp.kpis.adSales)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums font-semibold text-[#1E3A8A]">
                            {fmtDecimal2(camp.kpis.adRoas)}x
                          </td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">
                            {campCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(campCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{campCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtRank(camp.kpis.avgAdRank)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtInt(camp.kpis.clicks)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtPct(camp.kpis.ctr)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtPct(camp.kpis.acos)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtInt(camp.kpis.atc)}</td>
                          <td className="px-2 py-2 align-middle text-right tabular-nums">{fmtInt(camp.kpis.adOrders)}</td>
                        </tr>
                        {isOpen &&
                          camp.keywords.map((kw, idx) => {
                            const kwCpcCpm = resolveCpcOrCpm(kw.kpis);
                            return (
                              <tr key={`${camp.campaignName}-${kw.keyword}-${idx}`} className="bg-[#F8FAFC]/80">
                                <td className="pl-7 pr-2 py-1.5 align-middle text-slate-800">
                                  <span>{kw.keyword}</span>
                                  <span className="ml-2 text-[10.5px] text-slate-500 tabular-nums">
                                    · {fmtPct(kw.spendShareInCampaignPct)} spend
                                  </span>
                                </td>
                                <td className="px-2 py-1.5 align-middle text-slate-500">
                                  {kw.adProperty} · {kw.matchType}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.impressions)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtCurrency(kw.kpis.adSpend)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtCurrency(kw.kpis.adSales)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-800">
                                  {fmtDecimal2(kw.kpis.adRoas)}x
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {kwCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(kwCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{kwCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtRank(kw.kpis.avgAdRank)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.clicks)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtPct(kw.kpis.ctr)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtPct(kw.kpis.acos)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.atc)}
                                </td>
                                <td className="px-2 py-1.5 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.adOrders)}
                                </td>
                              </tr>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subView === 'cannibalization' && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs text-slate-600">
            Keywords targeted by 2 or more distinct Instamart campaigns. Click any keyword row to inspect competing campaigns and internal bid overlap.
          </div>
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  <th className="px-3 py-2.5 text-left font-semibold min-w-[240px]">Overlapping Keyword</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Campaigns</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Overlap Severity</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Top Share %</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Spend</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Total Ad GMV</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Blended ROAS</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Clicks</th>
                  <th className="px-3 py-2.5 text-right font-semibold">CPC / CPM</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredCannibalization.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                      No multi-campaign keyword overlap detected in the active filter scope.
                    </td>
                  </tr>
                ) : (
                  filteredCannibalization.map((item) => {
                    const isOpen = expandedKeywords.has(item.keyword);
                    const sevColor =
                      item.severity === 'High'
                        ? 'text-rose-700 font-semibold'
                        : item.severity === 'Moderate'
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-600';
                    const itemCpcCpm = resolveCpcOrCpm({
                      clicks: item.totalClicks,
                      impressions: item.totalImpressions,
                      adSpend: item.totalSpend,
                      cpc: item.cpc,
                      cpm: item.cpm,
                    });
                    return (
                      <React.Fragment key={item.keyword}>
                        <tr
                          onClick={() => toggleKeyword(item.keyword)}
                          className="hover:bg-blue-50/40 cursor-pointer"
                        >
                          <td className="px-3 py-2.5 align-middle">
                            <div className="flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{item.keyword}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{item.campaignCount}</td>
                          <td className={`px-3 py-2.5 align-middle ${sevColor}`}>{item.severity} Overlap</td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{fmtPct(item.topCampaignSharePct)}</td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{fmtCurrency(item.totalSpend)}</td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{fmtCurrency(item.totalSales)}</td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums font-semibold text-[#1E3A8A]">
                            {fmtDecimal2(item.blendedRoas)}x
                          </td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{fmtInt(item.totalClicks)}</td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">
                            {itemCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(itemCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{itemCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-middle text-right tabular-nums">{fmtInt(item.totalOrders)}</td>
                        </tr>
                        {isOpen &&
                          item.campaigns.map((c) => {
                            const cCpcCpm = resolveCpcOrCpm(c);
                            return (
                              <tr key={`${item.keyword}-${c.campaignName}`} className="bg-[#F8FAFC]/80">
                                <td className="pl-9 pr-3 py-2 align-middle text-slate-800" colSpan={2}>
                                  <span className="font-medium">{c.campaignName}</span>
                                  <span className="ml-2 text-[11px] text-slate-500">· {c.matchType}</span>
                                </td>
                                <td className="px-3 py-2 align-middle text-slate-500">
                                  Rank {fmtRank(c.avgRank)}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {fmtPct(c.spendSharePct)}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {fmtCurrency(c.adSpend)}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {fmtCurrency(c.adSales)}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-800">
                                  {fmtDecimal2(c.roas)}x
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(c.clicks)}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {cCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(cCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{cCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-3 py-2 align-middle text-right tabular-nums text-slate-700">
                                  {fmtInt(c.orders)}
                                </td>
                              </tr>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
