import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  AdPropertyHierarchyNode,
  AdRow,
  AttributionMode,
  MonthDescriptor,
} from '@/src/types/instamart';
import { computeKpiMetrics, filterAdRows } from '@/src/analytics/analytics';
import { buildAdPropertyKeywordsHierarchy } from '@/src/analytics/adPropertyKeywordsAnalytics';
import { buildCampaignKeywordsHierarchy } from '@/src/analytics/campaignKeywordsAnalytics';
import { buildKeywordAnalytics, type KeywordInsightRow } from '@/src/analytics/keywordAnalytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { copyTableToClipboard } from '@/src/utils/clipboardCopy';
import { useSpreadsheetCellCopy } from '@/src/utils/useSpreadsheetCellCopy';
import {
  buildCampaignEnrichedExportRows,
  exportCampaignsInsightsWorkbook,
  exportSingleSheetExcel,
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
import { useVoice } from '@/src/voice/VoiceContext';

type InsightsSubView = 'campaigns' | 'adTypes' | 'hierarchy' | 'cannibalization';
type KeywordFilterMode = 'all' | 'scalable' | 'ringLights' | 'selfieSticks' | 'multiCampaign';
type KeywordSortKey =
  | 'keyword'
  | 'category'
  | 'camp'
  | 'spendShare'
  | 'impr'
  | 'spend'
  | 'sales'
  | 'roas'
  | 'cpcCpm'
  | 'rank'
  | 'clicks'
  | 'ctr'
  | 'acos'
  | 'atc'
  | 'orders';

type AdPropSortKey =
  | 'name'
  | 'spendShare'
  | 'impr'
  | 'spend'
  | 'sales'
  | 'roas'
  | 'cpcCpm'
  | 'rank'
  | 'clicks'
  | 'ctr'
  | 'acos'
  | 'atc'
  | 'orders';

interface InsightsTabProps {
  adRows: AdRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

async function copyPlainLinesToClipboard(lines: string[]): Promise<boolean> {
  const text = lines.join('\n');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const InsightsTab: React.FC<InsightsTabProps> = ({
  adRows,
  monthsAsc,
  globalMonth,
  attributionMode,
  onChangeAttributionMode,
}) => {
  const [subView, setSubView] = useState<InsightsSubView>('campaigns');
  const [kwFilter, setKwFilter] = useState<KeywordFilterMode>('all');
  const [localMonths, setLocalMonths] = useState<string[]>([globalMonth]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, setQuery] = useState('');
  const [expandedAdProps, setExpandedAdProps] = useState<Set<string>>(new Set());
  const [expandedCampaigns, setExpandedCampaigns] = useState<Set<string>>(new Set());
  const [expandedKeywords, setExpandedKeywords] = useState<Set<string>>(new Set());
  const [expandedOverlapKeywords, setExpandedOverlapKeywords] = useState<Set<string>>(new Set());
  const [copiedMode, setCopiedMode] = useState<
    'none' | 'table' | 'keywords' | 'selfieKw' | 'ringKw'
  >('none');
  const [kwSortKey, setKwSortKey] = useState<KeywordSortKey>('sales');
  const [kwSortDir, setKwSortDir] = useState<'asc' | 'desc'>('desc');
  const [adPropSortKey, setAdPropSortKey] = useState<AdPropSortKey>('spend');
  const [adPropSortDir, setAdPropSortDir] = useState<'asc' | 'desc'>('desc');
  const [isExportingTab, setIsExportingTab] = useState(false);
  const { subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    setLocalMonths([globalMonth]);
  }, [globalMonth]);

  React.useEffect(() => {
    if (subViewRequest?.tab === 'insights') {
      const sv = subViewRequest.subView;
      if (sv === 'campaigns' || sv === 'adTypes' || sv === 'hierarchy' || sv === 'cannibalization') {
        setSubView(sv);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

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

  const adPropertyHierarchy = useMemo(
    () => buildAdPropertyKeywordsHierarchy(filteredAds, attributionMode),
    [filteredAds, attributionMode]
  );

  const keywordData = useMemo(
    () => buildKeywordAnalytics(filteredAds, attributionMode),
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

  const getKwSortVal = useCallback((k: KeywordInsightRow, key: KeywordSortKey): string | number | null => {
    switch (key) {
      case 'keyword':
        return k.keyword;
      case 'category':
        return k.primaryCategory;
      case 'camp':
        return k.campaignCount;
      case 'spendShare':
        return k.spendSharePct;
      case 'impr':
        return k.kpis.impressions;
      case 'spend':
        return k.kpis.adSpend;
      case 'sales':
        return k.kpis.adSales;
      case 'roas':
        return k.kpis.adRoas;
      case 'cpcCpm':
        return resolveCpcOrCpm(k.kpis).value;
      case 'rank':
        return k.kpis.avgAdRank;
      case 'clicks':
        return k.kpis.clicks;
      case 'ctr':
        return k.kpis.ctr;
      case 'acos':
        return k.kpis.acos;
      case 'atc':
        return k.kpis.atc;
      case 'orders':
        return k.kpis.adOrders;
    }
  }, []);

  const filteredKeywordRows = useMemo(() => {
    let base: KeywordInsightRow[] = keywordData.allKeywords;
    if (kwFilter === 'scalable') base = keywordData.scalableKeywords;
    else if (kwFilter === 'ringLights') base = keywordData.ringLightTopKeywords;
    else if (kwFilter === 'selfieSticks') base = keywordData.selfieStickTopKeywords;
    else if (kwFilter === 'multiCampaign') {
      base = keywordData.allKeywords.filter((k) => k.campaignCount >= 2);
    }

    const q = query.trim().toLowerCase();
    const matched = !q
      ? base
      : base.filter(
          (k) =>
            k.keyword.toLowerCase().includes(q) ||
            k.primaryCategory.toLowerCase().includes(q) ||
            k.campaigns.some((c) => c.campaignName.toLowerCase().includes(q))
        );

    return [...matched].sort((a, b) => {
      const av = getKwSortVal(a, kwSortKey);
      const bv = getKwSortVal(b, kwSortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return kwSortDir === 'asc' ? av - bv : bv - av;
      }
      const sa = String(av).toLowerCase();
      const sb = String(bv).toLowerCase();
      return kwSortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [keywordData, kwFilter, query, kwSortKey, kwSortDir, getKwSortVal]);

  const getAdPropSortVal = useCallback(
    (node: AdPropertyHierarchyNode, key: AdPropSortKey): string | number | null => {
      switch (key) {
        case 'name':
          return node.adTypeCombined;
        case 'spendShare':
          return node.spendSharePct;
        case 'impr':
          return node.kpis.impressions;
        case 'spend':
          return node.kpis.adSpend;
        case 'sales':
          return node.kpis.adSales;
        case 'roas':
          return node.kpis.adRoas;
        case 'cpcCpm':
          return resolveCpcOrCpm(node.kpis).value;
        case 'rank':
          return node.kpis.avgAdRank;
        case 'clicks':
          return node.kpis.clicks;
        case 'ctr':
          return node.kpis.ctr;
        case 'acos':
          return node.kpis.acos;
        case 'atc':
          return node.kpis.atc;
        case 'orders':
          return node.kpis.adOrders;
      }
    },
    []
  );

  const filteredAdProperties = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = !q
      ? adPropertyHierarchy
      : adPropertyHierarchy.filter(
          (p) =>
            p.adTypeCombined.toLowerCase().includes(q) ||
            p.keywords.some((k) => k.keyword.toLowerCase().includes(q))
        );

    return [...matched].sort((a, b) => {
      const av = getAdPropSortVal(a, adPropSortKey);
      const bv = getAdPropSortVal(b, adPropSortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return adPropSortDir === 'asc' ? av - bv : bv - av;
      }
      const sa = String(av).toLowerCase();
      const sb = String(bv).toLowerCase();
      return adPropSortDir === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });
  }, [adPropertyHierarchy, query, adPropSortKey, adPropSortDir, getAdPropSortVal]);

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

  const toggleAdProperty = (node: AdPropertyHierarchyNode) => {
    if (!node.hasKeywords || node.keywords.length === 0) return;
    setExpandedAdProps((prev) => {
      const next = new Set(prev);
      if (next.has(node.adTypeCombined)) next.delete(node.adTypeCombined);
      else next.add(node.adTypeCombined);
      return next;
    });
  };

  const toggleCampaign = (name: string) => {
    setExpandedCampaigns((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleKeywordRow = (kw: string) => {
    setExpandedKeywords((prev) => {
      const next = new Set(prev);
      if (next.has(kw)) next.delete(kw);
      else next.add(kw);
      return next;
    });
  };

  const toggleOverlapKeyword = (kw: string) => {
    setExpandedOverlapKeywords((prev) => {
      const next = new Set(prev);
      if (next.has(kw)) next.delete(kw);
      else next.add(kw);
      return next;
    });
  };

  const openKeywordCampaignBreakdown = (keyword: string) => {
    if (!keyword || keyword === '(Display / Non-Keyword)') return;
    setSubView('campaigns');
    setKwFilter('all');
    setQuery(keyword);
    setExpandedKeywords(new Set([keyword]));
    window.setTimeout(() => {
      document.getElementById('all-keywords')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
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

  const handleCopyKeywordsListRowWise = async (
    rows: KeywordInsightRow[] = filteredKeywordRows,
    modeTag: 'keywords' | 'selfieKw' | 'ringKw' = 'keywords'
  ) => {
    if (rows.length === 0) return;
    const ok = await copyPlainLinesToClipboard(rows.map((k) => k.keyword));
    if (ok) {
      setCopiedMode(modeTag);
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  const handleCopyKeywordTable = async () => {
    const headers = [
      'Keyword',
      'Category',
      'Campaigns',
      '% Spend',
      'Above Median ROAS',
      'Impressions',
      'Spend',
      'Ad GMV',
      'ROAS',
      'CPC / CPM',
      'Avg Rank',
      'Clicks',
      'CTR%',
      'ACOS%',
      'ATC',
      'Orders',
    ];
    const rows = filteredKeywordRows.map((k) => {
      const rate = resolveCpcOrCpm(k.kpis);
      return [
        k.keyword,
        k.primaryCategory,
        k.campaignCount,
        Number(k.spendSharePct.toFixed(2)),
        k.aboveMedianRoas ? 'Yes' : 'No',
        Math.round(k.kpis.impressions),
        Number(k.kpis.adSpend.toFixed(2)),
        Number(k.kpis.adSales.toFixed(2)),
        Number(k.kpis.adRoas.toFixed(2)),
        rate.value !== null ? Number(rate.value.toFixed(2)) : null,
        k.kpis.avgAdRank !== null ? Number(k.kpis.avgAdRank.toFixed(1)) : null,
        Math.round(k.kpis.clicks),
        Number(k.kpis.ctr.toFixed(2)),
        Number(k.kpis.acos.toFixed(2)),
        Math.round(k.kpis.atc),
        Math.round(k.kpis.adOrders),
      ];
    });
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopiedMode('table');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  const handleExportKeywordTable = async () => {
    await exportSingleSheetExcel(
      'All Keywords',
      'Instamart_All_Keyword_Performance',
      [
        { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
        { header: 'Category', key: 'category', format: 'text', minWidth: 16 },
        { header: 'Campaigns', key: 'camp', format: 'int', minWidth: 11 },
        { header: '% Spend', key: 'spendShare', format: 'pct', minWidth: 11 },
        { header: 'Above Median ROAS', key: 'aboveMedian', format: 'text', minWidth: 16 },
        { header: 'Impressions', key: 'impr', format: 'int', minWidth: 13 },
        { header: 'Ad Spend (₹)', key: 'spend', format: 'currency', minWidth: 14 },
        { header: 'Ad GMV (₹)', key: 'sales', format: 'currency', minWidth: 14 },
        { header: 'ROAS', key: 'roas', format: 'decimal2', minWidth: 10 },
        { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 13 },
        { header: 'Avg Rank', key: 'rank', format: 'rank1', minWidth: 11 },
        { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 10 },
        { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
        { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 10 },
        { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
        { header: 'Orders', key: 'orders', format: 'int', minWidth: 10 },
      ],
      filteredKeywordRows.map((k) => ({
        keyword: k.keyword,
        category: k.primaryCategory,
        camp: k.campaignCount,
        spendShare: k.spendSharePct,
        aboveMedian: k.aboveMedianRoas ? 'Yes' : 'No',
        impr: k.kpis.impressions,
        spend: k.kpis.adSpend,
        sales: k.kpis.adSales,
        roas: k.kpis.adRoas,
        cpcCpm: resolveCpcOrCpm(k.kpis).value,
        rank: k.kpis.avgAdRank,
        clicks: k.kpis.clicks,
        ctr: k.kpis.ctr,
        acos: k.kpis.acos,
        atc: k.kpis.atc,
        orders: k.kpis.adOrders,
      }))
    );
  };

  const handleCopyAdPropsTable = async () => {
    const headers = [
      'Ad Property / Match Type',
      'Keyword',
      'Keywords / % Spend',
      'Impressions',
      'Ad Spend',
      'Ad GMV',
      'ROAS',
      'CPC / CPM',
      'Avg Rank',
      'Clicks',
      'CTR%',
      'ACOS%',
      'ATC',
      'Orders',
    ];
    const rows: Array<Array<string | number | null>> = [];
    for (const p of filteredAdProperties) {
      const pRate = resolveCpcOrCpm(p.kpis);
      rows.push([
        p.adTypeCombined,
        p.hasKeywords ? `(All ${p.keywordCount} keywords)` : '(No keyword targeting)',
        Number(p.spendSharePct.toFixed(2)),
        Math.round(p.kpis.impressions),
        Number(p.kpis.adSpend.toFixed(2)),
        Number(p.kpis.adSales.toFixed(2)),
        Number(p.kpis.adRoas.toFixed(2)),
        pRate.value !== null ? Number(pRate.value.toFixed(2)) : null,
        p.kpis.avgAdRank !== null ? Number(p.kpis.avgAdRank.toFixed(1)) : null,
        Math.round(p.kpis.clicks),
        Number(p.kpis.ctr.toFixed(2)),
        Number(p.kpis.acos.toFixed(2)),
        Math.round(p.kpis.atc),
        Math.round(p.kpis.adOrders),
      ]);
      for (const kw of p.keywords) {
        const kRate = resolveCpcOrCpm(kw.kpis);
        rows.push([
          p.adTypeCombined,
          kw.keyword,
          Number(kw.spendShareInPropertyPct.toFixed(2)),
          Math.round(kw.kpis.impressions),
          Number(kw.kpis.adSpend.toFixed(2)),
          Number(kw.kpis.adSales.toFixed(2)),
          Number(kw.kpis.adRoas.toFixed(2)),
          kRate.value !== null ? Number(kRate.value.toFixed(2)) : null,
          kw.kpis.avgAdRank !== null ? Number(kw.kpis.avgAdRank.toFixed(1)) : null,
          Math.round(kw.kpis.clicks),
          Number(kw.kpis.ctr.toFixed(2)),
          Number(kw.kpis.acos.toFixed(2)),
          Math.round(kw.kpis.atc),
          Math.round(kw.kpis.adOrders),
        ]);
      }
    }
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopiedMode('table');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  const handleExportAdPropsTable = async () => {
    const excelRows: Array<Record<string, string | number | null>> = [];
    for (const p of filteredAdProperties) {
      const pRate = resolveCpcOrCpm(p.kpis);
      excelRows.push({
        level: 'Ad Property Summary',
        prop: p.adTypeCombined,
        keyword: p.hasKeywords ? `All (${p.keywordCount} keywords)` : 'No Keyword Targeting',
        spendShare: p.spendSharePct,
        impr: p.kpis.impressions,
        spend: p.kpis.adSpend,
        sales: p.kpis.adSales,
        roas: p.kpis.adRoas,
        cpcCpm: pRate.value,
        rank: p.kpis.avgAdRank,
        clicks: p.kpis.clicks,
        ctr: p.kpis.ctr,
        acos: p.kpis.acos,
        atc: p.kpis.atc,
        orders: p.kpis.adOrders,
      });
      for (const kw of p.keywords) {
        const kRate = resolveCpcOrCpm(kw.kpis);
        excelRows.push({
          level: 'Keyword',
          prop: p.adTypeCombined,
          keyword: kw.keyword,
          spendShare: kw.spendShareInPropertyPct,
          impr: kw.kpis.impressions,
          spend: kw.kpis.adSpend,
          sales: kw.kpis.adSales,
          roas: kw.kpis.adRoas,
          cpcCpm: kRate.value,
          rank: kw.kpis.avgAdRank,
          clicks: kw.kpis.clicks,
          ctr: kw.kpis.ctr,
          acos: kw.kpis.acos,
          atc: kw.kpis.atc,
          orders: kw.kpis.adOrders,
        });
      }
    }
    await exportSingleSheetExcel(
      'Ad Property Keywords',
      'Instamart_Ad_Property_Keywords',
      [
        { header: 'Row Level', key: 'level', format: 'text', minWidth: 18 },
        { header: 'Ad Property / Match Type', key: 'prop', format: 'text', minWidth: 28 },
        { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
        { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 },
        { header: 'Impressions', key: 'impr', format: 'int', minWidth: 13 },
        { header: 'Ad Spend (₹)', key: 'spend', format: 'currency', minWidth: 14 },
        { header: 'Ad GMV (₹)', key: 'sales', format: 'currency', minWidth: 14 },
        { header: 'ROAS', key: 'roas', format: 'decimal2', minWidth: 10 },
        { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 13 },
        { header: 'Avg Rank', key: 'rank', format: 'rank1', minWidth: 11 },
        { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 10 },
        { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
        { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 10 },
        { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
        { header: 'Orders', key: 'orders', format: 'int', minWidth: 10 },
      ],
      excelRows
    );
  };

  const handleCopyHierarchy = async () => {
    const headers = [
      'Campaign Name',
      'Keyword',
      'Match Type',
      'Ad Property',
      'Impressions',
      'Ad Spend',
      'Ad GMV',
      'ROAS',
      'CPC / CPM',
      'Avg Rank',
      'Clicks',
      'CTR %',
      'ACOS %',
      'ATC',
      'Orders',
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
          Math.round(k.kpis.impressions),
          Number(k.kpis.adSpend.toFixed(2)),
          Number(k.kpis.adSales.toFixed(2)),
          Number(k.kpis.adRoas.toFixed(2)),
          cpcCpmVal !== null ? Number(cpcCpmVal.toFixed(2)) : null,
          k.kpis.avgAdRank !== null ? Number(k.kpis.avgAdRank.toFixed(1)) : null,
          Math.round(k.kpis.clicks),
          Number(k.kpis.ctr.toFixed(2)),
          Number(k.kpis.acos.toFixed(2)),
          Math.round(k.kpis.atc),
          Math.round(k.kpis.adOrders),
          Number(k.spendShareInCampaignPct.toFixed(2)),
        ]);
      }
    }
    const ok = await copyTableToClipboard(headers, rows);
    if (ok) {
      setCopiedMode('table');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  const handleCopyCannibalization = async () => {
    const headers = [
      'Keyword',
      'Competing Campaigns',
      'Severity',
      'Top Campaign Share %',
      'Impressions',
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
          Math.round(item.totalImpressions),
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
      setCopiedMode('table');
      window.setTimeout(() => setCopiedMode('none'), 1800);
    }
  };

  // Spreadsheet cell copy model for Ad Property & Match Type flattened visible rows
  const adPropFlatRows = useMemo(() => {
    const list: Array<Array<string | number | null>> = [];
    for (const p of filteredAdProperties) {
      const rate = resolveCpcOrCpm(p.kpis);
      list.push([
        p.adTypeCombined,
        p.spendSharePct,
        p.kpis.impressions,
        p.kpis.adSpend,
        p.kpis.adSales,
        p.kpis.adRoas,
        rate.value,
        p.kpis.avgAdRank,
        p.kpis.clicks,
        p.kpis.ctr,
        p.kpis.acos,
        p.kpis.atc,
        p.kpis.adOrders,
      ]);
      if (p.hasKeywords && expandedAdProps.has(p.adTypeCombined)) {
        for (const kw of p.keywords) {
          const kRate = resolveCpcOrCpm(kw.kpis);
          list.push([
            kw.keyword,
            kw.spendShareInPropertyPct,
            kw.kpis.impressions,
            kw.kpis.adSpend,
            kw.kpis.adSales,
            kw.kpis.adRoas,
            kRate.value,
            kw.kpis.avgAdRank,
            kw.kpis.clicks,
            kw.kpis.ctr,
            kw.kpis.acos,
            kw.kpis.atc,
            kw.kpis.adOrders,
          ]);
        }
      }
    }
    return list;
  }, [filteredAdProperties, expandedAdProps]);

  const getAdPropCellVal = useCallback(
    (r: number, c: number) => adPropFlatRows[r]?.[c] ?? '',
    [adPropFlatRows]
  );
  const adPropCellHook = useSpreadsheetCellCopy(getAdPropCellVal);

  // Spreadsheet cell copy model for All Keyword Performance flattened visible rows
  const kwVisibleFlatRows = useMemo(() => {
    const list: Array<Array<string | number | null>> = [];
    for (const kw of filteredKeywordRows) {
      const rate = resolveCpcOrCpm(kw.kpis);
      list.push([
        kw.keyword,
        kw.primaryCategory,
        kw.campaignCount,
        kw.spendSharePct,
        kw.kpis.impressions,
        kw.kpis.adSpend,
        kw.kpis.adSales,
        kw.kpis.adRoas,
        rate.value,
        kw.kpis.avgAdRank,
        kw.kpis.clicks,
        kw.kpis.ctr,
        kw.kpis.acos,
        kw.kpis.atc,
        kw.kpis.adOrders,
      ]);
      if (expandedKeywords.has(kw.keyword)) {
        for (const c of kw.campaigns) {
          const cRate = resolveCpcOrCpm(c.kpis);
          list.push([
            c.campaignName,
            `${c.adProperty} · ${c.matchType}`,
            `${fmtPct(c.spendShareInKeywordPct)} of kw`,
            c.spendShareInKeywordPct,
            c.kpis.impressions,
            c.kpis.adSpend,
            c.kpis.adSales,
            c.kpis.adRoas,
            cRate.value,
            c.kpis.avgAdRank,
            c.kpis.clicks,
            c.kpis.ctr,
            c.kpis.acos,
            c.kpis.atc,
            c.kpis.adOrders,
          ]);
        }
      }
    }
    return list;
  }, [filteredKeywordRows, expandedKeywords]);

  const getKwCellVal = useCallback(
    (r: number, c: number) => kwVisibleFlatRows[r]?.[c] ?? '',
    [kwVisibleFlatRows]
  );
  const kwCellHook = useSpreadsheetCellCopy(getKwCellVal);

  // Spreadsheet cell copy model for Campaign-Keyword Drilldown
  const hierarchyFlatRows = useMemo(() => {
    const list: Array<Array<string | number | null>> = [];
    for (const camp of filteredHierarchy) {
      const cRate = resolveCpcOrCpm(camp.kpis);
      list.push([
        camp.campaignName,
        camp.adTypeCombined,
        camp.kpis.impressions,
        camp.kpis.adSpend,
        camp.kpis.adSales,
        camp.kpis.adRoas,
        cRate.value,
        camp.kpis.avgAdRank,
        camp.kpis.clicks,
        camp.kpis.ctr,
        camp.kpis.acos,
        camp.kpis.atc,
        camp.kpis.adOrders,
      ]);
      if (expandedCampaigns.has(camp.campaignName)) {
        for (const k of camp.keywords) {
          const kRate = resolveCpcOrCpm(k.kpis);
          list.push([
            k.keyword,
            `${k.adProperty} · ${k.matchType}`,
            k.kpis.impressions,
            k.kpis.adSpend,
            k.kpis.adSales,
            k.kpis.adRoas,
            kRate.value,
            k.kpis.avgAdRank,
            k.kpis.clicks,
            k.kpis.ctr,
            k.kpis.acos,
            k.kpis.atc,
            k.kpis.adOrders,
          ]);
        }
      }
    }
    return list;
  }, [filteredHierarchy, expandedCampaigns]);

  const getHierarchyCellVal = useCallback(
    (r: number, c: number) => hierarchyFlatRows[r]?.[c] ?? '',
    [hierarchyFlatRows]
  );
  const hierarchyCellHook = useSpreadsheetCellCopy(getHierarchyCellVal);

  // Spreadsheet cell copy model for Keyword Overlap
  const overlapFlatRows = useMemo(() => {
    const list: Array<Array<string | number | null>> = [];
    for (const item of filteredCannibalization) {
      const itemRate = resolveCpcOrCpm({
        clicks: item.totalClicks,
        impressions: item.totalImpressions,
        adSpend: item.totalSpend,
        cpc: item.cpc,
        cpm: item.cpm,
      });
      list.push([
        item.keyword,
        item.campaignCount,
        `${item.severity} Overlap`,
        item.topCampaignSharePct,
        item.totalImpressions,
        item.totalSpend,
        item.totalSales,
        item.blendedRoas,
        itemRate.value,
        item.totalClicks,
        item.totalOrders,
      ]);
      if (expandedOverlapKeywords.has(item.keyword)) {
        for (const c of item.campaigns) {
          const cRate = resolveCpcOrCpm(c);
          list.push([
            `${c.campaignName} · ${c.matchType}`,
            c.avgRank,
            c.spendSharePct,
            c.impressions,
            c.adSpend,
            c.adSales,
            c.roas,
            cRate.value,
            c.clicks,
            c.orders,
          ]);
        }
      }
    }
    return list;
  }, [filteredCannibalization, expandedOverlapKeywords]);

  const getOverlapCellVal = useCallback(
    (r: number, c: number) => overlapFlatRows[r]?.[c] ?? '',
    [overlapFlatRows]
  );
  const overlapCellHook = useSpreadsheetCellCopy(getOverlapCellVal);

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

  const categoryTopKeywordCols: TableColumn<KeywordInsightRow>[] = [
    {
      key: 'keyword',
      header: 'Keyword',
      sortValue: (r) => r.keyword,
      renderCell: (r) => (
        <div className="flex items-center gap-1.5 max-w-[220px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openKeywordCampaignBreakdown(r.keyword);
            }}
            title={`Inspect "${r.keyword}" in All Keyword Performance`}
            className="font-semibold text-[#1E3A8A] hover:underline truncate text-left cursor-pointer"
          >
            {r.keyword}
          </button>
          {r.aboveMedianRoas && (
            <span
              title={`ROAS >= median (${fmtDecimal2(keywordData.medianRoas)}x)`}
              className="px-1 py-0.5 text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded shrink-0"
            >
              SCALE
            </span>
          )}
        </div>
      ),
      exportValue: (r) => r.keyword,
      excelFormat: 'text',
    },
    {
      key: 'camp',
      header: 'Camp',
      align: 'right',
      sortValue: (r) => r.campaignCount,
      renderCell: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openKeywordCampaignBreakdown(r.keyword);
          }}
          className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
        >
          {r.campaignCount}
        </button>
      ),
      exportValue: (r) => r.campaignCount,
      excelFormat: 'int',
    },
    {
      key: 'spendShare',
      header: '% Spend',
      align: 'right',
      sortValue: (r) => r.spendSharePct,
      renderCell: (r) => fmtPct(r.spendSharePct),
      exportValue: (r) => r.spendSharePct,
      excelFormat: 'pct',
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
      renderCell: (r) => (
        <span className={r.aboveMedianRoas ? 'font-bold text-emerald-700' : 'font-semibold text-[#1E3A8A]'}>
          {fmtDecimal2(r.kpis.adRoas)}x
        </span>
      ),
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
  ];

  const handleKwSort = (key: KeywordSortKey) => {
    kwCellHook.clearSelection();
    if (kwSortKey === key) {
      setKwSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setKwSortKey(key);
      setKwSortDir('desc');
    }
  };

  const handleAdPropSort = (key: AdPropSortKey) => {
    adPropCellHook.clearSelection();
    if (adPropSortKey === key) {
      setAdPropSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setAdPropSortKey(key);
      setAdPropSortDir('desc');
    }
  };

  const roi7dTotal = summaryKpis.adSpend > 0 ? summaryKpis.directGmv7d / summaryKpis.adSpend : 0;
  const roi14dTotal = summaryKpis.adSpend > 0 ? summaryKpis.directGmv14d / summaryKpis.adSpend : 0;
  const multiCampaignKwCount = keywordData.allKeywords.filter((k) => k.campaignCount >= 2).length;

  const ringLightSpend = keywordData.ringLightTopKeywords.reduce((s, k) => s + k.kpis.adSpend, 0);
  const ringLightGmv = keywordData.ringLightTopKeywords.reduce((s, k) => s + k.kpis.adSales, 0);
  const selfieStickSpend = keywordData.selfieStickTopKeywords.reduce((s, k) => s + k.kpis.adSpend, 0);
  const selfieStickGmv = keywordData.selfieStickTopKeywords.reduce((s, k) => s + k.kpis.adSales, 0);

  let kwFlatCursor = 0;
  let adPropFlatCursor = 0;
  let hierarchyFlatCursor = 0;
  let overlapFlatCursor = 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Campaigns Insights &amp; Keyword Intelligence</h2>
          <p className="text-xs text-slate-500">
            Campaign &amp; Ad Property metrics (Ad-only), Expandable Keyword Maps, Scalable Keywords (≥ Median ROAS) &amp; Top 20 Category Leaders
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
            sub: `${adPropertyHierarchy.length} ad property types`,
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
            label: 'Keywords & Median ROAS',
            val: `${fmtInt(keywordData.allKeywords.length)} kw`,
            sub: `Median ROAS ${fmtDecimal2(keywordData.medianRoas)}x · ${fmtInt(keywordData.scalableKeywords.length)} scalable`,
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

      {/* Sub-view Bar (4 Distinct, Non-Overlapping Analytical Views) */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              {
                id: 'campaigns',
                label: `Campaigns & Keywords (${campaignSummaryRows.length} · ${keywordData.allKeywords.length} kw)`,
              },
              {
                id: 'adTypes',
                label: `Ad Property & Match (${adPropertyHierarchy.length})`,
              },
              {
                id: 'hierarchy',
                label: `Campaign-Keyword Drilldown (${hierarchy.length})`,
              },
              {
                id: 'cannibalization',
                label: `Keyword Overlap (${cannibalization.length})`,
              },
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

        {subView === 'campaigns' ? (
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
            <span className="text-slate-400">Jump to:</span>
            <a href="#camp-summary" className="hover:text-[#1D4ED8]">
              Campaigns
            </a>
            <span aria-hidden="true">·</span>
            <a href="#all-keywords" className="hover:text-[#1D4ED8]">
              All Keywords
            </a>
            <span aria-hidden="true">·</span>
            <a href="#top20-categories" className="hover:text-[#1D4ED8]">
              Top 20 Categories
            </a>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search property, campaign or keyword..."
                className="pl-7 pr-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] w-56"
              />
            </div>

            <button
              type="button"
              onClick={
                subView === 'adTypes'
                  ? () => void handleCopyAdPropsTable()
                  : subView === 'hierarchy'
                  ? () => void handleCopyHierarchy()
                  : () => void handleCopyCannibalization()
              }
              className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-[#1E3A8A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              {copiedMode === 'table' ? (
                <Check className="w-3.5 h-3.5 text-[#0891B2]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedMode === 'table' ? 'Copied' : 'Copy Excel Table'}
            </button>

            {subView === 'adTypes' && (
              <button
                type="button"
                onClick={() => void handleExportAdPropsTable()}
                className="px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:text-white hover:bg-[#1D4ED8] bg-blue-50/50 border border-blue-200 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .xlsx
              </button>
            )}
          </div>
        )}
      </div>

      {subView === 'campaigns' && (
        <div className="flex flex-col gap-5">
          <div id="camp-summary">
            <DataTable
              title="Campaign Performance Summary"
              subtitle="Ad-only metrics (Daily Budget, 7d ROI, CPC / CPM, Avg Rank) — Overall Sales is omitted as it cannot be backtracked to Campaigns"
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
          </div>

          {/* Unified Expandable + Scrollable All Keyword Performance (replaces redundant Keyword Intelligence sub-tab) */}
          <div id="all-keywords" className="flex flex-col gap-3">
            {/* Benchmark & Category Leader Filter Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setKwFilter(kwFilter === 'scalable' ? 'all' : 'scalable')}
                className={`text-left rounded-lg border px-4 py-3 transition-all cursor-pointer ${
                  kwFilter === 'scalable'
                    ? 'border-[#1D4ED8] bg-blue-50/80 ring-1 ring-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#1E3A8A]">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    Scalable (≥ Median ROAS)
                  </span>
                  <span className="tabular-nums">{fmtInt(keywordData.scalableKeywords.length)} kw</span>
                </div>
                <div className="text-lg font-bold text-[#1E3A8A] mt-1 tabular-nums">
                  Median {fmtDecimal2(keywordData.medianRoas)}x ROAS
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {fmtPct(keywordData.scalableSpendSharePct)} of keyword spend above median
                </div>
              </button>

              <button
                type="button"
                onClick={() => setKwFilter(kwFilter === 'ringLights' ? 'all' : 'ringLights')}
                className={`text-left rounded-lg border px-4 py-3 transition-all cursor-pointer ${
                  kwFilter === 'ringLights'
                    ? 'border-[#0891B2] bg-cyan-50/70 ring-1 ring-[#0891B2]'
                    : 'border-[#E2E8F0] bg-white hover:border-cyan-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#0891B2]">
                  <span>Ring Lights Keywords</span>
                  <span className="tabular-nums">{fmtInt(keywordData.ringLightTopKeywords.length)} kw</span>
                </div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  {fmtCurrency(ringLightGmv)} Ad GMV
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Spend {fmtCurrency(ringLightSpend)} · ROAS{' '}
                  {fmtDecimal2(ringLightSpend > 0 ? ringLightGmv / ringLightSpend : 0)}x
                </div>
              </button>

              <button
                type="button"
                onClick={() => setKwFilter(kwFilter === 'selfieSticks' ? 'all' : 'selfieSticks')}
                className={`text-left rounded-lg border px-4 py-3 transition-all cursor-pointer ${
                  kwFilter === 'selfieSticks'
                    ? 'border-[#1D4ED8] bg-blue-50/70 ring-1 ring-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#1D4ED8]">
                  <span>Selfie Sticks Keywords</span>
                  <span className="tabular-nums">{fmtInt(keywordData.selfieStickTopKeywords.length)} kw</span>
                </div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  {fmtCurrency(selfieStickGmv)} Ad GMV
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  Spend {fmtCurrency(selfieStickSpend)} · ROAS{' '}
                  {fmtDecimal2(selfieStickSpend > 0 ? selfieStickGmv / selfieStickSpend : 0)}x
                </div>
              </button>

              <button
                type="button"
                onClick={() => setKwFilter(kwFilter === 'multiCampaign' ? 'all' : 'multiCampaign')}
                className={`text-left rounded-lg border px-4 py-3 transition-all cursor-pointer ${
                  kwFilter === 'multiCampaign'
                    ? 'border-amber-600 bg-amber-50/70 ring-1 ring-amber-600'
                    : 'border-[#E2E8F0] bg-white hover:border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                  <span>Multi-Campaign Keywords</span>
                  <span className="tabular-nums">{fmtInt(multiCampaignKwCount)} kw</span>
                </div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  {fmtCurrency(keywordData.totalKeywordSpend)} Kw Spend
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Click any keyword below to expand its campaigns
                </div>
              </button>
            </div>

            <div
              ref={kwCellHook.containerRef}
              className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
            >
              {/* Table Header + Actions */}
              <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-[#1E3A8A]">
                      All Keyword Performance ({filteredKeywordRows.length})
                    </h4>
                    {kwCellHook.cellCopiedNotice ? (
                      <span className="px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                        Copied selection
                      </span>
                    ) : kwCellHook.selectionSummary ? (
                      <span className="px-2 py-0.5 text-[10.5px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                        {kwCellHook.selectionSummary}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any column header to sort highest-to-lowest · Click any keyword row to expand campaigns · Click any cell + Ctrl+C to copy
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => {
                        kwCellHook.clearSelection();
                        setQuery(e.target.value);
                      }}
                      placeholder="Search keyword or campaign..."
                      className="pl-7 pr-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] w-48"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyKeywordsListRowWise(filteredKeywordRows, 'keywords')}
                    disabled={filteredKeywordRows.length === 0}
                    className="px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-100 bg-blue-50 border border-blue-200 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    title="Copy all filtered keywords one per row"
                  >
                    {copiedMode === 'keywords' ? (
                      <Check className="w-3.5 h-3.5 text-[#0891B2]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedMode === 'keywords'
                      ? 'Copied Keywords'
                      : `Copy Keywords (${filteredKeywordRows.length})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyKeywordTable()}
                    disabled={filteredKeywordRows.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 hover:text-[#1E3A8A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {copiedMode === 'table' ? (
                      <Check className="w-3.5 h-3.5 text-[#0891B2]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedMode === 'table' ? 'Copied' : 'Copy Excel'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExportKeywordTable()}
                    disabled={filteredKeywordRows.length === 0}
                    className="px-2.5 py-1 text-xs font-medium text-[#1D4ED8] hover:text-white hover:bg-[#1D4ED8] bg-blue-50/50 border border-blue-200 rounded-md transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export .xlsx
                  </button>
                </div>
              </div>

              {/* Filter Strip */}
              <div className="px-4 py-2 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: 'all', label: `All (${keywordData.allKeywords.length})` },
                      {
                        id: 'scalable',
                        label: `Scalable ≥ ${fmtDecimal2(keywordData.medianRoas)}x (${keywordData.scalableKeywords.length})`,
                      },
                      { id: 'ringLights', label: `Ring Lights (${keywordData.ringLightTopKeywords.length})` },
                      { id: 'selfieSticks', label: `Selfie Sticks (${keywordData.selfieStickTopKeywords.length})` },
                      { id: 'multiCampaign', label: `Multi-Campaign (${multiCampaignKwCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        kwCellHook.clearSelection();
                        setKwFilter(f.id);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                        kwFilter === f.id
                          ? 'bg-[#1E3A8A] text-white'
                          : 'bg-white text-slate-700 border border-[#E2E8F0] hover:border-blue-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
              </div>

              <div className="overflow-auto max-h-[460px] custom-scrollbar">
                <table className="w-full border-collapse text-[11.5px]">
                  <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_0_#E2E8F0]">
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                      {(
                        [
                          { key: 'keyword', label: 'Keyword (Click to Expand)', align: 'left', minW: 'min-w-[210px]' },
                          { key: 'category', label: 'Category', align: 'left' },
                          { key: 'camp', label: 'Camp', align: 'right' },
                          { key: 'spendShare', label: '% Spend', align: 'right' },
                          { key: 'impr', label: 'Impr', align: 'right' },
                          { key: 'spend', label: 'Spend', align: 'right' },
                          { key: 'sales', label: 'Ad GMV', align: 'right' },
                          { key: 'roas', label: 'ROAS', align: 'right' },
                          { key: 'cpcCpm', label: 'CPC / CPM', align: 'right' },
                          { key: 'rank', label: 'Avg Rank', align: 'right' },
                          { key: 'clicks', label: 'Clicks', align: 'right' },
                          { key: 'ctr', label: 'CTR%', align: 'right' },
                          { key: 'acos', label: 'ACOS%', align: 'right' },
                          { key: 'atc', label: 'ATC', align: 'right' },
                          { key: 'orders', label: 'Orders', align: 'right' },
                        ] as Array<{ key: KeywordSortKey; label: string; align: 'left' | 'right'; minW?: string }>
                      ).map((col) => {
                        const isSorted = kwSortKey === col.key;
                        return (
                          <th
                            key={col.key}
                            className={`px-2 py-2 font-semibold whitespace-nowrap ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            } ${col.minW || ''}`}
                          >
                            <button
                              type="button"
                              onClick={() => handleKwSort(col.key)}
                              title="Click to sort highest to lowest / toggle"
                              className={`inline-flex items-center gap-1 hover:text-[#1E3A8A] cursor-pointer ${
                                isSorted ? 'text-[#1E3A8A] font-bold' : ''
                              }`}
                            >
                              <span>{col.label}</span>
                              {isSorted ? (
                                kwSortDir === 'desc' ? (
                                  <ArrowDown className="w-3 h-3 text-[#1D4ED8]" />
                                ) : (
                                  <ArrowUp className="w-3 h-3 text-[#1D4ED8]" />
                                )
                              ) : (
                                <ArrowUpDown className="w-3 h-3 opacity-50" />
                              )}
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredKeywordRows.length === 0 ? (
                      <tr>
                        <td colSpan={15} className="px-4 py-10 text-center text-slate-500">
                          No keywords match the active filter.
                        </td>
                      </tr>
                    ) : (
                      filteredKeywordRows.map((kw) => {
                        const rIdx = kwFlatCursor++;
                        const isOpen = expandedKeywords.has(kw.keyword);
                        const kwRate = resolveCpcOrCpm(kw.kpis);
                        const cellClass = (cIdx: number, alignRight = true) =>
                          `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                            alignRight ? 'text-right' : 'text-left'
                          } ${
                            kwCellHook.isCellSelected(rIdx, cIdx)
                              ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                              : 'hover:bg-sky-100/75'
                          }`;

                        return (
                          <React.Fragment key={kw.keyword}>
                            <tr className="hover:bg-blue-50/20">
                              <td
                                onClick={(e) => {
                                  kwCellHook.handleCellClick(rIdx, 0, e.shiftKey);
                                  toggleKeywordRow(kw.keyword);
                                }}
                                className={cellClass(0, false)}
                              >
                                <div className="flex items-center gap-1.5 cursor-pointer">
                                  {isOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span className="font-semibold text-[#1E3A8A] hover:underline">
                                    {kw.keyword}
                                  </span>
                                  {kw.aboveMedianRoas && (
                                    <span
                                      title={`ROAS >= median (${fmtDecimal2(keywordData.medianRoas)}x)`}
                                      className="px-1 py-0.5 text-[9.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded shrink-0"
                                    >
                                      SCALE
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 1, e.shiftKey)} className={cellClass(1, false)}>
                                <span className="text-slate-600">{kw.primaryCategory}</span>
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 2, e.shiftKey)} className={cellClass(2)}>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleKeywordRow(kw.keyword);
                                  }}
                                  className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                                >
                                  {kw.campaignCount}
                                </button>
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 3, e.shiftKey)} className={cellClass(3)}>
                                {fmtPct(kw.spendSharePct)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 4, e.shiftKey)} className={cellClass(4)}>
                                {fmtInt(kw.kpis.impressions)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 5, e.shiftKey)} className={cellClass(5)}>
                                {fmtCurrency(kw.kpis.adSpend)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 6, e.shiftKey)} className={cellClass(6)}>
                                <span className="font-semibold text-slate-900">{fmtCurrency(kw.kpis.adSales)}</span>
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 7, e.shiftKey)} className={cellClass(7)}>
                                <span className={kw.aboveMedianRoas ? 'font-bold text-emerald-700' : 'font-semibold text-[#1E3A8A]'}>
                                  {fmtDecimal2(kw.kpis.adRoas)}x
                                </span>
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 8, e.shiftKey)} className={cellClass(8)}>
                                {kwRate.value !== null ? (
                                  <span className="inline-flex items-baseline gap-1">
                                    <span>{fmtCurrency(kwRate.value)}</span>
                                    <span className="text-[10px] font-semibold text-slate-400">{kwRate.kind}</span>
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 9, e.shiftKey)} className={cellClass(9)}>
                                {fmtRank(kw.kpis.avgAdRank)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 10, e.shiftKey)} className={cellClass(10)}>
                                {fmtInt(kw.kpis.clicks)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 11, e.shiftKey)} className={cellClass(11)}>
                                {fmtPct(kw.kpis.ctr)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 12, e.shiftKey)} className={cellClass(12)}>
                                {fmtPct(kw.kpis.acos)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 13, e.shiftKey)} className={cellClass(13)}>
                                {fmtInt(kw.kpis.atc)}
                              </td>
                              <td onClick={(e) => kwCellHook.handleCellClick(rIdx, 14, e.shiftKey)} className={cellClass(14)}>
                                {fmtInt(kw.kpis.adOrders)}
                              </td>
                            </tr>

                            {isOpen &&
                              kw.campaigns.map((camp) => {
                                const crIdx = kwFlatCursor++;
                                const cRate = resolveCpcOrCpm(camp.kpis);
                                const childClass = (cIdx: number, alignRight = true) =>
                                  `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                                    alignRight ? 'text-right text-slate-700' : 'text-left text-slate-800'
                                  } ${
                                    kwCellHook.isCellSelected(crIdx, cIdx)
                                      ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                                      : 'hover:bg-sky-100/75'
                                  }`;

                                return (
                                  <tr key={`${kw.keyword}-${camp.campaignName}`} className="bg-blue-50/35">
                                    <td
                                      onClick={(e) => kwCellHook.handleCellClick(crIdx, 0, e.shiftKey)}
                                      className={`pl-7 ${childClass(0, false)}`}
                                    >
                                      <span className="font-medium text-slate-900">{camp.campaignName}</span>
                                    </td>
                                    <td
                                      onClick={(e) => kwCellHook.handleCellClick(crIdx, 1, e.shiftKey)}
                                      className={childClass(1, false)}
                                    >
                                      <span className="text-[10.5px] text-slate-500">
                                        {camp.adProperty} · {camp.matchType}
                                      </span>
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 2, e.shiftKey)} className={childClass(2)}>
                                      <span className="text-[10.5px] text-slate-500">{camp.status}</span>
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 3, e.shiftKey)} className={childClass(3)}>
                                      {fmtPct(camp.spendShareInKeywordPct)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 4, e.shiftKey)} className={childClass(4)}>
                                      {fmtInt(camp.kpis.impressions)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 5, e.shiftKey)} className={childClass(5)}>
                                      {fmtCurrency(camp.kpis.adSpend)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 6, e.shiftKey)} className={childClass(6)}>
                                      {fmtCurrency(camp.kpis.adSales)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 7, e.shiftKey)} className={childClass(7)}>
                                      {fmtDecimal2(camp.kpis.adRoas)}x
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 8, e.shiftKey)} className={childClass(8)}>
                                      {cRate.value !== null ? (
                                        <span className="inline-flex items-baseline gap-1">
                                          <span>{fmtCurrency(cRate.value)}</span>
                                          <span className="text-[10px] font-semibold text-slate-400">{cRate.kind}</span>
                                        </span>
                                      ) : (
                                        '—'
                                      )}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 9, e.shiftKey)} className={childClass(9)}>
                                      {fmtRank(camp.kpis.avgAdRank)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 10, e.shiftKey)} className={childClass(10)}>
                                      {fmtInt(camp.kpis.clicks)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 11, e.shiftKey)} className={childClass(11)}>
                                      {fmtPct(camp.kpis.ctr)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 12, e.shiftKey)} className={childClass(12)}>
                                      {fmtPct(camp.kpis.acos)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 13, e.shiftKey)} className={childClass(13)}>
                                      {fmtInt(camp.kpis.atc)}
                                    </td>
                                    <td onClick={(e) => kwCellHook.handleCellClick(crIdx, 14, e.shiftKey)} className={childClass(14)}>
                                      {fmtInt(camp.kpis.adOrders)}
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
          </div>

          <div id="top20-categories" className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <DataTable
              title={`Top 20 Keywords — Selfie Sticks (${keywordData.selfieStickTop20.length})`}
              subtitle="Scrollable top 20 Selfie Sticks keywords · Click any column header to sort highest-to-lowest"
              data={keywordData.selfieStickTop20}
              columns={categoryTopKeywordCols}
              searchPlaceholder="Filter Selfie Sticks keywords..."
              searchFilter={(r, q) => r.keyword.toLowerCase().includes(q)}
              defaultSortKey="sales"
              defaultSortDir="desc"
              maxBodyHeight="max-h-[380px]"
              showAllByDefault
              exportFileName="Instamart_Top20_Selfie_Sticks_Keywords"
              headerExtra={
                <button
                  type="button"
                  onClick={() => void handleCopyKeywordsListRowWise(keywordData.selfieStickTop20, 'selfieKw')}
                  disabled={keywordData.selfieStickTop20.length === 0}
                  className="px-2.5 py-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-100 bg-blue-50 border border-blue-200 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  title="Copy Top 20 Selfie Sticks keywords row-wise"
                >
                  {copiedMode === 'selfieKw' ? (
                    <Check className="w-3.5 h-3.5 text-[#0891B2]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedMode === 'selfieKw' ? 'Copied' : `Copy Keywords (${keywordData.selfieStickTop20.length})`}
                </button>
              }
            />

            <DataTable
              title={`Top 20 Keywords — Ring Lights (${keywordData.ringLightTop20.length})`}
              subtitle="Scrollable top 20 Ring Lights keywords · Click any column header to sort highest-to-lowest"
              data={keywordData.ringLightTop20}
              columns={categoryTopKeywordCols}
              searchPlaceholder="Filter Ring Lights keywords..."
              searchFilter={(r, q) => r.keyword.toLowerCase().includes(q)}
              defaultSortKey="sales"
              defaultSortDir="desc"
              maxBodyHeight="max-h-[380px]"
              showAllByDefault
              exportFileName="Instamart_Top20_Ring_Lights_Keywords"
              headerExtra={
                <button
                  type="button"
                  onClick={() => void handleCopyKeywordsListRowWise(keywordData.ringLightTop20, 'ringKw')}
                  disabled={keywordData.ringLightTop20.length === 0}
                  className="px-2.5 py-1 text-xs font-semibold text-[#0891B2] hover:bg-cyan-100 bg-cyan-50 border border-cyan-200 rounded-md flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  title="Copy Top 20 Ring Lights keywords row-wise"
                >
                  {copiedMode === 'ringKw' ? (
                    <Check className="w-3.5 h-3.5 text-[#0891B2]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedMode === 'ringKw' ? 'Copied' : `Copy Keywords (${keywordData.ringLightTop20.length})`}
                </button>
              }
            />
          </div>
        </div>
      )}

      {subView === 'adTypes' && (
        <div
          ref={adPropCellHook.containerRef}
          className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Click the arrow next to any keyword-targeted Ad Property / Match Type to view keywords sorted by highest Ad Spend. Display / non-keyword properties expand to nothing.
            </span>
            {adPropCellHook.cellCopiedNotice ? (
              <span className="px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                Copied selection
              </span>
            ) : adPropCellHook.selectionSummary ? (
              <span className="px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                {adPropCellHook.selectionSummary}
              </span>
            ) : null}
          </div>

          <div className="overflow-auto max-h-[540px] custom-scrollbar">
            <table className="w-full border-collapse text-[11.5px]">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_0_#E2E8F0]">
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  {(
                    [
                      { key: 'name', label: 'Ad Property & Match Type', align: 'left', minW: 'min-w-[260px]' },
                      { key: 'spendShare', label: 'Spend%', align: 'right' },
                      { key: 'impr', label: 'Impr', align: 'right' },
                      { key: 'spend', label: 'Spend', align: 'right' },
                      { key: 'sales', label: 'Ad GMV', align: 'right' },
                      { key: 'roas', label: 'ROAS', align: 'right' },
                      { key: 'cpcCpm', label: 'CPC / CPM', align: 'right' },
                      { key: 'rank', label: 'Avg Rank', align: 'right' },
                      { key: 'clicks', label: 'Clicks', align: 'right' },
                      { key: 'ctr', label: 'CTR%', align: 'right' },
                      { key: 'acos', label: 'ACOS%', align: 'right' },
                      { key: 'atc', label: 'ATC', align: 'right' },
                      { key: 'orders', label: 'Orders', align: 'right' },
                    ] as Array<{ key: AdPropSortKey; label: string; align: 'left' | 'right'; minW?: string }>
                  ).map((col) => {
                    const isSorted = adPropSortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`px-2 py-2 font-semibold whitespace-nowrap ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        } ${col.minW || ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => handleAdPropSort(col.key)}
                          title="Click to sort highest to lowest / toggle"
                          className={`inline-flex items-center gap-1 hover:text-[#1E3A8A] cursor-pointer ${
                            isSorted ? 'text-[#1E3A8A] font-bold' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            adPropSortDir === 'desc' ? (
                              <ArrowDown className="w-3 h-3 text-[#1D4ED8]" />
                            ) : (
                              <ArrowUp className="w-3 h-3 text-[#1D4ED8]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-50" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredAdProperties.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="px-4 py-10 text-center text-slate-500">
                      No Ad Property records match your search.
                    </td>
                  </tr>
                ) : (
                  filteredAdProperties.map((prop) => {
                    const rIdx = adPropFlatCursor++;
                    const isExpandable = prop.hasKeywords && prop.keywords.length > 0;
                    const isOpen = isExpandable && expandedAdProps.has(prop.adTypeCombined);
                    const pRate = resolveCpcOrCpm(prop.kpis);
                    const cellClass = (cIdx: number, alignRight = true) =>
                      `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                        alignRight ? 'text-right' : 'text-left'
                      } ${
                        adPropCellHook.isCellSelected(rIdx, cIdx)
                          ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                          : 'hover:bg-sky-100/75'
                      }`;

                    return (
                      <React.Fragment key={prop.adTypeCombined}>
                        <tr className="hover:bg-blue-50/20 font-medium">
                          <td
                            onClick={(e) => {
                              adPropCellHook.handleCellClick(rIdx, 0, e.shiftKey);
                              if (isExpandable) toggleAdProperty(prop);
                            }}
                            className={`${isExpandable ? 'cursor-pointer' : ''} ${cellClass(0, false)}`}
                          >
                            <div className="flex items-center gap-1.5">
                              {isExpandable ? (
                                isOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                )
                              ) : (
                                <span className="w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{prop.adTypeCombined}</span>
                              {isExpandable && (
                                <span className="text-[10.5px] text-slate-500 font-normal">
                                  · {fmtInt(prop.keywordCount)} kw
                                </span>
                              )}
                            </div>
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 1, e.shiftKey)} className={cellClass(1)}>
                            {fmtPct(prop.spendSharePct)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 2, e.shiftKey)} className={cellClass(2)}>
                            {fmtInt(prop.kpis.impressions)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 3, e.shiftKey)} className={cellClass(3)}>
                            {fmtCurrency(prop.kpis.adSpend)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 4, e.shiftKey)} className={cellClass(4)}>
                            <span className="font-semibold text-slate-900">{fmtCurrency(prop.kpis.adSales)}</span>
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 5, e.shiftKey)} className={cellClass(5)}>
                            <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(prop.kpis.adRoas)}x</span>
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 6, e.shiftKey)} className={cellClass(6)}>
                            {pRate.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(pRate.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{pRate.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 7, e.shiftKey)} className={cellClass(7)}>
                            {fmtRank(prop.kpis.avgAdRank)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 8, e.shiftKey)} className={cellClass(8)}>
                            {fmtInt(prop.kpis.clicks)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 9, e.shiftKey)} className={cellClass(9)}>
                            {fmtPct(prop.kpis.ctr)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 10, e.shiftKey)} className={cellClass(10)}>
                            {fmtPct(prop.kpis.acos)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 11, e.shiftKey)} className={cellClass(11)}>
                            {fmtInt(prop.kpis.atc)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 12, e.shiftKey)} className={cellClass(12)}>
                            {fmtInt(prop.kpis.adOrders)}
                          </td>
                        </tr>

                        {isOpen &&
                          prop.keywords.map((kw, idx) => {
                            const krIdx = adPropFlatCursor++;
                            const kRate = resolveCpcOrCpm(kw.kpis);
                            const kCellClass = (cIdx: number, alignRight = true) =>
                              `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                                alignRight ? 'text-right text-slate-700' : 'text-left text-slate-800'
                              } ${
                                adPropCellHook.isCellSelected(krIdx, cIdx)
                                  ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                                  : 'hover:bg-sky-100/75'
                              }`;

                            return (
                              <tr key={`${prop.adTypeCombined}-${kw.keyword}-${idx}`} className="bg-[#F8FAFC]/90">
                                <td
                                  onClick={(e) => adPropCellHook.handleCellClick(krIdx, 0, e.shiftKey)}
                                  className={`pl-8 ${kCellClass(0, false)}`}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openKeywordCampaignBreakdown(kw.keyword);
                                    }}
                                    title="Inspect all campaigns using this keyword"
                                    className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                                  >
                                    {kw.keyword}
                                  </button>
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 1, e.shiftKey)} className={kCellClass(1)}>
                                  <span className="text-[11px] text-slate-500">
                                    {fmtPct(kw.spendShareInPropertyPct)}
                                  </span>
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 2, e.shiftKey)} className={kCellClass(2)}>
                                  {fmtInt(kw.kpis.impressions)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 3, e.shiftKey)} className={kCellClass(3)}>
                                  {fmtCurrency(kw.kpis.adSpend)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 4, e.shiftKey)} className={kCellClass(4)}>
                                  {fmtCurrency(kw.kpis.adSales)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 5, e.shiftKey)} className={kCellClass(5)}>
                                  {fmtDecimal2(kw.kpis.adRoas)}x
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 6, e.shiftKey)} className={kCellClass(6)}>
                                  {kRate.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(kRate.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{kRate.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 7, e.shiftKey)} className={kCellClass(7)}>
                                  {fmtRank(kw.kpis.avgAdRank)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 8, e.shiftKey)} className={kCellClass(8)}>
                                  {fmtInt(kw.kpis.clicks)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 9, e.shiftKey)} className={kCellClass(9)}>
                                  {fmtPct(kw.kpis.ctr)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 10, e.shiftKey)} className={kCellClass(10)}>
                                  {fmtPct(kw.kpis.acos)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 11, e.shiftKey)} className={kCellClass(11)}>
                                  {fmtInt(kw.kpis.atc)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 12, e.shiftKey)} className={kCellClass(12)}>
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

      {subView === 'hierarchy' && (
        <div
          ref={hierarchyCellHook.containerRef}
          className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-2 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Click a campaign to expand its keywords · Click any keyword link to inspect all campaigns running that keyword · Click any cell + Ctrl+C to copy
            </span>
            {hierarchyCellHook.cellCopiedNotice ? (
              <span className="px-2 py-0.5 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                Copied selection
              </span>
            ) : hierarchyCellHook.selectionSummary ? (
              <span className="px-2 py-0.5 font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                {hierarchyCellHook.selectionSummary}
              </span>
            ) : null}
          </div>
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
                    const rIdx = hierarchyFlatCursor++;
                    const isOpen = expandedCampaigns.has(camp.campaignName);
                    const campCpcCpm = resolveCpcOrCpm(camp.kpis);
                    const hCellClass = (cIdx: number, alignRight = true) =>
                      `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                        alignRight ? 'text-right' : 'text-left'
                      } ${
                        hierarchyCellHook.isCellSelected(rIdx, cIdx)
                          ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                          : 'hover:bg-sky-100/75'
                      }`;

                    return (
                      <React.Fragment key={camp.campaignName}>
                        <tr className="hover:bg-blue-50/20 font-medium">
                          <td
                            onClick={(e) => {
                              hierarchyCellHook.handleCellClick(rIdx, 0, e.shiftKey);
                              toggleCampaign(camp.campaignName);
                            }}
                            className={`cursor-pointer ${hCellClass(0, false)}`}
                          >
                            <div className="flex items-center gap-1.5">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{camp.campaignName}</span>
                              <span className="text-[10.5px] text-slate-500">· {camp.keywordCount} kw</span>
                            </div>
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 1, e.shiftKey)} className={hCellClass(1, false)}>
                            <span className="text-slate-600">{camp.adTypeCombined}</span>
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 2, e.shiftKey)} className={hCellClass(2)}>
                            {fmtInt(camp.kpis.impressions)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 3, e.shiftKey)} className={hCellClass(3)}>
                            {fmtCurrency(camp.kpis.adSpend)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 4, e.shiftKey)} className={hCellClass(4)}>
                            <span className="font-semibold text-slate-900">{fmtCurrency(camp.kpis.adSales)}</span>
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 5, e.shiftKey)} className={hCellClass(5)}>
                            <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(camp.kpis.adRoas)}x</span>
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 6, e.shiftKey)} className={hCellClass(6)}>
                            {campCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(campCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{campCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 7, e.shiftKey)} className={hCellClass(7)}>
                            {fmtRank(camp.kpis.avgAdRank)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 8, e.shiftKey)} className={hCellClass(8)}>
                            {fmtInt(camp.kpis.clicks)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 9, e.shiftKey)} className={hCellClass(9)}>
                            {fmtPct(camp.kpis.ctr)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 10, e.shiftKey)} className={hCellClass(10)}>
                            {fmtPct(camp.kpis.acos)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 11, e.shiftKey)} className={hCellClass(11)}>
                            {fmtInt(camp.kpis.atc)}
                          </td>
                          <td onClick={(e) => hierarchyCellHook.handleCellClick(rIdx, 12, e.shiftKey)} className={hCellClass(12)}>
                            {fmtInt(camp.kpis.adOrders)}
                          </td>
                        </tr>
                        {isOpen &&
                          camp.keywords.map((kw, idx) => {
                            const krIdx = hierarchyFlatCursor++;
                            const kwCpcCpm = resolveCpcOrCpm(kw.kpis);
                            const kCellClass = (cIdx: number, alignRight = true) =>
                              `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                                alignRight ? 'text-right text-slate-700' : 'text-left text-slate-800'
                              } ${
                                hierarchyCellHook.isCellSelected(krIdx, cIdx)
                                  ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                                  : 'hover:bg-sky-100/75'
                              }`;

                            return (
                              <tr key={`${camp.campaignName}-${kw.keyword}-${idx}`} className="bg-[#F8FAFC]/80">
                                <td
                                  onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 0, e.shiftKey)}
                                  className={`pl-7 ${kCellClass(0, false)}`}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openKeywordCampaignBreakdown(kw.keyword);
                                    }}
                                    title="Inspect all campaigns using this keyword"
                                    className="font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                                  >
                                    {kw.keyword}
                                  </button>
                                  <span className="ml-2 text-[10.5px] text-slate-500 tabular-nums">
                                    · {fmtPct(kw.spendShareInCampaignPct)} spend
                                  </span>
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 1, e.shiftKey)} className={kCellClass(1, false)}>
                                  <span className="text-slate-500">
                                    {kw.adProperty} · {kw.matchType}
                                  </span>
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 2, e.shiftKey)} className={kCellClass(2)}>
                                  {fmtInt(kw.kpis.impressions)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 3, e.shiftKey)} className={kCellClass(3)}>
                                  {fmtCurrency(kw.kpis.adSpend)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 4, e.shiftKey)} className={kCellClass(4)}>
                                  {fmtCurrency(kw.kpis.adSales)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 5, e.shiftKey)} className={kCellClass(5)}>
                                  {fmtDecimal2(kw.kpis.adRoas)}x
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 6, e.shiftKey)} className={kCellClass(6)}>
                                  {kwCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(kwCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{kwCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 7, e.shiftKey)} className={kCellClass(7)}>
                                  {fmtRank(kw.kpis.avgAdRank)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 8, e.shiftKey)} className={kCellClass(8)}>
                                  {fmtInt(kw.kpis.clicks)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 9, e.shiftKey)} className={kCellClass(9)}>
                                  {fmtPct(kw.kpis.ctr)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 10, e.shiftKey)} className={kCellClass(10)}>
                                  {fmtPct(kw.kpis.acos)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 11, e.shiftKey)} className={kCellClass(11)}>
                                  {fmtInt(kw.kpis.atc)}
                                </td>
                                <td onClick={(e) => hierarchyCellHook.handleCellClick(krIdx, 12, e.shiftKey)} className={kCellClass(12)}>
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
        <div
          ref={overlapCellHook.containerRef}
          className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Keywords targeted by 2 or more distinct Instamart campaigns. Click any keyword row to inspect competing campaigns · Click any cell + Ctrl+C to copy.
            </span>
            {overlapCellHook.cellCopiedNotice ? (
              <span className="px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                Copied selection
              </span>
            ) : overlapCellHook.selectionSummary ? (
              <span className="px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                {overlapCellHook.selectionSummary}
              </span>
            ) : null}
          </div>
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  <th className="px-2 py-2 text-left font-semibold min-w-[220px]">Overlapping Keyword</th>
                  <th className="px-2 py-2 text-right font-semibold">Camp</th>
                  <th className="px-2 py-2 text-left font-semibold">Severity</th>
                  <th className="px-2 py-2 text-right font-semibold">Top Share%</th>
                  <th className="px-2 py-2 text-right font-semibold">Impr</th>
                  <th className="px-2 py-2 text-right font-semibold">Spend</th>
                  <th className="px-2 py-2 text-right font-semibold">Ad GMV</th>
                  <th className="px-2 py-2 text-right font-semibold">ROAS</th>
                  <th className="px-2 py-2 text-right font-semibold">CPC / CPM</th>
                  <th className="px-2 py-2 text-right font-semibold">Clicks</th>
                  <th className="px-2 py-2 text-right font-semibold">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredCannibalization.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-10 text-center text-slate-500">
                      No multi-campaign keyword overlap detected in the active filter scope.
                    </td>
                  </tr>
                ) : (
                  filteredCannibalization.map((item) => {
                    const rIdx = overlapFlatCursor++;
                    const isOpen = expandedOverlapKeywords.has(item.keyword);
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
                    const oCellClass = (cIdx: number, alignRight = true) =>
                      `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                        alignRight ? 'text-right' : 'text-left'
                      } ${
                        overlapCellHook.isCellSelected(rIdx, cIdx)
                          ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                          : 'hover:bg-sky-100/75'
                      }`;

                    return (
                      <React.Fragment key={item.keyword}>
                        <tr className="hover:bg-blue-50/20">
                          <td
                            onClick={(e) => {
                              overlapCellHook.handleCellClick(rIdx, 0, e.shiftKey);
                              toggleOverlapKeyword(item.keyword);
                            }}
                            className={`cursor-pointer ${oCellClass(0, false)}`}
                          >
                            <div className="flex items-center gap-1.5">
                              {isOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="font-semibold text-[#1E3A8A]">{item.keyword}</span>
                            </div>
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 1, e.shiftKey)} className={oCellClass(1)}>
                            {item.campaignCount}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 2, e.shiftKey)} className={`${oCellClass(2, false)} ${sevColor}`}>
                            {item.severity} Overlap
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 3, e.shiftKey)} className={oCellClass(3)}>
                            {fmtPct(item.topCampaignSharePct)}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 4, e.shiftKey)} className={oCellClass(4)}>
                            {fmtInt(item.totalImpressions)}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 5, e.shiftKey)} className={oCellClass(5)}>
                            {fmtCurrency(item.totalSpend)}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 6, e.shiftKey)} className={oCellClass(6)}>
                            {fmtCurrency(item.totalSales)}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 7, e.shiftKey)} className={`${oCellClass(7)} font-semibold text-[#1E3A8A]`}>
                            {fmtDecimal2(item.blendedRoas)}x
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 8, e.shiftKey)} className={oCellClass(8)}>
                            {itemCpcCpm.value !== null ? (
                              <span className="inline-flex items-baseline gap-1">
                                <span>{fmtCurrency(itemCpcCpm.value)}</span>
                                <span className="text-[10px] font-semibold text-slate-400">{itemCpcCpm.kind}</span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 9, e.shiftKey)} className={oCellClass(9)}>
                            {fmtInt(item.totalClicks)}
                          </td>
                          <td onClick={(e) => overlapCellHook.handleCellClick(rIdx, 10, e.shiftKey)} className={oCellClass(10)}>
                            {fmtInt(item.totalOrders)}
                          </td>
                        </tr>
                        {isOpen &&
                          item.campaigns.map((c) => {
                            const crIdx = overlapFlatCursor++;
                            const cCpcCpm = resolveCpcOrCpm(c);
                            const ocCellClass = (cIdx: number, alignRight = true) =>
                              `px-2 py-1.5 align-middle whitespace-nowrap tabular-nums leading-4 cursor-cell transition-colors ${
                                alignRight ? 'text-right text-slate-700' : 'text-left text-slate-800'
                              } ${
                                overlapCellHook.isCellSelected(crIdx, cIdx)
                                  ? 'bg-blue-100/90 ring-1 ring-inset ring-[#1D4ED8] text-[#0F172A]'
                                  : 'hover:bg-sky-100/75'
                              }`;

                            return (
                              <tr key={`${item.keyword}-${c.campaignName}`} className="bg-[#F8FAFC]/80">
                                <td
                                  onClick={(e) => overlapCellHook.handleCellClick(crIdx, 0, e.shiftKey)}
                                  className={`pl-7 ${ocCellClass(0, false)}`}
                                  colSpan={2}
                                >
                                  <span className="font-medium">{c.campaignName}</span>
                                  <span className="ml-2 text-[10.5px] text-slate-500">· {c.matchType}</span>
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 1, e.shiftKey)} className={`${ocCellClass(1, false)} text-slate-500`}>
                                  Rank {fmtRank(c.avgRank)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 2, e.shiftKey)} className={ocCellClass(2)}>
                                  {fmtPct(c.spendSharePct)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 3, e.shiftKey)} className={ocCellClass(3)}>
                                  {fmtInt(c.impressions)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 4, e.shiftKey)} className={ocCellClass(4)}>
                                  {fmtCurrency(c.adSpend)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 5, e.shiftKey)} className={ocCellClass(5)}>
                                  {fmtCurrency(c.adSales)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 6, e.shiftKey)} className={`${ocCellClass(6)} text-slate-800`}>
                                  {fmtDecimal2(c.roas)}x
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 7, e.shiftKey)} className={ocCellClass(7)}>
                                  {cCpcCpm.value !== null ? (
                                    <span className="inline-flex items-baseline gap-1">
                                      <span>{fmtCurrency(cCpcCpm.value)}</span>
                                      <span className="text-[10px] font-semibold text-slate-400">{cCpcCpm.kind}</span>
                                    </span>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 8, e.shiftKey)} className={ocCellClass(8)}>
                                  {fmtInt(c.clicks)}
                                </td>
                                <td onClick={(e) => overlapCellHook.handleCellClick(crIdx, 9, e.shiftKey)} className={ocCellClass(9)}>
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
