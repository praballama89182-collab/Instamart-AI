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
} from 'lucide-react';
import type {
  AdPropertyHierarchyNode,
  AdPropertyKeywordChild,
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
import { buildAdPropertyKeywordsHierarchy } from '@/src/analytics/adPropertyKeywordsAnalytics';
import { copyTableToClipboard } from '@/src/utils/clipboardCopy';
import { useSpreadsheetCellCopy } from '@/src/utils/useSpreadsheetCellCopy';
import { exportMomWorkbook, exportSingleSheetExcel } from '@/src/utils/excelExport';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank, resolveCpcOrCpm } from '@/src/utils/formatters';
import { DataTable, type TableColumn } from '@/src/components/DataTable';
import { useVoice } from '@/src/voice/VoiceContext';

interface MomAnalyticsTabProps {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
}

type AdPropMomSortKey =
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
  | 'orders'
  | 'roasDelta';

interface EnrichedAdPropKeyword extends AdPropertyKeywordChild {
  momRoasDelta: number | null;
}

interface EnrichedAdPropNode extends Omit<AdPropertyHierarchyNode, 'keywords'> {
  momRoasDelta: number | null;
  keywords: EnrichedAdPropKeyword[];
  forceExpandedBySearch?: boolean;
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

  // Expandable Ad Property / Match Type MoM controls
  const [adPropSearch, setAdPropSearch] = useState('');
  const [expandedAdProps, setExpandedAdProps] = useState<Set<string>>(new Set());
  const [adPropSortKey, setAdPropSortKey] = useState<AdPropMomSortKey>('spend');
  const [adPropSortDir, setAdPropSortDir] = useState<'asc' | 'desc'>('desc');
  const [copiedAdProp, setCopiedAdProp] = useState(false);
  const [isExportingAdProp, setIsExportingAdProp] = useState(false);
  const { subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    if (subViewRequest?.tab === 'mom') {
      const sv = subViewRequest.subView;
      if (DIMENSION_OPTIONS.some((d) => d.key === sv)) {
        setSelectedDimension(sv as AdDimensionKey);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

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

  const scopedPeriodData = useMemo(() => {
    const curAds = activeFocusYm ? adRows.filter((r) => r.YearMonth === activeFocusYm) : adRows;
    const curSales = activeFocusYm ? salesRows.filter((s) => s.YearMonth === activeFocusYm) : salesRows;
    const pAds = priorYm ? adRows.filter((r) => r.YearMonth === priorYm) : [];
    const pSales = priorYm ? salesRows.filter((s) => s.YearMonth === priorYm) : [];
    return { curAds, curSales, pAds, pSales };
  }, [adRows, salesRows, activeFocusYm, priorYm]);

  const dimensionRows = useMemo(
    () =>
      buildDimensionSummary(
        scopedPeriodData.curAds,
        scopedPeriodData.curSales,
        selectedDimension,
        attributionMode,
        scopedPeriodData.pAds,
        scopedPeriodData.pSales
      ),
    [scopedPeriodData, selectedDimension, attributionMode]
  );

  const adPropertyHierarchy = useMemo<EnrichedAdPropNode[]>(() => {
    const curNodes = buildAdPropertyKeywordsHierarchy(scopedPeriodData.curAds, attributionMode);
    const priorNodes = priorYm
      ? buildAdPropertyKeywordsHierarchy(scopedPeriodData.pAds, attributionMode)
      : [];

    const priorPropRoas = new Map<string, number>();
    const priorPropKwRoas = new Map<string, number>();
    for (const pNode of priorNodes) {
      const pKey = pNode.adTypeCombined.toLowerCase();
      priorPropRoas.set(pKey, pNode.kpis.adRoas);
      for (const kw of pNode.keywords) {
        priorPropKwRoas.set(`${pKey}|||${kw.keyword.toLowerCase()}`, kw.kpis.adRoas);
      }
    }

    return curNodes.map((node) => {
      const pKey = node.adTypeCombined.toLowerCase();
      const prevRoas = priorPropRoas.get(pKey);
      const momRoasDelta = prevRoas !== undefined ? node.kpis.adRoas - prevRoas : null;

      const enrichedKws: EnrichedAdPropKeyword[] = node.keywords.map((kw) => {
        const prevKwRoas = priorPropKwRoas.get(`${pKey}|||${kw.keyword.toLowerCase()}`);
        return {
          ...kw,
          momRoasDelta: prevKwRoas !== undefined ? kw.kpis.adRoas - prevKwRoas : null,
        };
      });

      return {
        ...node,
        momRoasDelta,
        keywords: enrichedKws,
      };
    });
  }, [scopedPeriodData, priorYm, attributionMode]);

  const getAdPropSortVal = useCallback(
    (node: EnrichedAdPropNode, key: AdPropMomSortKey): string | number | null => {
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
        case 'orders':
          return node.kpis.adOrders;
        case 'roasDelta':
          return node.momRoasDelta;
      }
    },
    []
  );

  const filteredAdProperties = useMemo<EnrichedAdPropNode[]>(() => {
    const q = adPropSearch.trim().toLowerCase();
    const matched: EnrichedAdPropNode[] = [];

    for (const node of adPropertyHierarchy) {
      if (!q) {
        matched.push(node);
        continue;
      }
      const propMatches = node.adTypeCombined.toLowerCase().includes(q);
      const matchingKws = node.keywords.filter((k) => k.keyword.toLowerCase().includes(q));
      if (propMatches) {
        matched.push(node);
      } else if (matchingKws.length > 0) {
        matched.push({
          ...node,
          keywords: matchingKws,
          forceExpandedBySearch: true,
        });
      }
    }

    return [...matched].sort((a, b) => {
      const av = getAdPropSortVal(a, adPropSortKey);
      const bv = getAdPropSortVal(b, adPropSortKey);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return adPropSortDir === 'asc' ? av - bv : bv - av;
      }
      return adPropSortDir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [adPropertyHierarchy, adPropSearch, adPropSortKey, adPropSortDir, getAdPropSortVal]);

  const handleAdPropSort = (key: AdPropMomSortKey) => {
    if (adPropSortKey === key) {
      setAdPropSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setAdPropSortKey(key);
      setAdPropSortDir(key === 'name' || key === 'rank' ? 'asc' : 'desc');
    }
  };

  const toggleAdProperty = (node: EnrichedAdPropNode) => {
    if (!node.hasKeywords || node.keywords.length === 0) return;
    setExpandedAdProps((prev) => {
      const next = new Set(prev);
      if (next.has(node.adTypeCombined)) next.delete(node.adTypeCombined);
      else next.add(node.adTypeCombined);
      return next;
    });
  };

  const expandablePropNames = useMemo(
    () =>
      filteredAdProperties
        .filter((p) => p.hasKeywords && p.keywords.length > 0)
        .map((p) => p.adTypeCombined),
    [filteredAdProperties]
  );

  const allAdPropsExpanded =
    expandablePropNames.length > 0 &&
    expandablePropNames.every((name) => expandedAdProps.has(name));

  const toggleExpandAllAdProps = () => {
    if (allAdPropsExpanded) {
      setExpandedAdProps(new Set());
    } else {
      setExpandedAdProps(new Set(expandablePropNames));
    }
  };

  const adPropFlatRows = useMemo(() => {
    const out: Array<Array<string | number | null>> = [];
    for (const prop of filteredAdProperties) {
      const pRate = resolveCpcOrCpm(prop.kpis);
      out.push([
        prop.adTypeCombined,
        `${prop.spendSharePct.toFixed(2)}%`,
        prop.kpis.impressions,
        Number(prop.kpis.adSpend.toFixed(2)),
        Number(prop.kpis.adSales.toFixed(2)),
        Number(prop.kpis.adRoas.toFixed(2)),
        pRate.value !== null ? Number(pRate.value.toFixed(2)) : '—',
        prop.kpis.avgAdRank !== null ? Number(prop.kpis.avgAdRank.toFixed(1)) : '—',
        prop.kpis.clicks,
        `${prop.kpis.ctr.toFixed(2)}%`,
        `${prop.kpis.acos.toFixed(2)}%`,
        prop.kpis.adOrders,
        prop.momRoasDelta !== null ? Number(prop.momRoasDelta.toFixed(2)) : '—',
      ]);
      const isExpandable = prop.hasKeywords && prop.keywords.length > 0;
      const isOpen =
        isExpandable && (prop.forceExpandedBySearch || expandedAdProps.has(prop.adTypeCombined));
      if (isOpen) {
        for (const kw of prop.keywords) {
          const kRate = resolveCpcOrCpm(kw.kpis);
          out.push([
            kw.keyword,
            `${kw.spendShareInPropertyPct.toFixed(2)}%`,
            kw.kpis.impressions,
            Number(kw.kpis.adSpend.toFixed(2)),
            Number(kw.kpis.adSales.toFixed(2)),
            Number(kw.kpis.adRoas.toFixed(2)),
            kRate.value !== null ? Number(kRate.value.toFixed(2)) : '—',
            kw.kpis.avgAdRank !== null ? Number(kw.kpis.avgAdRank.toFixed(1)) : '—',
            kw.kpis.clicks,
            `${kw.kpis.ctr.toFixed(2)}%`,
            `${kw.kpis.acos.toFixed(2)}%`,
            kw.kpis.adOrders,
            kw.momRoasDelta !== null ? Number(kw.momRoasDelta.toFixed(2)) : '—',
          ]);
        }
      }
    }
    return out;
  }, [filteredAdProperties, expandedAdProps]);

  const adPropCellHook = useSpreadsheetCellCopy(
    useCallback((r: number, c: number) => adPropFlatRows[r]?.[c] ?? '', [adPropFlatRows])
  );

  const handleCopyAdProps = async () => {
    const headers = [
      'Ad Property / Keyword',
      'Spend %',
      'Impr',
      'Spend',
      'Ad GMV',
      'ROAS',
      'CPC / CPM',
      'Avg Rank',
      'Clicks',
      'CTR%',
      'ACOS%',
      'Orders',
      'ROAS Δ',
    ];
    const ok = await copyTableToClipboard(headers, adPropFlatRows);
    if (ok) {
      setCopiedAdProp(true);
      window.setTimeout(() => setCopiedAdProp(false), 1800);
    }
  };

  const handleExportAdProps = async () => {
    setIsExportingAdProp(true);
    try {
      const rowsToExport: Array<Record<string, string | number | null | undefined>> = [];
      for (const prop of filteredAdProperties) {
        const pRate = resolveCpcOrCpm(prop.kpis);
        rowsToExport.push({
          rowType: 'Ad Property / Match Type',
          adProperty: prop.adTypeCombined,
          keyword: prop.hasKeywords ? `All (${prop.keywordCount} keywords)` : '(Display / Non-Keyword)',
          spendShare: prop.spendSharePct,
          impressions: prop.kpis.impressions,
          adSpend: prop.kpis.adSpend,
          adSales: prop.kpis.adSales,
          adRoas: prop.kpis.adRoas,
          cpcCpm: pRate.value,
          avgAdRank: prop.kpis.avgAdRank,
          clicks: prop.kpis.clicks,
          ctr: prop.kpis.ctr,
          acos: prop.kpis.acos,
          adOrders: prop.kpis.adOrders,
          momRoasDelta: prop.momRoasDelta,
        });
        if (prop.hasKeywords) {
          for (const kw of prop.keywords) {
            const kRate = resolveCpcOrCpm(kw.kpis);
            rowsToExport.push({
              rowType: 'Keyword',
              adProperty: prop.adTypeCombined,
              keyword: kw.keyword,
              spendShare: kw.spendShareInPropertyPct,
              impressions: kw.kpis.impressions,
              adSpend: kw.kpis.adSpend,
              adSales: kw.kpis.adSales,
              adRoas: kw.kpis.adRoas,
              cpcCpm: kRate.value,
              avgAdRank: kw.kpis.avgAdRank,
              clicks: kw.kpis.clicks,
              ctr: kw.kpis.ctr,
              acos: kw.kpis.acos,
              adOrders: kw.kpis.adOrders,
              momRoasDelta: kw.momRoasDelta,
            });
          }
        }
      }

      const stamp = new Date().toISOString().slice(0, 10);
      await exportSingleSheetExcel(
        'Ad Type Keywords MoM',
        `Instamart_MoM_Ad_Property_Keywords_${stamp}.xlsx`,
        [
          { header: 'Level', key: 'rowType', format: 'text', minWidth: 22 },
          { header: 'Ad Property & Match Type', key: 'adProperty', format: 'text', minWidth: 28 },
          { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
          { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 },
          { header: 'Impr', key: 'impressions', format: 'int', minWidth: 12 },
          { header: 'Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 13 },
          { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 13 },
          { header: 'ROAS', key: 'adRoas', format: 'decimal2', minWidth: 10 },
          { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 14 },
          { header: 'Avg Rank', key: 'avgAdRank', format: 'rank1', minWidth: 10 },
          { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 10 },
          { header: 'CTR%', key: 'ctr', format: 'pct', minWidth: 10 },
          { header: 'ACOS%', key: 'acos', format: 'pct', minWidth: 10 },
          { header: 'Orders', key: 'adOrders', format: 'int', minWidth: 10 },
          { header: 'ROAS Δ', key: 'momRoasDelta', format: 'decimal2', minWidth: 11 },
        ],
        rowsToExport
      );
    } finally {
      setIsExportingAdProp(false);
    }
  };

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

  let adPropFlatCursor = 0;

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

      {selectedDimension === 'Ad Type Combined' ? (
        <div
          ref={adPropCellHook.containerRef}
          className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 bg-white">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Ad Property / Match Type MoM Performance
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ad-only metrics + MoM ROAS Δ · Click the arrow next to a placement to expand targeted keywords sorted by highest Spend (non-keyword placements expand to nothing)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={adPropSearch}
                  onChange={(e) => setAdPropSearch(e.target.value)}
                  placeholder="Filter ad property or keyword..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] w-52"
                />
              </div>

              {expandablePropNames.length > 0 && (
                <button
                  type="button"
                  onClick={toggleExpandAllAdProps}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {allAdPropsExpanded ? 'Collapse All' : 'Expand All'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyAdProps()}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                {copiedAdProp ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Copy Excel</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleExportAdProps()}
                disabled={isExportingAdProp}
                className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingAdProp ? 'Exporting...' : 'Export .xlsx'}</span>
              </button>
            </div>
          </div>

          {(adPropCellHook.cellCopiedNotice || adPropCellHook.selectionSummary) && (
            <div className="px-4 py-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end text-xs">
              {adPropCellHook.cellCopiedNotice ? (
                <span className="px-2 py-0.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                  Copied selection
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded">
                  {adPropCellHook.selectionSummary}
                </span>
              )}
            </div>
          )}

          <div className="overflow-auto max-h-[540px] custom-scrollbar">
            <table className="w-full border-collapse text-[11.5px]">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_0_#E2E8F0]">
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-slate-600">
                  {(
                    [
                      { key: 'name', label: 'Ad Property / Match Type', align: 'left', minW: 'min-w-[260px]' },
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
                      { key: 'orders', label: 'Orders', align: 'right' },
                      { key: 'roasDelta', label: 'ROAS Δ', align: 'right' },
                    ] as Array<{ key: AdPropMomSortKey; label: string; align: 'left' | 'right'; minW?: string }>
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
                      No Ad Property or Keyword records match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredAdProperties.map((prop) => {
                    const rIdx = adPropFlatCursor++;
                    const isExpandable = prop.hasKeywords && prop.keywords.length > 0;
                    const isOpen =
                      isExpandable &&
                      (prop.forceExpandedBySearch || expandedAdProps.has(prop.adTypeCombined));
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
                              <span className="font-semibold text-[#1E3A8A]">
                                {prop.adTypeCombined}
                              </span>
                              {isExpandable && (
                                <span className="text-[10.5px] text-slate-500 font-normal">
                                  · {fmtInt(prop.keywords.length)} kw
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
                            {fmtInt(prop.kpis.adOrders)}
                          </td>
                          <td onClick={(e) => adPropCellHook.handleCellClick(rIdx, 12, e.shiftKey)} className={cellClass(12)}>
                            <span
                              className={
                                prop.momRoasDelta === null
                                  ? 'text-slate-400'
                                  : prop.momRoasDelta >= 0
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-rose-700 font-semibold'
                              }
                            >
                              {prop.momRoasDelta === null
                                ? '—'
                                : `${prop.momRoasDelta > 0 ? '+' : ''}${prop.momRoasDelta.toFixed(2)}`}
                            </span>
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
                                  <span className="font-medium text-slate-800">{kw.keyword}</span>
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
                                  {fmtInt(kw.kpis.adOrders)}
                                </td>
                                <td onClick={(e) => adPropCellHook.handleCellClick(krIdx, 12, e.shiftKey)} className={kCellClass(12)}>
                                  <span
                                    className={
                                      kw.momRoasDelta === null
                                        ? 'text-slate-400'
                                        : kw.momRoasDelta >= 0
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-rose-700 font-semibold'
                                    }
                                  >
                                    {kw.momRoasDelta === null
                                      ? '—'
                                      : `${kw.momRoasDelta > 0 ? '+' : ''}${kw.momRoasDelta.toFixed(2)}`}
                                  </span>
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
      )}
    </div>
  );
};
