import ExcelJS from 'exceljs';
import type {
  AdRow,
  AttributionMode,
  InventoryRow,
  KpiMetrics,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import {
  type AdDimensionKey,
  buildDailySeries,
  buildDayOfWeekSeries,
  buildDimensionSummary,
  buildMonthlySummaryRows,
  buildMtdDayComparison,
  buildWeeklySeries,
  computeKpiMetrics,
  getAdSalesByMode,
  getPriorRawMonth,
} from '@/src/analytics/analytics';
import { buildAdPropertyKeywordsHierarchy } from '@/src/analytics/adPropertyKeywordsAnalytics';
import { buildCampaignKeywordsHierarchy } from '@/src/analytics/campaignKeywordsAnalytics';
import { buildKeywordAnalytics, type KeywordInsightRow } from '@/src/analytics/keywordAnalytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { computeInventoryAnalytics } from '@/src/analytics/inventoryAnalytics';
import { computeInventoryForecasting } from '@/src/analytics/inventoryForecastAnalytics';
import { computeGrowthMatrix, type GrowthDimension } from '@/src/analytics/growthMatrixAnalytics';
import { resolveCpcOrCpm } from '@/src/utils/formatters';

export type ExcelColumnFormat = 'text' | 'int' | 'currency' | 'decimal2' | 'pct' | 'rank1';

export interface ExcelColumnDef {
  header: string;
  key: string;
  format?: ExcelColumnFormat;
  minWidth?: number;
}

const FORMAT_STRING_MAP: Record<ExcelColumnFormat, string> = {
  text: '@',
  int: '#,##0',
  currency: '₹#,##0.00',
  decimal2: '0.00',
  pct: '0.00%',
  rank1: '0.0',
};

function sanitizeSheetName(name: string, usedNames?: Set<string>): string {
  const base = name.replace(/[*?:\\/[\]]/g, '').trim().slice(0, 31) || 'Sheet';
  if (!usedNames) return base;
  let candidate = base;
  let n = 2;
  while (usedNames.has(candidate)) {
    const suffix = ` (${n++})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
  }
  usedNames.add(candidate);
  return candidate;
}

function addStyledSheet(
  wb: ExcelJS.Workbook,
  usedNames: Set<string>,
  rawTitle: string,
  columns: ExcelColumnDef[],
  rows: Array<Record<string, string | number | null | undefined>>
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sanitizeSheetName(rawTitle, usedNames));
  styleAndPopulateSheet(ws, columns, rows);
  return ws;
}

function styleAndPopulateSheet(
  ws: ExcelJS.Worksheet,
  columns: ExcelColumnDef[],
  rows: Array<Record<string, string | number | null | undefined>>
): void {
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  ws.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: Math.max(col.minWidth || 12, col.header.length + 4),
  }));

  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: false };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E3A8A' } },
      bottom: { style: 'thin', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  const colWidths = columns.map((c) => Math.max(c.minWidth || 12, c.header.length + 4));

  rows.forEach((r, rowIdx) => {
    const rowValues: Record<string, string | number | null> = {};
    columns.forEach((col, colIdx) => {
      let val = r[col.key];
      if (val === undefined || val === null) {
        rowValues[col.key] = null;
        return;
      }
      if (col.format === 'pct' && typeof val === 'number') {
        val = val / 100;
      }
      rowValues[col.key] = val;
      if (rowIdx < 500) {
        const len = String(val).length + 4;
        if (len > colWidths[colIdx]) {
          colWidths[colIdx] = Math.min(48, len);
        }
      }
    });

    const addedRow = ws.addRow(rowValues);
    addedRow.height = 20;
    const isAlt = rowIdx % 2 === 1;

    addedRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const colDef = columns[colNumber - 1];
      const fmt = colDef?.format || 'text';
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
      if (isAlt) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (fmt !== 'text') {
        cell.numFmt = FORMAT_STRING_MAP[fmt];
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  columns.forEach((_, idx) => {
    const col = ws.getColumn(idx + 1);
    col.width = colWidths[idx];
  });
}

async function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportSingleSheetExcel(
  sheetName: string,
  filename: string,
  columns: ExcelColumnDef[],
  rows: Array<Record<string, string | number | null | undefined>>
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const ws = wb.addWorksheet(sanitizeSheetName(sheetName));
  styleAndPopulateSheet(ws, columns, rows);
  await downloadWorkbook(wb, filename);
}

function kpiToRow(label: string, k: KpiMetrics, extra: Record<string, string | number | null> = {}) {
  const cpcCpm = resolveCpcOrCpm(k);
  return {
    ...extra,
    label,
    adSpend: k.adSpend,
    adSales: k.adSales,
    directGmv7d: k.directGmv7d,
    directGmv14d: k.directGmv14d,
    overallSales: k.overallSales,
    organicSales: k.organicSales,
    adRoas: k.adRoas,
    blendedRoas: k.blendedRoas,
    acos: k.acos,
    tacos: k.tacos,
    impressions: k.impressions,
    clicks: k.clicks,
    brandedClicks: k.brandedClicks,
    brandedClickSharePct: k.brandedClickSharePct,
    ctr: k.ctr,
    atc: k.atc,
    atcRate: k.atcRate,
    adOrders: k.adOrders,
    totalUnitsSold: k.totalUnitsSold,
    cvr: k.cvr,
    cpm: k.cpm,
    cpc: k.cpc,
    cpcCpm: cpcCpm.value,
    cpcCpmKind: cpcCpm.kind || '—',
    aov: k.aov,
    avgAdRank: k.avgAdRank,
  };
}

const STANDARD_KPI_COLS: ExcelColumnDef[] = [
  { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
  { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 14 },
  { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 14 },
  { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency', minWidth: 16 },
  { header: 'Ad ROAS', key: 'adRoas', format: 'decimal2', minWidth: 11 },
  { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 14 },
  { header: 'Rate Basis', key: 'cpcCpmKind', format: 'text', minWidth: 11 },
  { header: 'Avg Ad Rank', key: 'avgAdRank', format: 'rank1', minWidth: 12 },
  { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 11 },
  { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
  { header: 'Branded Clicks', key: 'brandedClicks', format: 'int', minWidth: 14 },
  { header: 'Organic Sales (₹)', key: 'organicSales', format: 'currency', minWidth: 16 },
  { header: 'Blended ROAS', key: 'blendedRoas', format: 'decimal2', minWidth: 13 },
  { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 11 },
  { header: 'TACOS %', key: 'tacos', format: 'pct', minWidth: 11 },
  { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
  { header: 'ATC Rate %', key: 'atcRate', format: 'pct', minWidth: 11 },
  { header: 'Orders / Units', key: 'totalUnitsSold', format: 'int', minWidth: 13 },
  { header: 'Ad Orders', key: 'adOrders', format: 'int', minWidth: 11 },
  { header: 'CVR %', key: 'cvr', format: 'pct', minWidth: 10 },
  { header: 'CPC (₹)', key: 'cpc', format: 'currency', minWidth: 12 },
  { header: 'CPM (₹)', key: 'cpm', format: 'currency', minWidth: 12 },
  { header: 'AOV (₹)', key: 'aov', format: 'currency', minWidth: 12 },
];

const AD_ONLY_KPI_COLS: ExcelColumnDef[] = [
  { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
  { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 14 },
  { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 14 },
  { header: 'Ad ROAS', key: 'adRoas', format: 'decimal2', minWidth: 11 },
  { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 14 },
  { header: 'Rate Basis', key: 'cpcCpmKind', format: 'text', minWidth: 11 },
  { header: 'Avg Ad Rank', key: 'avgAdRank', format: 'rank1', minWidth: 12 },
  { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 11 },
  { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
  { header: 'Branded Clicks', key: 'brandedClicks', format: 'int', minWidth: 14 },
  { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 11 },
  { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
  { header: 'ATC Rate %', key: 'atcRate', format: 'pct', minWidth: 11 },
  { header: 'Ad Orders', key: 'adOrders', format: 'int', minWidth: 11 },
  { header: 'CVR %', key: 'cvr', format: 'pct', minWidth: 10 },
  { header: 'CPC (₹)', key: 'cpc', format: 'currency', minWidth: 12 },
  { header: 'CPM (₹)', key: 'cpm', format: 'currency', minWidth: 12 },
  { header: 'AOV (₹)', key: 'aov', format: 'currency', minWidth: 12 },
];

export interface CampaignEnrichedExportRow {
  campaignName: string;
  campaignId: string;
  status: string;
  biddingType: string;
  budgetType: string;
  goal: string;
  targeting: string;
  adType: string;
  dailyBudget: number;
  spendSharePct: number;
  kpis: KpiMetrics;
  roi7d: number;
  roi14d: number;
}

export function buildCampaignEnrichedExportRows(
  adRows: AdRow[],
  mode: AttributionMode
): CampaignEnrichedExportRow[] {
  const byCamp = new Map<string, AdRow[]>();
  let totalSpend = 0;

  for (const r of adRows) {
    totalSpend += r._budget_consumed;
    const key = r.CAMPAIGN_NAME || 'Unnamed Campaign';
    const arr = byCamp.get(key);
    if (arr) arr.push(r);
    else byCamp.set(key, [r]);
  }

  return Array.from(byCamp.entries())
    .map(([campaignName, rows]) => {
      const kpis = computeKpiMetrics(rows, [], mode);
      const first = rows[0];
      // Daily budget per unique date-campaign entry
      const budgetByDate = new Map<string, number>();
      for (const r of rows) {
        if (r.TOTAL_BUDGET > 0) {
          budgetByDate.set(r.Date, Math.max(budgetByDate.get(r.Date) || 0, r.TOTAL_BUDGET));
        }
      }
      const dailyBudget =
        budgetByDate.size > 0
          ? Array.from(budgetByDate.values()).reduce((s, v) => s + v, 0) / budgetByDate.size
          : 0;
      const roi7d = kpis.adSpend > 0 ? kpis.directGmv7d / kpis.adSpend : 0;
      const roi14d = kpis.adSpend > 0 ? kpis.directGmv14d / kpis.adSpend : 0;

      return {
        campaignName,
        campaignId: first?.CAMPAIGN_ID || '',
        status: first?.CAMPAIGN_STATUS || 'Active',
        biddingType: first?.BIDDING_TYPE || 'Standard',
        budgetType: first?.BUDGET_TYPE || 'Daily',
        goal: first?.GOAL || 'NA',
        targeting: first?.TARGETING || '—',
        adType: first?.['Ad Type Combined'] || first?.AD_PROPERTY || 'Instamart Ads',
        dailyBudget,
        spendSharePct: totalSpend > 0 ? (kpis.adSpend / totalSpend) * 100 : 0,
        kpis,
        roi7d,
        roi14d,
      };
    })
    .sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);
}

export interface SalesAreaSummaryRow {
  areaKey: string;
  areaName: string;
  storeId: string;
  city: string;
  unitsSold: number;
  gmv: number;
  skuCount: number;
  avgMrp: number | null;
  asp: number;
}

export function buildSalesAreaBreakdown(salesRows: SalesRow[]): SalesAreaSummaryRow[] {
  const map = new Map<
    string,
    {
      areaName: string;
      storeId: string;
      city: string;
      units: number;
      gmv: number;
      skus: Set<string>;
      mrpSum: number;
      mrpWeight: number;
    }
  >();

  for (const s of salesRows) {
    const area = (s.AreaName || '').trim();
    const store = (s.StoreId || '').trim();
    if (!area && !store) continue;
    const key = `${store}|||${area.toLowerCase()}|||${s.City.toLowerCase()}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        areaName: area || 'Darkstore',
        storeId: store || '—',
        city: s.City,
        units: 0,
        gmv: 0,
        skus: new Set(),
        mrpSum: 0,
        mrpWeight: 0,
      };
      map.set(key, entry);
    }
    entry.units += s._qty;
    entry.gmv += s._gross_amt;
    if (s.ProductName) entry.skus.add(s.ProductName);
    if (s.BaseMrp && s.BaseMrp > 0) {
      const w = s._qty > 0 ? s._qty : 1;
      entry.mrpSum += s.BaseMrp * w;
      entry.mrpWeight += w;
    }
  }

  return Array.from(map.entries())
    .map(([areaKey, v]) => ({
      areaKey,
      areaName: v.areaName,
      storeId: v.storeId,
      city: v.city,
      unitsSold: v.units,
      gmv: v.gmv,
      skuCount: v.skus.size,
      avgMrp: v.mrpWeight > 0 ? v.mrpSum / v.mrpWeight : null,
      asp: v.units > 0 ? v.gmv / v.units : 0,
    }))
    .sort((a, b) => b.gmv - a.gmv || b.unitsSold - a.unitsSold);
}

