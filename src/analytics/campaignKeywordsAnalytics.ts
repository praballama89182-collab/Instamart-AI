import type { AdRow, AttributionMode, CampaignKeywordNode, KeywordChildRow } from '@/src/types/instamart';
import { computeKpiMetrics } from '@/src/analytics/analytics';

export function buildCampaignKeywordsHierarchy(
  adRows: AdRow[],
  mode: AttributionMode = 'total'
): CampaignKeywordNode[] {
  const byCampaign = new Map<string, AdRow[]>();

  for (const r of adRows) {
    const key = r.CAMPAIGN_NAME || 'Unnamed Campaign';
    const arr = byCampaign.get(key);
    if (arr) arr.push(r);
    else byCampaign.set(key, [r]);
  }

  const nodes: CampaignKeywordNode[] = [];

  for (const [campaignName, rows] of byCampaign.entries()) {
    const campKpis = computeKpiMetrics(rows, [], mode);
    const first = rows[0];

    const byKeyword = new Map<string, AdRow[]>();
    for (const r of rows) {
      const kw = r.KEYWORD?.trim() || '(Display / Non-Keyword)';
      const mt = r.MATCH_TYPE?.trim() || 'Standard';
      const prop = r.AD_PROPERTY?.trim() || 'Instamart Ads';
      const composite = `${kw}|||${mt}|||${prop}`;
      const arr = byKeyword.get(composite);
      if (arr) arr.push(r);
      else byKeyword.set(composite, [r]);
    }

    const keywords: KeywordChildRow[] = Array.from(byKeyword.entries())
      .map(([composite, kwRows]) => {
        const [keyword, matchType, adProperty] = composite.split('|||');
        const kpis = computeKpiMetrics(kwRows, [], mode);
        return {
          keyword,
          matchType,
          adProperty,
          kpis,
          spendShareInCampaignPct:
            campKpis.adSpend > 0 ? (kpis.adSpend / campKpis.adSpend) * 100 : 0,
        };
      })
      .sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);

    nodes.push({
      campaignName,
      campaignId: first?.CAMPAIGN_ID || '',
      adTypeCombined: first?.['Ad Type Combined'] || first?.AD_PROPERTY || 'Instamart Ads',
      biddingType: first?.BIDDING_TYPE || 'Standard',
      status: first?.CAMPAIGN_STATUS || 'Active',
      kpis: campKpis,
      keywordCount: keywords.length,
      keywords,
    });
  }

  return nodes.sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);
}
