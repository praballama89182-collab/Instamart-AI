import type {
  AdRow,
  AttributionMode,
  InventoryRow,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import {
  buildDailySeries,
  buildDayOfWeekSeries,
  buildDimensionSummary,
  buildMonthlySummaryRows,
  buildWeeklySeries,
  computeKpiMetrics,
  filterAdRows,
  filterSalesRows,
  getPriorRawMonth,
} from '@/src/analytics/analytics';
import { buildAdPropertyKeywordsHierarchy } from '@/src/analytics/adPropertyKeywordsAnalytics';
import { buildKeywordAnalytics } from '@/src/analytics/keywordAnalytics';
import { detectKeywordCannibalization } from '@/src/analytics/keywordCannibalization';
import { computeInventoryAnalytics } from '@/src/analytics/inventoryAnalytics';
import { computeInventoryForecasting } from '@/src/analytics/inventoryForecastAnalytics';
import { computeGrowthMatrix } from '@/src/analytics/growthMatrixAnalytics';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank } from '@/src/utils/formatters';

export type WorkspaceQueryDomain =
  | 'overview'
  | 'products'
  | 'campaigns'
  | 'keywords'
  | 'mom'
  | 'trends'
  | 'inventory'
  | 'growth';

export interface WorkspaceQueryInput {
  domain: WorkspaceQueryDomain;
  search?: string;
  month?: string;
  limit?: number;
}

export interface WorkspaceDataset {
  adRows: AdRow[];
  salesRows: SalesRow[];
  inventoryRows: InventoryRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
}

function resolveMonthList(requestedMonth: string | undefined, globalMonth: string, monthsAsc: MonthDescriptor[]): string[] {
  if (!requestedMonth || !requestedMonth.trim()) {
    return globalMonth === 'ALL' ? ['ALL'] : [globalMonth];
  }
  const q = requestedMonth.trim().toLowerCase();
  if (q === 'all') return ['ALL'];
  const matched = monthsAsc.find(
    (m) =>
      m.yearMonth.toLowerCase() === q ||
      m.shortLabel.toLowerCase().includes(q) ||
      m.monthName.toLowerCase().includes(q)
  );
  return matched ? [matched.yearMonth] : [globalMonth];
}

