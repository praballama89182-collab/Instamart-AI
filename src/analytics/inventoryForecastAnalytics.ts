import type {
  AdRow,
  InventoryForecastResult,
  InventoryForecastRow,
  InventoryForecastStatus,
  InventoryRow,
  SalesRow,
} from '@/src/types/instamart';
import { resolveCityStateZone } from '@/src/utils/cityZoneMapper';
import { normalizeProductMatchKey } from '@/src/utils/parsers';

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function addDaysUtc(isoDate: string, days: number): { iso: string; label: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const ts = Date.UTC(y, m - 1, d) + days * 86400000;
  const dt = new Date(ts);
  const yy = dt.getUTCFullYear();
  const mm = dt.getUTCMonth() + 1;
  const dd = dt.getUTCDate();
  const iso = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const label = `${String(dd).padStart(2, '0')} ${MONTH_ABBR[mm - 1]} ${yy}`;
  return { iso, label };
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const sTs = Date.UTC(sy, sm - 1, sd);
  const eTs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((eTs - sTs) / 86400000) + 1);
}

function classifyStatus(totalInv: number, dohDays: number | null, drr: number): InventoryForecastStatus {
  if (totalInv <= 0) return 'Out of Stock';
  if (drr <= 0 && dohDays === null) return 'No Velocity';
  if (dohDays === null) return 'No Velocity';
  if (dohDays <= 7) return 'Critical (<=7d)';
  if (dohDays <= 15) return 'Reorder Soon (8-15d)';
  if (dohDays <= 45) return 'Healthy (16-45d)';
  return 'Overstock (>45d)';
}

interface InvBucket {
  key: string;
  name: string;
  subLabel?: string;
  skus: Set<string>;
  facilities: Set<string>;
  warehouseQty: number;
  darkstoreQty: number;
  totalInv: number;
  openPos: number;
  openPoQty: number;
  potentialGmvLoss: number;
  sold30dInv: number;
  dohSum: number;
  dohCount: number;
}

interface VelocityBucket {
  units: number;
  gmv: number;
  displayName?: string;
  skuCode?: string;
  subLabel?: string;
}

interface AdPerfBucket {
  adSpend: number;
  adSales: number;
  adOrders: number;
  displayName?: string;
  skuCode?: string;
  subLabel?: string;
}

function accumulateVel(
  map: Map<string, VelocityBucket>,
  key: string,
  units: number,
  gmv: number,
  displayName: string,
  subLabel?: string,
  skuCode?: string
): void {
  const norm = key.trim().toLowerCase() || 'unspecified';
  const existing = map.get(norm);
  if (existing) {
    existing.units += units;
    existing.gmv += gmv;
    if (!existing.skuCode && skuCode) existing.skuCode = skuCode;
  } else {
    map.set(norm, { units, gmv, displayName, skuCode, subLabel });
  }
}

function accumulateAd(
  map: Map<string, AdPerfBucket>,
  key: string,
  adSpend: number,
  adSales: number,
  adOrders: number,
  displayName: string,
  subLabel?: string,
  skuCode?: string
): void {
  const norm = key.trim().toLowerCase() || 'unspecified';
  const existing = map.get(norm);
  if (existing) {
    existing.adSpend += adSpend;
    existing.adSales += adSales;
    existing.adOrders += adOrders;
    if (!existing.skuCode && skuCode) existing.skuCode = skuCode;
  } else {
    map.set(norm, { adSpend, adSales, adOrders, displayName, skuCode, subLabel });
  }
}

