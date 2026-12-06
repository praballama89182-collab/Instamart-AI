import * as XLSX from 'xlsx';
import type { AdRow, InventoryRow, SalesRow, UppercaseMonth } from '@/src/types/instamart';
import { normalizeCityDisplayName, resolveCityStateZone } from '@/src/utils/cityZoneMapper';
import { classifyProduct } from '@/src/utils/productMapper';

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

const MONTH_ABBR_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function isBlankOrSentinel(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return true;
    const upper = s.toUpperCase();
    return (
      upper === 'NA' ||
      upper === 'N/A' ||
      upper === 'NULL' ||
      upper === 'NONE' ||
      upper === '[]' ||
      upper === '-' ||
      upper === '--'
    );
  }
  return false;
}

export function cleanString(v: unknown, fallback = ''): string {
  if (isBlankOrSentinel(v)) return fallback;
  return String(v).trim();
}

const LOWERCASE_WORDS = new Set(['and', 'or', 'of', 'the', 'for', 'in', 'with', 'to']);

export function formatCategoryLabel(raw: string, fallback = 'Uncategorized'): string {
  const s = raw.trim();
  if (!s) return fallback;
  return s
    .split(/\s+/)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function formatProductDisplayName(raw: string, fallback = 'Unspecified Product'): string {
  const s = raw.trim().replace(/\s+/g, ' ');
  if (!s) return fallback;
  // Preserve mixed-case names as-is (e.g. Sales/Inventory exports)
  const hasUppercase = /[A-Z]/.test(s);
  if (hasUppercase) return s;

  // Format all-lowercase Instamart Ad product names cleanly, uppercasing alphanumeric model codes (k9, rl10)
  return s
    .split(' ')
    .map((word, idx) => {
      if (idx > 0 && LOWERCASE_WORDS.has(word)) return word;
      if (/^[a-z]{1,3}\d+[a-z]*$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export function normalizeProductMatchKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatEnumLabel(raw: string, prefixes: string[]): string {
  const s = raw.trim();
  if (!s) return '';
  let trimmed = s;
  for (const prefix of prefixes) {
    if (trimmed.toUpperCase().startsWith(prefix)) {
      trimmed = trimmed.slice(prefix.length);
      break;
    }
  }
  const upper = trimmed.toUpperCase();
  if (upper === 'CPC' || upper === 'CPM' || upper === 'CPA' || upper === 'ROAS') {
    return upper;
  }
  return trimmed
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function parseNumber(v: unknown, fallback = 0): number {
  if (isBlankOrSentinel(v)) return fallback;
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  const raw = String(v).trim().replace(/[₹$,%\s]/g, '').replace(/,/g, '');
  if (!raw || raw === '-' || raw === '.') return fallback;
  const num = Number(raw);
  return Number.isFinite(num) ? num : fallback;
}

export function parseNullableNumber(v: unknown): number | null {
  if (isBlankOrSentinel(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const raw = String(v).trim().replace(/[₹$,%\s]/g, '').replace(/,/g, '');
  if (!raw || raw === '-' || raw === '.') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

export function parseOpenPosCount(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim();
  if (!s || s === '[]') return 0;
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return 0;
    return inner
      .split(',')
      .map((part) => part.replace(/['"]/g, '').trim())
      .filter(Boolean).length;
  }
  if (isBlankOrSentinel(s)) return 0;
  const num = Number(s.replace(/,/g, ''));
  if (Number.isFinite(num)) return num;
  return s
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean).length;
}

export function parsePercentToPctPoints(v: unknown, fallbackClicks = 0, fallbackImpressions = 0): number {
  if (isBlankOrSentinel(v)) {
    return fallbackImpressions > 0 ? (fallbackClicks / fallbackImpressions) * 100 : 0;
  }
  const str = String(v).trim();
  const hasPct = str.includes('%');
  const num = parseNumber(str, 0);
  if (hasPct) return num;
  if (num > 0 && num <= 1 && fallbackImpressions > 0) {
    const computedPct = (fallbackClicks / fallbackImpressions) * 100;
    if (Math.abs(num * 100 - computedPct) < Math.abs(num - computedPct)) {
      return num * 100;
    }
  }
  return num;
}

interface ParsedDateParts {
  iso: string; // YYYY-MM-DD
  timestamp: number; // UTC midnight ms
  year: number;
  monthNum: number; // 1..12
  yearMonth: string; // YYYY-MM
  month: UppercaseMonth;
  day: number; // 1..31
}

function buildDateParts(year: number, monthNum: number, day: number): ParsedDateParts | null {
  if (year < 2000 || year > 2100 || monthNum < 1 || monthNum > 12 || day < 1 || day > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(year, monthNum - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== monthNum - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(monthNum).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    iso: `${year}-${mm}-${dd}`,
    timestamp: dt.getTime(),
    year,
    monthNum,
    yearMonth: `${year}-${mm}`,
    month: MONTHS_UPPER[monthNum - 1],
    day,
  };
}

function parseExcelSerial(serial: number): ParsedDateParts | null {
  const ssf = XLSX.SSF ?? (XLSX as unknown as { default?: typeof XLSX }).default?.SSF;
  if (ssf?.parse_date_code) {
    const parsed = ssf.parse_date_code(serial);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return buildDateParts(parsed.y, parsed.m, parsed.d);
    }
  }
  const utcMs = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000;
  const dt = new Date(utcMs);
  if (!Number.isNaN(dt.getTime())) {
    return buildDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

export function parseFlexibleDate(val: unknown): ParsedDateParts | null {
  if (isBlankOrSentinel(val)) return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return buildDateParts(val.getFullYear(), val.getMonth() + 1, val.getDate());
  }

  if (typeof val === 'number' && val > 20000 && val < 85000) {
    const parsed = parseExcelSerial(val);
    if (parsed) return parsed;
  }

  const s = String(val).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 85000) {
      const parsed = parseExcelSerial(serial);
      if (parsed) return parsed;
    }
  }

  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    return buildDateParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (b > 12 && a <= 12) {
      return buildDateParts(y, a, b);
    }
    return buildDateParts(y, b, a);
  }

  const dMonY = s.match(/^(\d{1,2})[-/\s]([A-Za-z]+)[-/\s](\d{2,4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const mon = MONTH_ABBR_MAP[dMonY[2].toLowerCase()];
    let year = Number(dMonY[3]);
    if (year < 100) year += 2000;
    if (mon) return buildDateParts(year, mon, day);
  }

  const native = new Date(s);
  if (!Number.isNaN(native.getTime())) {
    return buildDateParts(native.getUTCFullYear(), native.getUTCMonth() + 1, native.getUTCDate());
  }

  return null;
}

function normalizeHeaderKey(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-./()]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

const AD_HEADER_TOKENS = new Set([
  'METRICS_DATE',
  'CAMPAIGN_ID',
  'CAMPAIGN_NAME',
  'TOTAL_BUDGET_BURNT',
  'TOTAL_GMV',
  'TOTAL_IMPRESSIONS',
  'TOTAL_CLICKS',
  'AD_PROPERTY',
  'AD_RANK',
  'BUDGET_CONSUMED',
  'ESTIMATED_BUDGET_CONSUMED',
  'IMPRESSIONS',
  'DIRECT_SALES',
]);

const SALES_HEADER_TOKENS = new Set([
  'ORDERED_DATE',
  'ORDER_DATE',
  'GROSS_BILL_AMOUNT',
  'TOTAL_GROSS_BILL_AMOUNT',
  'GROSS_SALES',
  'GMV',
  'REVENUE',
  'UNITS_SOLD',
  'QUANTITY',
  'QTY',
  'UNITS',
  'ORDER_ID',
  'ITEM_NAME',
  'PRODUCT_NAME',
  'ITEM_CODE',
  'STORE_ID',
  'AREA_NAME',
  'L1_CATEGORY',
  'L2_CATEGORY',
  'L3_CATEGORY',
  'BASE_MRP',
  'BRAND',
]);

const INVENTORY_HEADER_TOKENS = new Set([
  'FACILITYNAME',
  'FACILITY_NAME',
  'SKUCODE',
  'SKU_CODE',
  'SKUDESCRIPTION',
  'SKU_DESCRIPTION',
  'DAYSONHAND',
  'DAYS_ON_HAND',
  'POTENTIALGMVLOSS',
  'POTENTIAL_GMV_LOSS',
  'OPENPOS',
  'OPEN_POS',
  'OPENPOQUANTITY',
  'OPEN_PO_QUANTITY',
  'WAREHOUSEQTYAVAILABLE',
  'WAREHOUSE_QTY_AVAILABLE',
  'STORAGETYPE',
  'STORAGE_TYPE',
]);

function findHeaderRowIndex(matrix: unknown[][], tokenSet: Set<string>): { headerIndex: number; skippedRows: number } {
  const limit = Math.min(matrix.length, 45);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const normalizedCells = row.map(normalizeHeaderKey).filter(Boolean);
    if (normalizedCells.length < 2) continue;

    let score = 0;
    for (const cell of normalizedCells) {
      if (tokenSet.has(cell)) score += 3;
    }

    const joined = normalizedCells.join(' ');
    if (joined.includes('SELECTED_FILTERS') || joined.startsWith('FROM_DATE') || joined.startsWith('TO_DATE')) {
      score -= 5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestScore <= 0) {
    for (let i = 0; i < limit; i++) {
      const row = matrix[i];
      if (!Array.isArray(row)) continue;
      const nonEmpty = row.filter((c) => !isBlankOrSentinel(c)).length;
      if (nonEmpty >= 3) {
        bestIdx = i;
        break;
      }
    }
  }

  return { headerIndex: bestIdx, skippedRows: bestIdx };
}

/**
 * Strictly reads ONLY the first worksheet/tab (`workbook.SheetNames[0]`)
 * for .xlsx / .xls / .xlsb / .xlsm / .csv uploads.
 */
function readFirstSheetMatrix(buffer: ArrayBuffer): {
  matrix: unknown[][];
  firstSheetName: string | null;
} {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0] || null;
  if (!firstSheetName) return { matrix: [], firstSheetName: null };
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true }) as unknown[][];
  return { matrix, firstSheetName };
}

function buildRowLookup(headers: string[], row: unknown[]): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (let c = 0; c < headers.length; c++) {
    const key = headers[c];
    if (!key) continue;
    obj[key] = row[c];
  }
  return obj;
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  for (const key of candidates) {
    if (key in row && !isBlankOrSentinel(row[key])) {
      return row[key];
    }
  }
  return undefined;
}

function inferAdPropertyFromContext(keyword: string, matchType: string, campaignName: string): string {
  const kw = keyword.trim();
  const mt = matchType.trim();
  if ((kw && kw.toUpperCase() !== 'NA' && kw !== '-') || (mt && mt.toUpperCase() !== 'NA' && mt.toUpperCase() !== 'ALL')) {
    return 'Keyword Based Ads';
  }
  if (/gts|guaranteed|top[\s_-]*slot/i.test(campaignName)) {
    return 'Guaranteed Top Slot Ads - Branded';
  }
  if (/kba|keyword/i.test(campaignName)) {
    return 'Keyword Based Ads';
  }
  return 'Display / Non-Keyword Ads';
}

function deriveAdTypeCombined(
  adProperty: string,
  matchType: string,
  keyword = '',
  campaignName = ''
): string {
  const prop = adProperty.trim();
  const match = matchType.trim();
  const hasRealMatch = Boolean(match && match.toUpperCase() !== 'NA' && match.toUpperCase() !== 'ALL');

  if (prop && hasRealMatch) {
    if (prop.toLowerCase().includes(match.toLowerCase())) return prop;
    return `${prop} · ${match}`;
  }
  if (prop) return prop;

  const inferredProp = inferAdPropertyFromContext(keyword, match, campaignName);
  if (hasRealMatch) {
    return `${inferredProp} · ${match}`;
  }
  return inferredProp;
}

export async function parseAdFile(file: File): Promise<{
  rows: AdRow[];
  skippedPreambleRows: number;
  detectedColumns: string[];
  sheetName: string | null;
}> {
  const buffer = await file.arrayBuffer();
  const { matrix, firstSheetName } = readFirstSheetMatrix(buffer);
  if (matrix.length < 2) {
    return { rows: [], skippedPreambleRows: 0, detectedColumns: [], sheetName: firstSheetName };
  }

  const { headerIndex, skippedRows } = findHeaderRowIndex(matrix, AD_HEADER_TOKENS);
  const rawHeaderRow = matrix[headerIndex] || [];
  const headers = rawHeaderRow.map(normalizeHeaderKey);
  const detectedColumns = rawHeaderRow.map((h) => cleanString(h)).filter(Boolean);

  const rows: AdRow[] = [];

  for (let r = headerIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow) || rawRow.every((cell) => isBlankOrSentinel(cell))) continue;

    const record = buildRowLookup(headers, rawRow);

    const rawDate = pickField(record, ['METRICS_DATE', 'DATE', 'ORDERED_DATE', 'ORDER_DATE', 'DATE_IST', 'REPORT_DATE', 'DAY']);
    const dateParts = parseFlexibleDate(rawDate);
    if (!dateParts) continue;

    const startParsed = parseFlexibleDate(pickField(record, ['CAMPAIGN_START_DATE', 'START_DATE']));
    const endParsed = parseFlexibleDate(pickField(record, ['CAMPAIGN_END_DATE', 'END_DATE']));

    const budgetConsumed = parseNumber(
      pickField(record, ['TOTAL_BUDGET_BURNT', 'SPEND', 'BUDGET_CONSUMED', 'ESTIMATED_BUDGET_CONSUMED', 'AD_SPEND', 'COST']),
      0
    );
    const impressions = parseNumber(
      pickField(record, ['TOTAL_IMPRESSIONS', 'IMPRESSIONS', 'IMPR']),
      0
    );
    const clicks = parseNumber(
      pickField(record, ['TOTAL_CLICKS', 'CLICKS']),
      0
    );
    const ctrPct = parsePercentToPctPoints(
      pickField(record, ['TOTAL_CTR', 'CTR', 'CTR_%']),
      clicks,
      impressions
    );

    const directAtc = parseNumber(pickField(record, ['DIRECT_ATC', 'DIRECT_A2C']), 0);
    const indirectAtc = parseNumber(pickField(record, ['INDIRECT_ATC', 'INDIRECT_A2C']), 0);
    const rawAtc = pickField(record, ['TOTAL_A2C', 'TOTAL_ATC', 'ATC', 'ADD_TO_CART']);
    const atc = rawAtc !== undefined ? parseNumber(rawAtc, 0) : directAtc + indirectAtc;

    const directOrders = parseNumber(pickField(record, ['DIRECT_ORDERS', 'DIRECT_CONVERSIONS']), 0);
    const indirectOrders = parseNumber(pickField(record, ['INDIRECT_ORDERS', 'INDIRECT_CONVERSIONS']), 0);
    const rawOrders = pickField(record, ['TOTAL_CONVERSIONS', 'CONVERSIONS', 'ORDERS', 'TOTAL_ORDERS', 'QUANTITIES_SOLD', 'UNITS_SOLD']);
    const orders = rawOrders !== undefined ? parseNumber(rawOrders, 0) : directOrders + indirectOrders;

    const totalGmv = parseNumber(
      pickField(record, ['TOTAL_GMV', 'GMV', 'TOTAL_SALES', 'AD_SALES', 'DIRECT_SALES', 'SALES']),
      0
    );
    const directGmv7d = parseNumber(
      pickField(record, ['TOTAL_DIRECT_GMV_7_DAYS', 'DIRECT_GMV_7_DAYS', 'GMV_7D']),
      totalGmv
    );
    const directGmv14d = parseNumber(
      pickField(record, ['TOTAL_DIRECT_GMV_14_DAYS', 'DIRECT_GMV_14_DAYS', 'GMV_14D']),
      totalGmv
    );

    const adRankRaw = parseNullableNumber(
      pickField(record, ['AD_RANK', 'MOST_VIEWED_POSITION', 'AVG_POSITION', 'POSITION', 'RANK'])
    );
    const adRank = adRankRaw !== null && adRankRaw > 0 ? adRankRaw : null;

    const campaignName = cleanString(pickField(record, ['CAMPAIGN_NAME', 'CAMPAIGN']), 'Unnamed Campaign');
    const campaignId = cleanString(pickField(record, ['CAMPAIGN_ID', 'CAMPAIGN_CODE']), '');
    const adPropertyRaw = cleanString(
      pickField(record, ['AD_PROPERTY', 'ADS_TYPE', 'AD_TYPE', 'PLACEMENT', 'PLACEMENT_TYPE', 'AD_PLACEMENT', 'PROPERTY']),
      ''
    );
    const keyword = cleanString(pickField(record, ['KEYWORD', 'SEARCH_TERM', 'TARGET_KEYWORD']), '');
    const matchTypeRaw = cleanString(pickField(record, ['MATCH_TYPE', 'TARGETING_TYPE']), '');
    const matchType = formatEnumLabel(matchTypeRaw, ['KEYWORD_MATCH_TYPE_', 'MATCH_TYPE_']);
    const adProperty = adPropertyRaw || inferAdPropertyFromContext(keyword, matchType, campaignName);
    const goal = cleanString(pickField(record, ['GOAL']), 'NA');
    const budgetType = cleanString(pickField(record, ['BUDGET_TYPE']), 'Daily');
    const targeting = cleanString(pickField(record, ['TARGETING']), '');
    const bidBoosterCategory = cleanString(pickField(record, ['BID_BOOSTER_CATEGORY']), 'NA');
    const bidBoosterPerc = cleanString(pickField(record, ['BID_BOOSTER_PERC']), 'NA');
    const eCpm = parseNullableNumber(pickField(record, ['ECPM']));
    const eCpc = parseNullableNumber(pickField(record, ['ECPC']));
    const totalBudget = parseNumber(pickField(record, ['TOTAL_BUDGET', 'DAILY_BUDGET', 'BUDGET']), 0);
    const brandedSearchesClicks = parseNumber(
      pickField(record, ['BRANDED_SEARCHES_CLICKS', 'BRANDED_CLICKS']),
      0
    );
    const a2cRate = parsePercentToPctPoints(
      pickField(record, ['A2C_RATE', 'ATC_RATE']),
      atc,
      clicks
    );
    const totalRoi = parseNumber(
      pickField(record, ['TOTAL_ROI', 'ROI']),
      budgetConsumed > 0 ? totalGmv / budgetConsumed : 0
    );
    const directRoi7d = parseNumber(
      pickField(record, ['TOTAL_DIRECT_ROI_7_DAYS', 'DIRECT_ROI_7_DAYS']),
      budgetConsumed > 0 ? directGmv7d / budgetConsumed : 0
    );
    const directRoi14d = parseNumber(
      pickField(record, ['TOTAL_DIRECT_ROI_14_DAYS', 'DIRECT_ROI_14_DAYS']),
      budgetConsumed > 0 ? directGmv14d / budgetConsumed : 0
    );

    const l1Category = formatCategoryLabel(
      cleanString(pickField(record, ['L1_CATEGORY', 'L1', 'CATEGORY_L1', 'CATEGORY']), ''),
      'Uncategorized'
    );
    const l2Category = formatCategoryLabel(
      cleanString(pickField(record, ['L2_CATEGORY', 'L2', 'CATEGORY_L2', 'SUB_CATEGORY']), ''),
      'Uncategorized'
    );
    const productName = formatProductDisplayName(
      cleanString(pickField(record, ['PRODUCT_NAME', 'SKU_NAME', 'ITEM_NAME', 'TITLE']), ''),
      'Unspecified Product'
    );
    const skuCode = cleanString(pickField(record, ['SKU_CODE', 'SKUCODE', 'ITEM_CODE', 'PRODUCT_ID']), '');
    const cityRaw = cleanString(pickField(record, ['CITY', 'CITY_NAME', 'LOCATION']), '');
    const city = normalizeCityDisplayName(cityRaw, 'All Cities');
    const brandName = cleanString(pickField(record, ['BRAND_NAME', 'BRAND']), '');
    const statusRaw = cleanString(pickField(record, ['CAMPAIGN_STATUS', 'STATUS']), 'Active');
    const campaignStatus = formatEnumLabel(statusRaw, ['CAMPAIGN_STATUS_']) || 'Active';
    const biddingRaw = cleanString(pickField(record, ['BIDDING_TYPE', 'BID_TYPE']), 'Standard');
    const biddingType = formatEnumLabel(biddingRaw, ['BIDDING_STRATEGY_TYPE_', 'BIDDING_TYPE_']) || 'Standard';
    const classification = classifyProduct({
      productName,
      campaignName,
      l2Category,
      l1Category,
    });

    rows.push({
      sourceFile: file.name,
      TAB_NAME: firstSheetName || 'CSV',
      METRICS_DATE_RAW: cleanString(rawDate, dateParts.iso),
      Date: dateParts.iso,
      _date_dt: dateParts.timestamp,
      Year: dateParts.year,
      MonthNum: dateParts.monthNum,
      YearMonth: dateParts.yearMonth,
      Month: dateParts.month,
      Day: dateParts.day,
      CAMPAIGN_START_DATE: startParsed?.iso,
      CAMPAIGN_END_DATE: endParsed?.iso,
      GOAL: goal,
      BUDGET_TYPE: budgetType,
      TARGETING: targeting,
      BID_BOOSTER_CATEGORY: bidBoosterCategory,
      BID_BOOSTER_PERC: bidBoosterPerc,
      eCPM: eCpm,
      eCPC: eCpc,
      TOTAL_BUDGET: totalBudget,
      BRANDED_SEARCHES_CLICKS: brandedSearchesClicks,
      A2C_RATE: a2cRate,
      TOTAL_ROI: totalRoi,
      TOTAL_DIRECT_ROI_7_DAYS: directRoi7d,
      TOTAL_DIRECT_ROI_14_DAYS: directRoi14d,
      _budget_consumed: budgetConsumed,
      _impressions: impressions,
      _clicks: clicks,
      _ctr_pct: ctrPct,
      _atc: atc,
      _orders: orders,
      _sales: totalGmv,
      _direct_gmv_7d: directGmv7d,
      _direct_gmv_14d: directGmv14d,
      _most_viewed_position: adRank,
      CAMPAIGN_NAME: campaignName,
      CAMPAIGN_ID: campaignId,
      AD_PROPERTY: adProperty,
      KEYWORD: keyword,
      MATCH_TYPE: matchType,
      'Ad Type Combined': deriveAdTypeCombined(adPropertyRaw, matchType, keyword, campaignName),
      L1_CATEGORY: l1Category,
      L2_CATEGORY: l2Category,
      PRODUCT_CATEGORY: classification.productCategory,
      PRODUCT_SUBTYPE: classification.productSubType,
      PRODUCT_NAME: productName,
      SKU_CODE: skuCode,
      CITY: city,
      BRAND_NAME: brandName,
      CAMPAIGN_STATUS: campaignStatus,
      BIDDING_TYPE: biddingType,
    });
  }

  return { rows, skippedPreambleRows: skippedRows, detectedColumns, sheetName: firstSheetName };
}

export async function parseSalesFile(file: File): Promise<{
  rows: SalesRow[];
  skippedPreambleRows: number;
  detectedColumns: string[];
  sheetName: string | null;
}> {
  const buffer = await file.arrayBuffer();
  const { matrix, firstSheetName } = readFirstSheetMatrix(buffer);
  if (matrix.length < 2) {
    return { rows: [], skippedPreambleRows: 0, detectedColumns: [], sheetName: firstSheetName };
  }

  const { headerIndex, skippedRows } = findHeaderRowIndex(matrix, SALES_HEADER_TOKENS);
  const rawHeaderRow = matrix[headerIndex] || [];
  const headers = rawHeaderRow.map(normalizeHeaderKey);
  const detectedColumns = rawHeaderRow.map((h) => cleanString(h)).filter(Boolean);

  const rows: SalesRow[] = [];

  for (let r = headerIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow) || rawRow.every((cell) => isBlankOrSentinel(cell))) continue;

    const record = buildRowLookup(headers, rawRow);
    const rawDate = pickField(record, [
      'ORDERED_DATE',
      'ORDER_DATE',
      'DATE',
      'METRICS_DATE',
      'DATE_IST',
      'CREATED_AT',
      'INVOICE_DATE',
    ]);
    const dateParts = parseFlexibleDate(rawDate);
    if (!dateParts) continue;

    const grossAmt = parseNumber(
      pickField(record, [
        'GMV',
        'TOTAL_GROSS_BILL_AMOUNT',
        'GROSS_BILL_AMOUNT',
        'GROSS_SALES',
        'REVENUE',
        'NET_SALES',
        'TOTAL_AMOUNT',
        'SALES',
      ]),
      0
    );
    const qty = parseNumber(
      pickField(record, ['UNITS_SOLD', 'QUANTITY', 'QTY', 'UNITS', 'ORDERED_QTY']),
      0
    );

    const productName = formatProductDisplayName(
      cleanString(pickField(record, ['PRODUCT_NAME', 'ITEM_NAME', 'SKU_DESCRIPTION', 'SKU_NAME']), ''),
      'Unspecified Product'
    );
    const skuCode = cleanString(pickField(record, ['ITEM_CODE', 'SKU_CODE', 'SKUCODE', 'PRODUCT_ID']), '');
    const city = normalizeCityDisplayName(
      cleanString(pickField(record, ['CITY', 'CITY_NAME', 'DELIVERY_CITY']), ''),
      'All Cities'
    );
    const l1 = formatCategoryLabel(
      cleanString(pickField(record, ['L1_CATEGORY', 'L1', 'CATEGORY']), ''),
      'Uncategorized'
    );
    const l2 = formatCategoryLabel(
      cleanString(pickField(record, ['L2_CATEGORY', 'L2', 'SUB_CATEGORY']), ''),
      'Uncategorized'
    );
    const l3 = formatCategoryLabel(
      cleanString(pickField(record, ['L3_CATEGORY', 'L3']), ''),
      ''
    );
    const brand = cleanString(pickField(record, ['BRAND', 'BRAND_NAME']), '');
    const areaName = formatCategoryLabel(cleanString(pickField(record, ['AREA_NAME', 'DARKSTORE', 'AREA']), ''), '');
    const storeId = cleanString(pickField(record, ['STORE_ID', 'FACILITY_ID']), '');
    const variant = cleanString(pickField(record, ['VARIANT']), '');
    const baseMrp = parseNullableNumber(pickField(record, ['BASE_MRP', 'MRP']));
    const classification = classifyProduct({
      productName,
      l3Category: l3,
      l2Category: l2,
      l1Category: l1,
    });

    rows.push({
      sourceFile: file.name,
      Date_str: dateParts.iso,
      _sales_dt: dateParts.timestamp,
      Year: dateParts.year,
      MonthNum: dateParts.monthNum,
      YearMonth: dateParts.yearMonth,
      Month: dateParts.month,
      Day: dateParts.day,
      _gross_amt: grossAmt,
      _qty: qty,
      ProductName: productName,
      SkuCode: skuCode,
      City: city,
      L1Category: l1,
      L2Category: l2,
      L3Category: l3 || undefined,
      ProductCategory: classification.productCategory,
      ProductSubType: classification.productSubType,
      Brand: brand || undefined,
      AreaName: areaName || undefined,
      StoreId: storeId || undefined,
      Variant: variant || undefined,
      BaseMrp: baseMrp,
    });
  }

  return { rows, skippedPreambleRows: skippedRows, detectedColumns, sheetName: firstSheetName };
}

export async function parseInventoryFile(file: File): Promise<{
  rows: InventoryRow[];
  skippedPreambleRows: number;
  detectedColumns: string[];
  sheetName: string | null;
}> {
  const buffer = await file.arrayBuffer();
  const { matrix, firstSheetName } = readFirstSheetMatrix(buffer);
  if (matrix.length < 2) {
    return { rows: [], skippedPreambleRows: 0, detectedColumns: [], sheetName: firstSheetName };
  }

  const { headerIndex, skippedRows } = findHeaderRowIndex(matrix, INVENTORY_HEADER_TOKENS);
  const rawHeaderRow = matrix[headerIndex] || [];
  const headers = rawHeaderRow.map(normalizeHeaderKey);
  const detectedColumns = rawHeaderRow.map((h) => cleanString(h)).filter(Boolean);

  const rows: InventoryRow[] = [];

  for (let r = headerIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow) || rawRow.every((cell) => isBlankOrSentinel(cell))) continue;

    const record = buildRowLookup(headers, rawRow);

    const skuCode = cleanString(pickField(record, ['SKUCODE', 'SKU_CODE', 'ITEM_CODE', 'SKU_ID']), '');
    const skuDescription = cleanString(
      pickField(record, ['SKUDESCRIPTION', 'SKU_DESCRIPTION', 'PRODUCT_NAME', 'ITEM_NAME', 'SKU_NAME']),
      ''
    );
    const facilityName = cleanString(
      pickField(record, ['FACILITYNAME', 'FACILITY_NAME', 'WAREHOUSE_NAME', 'HUB_NAME', 'DARKSTORE']),
      'Unknown Facility'
    );
    const rawCity = cleanString(pickField(record, ['CITY', 'CITY_NAME']), '');

    if (!skuCode && !skuDescription && facilityName === 'Unknown Facility') continue;

    const mappedLocation = resolveCityStateZone(rawCity, facilityName);

    const storageType = cleanString(pickField(record, ['STORAGETYPE', 'STORAGE_TYPE', 'TEMP_ZONE']), 'Standard');
    const l1 = formatCategoryLabel(
      cleanString(pickField(record, ['L1', 'L1_CATEGORY', 'CATEGORY']), ''),
      'Uncategorized'
    );
    const l2 = formatCategoryLabel(
      cleanString(pickField(record, ['L2', 'L2_CATEGORY', 'SUB_CATEGORY']), ''),
      'Uncategorized'
    );
    const shelfLifeDays = parseNullableNumber(pickField(record, ['SHELFLIFEDAYS', 'SHELF_LIFE_DAYS', 'SHELF_LIFE']));
    const businessCategory = cleanString(pickField(record, ['BUSINESSCATEGORY', 'BUSINESS_CATEGORY', 'VERTICAL']), 'General');
    const daysOnHand = parseNullableNumber(pickField(record, ['DAYSONHAND', 'DAYS_ON_HAND', 'DOH', 'INVENTORY_COVER_DAYS']));
    const potentialGmvLoss = parseNumber(pickField(record, ['POTENTIALGMVLOSS', 'POTENTIAL_GMV_LOSS', 'GMV_LOSS']), 0);
    const openPos = parseOpenPosCount(pickField(record, ['OPENPOS', 'OPEN_POS', 'OPEN_PO_COUNT']));
    const openPoQuantity = parseNumber(pickField(record, ['OPENPOQUANTITY', 'OPEN_PO_QUANTITY', 'OPEN_PO_QTY']), 0);
    const warehouseQtyAvailable = parseNumber(
      pickField(record, ['WAREHOUSEQTYAVAILABLE', 'WAREHOUSE_QTY_AVAILABLE', 'WH_QTY', 'WAREHOUSE_STOCK']),
      0
    );
    const darkstoreQtyAvailable = parseNumber(
      pickField(record, ['DARKSTOREQTYAVAILABLE', 'DARKSTORE_QTY_AVAILABLE', 'DARKSTORE_STOCK', 'POD_QTY', 'STORE_QTY']),
      0
    );
    const rawSellable = pickField(record, ['SELLABLEQTY', 'SELLABLE_QTY', 'TOTAL_SELLABLE_QTY', 'AVAILABLE_QTY']);
    const sellableQty = rawSellable !== undefined ? parseNumber(rawSellable, 0) : warehouseQtyAvailable + darkstoreQtyAvailable;

    const sold7d = parseNumber(pickField(record, ['SOLD7D', 'SOLD_7D', '7D_SOLD', 'UNITS_SOLD_7D']), 0);
    const sold15d = parseNumber(pickField(record, ['SOLD15D', 'SOLD_15D', '15D_SOLD', 'UNITS_SOLD_15D']), 0);
    const sold30d = parseNumber(pickField(record, ['SOLD30D', 'SOLD_30D', '30D_SOLD', 'UNITS_SOLD_30D']), 0);
    const classification = classifyProduct({
      productName: skuDescription,
      l2Category: l2,
      l1Category: l1,
    });

    rows.push({
      sourceFile: file.name,
      StorageType: storageType,
      FacilityName: facilityName,
      City: rawCity || mappedLocation.city,
      NormalizedCity: mappedLocation.city,
      State: mappedLocation.state,
      Zone: mappedLocation.zone,
      SkuCode: skuCode || skuDescription.slice(0, 18) || `SKU-${r}`,
      SkuDescription: skuDescription || skuCode || 'Unnamed SKU',
      L1: l1,
      L2: l2,
      ProductCategory: classification.productCategory,
      ProductSubType: classification.productSubType,
      ShelfLifeDays: shelfLifeDays,
      BusinessCategory: businessCategory,
      DaysOnHand: daysOnHand,
      PotentialGmvLoss: potentialGmvLoss,
      OpenPos: openPos,
      OpenPoQuantity: openPoQuantity,
      WarehouseQtyAvailable: warehouseQtyAvailable,
      DarkstoreQtyAvailable: darkstoreQtyAvailable,
      SellableQty: sellableQty,
      Sold7d: sold7d,
      Sold15d: sold15d,
      Sold30d: sold30d,
    });
  }

  return { rows, skippedPreambleRows: skippedRows, detectedColumns, sheetName: firstSheetName };
}
