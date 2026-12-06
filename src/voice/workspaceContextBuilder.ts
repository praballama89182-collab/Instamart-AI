import type {
  AdRow,
  AttributionMode,
  DashboardTabId,
  InventoryRow,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import {
  buildDimensionSummary,
  buildMonthlySummaryRows,
  computeKpiMetrics,
  filterAdRows,
  filterSalesRows,
} from '@/src/analytics/analytics';
import { buildAdPropertyKeywordsHierarchy } from '@/src/analytics/adPropertyKeywordsAnalytics';
import { buildKeywordAnalytics } from '@/src/analytics/keywordAnalytics';
import { computeInventoryForecasting } from '@/src/analytics/inventoryForecastAnalytics';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank } from '@/src/utils/formatters';

export interface WorkspaceSummaryParams {
  activeTab: DashboardTabId;
  globalMonth: string;
  attributionMode: AttributionMode;
  adRows: AdRow[];
  salesRows: SalesRow[];
  inventoryRows: InventoryRow[];
  monthsAsc: MonthDescriptor[];
  adLoadedCount: number;
  salesLoadedCount: number;
  invLoadedCount: number;
}

export function buildWorkspaceVoiceContext(params: WorkspaceSummaryParams): string {
  const {
    activeTab,
    globalMonth,
    attributionMode,
    adRows,
    salesRows,
    inventoryRows,
    monthsAsc,
    adLoadedCount,
    salesLoadedCount,
    invLoadedCount,
  } = params;

  const lines: string[] = [
    `Active Tab: ${activeTab}`,
    `Global Month Filter: ${globalMonth}`,
    `Attribution Mode: ${attributionMode}`,
    `Uploaded Files: ${adLoadedCount}/5 Ad reports (${adRows.length} rows), ${salesLoadedCount}/5 Sales reports (${salesRows.length} rows), ${invLoadedCount}/1 Inventory file (${inventoryRows.length} rows).`,
  ];

  if (adRows.length === 0 && salesRows.length === 0 && inventoryRows.length === 0) {
    lines.push(
      'State: PRE-UPLOAD (no files uploaded yet). Available actions: guide user on uploading CSV/XLSX reports, trigger_upload_action("load_sample"), or open upload pickers.'
    );
    return lines.join('\n');
  }

  if (monthsAsc.length > 0) {
    lines.push(
      `Available Months: ${monthsAsc.map((m) => `${m.shortLabel} (${m.yearMonth})`).join(', ')}`
    );
  }

  const scopedMonths = globalMonth === 'ALL' ? ['ALL'] : [globalMonth];
  const scopedAds = filterAdRows(adRows, scopedMonths);
  const scopedSales = filterSalesRows(salesRows, scopedMonths);

  if (scopedAds.length > 0 || scopedSales.length > 0) {
    const kpis = computeKpiMetrics(scopedAds, scopedSales, attributionMode);
    lines.push(
      [
        'Current Scoped KPIs:',
        `Impressions=${fmtInt(kpis.impressions)}`,
        `Ad Spend=${fmtCurrency(kpis.adSpend)}`,
        `Ad GMV=${fmtCurrency(kpis.adSales)}`,
        `Overall Sales=${fmtCurrency(kpis.overallSales)}`,
        `Organic Sales=${fmtCurrency(kpis.organicSales)}`,
        `Ad ROAS=${fmtDecimal2(kpis.adRoas)}x`,
        `Blended ROAS=${fmtDecimal2(kpis.blendedRoas)}x`,
        `ACOS=${fmtPct(kpis.acos)}`,
        `TACOS=${fmtPct(kpis.tacos)}`,
        `CTR=${fmtPct(kpis.ctr)}`,
        `Avg Rank=${fmtRank(kpis.avgAdRank)}`,
        `Clicks=${fmtInt(kpis.clicks)}`,
        `Ad Orders=${fmtInt(kpis.adOrders)}`,
        `Total Units=${fmtInt(kpis.totalUnitsSold)}`,
      ].join(' | ')
    );

    const topCats = buildDimensionSummary(
      scopedAds,
      scopedSales,
      'PRODUCT_CATEGORY',
      attributionMode
    ).slice(0, 5);
    if (topCats.length > 0) {
      lines.push(
        `Product Categories: ${topCats
          .map(
            (c) =>
              `${c.dimensionValue} (Sales ${fmtCurrency(c.kpis.overallSales)}, Ad GMV ${fmtCurrency(c.kpis.adSales)}, Spend ${fmtCurrency(c.kpis.adSpend)}, ROAS ${fmtDecimal2(c.kpis.adRoas)}x)`
          )
          .join('; ')}`
      );
    }

    const topProducts = buildDimensionSummary(
      scopedAds,
      scopedSales,
      'PRODUCT_NAME',
      attributionMode
    ).slice(0, 8);
    if (topProducts.length > 0) {
      lines.push(
        `Top Products/SKUs: ${topProducts
          .map(
            (p) =>
              `${p.dimensionValue} (Sales ${fmtCurrency(p.kpis.overallSales)}, Spend ${fmtCurrency(p.kpis.adSpend)}, Ad GMV ${fmtCurrency(p.kpis.adSales)}, ROAS ${fmtDecimal2(p.kpis.adRoas)}x, Orders ${fmtInt(p.kpis.adOrders)})`
          )
          .join('; ')}`
      );
    }

    const topCampaigns = buildDimensionSummary(
      scopedAds,
      [],
      'CAMPAIGN_NAME',
      attributionMode
    ).slice(0, 6);
    if (topCampaigns.length > 0) {
      lines.push(
        `Top Campaigns: ${topCampaigns
          .map(
            (c) =>
              `${c.dimensionValue} (Impr ${fmtInt(c.kpis.impressions)}, Spend ${fmtCurrency(c.kpis.adSpend)}, Ad GMV ${fmtCurrency(c.kpis.adSales)}, ROAS ${fmtDecimal2(c.kpis.adRoas)}x, Rank ${fmtRank(c.kpis.avgAdRank)})`
          )
          .join('; ')}`
      );
    }

    const adProps = buildAdPropertyKeywordsHierarchy(scopedAds, attributionMode).slice(0, 8);
    if (adProps.length > 0) {
      lines.push(
        `Ad Properties & Match Types: ${adProps
          .map((ap) => {
            const topKws = ap.keywords
              .slice(0, 3)
              .map((k) => `${k.keyword} ${fmtCurrency(k.kpis.adSpend)}/${fmtDecimal2(k.kpis.adRoas)}x`)
              .join(', ');
            return `${ap.adTypeCombined} (Share ${fmtPct(ap.spendSharePct)}, Spend ${fmtCurrency(ap.kpis.adSpend)}, GMV ${fmtCurrency(ap.kpis.adSales)}, ROAS ${fmtDecimal2(ap.kpis.adRoas)}x, Rank ${fmtRank(ap.kpis.avgAdRank)}${topKws ? `; Top KW: ${topKws}` : '; Non-Keyword'})`;
          })
          .join(' | ')}`
      );
    }

    const kwAnalytics = buildKeywordAnalytics(scopedAds, attributionMode);
    if (kwAnalytics.allKeywords.length > 0) {
      lines.push(
        `Keyword Summary: ${kwAnalytics.allKeywords.length} total keywords, Median ROAS=${fmtDecimal2(kwAnalytics.medianRoas)}x, Scalable=${kwAnalytics.scalableKeywords.length} (${fmtPct(kwAnalytics.scalableSpendSharePct)} of spend). Top Keywords by GMV: ${kwAnalytics.allKeywords
          .slice(0, 12)
          .map(
            (k) =>
              `${k.keyword} [${k.primaryCategory}] (Spend ${fmtCurrency(k.kpis.adSpend)}, GMV ${fmtCurrency(k.kpis.adSales)}, ROAS ${fmtDecimal2(k.kpis.adRoas)}x, Rank ${fmtRank(k.kpis.avgAdRank)}, Clicks ${fmtInt(k.kpis.clicks)})`
          )
          .join('; ')}`
      );
    }

    const topCities = buildDimensionSummary(
      scopedAds,
      scopedSales,
      'CITY',
      attributionMode
    ).slice(0, 5);
    if (topCities.length > 0) {
      lines.push(
        `Top Cities: ${topCities
          .map(
            (c) =>
              `${c.dimensionValue} (Sales ${fmtCurrency(c.kpis.overallSales)}, Spend ${fmtCurrency(c.kpis.adSpend)}, ROAS ${fmtDecimal2(c.kpis.adRoas)}x)`
          )
          .join('; ')}`
      );
    }

    if (monthsAsc.length >= 2) {
      const mom = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, attributionMode);
      lines.push(
        `Monthly Trend: ${mom
          .map(
            (m) =>
              `${m.shortLabel}: Sales ${fmtCurrency(m.kpis.overallSales)}, Spend ${fmtCurrency(m.kpis.adSpend)}, Ad GMV ${fmtCurrency(m.kpis.adSales)}, ROAS ${fmtDecimal2(m.kpis.adRoas)}x`
          )
          .join(' | ')}`
      );
    }
  }

  if (inventoryRows.length > 0) {
    const forecast = computeInventoryForecasting({
      inventoryRows,
      salesRows,
      adRows,
      targetCoverDays: 30,
    });
    const criticalSkus = forecast.byProduct.filter(
      (p) => p.status === 'Out of Stock' || p.status === 'Critical (<=7d)'
    );
    const totalInv = forecast.byProduct.reduce((s, r) => s + r.totalInv, 0);
    lines.push(
      `Inventory Snapshot: ${forecast.byProduct.length} SKUs, Total Stock ${fmtInt(totalInv)} units, ${criticalSkus.length} critical/out-of-stock SKUs. Velocity source: ${forecast.velocitySource}.`
    );
    if (criticalSkus.length > 0) {
      lines.push(
        `Top Critical SKUs: ${criticalSkus
          .slice(0, 5)
          .map((s) => `${s.name} (${s.dohDays !== null ? `${s.dohDays.toFixed(1)}d DOH` : s.status}, inv ${fmtInt(s.totalInv)}, reorder ${fmtInt(s.suggestedReorderQty)})`)
          .join('; ')}`
      );
    }
  }

  return lines.join('\n');
}
