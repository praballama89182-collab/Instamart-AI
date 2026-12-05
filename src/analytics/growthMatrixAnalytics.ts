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

function aggregateByDimension(
  rows: AdRow[],
  dimension: GrowthDimension,
  mode: AttributionMode
): Map<
  string,
  {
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
    const key = String(r[dimension] ?? '').trim() || 'Unspecified';
    let entry = map.get(key);
    if (!entry) {
      entry = {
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
): Map<string, { grossAmt: number; units: number }> {
  const map = new Map<string, { grossAmt: number; units: number }>();
  if (dimension === 'CAMPAIGN_NAME') return map;

  for (const s of salesRows) {
    const rawKey = getSalesKeyForDimension(s, dimension);
    if (!rawKey) continue;
    const normKey = rawKey.toLowerCase();
    const existing = map.get(normKey);
    if (existing) {
      existing.grossAmt += s._gross_amt;
      existing.units += s._qty;
    } else {
      map.set(normKey, { grossAmt: s._gross_amt, units: s._qty });
    }
  }
  return map;
}

export function computeGrowthMatrix(
  allAdRows: AdRow[],
  monthsAsc: MonthDescriptor[],
  selectedMonth: string,
  dimension: GrowthDimension,
  mode: AttributionMode = 'total',
  allSalesRows: SalesRow[] = []
): GrowthMatrixResult {
  if (allAdRows.length === 0) {
    return {
      items: [],
      currentPeriodLabel: '',
      previousPeriodLabel: '',
      growthThresholdPct: 0,
      roasThreshold: 2,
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

  const allKeys = new Set([...curMap.keys(), ...prevMap.keys()]);
  const items: GrowthMatrixItem[] = [];

  for (const name of allKeys) {
    const cur = curMap.get(name);
    const prev = prevMap.get(name);
    const currentSales = cur?.sales || 0;
    const previousSales = prev?.sales || 0;
    const currentSpend = cur?.spend || 0;

    if (currentSales === 0 && currentSpend === 0 && previousSales === 0) continue;

    const roas = currentSpend > 0 ? currentSales / currentSpend : 0;
    const salesGrowthPct =
      previousSales > 0
        ? ((currentSales - previousSales) / previousSales) * 100
        : currentSales > 0
        ? 100
        : -100;

    const highGrowth = salesGrowthPct >= growthThresholdPct;
    const highRoas = roas >= roasThreshold;

    let quadrant: GrowthQuadrant = 'Dogs / Watchlist';
    if (highGrowth && highRoas) quadrant = 'Stars';
    else if (!highGrowth && highRoas) quadrant = 'Cash Cows';
    else if (highGrowth && !highRoas) quadrant = 'Question Marks';

    const salesEntry = hasJoinedSales ? curSalesMap.get(name.toLowerCase()) : undefined;
    const overallSales = hasJoinedSales ? salesEntry?.grossAmt || 0 : undefined;
    const tacos =
      overallSales !== undefined ? (overallSales > 0 ? (currentSpend / overallSales) * 100 : 0) : undefined;

    const curClicks = cur?.clicks || 0;
    const curImpr = cur?.impressions || 0;

    items.push({
      name,
      subLabel: cur?.subLabel || prev?.subLabel,
      quadrant,
      currentSales,
      previousSales,
      salesGrowthPct,
      currentSpend,
      overallSales,
      tacos,
      roas,
      salesSharePct: totalCurrentSales > 0 ? (currentSales / totalCurrentSales) * 100 : 0,
      orders: cur?.orders || 0,
      clicks: curClicks,
      impressions: curImpr,
      cpc: curClicks > 0 ? currentSpend / curClicks : 0,
      cpm: curImpr > 0 ? (currentSpend / curImpr) * 1000 : 0,
      avgRank: cur && cur.rankW > 0 ? cur.rankSum / cur.rankW : null,
    });
  }

  return {
    items: items.sort((a, b) => b.currentSales - a.currentSales),
    currentPeriodLabel,
    previousPeriodLabel,
    growthThresholdPct,
    roasThreshold,
    hasComparison: prevRows.length > 0,
  };
}
