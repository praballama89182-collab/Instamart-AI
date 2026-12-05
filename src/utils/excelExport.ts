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
  buildDailySeries,
  buildDimensionSummary,
  buildMonthlySummaryRows,
  computeKpiMetrics,
} from '@/src/analytics/analytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { computeInventoryAnalytics } from '@/src/analytics/inventoryAnalytics';
import { computeInventoryForecasting } from '@/src/analytics/inventoryForecastAnalytics';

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
        // Store 0-100 percentage points as Excel decimal for 0.00% format
        val = val / 100;
      }
      rowValues[col.key] = val;
      const len = String(val).length + 4;
      if (len > colWidths[colIdx]) {
        colWidths[colIdx] = Math.min(48, len);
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
  const safeName = sheetName.replace(/[*?:\\/[\]]/g, '').slice(0, 31) || 'Data';
  const ws = wb.addWorksheet(safeName);
  styleAndPopulateSheet(ws, columns, rows);
  await downloadWorkbook(wb, filename);
}

function kpiToRow(label: string, k: KpiMetrics, extra: Record<string, string | number | null> = {}) {
  return {
    ...extra,
    label,
    adSpend: k.adSpend,
    adSales: k.adSales,
    overallSales: k.overallSales,
    organicSales: k.organicSales,
    adRoas: k.adRoas,
    blendedRoas: k.blendedRoas,
    acos: k.acos,
    tacos: k.tacos,
    impressions: k.impressions,
    clicks: k.clicks,
    ctr: k.ctr,
    atc: k.atc,
    atcRate: k.atcRate,
    adOrders: k.adOrders,
    cvr: k.cvr,
    cpm: k.cpm,
    cpc: k.cpc,
    aov: k.aov,
    avgAdRank: k.avgAdRank,
  };
}