const DAILY_SERIES_COLS: ExcelColumnDef[] = [
  { header: 'Date', key: 'date', format: 'text', minWidth: 13 },
  { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
  { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 14 },
  { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 14 },
  { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency', minWidth: 16 },
  { header: 'ROAS', key: 'roas', format: 'decimal2', minWidth: 10 },
  { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 13 },
  { header: 'Avg Rank', key: 'avgRank', format: 'rank1', minWidth: 11 },
  { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 10 },
  { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
  { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 10 },
  { header: 'TACOS %', key: 'tacos', format: 'pct', minWidth: 10 },
  { header: 'Organic Sales (₹)', key: 'organicSales', format: 'currency', minWidth: 16 },
  { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
  { header: 'Orders', key: 'adOrders', format: 'int', minWidth: 10 },
  { header: 'CPC (₹)', key: 'cpc', format: 'currency', minWidth: 11 },
  { header: 'CPM (₹)', key: 'cpm', format: 'currency', minWidth: 11 },
];

// ---------------------------------------------------------------------------
// 1. Overview Tab Export
// ---------------------------------------------------------------------------
export async function exportOverviewWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  mode: AttributionMode;
  scopeLabel: string;
}): Promise<void> {
  const { adRows, salesRows, monthsAsc, mode, scopeLabel } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const kpis = computeKpiMetrics(adRows, salesRows, mode);
  const monthlyRows = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, mode);

  addStyledSheet(
    wb,
    usedNames,
    'KPI Summary',
    [{ header: 'Period', key: 'label', format: 'text', minWidth: 20 }, ...STANDARD_KPI_COLS],
    [kpiToRow(`Selected Scope (${scopeLabel})`, kpis), ...monthlyRows.map((m) => kpiToRow(m.sequenceLabel, m.kpis))]
  );

  const daily = buildDailySeries(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Daily Summary',
    DAILY_SERIES_COLS,
    daily.map((d) => ({ ...d, cpcCpm: resolveCpcOrCpm(d).value }))
  );

  const prodCat = buildDimensionSummary(adRows, salesRows, 'PRODUCT_CATEGORY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Category Share',
    [{ header: 'Product Category', key: 'label', format: 'text', minWidth: 22 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    prodCat.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  const prodSub = buildDimensionSummary(adRows, salesRows, 'PRODUCT_SUBTYPE', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Sub-Type Share',
    [{ header: 'Product Sub-Type', key: 'label', format: 'text', minWidth: 26 }, { header: 'Category', key: 'secondary', format: 'text', minWidth: 16 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    prodSub.map((c) => kpiToRow(c.dimensionValue, c.kpis, { secondary: c.secondaryLabel || '', salesShare: c.salesSharePct }))
  );

  const cities = buildDimensionSummary(adRows, salesRows, 'CITY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'City Performance',
    [{ header: 'City', key: 'label', format: 'text', minWidth: 18 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    cities.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Overview_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 2. Product Analysis Tab Export
// ---------------------------------------------------------------------------
export async function exportProductAnalysisWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  mode: AttributionMode;
  scopeLabel: string;
}): Promise<void> {
  const { adRows, salesRows, mode, scopeLabel } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const kpis = computeKpiMetrics(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Portfolio KPIs',
    [{ header: 'Scope', key: 'label', format: 'text', minWidth: 22 }, ...STANDARD_KPI_COLS],
    [kpiToRow(scopeLabel, kpis)]
  );

  const prodCat = buildDimensionSummary(adRows, salesRows, 'PRODUCT_CATEGORY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Category',
    [{ header: 'Product Category', key: 'label', format: 'text', minWidth: 22 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    prodCat.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  const prodSub = buildDimensionSummary(adRows, salesRows, 'PRODUCT_SUBTYPE', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Sub-Type',
    [{ header: 'Product Type', key: 'label', format: 'text', minWidth: 28 }, { header: 'Product Category', key: 'secondary', format: 'text', minWidth: 18 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    prodSub.map((c) => kpiToRow(c.dimensionValue, c.kpis, { secondary: c.secondaryLabel || '', salesShare: c.salesSharePct }))
  );

  const skuMeta = new Map<string, { skuCode: string; mrpSum: number; mrpW: number }>();
  for (const r of adRows) {
    const k = r.PRODUCT_NAME.trim().toLowerCase();
    const cur = skuMeta.get(k) || { skuCode: r.SKU_CODE || '', mrpSum: 0, mrpW: 0 };
    if (!cur.skuCode && r.SKU_CODE) cur.skuCode = r.SKU_CODE;
    skuMeta.set(k, cur);
  }
  for (const s of salesRows) {
    const k = s.ProductName.trim().toLowerCase();
    const cur = skuMeta.get(k) || { skuCode: s.SkuCode || '', mrpSum: 0, mrpW: 0 };
    if (!cur.skuCode && s.SkuCode) cur.skuCode = s.SkuCode;
    if (s.BaseMrp && s.BaseMrp > 0) {
      const w = s._qty > 0 ? s._qty : 1;
      cur.mrpSum += s.BaseMrp * w;
      cur.mrpW += w;
    }
    skuMeta.set(k, cur);
  }

  const products = buildDimensionSummary(adRows, salesRows, 'PRODUCT_NAME', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product SKU Performance',
    [
      { header: 'Product Name', key: 'label', format: 'text', minWidth: 34 },
      { header: 'SKU Code', key: 'skuCode', format: 'text', minWidth: 14 },
      { header: 'Category · Sub-Type', key: 'secondary', format: 'text', minWidth: 28 },
      { header: 'Avg MRP (₹)', key: 'avgMrp', format: 'currency', minWidth: 12 },
      { header: 'ASP (₹)', key: 'asp', format: 'currency', minWidth: 12 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    products.map((c) => {
      const meta = skuMeta.get(c.dimensionValue.trim().toLowerCase());
      const asp = c.kpis.totalUnitsSold > 0 ? c.kpis.overallSales / c.kpis.totalUnitsSold : 0;
      return kpiToRow(c.dimensionValue, c.kpis, {
        skuCode: meta?.skuCode || '',
        secondary: c.secondaryLabel || '',
        avgMrp: meta && meta.mrpW > 0 ? meta.mrpSum / meta.mrpW : null,
        asp,
        salesShare: c.salesSharePct,
      });
    })
  );

  const l1Summary = buildDimensionSummary(adRows, salesRows, 'L1_CATEGORY', mode);
  const l2Summary = buildDimensionSummary(adRows, salesRows, 'L2_CATEGORY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'L1 & L2 Categories',
    [
      { header: 'Level', key: 'level', format: 'text', minWidth: 8 },
      { header: 'Category', key: 'label', format: 'text', minWidth: 24 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    [
      ...l1Summary.map((c) => kpiToRow(c.dimensionValue, c.kpis, { level: 'L1', salesShare: c.salesSharePct })),
      ...l2Summary.map((c) => kpiToRow(c.dimensionValue, c.kpis, { level: 'L2', salesShare: c.salesSharePct })),
    ]
  );

  const areaRows = buildSalesAreaBreakdown(salesRows);
  if (areaRows.length > 0) {
    addStyledSheet(
      wb,
      usedNames,
      'Darkstore Area Sales',
      [
        { header: 'Store ID', key: 'storeId', format: 'text', minWidth: 13 },
        { header: 'Area / Darkstore', key: 'areaName', format: 'text', minWidth: 22 },
        { header: 'City', key: 'city', format: 'text', minWidth: 16 },
        { header: 'Active SKUs', key: 'skuCount', format: 'int', minWidth: 12 },
        { header: 'Units Sold', key: 'unitsSold', format: 'int', minWidth: 12 },
        { header: 'Overall GMV (₹)', key: 'gmv', format: 'currency', minWidth: 15 },
        { header: 'Avg MRP (₹)', key: 'avgMrp', format: 'currency', minWidth: 12 },
        { header: 'ASP (₹)', key: 'asp', format: 'currency', minWidth: 12 },
      ],
      areaRows.map((a) => ({ ...a }))
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Product_Analysis_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 3. Campaigns Insights Tab Export
// ---------------------------------------------------------------------------
export async function exportCampaignsInsightsWorkbook(params: {
  adRows: AdRow[];
  mode: AttributionMode;
}): Promise<void> {
  const { adRows, mode } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const campRows = buildCampaignEnrichedExportRows(adRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Campaign Performance',
    [
      { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 28 },
      { header: 'Campaign ID', key: 'campaignId', format: 'text', minWidth: 14 },
      { header: 'Status', key: 'status', format: 'text', minWidth: 12 },
      { header: 'Ad Property / Match', key: 'adType', format: 'text', minWidth: 24 },
      { header: 'Bidding', key: 'biddingType', format: 'text', minWidth: 12 },
      { header: 'Budget Type', key: 'budgetType', format: 'text', minWidth: 12 },
      { header: 'Daily Budget (₹)', key: 'dailyBudget', format: 'currency', minWidth: 15 },
      { header: 'Goal', key: 'goal', format: 'text', minWidth: 12 },
      { header: 'Targeting', key: 'targeting', format: 'text', minWidth: 16 },
      { header: 'Spend Share %', key: 'spendSharePct', format: 'pct', minWidth: 13 },
      { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 14 },
      { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 14 },
      { header: '7d Direct GMV (₹)', key: 'directGmv7d', format: 'currency', minWidth: 15 },
      { header: '14d Direct GMV (₹)', key: 'directGmv14d', format: 'currency', minWidth: 16 },
      { header: 'ROAS', key: 'adRoas', format: 'decimal2', minWidth: 10 },
      { header: '7d ROI', key: 'roi7d', format: 'decimal2', minWidth: 10 },
      { header: '14d ROI', key: 'roi14d', format: 'decimal2', minWidth: 10 },
      { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 10 },
      { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
      { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 10 },
      { header: 'Branded Clicks', key: 'brandedClicks', format: 'int', minWidth: 14 },
      { header: 'Branded Share %', key: 'brandedClickSharePct', format: 'pct', minWidth: 14 },
      { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 13 },
      { header: 'Rate Basis', key: 'cpcCpmKind', format: 'text', minWidth: 11 },
      { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
      { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
      { header: 'ATC Rate %', key: 'atcRate', format: 'pct', minWidth: 11 },
      { header: 'Orders', key: 'adOrders', format: 'int', minWidth: 10 },
      { header: 'CVR %', key: 'cvr', format: 'pct', minWidth: 10 },
      { header: 'Avg Ad Rank', key: 'avgAdRank', format: 'rank1', minWidth: 12 },
    ],
    campRows.map((c) =>
      kpiToRow(c.campaignName, c.kpis, {
        campaignName: c.campaignName,
        campaignId: c.campaignId,
        status: c.status,
        adType: c.adType,
        biddingType: c.biddingType,
        budgetType: c.budgetType,
        dailyBudget: c.dailyBudget,
        goal: c.goal,
        targeting: c.targeting,
        spendSharePct: c.spendSharePct,
        roi7d: c.roi7d,
        roi14d: c.roi14d,
      })
    )
  );

  const adTypes = buildDimensionSummary(adRows, [], 'Ad Type Combined', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Ad Property & Match Type',
    [{ header: 'Ad Property / Match Type', key: 'label', format: 'text', minWidth: 28 }, { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 }, ...AD_ONLY_KPI_COLS],
    adTypes.map((c) => kpiToRow(c.dimensionValue, c.kpis, { spendShare: c.spendSharePct }))
  );

  const adPropHierarchy = buildAdPropertyKeywordsHierarchy(adRows, mode);
  const flatAdPropKws: Array<Record<string, string | number | null>> = [];
  for (const prop of adPropHierarchy) {
    if (!prop.hasKeywords) continue;
    for (const kw of prop.keywords) {
      flatAdPropKws.push(
        kpiToRow(kw.keyword, kw.kpis, {
          adTypeCombined: prop.adTypeCombined,
          keyword: kw.keyword,
          matchType: kw.matchType,
          propSpendShare: kw.spendShareInPropertyPct,
        })
      );
    }
  }
  if (flatAdPropKws.length > 0) {
    addStyledSheet(
      wb,
      usedNames,
      'Ad Property-Keyword Map',
      [
        { header: 'Ad Property / Match Type', key: 'adTypeCombined', format: 'text', minWidth: 28 },
        { header: 'Keyword (By Spend)', key: 'keyword', format: 'text', minWidth: 24 },
        { header: 'Match Type', key: 'matchType', format: 'text', minWidth: 13 },
        { header: '% of Prop Spend', key: 'propSpendShare', format: 'pct', minWidth: 14 },
        ...AD_ONLY_KPI_COLS,
      ],
      flatAdPropKws
    );
  }

  // Keyword Intelligence Sheets
  const kwAnalytics = buildKeywordAnalytics(adRows, mode);
  const kwSheetCols: ExcelColumnDef[] = [
    { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
    { header: 'Category', key: 'primaryCategory', format: 'text', minWidth: 16 },
    { header: 'Campaigns', key: 'campaignCount', format: 'int', minWidth: 11 },
    { header: '% Spend', key: 'spendSharePct', format: 'pct', minWidth: 11 },
    { header: 'Above Median ROAS', key: 'aboveMedian', format: 'text', minWidth: 17 },
    ...AD_ONLY_KPI_COLS,
  ];
  const mapKwRows = (list: KeywordInsightRow[]) =>
    list.map((k) =>
      kpiToRow(k.keyword, k.kpis, {
        keyword: k.keyword,
        primaryCategory: k.primaryCategory,
        campaignCount: k.campaignCount,
        spendSharePct: k.spendSharePct,
        aboveMedian: k.aboveMedianRoas ? `Yes (>= ${kwAnalytics.medianRoas.toFixed(2)}x)` : 'No',
      })
    );

  addStyledSheet(wb, usedNames, 'All Keywords', kwSheetCols, mapKwRows(kwAnalytics.allKeywords));
  addStyledSheet(wb, usedNames, 'Top 20 Selfie Sticks', kwSheetCols, mapKwRows(kwAnalytics.selfieStickTop20));
  addStyledSheet(wb, usedNames, 'Top 20 Ring Lights', kwSheetCols, mapKwRows(kwAnalytics.ringLightTop20));
  addStyledSheet(wb, usedNames, 'Scalable Keywords', kwSheetCols, mapKwRows(kwAnalytics.scalableKeywords));
  addStyledSheet(wb, usedNames, 'Ring Lights Keywords', kwSheetCols, mapKwRows(kwAnalytics.ringLightTopKeywords));
  addStyledSheet(wb, usedNames, 'Selfie Sticks Keywords', kwSheetCols, mapKwRows(kwAnalytics.selfieStickTopKeywords));

  const flatKwCampaignMap: Array<Record<string, string | number | null>> = [];
  for (const kw of kwAnalytics.allKeywords) {
    for (const c of kw.campaigns) {
      flatKwCampaignMap.push(
        kpiToRow(kw.keyword, c.kpis, {
          keyword: kw.keyword,
          primaryCategory: kw.primaryCategory,
          campaignCount: kw.campaignCount,
          campaignName: c.campaignName,
          adProperty: c.adProperty,
          matchType: c.matchType,
          kwSpendShare: c.spendShareInKeywordPct,
        })
      );
    }
  }
  addStyledSheet(
    wb,
    usedNames,
    'Keyword-Campaign Map',
    [
      { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
      { header: 'Category', key: 'primaryCategory', format: 'text', minWidth: 15 },
      { header: 'Campaign Count', key: 'campaignCount', format: 'int', minWidth: 14 },
      { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 28 },
      { header: 'Ad Property', key: 'adProperty', format: 'text', minWidth: 18 },
      { header: 'Match Type', key: 'matchType', format: 'text', minWidth: 13 },
      { header: '% of Kw Spend', key: 'kwSpendShare', format: 'pct', minWidth: 13 },
      ...AD_ONLY_KPI_COLS,
    ],
    flatKwCampaignMap
  );

  const hierarchy = buildCampaignKeywordsHierarchy(adRows, mode);
  const flatKw: Array<Record<string, string | number | null>> = [];
  for (const c of hierarchy) {
    for (const k of c.keywords) {
      const cpcCpm = resolveCpcOrCpm(k.kpis);
      flatKw.push({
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
        brandedClicks: k.kpis.brandedClicks,
        cpcCpm: cpcCpm.value,
        cpcCpmKind: cpcCpm.kind || '—',
        ctr: k.kpis.ctr,
        atc: k.kpis.atc,
        atcRate: k.kpis.atcRate,
        orders: k.kpis.adOrders,
        avgRank: k.kpis.avgAdRank,
        spendShare: k.spendShareInCampaignPct,
      });
    }
  }
  addStyledSheet(
    wb,
    usedNames,
    'Campaign Keyword Drilldown',
    [
      { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 26 },
      { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 22 },
      { header: 'Match Type', key: 'matchType', format: 'text', minWidth: 12 },
      { header: 'Ad Property', key: 'adProperty', format: 'text', minWidth: 20 },
      { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' },
      { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' },
      { header: 'ROAS', key: 'roas', format: 'decimal2' },
      { header: 'ACOS %', key: 'acos', format: 'pct' },
      { header: 'Impressions', key: 'impressions', format: 'int' },
      { header: 'Clicks', key: 'clicks', format: 'int' },
      { header: 'Branded Clicks', key: 'brandedClicks', format: 'int' },
      { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
      { header: 'Rate Basis', key: 'cpcCpmKind', format: 'text', minWidth: 10 },
      { header: 'CTR %', key: 'ctr', format: 'pct' },
      { header: 'ATC', key: 'atc', format: 'int' },
      { header: 'ATC Rate %', key: 'atcRate', format: 'pct' },
      { header: 'Orders', key: 'orders', format: 'int' },
      { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
      { header: 'Spend Share %', key: 'spendShare', format: 'pct' },
    ],
    flatKw
  );

  const cannib = detectKeywordCannibalization(adRows, mode);
  const flatOverlap: Array<Record<string, string | number | null>> = [];
  for (const item of cannib) {
    for (const c of item.campaigns) {
      const rate = resolveCpcOrCpm(c);
      flatOverlap.push({
        keyword: item.keyword,
        campaignCount: item.campaignCount,
        severity: item.severity,
        topShare: item.topCampaignSharePct,
        campaignName: c.campaignName,
        matchType: c.matchType,
        adSpend: c.adSpend,
        adSales: c.adSales,
        roas: c.roas,
        clicks: c.clicks,
        cpcCpm: rate.value,
        rateKind: rate.kind || '—',
        orders: c.orders,
        sharePct: c.spendSharePct,
        avgRank: c.avgRank,
      });
    }
  }
  addStyledSheet(
    wb,
    usedNames,
    'Keyword Overlap',
    [
      { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 22 },
      { header: 'Campaigns', key: 'campaignCount', format: 'int' },
      { header: 'Severity', key: 'severity', format: 'text' },
      { header: 'Top Share %', key: 'topShare', format: 'pct' },
      { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 26 },
      { header: 'Match Type', key: 'matchType', format: 'text' },
      { header: 'Campaign Spend (₹)', key: 'adSpend', format: 'currency' },
      { header: 'Campaign GMV (₹)', key: 'adSales', format: 'currency' },
      { header: 'ROAS', key: 'roas', format: 'decimal2' },
      { header: 'Clicks', key: 'clicks', format: 'int' },
      { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
      { header: 'Rate Basis', key: 'rateKind', format: 'text', minWidth: 10 },
      { header: 'Orders', key: 'orders', format: 'int' },
      { header: 'Spend Share %', key: 'sharePct', format: 'pct' },
      { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
    ],
    flatOverlap
  );

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Campaigns_Insights_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 4. MoM Analytics Tab Export
// ---------------------------------------------------------------------------
export async function exportMomWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  mode: AttributionMode;
}): Promise<void> {
  const { adRows, salesRows, monthsAsc, globalMonth, mode } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const monthlySummary = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Monthly Trajectory',
    [
      { header: 'Month', key: 'label', format: 'text', minWidth: 16 },
      ...STANDARD_KPI_COLS,
      { header: 'ROAS Δ', key: 'roasMomDelta', format: 'decimal2', minWidth: 11 },
    ],
    monthlySummary.map((m) =>
      kpiToRow(m.sequenceLabel, m.kpis, {
        roasMomDelta: m.roasMomDelta,
      })
    )
  );

  const activeFocusYm =
    globalMonth !== 'ALL' ? globalMonth : monthsAsc[monthsAsc.length - 1]?.yearMonth || null;
  const priorYm = activeFocusYm ? getPriorRawMonth(activeFocusYm, monthsAsc) : null;
  const curAds = activeFocusYm ? adRows.filter((r) => r.YearMonth === activeFocusYm) : adRows;
  const curSales = activeFocusYm ? salesRows.filter((s) => s.YearMonth === activeFocusYm) : salesRows;
  const pAds = priorYm ? adRows.filter((r) => r.YearMonth === priorYm) : [];
  const pSales = priorYm ? salesRows.filter((s) => s.YearMonth === priorYm) : [];

  const dims: Array<{ key: AdDimensionKey; sheet: string; adOnly?: boolean }> = [
    { key: 'PRODUCT_CATEGORY', sheet: 'Product Category MoM' },
    { key: 'PRODUCT_SUBTYPE', sheet: 'Product Type MoM' },
    { key: 'PRODUCT_NAME', sheet: 'Product SKU MoM' },
    { key: 'CAMPAIGN_NAME', sheet: 'Campaign MoM', adOnly: true },
    { key: 'Ad Type Combined', sheet: 'Ad Type MoM', adOnly: true },
    { key: 'L1_CATEGORY', sheet: 'L1 Category MoM' },
    { key: 'L2_CATEGORY', sheet: 'L2 Category MoM' },
    { key: 'CITY', sheet: 'City MoM' },
  ];

  for (const d of dims) {
    const rows = buildDimensionSummary(curAds, d.adOnly ? [] : curSales, d.key, mode, pAds, d.adOnly ? [] : pSales);
    addStyledSheet(
      wb,
      usedNames,
      d.sheet,
      [
        { header: d.sheet.replace(' MoM', ''), key: 'label', format: 'text', minWidth: 26 },
        { header: 'Details', key: 'secondary', format: 'text', minWidth: 20 },
        ...(d.adOnly ? AD_ONLY_KPI_COLS : STANDARD_KPI_COLS),
        { header: 'ROAS Δ', key: 'momRoasDelta', format: 'decimal2', minWidth: 11 },
      ],
      rows.map((r) =>
        kpiToRow(r.dimensionValue, r.kpis, {
          secondary: r.secondaryLabel || '',
          momRoasDelta: r.momRoasDelta,
        })
      )
    );
  }

  // Also include expandable Ad Property -> Keywords MoM breakdown sheet
  const curAdProps = buildAdPropertyKeywordsHierarchy(curAds, mode);
  const priorAdProps = priorYm ? buildAdPropertyKeywordsHierarchy(pAds, mode) : [];
  const priorPropRoasMap = new Map<string, number>();
  const priorPropKwRoasMap = new Map<string, number>();
  for (const pNode of priorAdProps) {
    const pKey = pNode.adTypeCombined.toLowerCase();
    priorPropRoasMap.set(pKey, pNode.kpis.adRoas);
    for (const kw of pNode.keywords) {
      priorPropKwRoasMap.set(`${pKey}|||${kw.keyword.toLowerCase()}`, kw.kpis.adRoas);
    }
  }
  const adPropKwMomRows: Array<Record<string, string | number | null | undefined>> = [];
  for (const prop of curAdProps) {
    const pKey = prop.adTypeCombined.toLowerCase();
    const pPrev = priorPropRoasMap.get(pKey);
    adPropKwMomRows.push(
      kpiToRow(prop.adTypeCombined, prop.kpis, {
        level: 'Ad Property / Match Type',
        keyword: prop.hasKeywords ? `All (${prop.keywordCount} keywords)` : '(Display / Non-Keyword)',
        spendShare: prop.spendSharePct,
        momRoasDelta: pPrev !== undefined ? prop.kpis.adRoas - pPrev : null,
      })
    );
    if (prop.hasKeywords) {
      for (const kw of prop.keywords) {
        const kPrev = priorPropKwRoasMap.get(`${pKey}|||${kw.keyword.toLowerCase()}`);
        adPropKwMomRows.push(
          kpiToRow(prop.adTypeCombined, kw.kpis, {
            level: 'Keyword',
            keyword: kw.keyword,
            spendShare: kw.spendShareInPropertyPct,
            momRoasDelta: kPrev !== undefined ? kw.kpis.adRoas - kPrev : null,
          })
        );
      }
    }
  }
  addStyledSheet(
    wb,
    usedNames,
    'Ad Type-Keyword MoM',
    [
      { header: 'Level', key: 'level', format: 'text', minWidth: 22 },
      { header: 'Ad Property & Match Type', key: 'label', format: 'text', minWidth: 28 },
      { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 24 },
      { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 },
      ...AD_ONLY_KPI_COLS,
      { header: 'ROAS Δ', key: 'momRoasDelta', format: 'decimal2', minWidth: 11 },
    ],
    adPropKwMomRows
  );

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_MoM_Analytics_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 5. Trends Tab Export
// ---------------------------------------------------------------------------
export async function exportTrendsWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  allAdRows: AdRow[];
  allSalesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  mode: AttributionMode;
}): Promise<void> {
  const { adRows, salesRows, allAdRows, allSalesRows, monthsAsc, mode } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const daily = buildDailySeries(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Daily Trends',
    DAILY_SERIES_COLS,
    daily.map((d) => ({ ...d, cpcCpm: resolveCpcOrCpm(d).value }))
  );

  const mtdRows = buildMtdDayComparison(allAdRows, allSalesRows, monthsAsc, mode);
  const mtdCols: ExcelColumnDef[] = [{ header: 'Day', key: 'day', format: 'int', minWidth: 8 }];
  for (const m of monthsAsc) {
    mtdCols.push(
      { header: `${m.shortLabel} Sales (₹)`, key: `sales_${m.yearMonth}`, format: 'currency', minWidth: 14 },
      { header: `${m.shortLabel} Spend (₹)`, key: `spend_${m.yearMonth}`, format: 'currency', minWidth: 14 },
      { header: `${m.shortLabel} ROAS`, key: `roas_${m.yearMonth}`, format: 'decimal2', minWidth: 11 }
    );
  }
  addStyledSheet(
    wb,
    usedNames,
    'MTD Day 1-31',
    mtdCols,
    mtdRows.map((row) => {
      const flat: Record<string, number> = { day: row.day };
      for (const m of monthsAsc) {
        flat[`sales_${m.yearMonth}`] = row.byMonth[m.yearMonth]?.overallSales || 0;
        flat[`spend_${m.yearMonth}`] = row.byMonth[m.yearMonth]?.adSpend || 0;
        flat[`roas_${m.yearMonth}`] = row.byMonth[m.yearMonth]?.roas || 0;
      }
      return flat;
    })
  );

  const weekly = buildWeeklySeries(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Weekly Trends',
    [
      { header: 'ISO Week', key: 'weekLabel', format: 'text', minWidth: 24 },
      { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' },
      { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' },
      { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency' },
      { header: 'ROAS', key: 'roas', format: 'decimal2' },
      { header: 'ACOS %', key: 'acos', format: 'pct' },
      { header: 'Clicks', key: 'clicks', format: 'int' },
      { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
      { header: 'Orders', key: 'adOrders', format: 'int' },
      { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
    ],
    weekly.map((w) => ({ ...w, cpcCpm: resolveCpcOrCpm(w).value }))
  );

  const dow = buildDayOfWeekSeries(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Day of Week',
    [
      { header: 'Day of Week', key: 'dayName', format: 'text', minWidth: 14 },
      { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' },
      { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' },
      { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency' },
      { header: 'ROAS', key: 'roas', format: 'decimal2' },
      { header: 'CTR %', key: 'ctr', format: 'pct' },
      { header: 'Clicks', key: 'clicks', format: 'int' },
      { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency' },
      { header: 'Orders', key: 'adOrders', format: 'int' },
    ],
    dow.map((d) => ({ ...d, cpcCpm: resolveCpcOrCpm(d).value }))
  );

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Trends_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 6. Inventory Tab Export
// ---------------------------------------------------------------------------
export async function exportInventoryWorkbook(params: {
  inventoryRows: InventoryRow[];
  salesRows: SalesRow[];
  adRows: AdRow[];
  targetCoverDays: number;
}): Promise<void> {
  const { inventoryRows, salesRows, adRows, targetCoverDays } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const inv = computeInventoryAnalytics(inventoryRows);
  const invForecast = computeInventoryForecasting({
    inventoryRows,
    salesRows,
    adRows,
    targetCoverDays,
  });

  const crossReportCols: ExcelColumnDef[] = [
    ...(invForecast.hasSalesMapped
      ? [{ header: 'Overall GMV (₹)', key: 'overallSales', format: 'currency' as const, minWidth: 15 }]
      : []),
    ...(invForecast.hasAdsMapped
      ? [
          { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' as const, minWidth: 14 },
          { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' as const, minWidth: 14 },
          { header: 'ROAS', key: 'adRoas', format: 'decimal2' as const, minWidth: 10 },
          { header: 'TACOS %', key: 'tacos', format: 'pct' as const, minWidth: 10 },
        ]
      : []),
  ];

  const forecastBaseCols: ExcelColumnDef[] = [
    { header: `Last ${invForecast.windowDays}d Sales (Units)`, key: 'last30dUnits', format: 'int', minWidth: 17 },
    { header: `Last ${invForecast.windowDays}d GMV (₹)`, key: 'last30dGmv', format: 'currency', minWidth: 16 },
    { header: 'DRR (Units/Day)', key: 'drr', format: 'decimal2', minWidth: 14 },
    { header: 'WH Qty', key: 'warehouseQty', format: 'int', minWidth: 11 },
    ...(invForecast.hasDarkstoreData
      ? [{ header: 'Darkstore Qty', key: 'darkstoreQty', format: 'int' as const, minWidth: 13 }]
      : []),
    { header: 'Total Inv', key: 'totalInv', format: 'int', minWidth: 12 },
    { header: 'Open POs', key: 'openPos', format: 'int', minWidth: 10 },
    { header: 'Open PO Qty', key: 'openPoQty', format: 'int', minWidth: 12 },
    { header: 'DOH (Days)', key: 'dohDays', format: 'rank1', minWidth: 11 },
    { header: 'Cover w/ PO (Days)', key: 'dohWithPoDays', format: 'rank1', minWidth: 15 },
    { header: 'Est. Stockout Date', key: 'stockoutDateLabel', format: 'text', minWidth: 16 },
    { header: `Reorder Qty (${targetCoverDays}d)`, key: 'suggestedReorderQty', format: 'int', minWidth: 15 },
    { header: 'Status', key: 'status', format: 'text', minWidth: 18 },
    { header: 'Potential GMV Loss (₹)', key: 'potentialGmvLoss', format: 'currency', minWidth: 18 },
  ];

  const forecastSkuCols: ExcelColumnDef[] = [
    { header: 'Item / Product Name', key: 'name', format: 'text', minWidth: 32 },
    { header: 'Item / Product ID', key: 'skuCode', format: 'text', minWidth: 16 },
    { header: 'Details', key: 'subLabel', format: 'text', minWidth: 26 },
    { header: 'Facilities', key: 'facilityCount', format: 'int', minWidth: 11 },
    ...forecastBaseCols,
    ...(invForecast.hasSalesMapped
      ? [
          { header: 'Overall GMV (₹)', key: 'overallSales', format: 'currency' as const, minWidth: 15 },
          { header: 'ASP (₹)', key: 'asp', format: 'currency' as const, minWidth: 12 },
        ]
      : []),
    ...(invForecast.hasAdsMapped
      ? [
          { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' as const, minWidth: 14 },
          { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' as const, minWidth: 14 },
          { header: 'ROAS', key: 'adRoas', format: 'decimal2' as const, minWidth: 10 },
          { header: 'TACOS %', key: 'tacos', format: 'pct' as const, minWidth: 10 },
        ]
      : []),
  ];

  const buildEntityForecastCols = (entityHeader: string): ExcelColumnDef[] => [
    { header: entityHeader, key: 'name', format: 'text', minWidth: 26 },
    { header: 'Details', key: 'subLabel', format: 'text', minWidth: 22 },
    { header: 'SKUs', key: 'skuCount', format: 'int', minWidth: 10 },
    ...forecastBaseCols,
    ...crossReportCols,
  ];

  addStyledSheet(wb, usedNames, 'Forecast SKU', forecastSkuCols, invForecast.byProduct.map((r) => ({ ...r })));
  addStyledSheet(wb, usedNames, 'Forecast Category', buildEntityForecastCols('Product Category'), invForecast.byProductCategory.map((r) => ({ ...r })));
  addStyledSheet(wb, usedNames, 'Forecast Product Type', buildEntityForecastCols('Product Type'), invForecast.byProductSubType.map((r) => ({ ...r })));
  addStyledSheet(wb, usedNames, 'Forecast City', buildEntityForecastCols('City'), invForecast.byCity.map((r) => ({ ...r })));
  addStyledSheet(wb, usedNames, 'Forecast Zone', buildEntityForecastCols('Zone'), invForecast.byZone.map((r) => ({ ...r })));

  const facilityDimCols: ExcelColumnDef[] = [
    { header: 'Facility Name', key: 'name', format: 'text', minWidth: 24 },
    { header: 'SKUs', key: 'skuCount', format: 'int', minWidth: 10 },
    { header: 'WH Qty', key: 'warehouseQty', format: 'int', minWidth: 12 },
    ...(inv.summary.hasDarkstoreData
      ? [
          { header: 'Darkstore Qty', key: 'darkstoreQty', format: 'int' as const, minWidth: 13 },
          { header: 'Sellable Qty', key: 'sellableQty', format: 'int' as const, minWidth: 13 },
        ]
      : []),
    { header: 'Open POs', key: 'openPos', format: 'int', minWidth: 10 },
    { header: 'Open PO Qty', key: 'openPoQty', format: 'int', minWidth: 13 },
    { header: 'Avg DOH', key: 'avgDoh', format: 'rank1', minWidth: 11 },
    { header: 'Critical <=3d Rows', key: 'criticalCount', format: 'int', minWidth: 16 },
    { header: 'Potential GMV Loss (₹)', key: 'potentialGmvLoss', format: 'currency', minWidth: 18 },
  ];

  addStyledSheet(wb, usedNames, 'Cover by Facility', facilityDimCols, inv.byFacility.map((f) => ({ ...f })));

  addStyledSheet(
    wb,
    usedNames,
    'At-Risk Lines',
    [
      { header: 'Item / Product Name', key: 'SkuDescription', format: 'text', minWidth: 28 },
      { header: 'Item / Product ID', key: 'SkuCode', format: 'text', minWidth: 16 },
      { header: 'Product Category', key: 'ProductCategory', format: 'text', minWidth: 18 },
      { header: 'Product Type', key: 'ProductSubType', format: 'text', minWidth: 24 },
      { header: 'Facility', key: 'FacilityName', format: 'text', minWidth: 18 },
      { header: 'City', key: 'NormalizedCity', format: 'text', minWidth: 14 },
      { header: 'Zone', key: 'Zone', format: 'text', minWidth: 10 },
      { header: 'Days On Hand', key: 'DaysOnHand', format: 'rank1', minWidth: 13 },
      { header: 'WH Qty', key: 'WarehouseQtyAvailable', format: 'int', minWidth: 11 },
      { header: 'Open POs', key: 'OpenPos', format: 'int', minWidth: 10 },
      { header: 'Open PO Qty', key: 'OpenPoQuantity', format: 'int', minWidth: 12 },
      { header: 'Potential GMV Loss (₹)', key: 'PotentialGmvLoss', format: 'currency', minWidth: 18 },
    ],
    inv.atRiskSkus.map((r) => ({ ...r }))
  );

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Inventory_Forecast_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 7. Growth Matrix Tab Export
// ---------------------------------------------------------------------------
export async function exportGrowthMatrixWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  mode: AttributionMode;
}): Promise<void> {
  const { adRows, salesRows, monthsAsc, globalMonth, mode } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  const dims: Array<{ dim: GrowthDimension; sheet: string }> = [
    { dim: 'PRODUCT_CATEGORY', sheet: 'Product Category Matrix' },
    { dim: 'PRODUCT_SUBTYPE', sheet: 'Product Type Matrix' },
    { dim: 'PRODUCT_NAME', sheet: 'Product Matrix' },
    { dim: 'CAMPAIGN_NAME', sheet: 'Campaign Matrix' },
    { dim: 'L1_CATEGORY', sheet: 'L1 Category Matrix' },
    { dim: 'L2_CATEGORY', sheet: 'L2 Category Matrix' },
    { dim: 'CITY', sheet: 'City Matrix' },
  ];

  for (const d of dims) {
    const res = computeGrowthMatrix(adRows, monthsAsc, globalMonth, d.dim, mode, salesRows);
    const hasSales = salesRows.length > 0 && d.dim !== 'CAMPAIGN_NAME';
    addStyledSheet(
      wb,
      usedNames,
      d.sheet,
      [
        { header: 'Entity', key: 'name', format: 'text', minWidth: 28 },
        { header: 'Details', key: 'subLabel', format: 'text', minWidth: 22 },
        { header: 'Quadrant', key: 'quadrant', format: 'text', minWidth: 16 },
        { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
        { header: 'Current Spend (₹)', key: 'currentSpend', format: 'currency', minWidth: 15 },
        { header: `Current Ad GMV (${res.currentPeriodLabel})`, key: 'currentSales', format: 'currency', minWidth: 18 },
        ...(hasSales
          ? [
              { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency' as const, minWidth: 16 },
              { header: 'Organic Sales (₹)', key: 'organicSales', format: 'currency' as const, minWidth: 16 },
              { header: 'TACOS %', key: 'tacos', format: 'pct' as const, minWidth: 11 },
              { header: 'Overall vs Ads Signal', key: 'diagnosticNote', format: 'text' as const, minWidth: 28 },
            ]
          : []),
        { header: 'ROAS', key: 'roas', format: 'decimal2', minWidth: 10 },
        { header: 'CPC / CPM (₹)', key: 'cpcCpm', format: 'currency', minWidth: 13 },
        { header: 'Avg Rank', key: 'avgRank', format: 'rank1', minWidth: 11 },
        { header: `Prior Ad GMV (${res.previousPeriodLabel})`, key: 'previousSales', format: 'currency', minWidth: 18 },
        { header: 'Growth %', key: 'salesGrowthPct', format: 'pct', minWidth: 12 },
        { header: 'GMV Share %', key: 'salesSharePct', format: 'pct', minWidth: 12 },
        { header: 'Orders', key: 'orders', format: 'int', minWidth: 10 },
      ],
      res.items.map((item) => ({
        ...item,
        isStrongOverallWeakAds: item.isStrongOverallWeakAds ? 'Yes' : 'No',
        cpcCpm: resolveCpcOrCpm({
          clicks: item.clicks ?? 0,
          impressions: item.impressions ?? 0,
          adSpend: item.currentSpend,
          cpc: item.cpc,
          cpm: item.cpm,
        }).value,
      }))
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Growth_Matrix_${stamp}.xlsx`);
}

// ---------------------------------------------------------------------------
// 8. Consolidated Master Workbook Export (All Summaries + Merged Raw Data)
// ---------------------------------------------------------------------------
export async function exportMasterWorkbook(params: {
  adRows: AdRow[];
  salesRows: SalesRow[];
  inventoryRows: InventoryRow[];
  monthsAsc: MonthDescriptor[];
  mode: AttributionMode;
  scopeLabel: string;
}): Promise<void> {
  const { adRows, salesRows, inventoryRows, monthsAsc, mode, scopeLabel } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Instamart AI Merger';
  wb.created = new Date();
  const usedNames = new Set<string>();

  // 1. Executive Summary
  const overallKpis = computeKpiMetrics(adRows, salesRows, mode);
  const monthlyRows = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Executive Summary',
    [{ header: 'Period', key: 'label', format: 'text', minWidth: 18 }, ...STANDARD_KPI_COLS],
    [kpiToRow(`Total (${scopeLabel})`, overallKpis), ...monthlyRows.map((m) => kpiToRow(m.sequenceLabel, m.kpis))]
  );

  // 2. Daily Trends
  const daily = buildDailySeries(adRows, salesRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Daily Trends',
    DAILY_SERIES_COLS,
    daily.map((d) => ({ ...d, cpcCpm: resolveCpcOrCpm(d).value }))
  );

  // 3. Campaign Summary (enriched, Ad-only metrics)
  const campaigns = buildCampaignEnrichedExportRows(adRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Campaign Summary',
    [
      { header: 'Campaign Name', key: 'campaignName', format: 'text', minWidth: 28 },
      { header: 'Campaign ID', key: 'campaignId', format: 'text', minWidth: 14 },
      { header: 'Status', key: 'status', format: 'text', minWidth: 12 },
      { header: 'Ad Property / Match', key: 'adType', format: 'text', minWidth: 22 },
      { header: 'Bidding', key: 'biddingType', format: 'text', minWidth: 12 },
      { header: 'Budget Type', key: 'budgetType', format: 'text', minWidth: 12 },
      { header: 'Daily Budget (₹)', key: 'dailyBudget', format: 'currency', minWidth: 14 },
      { header: 'Spend Share %', key: 'spendSharePct', format: 'pct', minWidth: 13 },
      ...AD_ONLY_KPI_COLS,
    ],
    campaigns.map((c) =>
      kpiToRow(c.campaignName, c.kpis, {
        campaignName: c.campaignName,
        campaignId: c.campaignId,
        status: c.status,
        adType: c.adType,
        biddingType: c.biddingType,
        budgetType: c.budgetType,
        dailyBudget: c.dailyBudget,
        spendSharePct: c.spendSharePct,
      })
    )
  );

  // 4. Ad Property & Match Type (Ad-only metrics)
  const adTypes = buildDimensionSummary(adRows, [], 'Ad Type Combined', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Ad Type Summary',
    [{ header: 'Ad Property / Match Type', key: 'label', format: 'text', minWidth: 26 }, { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 }, ...AD_ONLY_KPI_COLS],
    adTypes.map((c) => kpiToRow(c.dimensionValue, c.kpis, { spendShare: c.spendSharePct }))
  );

  // 5. Category L1 & L2
  const l1Summary = buildDimensionSummary(adRows, salesRows, 'L1_CATEGORY', mode);
  const l2Summary = buildDimensionSummary(adRows, salesRows, 'L2_CATEGORY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Category Performance',
    [{ header: 'Level', key: 'level', format: 'text', minWidth: 8 }, { header: 'Category', key: 'label', format: 'text', minWidth: 24 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    [
      ...l1Summary.map((c) => kpiToRow(c.dimensionValue, c.kpis, { level: 'L1', salesShare: c.salesSharePct })),
      ...l2Summary.map((c) => kpiToRow(c.dimensionValue, c.kpis, { level: 'L2', salesShare: c.salesSharePct })),
    ]
  );

  // 6. Product Category Summary
  const productCategories = buildDimensionSummary(adRows, salesRows, 'PRODUCT_CATEGORY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Category',
    [{ header: 'Product Category', key: 'label', format: 'text', minWidth: 22 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    productCategories.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  // 7. Product Sub-Type Summary
  const productSubTypes = buildDimensionSummary(adRows, salesRows, 'PRODUCT_SUBTYPE', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Sub-Type',
    [{ header: 'Product Type', key: 'label', format: 'text', minWidth: 28 }, { header: 'Product Category', key: 'secondary', format: 'text', minWidth: 18 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    productSubTypes.map((c) => kpiToRow(c.dimensionValue, c.kpis, { secondary: c.secondaryLabel || '', salesShare: c.salesSharePct }))
  );

  // 8. Product Summary
  const products = buildDimensionSummary(adRows, salesRows, 'PRODUCT_NAME', mode);
  addStyledSheet(
    wb,
    usedNames,
    'Product Performance',
    [{ header: 'Product Name', key: 'label', format: 'text', minWidth: 32 }, { header: 'Category · Sub-Type', key: 'secondary', format: 'text', minWidth: 28 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    products.map((c) => kpiToRow(c.dimensionValue, c.kpis, { secondary: c.secondaryLabel || '', salesShare: c.salesSharePct }))
  );

  // 9. City Summary
  const cities = buildDimensionSummary(adRows, salesRows, 'CITY', mode);
  addStyledSheet(
    wb,
    usedNames,
    'City Performance',
    [{ header: 'City', key: 'label', format: 'text', minWidth: 18 }, { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 }, ...STANDARD_KPI_COLS],
    cities.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  // 10. Keyword Overlap
  const cannib = detectKeywordCannibalization(adRows, mode);
  addStyledSheet(
    wb,
    usedNames,
    'Keyword Overlap',
    [
      { header: 'Keyword', key: 'keyword', format: 'text', minWidth: 22 },
      { header: 'Campaigns', key: 'campaignCount', format: 'int', minWidth: 11 },
      { header: 'Severity', key: 'severity', format: 'text', minWidth: 12 },
      { header: 'Top Campaign Share %', key: 'topCampaignSharePct', format: 'pct', minWidth: 18 },
      { header: 'Total Spend (₹)', key: 'totalSpend', format: 'currency', minWidth: 15 },
      { header: 'Total Ad GMV (₹)', key: 'totalSales', format: 'currency', minWidth: 16 },
      { header: 'Blended ROAS', key: 'blendedRoas', format: 'decimal2', minWidth: 13 },
      { header: 'Impressions', key: 'totalImpressions', format: 'int', minWidth: 13 },
      { header: 'Clicks', key: 'totalClicks', format: 'int', minWidth: 11 },
      { header: 'CPC (₹)', key: 'cpc', format: 'currency', minWidth: 12 },
      { header: 'CPM (₹)', key: 'cpm', format: 'currency', minWidth: 12 },
      { header: 'Orders', key: 'totalOrders', format: 'int', minWidth: 10 },
    ],
    cannib.map((item) => ({
      keyword: item.keyword,
      campaignCount: item.campaignCount,
      severity: item.severity,
      topCampaignSharePct: item.topCampaignSharePct,
      totalSpend: item.totalSpend,
      totalSales: item.totalSales,
      blendedRoas: item.blendedRoas,
      totalImpressions: item.totalImpressions,
      totalClicks: item.totalClicks,
      cpc: item.cpc,
      cpm: item.cpm,
      totalOrders: item.totalOrders,
    }))
  );

  // 11. Inventory & Forecasting (if loaded)
  if (inventoryRows.length > 0) {
    const inv = computeInventoryAnalytics(inventoryRows);
    addStyledSheet(
      wb,
      usedNames,
      'Inventory Snapshot',
      [
        { header: 'SKU Code', key: 'SkuCode', format: 'text', minWidth: 16 },
        { header: 'SKU Description', key: 'SkuDescription', format: 'text', minWidth: 28 },
        { header: 'Facility', key: 'FacilityName', format: 'text', minWidth: 18 },
        { header: 'City', key: 'NormalizedCity', format: 'text', minWidth: 14 },
        { header: 'Zone', key: 'Zone', format: 'text', minWidth: 10 },
        { header: 'Storage', key: 'StorageType', format: 'text', minWidth: 11 },
        { header: 'Business Category', key: 'BusinessCategory', format: 'text', minWidth: 16 },
        { header: 'Product Category', key: 'ProductCategory', format: 'text', minWidth: 18 },
        { header: 'Product Type', key: 'ProductSubType', format: 'text', minWidth: 24 },
        { header: 'L1 Category', key: 'L1', format: 'text', minWidth: 16 },
        { header: 'L2 Category', key: 'L2', format: 'text', minWidth: 16 },
        { header: 'Days On Hand', key: 'DaysOnHand', format: 'rank1', minWidth: 13 },
        { header: 'Potential GMV Loss (₹)', key: 'PotentialGmvLoss', format: 'currency', minWidth: 18 },
        { header: 'WH Qty', key: 'WarehouseQtyAvailable', format: 'int', minWidth: 11 },
        ...(inv.summary.hasDarkstoreData
          ? [
              { header: 'Darkstore Qty', key: 'DarkstoreQtyAvailable', format: 'int' as const, minWidth: 13 },
              { header: 'Sellable Qty', key: 'SellableQty', format: 'int' as const, minWidth: 13 },
            ]
          : []),
        { header: 'Open POs', key: 'OpenPos', format: 'int', minWidth: 10 },
        { header: 'Open PO Qty', key: 'OpenPoQuantity', format: 'int', minWidth: 12 },
        ...(inv.summary.hasSold30dData
          ? [{ header: '30d Sold', key: 'Sold30d', format: 'int' as const, minWidth: 11 }]
          : []),
      ],
      inventoryRows.map((r) => ({ ...r }))
    );

    const invForecast = computeInventoryForecasting({
      inventoryRows,
      salesRows,
      adRows,
      targetCoverDays: 30,
    });
    const forecastCrossMasterCols: ExcelColumnDef[] = [
      ...(invForecast.hasSalesMapped
        ? [{ header: 'Overall GMV (₹)', key: 'overallSales', format: 'currency' as const, minWidth: 15 }]
        : []),
      ...(invForecast.hasAdsMapped
        ? [
            { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' as const, minWidth: 14 },
            { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' as const, minWidth: 14 },
            { header: 'ROAS', key: 'adRoas', format: 'decimal2' as const, minWidth: 10 },
            { header: 'TACOS %', key: 'tacos', format: 'pct' as const, minWidth: 10 },
          ]
        : []),
    ];
    const forecastBaseMasterCols: ExcelColumnDef[] = [
      { header: `Last ${invForecast.windowDays}d Sales (Units)`, key: 'last30dUnits', format: 'int', minWidth: 16 },
      { header: 'DRR (Units/Day)', key: 'drr', format: 'decimal2', minWidth: 14 },
      { header: 'WH Qty', key: 'warehouseQty', format: 'int', minWidth: 11 },
      ...(invForecast.hasDarkstoreData
        ? [{ header: 'Darkstore Qty', key: 'darkstoreQty', format: 'int' as const, minWidth: 13 }]
        : []),
      { header: 'Total Inv', key: 'totalInv', format: 'int', minWidth: 12 },
      { header: 'Open POs', key: 'openPos', format: 'int', minWidth: 10 },
      { header: 'Open PO Qty', key: 'openPoQty', format: 'int', minWidth: 12 },
      { header: 'DOH (Days)', key: 'dohDays', format: 'rank1', minWidth: 11 },
      { header: 'Cover w/ PO (Days)', key: 'dohWithPoDays', format: 'rank1', minWidth: 15 },
      { header: 'Est. Stockout Date', key: 'stockoutDateLabel', format: 'text', minWidth: 16 },
      { header: 'Reorder Qty (30d)', key: 'suggestedReorderQty', format: 'int', minWidth: 15 },
      { header: 'Status', key: 'status', format: 'text', minWidth: 18 },
      { header: 'Potential GMV Loss (₹)', key: 'potentialGmvLoss', format: 'currency', minWidth: 18 },
      ...forecastCrossMasterCols,
    ];
    const forecastSkuMasterCols: ExcelColumnDef[] = [
      { header: 'Item / Product Name', key: 'name', format: 'text', minWidth: 32 },
      { header: 'Item / Product ID', key: 'skuCode', format: 'text', minWidth: 16 },
      { header: 'Details', key: 'subLabel', format: 'text', minWidth: 26 },
      ...forecastBaseMasterCols,
    ];
    const forecastCols: ExcelColumnDef[] = [
      { header: 'Entity', key: 'name', format: 'text', minWidth: 28 },
      { header: 'Details', key: 'subLabel', format: 'text', minWidth: 24 },
      { header: 'SKUs', key: 'skuCount', format: 'int', minWidth: 10 },
      ...forecastBaseMasterCols,
    ];
    addStyledSheet(wb, usedNames, 'Inv Forecast (SKU)', forecastSkuMasterCols, invForecast.byProduct.map((r) => ({ ...r })));
    addStyledSheet(wb, usedNames, 'Inv Forecast (Category)', forecastCols, [...invForecast.byProductCategory, ...invForecast.byProductSubType].map((r) => ({ ...r })));
    addStyledSheet(wb, usedNames, 'Inv Forecast (City & Zone)', forecastCols, [...invForecast.byCity, ...invForecast.byZone].map((r) => ({ ...r })));
  }

  // 12. Merged Ads Data (Exact Consolidated Master schema matching user's reference sheet)
  if (adRows.length > 0) {
    const mergedAdCols: ExcelColumnDef[] = [
      { header: 'Month', key: 'Month', format: 'text', minWidth: 12 },
      { header: 'Tab Name', key: 'TAB_NAME', format: 'text', minWidth: 14 },
      { header: 'METRICS_DATE', key: 'METRICS_DATE_RAW', format: 'text', minWidth: 14 },
      { header: 'CAMPAIGN_ID', key: 'CAMPAIGN_ID', format: 'text', minWidth: 14 },
      { header: 'CAMPAIGN_NAME', key: 'CAMPAIGN_NAME', format: 'text', minWidth: 26 },
      { header: 'GOAL', key: 'GOAL', format: 'text', minWidth: 12 },
      { header: 'CAMPAIGN_START_DATE', key: 'CAMPAIGN_START_DATE', format: 'text', minWidth: 18 },
      { header: 'CAMPAIGN_END_DATE', key: 'CAMPAIGN_END_DATE', format: 'text', minWidth: 18 },
      { header: 'CAMPAIGN_STATUS', key: 'CAMPAIGN_STATUS', format: 'text', minWidth: 16 },
      { header: 'BIDDING_TYPE', key: 'BIDDING_TYPE', format: 'text', minWidth: 14 },
      { header: 'BUDGET_TYPE', key: 'BUDGET_TYPE', format: 'text', minWidth: 13 },
      { header: 'AD_PROPERTY', key: 'AD_PROPERTY', format: 'text', minWidth: 22 },
      { header: 'KEYWORD', key: 'KEYWORD', format: 'text', minWidth: 20 },
      { header: 'MATCH_TYPE', key: 'MATCH_TYPE', format: 'text', minWidth: 12 },
      { header: 'L1_CATEGORY', key: 'L1_CATEGORY', format: 'text', minWidth: 18 },
      { header: 'L2_CATEGORY', key: 'L2_CATEGORY', format: 'text', minWidth: 18 },
      { header: 'PRODUCT_NAME', key: 'PRODUCT_NAME', format: 'text', minWidth: 32 },
      { header: 'CITY', key: 'CITY', format: 'text', minWidth: 15 },
      { header: 'TARGETING', key: 'TARGETING', format: 'text', minWidth: 15 },
      { header: 'BRAND_NAME', key: 'BRAND_NAME', format: 'text', minWidth: 14 },
      { header: 'BID_BOOSTER_CATEGORY', key: 'BID_BOOSTER_CATEGORY', format: 'text', minWidth: 18 },
      { header: 'BID_BOOSTER_PERC', key: 'BID_BOOSTER_PERC', format: 'text', minWidth: 16 },
      { header: 'eCPM', key: 'eCPM', format: 'decimal2', minWidth: 11 },
      { header: 'eCPC', key: 'eCPC', format: 'decimal2', minWidth: 11 },
      { header: 'TOTAL_IMPRESSIONS', key: 'TOTAL_IMPRESSIONS', format: 'int', minWidth: 16 },
      { header: 'TOTAL_BUDGET', key: 'TOTAL_BUDGET', format: 'currency', minWidth: 14 },
      { header: 'TOTAL_BUDGET_BURNT', key: 'TOTAL_BUDGET_BURNT', format: 'currency', minWidth: 17 },
      { header: 'TOTAL_CLICKS', key: 'TOTAL_CLICKS', format: 'int', minWidth: 13 },
      { header: 'BRANDED_SEARCHES_CLICKS', key: 'BRANDED_SEARCHES_CLICKS', format: 'int', minWidth: 20 },
      { header: 'TOTAL_CTR', key: 'TOTAL_CTR', format: 'pct', minWidth: 11 },
      { header: 'TOTAL_A2C', key: 'TOTAL_A2C', format: 'int', minWidth: 11 },
      { header: 'A2C_RATE', key: 'A2C_RATE', format: 'pct', minWidth: 11 },
      { header: 'TOTAL_GMV', key: 'TOTAL_GMV', format: 'currency', minWidth: 14 },
      { header: 'TOTAL_CONVERSIONS', key: 'TOTAL_CONVERSIONS', format: 'int', minWidth: 16 },
      { header: 'TOTAL_ROI', key: 'TOTAL_ROI', format: 'decimal2', minWidth: 11 },
      { header: 'TOTAL_DIRECT_GMV_7_DAYS', key: 'TOTAL_DIRECT_GMV_7_DAYS', format: 'currency', minWidth: 20 },
      { header: 'TOTAL_DIRECT_ROI_7_DAYS', key: 'TOTAL_DIRECT_ROI_7_DAYS', format: 'decimal2', minWidth: 19 },
      { header: 'TOTAL_DIRECT_GMV_14_DAYS', key: 'TOTAL_DIRECT_GMV_14_DAYS', format: 'currency', minWidth: 20 },
      { header: 'TOTAL_DIRECT_ROI_14_DAYS', key: 'TOTAL_DIRECT_ROI_14_DAYS', format: 'decimal2', minWidth: 19 },
      { header: 'AD_RANK', key: 'AD_RANK', format: 'rank1', minWidth: 10 },
      { header: '_date_dt', key: '_date_dt', format: 'text', minWidth: 14 },
      { header: 'Date', key: 'Date', format: 'text', minWidth: 12 },
      { header: '_source_ad_file', key: '_source_ad_file', format: 'text', minWidth: 26 },
      { header: '_impressions', key: '_impressions', format: 'int', minWidth: 12 },
      { header: '_atc', key: '_atc', format: 'int', minWidth: 10 },
      { header: '_orders', key: '_orders', format: 'int', minWidth: 10 },
      { header: '_sales', key: '_sales', format: 'currency', minWidth: 13 },
      { header: '_budget_consumed', key: '_budget_consumed', format: 'currency', minWidth: 16 },
      { header: 'ROAS', key: 'ROAS', format: 'decimal2', minWidth: 10 },
      { header: 'ACOS', key: 'ACOS', format: 'pct', minWidth: 10 },
      { header: 'CPM', key: 'CPM', format: 'currency', minWidth: 12 },
      { header: 'CPC', key: 'CPC', format: 'currency', minWidth: 12 },
      { header: '_clicks', key: '_clicks', format: 'int', minWidth: 10 },
      { header: 'PRODUCT_CATEGORY', key: 'PRODUCT_CATEGORY', format: 'text', minWidth: 18 },
      { header: 'PRODUCT_SUBTYPE', key: 'PRODUCT_SUBTYPE', format: 'text', minWidth: 24 },
      { header: 'SKU_CODE', key: 'SKU_CODE', format: 'text', minWidth: 13 },
    ];

    addStyledSheet(
      wb,
      usedNames,
      'Merged Ads Data',
      mergedAdCols,
      adRows.map((r) => {
        const salesVal = getAdSalesByMode(r, mode);
        const roas = r._budget_consumed > 0 ? salesVal / r._budget_consumed : 0;
        const acos = salesVal > 0 ? (r._budget_consumed / salesVal) * 100 : 0;
        const cpm = r._impressions > 0 ? (r._budget_consumed / r._impressions) * 1000 : 0;
        const cpc = r._clicks > 0 ? r._budget_consumed / r._clicks : 0;
        return {
          Month: r.Month,
          TAB_NAME: r.TAB_NAME,
          METRICS_DATE_RAW: r.METRICS_DATE_RAW,
          CAMPAIGN_ID: r.CAMPAIGN_ID,
          CAMPAIGN_NAME: r.CAMPAIGN_NAME,
          GOAL: r.GOAL,
          CAMPAIGN_START_DATE: r.CAMPAIGN_START_DATE || '',
          CAMPAIGN_END_DATE: r.CAMPAIGN_END_DATE || '',
          CAMPAIGN_STATUS: r.CAMPAIGN_STATUS,
          BIDDING_TYPE: r.BIDDING_TYPE,
          BUDGET_TYPE: r.BUDGET_TYPE,
          AD_PROPERTY: r.AD_PROPERTY,
          KEYWORD: r.KEYWORD,
          MATCH_TYPE: r.MATCH_TYPE,
          L1_CATEGORY: r.L1_CATEGORY,
          L2_CATEGORY: r.L2_CATEGORY,
          PRODUCT_NAME: r.PRODUCT_NAME,
          CITY: r.CITY,
          TARGETING: r.TARGETING,
          BRAND_NAME: r.BRAND_NAME,
          BID_BOOSTER_CATEGORY: r.BID_BOOSTER_CATEGORY,
          BID_BOOSTER_PERC: r.BID_BOOSTER_PERC,
          eCPM: r.eCPM,
          eCPC: r.eCPC,
          TOTAL_IMPRESSIONS: r._impressions,
          TOTAL_BUDGET: r.TOTAL_BUDGET,
          TOTAL_BUDGET_BURNT: r._budget_consumed,
          TOTAL_CLICKS: r._clicks,
          BRANDED_SEARCHES_CLICKS: r.BRANDED_SEARCHES_CLICKS,
          TOTAL_CTR: r._ctr_pct,
          TOTAL_A2C: r._atc,
          A2C_RATE: r.A2C_RATE,
          TOTAL_GMV: r._sales,
          TOTAL_CONVERSIONS: r._orders,
          TOTAL_ROI: r.TOTAL_ROI,
          TOTAL_DIRECT_GMV_7_DAYS: r._direct_gmv_7d,
          TOTAL_DIRECT_ROI_7_DAYS: r.TOTAL_DIRECT_ROI_7_DAYS,
          TOTAL_DIRECT_GMV_14_DAYS: r._direct_gmv_14d,
          TOTAL_DIRECT_ROI_14_DAYS: r.TOTAL_DIRECT_ROI_14_DAYS,
          AD_RANK: r._most_viewed_position,
          _date_dt: String(r._date_dt),
          Date: r.Date,
          _source_ad_file: r.sourceFile,
          _impressions: r._impressions,
          _atc: r._atc,
          _orders: r._orders,
          _sales: salesVal,
          _budget_consumed: r._budget_consumed,
          ROAS: roas,
          ACOS: acos,
          CPM: cpm,
          CPC: cpc,
          _clicks: r._clicks,
          PRODUCT_CATEGORY: r.PRODUCT_CATEGORY,
          PRODUCT_SUBTYPE: r.PRODUCT_SUBTYPE,
          SKU_CODE: r.SKU_CODE,
        };
      })
    );
  }

  // 13. Merged Sales Data (if uploaded)
  if (salesRows.length > 0) {
    addStyledSheet(
      wb,
      usedNames,
      'Merged Sales Data',
      [
        { header: 'Month', key: 'Month', format: 'text', minWidth: 12 },
        { header: 'BRAND', key: 'Brand', format: 'text', minWidth: 12 },
        { header: 'ORDERED_DATE', key: 'Date_str', format: 'text', minWidth: 13 },
        { header: 'CITY', key: 'City', format: 'text', minWidth: 15 },
        { header: 'AREA_NAME', key: 'AreaName', format: 'text', minWidth: 18 },
        { header: 'STORE_ID', key: 'StoreId', format: 'text', minWidth: 12 },
        { header: 'L1_CATEGORY', key: 'L1Category', format: 'text', minWidth: 18 },
        { header: 'L2_CATEGORY', key: 'L2Category', format: 'text', minWidth: 18 },
        { header: 'L3_CATEGORY', key: 'L3Category', format: 'text', minWidth: 16 },
        { header: 'PRODUCT_CATEGORY', key: 'ProductCategory', format: 'text', minWidth: 18 },
        { header: 'PRODUCT_SUBTYPE', key: 'ProductSubType', format: 'text', minWidth: 24 },
        { header: 'PRODUCT_NAME', key: 'ProductName', format: 'text', minWidth: 32 },
        { header: 'VARIANT', key: 'Variant', format: 'text', minWidth: 11 },
        { header: 'ITEM_CODE', key: 'SkuCode', format: 'text', minWidth: 12 },
        { header: 'BASE_MRP', key: 'BaseMrp', format: 'currency', minWidth: 12 },
        { header: 'UNITS_SOLD', key: '_qty', format: 'int', minWidth: 12 },
        { header: 'GMV', key: '_gross_amt', format: 'currency', minWidth: 14 },
        { header: '_source_sales_file', key: 'sourceFile', format: 'text', minWidth: 26 },
      ],
      salesRows.map((s) => ({
        Month: s.Month,
        Brand: s.Brand || '',
        Date_str: s.Date_str,
        City: s.City,
        AreaName: s.AreaName || '',
        StoreId: s.StoreId || '',
        L1Category: s.L1Category,
        L2Category: s.L2Category,
        L3Category: s.L3Category || '',
        ProductCategory: s.ProductCategory,
        ProductSubType: s.ProductSubType,
        ProductName: s.ProductName,
        Variant: s.Variant || '',
        SkuCode: s.SkuCode,
        BaseMrp: s.BaseMrp ?? null,
        _qty: s._qty,
        _gross_amt: s._gross_amt,
        sourceFile: s.sourceFile,
      }))
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_Consolidated_Master_${stamp}.xlsx`);
}
