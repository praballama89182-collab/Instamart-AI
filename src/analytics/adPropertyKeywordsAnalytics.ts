import type {
  AdPropertyHierarchyNode,
  AdPropertyKeywordChild,
  AdRow,
  AttributionMode,
} from '@/src/types/instamart';
import { computeKpiMetrics } from '@/src/analytics/analytics';

function isRealKeyword(raw?: string): boolean {
  const s = (raw || '').trim();
  if (!s) return false;
  const upper = s.toUpperCase();
  return upper !== 'NA' && upper !== 'N/A' && s !== '-' && s !== '(Display / Non-Keyword)';
}

/**
 * Groups Ad rows by Ad Property & Match Type (`Ad Type Combined`),
 * and under each property aggregates only real targeted keywords sorted by highest Ad Spend.
 * Properties with no keywords have `hasKeywords = false` and `keywords = []`.
 */
export function buildAdPropertyKeywordsHierarchy(
  adRows: AdRow[],
  mode: AttributionMode = 'total'
): AdPropertyHierarchyNode[] {
  const totalSpend = adRows.reduce((s, r) => s + r._budget_consumed, 0);
  const byProp = new Map<string, AdRow[]>();

  for (const r of adRows) {
    const key = r['Ad Type Combined'] || r.AD_PROPERTY || 'Display / Non-Keyword Ads';
    const arr = byProp.get(key);
    if (arr) arr.push(r);
    else byProp.set(key, [r]);
  }

  const nodes: AdPropertyHierarchyNode[] = [];

  for (const [adTypeCombined, rows] of byProp.entries()) {
    const propKpis = computeKpiMetrics(rows, [], mode);

    const byKeyword = new Map<string, { display: string; rows: AdRow[] }>();
    for (const r of rows) {
      if (!isRealKeyword(r.KEYWORD)) continue;
      const rawKw = r.KEYWORD.trim();
      const norm = rawKw.toLowerCase();
      const cur = byKeyword.get(norm);
      if (cur) cur.rows.push(r);
      else byKeyword.set(norm, { display: rawKw, rows: [r] });
    }

    const keywords: AdPropertyKeywordChild[] = Array.from(byKeyword.values())
      .map((bucket) => {
        const kpis = computeKpiMetrics(bucket.rows, [], mode);
        const first = bucket.rows[0];
        return {
          keyword: bucket.display,
          matchType: first?.MATCH_TYPE || '—',
          adProperty: first?.AD_PROPERTY || adTypeCombined,
          kpis,
          spendShareInPropertyPct: propKpis.adSpend > 0 ? (kpis.adSpend / propKpis.adSpend) * 100 : 0,
        };
      })
      .sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);

    nodes.push({
      adTypeCombined,
      kpis: propKpis,
      spendSharePct: totalSpend > 0 ? (propKpis.adSpend / totalSpend) * 100 : 0,
      hasKeywords: keywords.length > 0,
      keywordCount: keywords.length,
      keywords,
    });
  }

  return nodes.sort((a, b) => b.kpis.adSpend - a.kpis.adSpend || b.kpis.adSales - a.kpis.adSales);
}
