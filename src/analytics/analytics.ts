import type {
  AdRow,
  AttributionMode,
  DailySeriesPoint,
  DayOfWeekPoint,
  DimensionSummaryRow,
  KpiMetrics,
  MonthDescriptor,
  MonthlySummaryRow,
  PeriodComparisonDelta,
  SalesRow,
  UppercaseMonth,
  WeeklySeriesPoint,
} from '@/src/types/instamart';

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_UPPER: UppercaseMonth[] = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];
const DOW_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function getAdSalesByMode(row: AdRow, mode: AttributionMode): number {
  if (mode === '7d') return row._direct_gmv_7d;
  if (mode === '14d') return row._direct_gmv_14d;
  return row._sales;
}

export function getCalendarMonthsAsc(adRows: AdRow[], salesRows: SalesRow[]): MonthDescriptor[] {
  const map = new Map<string, { year: number; monthNum: number; monthName: UppercaseMonth }>();

  for (const r of adRows) {
    if (!map.has(r.YearMonth)) {
      map.set(r.YearMonth, { year: r.Year, monthNum: r.MonthNum, monthName: r.Month });
    }
  }
  for (const r of salesRows) {
    if (!map.has(r.YearMonth)) {
      map.set(r.YearMonth, { year: r.Year, monthNum: r.MonthNum, monthName: r.Month });
    }
  }

  const sorted = Array.from(map.entries()).sort((a, b) => {
    const sortA = a[1].year * 100 + a[1].monthNum;
    const sortB = b[1].year * 100 + b[1].monthNum;
    return sortA - sortB;
  });

  return sorted.map(([yearMonth, info], idx) => {
    const abbr = MONTH_ABBR[info.monthNum - 1] || info.monthName.slice(0, 3);
    const yy = String(info.year).slice(-2);
    const shortLabel = `${abbr}'${yy}`;
    return {
      yearMonth,
      year: info.year,
      monthNum: info.monthNum,
      monthName: info.monthName,
      shortLabel,
      sequenceLabel: `${idx + 1}. ${shortLabel}`,
      sortKey: info.year * 100 + info.monthNum,
    };
  });
}

export function getPriorRawMonth(yearMonth: string, monthsAsc: MonthDescriptor[]): string | null {
  const idx = monthsAsc.findIndex((m) => m.yearMonth === yearMonth);
  if (idx <= 0) return null;
  const current = monthsAsc[idx];
  const prev = monthsAsc[idx - 1];

  // Check exact calendar adjacency or closest available prior month in chronological sequence
  const expectedPrevSort =
    current.monthNum === 1 ? (current.year - 1) * 100 + 12 : current.year * 100 + (current.monthNum - 1);
  if (prev.sortKey === expectedPrevSort) return prev.yearMonth;

  // Still return immediate preceding dataset month so multi-month gaps remain inspectable
  return prev.yearMonth;
}

export function isAdjacentCalendarMonth(currentYm: string, priorYm: string | null): boolean {
  if (!priorYm) return false;
  const [cy, cm] = currentYm.split('-').map(Number);
  const [py, pm] = priorYm.split('-').map(Number);
  const expectedYear = cm === 1 ? cy - 1 : cy;
  const expectedMonth = cm === 1 ? 12 : cm - 1;
  return py === expectedYear && pm === expectedMonth;
}

export function filterAdRows(
  rows: AdRow[],
  selectedMonths: string[],
  startDate?: string,
  endDate?: string
): AdRow[] {
  const hasMonthFilter = selectedMonths.length > 0 && !selectedMonths.includes('ALL');
  const monthSet = new Set(selectedMonths);

  return rows.filter((r) => {
    if (hasMonthFilter && !monthSet.has(r.YearMonth)) return false;
    if (startDate && r.Date < startDate) return false;
    if (endDate && r.Date > endDate) return false;
    return true;
  });
}

export function filterSalesRows(
  rows: SalesRow[],
  selectedMonths: string[],
  startDate?: string,
  endDate?: string
): SalesRow[] {
  const hasMonthFilter = selectedMonths.length > 0 && !selectedMonths.includes('ALL');
  const monthSet = new Set(selectedMonths);

  return rows.filter((r) => {
    if (hasMonthFilter && !monthSet.has(r.YearMonth)) return false;
    if (startDate && r.Date_str < startDate) return false;
    if (endDate && r.Date_str > endDate) return false;
    return true;
  });
}