export function queryWorkspaceData(
  dataset: WorkspaceDataset,
  input: WorkspaceQueryInput
): Record<string, unknown> {
  const { adRows, salesRows, inventoryRows, monthsAsc, globalMonth, attributionMode } = dataset;
  const domain = input.domain;
  const search = (input.search || '').trim().toLowerCase();
  const limit = Math.max(1, Math.min(20, Number(input.limit) || 10));

  if (adRows.length === 0 && salesRows.length === 0 && inventoryRows.length === 0) {
    return {
      ok: false,
      message: 'No reports are uploaded yet. Ask to load sample CSVs or upload Ad, Sales, or Inventory files.',
    };
  }

  const scopedMonths = resolveMonthList(input.month, globalMonth, monthsAsc);
  const scopedAds = filterAdRows(adRows, scopedMonths);
  const scopedSales = filterSalesRows(salesRows, scopedMonths);
  const scopeLabel = scopedMonths[0] === 'ALL' ? 'All Months' : scopedMonths[0];

  if (domain === 'overview') {
    const kpis = computeKpiMetrics(scopedAds, scopedSales, attributionMode);
    const categories = buildDimensionSummary(scopedAds, scopedSales, 'PRODUCT_CATEGORY', attributionMode)
      .slice(0, limit)
      .map((c) => ({
        category: c.dimensionValue,
        overallSales: fmtCurrency(c.kpis.overallSales),
        adSpend: fmtCurrency(c.kpis.adSpend),
        adGmv: fmtCurrency(c.kpis.adSales),
        roas: `${fmtDecimal2(c.kpis.adRoas)}x`,
        tacos: fmtPct(c.kpis.tacos),
      }));
    const cities = buildDimensionSummary(scopedAds, scopedSales, 'CITY', attributionMode)
      .filter((c) => !search || c.dimensionValue.toLowerCase().includes(search))
      .slice(0, limit)
      .map((c) => ({
        city: c.dimensionValue,
        overallSales: fmtCurrency(c.kpis.overallSales),
        adSpend: fmtCurrency(c.kpis.adSpend),
        adGmv: fmtCurrency(c.kpis.adSales),
        roas: `${fmtDecimal2(c.kpis.adRoas)}x`,
      }));
    return {
      ok: true,
      scope: scopeLabel,
      attributionMode,
      kpis: {
        impressions: fmtInt(kpis.impressions),
        adSpend: fmtCurrency(kpis.adSpend),
        adGmv: fmtCurrency(kpis.adSales),
        overallSales: fmtCurrency(kpis.overallSales),
        organicSales: fmtCurrency(kpis.organicSales),
        adRoas: `${fmtDecimal2(kpis.adRoas)}x`,
        blendedRoas: `${fmtDecimal2(kpis.blendedRoas)}x`,
        acos: fmtPct(kpis.acos),
        tacos: fmtPct(kpis.tacos),
        ctr: fmtPct(kpis.ctr),
        cpc: fmtCurrency(kpis.cpc),
        cpm: fmtCurrency(kpis.cpm),
        avgRank: fmtRank(kpis.avgAdRank),
        clicks: fmtInt(kpis.clicks),
        adOrders: fmtInt(kpis.adOrders),
        totalUnitsSold: fmtInt(kpis.totalUnitsSold),
      },
      categories,
      cities,
    };
  }

  if (domain === 'products') {
    const skus = buildDimensionSummary(scopedAds, scopedSales, 'PRODUCT_NAME', attributionMode);
    const categories = buildDimensionSummary(scopedAds, scopedSales, 'PRODUCT_CATEGORY', attributionMode);
    const subTypes = buildDimensionSummary(scopedAds, scopedSales, 'PRODUCT_SUBTYPE', attributionMode);

    const matchList = <T extends { dimensionValue: string }>(arr: T[]) =>
      (search ? arr.filter((r) => r.dimensionValue.toLowerCase().includes(search)) : arr).slice(0, limit);

    return {
      ok: true,
      scope: scopeLabel,
      products: matchList(skus).map((r) => ({
        product: r.dimensionValue,
        impressions: fmtInt(r.kpis.impressions),
        spend: fmtCurrency(r.kpis.adSpend),
        adGmv: fmtCurrency(r.kpis.adSales),
        overallSales: fmtCurrency(r.kpis.overallSales),
        roas: `${fmtDecimal2(r.kpis.adRoas)}x`,
        tacos: fmtPct(r.kpis.tacos),
        avgRank: fmtRank(r.kpis.avgAdRank),
        orders: fmtInt(r.kpis.adOrders),
        unitsSold: fmtInt(r.kpis.totalUnitsSold),
      })),
      categories: matchList(categories).map((r) => ({
        category: r.dimensionValue,
        overallSales: fmtCurrency(r.kpis.overallSales),
        spend: fmtCurrency(r.kpis.adSpend),
        adGmv: fmtCurrency(r.kpis.adSales),
        roas: `${fmtDecimal2(r.kpis.adRoas)}x`,
      })),
      subTypes: matchList(subTypes).map((r) => ({
        subType: r.dimensionValue,
        overallSales: fmtCurrency(r.kpis.overallSales),
        spend: fmtCurrency(r.kpis.adSpend),
        roas: `${fmtDecimal2(r.kpis.adRoas)}x`,
      })),
    };
  }

  if (domain === 'campaigns') {
    const camps = buildDimensionSummary(scopedAds, [], 'CAMPAIGN_NAME', attributionMode);
    const adProps = buildAdPropertyKeywordsHierarchy(scopedAds, attributionMode);

    const matchedCamps = (
      search ? camps.filter((c) => c.dimensionValue.toLowerCase().includes(search)) : camps
    ).slice(0, limit);

    const matchedProps = (
      search
        ? adProps.filter(
            (p) =>
              p.adTypeCombined.toLowerCase().includes(search) ||
              p.keywords.some((k) => k.keyword.toLowerCase().includes(search))
          )
        : adProps
    ).slice(0, limit);

    return {
      ok: true,
      scope: scopeLabel,
      note: 'Campaign and Ad Property metrics are Ad-only because Overall Sales cannot be backtracked to campaigns or placements.',
      campaigns: matchedCamps.map((c) => ({
        campaign: c.dimensionValue,
        adType: c.secondaryLabel || '—',
        impressions: fmtInt(c.kpis.impressions),
        spend: fmtCurrency(c.kpis.adSpend),
        adGmv: fmtCurrency(c.kpis.adSales),
        roas: `${fmtDecimal2(c.kpis.adRoas)}x`,
        acos: fmtPct(c.kpis.acos),
        avgRank: fmtRank(c.kpis.avgAdRank),
        clicks: fmtInt(c.kpis.clicks),
        orders: fmtInt(c.kpis.adOrders),
      })),
      adProperties: matchedProps.map((p) => ({
        adPropertyMatchType: p.adTypeCombined,
        spendShare: fmtPct(p.spendSharePct),
        impressions: fmtInt(p.kpis.impressions),
        spend: fmtCurrency(p.kpis.adSpend),
        adGmv: fmtCurrency(p.kpis.adSales),
        roas: `${fmtDecimal2(p.kpis.adRoas)}x`,
        avgRank: fmtRank(p.kpis.avgAdRank),
        keywordCount: p.keywordCount,
        topKeywordsBySpend: p.keywords.slice(0, 5).map((k) => ({
          keyword: k.keyword,
          spend: fmtCurrency(k.kpis.adSpend),
          adGmv: fmtCurrency(k.kpis.adSales),
          roas: `${fmtDecimal2(k.kpis.adRoas)}x`,
          avgRank: fmtRank(k.kpis.avgAdRank),
        })),
      })),
    };
  }

  if (domain === 'keywords') {
    const kw = buildKeywordAnalytics(scopedAds, attributionMode);
    const overlap = detectKeywordCannibalization(scopedAds, attributionMode);
    const matched = (
      search
        ? kw.allKeywords.filter(
            (k) =>
              k.keyword.toLowerCase().includes(search) ||
              k.primaryCategory.toLowerCase().includes(search) ||
              k.campaigns.some((c) => c.campaignName.toLowerCase().includes(search))
          )
        : kw.allKeywords
    ).slice(0, limit);

    return {
      ok: true,
      scope: scopeLabel,
      totalKeywords: kw.allKeywords.length,
      medianRoas: `${fmtDecimal2(kw.medianRoas)}x`,
      scalableKeywordCount: kw.scalableKeywords.length,
      scalableSpendShare: fmtPct(kw.scalableSpendSharePct),
      matches: matched.map((k) => ({
        keyword: k.keyword,
        category: k.primaryCategory,
        spendShare: fmtPct(k.spendSharePct),
        impressions: fmtInt(k.kpis.impressions),
        spend: fmtCurrency(k.kpis.adSpend),
        adGmv: fmtCurrency(k.kpis.adSales),
        roas: `${fmtDecimal2(k.kpis.adRoas)}x`,
        avgRank: fmtRank(k.kpis.avgAdRank),
        clicks: fmtInt(k.kpis.clicks),
        orders: fmtInt(k.kpis.adOrders),
        scalableAboveMedian: k.isScalable,
        campaigns: k.campaigns.map((c) => ({
          campaign: c.campaignName,
          matchType: c.matchType,
          spend: fmtCurrency(c.kpis.adSpend),
          adGmv: fmtCurrency(c.kpis.adSales),
          roas: `${fmtDecimal2(c.kpis.adRoas)}x`,
        })),
      })),
      topRingLightsKeywords: kw.ringLightTop20.slice(0, 5).map((k) => ({
        keyword: k.keyword,
        spend: fmtCurrency(k.kpis.adSpend),
        adGmv: fmtCurrency(k.kpis.adSales),
        roas: `${fmtDecimal2(k.kpis.adRoas)}x`,
      })),
      topSelfieSticksKeywords: kw.selfieStickTop20.slice(0, 5).map((k) => ({
        keyword: k.keyword,
        spend: fmtCurrency(k.kpis.adSpend),
        adGmv: fmtCurrency(k.kpis.adSales),
        roas: `${fmtDecimal2(k.kpis.adRoas)}x`,
      })),
      multiCampaignOverlapCount: overlap.length,
    };
  }

  if (domain === 'mom') {
    const monthly = buildMonthlySummaryRows(adRows, salesRows, monthsAsc, attributionMode);
    const focusYm =
      scopedMonths[0] !== 'ALL'
        ? scopedMonths[0]
        : monthsAsc[monthsAsc.length - 1]?.yearMonth || null;
    const priorYm = focusYm ? getPriorRawMonth(focusYm, monthsAsc) : null;
    const curAds = focusYm ? adRows.filter((r) => r.YearMonth === focusYm) : adRows;
    const pAds = priorYm ? adRows.filter((r) => r.YearMonth === priorYm) : [];
    const curAdProps = buildAdPropertyKeywordsHierarchy(curAds, attributionMode);
    const pAdProps = priorYm ? buildAdPropertyKeywordsHierarchy(pAds, attributionMode) : [];
    const pPropRoas = new Map(pAdProps.map((n) => [n.adTypeCombined.toLowerCase(), n.kpis.adRoas]));

    return {
      ok: true,
      focusMonth: focusYm || 'All',
      priorMonth: priorYm || 'None',
      monthlyTrajectory: monthly.map((m) => ({
        month: m.sequenceLabel,
        impressions: fmtInt(m.kpis.impressions),
        spend: fmtCurrency(m.kpis.adSpend),
        adGmv: fmtCurrency(m.kpis.adSales),
        overallSales: fmtCurrency(m.kpis.overallSales),
        roas: `${fmtDecimal2(m.kpis.adRoas)}x`,
        roasDelta: m.roasMomDelta !== null ? `${m.roasMomDelta >= 0 ? '+' : ''}${m.roasMomDelta.toFixed(2)}` : '—',
      })),
      adPropertyMom: curAdProps
        .filter((p) => !search || p.adTypeCombined.toLowerCase().includes(search))
        .slice(0, limit)
        .map((p) => {
          const prev = pPropRoas.get(p.adTypeCombined.toLowerCase());
          const delta = prev !== undefined ? p.kpis.adRoas - prev : null;
          return {
            adProperty: p.adTypeCombined,
            spend: fmtCurrency(p.kpis.adSpend),
            adGmv: fmtCurrency(p.kpis.adSales),
            roas: `${fmtDecimal2(p.kpis.adRoas)}x`,
            roasDelta: delta !== null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}` : '—',
            topKeywords: p.keywords.slice(0, 3).map((k) => `${k.keyword} (${fmtCurrency(k.kpis.adSpend)}, ${fmtDecimal2(k.kpis.adRoas)}x)`),
          };
        }),
    };
  }

  if (domain === 'trends') {
    const daily = buildDailySeries(scopedAds, scopedSales, attributionMode);
    const weekly = buildWeeklySeries(scopedAds, scopedSales, attributionMode);
    const dow = buildDayOfWeekSeries(scopedAds, scopedSales, attributionMode);
    const bestDay = [...daily].sort((a, b) => b.overallSales - a.overallSales)[0] || null;
    const recentDays = daily
      .filter((d) => !search || d.date.includes(search) || d.label.toLowerCase().includes(search))
      .slice(-limit);

    return {
      ok: true,
      scope: scopeLabel,
      totalDays: daily.length,
      peakSalesDay: bestDay
        ? {
            date: bestDay.date,
            overallSales: fmtCurrency(bestDay.overallSales),
            adSpend: fmtCurrency(bestDay.adSpend),
            adGmv: fmtCurrency(bestDay.adSales),
            roas: `${fmtDecimal2(bestDay.roas)}x`,
          }
        : null,
      recentDays: recentDays.map((d) => ({
        date: d.date,
        overallSales: fmtCurrency(d.overallSales),
        adSpend: fmtCurrency(d.adSpend),
        adGmv: fmtCurrency(d.adSales),
        roas: `${fmtDecimal2(d.roas)}x`,
        orders: fmtInt(d.adOrders),
      })),
      weekly: weekly.slice(-limit).map((w) => ({
        week: w.weekLabel,
        overallSales: fmtCurrency(w.overallSales),
        adSpend: fmtCurrency(w.adSpend),
        roas: `${fmtDecimal2(w.roas)}x`,
      })),
      dayOfWeek: dow.map((d) => ({
        day: d.dayName,
        overallSales: fmtCurrency(d.overallSales),
        adSpend: fmtCurrency(d.adSpend),
        roas: `${fmtDecimal2(d.roas)}x`,
      })),
    };
  }

  if (domain === 'inventory') {
    if (inventoryRows.length === 0) {
      return { ok: false, message: 'No Inventory snapshot has been uploaded yet.' };
    }
    const inv = computeInventoryAnalytics(inventoryRows);
    const forecast = computeInventoryForecasting({
      inventoryRows,
      salesRows,
      adRows,
      targetCoverDays: 30,
    });

    const matchForecast = (rows: typeof forecast.byProduct) =>
      (search
        ? rows.filter(
            (r) =>
              r.name.toLowerCase().includes(search) ||
              (r.skuCode && r.skuCode.toLowerCase().includes(search)) ||
              (r.subLabel && r.subLabel.toLowerCase().includes(search)) ||
              r.status.toLowerCase().includes(search)
          )
        : rows
      ).slice(0, limit);

    return {
      ok: true,
      summary: {
        totalSkus: inv.summary.totalSkuCount,
        totalFacilities: inv.summary.totalFacilityCount,
        totalSellableQty: fmtInt(inv.summary.totalSellableQty),
        warehouseQty: fmtInt(inv.summary.totalWarehouseQty),
        darkstoreQty: fmtInt(inv.summary.totalDarkstoreQty),
        openPoQty: fmtInt(inv.summary.totalOpenPoQty),
        potentialGmvLoss: fmtCurrency(inv.summary.totalPotentialGmvLoss),
        velocitySource: forecast.velocitySource,
      },
      skus: matchForecast(forecast.byProduct).map((s) => ({
        name: s.name,
        skuCode: s.skuCode || '—',
        status: s.status,
        totalInv: fmtInt(s.totalInv),
        warehouseQty: fmtInt(s.warehouseQty),
        darkstoreQty: fmtInt(s.darkstoreQty),
        drrPerDay: s.drr.toFixed(2),
        dohDays: s.dohDays !== null ? s.dohDays.toFixed(1) : '—',
        stockoutDate: s.stockoutDateLabel,
        suggestedReorderQty: fmtInt(s.suggestedReorderQty),
        potentialGmvLoss: fmtCurrency(s.potentialGmvLoss),
        overallSales: fmtCurrency(s.overallSales),
        adRoas: `${fmtDecimal2(s.adRoas)}x`,
      })),
      cities: matchForecast(forecast.byCity).map((c) => ({
        city: c.name,
        zone: c.subLabel || '—',
        totalInv: fmtInt(c.totalInv),
        dohDays: c.dohDays !== null ? c.dohDays.toFixed(1) : '—',
        overallSales: fmtCurrency(c.overallSales),
        adSpend: fmtCurrency(c.adSpend),
        roas: `${fmtDecimal2(c.adRoas)}x`,
        suggestedReorderQty: fmtInt(c.suggestedReorderQty),
      })),
      zones: forecast.byZone.map((z) => ({
        zone: z.name,
        totalInv: fmtInt(z.totalInv),
        dohDays: z.dohDays !== null ? z.dohDays.toFixed(1) : '—',
        overallSales: fmtCurrency(z.overallSales),
      })),
    };
  }

  // domain === 'growth'
  const matrix = computeGrowthMatrix(adRows, monthsAsc, globalMonth, 'PRODUCT_NAME', attributionMode, salesRows);
  const matchedGrowth = (
    search
      ? matrix.items.filter(
          (i) =>
            i.name.toLowerCase().includes(search) ||
            i.quadrant.toLowerCase().includes(search) ||
            (search.includes('weak') && Boolean(i.isStrongOverallWeakAds))
        )
      : matrix.items
  ).slice(0, limit);

  return {
    ok: true,
    focusMonth: matrix.currentPeriodLabel,
    previousMonth: matrix.previousPeriodLabel,
    strongOverallWeakAdsCount: matrix.items.filter((i) => i.isStrongOverallWeakAds).length,
    items: matchedGrowth.map((i) => ({
      name: i.name,
      quadrant: i.quadrant,
      overallSales: i.overallSales !== undefined ? fmtCurrency(i.overallSales) : '—',
      adGmv: fmtCurrency(i.currentSales),
      adSpend: fmtCurrency(i.currentSpend),
      roas: `${fmtDecimal2(i.roas)}x`,
      salesGrowthPct: `${i.salesGrowthPct.toFixed(1)}%`,
      strongOverallWeakAds: Boolean(i.isStrongOverallWeakAds),
      note: i.diagnosticNote || '',
    })),
  };
}
