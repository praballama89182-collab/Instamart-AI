import type {
  AdRow,
  InventoryForecastResult,
  InventoryForecastRow,
  InventoryForecastStatus,
  InventoryRow,
  SalesRow,
} from '@/src/types/instamart';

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

function buildForecastRows(params: {
  invRows: InventoryRow[];
  keyFn: (r: InventoryRow) => string;
  nameFn: (r: InventoryRow) => string;
  subLabelFn?: (r: InventoryRow) => string;
  velocityMap: Map<string, VelocityBucket>;
  useInvSold30d: boolean;
  windowDays: number;
  referenceDateIso: string;
  targetCoverDays: number;
}): InventoryForecastRow[] {
  const {
    invRows,
    keyFn,
    nameFn,
    subLabelFn,
    velocityMap,
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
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

  const rows: InventoryForecastRow[] = [];
  for (const key of allKeys) {
    const invB = invBuckets.get(key);
    const velB = velocityMap.get(key);

    const name = invB?.name || velB?.displayName || 'Unspecified';
    const subLabel = invB?.subLabel || velB?.subLabel;
    const warehouseQty = invB?.warehouseQty || 0;
    const darkstoreQty = invB?.darkstoreQty || 0;
    const totalInv = invB?.totalInv || 0;
    const openPos = invB?.openPos || 0;
    const openPoQty = invB?.openPoQty || 0;
    const totalWithPo = totalInv + openPoQty;
    const potentialGmvLoss = invB?.potentialGmvLoss || 0;

    const last30dUnits = useInvSold30d ? invB?.sold30dInv || 0 : velB?.units || 0;
    const last30dGmv = velB?.gmv || 0;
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
        : velB?.skuCode || '';

    rows.push({
      key,
      name,
      skuCode,
      subLabel,
      skuCount: invB ? invB.skus.size : 1,
      facilityCount: invB ? invB.facilities.size : 0,
      last30dUnits,
      last30dGmv,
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

  const velProd = new Map<string, VelocityBucket>();
  const velCat = new Map<string, VelocityBucket>();
  const velSub = new Map<string, VelocityBucket>();
  const velCity = new Map<string, VelocityBucket>();

  const accumulateVel = (
    map: Map<string, VelocityBucket>,
    key: string,
    units: number,
    gmv: number,
    displayName: string,
    subLabel?: string,
    skuCode?: string
  ) => {
    const norm = key.trim().toLowerCase() || 'unspecified';
    const existing = map.get(norm);
    if (existing) {
      existing.units += units;
      existing.gmv += gmv;
      if (!existing.skuCode && skuCode) existing.skuCode = skuCode;
    } else {
      map.set(norm, { units, gmv, displayName, skuCode, subLabel });
    }
  };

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
      const prodKey = s.SkuCode ? s.SkuCode : s.ProductName;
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
      accumulateVel(velCity, s.City, s._qty, s._gross_amt, s.City);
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

    // Build product SKU map from inventory so Ad rows without SKU_CODE still join by canonical ProductName
    const invNameToSku = new Map<string, string>();
    for (const inv of inventoryRows) {
      const clean = inv.SkuDescription.replace(/\s+\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)$/i, '').trim().toLowerCase();
      if (clean) invNameToSku.set(clean, inv.SkuCode);
      invNameToSku.set(inv.SkuDescription.trim().toLowerCase(), inv.SkuCode);
    }

    for (const r of adRows) {
      if (r.Date < windowStartIso || r.Date > windowEndIso) continue;
      const resolvedSku =
        r.SKU_CODE ||
        invNameToSku.get(r.PRODUCT_NAME.trim().toLowerCase()) ||
        r.PRODUCT_NAME;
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
      accumulateVel(velCity, r.CITY, r._orders, r._sales, r.CITY);
    }
  }

  const useInvSold30d = velocitySource === 'Inventory 30d';

  const byProduct = buildForecastRows({
    invRows: inventoryRows,
    keyFn: (r) => r.SkuCode || r.SkuDescription,
    nameFn: (r) => r.SkuDescription,
    subLabelFn: (r) => `${r.SkuCode} · ${r.ProductCategory} · ${r.ProductSubType}`,
    velocityMap: velProd,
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
    useInvSold30d,
    windowDays,
    referenceDateIso,
    targetCoverDays,
  });

  return {
    velocitySource,
    windowDays,
    windowStartIso,
    windowEndIso,
    referenceDateIso,
    hasDarkstoreData,
    byProduct,
    byProductCategory,
    byProductSubType,
    byCity,
  };
}