export function computeKpiMetrics(
  adRows: AdRow[],
  salesRows: SalesRow[],
  mode: AttributionMode = 'total'
): KpiMetrics {
  let adSpend = 0;
  let adSales = 0;
  let directGmv7d = 0;
  let directGmv14d = 0;
  let impressions = 0;
  let clicks = 0;
  let brandedClicks = 0;
  let atc = 0;
  let adOrders = 0;

  let weightedRankSum = 0;
  let weightedRankWeight = 0;
  let simpleRankSum = 0;
  let simpleRankCount = 0;

  for (const r of adRows) {
    adSpend += r._budget_consumed;
    adSales += getAdSalesByMode(r, mode);
    directGmv7d += r._direct_gmv_7d;
    directGmv14d += r._direct_gmv_14d;
    impressions += r._impressions;
    clicks += r._clicks;
    brandedClicks += r.BRANDED_SEARCHES_CLICKS || 0;
    atc += r._atc;
    adOrders += r._orders;

    if (r._most_viewed_position !== null && r._most_viewed_position > 0) {
      if (r._impressions > 0) {
        weightedRankSum += r._most_viewed_position * r._impressions;
        weightedRankWeight += r._impressions;
      }
      simpleRankSum += r._most_viewed_position;
      simpleRankCount += 1;
    }
  }

  let externalSalesTotal = 0;
  let externalUnits = 0;
  for (const s of salesRows) {
    externalSalesTotal += s._gross_amt;
    externalUnits += s._qty;
  }

  const hasExternalSales = salesRows.length > 0 && externalSalesTotal > 0;
  const overallSales = hasExternalSales ? externalSalesTotal : adSales;
  const organicSales = hasExternalSales ? Math.max(0, externalSalesTotal - adSales) : 0;
  const totalUnitsSold = hasExternalSales && externalUnits > 0 ? externalUnits : adOrders;

  const adRoas = adSpend > 0 ? adSales / adSpend : 0;
  const blendedRoas = adSpend > 0 ? overallSales / adSpend : 0;
  const acos = adSales > 0 ? (adSpend / adSales) * 100 : 0;
  const tacos = overallSales > 0 ? (adSpend / overallSales) * 100 : 0;
  const cpm = impressions > 0 ? (adSpend / impressions) * 1000 : 0;
  const cpc = clicks > 0 ? adSpend / clicks : 0;
  const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
  const brandedClickSharePct = clicks > 0 ? (brandedClicks / clicks) * 100 : 0;
  const atcRate = clicks > 0 ? (atc / clicks) * 100 : 0;
  const cvr = clicks > 0 ? (adOrders / clicks) * 100 : 0;
  const aov = adOrders > 0 ? adSales / adOrders : 0;
  const avgAdRank =
    weightedRankWeight > 0
      ? weightedRankSum / weightedRankWeight
      : simpleRankCount > 0
      ? simpleRankSum / simpleRankCount
      : null;

  return {
    adSpend,
    adSales,
    directGmv7d,
    directGmv14d,
    overallSales,
    organicSales,
    hasExternalSales,
    impressions,
    clicks,
    brandedClicks,
    brandedClickSharePct,
    atc,
    adOrders,
    totalUnitsSold,
    adRoas,
    blendedRoas,
    acos,
    tacos,
    cpm,
    cpc,
    ctr,
    atcRate,
    cvr,
    aov,
    avgAdRank,
  };
}

export function computeComparisonDelta(
  current: number | null,
  previous: number | null,
  inverseGood = false
): PeriodComparisonDelta {
  if (current === null || previous === null || !Number.isFinite(current) || !Number.isFinite(previous)) {
    return {
      current,
      previous,
      pctChange: null,
      absChange: null,
      direction: 'none',
      isPositiveOutcome: null,
    };
  }

  const absChange = current - previous;
  const pctChange = previous !== 0 ? ((current - previous) / Math.abs(previous)) * 100 : null;
  const direction: 'up' | 'down' | 'flat' =
    Math.abs(absChange) < 1e-6 ? 'flat' : absChange > 0 ? 'up' : 'down';

  let isPositiveOutcome: boolean | null = null;
  if (direction !== 'flat') {
    isPositiveOutcome = inverseGood ? direction === 'down' : direction === 'up';
  }

  return {
    current,
    previous,
    pctChange,
    absChange,
    direction,
    isPositiveOutcome,
  };
}