const STANDARD_KPI_COLS: ExcelColumnDef[] = [
  { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency', minWidth: 14 },
  { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency', minWidth: 14 },
  { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency', minWidth: 16 },
  { header: 'Organic Sales (₹)', key: 'organicSales', format: 'currency', minWidth: 16 },
  { header: 'Ad ROAS', key: 'adRoas', format: 'decimal2', minWidth: 11 },
  { header: 'Blended ROAS', key: 'blendedRoas', format: 'decimal2', minWidth: 13 },
  { header: 'ACOS %', key: 'acos', format: 'pct', minWidth: 11 },
  { header: 'TACOS %', key: 'tacos', format: 'pct', minWidth: 11 },
  { header: 'Impressions', key: 'impressions', format: 'int', minWidth: 13 },
  { header: 'Clicks', key: 'clicks', format: 'int', minWidth: 11 },
  { header: 'CTR %', key: 'ctr', format: 'pct', minWidth: 10 },
  { header: 'ATC', key: 'atc', format: 'int', minWidth: 10 },
  { header: 'ATC Rate %', key: 'atcRate', format: 'pct', minWidth: 11 },
  { header: 'Orders', key: 'adOrders', format: 'int', minWidth: 10 },
  { header: 'CVR %', key: 'cvr', format: 'pct', minWidth: 10 },
  { header: 'CPM (₹)', key: 'cpm', format: 'currency', minWidth: 12 },
  { header: 'CPC (₹)', key: 'cpc', format: 'currency', minWidth: 12 },
  { header: 'AOV (₹)', key: 'aov', format: 'currency', minWidth: 12 },
  { header: 'Avg Ad Rank', key: 'avgAdRank', format: 'rank1', minWidth: 12 },
];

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

  // 1. Executive Summary (Monthly + Total)
  const overallKpis = computeKpiMetrics(adRows, salesRows, mode);
  const monthlyRows = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, mode);
  const execSheet = wb.addWorksheet('Executive Summary');
  styleAndPopulateSheet(
    execSheet,
    [{ header: 'Period', key: 'label', format: 'text', minWidth: 18 }, ...STANDARD_KPI_COLS],
    [
      kpiToRow(`Total (${scopeLabel})`, overallKpis),
      ...monthlyRows.map((m) => kpiToRow(m.sequenceLabel, m.kpis)),
    ]
  );

  // 2. Daily Trends
  const daily = buildDailySeries(adRows, salesRows, mode);
  const dailySheet = wb.addWorksheet('Daily Trends');
  styleAndPopulateSheet(
    dailySheet,
    [
      { header: 'Date', key: 'date', format: 'text', minWidth: 13 },
      { header: 'Ad Spend (₹)', key: 'adSpend', format: 'currency' },
      { header: 'Ad GMV (₹)', key: 'adSales', format: 'currency' },
      { header: 'Overall Sales (₹)', key: 'overallSales', format: 'currency' },
      { header: 'Organic Sales (₹)', key: 'organicSales', format: 'currency' },
      { header: 'ROAS', key: 'roas', format: 'decimal2' },
      { header: 'ACOS %', key: 'acos', format: 'pct' },
      { header: 'TACOS %', key: 'tacos', format: 'pct' },
      { header: 'Impressions', key: 'impressions', format: 'int' },
      { header: 'Clicks', key: 'clicks', format: 'int' },
      { header: 'CTR %', key: 'ctr', format: 'pct' },
      { header: 'CPC (₹)', key: 'cpc', format: 'currency' },
      { header: 'CPM (₹)', key: 'cpm', format: 'currency' },
      { header: 'ATC', key: 'atc', format: 'int' },
      { header: 'Orders', key: 'adOrders', format: 'int' },
      { header: 'Avg Rank', key: 'avgRank', format: 'rank1' },
    ],
    daily.map((d) => ({ ...d }))
  );

  // 3. Campaign Summary
  const campaigns = buildDimensionSummary(adRows, salesRows, 'CAMPAIGN_NAME', mode);
  const campSheet = wb.addWorksheet('Campaign Summary');
  styleAndPopulateSheet(
    campSheet,
    [
      { header: 'Campaign Name', key: 'label', format: 'text', minWidth: 28 },
      { header: 'Ad Type', key: 'secondary', format: 'text', minWidth: 20 },
      { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    campaigns.map((c) =>
      kpiToRow(c.dimensionValue, c.kpis, {
        secondary: c.secondaryLabel || '',
        spendShare: c.spendSharePct,
      })
    )
  );

  // 4. Ad Property & Match Type
  const adTypes = buildDimensionSummary(adRows, salesRows, 'Ad Type Combined', mode);
  const adTypeSheet = wb.addWorksheet('Ad Type Summary');
  styleAndPopulateSheet(
    adTypeSheet,
    [
      { header: 'Ad Property / Match Type', key: 'label', format: 'text', minWidth: 26 },
      { header: 'Spend Share %', key: 'spendShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    adTypes.map((c) => kpiToRow(c.dimensionValue, c.kpis, { spendShare: c.spendSharePct }))
  );

  // 5. Category L1 & L2
  const l1Summary = buildDimensionSummary(adRows, salesRows, 'L1_CATEGORY', mode);
  const l2Summary = buildDimensionSummary(adRows, salesRows, 'L2_CATEGORY', mode);
  const catSheet = wb.addWorksheet('Category Performance');
  styleAndPopulateSheet(
    catSheet,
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

  // 6. Product Category Summary (Selfie Sticks vs Ring Lights)
  const productCategories = buildDimensionSummary(adRows, salesRows, 'PRODUCT_CATEGORY', mode);
  const prodCatSheet = wb.addWorksheet('Product Category');
  styleAndPopulateSheet(
    prodCatSheet,
    [
      { header: 'Product Category', key: 'label', format: 'text', minWidth: 22 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    productCategories.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  // 7. Product Sub-Type Summary (Selfie Stick with Tripod / Ring Light with Stand / Ring Light without Stand)
  const productSubTypes = buildDimensionSummary(adRows, salesRows, 'PRODUCT_SUBTYPE', mode);
  const prodSubSheet = wb.addWorksheet('Product Sub-Type');
  styleAndPopulateSheet(
    prodSubSheet,
    [
      { header: 'Product Type', key: 'label', format: 'text', minWidth: 28 },
      { header: 'Product Category', key: 'secondary', format: 'text', minWidth: 18 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    productSubTypes.map((c) =>
      kpiToRow(c.dimensionValue, c.kpis, {
        secondary: c.secondaryLabel || '',
        salesShare: c.salesSharePct,
      })
    )
  );

  // 8. Product Summary
  const products = buildDimensionSummary(adRows, salesRows, 'PRODUCT_NAME', mode);
  const prodSheet = wb.addWorksheet('Product Performance');
  styleAndPopulateSheet(
    prodSheet,
    [
      { header: 'Product Name', key: 'label', format: 'text', minWidth: 32 },
      { header: 'Category · Sub-Type', key: 'secondary', format: 'text', minWidth: 28 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    products.map((c) =>
      kpiToRow(c.dimensionValue, c.kpis, {
        secondary: c.secondaryLabel || '',
        salesShare: c.salesSharePct,
      })
    )
  );

  // 7. City Summary
  const cities = buildDimensionSummary(adRows, salesRows, 'CITY', mode);
  const citySheet = wb.addWorksheet('City Performance');
  styleAndPopulateSheet(
    citySheet,
    [
      { header: 'City', key: 'label', format: 'text', minWidth: 18 },
      { header: 'Sales Share %', key: 'salesShare', format: 'pct', minWidth: 13 },
      ...STANDARD_KPI_COLS,
    ],
    cities.map((c) => kpiToRow(c.dimensionValue, c.kpis, { salesShare: c.salesSharePct }))
  );

  // 8. Keyword Cannibalization
  const cannib = detectKeywordCannibalization(adRows, mode);
  const cannibSheet = wb.addWorksheet('Keyword Overlap');
  styleAndPopulateSheet(
    cannibSheet,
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

  // 9. Inventory Snapshot (if available)
  if (inventoryRows.length > 0) {
    const inv = computeInventoryAnalytics(inventoryRows);
    const invSheet = wb.addWorksheet('Inventory Snapshot');
    styleAndPopulateSheet(
      invSheet,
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

    const invZoneSheet = wb.addWorksheet('Inventory by Zone');
    styleAndPopulateSheet(
      invZoneSheet,
      [
        { header: 'Zone', key: 'name', format: 'text', minWidth: 14 },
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
      ],
      inv.byZone.map((z) => ({ ...z }))
    );

    const invForecast = computeInventoryForecasting({
      inventoryRows,
      salesRows,
      adRows,
      targetCoverDays: 30,
    });
    const forecastCols: ExcelColumnDef[] = [
      { header: 'Entity', key: 'name', format: 'text', minWidth: 30 },
      { header: 'Details', key: 'subLabel', format: 'text', minWidth: 26 },
      { header: `Last ${invForecast.windowDays}d Sales (Units)`, key: 'last30dUnits', format: 'int', minWidth: 16 },
      { header: 'DRR (Units/Day)', key: 'drr', format: 'decimal2', minWidth: 14 },
      { header: 'WH Qty', key: 'warehouseQty', format: 'int', minWidth: 11 },
      ...(invForecast.hasDarkstoreData
        ? [{ header: 'Darkstore Qty', key: 'darkstoreQty', format: 'int' as const, minWidth: 13 }]
        : []),
      { header: 'Total Inv', key: 'totalInv', format: 'int', minWidth: 12 },
      { header: 'Open PO Qty', key: 'openPoQty', format: 'int', minWidth: 12 },
      { header: 'DOH (Days)', key: 'dohDays', format: 'rank1', minWidth: 11 },
      { header: 'Cover w/ PO (Days)', key: 'dohWithPoDays', format: 'rank1', minWidth: 15 },
      { header: 'Est. Stockout Date', key: 'stockoutDateLabel', format: 'text', minWidth: 16 },
      { header: 'Reorder Qty (30d)', key: 'suggestedReorderQty', format: 'int', minWidth: 15 },
      { header: 'Status', key: 'status', format: 'text', minWidth: 18 },
      { header: 'Potential GMV Loss (₹)', key: 'potentialGmvLoss', format: 'currency', minWidth: 18 },
    ];

    const invForecastSkuSheet = wb.addWorksheet('Inv Forecast (SKU)');
    styleAndPopulateSheet(
      invForecastSkuSheet,
      forecastCols,
      invForecast.byProduct.map((r) => ({ ...r }))
    );

    const invForecastCatSheet = wb.addWorksheet('Inv Forecast (Category)');
    styleAndPopulateSheet(
      invForecastCatSheet,
      forecastCols,
      [...invForecast.byProductCategory, ...invForecast.byProductSubType].map((r) => ({ ...r }))
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  await downloadWorkbook(wb, `Instamart_AI_Merger_Master_${stamp}.xlsx`);
}
