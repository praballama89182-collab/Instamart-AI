import type {
  AdRow,
  AttributionMode,
  CannibalizationCampaignDetail,
  CannibalizationRow,
} from '@/src/types/instamart';
import { getAdSalesByMode } from '@/src/analytics/analytics';

export function detectKeywordCannibalization(
  adRows: AdRow[],
  mode: AttributionMode = 'total'
): CannibalizationRow[] {
  const byKeyword = new Map<string, AdRow[]>();

  for (const r of adRows) {
    const kw = r.KEYWORD?.trim();
    if (!kw || kw.toUpperCase() === 'NA' || kw === '-') continue;
    const norm = kw.toLowerCase();
    const arr = byKeyword.get(norm);
    if (arr) arr.push(r);
    else byKeyword.set(norm, [r]);
  }

  const results: CannibalizationRow[] = [];

  for (const [, rows] of byKeyword.entries()) {
    const displayKeyword = rows[0].KEYWORD.trim();
    const byCamp = new Map<string, AdRow[]>();
    for (const r of rows) {
      const campKey = r.CAMPAIGN_NAME || 'Unnamed Campaign';
      const arr = byCamp.get(campKey);
      if (arr) arr.push(r);
      else byCamp.set(campKey, [r]);
    }

    if (byCamp.size < 2) continue;

    let totalSpend = 0;
    let totalSales = 0;
    let totalImpressions = 0;
    let totalClicks = 0;
    let totalOrders = 0;

    const campStats: Array<{
      campaignName: string;
      campaignId: string;
      matchType: string;
      adSpend: number;
      adSales: number;
      impressions: number;
      clicks: number;
      orders: number;
      roas: number;
      cpc: number;
      cpm: number;
      avgRank: number | null;
    }> = [];

    for (const [campaignName, cRows] of byCamp.entries()) {
      let spend = 0;
      let sales = 0;
      let impr = 0;
      let clicks = 0;
      let orders = 0;
      let rankWeight = 0;
      let rankSum = 0;

      for (const r of cRows) {
        spend += r._budget_consumed;
        sales += getAdSalesByMode(r, mode);
        impr += r._impressions;
        clicks += r._clicks;
        orders += r._orders;
        if (r._most_viewed_position && r._most_viewed_position > 0) {
          const w = r._impressions > 0 ? r._impressions : 1;
          rankSum += r._most_viewed_position * w;
          rankWeight += w;
        }
      }

      totalSpend += spend;
      totalSales += sales;
      totalImpressions += impr;
      totalClicks += clicks;
      totalOrders += orders;

      campStats.push({
        campaignName,
        campaignId: cRows[0]?.CAMPAIGN_ID || '',
        matchType: cRows[0]?.MATCH_TYPE || 'Standard',
        adSpend: spend,
        adSales: sales,
        impressions: impr,
        clicks,
        orders,
        roas: spend > 0 ? sales / spend : 0,
        cpc: clicks > 0 ? spend / clicks : 0,
        cpm: impr > 0 ? (spend / impr) * 1000 : 0,
        avgRank: rankWeight > 0 ? rankSum / rankWeight : null,
      });
    }

    const campaigns: CannibalizationCampaignDetail[] = campStats
      .map((c) => ({
        ...c,
        spendSharePct: totalSpend > 0 ? (c.adSpend / totalSpend) * 100 : 0,
      }))
      .sort((a, b) => b.adSpend - a.adSpend);

    const topShare = campaigns[0]?.spendSharePct ?? 0;
    let severity: 'High' | 'Moderate' | 'Low' = 'Low';
    if ((byCamp.size >= 3 || topShare < 65) && totalSpend > 0) {
      severity = 'High';
    } else if (byCamp.size >= 2 && totalSpend > 0) {
      severity = 'Moderate';
    }

    results.push({
      keyword: displayKeyword,
      campaignCount: byCamp.size,
      totalSpend,
      totalSales,
      totalImpressions,
      totalClicks,
      totalOrders,
      blendedRoas: totalSpend > 0 ? totalSales / totalSpend : 0,
      cpc: totalClicks > 0 ? totalSpend / totalClicks : 0,
      cpm: totalImpressions > 0 ? (totalSpend / totalImpressions) * 1000 : 0,
      severity,
      topCampaignSharePct: topShare,
      campaigns,
    });
  }

  return results.sort((a, b) => b.totalSpend - a.totalSpend || b.campaignCount - a.campaignCount);
}