export function buildDailySeries(
  adRows: AdRow[],
  salesRows: SalesRow[],
  mode: AttributionMode = 'total',
  movingAvgWindow = 7
): DailySeriesPoint[] {
  const adByDate = new Map<string, AdRow[]>();
  const salesByDate = new Map<string, SalesRow[]>();
  const allDates = new Set<string>();

  for (const r of adRows) {
    allDates.add(r.Date);
    const list = adByDate.get(r.Date);
    if (list) list.push(r);
    else adByDate.set(r.Date, [r]);
  }
  for (const s of salesRows) {
    allDates.add(s.Date_str);
    const list = salesByDate.get(s.Date_str);
    if (list) list.push(s);
    else salesByDate.set(s.Date_str, [s]);
  }

  const sortedDates = Array.from(allDates).sort();

  const points: DailySeriesPoint[] = sortedDates.map((date) => {
    const dAd = adByDate.get(date) || [];
    const dSales = salesByDate.get(date) || [];
    const kpis = computeKpiMetrics(dAd, dSales, mode);
    const [, mm, dd] = date.split('-').map(Number);
    const label = `${dd} ${MONTH_ABBR[mm - 1] || ''}`;

    return {
      date,
      label,
      dayOfMonth: dd,
      adSpend: kpis.adSpend,
      adSales: kpis.adSales,
      overallSales: kpis.overallSales,
      organicSales: kpis.organicSales,
      impressions: kpis.impressions,
      clicks: kpis.clicks,
      atc: kpis.atc,
      adOrders: kpis.adOrders,
      roas: kpis.adRoas,
      acos: kpis.acos,
      tacos: kpis.tacos,
      ctr: kpis.ctr,
      cpc: kpis.cpc,
      cpm: kpis.cpm,
      avgRank: kpis.avgAdRank,
      movingAvgSales: null,
      movingAvgSpend: null,
    };
  });

  // Compute trailing moving average
  for (let i = 0; i < points.length; i++) {
    const start = Math.max(0, i - movingAvgWindow + 1);
    const slice = points.slice(start, i + 1);
    const avgSales = slice.reduce((acc, p) => acc + p.overallSales, 0) / slice.length;
    const avgSpend = slice.reduce((acc, p) => acc + p.adSpend, 0) / slice.length;
    points[i].movingAvgSales = avgSales;
    points[i].movingAvgSpend = avgSpend;
  }

  return points;
}

