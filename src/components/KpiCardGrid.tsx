import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { KpiMetrics, PeriodComparisonDelta } from '@/src/types/instamart';
import { computeComparisonDelta } from '@/src/analytics/analytics';
import {
  fmtCurrency,
  fmtDecimal2,
  fmtInt,
  fmtPct,
  fmtRank,
  fmtSignedPct,
} from '@/src/utils/formatters';

interface KpiCardGridProps {
  current: KpiMetrics;
  previous: KpiMetrics | null;
  priorLabel: string | null;
}

interface KpiDef {
  label: string;
  value: string;
  subText?: string;
  delta: PeriodComparisonDelta | null;
  deltaFormat?: 'pct' | 'abs2' | 'rank1';
}

export const KpiCardGrid: React.FC<KpiCardGridProps> = ({ current, previous, priorLabel }) => {
  const mkDelta = (cur: number | null, prev: number | null | undefined, inverseGood = false) =>
    previous && prev !== undefined ? computeComparisonDelta(cur, prev, inverseGood) : null;

  const primaryCards: KpiDef[] = [
    {
      label: 'Ad Spend',
      value: fmtCurrency(current.adSpend),
      subText: `CPM ${fmtCurrency(current.cpm)} · CPC ${fmtCurrency(current.cpc)}`,
      delta: mkDelta(current.adSpend, previous?.adSpend, false),
    },
    {
      label: 'Ad GMV (Sales)',
      value: fmtCurrency(current.adSales),
      subText: `7d: ${fmtCurrency(current.directGmv7d)} · 14d: ${fmtCurrency(current.directGmv14d)}`,
      delta: mkDelta(current.adSales, previous?.adSales, false),
    },
    {
      label: 'Overall Sales',
      value: fmtCurrency(current.overallSales),
      subText: current.hasExternalSales
        ? 'Merged Sales Report'
        : 'Using Ad GMV (no Sales file)',
      delta: mkDelta(current.overallSales, previous?.overallSales, false),
    },
    {
      label: 'Organic Sales',
      value: current.hasExternalSales ? fmtCurrency(current.organicSales) : '—',
      subText: current.hasExternalSales
        ? `${fmtPct(current.overallSales > 0 ? (current.organicSales / current.overallSales) * 100 : 0)} of Overall`
        : 'Upload Sales report to split',
      delta: current.hasExternalSales
        ? mkDelta(current.organicSales, previous?.organicSales, false)
        : null,
    },
    {
      label: 'Ad ROAS',
      value: `${fmtDecimal2(current.adRoas)}x`,
      subText: `Blended ${fmtDecimal2(current.blendedRoas)}x`,
      delta: mkDelta(current.adRoas, previous?.adRoas, false),
      deltaFormat: 'abs2',
    },
    {
      label: 'ACOS',
      value: fmtPct(current.acos),
      subText: `TACOS ${fmtPct(current.tacos)}`,
      delta: mkDelta(current.acos, previous?.acos, true),
      deltaFormat: 'abs2',
    },
  ];

  const secondaryCards: KpiDef[] = [
    {
      label: 'Impressions',
      value: fmtInt(current.impressions),
      subText: `CPM ${fmtCurrency(current.cpm)}`,
      delta: mkDelta(current.impressions, previous?.impressions, false),
    },
    {
      label: 'Clicks & CTR',
      value: fmtInt(current.clicks),
      subText:
        current.brandedClicks > 0
          ? `CTR ${fmtPct(current.ctr)} · Branded ${fmtInt(current.brandedClicks)}`
          : `CTR ${fmtPct(current.ctr)}`,
      delta: mkDelta(current.clicks, previous?.clicks, false),
    },
    {
      label: 'Add to Cart (ATC)',
      value: fmtInt(current.atc),
      subText: `ATC Rate ${fmtPct(current.atcRate)}`,
      delta: mkDelta(current.atc, previous?.atc, false),
    },
    {
      label: 'Ad Orders & CVR',
      value: fmtInt(current.adOrders),
      subText: `CVR ${fmtPct(current.cvr)} · AOV ${fmtCurrency(current.aov)}`,
      delta: mkDelta(current.adOrders, previous?.adOrders, false),
    },
    {
      label: 'Total Units Sold',
      value: fmtInt(current.totalUnitsSold),
      subText: current.hasExternalSales ? 'Merged Sales Units' : 'Ad Attributed Units',
      delta: mkDelta(current.totalUnitsSold, previous?.totalUnitsSold, false),
    },
    {
      label: 'Avg Ad Rank',
      value: fmtRank(current.avgAdRank),
      subText: 'Lower rank is better',
      delta: mkDelta(current.avgAdRank, previous?.avgAdRank, true),
      deltaFormat: 'rank1',
    },
  ];

  const renderCard = (card: KpiDef) => {
    const d = card.delta;
    let deltaText = '';
    let toneClass = 'text-slate-500';
    let Icon = Minus;

    if (d && d.direction !== 'none') {
      if (card.deltaFormat === 'rank1' && d.absChange !== null) {
        deltaText = `${d.absChange > 0 ? '+' : ''}${d.absChange.toFixed(1)}`;
      } else if (card.deltaFormat === 'abs2' && d.absChange !== null) {
        deltaText = `${d.absChange > 0 ? '+' : ''}${d.absChange.toFixed(2)}`;
      } else if (d.pctChange !== null) {
        deltaText = fmtSignedPct(d.pctChange);
      }

      if (d.direction === 'up') Icon = ArrowUpRight;
      if (d.direction === 'down') Icon = ArrowDownRight;

      if (d.isPositiveOutcome === true) toneClass = 'text-emerald-700';
      else if (d.isPositiveOutcome === false) toneClass = 'text-rose-700';
    }

    return (
      <div
        key={card.label}
        className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-col justify-start gap-1.5 min-h-[92px]"
      >
        <div className="h-4 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500 truncate">{card.label}</span>
          {deltaText && priorLabel ? (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums shrink-0 ${toneClass}`}
              title={`Compared to ${priorLabel}`}
            >
              <Icon className="w-3 h-3" />
              {deltaText}
            </span>
          ) : null}
        </div>
        <div className="text-lg font-bold text-[#1E3A8A] tabular-nums tracking-tight leading-snug">
          {card.value}
        </div>
        <div
          className="mt-auto min-h-[16px] text-[11px] text-slate-500 tabular-nums truncate leading-4"
          title={card.subText}
        >
          {card.subText || '\u00A0'}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {primaryCards.map(renderCard)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {secondaryCards.map(renderCard)}
      </div>
    </div>
  );
};