function buildForecastRows(params: {
  invRows: InventoryRow[];
  keyFn: (r: InventoryRow) => string;
  nameFn: (r: InventoryRow) => string;
  subLabelFn?: (r: InventoryRow) => string;
  velocityMap: Map<string, VelocityBucket>;
  adMap: Map<string, AdPerfBucket>;
  useInvSold30d: boolean;
  windowDays: number;
  referenceDateIso: string;
  targetCoverDays: number;
  includeAdOnlyKeys?: boolean;
}): InventoryForecastRow[] {
  const {
    invRows,
    keyFn,
    nameFn,
    subLabelFn,
    velocityMap,
    adMap,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
    includeAdOnlyKeys = true,
  } = params;

  const invBuckets = new Map<string, InvBucket>();
  for (const r of invRows) {
    const key = keyFn(r).trim().toLowerCase() || 'unspecified';
    let b = invBuckets.get(key);
    if (!b) {
      b = {
        key,
        name: nameFn(r).trim() || 'Unspecified',
        subLabel: subLabelFn ? subLabelFn(r) : undefined,
        skus: new Set<string>(),
        facilities: new Set<string>(),
        warehouseQty: 0,
        darkstoreQty: 0,
        totalInv: 0,
        openPos: 0,
        openPoQty: 0,
        potentialGmvLoss: 0,
        sold30dInv: 0,
        dohSum: 0,
        dohCount: 0,
      };
      invBuckets.set(key, b);
    }
    b.skus.add(r.SkuCode);
    b.facilities.add(r.FacilityName);
    b.warehouseQty += r.WarehouseQtyAvailable;
    b.darkstoreQty += r.DarkstoreQtyAvailable;
    b.totalInv += r.SellableQty;
    b.openPos += r.OpenPos;
    b.openPoQty += r.OpenPoQuantity;
    b.potentialGmvLoss += r.PotentialGmvLoss;
    b.sold30dInv += r.Sold30d;
    if (r.DaysOnHand !== null) {
      b.dohSum += r.DaysOnHand;
      b.dohCount += 1;
    }
  }

  const allKeys = new Set<string>(invBuckets.keys());
  for (const vk of velocityMap.keys()) {
    allKeys.add(vk);
  }
  if (includeAdOnlyKeys) {
    for (const ak of adMap.keys()) {
      allKeys.add(ak);
    }
  }

  const rows: InventoryForecastRow[] = [];
  for (const key of allKeys) {
    const invB = invBuckets.get(key);
    const velB = velocityMap.get(key);
    const adB = adMap.get(key);

    const name = invB?.name || velB?.displayName || adB?.displayName || 'Unspecified';
    const subLabel = invB?.subLabel || velB?.subLabel || adB?.subLabel;
    const warehouseQty = invB?.warehouseQty || 0;
    const darkstoreQty = invB?.darkstoreQty || 0;
    const totalInv = invB?.totalInv || 0;
    const openPos = invB?.openPos || 0;
    const openPoQty = invB?.openPoQty || 0;
    const totalWithPo = totalInv + openPoQty;
    const potentialGmvLoss = invB?.potentialGmvLoss || 0;

    const last30dUnits = useInvSold30d ? invB?.sold30dInv || 0 : velB?.units || 0;
    const last30dGmv = velB?.gmv || 0;
    const overallSales = last30dGmv;
    const adSpend = adB?.adSpend || 0;
    const adSales = adB?.adSales || 0;
    const adRoas = adSpend > 0 ? adSales / adSpend : 0;
    const effectiveSalesForTacos = overallSales > 0 ? overallSales : adSales;
    const tacos = effectiveSalesForTacos > 0 && adSpend > 0 ? (adSpend / effectiveSalesForTacos) * 100 : 0;
    const asp = last30dUnits > 0 && last30dGmv > 0 ? last30dGmv / last30dUnits : null;

    const drr = windowDays > 0 && last30dUnits > 0 ? last30dUnits / windowDays : 0;

    const portalAvgDoh = invB && invB.dohCount > 0 ? invB.dohSum / invB.dohCount : null;
    let dohDays: number | null = null;
    let dohSource: 'DRR' | 'Portal' | 'None' = 'None';
    if (drr > 0) {
      dohDays = totalInv / drr;
      dohSource = 'DRR';
    } else if (portalAvgDoh !== null) {
      dohDays = portalAvgDoh;
      dohSource = 'Portal';
    }

    const dohWithPoDays = drr > 0 ? totalWithPo / drr : null;

    let stockoutDateIso: string | null = null;
    let stockoutDateLabel = '—';
    if (totalInv <= 0) {
      stockoutDateIso = referenceDateIso;
      stockoutDateLabel = 'Out of Stock';
    } else if (dohDays !== null && drr > 0) {
      const cappedDays = Math.min(3650, Math.floor(dohDays));
      const dt = addDaysUtc(referenceDateIso, cappedDays);
      stockoutDateIso = dt.iso;
      stockoutDateLabel = dohDays > 3650 ? '> 10 yrs' : dt.label;
    }

    const suggestedReorderQty =
      drr > 0 ? Math.max(0, Math.ceil(drr * targetCoverDays - totalWithPo)) : 0;

    const invSkus = invB ? Array.from(invB.skus).filter(Boolean) : [];
    const skuCode =
      invSkus.length > 0
        ? invSkus.slice(0, 3).join(', ')
        : velB?.skuCode || adB?.skuCode || '';

    rows.push({
      key,
      name,
      skuCode,
      subLabel,
      skuCount: invB ? invB.skus.size : skuCode ? 1 : 0,
      facilityCount: invB ? invB.facilities.size : 0,
      last30dUnits,
      last30dGmv,
      overallSales,
      adSpend,
      adSales,
      adRoas,
      tacos,
      asp,
      drr,
      warehouseQty,
      darkstoreQty,
      totalInv,
      openPos,
      openPoQty,
      totalWithPo,
      dohDays,
      dohSource,
      dohWithPoDays,
      stockoutDateIso,
      stockoutDateLabel,
      suggestedReorderQty,
      potentialGmvLoss,
      status: classifyStatus(totalInv, dohDays, drr),
    });
  }

  return rows.sort(
    (a, b) =>
      b.overallSales - a.overallSales ||
      b.last30dUnits - a.last30dUnits ||
      b.potentialGmvLoss - a.potentialGmvLoss ||
      b.totalInv - a.totalInv
  );
}

