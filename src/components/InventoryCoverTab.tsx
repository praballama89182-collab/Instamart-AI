import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  AdRow,
  InventoryDimensionRow,
  InventoryForecastRow,
  InventoryRow,
  SalesRow,
} from '@/src/types/instamart';
import { computeInventoryAnalytics } from '@/src/analytics/inventoryAnalytics';
import { computeInventoryForecasting } from '@/src/analytics/inventoryForecastAnalytics';
import { exportInventoryWorkbook } from '@/src/utils/excelExport';
import { fmtCurrency, fmtDecimal2, fmtInt, fmtPct, fmtRank } from '@/src/utils/formatters';
import { DataTable, type TableColumn } from '@/src/components/DataTable';
import { PieChartCard } from '@/src/components/PieChartCard';
import { useVoice } from '@/src/voice/VoiceContext';

type InvBreakdownView =
  | 'forecastSku'
  | 'forecastCategory'
  | 'forecastSubType'
  | 'forecastCity'
  | 'forecastZone'
  | 'atRisk'
  | 'facility'
  | 'l1'
  | 'l2'
  | 'storage';

interface InventoryCoverTabProps {
  inventoryRows: InventoryRow[];
  adRows?: AdRow[];
  salesRows?: SalesRow[];
  onGoToUploads: () => void;
}

const FORECAST_STATUS_STYLE: Record<InventoryForecastRow['status'], string> = {
  'Out of Stock': 'text-rose-700 font-bold',
  'Critical (<=7d)': 'text-rose-700 font-semibold',
  'Reorder Soon (8-15d)': 'text-amber-700 font-semibold',
  'Healthy (16-45d)': 'text-emerald-700 font-semibold',
  'Overstock (>45d)': 'text-sky-700 font-semibold',
  'No Velocity': 'text-slate-500',
};

