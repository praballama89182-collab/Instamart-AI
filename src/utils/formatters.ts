export function fmtInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('en-IN');
}

export function fmtCurrency(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `₹${value.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtCompactCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(2)} K`;
  return `${sign}₹${abs.toFixed(2)}`;
}

export function fmtDecimal2(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function fmtRank(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—';
  return value.toFixed(1);
}

export function fmtSignedPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function resolveCpcOrCpm(params: {
  clicks: number;
  impressions: number;
  adSpend: number;
  cpc?: number;
  cpm?: number;
}): { value: number | null; kind: 'CPC' | 'CPM' | null } {
  const { clicks, impressions, adSpend, cpc, cpm } = params;
  if (clicks > 0) {
    const val = cpc !== undefined ? cpc : adSpend / clicks;
    return { value: Number.isFinite(val) ? val : null, kind: 'CPC' };
  }
  if (impressions > 0) {
    const val = cpm !== undefined ? cpm : (adSpend / impressions) * 1000;
    return { value: Number.isFinite(val) ? val : null, kind: 'CPM' };
  }
  return { value: null, kind: null };
}
