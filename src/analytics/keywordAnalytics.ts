import type {
  AdRow,
  AttributionMode,
  KpiMetrics,
} from '@/src/types/instamart';
import { computeKpiMetrics, getAdSalesByMode } from '@/src/analytics/analytics';

export interface KeywordCampaignBreakdown {
  campaignName: string;
  campaignId: string;
  productCategory: string;
  adProperty: string;
  matchType: string;
  status: string;
  biddingType: string;
  spendShareInKeywordPct: number;
  kpis: KpiMetrics;
}

export interface KeywordInsightRow {
  keyword: string;
  primaryCategory: string;
  categories: string[];
  campaignCount: number;
  campaigns: KeywordCampaignBreakdown[];
  spendSharePct: number; // % of total keyword spend
  aboveMedianRoas: boolean;
  isScalable: boolean;
  kpis: KpiMetrics;
}

export interface KeywordAnalyticsResult {
  allKeywords: KeywordInsightRow[];
  scalableKeywords: KeywordInsightRow[];
  ringLightTopKeywords: KeywordInsightRow[];
  selfieStickTopKeywords: KeywordInsightRow[];
  ringLightTop20: KeywordInsightRow[];
  selfieStickTop20: KeywordInsightRow[];
  medianRoas: number;
  totalKeywordSpend: number;
  totalKeywordGmv: number;
  scalableSpendSharePct: number;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

export function buildKeywordAnalytics(
  adRows: AdRow[],
  mode: AttributionMode = 'total'
): KeywordAnalyticsResult {
  const byKeyword = new Map<string, { display: string; rows: AdRow[] }>();
  let totalKeywordSpend = 0;
  let totalKeywordGmv = 0;

  for (const r of adRows) {
    const rawKw = r.KEYWORD?.trim();
    if (!rawKw || rawKw.toUpperCase() === 'NA' || rawKw === '-' || rawKw === '(Display / Non-Keyword)') {
      continue;
    }
    const norm = rawKw.toLowerCase();
    totalKeywordSpend += r._budget_consumed;
    totalKeywordGmv += getAdSalesByMode(r, mode);
    const existing = byKeyword.get(norm);
    if (existing) {
      existing.rows.push(r);
    } else {
      byKeyword.set(norm, { display: rawKw, rows: [r] });
    }
  }

  const interim: Array<{
    keyword: string;
    primaryCategory: string;
    categories: string[];
    campaigns: KeywordCampaignBreakdown[];
    kpis: KpiMetrics;
    spendSharePct: number;
  }> = [];

  for (const [, bucket] of byKeyword.entries()) {
    const kwKpis = computeKpiMetrics(bucket.rows, [], mode);

    // Group by campaign within this keyword
    const byCamp = new Map<string, AdRow[]>();
    const catSpend = new Map<string, number>();

    for (const r of bucket.rows) {
      const campKey = r.CAMPAIGN_NAME || 'Unnamed Campaign';
      const arr = byCamp.get(campKey);
      if (arr) arr.push(r);
      else byCamp.set(campKey, [r]);

      const cat = r.PRODUCT_CATEGORY || 'Other';
      catSpend.set(cat, (catSpend.get(cat) || 0) + (r._budget_consumed > 0 ? r._budget_consumed : r._impressions * 0.001));
    }

    const sortedCats = Array.from(catSpend.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat);
    const primaryCategory = sortedCats[0] || 'Other';

    const campaigns: KeywordCampaignBreakdown[] = Array.from(byCamp.entries())
      .map(([campaignName, cRows]) => {
        const cKpis = computeKpiMetrics(cRows, [], mode);
        const first = cRows[0];
        return {
          campaignName,
          campaignId: first?.CAMPAIGN_ID || '',
          productCategory: first?.PRODUCT_CATEGORY || primaryCategory,
          adProperty: first?.AD_PROPERTY || 'Instamart Ads',
          matchType: first?.MATCH_TYPE || 'Standard',
          status: first?.CAMPAIGN_STATUS || 'Active',
          biddingType: first?.BIDDING_TYPE || 'Standard',
          spendShareInKeywordPct: kwKpis.adSpend > 0 ? (cKpis.adSpend / kwKpis.adSpend) * 100 : 0,
          kpis: cKpis,
        };
      })
      .sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);

    interim.push({
      keyword: bucket.display,
      primaryCategory,
      categories: sortedCats,
      campaigns,
      kpis: kwKpis,
      spendSharePct: totalKeywordSpend > 0 ? (kwKpis.adSpend / totalKeywordSpend) * 100 : 0,
    });
  }

  const roasPool = interim
    .filter((k) => k.kpis.adSpend > 0)
    .map((k) => k.kpis.adRoas);
  const medianRoas = Number(computeMedian(roasPool).toFixed(2));

  const allKeywords: KeywordInsightRow[] = interim
    .map((item) => {
      const aboveMedianRoas = item.kpis.adSpend > 0 && item.kpis.adRoas >= medianRoas && medianRoas > 0;
      const isScalable = aboveMedianRoas && item.kpis.adSales > 0;
      return {
        ...item,
        campaignCount: item.campaigns.length,
        aboveMedianRoas,
        isScalable,
      };
    })
    .sort((a, b) => b.kpis.adSales - a.kpis.adSales || b.kpis.adSpend - a.kpis.adSpend || b.kpis.impressions - a.kpis.impressions);

  const scalableKeywords = allKeywords
    .filter((k) => k.isScalable)
    .sort((a, b) => b.kpis.adRoas - a.kpis.adRoas || b.kpis.adSales - a.kpis.adSales);

  const scalableSpend = scalableKeywords.reduce((s, k) => s + k.kpis.adSpend, 0);
  const scalableSpendSharePct = totalKeywordSpend > 0 ? (scalableSpend / totalKeywordSpend) * 100 : 0;

  const ringLightTopKeywords = allKeywords
    .filter((k) => k.primaryCategory === 'Ring Lights' || k.categories.includes('Ring Lights'))
    .sort((a, b) => b.kpis.adSales - a.kpis.adSales || b.kpis.adSpend - a.kpis.adSpend || b.kpis.impressions - a.kpis.impressions);

  const selfieStickTopKeywords = allKeywords
    .filter((k) => k.primaryCategory === 'Selfie Sticks' || k.categories.includes('Selfie Sticks'))
    .sort((a, b) => b.kpis.adSales - a.kpis.adSales || b.kpis.adSpend - a.kpis.adSpend || b.kpis.impressions - a.kpis.impressions);

  return {
    allKeywords,
    scalableKeywords,
    ringLightTopKeywords,
    selfieStickTopKeywords,
    ringLightTop20: ringLightTopKeywords.slice(0, 20),
    selfieStickTop20: selfieStickTopKeywords.slice(0, 20),
    medianRoas,
    totalKeywordSpend,
    totalKeywordGmv,
    scalableSpendSharePct,
  };
}