export function computeInventoryForecasting(params: {
  inventoryRows: InventoryRow[];
  salesRows?: SalesRow[];
  adRows?: AdRow[];
  targetCoverDays?: number;
}): InventoryForecastResult {
  const { inventoryRows, salesRows = [], adRows = [], targetCoverDays = 30 } = params;

  const hasDarkstoreData = inventoryRows.some((r) => r.DarkstoreQtyAvailable > 0);
  const hasInvSold30d = inventoryRows.some((r) => r.Sold30d > 0);

  let velocitySource: InventoryForecastResult['velocitySource'] = 'None';
  let windowStartIso: string | null = null;
  let windowEndIso: string | null = null;
  let windowDays = 30;
  let referenceDateIso = new Date().toISOString().slice(0, 10);

  // Build product SKU lookup from inventory + sales so Ad rows without SKU_CODE join cleanly to Inventory SKU keys
  const nameToSku = new Map<string, string>();
  for (const inv of inventoryRows) {
    const clean = normalizeProductMatchKey(inv.SkuDescription);
    if (clean) nameToSku.set(clean, inv.SkuCode);
    nameToSku.set(inv.SkuDescription.trim().toLowerCase(), inv.SkuCode);
  }
  for (const s of salesRows) {
    if (!s.SkuCode) continue;
    const clean = normalizeProductMatchKey(s.ProductName);
    if (clean && !nameToSku.has(clean)) nameToSku.set(clean, s.SkuCode);
    const raw = s.ProductName.trim().toLowerCase();
    if (raw && !nameToSku.has(raw)) nameToSku.set(raw, s.SkuCode);
  }

  const velProd = new Map<string, VelocityBucket>();
  const velCat = new Map<string, VelocityBucket>();
  const velSub = new Map<string, VelocityBucket>();
  const velCity = new Map<string, VelocityBucket>();
  const velZone = new Map<string, VelocityBucket>();

  const adProd = new Map<string, AdPerfBucket>();
  const adCat = new Map<string, AdPerfBucket>();
  const adSub = new Map<string, AdPerfBucket>();
  const adCity = new Map<string, AdPerfBucket>();
  const adZone = new Map<string, AdPerfBucket>();

  if (salesRows.length > 0) {
    velocitySource = 'Overall Sales';
    const dates = salesRows.map((s) => s.Date_str).filter(Boolean).sort();
    const maxDate = dates[dates.length - 1];
    const minDate = dates[0];
    const startCutoff = addDaysUtc(maxDate, -29).iso;
    windowStartIso = minDate > startCutoff ? minDate : startCutoff;
    windowEndIso = maxDate;
    referenceDateIso = maxDate;
    windowDays = diffDaysInclusive(windowStartIso, windowEndIso);

    for (const s of salesRows) {
      if (s.Date_str < windowStartIso || s.Date_str > windowEndIso) continue;
      const prodKey = s.SkuCode || nameToSku.get(normalizeProductMatchKey(s.ProductName)) || s.ProductName;
      const zone = resolveCityStateZone(s.City, '').zone;
      accumulateVel(
        velProd,
        prodKey,
        s._qty,
        s._gross_amt,
        s.ProductName,
        `${s.SkuCode ? `${s.SkuCode} · ` : ''}${s.ProductCategory} · ${s.ProductSubType}`,
        s.SkuCode
      );
      accumulateVel(velCat, s.ProductCategory, s._qty, s._gross_amt, s.ProductCategory);
      accumulateVel(velSub, s.ProductSubType, s._qty, s._gross_amt, s.ProductSubType, s.ProductCategory);
      accumulateVel(velCity, s.City, s._qty, s._gross_amt, s.City, zone);
      accumulateVel(velZone, zone, s._qty, s._gross_amt, zone);
    }
  } else if (hasInvSold30d) {
    velocitySource = 'Inventory 30d';
    windowDays = 30;
  } else if (adRows.length > 0) {
    velocitySource = 'Ad Orders';
    const dates = adRows.map((r) => r.Date).filter(Boolean).sort();
    const maxDate = dates[dates.length - 1];
    const minDate = dates[0];
    const startCutoff = addDaysUtc(maxDate, -29).iso;
    windowStartIso = minDate > startCutoff ? minDate : startCutoff;
    windowEndIso = maxDate;
    referenceDateIso = maxDate;
    windowDays = diffDaysInclusive(windowStartIso, windowEndIso);
  }

  // Always map Ads metrics logically onto SKU, Category, Product Type, City, and Zone within the window
  if (adRows.length > 0) {
    let adStart = windowStartIso;
    let adEnd = windowEndIso;
    if (!adStart || !adEnd) {
      const adDates = adRows.map((r) => r.Date).filter(Boolean).sort();
      if (adDates.length > 0) {
        adEnd = adDates[adDates.length - 1];
        const minAd = adDates[0];
        const cut = addDaysUtc(adEnd, -29).iso;
        adStart = minAd > cut ? minAd : cut;
      }
    }

    for (const r of adRows) {
      if (adStart && adEnd && (r.Date < adStart || r.Date > adEnd)) continue;
      const resolvedSku =
        r.SKU_CODE ||
        nameToSku.get(normalizeProductMatchKey(r.PRODUCT_NAME)) ||
        nameToSku.get(r.PRODUCT_NAME.trim().toLowerCase()) ||
        r.PRODUCT_NAME;
      const zone = resolveCityStateZone(r.CITY, '').zone;

      if (velocitySource === 'Ad Orders') {
        accumulateVel(
          velProd,
          resolvedSku,
          r._orders,
          r._sales,
          r.PRODUCT_NAME,
          `${resolvedSku !== r.PRODUCT_NAME ? `${resolvedSku} · ` : ''}${r.PRODUCT_CATEGORY} · ${r.PRODUCT_SUBTYPE}`,
          resolvedSku !== r.PRODUCT_NAME ? resolvedSku : undefined
        );
        accumulateVel(velCat, r.PRODUCT_CATEGORY, r._orders, r._sales, r.PRODUCT_CATEGORY);
        accumulateVel(velSub, r.PRODUCT_SUBTYPE, r._orders, r._sales, r.PRODUCT_SUBTYPE, r.PRODUCT_CATEGORY);
        accumulateVel(velCity, r.CITY, r._orders, r._sales, r.CITY, zone);
        accumulateVel(velZone, zone, r._orders, r._sales, zone);
      }

      accumulateAd(
        adProd,
        resolvedSku,
        r._budget_consumed,
        r._sales,
        r._orders,
        r.PRODUCT_NAME,
        `${resolvedSku !== r.PRODUCT_NAME ? `${resolvedSku} · ` : ''}${r.PRODUCT_CATEGORY} · ${r.PRODUCT_SUBTYPE}`,
        resolvedSku !== r.PRODUCT_NAME ? resolvedSku : undefined
      );
      accumulateAd(adCat, r.PRODUCT_CATEGORY, r._budget_consumed, r._sales, r._orders, r.PRODUCT_CATEGORY);
      accumulateAd(adSub, r.PRODUCT_SUBTYPE, r._budget_consumed, r._sales, r._orders, r.PRODUCT_SUBTYPE, r.PRODUCT_CATEGORY);
      accumulateAd(adCity, r.CITY, r._budget_consumed, r._sales, r._orders, r.CITY, zone);
      accumulateAd(adZone, zone, r._budget_consumed, r._sales, r._orders, zone);
    }
  }

  const useInvSold30d = velocitySource === 'Inventory 30d';

  const byProduct = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.SkuCode || r.SkuDescription,
    nameFn: (r) => r.SkuDescription,
    subLabelFn: (r) => `${r.SkuCode} · ${r.ProductCategory} · ${r.ProductSubType}`,
    velocityMap: velProd,
    adMap: adProd,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  const byProductCategory = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.ProductCategory,
    nameFn: (r) => r.ProductCategory,
    velocityMap: velCat,
    adMap: adCat,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  const byProductSubType = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.ProductSubType,
    nameFn: (r) => r.ProductSubType,
    subLabelFn: (r) => r.ProductCategory,
    velocityMap: velSub,
    adMap: adSub,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  const byCity = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.NormalizedCity,
    nameFn: (r) => r.NormalizedCity,
    subLabelFn: (r) => `${r.State} · ${r.Zone}`,
    velocityMap: velCity,
    adMap: adCity,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  const byZone = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.Zone,
    nameFn: (r) => r.Zone,
    velocityMap: velZone,
    adMap: adZone,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  return {
    velocitySource,
    hasSalesMapped: salesRows.length > 0,
    hasAdsMapped: adRows.length > 0,
    windowDays,
    windowStartIso,
    windowEndIso,
    referenceDateIso,
    hasDarkstoreData,
    byProduct,
    byProductCategory,
    byProductSubType,
    byCity,
    byZone,
  };
}
