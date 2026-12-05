import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Download, Search } from 'lucide-react';
import type { AdRow, AttributionMode, MonthDescriptor } from '@/src/types/instamart';
import { filterAdRows } from '@/src/analytics/analytics';
import { buildCampaignKeywordsHierarchy } from '@/src/analytics/campaignKeywordsAnalytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { copyTableToClipboard } from '@/src/utils/clipboardCopy';
import { exportSingleSheetExcel } from '@/src/utils/excelExport';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank, resolveCpcOrCpm } from '@/src/utils/formatters';
import { LocalPeriodFilterBar } from '@/src/components/LocalPeriodFilterBar';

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
  const [subView, setSubView] = useState<'hierarchy' | 'cannibalization'>('hierarchy');
  const [localMonths, setLocalMonths] = useState<string[]>([globalMonth]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, setQuery] = useState('');
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [expandedKeywords, setExpandedKeywords] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  const filteredAds = useMemo(
    () => filterAdRows(adRows, localMonths, startDate, endDate),
    [adRows, localMonths, startDate, endDate]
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
      'CPC / CPM',
      'CTR %',
      'ATC',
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
          cpcCpmVal !== null ? Number(cpcCpmVal.toFixed(2)) : null,
          Number(k.kpis.ctr.toFixed(2)),
          Math.round(k.kpis.atc),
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

  const handleExportHierarchy = async () => {
    const rows: Array<Record<string, string | number | null>> = [];
    for (const c of filteredHierarchy) {
      for (const k of c.keywords) {
        rows.push({
          campaignName: c.campaignName,
          keyword: k.keyword,
          matchType: k.matchType,
          adProperty: k.adProperty,
          adSpend: k.kpis.adSpend,
          adSales: k.kpis.adSales,
          roas: k.kpis.adRoas,
          acos: k.kpis.acos,
          impressions: k.kpis.impressions,
          clicks: k.kpis.clicks,
          cpcCpm: resolveCpcOrCpm(k.kpis).value,
          ctr: k.kpis.ctr,
          atc: k.kpis.atc,
          orders: k.kpis.adOrders,
          avgRank: k.kpis.avgAdRank,
          spendShare: k.spendShareInCampaignPct,
        });
      }
    }
    await exportSingleSheetExcel(
      'Campaign Keywords',
      'Instamart_Campaign_Keywords',
      [
        { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 26 },
        { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 22 },
        { header: 'Match Type', key: 'matchType', format: 'text', minWidth: 12 },
        { header: 'Ad Property', key: 'adProperty', format: 'text', minWidth: 16 },
        { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' },
        { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' },
        { header: 'ROAS', key: 'roas', format: 'decimal2' },
        { header: 'ACOS %', key: 'acos', format: 'pct' },
        { header: 'Impressions', key: 'impressions', format: 'int' },
        { header: 'Clicks', key: 'clicks', format: 'int' },
        { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
        { header: 'CTR %', key: 'ctr', format: 'pct' },
        { header: 'ATC', key: 'atc', format: 'int' },
        { header: 'Orders', key: 'orders', format: 'int' },
        { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
        { header: 'Spend Share %', key: 'spendShare', format: 'pct' },
      ],
      rows
    );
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

  const handleExportCannibalization = async () => {
    const rows: Array<Record<string, string | number | null>> = [];
    for (const item of filteredCannibalization) {
      for (const c of item.campaigns) {
        rows.push({
          keyword: item.keyword,
          campaignCount: item.campaignCount,
          severity: item.severity,
          topShare: item.topCampaignSharePct,
          campaignName: c.campaignName,
          matchType: c.matchType,
          adSpend: c.adSpend,
          adSales: c.adSales,
          roas: c.roas,
          cpcCpm: resolveCpcOrCpm(c).value,
          sharePct: c.spendSharePct,
          avgRank: c.avgRank,
        });
      }
    }
    await exportSingleSheetExcel(
      'Keyword Cannibalization',
      'Instamart_Keyword_Overlap',
      [
        { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 22 },
        { header: 'Campaign Count', key: 'campaignCount', format: 'int' },
        { header: 'Severity', key: 'severity', format: 'text' },
        { header: 'Top Share %', key: 'topShare', format: 'pct' },
        { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 26 },
        { header: 'Match Type', key: 'matchType', format: 'text' },
        { header: 'Campaign Spend (₹)', key: 'adSpend', format: 'currency' },
        { header: 'Campaign GMV (₹)', key: 'adSales', format: 'currency' },
        { header: 'ROAS', key: 'roas', format: 'decimal2' },
        { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
        { header: 'Spend Share %', key: 'sharePct', format: 'pct' },
        { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
      ],
      rows
    );
  };

  return (
    <div className="flex flex-col gap-5">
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

      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('hierarchy')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'hierarchy'
                ? 'bg-[#1D4ED8] text-white'
                : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0] hover:text-[#1E3A8A]'
            }`}
          >
            Campaign & Keyword Drilldown ({hierarchy.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('cannibalization')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'cannibalization'
                ? 'bg-[#1D4ED8] text-white'
                : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0] hover:text-[#1E3A8A]'
            }`}
          >
            Keyword Cannibalization Overlap ({cannibalization.length})
          </button>
        </div>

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

          <button
            type="button"
            onClick={subView === 'hierarchy' ? handleExportHierarchy : handleExportCannibalization}
            className="px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:text-white hover:bg-[#1D4ED8] bg-blue-50/50 border border-blue-200 rounded-md flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export .xlsx
          </button>
        </div>
      </div>

      {subView === 'hierarchy' ? (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  <th className="px-3 py-2.5 text-left font-semibold min-w-[260px]">Campaign / Keyword</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Placement / Match</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Ad Spend</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Ad GMV</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ROAS</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ACOS %</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Impr</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Clicks</th>
                  <th className="px-3 py-2.5 text-right font-semibold">CPC / CPM</th>
                  <th className="px-3 py-2.5 text-right font-semibold">CTR %</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ATC</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Orders</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rank</th>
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
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{camp.campaignName}</span>
                              <span className="text-[11px] text-slate-500">
                                · {camp.keywordCount} kw
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{camp.adTypeCombined}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(camp.kpis.adSpend)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(camp.kpis.adSales)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-[#1E3A8A]">
                            {fmtDecimal2(camp.kpis.adRoas)}x
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtPct(camp.kpis.acos)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(camp.kpis.impressions)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(camp.kpis.clicks)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {campCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(campCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{campCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtPct(camp.kpis.ctr)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(camp.kpis.atc)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(camp.kpis.adOrders)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtRank(camp.kpis.avgAdRank)}</td>
                        </tr>
                        {isOpen &&
                          camp.keywords.map((kw, idx) => {
                            const kwCpcCpm = resolveCpcOrCpm(kw.kpis);
                            return (
                              <tr key={`${camp.campaignName}-${kw.keyword}-${idx}`} className="bg-[#F8FAFC]/80">
                                <td className="pl-9 pr-3 py-2 text-slate-800">
                                  <span>{kw.keyword}</span>
                                  <span className="ml-2 text-[11px] text-slate-500 tabular-nums">
                                    · {fmtPct(kw.spendShareInCampaignPct)} spend
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-slate-500">
                                  {kw.adProperty} · {kw.matchType}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtCurrency(kw.kpis.adSpend)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtCurrency(kw.kpis.adSales)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-800">
                                  {fmtDecimal2(kw.kpis.adRoas)}x
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtPct(kw.kpis.acos)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.impressions)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.clicks)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {kwCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(kwCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{kwCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtPct(kw.kpis.ctr)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.atc)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtInt(kw.kpis.adOrders)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtRank(kw.kpis.avgAdRank)}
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
      ) : (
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
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{item.keyword}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{item.campaignCount}</td>
                          <td className={`px-3 py-2.5 ${sevColor}`}>{item.severity} Overlap</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtPct(item.topCampaignSharePct)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(item.totalSpend)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(item.totalSales)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-[#1E3A8A]">
                            {fmtDecimal2(item.blendedRoas)}x
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(item.totalClicks)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">
                            {itemCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(itemCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{itemCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{fmtInt(item.totalOrders)}</td>
                        </tr>
                        {isOpen &&
                          item.campaigns.map((c) => {
                            const cCpcCpm = resolveCpcOrCpm(c);
                            return (
                              <tr key={`${item.keyword}-${c.campaignName}`} className="bg-[#F8FAFC]/80">
                                <td className="pl-9 pr-3 py-2 text-slate-800" colSpan={2}>
                                  <span className="font-medium">{c.campaignName}</span>
                                  <span className="ml-2 text-[11px] text-slate-500">· {c.matchType}</span>
                                </td>
                                <td className="px-3 py-2 text-slate-500">
                                  Rank {fmtRank(c.avgRank)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtPct(c.spendSharePct)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtCurrency(c.adSpend)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtCurrency(c.adSales)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-800">
                                  {fmtDecimal2(c.roas)}x
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {fmtInt(c.clicks)}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                                  {cCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(cCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{cCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-700">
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
