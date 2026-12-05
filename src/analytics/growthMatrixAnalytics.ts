import type {
  AdRow,
  AttributionMode,
  GrowthMatrixItem,
  GrowthQuadrant,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import { getAdSalesByMode, getPriorRawMonth } from '@/src/analytics/analytics';

export type GrowthDimension =
  | 'CAMPAIGN_NAME'
  | 'PRODUCT_CATEGORY'
  | 'PRODUCT_SUBTYPE'
  | 'PRODUCT_NAME'
  | 'L1_CATEGORY'
  | 'L2_CATEGORY'
  | 'CITY';

export interface GrowthMatrixResult {
  items: GrowthMatrixItem[];
  currentPeriodLabel: string;
  previousPeriodLabel: string;
  growthThresholdPct: number;
  roasThreshold: number;
  overallSalesThreshold: number;
  strongOverallWeakAdsCount: number;
  hasComparison: boolean;
}

function getSalesKeyForDimension(r: SalesRow, dimension: GrowthDimension): string | null {
  switch (dimension) {
    case 'PRODUCT_CATEGORY':
      return (r.ProductCategory || '').trim() || 'Unspecified';
    case 'PRODUCT_SUBTYPE':
      return (r.ProductSubType || '').trim() || 'Unspecified';
    case 'PRODUCT_NAME':
      return (r.ProductName || '').trim() || 'Unspecified';
    case 'L1_CATEGORY':
      return (r.L1Category || '').trim() || 'Unspecified';
    case 'L2_CATEGORY':
      return (r.L2Category || '').trim() || 'Unspecified';
    case 'CITY':
      return (r.City || '').trim() || 'Unspecified';
    case 'CAMPAIGN_NAME':
      return null;
  }
}

function normalizeJoinKey(dimension: GrowthDimension, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (dimension === 'PRODUCT_NAME') {
    return trimmed
      .toLowerCase()
      .replace(/\b\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return trimmed.toLowerCase();
}

function aggregateByDimension(
  rows: AdRow[],
  dimension: GrowthDimension,
  mode: AttributionMode
): Map<
  string,
  {
    displayName: string;
    sales: number;
    spend: number;
    orders: number;
    clicks: number;
    impressions: number;
    rankSum: number;
    rankW: number;
    subLabel?: string;
  }
> {
  const map = new Map<
    string,
    {
      displayName: string;
      sales: number;
      spend: number;
      orders: number;
      clicks: number;
      impressions: number;
      rankSum: number;
      rankW: number;
      subLabel?: string;
    }
  >();

  for (const r of rows) {
    const rawName = String(r[dimension] ?? '').trim() || 'Unspecified';
    const key = normalizeJoinKey(dimension, rawName) || rawName.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        displayName: rawName,
        sales: 0,
        spend: 0,
        orders: 0,
        clicks: 0,
        impressions: 0,
        rankSum: 0,
        rankW: 0,
        subLabel:
          dimension === 'CAMPAIGN_NAME'
            ? r['Ad Type Combined']
            : dimension === 'PRODUCT_NAME'
            ? r.PRODUCT_CATEGORY && r.PRODUCT_SUBTYPE
              ? `${r.PRODUCT_CATEGORY} · ${r.PRODUCT_SUBTYPE}`
              : r.L2_CATEGORY
            : dimension === 'PRODUCT_SUBTYPE'
            ? r.PRODUCT_CATEGORY
            : dimension === 'PRODUCT_CATEGORY'
            ? r.L2_CATEGORY
            : dimension === 'L2_CATEGORY'
            ? r.L1_CATEGORY
            : undefined,
      };
      map.set(key, entry);
    }

    entry.sales += getAdSalesByMode(r, mode);
    entry.spend += r._budget_consumed;
    entry.orders += r._orders;
    entry.clicks += r._clicks;
    entry.impressions += r._impressions;
    if (r._most_viewed_position && r._most_viewed_position > 0) {
      const w = r._impressions > 0 ? r._impressions : 1;
      entry.rankSum += r._most_viewed_position * w;
      entry.rankW += w;
    }
  }

  return map;
}

function aggregateSalesByDimension(
  salesRows: SalesRow[],
  dimension: GrowthDimension
): Map<string, { displayName: string; subLabel?: string; grossAmt: number; units: number }> {
  const map = new Map<string, { displayName: string; subLabel?: string; grossAmt: number; units: number }>();
  if (dimension === 'CAMPAIGN_NAME') return map;

  for (const s of salesRows) {
    const rawKey = getSalesKeyForDimension(s, dimension);
    if (!rawKey) continue;
    const normKey = normalizeJoinKey(dimension, rawKey) || rawKey.toLowerCase();
    const existing = map.get(normKey);
    if (existing) {
      existing.grossAmt += s._gross_amt;
      existing.units += s._qty;
    } else {
      const subLabel =
        dimension === 'PRODUCT_NAME'
          ? `${s.ProductCategory}${s.ProductSubType ? ` · ${s.ProductSubType}` : ''}`
          : dimension === 'PRODUCT_SUBTYPE'
          ? s.ProductCategory
          : dimension === 'PRODUCT_CATEGORY'
          ? s.L2Category
          : dimension === 'L2_CATEGORY'
          ? s.L1Category
          : undefined;
      map.set(normKey, { displayName: rawKey, subLabel, grossAmt: s._gross_amt, units: s._qty });
    }
  }
  return map;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeGrowthMatrix(
  allAdRows: AdRow[],
  monthsAsc: MonthDescriptor[],
  selectedMonth: string,
  dimension: GrowthDimension,
  mode: AttributionMode = 'total',
  allSalesRows: SalesRow[] = []
): GrowthMatrixResult {
  if (allAdRows.length === 0 && allSalesRows.length === 0) {
    return {
      items: [],
      currentPeriodLabel: '',
      previousPeriodLabel: '',
      growthThresholdPct: 0,
      roasThreshold: 2,
      overallSalesThreshold: 0,
      strongOverallWeakAdsCount: 0,
      hasComparison: false,
    };
  }

  let currentRows: AdRow[] = [];
  let prevRows: AdRow[] = [];
  let currentSalesRows: SalesRow[] = [];
  let currentPeriodLabel = '';
  let previousPeriodLabel = '';

  if (selectedMonth !== 'ALL') {
    const priorYm = getPriorRawMonth(selectedMonth, monthsAsc);
    currentRows = allAdRows.filter((r) => r.YearMonth === selectedMonth);
    currentSalesRows = allSalesRows.filter((r) => r.YearMonth === selectedMonth);
    currentPeriodLabel = monthsAsc.find((m) => m.yearMonth === selectedMonth)?.shortLabel || selectedMonth;
    if (priorYm) {
      prevRows = allAdRows.filter((r) => r.YearMonth === priorYm);
      previousPeriodLabel = monthsAsc.find((m) => m.yearMonth === priorYm)?.shortLabel || priorYm;
    }
  } else if (monthsAsc.length >= 2) {
    const latest = monthsAsc[monthsAsc.length - 1];
    const prior = monthsAsc[monthsAsc.length - 2];
    currentRows = allAdRows.filter((r) => r.YearMonth === latest.yearMonth);
    prevRows = allAdRows.filter((r) => r.YearMonth === prior.yearMonth);
    currentSalesRows = allSalesRows.filter((r) => r.YearMonth === latest.yearMonth);
    currentPeriodLabel = latest.shortLabel;
    previousPeriodLabel = prior.shortLabel;
  }

  // Fallback: if single month uploaded, split dates in half (second half vs first half)
  if (prevRows.length === 0) {
    const baseRows = currentRows.length > 0 ? currentRows : allAdRows;
    const baseSalesRows =
      selectedMonth !== 'ALL' ? allSalesRows.filter((r) => r.YearMonth === selectedMonth) : allSalesRows;
    const distinctDates = Array.from(new Set(baseRows.map((r) => r.Date))).sort();
    if (distinctDates.length >= 2) {
      const mid = Math.floor(distinctDates.length / 2);
      const firstHalfDates = new Set(distinctDates.slice(0, mid));
      const secondHalfDates = new Set(distinctDates.slice(mid));
      const splitStart = distinctDates[mid];
      const splitEnd = distinctDates[distinctDates.length - 1];
      prevRows = baseRows.filter((r) => firstHalfDates.has(r.Date));
      currentRows = baseRows.filter((r) => secondHalfDates.has(r.Date));
      currentSalesRows = baseSalesRows.filter((r) => r.Date_str >= splitStart && r.Date_str <= splitEnd);
      previousPeriodLabel = `${distinctDates[0]} to ${distinctDates[mid - 1]}`;
      currentPeriodLabel = `${splitStart} to ${splitEnd}`;
    } else {
      currentRows = baseRows;
      currentSalesRows = baseSalesRows;
      currentPeriodLabel = distinctDates[0] || 'Current';
      previousPeriodLabel = 'None';
    }
  }

  const curMap = aggregateByDimension(currentRows, dimension, mode);
  const prevMap = aggregateByDimension(prevRows, dimension, mode);
  const curSalesMap = aggregateSalesByDimension(currentSalesRows, dimension);
  const hasJoinedSales = dimension !== 'CAMPAIGN_NAME' && currentSalesRows.length > 0;

  const totalCurrentSales = Array.from(curMap.values()).reduce((s, v) => s + v.sales, 0);
  const totalCurrentSpend = Array.from(curMap.values()).reduce((s, v) => s + v.spend, 0);
  const totalPrevSales = Array.from(prevMap.values()).reduce((s, v) => s + v.sales, 0);

  const overallRoas = totalCurrentSpend > 0 ? totalCurrentSales / totalCurrentSpend : 2.0;
  const overallGrowth =
    totalPrevSales > 0 ? ((totalCurrentSales - totalPrevSales) / totalPrevSales) * 100 : 0;

  const roasThreshold = Math.max(0.5, Number(overallRoas.toFixed(2)));
  const growthThresholdPct = Number(overallGrowth.toFixed(2));

  const overallSalesPool = Array.from(curSalesMap.values())
    .map((v) => v.grossAmt)
    .filter((v) => v > 0);
  const overallSalesThreshold = Number(computeMedian(overallSalesPool).toFixed(2));

  const allKeys = new Set([...curMap.keys(), ...prevMap.keys()]);
  if (hasJoinedSales) {
    for (const sk of curSalesMap.keys()) {
      allKeys.add(sk);
    }
  }

  const items: GrowthMatrixItem[] = [];
  let strongOverallWeakAdsCount = 0;

  for (const key of allKeys) {
    const cur = curMap.get(key);
    const prev = prevMap.get(key);
    const salesEntry = hasJoinedSales ? curSalesMap.get(key) : undefined;
    const currentSales = cur?.sales || 0;
    const previousSales = prev?.sales || 0;
    const currentSpend = cur?.spend || 0;
    const overallSales = hasJoinedSales ? salesEntry?.grossAmt || 0 : undefined;

    if (currentSales === 0 && currentSpend === 0 && previousSales === 0 && (!overallSales || overallSales === 0)) {
      continue;
    }

    const name = cur?.displayName || salesEntry?.displayName || key;
    const roas = currentSpend > 0 ? currentSales / currentSpend : 0;
    const salesGrowthPct =
      previousSales > 0
        ? ((currentSales - previousSales) / previousSales) * 100
        : currentSales > 0
        ? 100
        : previousSales > 0
        ? -100
        : 0;

    const highGrowth = salesGrowthPct >= growthThresholdPct;
    const highRoas = roas >= roasThreshold;

    let quadrant: GrowthQuadrant = 'Dogs / Watchlist';
    if (highGrowth && highRoas) quadrant = 'Stars';
    else if (!highGrowth && highRoas) quadrant = 'Cash Cows';
    else if (highGrowth && !highRoas) quadrant = 'Question Marks';

    const tacos =
      overallSales !== undefined ? (overallSales > 0 ? (currentSpend / overallSales) * 100 : 0) : undefined;
    const organicSales =
      overallSales !== undefined ? Math.max(0, overallSales - currentSales) : undefined;
    const organicSharePct =
      overallSales !== undefined && overallSales > 0 && organicSales !== undefined
        ? (organicSales / overallSales) * 100
        : overallSales !== undefined
        ? 0
        : undefined;

    // Identify items with strong Overall Sales (>= median) whose Ad performance is weak (low ROAS on active spend or high spend waste)
    const hasWeakAdEfficiency = currentSpend > 0 ? roas < roasThreshold : currentSales === 0;
    const isStrongOverallWeakAds =
      hasJoinedSales &&
      overallSales !== undefined &&
      overallSales >= overallSalesThreshold &&
      overallSales > 0 &&
      hasWeakAdEfficiency;

    let diagnosticNote: string | undefined;
    if (isStrongOverallWeakAds) {
      strongOverallWeakAdsCount += 1;
      diagnosticNote =
        currentSpend > 0
          ? 'Strong Overall · Weak Ads (Fix Bids/Keywords)'
          : 'Strong Overall · Unpromoted (Zero Ad Spend)';
    } else if (hasJoinedSales && overallSales !== undefined && overallSales >= overallSalesThreshold && highRoas) {
      diagnosticNote = 'Strong Overall + Strong Ads (Scale)';
    } else if (currentSpend > 0 && !highRoas) {
      diagnosticNote = 'Low Ad Efficiency';
    } else if (highRoas) {
      diagnosticNote = 'Healthy Ad Efficiency';
    }

    const curClicks = cur?.clicks || 0;
    const curImpr = cur?.impressions || 0;

    items.push({
      name,
      subLabel: cur?.subLabel || prev?.subLabel || salesEntry?.subLabel,
      quadrant,
      currentSales,
      previousSales,
      salesGrowthPct,
      currentSpend,
      overallSales,
      organicSales,
      organicSharePct,
      tacos,
      roas,
      salesSharePct: totalCurrentSales > 0 ? (currentSales / totalCurrentSales) * 100 : 0,
      orders: cur?.orders || 0,
      clicks: curClicks,
      impressions: curImpr,
      cpc: curClicks > 0 ? currentSpend / curClicks : 0,
      cpm: curImpr > 0 ? (currentSpend / curImpr) * 1000 : 0,
      avgRank: cur && cur.rankW > 0 ? cur.rankSum / cur.rankW : null,
      isStrongOverallWeakAds,
      diagnosticNote,
    });
  }

  return {
    items: items.sort((a, b) => (b.overallSales ?? 0) - (a.overallSales ?? 0) || b.currentSales - a.currentSales),
    currentPeriodLabel,
    previousPeriodLabel,
    growthThresholdPct,
    roasThreshold,
    overallSalesThreshold,
    strongOverallWeakAdsCount,
    hasComparison: prevRows.length > 0,
  };
}