export const InventoryCoverTab: React.FC<InventoryCoverTabProps> = ({
  inventoryRows,
  adRows = [],
  salesRows = [],
  onGoToUploads,
}) => {
  const [view, setView] = useState<InvBreakdownView>('forecastSku');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [targetCoverDays, setTargetCoverDays] = useState<number>(30);
  const [isExporting, setIsExporting] = useState(false);
  const { subViewRequest, clearSubViewRequest } = useVoice();

  React.useEffect(() => {
    if (subViewRequest?.tab === 'inventory') {
      const sv = subViewRequest.subView;
      if (
        sv === 'forecastSku' ||
        sv === 'forecastCategory' ||
        sv === 'forecastSubType' ||
        sv === 'forecastCity' ||
        sv === 'forecastZone' ||
        sv === 'atRisk' ||
        sv === 'facility' ||
        sv === 'l1' ||
        sv === 'l2' ||
        sv === 'storage'
      ) {
        setView(sv);
      }
      clearSubViewRequest();
    }
  }, [subViewRequest, clearSubViewRequest]);

  const filteredRows = useMemo(() => {
    if (zoneFilter === 'ALL') return inventoryRows;
    return inventoryRows.filter((r) => r.Zone === zoneFilter);
  }, [inventoryRows, zoneFilter]);

  const inv = useMemo(() => computeInventoryAnalytics(filteredRows), [filteredRows]);

  const forecast = useMemo(() => {
    // Only filter city velocity when a specific Zone is active, matching filteredRows cities
    const allowedCities =
      zoneFilter === 'ALL'
        ? null
        : new Set(filteredRows.map((r) => r.NormalizedCity.toLowerCase()));
    const scopedSales = allowedCities
      ? salesRows.filter((s) => allowedCities.has(s.City.toLowerCase()))
      : salesRows;
    const scopedAds = allowedCities
      ? adRows.filter((r) => allowedCities.has(r.CITY.toLowerCase()))
      : adRows;

    return computeInventoryForecasting({
      inventoryRows: filteredRows,
      salesRows: scopedSales,
      adRows: scopedAds,
      targetCoverDays,
    });
  }, [filteredRows, salesRows, adRows, zoneFilter, targetCoverDays]);

  const zones = useMemo(
    () => Array.from(new Set(inventoryRows.map((r) => r.Zone))).sort(),
    [inventoryRows]
  );

  if (inventoryRows.length === 0) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
        <h3 className="text-base font-bold text-[#1E3A8A]">No Inventory Snapshot Uploaded</h3>
        <p className="text-xs text-slate-600 mt-1.5 max-w-md mx-auto">
          Upload your Swiggy Instamart Inventory export in Data Sources to inspect Days On Hand, DRR Inventory Forecasting, Stockout Dates, Potential GMV Loss, Open POs, and City/Zone cover.
        </p>
        <button
          type="button"
          onClick={onGoToUploads}
          className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] rounded-md transition-colors cursor-pointer"
        >
          Upload Inventory File
        </button>
      </div>
    );
  }

  const isUnifiedForecastView =
    view === 'forecastSku' ||
    view === 'forecastCategory' ||
    view === 'forecastSubType' ||
    view === 'forecastCity' ||
    view === 'forecastZone';

  const activeForecastData: InventoryForecastRow[] =
    view === 'forecastSku'
      ? forecast.byProduct
      : view === 'forecastCategory'
      ? forecast.byProductCategory
      : view === 'forecastSubType'
      ? forecast.byProductSubType
      : view === 'forecastCity'
      ? forecast.byCity
      : forecast.byZone;

  const forecastEntityLabel =
    view === 'forecastSku'
      ? 'Product / SKU'
      : view === 'forecastCategory'
      ? 'Product Category'
      : view === 'forecastSubType'
      ? 'Product Type'
      : view === 'forecastCity'
      ? 'City'
      : 'Zone';

  const forecastCols: TableColumn<InventoryForecastRow>[] = [
    {
      key: 'name',
      header: forecastEntityLabel,
      sortValue: (r) => r.name,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[260px] truncate" title={r.name}>
            {r.name}
          </div>
          {r.subLabel && <div className="text-[11px] text-slate-500">{r.subLabel}</div>}
        </div>
      ),
      exportValue: (r) => r.name,
      excelFormat: 'text',
    },
    ...(view === 'forecastSku'
      ? [
          {
            key: 'skuCode',
            header: 'Item / Product ID',
            sortValue: (r: InventoryForecastRow) => r.skuCode || '',
            renderCell: (r: InventoryForecastRow) => (
              <span className="font-mono text-xs text-slate-600">{r.skuCode || '—'}</span>
            ),
            exportValue: (r: InventoryForecastRow) => r.skuCode || '',
            excelFormat: 'text' as const,
          },
        ]
      : [
          {
            key: 'skuCount',
            header: 'SKUs',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.skuCount,
            renderCell: (r: InventoryForecastRow) => fmtInt(r.skuCount),
            exportValue: (r: InventoryForecastRow) => r.skuCount,
            excelFormat: 'int' as const,
          },
        ]),
    {
      key: 'sales30d',
      header: `Last ${forecast.windowDays}d Sales (Units)`,
      align: 'right',
      sortValue: (r) => r.last30dUnits,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{fmtInt(r.last30dUnits)}</div>
          {r.last30dGmv > 0 && (
            <div className="text-[11px] text-slate-500">{fmtCurrency(r.last30dGmv)}</div>
          )}
        </div>
      ),
      exportValue: (r) => r.last30dUnits,
      excelFormat: 'int',
    },
    {
      key: 'drr',
      header: 'DRR (Units/Day)',
      align: 'right',
      sortValue: (r) => r.drr,
      renderCell: (r) => <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.drr)}</span>,
      exportValue: (r) => r.drr,
      excelFormat: 'decimal2',
    },
    {
      key: 'totalInv',
      header: 'Total Inv',
      align: 'right',
      sortValue: (r) => r.totalInv,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{fmtInt(r.totalInv)}</div>
          {forecast.hasDarkstoreData && (
            <div className="text-[11px] text-slate-500">
              WH {fmtInt(r.warehouseQty)} · DS {fmtInt(r.darkstoreQty)}
            </div>
          )}
        </div>
      ),
      exportValue: (r) => r.totalInv,
      excelFormat: 'int',
    },
    {
      key: 'openPo',
      header: 'Open PO Qty',
      align: 'right',
      sortValue: (r) => r.openPoQty,
      renderCell: (r) => (
        <div>
          <div>{fmtInt(r.openPoQty)}</div>
          {r.openPos > 0 && (
            <div className="text-[10.5px] text-slate-500">{fmtInt(r.openPos)} POs</div>
          )}
        </div>
      ),
      exportValue: (r) => r.openPoQty,
      excelFormat: 'int',
    },
    {
      key: 'doh',
      header: 'DOH (Days)',
      align: 'right',
      sortValue: (r) => r.dohDays,
      renderCell: (r) => (
        <div>
          <span
            className={
              r.dohDays !== null && r.dohDays <= 7
                ? 'font-bold text-rose-700'
                : r.dohDays !== null && r.dohDays <= 15
                ? 'font-semibold text-amber-700'
                : 'font-semibold text-slate-800'
            }
          >
            {r.dohDays !== null ? `${fmtRank(r.dohDays)}d` : '—'}
          </span>
          {r.dohSource === 'Portal' && (
            <div className="text-[10px] text-slate-400">Portal DOH</div>
          )}
        </div>
      ),
      exportValue: (r) => r.dohDays,
      excelFormat: 'rank1',
    },
    {
      key: 'dohWithPo',
      header: 'Cover w/ PO',
      align: 'right',
      sortValue: (r) => r.dohWithPoDays,
      renderCell: (r) => (r.dohWithPoDays !== null ? `${fmtRank(r.dohWithPoDays)}d` : '—'),
      exportValue: (r) => r.dohWithPoDays,
      excelFormat: 'rank1',
    },
    {
      key: 'stockoutDate',
      header: 'Est. Stockout Date',
      align: 'right',
      sortValue: (r) => r.stockoutDateIso || '9999-12-31',
      renderCell: (r) => (
        <span
          className={
            r.stockoutDateLabel === 'Out of Stock' || (r.dohDays !== null && r.dohDays <= 7)
              ? 'font-semibold text-rose-700'
              : 'text-slate-700'
          }
        >
          {r.stockoutDateLabel}
        </span>
      ),
      exportValue: (r) => r.stockoutDateLabel,
      excelFormat: 'text',
    },
    {
      key: 'reorderQty',
      header: `Reorder (${targetCoverDays}d)`,
      align: 'right',
      sortValue: (r) => r.suggestedReorderQty,
      renderCell: (r) => (
        <span className={r.suggestedReorderQty > 0 ? 'font-bold text-[#1D4ED8]' : 'text-slate-500'}>
          {fmtInt(r.suggestedReorderQty)}
        </span>
      ),
      exportValue: (r) => r.suggestedReorderQty,
      excelFormat: 'int',
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status,
      renderCell: (r) => <span className={FORECAST_STATUS_STYLE[r.status]}>{r.status}</span>,
      exportValue: (r) => r.status,
      excelFormat: 'text',
    },
    {
      key: 'loss',
      header: 'Potential GMV Loss',
      align: 'right',
      sortValue: (r) => r.potentialGmvLoss,
      renderCell: (r) => (
        <span className={r.potentialGmvLoss > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}>
          {fmtCurrency(r.potentialGmvLoss)}
        </span>
      ),
      exportValue: (r) => r.potentialGmvLoss,
      excelFormat: 'currency',
    },
    ...(forecast.hasSalesMapped
      ? [
          {
            key: 'overallSales',
            header: 'Overall GMV',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.overallSales,
            renderCell: (r: InventoryForecastRow) => (
              <span className="font-semibold text-slate-900">{fmtCurrency(r.overallSales)}</span>
            ),
            exportValue: (r: InventoryForecastRow) => r.overallSales,
            excelFormat: 'currency' as const,
          },
          ...(view === 'forecastSku'
            ? [
                {
                  key: 'asp',
                  header: 'ASP',
                  align: 'right' as const,
                  sortValue: (r: InventoryForecastRow) => r.asp,
                  renderCell: (r: InventoryForecastRow) =>
                    r.asp !== null ? fmtCurrency(r.asp) : '—',
                  exportValue: (r: InventoryForecastRow) => r.asp,
                  excelFormat: 'currency' as const,
                },
              ]
            : []),
        ]
      : []),
    ...(forecast.hasAdsMapped
      ? [
          {
            key: 'adSpend',
            header: 'Ad Spend',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.adSpend,
            renderCell: (r: InventoryForecastRow) => fmtCurrency(r.adSpend),
            exportValue: (r: InventoryForecastRow) => r.adSpend,
            excelFormat: 'currency' as const,
          },
          {
            key: 'adSales',
            header: 'Ad GMV',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.adSales,
            renderCell: (r: InventoryForecastRow) => fmtCurrency(r.adSales),
            exportValue: (r: InventoryForecastRow) => r.adSales,
            excelFormat: 'currency' as const,
          },
          {
            key: 'adRoas',
            header: 'ROAS',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.adRoas,
            renderCell: (r: InventoryForecastRow) => (
              <span className="font-semibold text-[#1E3A8A]">{fmtDecimal2(r.adRoas)}x</span>
            ),
            exportValue: (r: InventoryForecastRow) => r.adRoas,
            excelFormat: 'decimal2' as const,
          },
          {
            key: 'tacos',
            header: 'TACOS%',
            align: 'right' as const,
            sortValue: (r: InventoryForecastRow) => r.tacos,
            renderCell: (r: InventoryForecastRow) => fmtPct(r.tacos),
            exportValue: (r: InventoryForecastRow) => r.tacos,
            excelFormat: 'pct' as const,
          },
        ]
      : []),
  ];

  const dimCols: TableColumn<InventoryDimensionRow>[] = [
    {
      key: 'name',
      header:
        view === 'facility'
          ? 'Facility'
          : view === 'l1'
          ? 'L1 Category'
          : view === 'l2'
          ? 'L2 Category'
          : 'Storage Type',
      sortValue: (r) => r.name,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-[#1E3A8A]">{r.name}</div>
          {r.subLabel && <div className="text-[11px] text-slate-500">{r.subLabel}</div>}
        </div>
      ),
      exportValue: (r) => r.name,
      excelFormat: 'text',
    },
    {
      key: 'skus',
      header: 'SKUs',
      align: 'right',
      sortValue: (r) => r.skuCount,
      renderCell: (r) => fmtInt(r.skuCount),
      exportValue: (r) => r.skuCount,
      excelFormat: 'int',
    },
    {
      key: 'whQty',
      header: 'Warehouse Qty',
      align: 'right',
      sortValue: (r) => r.warehouseQty,
      renderCell: (r) => fmtInt(r.warehouseQty),
      exportValue: (r) => r.warehouseQty,
      excelFormat: 'int',
    },
    ...(inv.summary.hasDarkstoreData
      ? [
          {
            key: 'dsQty',
            header: 'Darkstore Qty',
            align: 'right' as const,
            sortValue: (r: InventoryDimensionRow) => r.darkstoreQty,
            renderCell: (r: InventoryDimensionRow) => fmtInt(r.darkstoreQty),
            exportValue: (r: InventoryDimensionRow) => r.darkstoreQty,
            excelFormat: 'int' as const,
          },
          {
            key: 'sellable',
            header: 'Sellable Qty',
            align: 'right' as const,
            sortValue: (r: InventoryDimensionRow) => r.sellableQty,
            renderCell: (r: InventoryDimensionRow) => fmtInt(r.sellableQty),
            exportValue: (r: InventoryDimensionRow) => r.sellableQty,
            excelFormat: 'int' as const,
          },
        ]
      : []),
    {
      key: 'openPos',
      header: 'Open POs',
      align: 'right',
      sortValue: (r) => r.openPos,
      renderCell: (r) => fmtInt(r.openPos),
      exportValue: (r) => r.openPos,
      excelFormat: 'int',
    },
    {
      key: 'openPoQty',
      header: 'Open PO Qty',
      align: 'right',
      sortValue: (r) => r.openPoQty,
      renderCell: (r) => fmtInt(r.openPoQty),
      exportValue: (r) => r.openPoQty,
      excelFormat: 'int',
    },
    {
      key: 'avgDoh',
      header: 'Avg DOH (Days)',
      align: 'right',
      sortValue: (r) => r.avgDoh,
      renderCell: (r) => (
        <span
          className={
            r.avgDoh !== null && r.avgDoh <= 5
              ? 'font-semibold text-rose-700'
              : r.avgDoh !== null && r.avgDoh <= 10
              ? 'font-semibold text-amber-700'
              : 'text-slate-800'
          }
        >
          {fmtRank(r.avgDoh)}
        </span>
      ),
      exportValue: (r) => r.avgDoh,
      excelFormat: 'rank1',
    },
    {
      key: 'critical',
      header: 'Critical (<=3d)',
      align: 'right',
      sortValue: (r) => r.criticalCount,
      renderCell: (r) => fmtInt(r.criticalCount),
      exportValue: (r) => r.criticalCount,
      excelFormat: 'int',
    },
    {
      key: 'gmvLoss',
      header: 'Potential GMV Loss',
      align: 'right',
      sortValue: (r) => r.potentialGmvLoss,
      renderCell: (r) => (
        <span className={r.potentialGmvLoss > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}>
          {fmtCurrency(r.potentialGmvLoss)}
        </span>
      ),
      exportValue: (r) => r.potentialGmvLoss,
      excelFormat: 'currency',
    },
  ];

  const atRiskCols: TableColumn<InventoryRow>[] = [
    {
      key: 'sku',
      header: 'Item / Product Name',
      sortValue: (r) => r.SkuDescription,
      renderCell: (r) => (
        <div>
          <div className="font-semibold text-slate-900 max-w-[260px] truncate" title={r.SkuDescription}>
            {r.SkuDescription}
          </div>
          <div className="text-[11px] text-slate-500">
            {r.ProductCategory} · {r.ProductSubType}
          </div>
        </div>
      ),
      exportValue: (r) => r.SkuDescription,
      excelFormat: 'text',
    },
    {
      key: 'skuCode',
      header: 'Item / Product ID',
      sortValue: (r) => r.SkuCode,
      renderCell: (r) => (
        <span className="font-mono text-xs text-slate-600">{r.SkuCode || '—'}</span>
      ),
      exportValue: (r) => r.SkuCode,
      excelFormat: 'text',
    },
    {
      key: 'facility',
      header: 'Facility & City',
      sortValue: (r) => r.FacilityName,
      renderCell: (r) => (
        <div>
          <div className="font-medium text-[#1E3A8A]">{r.FacilityName}</div>
          <div className="text-[11px] text-slate-500">
            {r.NormalizedCity} · {r.Zone}
          </div>
        </div>
      ),
      exportValue: (r) => `${r.FacilityName} (${r.NormalizedCity})`,
      excelFormat: 'text',
    },
    {
      key: 'doh',
      header: 'Days On Hand',
      align: 'right',
      sortValue: (r) => r.DaysOnHand,
      renderCell: (r) => {
        const doh = r.DaysOnHand;
        const cls =
          doh !== null && doh <= 3
            ? 'text-rose-700 font-bold'
            : doh !== null && doh <= 7
            ? 'text-amber-700 font-semibold'
            : 'text-slate-800';
        return <span className={cls}>{doh !== null ? `${doh.toFixed(1)}d` : '—'}</span>;
      },
      exportValue: (r) => r.DaysOnHand,
      excelFormat: 'rank1',
    },
    {
      key: 'loss',
      header: 'Potential GMV Loss',
      align: 'right',
      sortValue: (r) => r.PotentialGmvLoss,
      renderCell: (r) => (
        <span className="font-semibold text-rose-700">{fmtCurrency(r.PotentialGmvLoss)}</span>
      ),
      exportValue: (r) => r.PotentialGmvLoss,
      excelFormat: 'currency',
    },
    {
      key: 'wh',
      header: 'WH Qty',
      align: 'right',
      sortValue: (r) => r.WarehouseQtyAvailable,
      renderCell: (r) => fmtInt(r.WarehouseQtyAvailable),
      exportValue: (r) => r.WarehouseQtyAvailable,
      excelFormat: 'int',
    },
    ...(inv.summary.hasDarkstoreData
      ? [
          {
            key: 'ds',
            header: 'Darkstore Qty',
            align: 'right' as const,
            sortValue: (r: InventoryRow) => r.DarkstoreQtyAvailable,
            renderCell: (r: InventoryRow) => fmtInt(r.DarkstoreQtyAvailable),
            exportValue: (r: InventoryRow) => r.DarkstoreQtyAvailable,
            excelFormat: 'int' as const,
          },
        ]
      : []),
    {
      key: 'openPo',
      header: 'Open PO Qty',
      align: 'right',
      sortValue: (r) => r.OpenPoQuantity,
      renderCell: (r) => `${fmtInt(r.OpenPoQuantity)} (${fmtInt(r.OpenPos)} POs)`,
      exportValue: (r) => r.OpenPoQuantity,
      excelFormat: 'int',
    },
    ...(inv.summary.hasSold30dData
      ? [
          {
            key: 'sold30',
            header: '30d Sold',
            align: 'right' as const,
            sortValue: (r: InventoryRow) => r.Sold30d,
            renderCell: (r: InventoryRow) => fmtInt(r.Sold30d),
            exportValue: (r: InventoryRow) => r.Sold30d,
            excelFormat: 'int' as const,
          },
        ]
      : [
          {
            key: 'bizCat',
            header: 'Category / Storage',
            sortValue: (r: InventoryRow) => r.BusinessCategory,
            renderCell: (r: InventoryRow) => (
              <span className="text-slate-600">
                {r.BusinessCategory} · {r.StorageType}
              </span>
            ),
            exportValue: (r: InventoryRow) => `${r.BusinessCategory} (${r.StorageType})`,
            excelFormat: 'text' as const,
          },
        ]),
  ];

  const activeDimData: InventoryDimensionRow[] =
    view === 'facility'
      ? inv.byFacility
      : view === 'l1'
      ? inv.byL1
      : view === 'l2'
      ? inv.byL2
      : inv.byStorageType;

  const activeDimTitle =
    view === 'facility'
      ? 'Facility'
      : view === 'l1'
      ? 'L1 Category'
      : view === 'l2'
      ? 'L2 Category'
      : 'Storage Type';

  const totalForecastSales30d = forecast.byProduct.reduce((s, r) => s + r.last30dUnits, 0);
  const portfolioDrr = forecast.windowDays > 0 ? totalForecastSales30d / forecast.windowDays : 0;
  const portfolioDoh = portfolioDrr > 0 ? inv.summary.totalSellableQty / portfolioDrr : null;
  const totalReorderUnits = forecast.byProduct.reduce((s, r) => s + r.suggestedReorderQty, 0);

  const handleExportTab = async () => {
    setIsExporting(true);
    try {
      await exportInventoryWorkbook({
        inventoryRows: filteredRows,
        salesRows,
        adRows,
        targetCoverDays,
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1E3A8A]">Inventory Cover &amp; DRR Forecasting</h2>
          <p className="text-xs text-slate-500">
            Velocity source: <span className="font-semibold text-slate-700">{forecast.velocitySource}</span>
            {forecast.windowStartIso && forecast.windowEndIso
              ? ` (${forecast.windowStartIso} to ${forecast.windowEndIso}, ${forecast.windowDays}d)`
              : ''}
            {(forecast.hasSalesMapped || forecast.hasAdsMapped) && (
              <span>
                {' '}
                · Mapped:{' '}
                {[
                  forecast.hasSalesMapped ? 'Overall Sales' : '',
                  forecast.hasAdsMapped ? 'Ad Spend & ROAS' : '',
                ]
                  .filter(Boolean)
                  .join(' & ')}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportTab()}
          disabled={isExporting}
          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting ? 'Exporting...' : 'Export Inventory (.xlsx)'}
        </button>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          <span className="font-semibold text-[#1E3A8A]">Point-in-Time Snapshot</span> · Reference Date:{' '}
          <span className="font-semibold text-slate-800">{forecast.referenceDateIso}</span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-semibold text-slate-500">Zone:</span>
          <button
            type="button"
            onClick={() => setZoneFilter('ALL')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
              zoneFilter === 'ALL'
                ? 'bg-[#1D4ED8] text-white'
                : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0]'
            }`}
          >
            All Zones
          </button>
          {zones.map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoneFilter(z)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                zoneFilter === z
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0]'
              }`}
            >
              {z}
            </button>
          ))}
        </div>
      </div>

      {/* Aligned Inventory KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Unique SKUs',
            val: fmtInt(inv.summary.totalSkuCount),
            sub: `${fmtInt(inv.summary.totalFacilityCount)} facilities`,
          },
          {
            label: 'Total Inventory',
            val: fmtInt(inv.summary.totalSellableQty),
            sub: inv.summary.hasDarkstoreData
              ? `WH ${fmtInt(inv.summary.totalWarehouseQty)} · DS ${fmtInt(inv.summary.totalDarkstoreQty)}`
              : `Open PO Qty: ${fmtInt(inv.summary.totalOpenPoQty)}`,
          },
          {
            label: `Last ${forecast.windowDays}d Sales`,
            val: fmtInt(totalForecastSales30d),
            sub: `${forecast.velocitySource}`,
          },
          {
            label: 'Blended DRR',
            val: `${fmtDecimal2(portfolioDrr)}/d`,
            sub:
              portfolioDoh !== null
                ? `Forecast DOH: ${fmtRank(portfolioDoh)}d`
                : `Portal DOH: ${fmtRank(inv.summary.avgDaysOnHand)}d`,
          },
          {
            label: `Reorder Qty (${targetCoverDays}d)`,
            val: fmtInt(totalReorderUnits),
            sub: `${fmtInt(inv.summary.totalOpenPos)} open POs`,
          },
          {
            label: 'Potential GMV Loss',
            val: fmtCurrency(inv.summary.totalPotentialGmvLoss),
            sub: `${fmtInt(inv.summary.criticalDohCount)} critical <= 3d`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white border border-[#E2E8F0] rounded-lg px-4 py-3 flex flex-col justify-start gap-1.5 min-h-[92px]"
          >
            <div className="h-4 flex items-center text-xs font-semibold text-slate-500 truncate">
              {card.label}
            </div>
            <div className="text-lg font-bold text-[#1E3A8A] tabular-nums tracking-tight leading-snug">
              {card.val}
            </div>
            <div className="mt-auto min-h-[16px] text-[11px] text-slate-500 tabular-nums truncate leading-4">
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PieChartCard
          title="Potential GMV Loss by Zone"
          subtitle="Stockout revenue exposure across regional hubs"
          slices={inv.byZone.map((z) => ({ label: z.name, value: z.potentialGmvLoss }))}
        />
        <PieChartCard
          title="Warehouse Stock Distribution by Zone"
          subtitle="Available inventory units across regional hubs"
          slices={inv.byZone.map((z) => ({ label: z.name, value: z.sellableQty }))}
          valueFormat="int"
        />
      </div>

      {/* Unified Non-Redundant View Switcher + Target Cover Selector */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'forecastSku', label: 'Product / SKU' },
              { id: 'forecastCategory', label: 'Product Category' },
              { id: 'forecastSubType', label: 'Product Type' },
              { id: 'forecastCity', label: 'By City' },
              { id: 'forecastZone', label: 'By Zone' },
              { id: 'atRisk', label: `At-Risk Lines (${inv.atRiskSkus.length})` },
              { id: 'facility', label: 'By Facility' },
              { id: 'l1', label: 'By L1' },
              { id: 'l2', label: 'By L2' },
              { id: 'storage', label: 'Storage' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === tab.id
                  ? 'bg-[#1D4ED8] text-white shadow-xs'
                  : 'bg-blue-50/60 text-[#1E3A8A] border border-blue-200/70 hover:bg-blue-100/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isUnifiedForecastView && (
          <div className="flex items-center gap-1.5 shrink-0 px-1">
            <span className="text-[11px] font-semibold text-slate-500">Target Cover:</span>
            {[15, 30, 45, 60].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setTargetCoverDays(d)}
                className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                  targetCoverDays === d
                    ? 'bg-[#1E3A8A] text-white'
                    : 'bg-[#F8FAFC] text-slate-600 border border-[#E2E8F0]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        )}
      </div>

      {isUnifiedForecastView && forecast.velocitySource === 'Ad Orders' && (
        <div className="px-4 py-2 bg-sky-50/70 border border-sky-200 rounded-lg text-xs text-slate-700">
          DRR &amp; Stockout Date currently use <span className="font-semibold text-[#1E3A8A]">Ad Orders ({forecast.windowDays}d)</span> because no Overall Sales report is uploaded. Upload your Overall Sales `.xlsx` above for full Organic + Ad DRR forecasting.
        </div>
      )}

      {isUnifiedForecastView ? (
        <DataTable
          title={`Inventory Cover & Forecasting — ${forecastEntityLabel}`}
          subtitle={`Last ${forecast.windowDays}d velocity (${forecast.velocitySource}), DRR, Total Inv, Open POs, DOH, Est. Stockout Date (${forecast.referenceDateIso}), Reorder (${targetCoverDays}d)${
            forecast.hasSalesMapped || forecast.hasAdsMapped ? ' + Logical Cross-Report Sales & Ads' : ''
          }`}
          data={activeForecastData}
          columns={forecastCols}
          searchPlaceholder={`Search ${forecastEntityLabel.toLowerCase()}...`}
          searchFilter={(r, q) =>
            r.name.toLowerCase().includes(q) ||
            (r.skuCode || '').toLowerCase().includes(q) ||
            (r.subLabel || '').toLowerCase().includes(q)
          }
          defaultSortKey="sales30d"
          exportFileName={`Instamart_Inventory_${view}`}
        />
      ) : view === 'atRisk' ? (
        <DataTable
          title="At-Risk SKU-Facility Lines (DOH <= 7d or Potential GMV Loss > 0)"
          subtitle="Prioritized by Potential GMV Loss so replenishment teams can expedite Open POs"
          data={inv.atRiskSkus}
          columns={atRiskCols}
          searchPlaceholder="Search SKU, product type, or facility..."
          searchFilter={(r, q) =>
            r.SkuDescription.toLowerCase().includes(q) ||
            r.SkuCode.toLowerCase().includes(q) ||
            r.ProductCategory.toLowerCase().includes(q) ||
            r.ProductSubType.toLowerCase().includes(q) ||
            r.FacilityName.toLowerCase().includes(q) ||
            r.NormalizedCity.toLowerCase().includes(q)
          }
          defaultSortKey="loss"
          exportFileName="Instamart_AtRisk_Inventory"
        />
      ) : (
        <DataTable
          title={`Inventory Cover Breakdown — ${activeDimTitle}`}
          subtitle={
            view === 'facility'
              ? 'Warehouse facility stock, Open POs, Avg DOH, and Potential GMV Loss (Sales/Ads are omitted as darkstore-city backtracking differs from warehouse facilities)'
              : 'Stock, Open POs, Avg DOH, and Potential GMV Loss breakdown'
          }
          data={activeDimData}
          columns={dimCols}
          searchPlaceholder="Search..."
          searchFilter={(r, q) =>
            r.name.toLowerCase().includes(q) ||
            (r.skuCode || '').toLowerCase().includes(q) ||
            (r.subLabel || '').toLowerCase().includes(q)
          }
          defaultSortKey="gmvLoss"
          exportFileName={`Instamart_Inventory_${view}`}
        />
      )}
    </div>
  );
};