function getIsoWeekInfo(isoDate: string): { weekKey: string; startIso: string; endIso: string; shortLabel: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7; // 1=Mon..7=Sun

  // Monday of this week
  const mon = new Date(dt.getTime());
  mon.setUTCDate(dt.getUTCDate() - (dayNum - 1));
  const sun = new Date(mon.getTime());
  sun.setUTCDate(mon.getUTCDate() + 6);

  // ISO week year & week number
  const thu = new Date(dt.getTime());
  thu.setUTCDate(dt.getUTCDate() + (4 - dayNum));
  const yearStart = new Date(Date.UTC(thu.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((thu.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const fmtIso = (x: Date) =>
    `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
  const fmtShort = (x: Date) => `${x.getUTCDate()} ${MONTH_ABBR[x.getUTCMonth()]}`;

  const weekKey = `${thu.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  return {
    weekKey,
    startIso: fmtIso(mon),
    endIso: fmtIso(sun),
    shortLabel: `W${String(weekNo).padStart(2, '0')} (${fmtShort(mon)}–${fmtShort(sun)})`,
  };
}

export function buildWeeklySeries(
  adRows: AdRow[],
  salesRows: SalesRow[],
  mode: AttributionMode = 'total'
): WeeklySeriesPoint[] {
  const buckets = new Map<
    string,
    { label: string; startDate: string; endDate: string; ads: AdRow[]; sales: SalesRow[] }
  >();

  for (const r of adRows) {
    const info = getIsoWeekInfo(r.Date);
    let b = buckets.get(info.weekKey);
    if (!b) {
      b = { label: info.shortLabel, startDate: info.startIso, endDate: info.endIso, ads: [], sales: [] };
      buckets.set(info.weekKey, b);
    }
    b.ads.push(r);
  }

  for (const s of salesRows) {
    const info = getIsoWeekInfo(s.Date_str);
    let b = buckets.get(info.weekKey);
    if (!b) {
      b = { label: info.shortLabel, startDate: info.startIso, endDate: info.endIso, ads: [], sales: [] };
      buckets.set(info.weekKey, b);
    }
    b.sales.push(s);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([weekKey, b]) => {
      const kpis = computeKpiMetrics(b.ads, b.sales, mode);
      return {
        weekKey,
        weekLabel: b.label,
        startDate: b.startDate,
        endDate: b.endDate,
        adSpend: kpis.adSpend,
        adSales: kpis.adSales,
        overallSales: kpis.overallSales,
        organicSales: kpis.organicSales,
        impressions: kpis.impressions,
        clicks: kpis.clicks,
        atc: kpis.atc,
        adOrders: kpis.adOrders,
        roas: kpis.adRoas,
        acos: kpis.acos,
        tacos: kpis.tacos,
        ctr: kpis.ctr,
        cpc: kpis.cpc,
        cpm: kpis.cpm,
        avgRank: kpis.avgAdRank,
      };
    });
}

export function buildDayOfWeekSeries(
  adRows: AdRow[],
  salesRows: SalesRow[],
  mode: AttributionMode = 'total'
): DayOfWeekPoint[] {
  const buckets: Array<{ ads: AdRow[]; sales: SalesRow[] }> = Array.from({ length: 7 }, () => ({
    ads: [],
    sales: [],
  }));

  const getMonIdx = (ts: number) => {
    const d = new Date(ts).getUTCDay(); // 0=Sun..6=Sat
    return d === 0 ? 6 : d - 1;
  };

  for (const r of adRows) {
    buckets[getMonIdx(r._date_dt)].ads.push(r);
  }
  for (const s of salesRows) {
    buckets[getMonIdx(s._sales_dt)].sales.push(s);
  }

  return buckets.map((b, dayIndex) => {
    const kpis = computeKpiMetrics(b.ads, b.sales, mode);
    return {
      dayIndex,
      dayName: DOW_NAMES[dayIndex],
      adSpend: kpis.adSpend,
      adSales: kpis.adSales,
      overallSales: kpis.overallSales,
      organicSales: kpis.organicSales,
      impressions: kpis.impressions,
      clicks: kpis.clicks,
      atc: kpis.atc,
      adOrders: kpis.adOrders,
      roas: kpis.adRoas,
      acos: kpis.acos,
      tacos: kpis.tacos,
      ctr: kpis.ctr,
      cpc: kpis.cpc,
      cpm: kpis.cpm,
      avgRank: kpis.avgAdRank,
    };
  });
}

export function buildMonthlySummaryRows(
  adRows: AdRow[],
  salesRows: SalesRow[],
  monthsAsc: MonthDescriptor[],
  mode: AttributionMode = 'total'
): MonthlySummaryRow[] {
  const rows: MonthlySummaryRow[] = [];

  for (let i = 0; i < monthsAsc.length; i++) {
    const m = monthsAsc[i];
    const mAds = adRows.filter((r) => r.YearMonth === m.yearMonth);
    const mSales = salesRows.filter((s) => s.YearMonth === m.yearMonth);
    const kpis = computeKpiMetrics(mAds, mSales, mode);

    let spendMomPct: number | null = null;
    let adSalesMomPct: number | null = null;
    let overallSalesMomPct: number | null = null;
    let roasMomDelta: number | null = null;

    if (i > 0) {
      const prev = rows[i - 1].kpis;
      spendMomPct = prev.adSpend > 0 ? ((kpis.adSpend - prev.adSpend) / prev.adSpend) * 100 : null;
      adSalesMomPct = prev.adSales > 0 ? ((kpis.adSales - prev.adSales) / prev.adSales) * 100 : null;
      overallSalesMomPct = prev.overallSales > 0 ? ((kpis.overallSales - prev.overallSales) / prev.overallSales) * 100 : null;
      roasMomDelta = kpis.adRoas - prev.adRoas;
    }

    rows.push({
      yearMonth: m.yearMonth,
      sequenceLabel: m.sequenceLabel,
      shortLabel: m.shortLabel,
      kpis,
      spendMomPct,
      adSalesMomPct,
      overallSalesMomPct,
      roasMomDelta,
    });
  }

  return rows;
}

export type AdDimensionKey =
  | 'CAMPAIGN_NAME'
  | 'Ad Type Combined'
  | 'AD_PROPERTY'
  | 'PRODUCT_CATEGORY'
  | 'PRODUCT_SUBTYPE'
  | 'L1_CATEGORY'
  | 'L2_CATEGORY'
  | 'PRODUCT_NAME'
  | 'CITY'
  | 'KEYWORD';

function normalizeDimMatchKey(dimensionKey: AdDimensionKey, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (dimensionKey === 'PRODUCT_NAME') {
    return trimmed
      .toLowerCase()
      .replace(/\b\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return trimmed.toLowerCase();
}

function getSalesDimValue(s: SalesRow, dimensionKey: AdDimensionKey): string {
  if (dimensionKey === 'L1_CATEGORY') return s.L1Category;
  if (dimensionKey === 'L2_CATEGORY') return s.L2Category;
  if (dimensionKey === 'PRODUCT_CATEGORY') return s.ProductCategory;
  if (dimensionKey === 'PRODUCT_SUBTYPE') return s.ProductSubType;
  if (dimensionKey === 'PRODUCT_NAME') return s.ProductName;
  if (dimensionKey === 'CITY') return s.City;
  return '';
}

export function buildDimensionSummary(
  adRows: AdRow[],
  salesRows: SalesRow[],
  dimensionKey: AdDimensionKey,
  mode: AttributionMode = 'total',
  priorAdRows: AdRow[] = [],
  priorSalesRows: SalesRow[] = []
): DimensionSummaryRow[] {
  const supportsSalesJoin = [
    'L1_CATEGORY',
    'L2_CATEGORY',
    'PRODUCT_CATEGORY',
    'PRODUCT_SUBTYPE',
    'PRODUCT_NAME',
    'CITY',
  ].includes(dimensionKey);
  const groups = new Map<string, { display: string; rows: AdRow[] }>();

  for (const r of adRows) {
    const rawVal = String(r[dimensionKey] ?? '').trim();
    const display = rawVal || (dimensionKey === 'KEYWORD' ? '(No Keyword / Display)' : 'Unspecified');
    const matchKey = normalizeDimMatchKey(dimensionKey, display) || display.toLowerCase();
    const existing = groups.get(matchKey);
    if (existing) existing.rows.push(r);
    else groups.set(matchKey, { display, rows: [r] });
  }

  // Match sales rows for Category, SubType, L1, L2, Product, or City case-insensitively
  const salesGroups = new Map<string, { display: string; rows: SalesRow[] }>();
  if (salesRows.length > 0 && supportsSalesJoin) {
    for (const s of salesRows) {
      const display = getSalesDimValue(s, dimensionKey);
      if (!display) continue;
      const matchKey = normalizeDimMatchKey(dimensionKey, display) || display.toLowerCase();
      const existing = salesGroups.get(matchKey);
      if (existing) existing.rows.push(s);
      else salesGroups.set(matchKey, { display, rows: [s] });
    }
  }

  // Prior period lookup
  const priorGroups = new Map<string, AdRow[]>();
  for (const r of priorAdRows) {
    const rawVal = String(r[dimensionKey] ?? '').trim();
    const display = rawVal || (dimensionKey === 'KEYWORD' ? '(No Keyword / Display)' : 'Unspecified');
    const matchKey = normalizeDimMatchKey(dimensionKey, display) || display.toLowerCase();
    const arr = priorGroups.get(matchKey);
    if (arr) arr.push(r);
    else priorGroups.set(matchKey, [r]);
  }
  const priorSalesGroups = new Map<string, SalesRow[]>();
  if (priorSalesRows.length > 0 && supportsSalesJoin) {
    for (const s of priorSalesRows) {
      const display = getSalesDimValue(s, dimensionKey);
      if (!display) continue;
      const matchKey = normalizeDimMatchKey(dimensionKey, display) || display.toLowerCase();
      const arr = priorSalesGroups.get(matchKey);
      if (arr) arr.push(s);
      else priorSalesGroups.set(matchKey, [s]);
    }
  }

  const allKeys = new Set<string>(groups.keys());
  if (supportsSalesJoin) {
    for (const sk of salesGroups.keys()) {
      allKeys.add(sk);
    }
  }

  let totalSpend = 0;
  let totalAdSales = 0;
  let totalOverallSales = 0;
  const preliminary: Array<{ matchKey: string; display: string; kpis: KpiMetrics; secondaryLabel?: string }> = [];

  for (const matchKey of allKeys) {
    const adBucket = groups.get(matchKey);
    const salesBucket = salesGroups.get(matchKey);
    const rows = adBucket?.rows || [];
    const matchedSales = salesBucket?.rows || [];
    const display = adBucket?.display || salesBucket?.display || 'Unspecified';

    const kpis = computeKpiMetrics(rows, matchedSales, mode);
    totalSpend += kpis.adSpend;
    totalAdSales += kpis.adSales;
    totalOverallSales += kpis.overallSales;

    let secondaryLabel: string | undefined;
    if (dimensionKey === 'CAMPAIGN_NAME') {
      secondaryLabel = rows[0]?.['Ad Type Combined'] || rows[0]?.AD_PROPERTY;
    } else if (dimensionKey === 'PRODUCT_NAME') {
      const cat = rows[0]?.PRODUCT_CATEGORY || matchedSales[0]?.ProductCategory;
      const sub = rows[0]?.PRODUCT_SUBTYPE || matchedSales[0]?.ProductSubType;
      secondaryLabel = sub && sub !== 'Other' ? `${cat} · ${sub}` : cat;
    } else if (dimensionKey === 'PRODUCT_SUBTYPE') {
      secondaryLabel = rows[0]?.PRODUCT_CATEGORY || matchedSales[0]?.ProductCategory;
    }

    preliminary.push({ matchKey, display, kpis, secondaryLabel });
  }

  return preliminary
    .map((item) => {
      const pAds = priorGroups.get(item.matchKey) || [];
      const pSales = priorSalesGroups.get(item.matchKey) || [];
      let momSalesPct: number | null = null;
      let momSpendPct: number | null = null;
      let momRoasDelta: number | null = null;

      if (pAds.length > 0 || pSales.length > 0) {
        const pKpis = computeKpiMetrics(pAds, pSales, mode);
        momSalesPct = pKpis.adSales > 0 ? ((item.kpis.adSales - pKpis.adSales) / pKpis.adSales) * 100 : null;
        momSpendPct = pKpis.adSpend > 0 ? ((item.kpis.adSpend - pKpis.adSpend) / pKpis.adSpend) * 100 : null;
        momRoasDelta = item.kpis.adRoas - pKpis.adRoas;
      }

      const denomSales = totalAdSales > 0 ? totalAdSales : totalOverallSales;
      const numSales = totalAdSales > 0 ? item.kpis.adSales : item.kpis.overallSales;

      return {
        dimensionValue: item.display,
        secondaryLabel: item.secondaryLabel,
        kpis: item.kpis,
        spendSharePct: totalSpend > 0 ? (item.kpis.adSpend / totalSpend) * 100 : 0,
        salesSharePct: denomSales > 0 ? (numSales / denomSales) * 100 : 0,
        momSalesPct,
        momSpendPct,
        momRoasDelta,
      };
    })
    .sort((a, b) => b.kpis.overallSales - a.kpis.overallSales || b.kpis.adSales - a.kpis.adSales || b.kpis.adSpend - a.kpis.adSpend);
}

export function buildMtdDayComparison(
  adRows: AdRow[],
  salesRows: SalesRow[],
  monthsAsc: MonthDescriptor[],
  mode: AttributionMode = 'total'
): Array<{ day: number; byMonth: Record<string, { adSpend: number; adSales: number; overallSales: number; roas: number }> }> {
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return days.map((day) => {
    const byMonth: Record<string, { adSpend: number; adSales: number; overallSales: number; roas: number }> = {};
    for (const m of monthsAsc) {
      const mAds = adRows.filter((r) => r.YearMonth === m.yearMonth && r.Day === day);
      const mSales = salesRows.filter((s) => s.YearMonth === m.yearMonth && s.Day === day);
      const kpis = computeKpiMetrics(mAds, mSales, mode);
      byMonth[m.yearMonth] = {
        adSpend: kpis.adSpend,
        adSales: kpis.adSales,
        overallSales: kpis.overallSales,
        roas: kpis.adRoas,
      };
    }
    return { day, byMonth };
  });
}

export function getMonthLabel(yearMonth: string, monthsAsc: MonthDescriptor[]): string {
  return monthsAsc.find((m) => m.yearMonth === yearMonth)?.shortLabel || yearMonth;
}

export function formatMonthNameFromNum(monthNum: number): UppercaseMonth {
  return MONTHS_UPPER[monthNum - 1] || 'JANUARY';
}
