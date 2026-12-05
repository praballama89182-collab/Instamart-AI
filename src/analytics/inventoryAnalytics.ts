import type {
  InventoryDimensionRow,
  InventoryRow,
  InventorySummaryMetrics,
} from '@/src/types/instamart';

export interface InventoryAnalyticsResult {
  summary: InventorySummaryMetrics;
  byProductCategory: InventoryDimensionRow[];
  byProductSubType: InventoryDimensionRow[];
  byProduct: InventoryDimensionRow[];
  byZone: InventoryDimensionRow[];
  byCity: InventoryDimensionRow[];
  byL1: InventoryDimensionRow[];
  byL2: InventoryDimensionRow[];
  byStorageType: InventoryDimensionRow[];
  byFacility: InventoryDimensionRow[];
  atRiskSkus: InventoryRow[];
}

function aggregateDimension(
  rows: InventoryRow[],
  keyFn: (r: InventoryRow) => string,
  subLabelFn?: (r: InventoryRow) => string
): InventoryDimensionRow[] {
  const map = new Map<string, InventoryRow[]>();
  for (const r of rows) {
    const k = keyFn(r) || 'Unspecified';
    const arr = map.get(k);
    if (arr) arr.push(r);
    else map.set(k, [r]);
  }

  const out: InventoryDimensionRow[] = [];
  for (const [name, list] of map.entries()) {
    const skus = new Set<string>();
    let warehouseQty = 0;
    let darkstoreQty = 0;
    let sellableQty = 0;
    let openPos = 0;
    let openPoQty = 0;
    let potentialGmvLoss = 0;
    let dohSum = 0;
    let dohCount = 0;
    let criticalCount = 0;
    let sold30d = 0;

    for (const item of list) {
      skus.add(item.SkuCode);
      warehouseQty += item.WarehouseQtyAvailable;
      darkstoreQty += item.DarkstoreQtyAvailable;
      sellableQty += item.SellableQty;
      openPos += item.OpenPos;
      openPoQty += item.OpenPoQuantity;
      potentialGmvLoss += item.PotentialGmvLoss;
      sold30d += item.Sold30d;
      if (item.DaysOnHand !== null) {
        dohSum += item.DaysOnHand;
        dohCount += 1;
        if (item.DaysOnHand <= 3) criticalCount += 1;
      }
    }

    const skuList = Array.from(skus).filter(Boolean);
    out.push({
      name,
      skuCode: skuList.length === 1 ? skuList[0] : skuList.slice(0, 3).join(', '),
      subLabel: subLabelFn ? subLabelFn(list[0]) : undefined,
      rowCount: list.length,
      skuCount: skus.size,
      warehouseQty,
      darkstoreQty,
      sellableQty,
      openPos,
      openPoQty,
      potentialGmvLoss,
      avgDoh: dohCount > 0 ? dohSum / dohCount : null,
      criticalCount,
      sold30d,
    });
  }

  return out.sort((a, b) => b.potentialGmvLoss - a.potentialGmvLoss || b.sellableQty - a.sellableQty);
}

export function computeInventoryAnalytics(rows: InventoryRow[]): InventoryAnalyticsResult {
  const uniqueSkus = new Set<string>();
  const uniqueFacilities = new Set<string>();
  let totalWarehouseQty = 0;
  let totalDarkstoreQty = 0;
  let totalSellableQty = 0;
  let totalOpenPos = 0;
  let totalOpenPoQty = 0;
  let totalPotentialGmvLoss = 0;
  let dohSum = 0;
  let dohCount = 0;
  let criticalDohCount = 0;
  let lowDohSkuFacilityCount = 0;
  let healthyDohCount = 0;
  let overstockCount = 0;
  let totalSold7d = 0;
  let totalSold15d = 0;
  let totalSold30d = 0;

  for (const r of rows) {
    uniqueSkus.add(r.SkuCode);
    uniqueFacilities.add(r.FacilityName);
    totalWarehouseQty += r.WarehouseQtyAvailable;
    totalDarkstoreQty += r.DarkstoreQtyAvailable;
    totalSellableQty += r.SellableQty;
    totalOpenPos += r.OpenPos;
    totalOpenPoQty += r.OpenPoQuantity;
    totalPotentialGmvLoss += r.PotentialGmvLoss;
    totalSold7d += r.Sold7d;
    totalSold15d += r.Sold15d;
    totalSold30d += r.Sold30d;

    if (r.DaysOnHand !== null) {
      dohSum += r.DaysOnHand;
      dohCount += 1;
      if (r.DaysOnHand <= 3) {
        criticalDohCount += 1;
      }
      if (r.DaysOnHand <= 7) {
        lowDohSkuFacilityCount += 1;
      } else if (r.DaysOnHand <= 45) {
        healthyDohCount += 1;
      } else {
        overstockCount += 1;
      }
    }
  }

  const atRiskSkus = [...rows]
    .filter((r) => r.PotentialGmvLoss > 0 || (r.DaysOnHand !== null && r.DaysOnHand <= 7))
    .sort((a, b) => b.PotentialGmvLoss - a.PotentialGmvLoss || (a.DaysOnHand ?? 999) - (b.DaysOnHand ?? 999));

  return {
    summary: {
      totalSkuCount: uniqueSkus.size,
      totalFacilityCount: uniqueFacilities.size,
      totalWarehouseQty,
      totalDarkstoreQty,
      totalSellableQty,
      totalOpenPos,
      totalOpenPoQty,
      totalPotentialGmvLoss,
      avgDaysOnHand: dohCount > 0 ? dohSum / dohCount : null,
      lowDohSkuFacilityCount,
      criticalDohCount,
      healthyDohCount,
      overstockCount,
      totalSold7d,
      totalSold15d,
      totalSold30d,
      hasDarkstoreData: totalDarkstoreQty > 0,
      hasSold30dData: totalSold30d > 0,
    },
    byProductCategory: aggregateDimension(rows, (r) => r.ProductCategory),
    byProductSubType: aggregateDimension(rows, (r) => r.ProductSubType, (r) => r.ProductCategory),
    byProduct: aggregateDimension(
      rows,
      (r) => r.SkuDescription,
      (r) => `${r.SkuCode} · ${r.ProductCategory} · ${r.ProductSubType}`
    ),
    byZone: aggregateDimension(rows, (r) => r.Zone),
    byCity: aggregateDimension(rows, (r) => r.NormalizedCity, (r) => `${r.State} · ${r.Zone}`),
    byL1: aggregateDimension(rows, (r) => r.L1),
    byL2: aggregateDimension(rows, (r) => r.L2, (r) => r.L1),
    byStorageType: aggregateDimension(rows, (r) => r.StorageType),
    byFacility: aggregateDimension(rows, (r) => r.FacilityName, (r) => `${r.NormalizedCity} · ${r.Zone}`),
    atRiskSkus,
  };
}
