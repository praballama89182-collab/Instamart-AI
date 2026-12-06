export type AttributionMode = 'total' | '7d' | '14d';

export type DashboardTabId =
  | 'overview'
  | 'product'
  | 'insights'
  | 'mom'
  | 'trends'
  | 'inventory'
  | 'growth';

export type UppercaseMonth =
  | 'JANUARY'
  | 'FEBRUARY'
  | 'MARCH'
  | 'APRIL'
  | 'MAY'
  | 'JUNE'
  | 'JULY'
  | 'AUGUST'
  | 'SEPTEMBER'
  | 'OCTOBER'
  | 'NOVEMBER'
  | 'DECEMBER';

export interface AdRow {
  sourceFile: string;
  TAB_NAME: string;
  METRICS_DATE_RAW: string;
  Date: string; // YYYY-MM-DD
  _date_dt: number; // timestamp ms (UTC midnight)
  Year: number;
  MonthNum: number; // 1-12
  YearMonth: string; // YYYY-MM
  Month: UppercaseMonth;
  Day: number; // 1-31
  CAMPAIGN_START_DATE?: string;
  CAMPAIGN_END_DATE?: string;
  GOAL: string;
  BUDGET_TYPE: string;
  TARGETING: string;
  BID_BOOSTER_CATEGORY: string;
  BID_BOOSTER_PERC: string;
  eCPM: number | null;
  eCPC: number | null;
  TOTAL_BUDGET: number;
  BRANDED_SEARCHES_CLICKS: number;
  A2C_RATE: number;
  TOTAL_ROI: number;
  TOTAL_DIRECT_ROI_7_DAYS: number;
  TOTAL_DIRECT_ROI_14_DAYS: number;
  _budget_consumed: number;
  _impressions: number;
  _clicks: number;
  _ctr_pct: number;
  _atc: number;
  _orders: number;
  _sales: number; // TOTAL_GMV
  _direct_gmv_7d: number;
  _direct_gmv_14d: number;
  _most_viewed_position: number | null;
  CAMPAIGN_NAME: string;
  CAMPAIGN_ID: string;
  AD_PROPERTY: string;
  KEYWORD: string;
  MATCH_TYPE: string;
  'Ad Type Combined': string;
  L1_CATEGORY: string;
  L2_CATEGORY: string;
  PRODUCT_CATEGORY: string;
  PRODUCT_SUBTYPE: string;
  PRODUCT_NAME: string;
  SKU_CODE: string;
  CITY: string;
  BRAND_NAME: string;
  CAMPAIGN_STATUS: string;
  BIDDING_TYPE: string;
}

export interface SalesRow {
  sourceFile: string;
  Date_str: string; // YYYY-MM-DD
  _sales_dt: number; // timestamp ms
  Year: number;
  MonthNum: number;
  YearMonth: string; // YYYY-MM
  Month: UppercaseMonth;
  Day: number;
  _gross_amt: number;
  _qty: number;
  ProductName: string;
  SkuCode: string;
  City: string;
  L1Category: string;
  L2Category: string;
  L3Category?: string;
  ProductCategory: string;
  ProductSubType: string;
  Brand?: string;
  AreaName?: string;
  StoreId?: string;
  Variant?: string;
  BaseMrp?: number | null;
}

export type IndiaZone = 'North' | 'South' | 'West' | 'East' | 'Central' | 'Other';

export interface InventoryRow {
  sourceFile: string;
  StorageType: string;
  FacilityName: string;
  City: string;
  NormalizedCity: string;
  State: string;
  Zone: IndiaZone;
  SkuCode: string;
  SkuDescription: string;
  L1: string;
  L2: string;
  ProductCategory: string;
  ProductSubType: string;
  ShelfLifeDays: number | null;
  BusinessCategory: string;
  DaysOnHand: number | null;
  PotentialGmvLoss: number;
  OpenPos: number;
  OpenPoQuantity: number;
  WarehouseQtyAvailable: number;
  DarkstoreQtyAvailable: number;
  SellableQty: number;
  Sold7d: number;
  Sold15d: number;
  Sold30d: number;
}

export interface FileSlot {
  id: string;
  label: string;
  fileName: string | null;
  sheetName?: string | null;
  rowCount: number;
  skippedPreambleRows: number;
  detectedColumns: string[];
  uploadedAt: number | null;
  error: string | null;
}

export interface KpiMetrics {
  adSpend: number;
  adSales: number;
  directGmv7d: number;
  directGmv14d: number;
  overallSales: number;
  organicSales: number;
  hasExternalSales: boolean;
  impressions: number;
  clicks: number;
  brandedClicks: number;
  brandedClickSharePct: number;
  atc: number;
  adOrders: number;
  totalUnitsSold: number;
  adRoas: number;
  blendedRoas: number;
  acos: number;
  tacos: number;
  cpm: number;
  cpc: number;
  ctr: number;
  atcRate: number;
  cvr: number;
  aov: number;
  avgAdRank: number | null;
}

export interface PeriodComparisonDelta {
  current: number | null;
  previous: number | null;
  pctChange: number | null;
  absChange: number | null;
  direction: 'up' | 'down' | 'flat' | 'none';
  isPositiveOutcome: boolean | null;
}

export interface MonthDescriptor {
  yearMonth: string; // YYYY-MM
  year: number;
  monthNum: number;
  monthName: UppercaseMonth;
  sequenceLabel: string; // e.g. "1. Nov'26"
  shortLabel: string; // e.g. "Nov'26"
  sortKey: number; // year * 100 + monthNum
}

export interface DailySeriesPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "12 Nov"
  dayOfMonth: number;
  adSpend: number;
  adSales: number;
  overallSales: number;
  organicSales: number;
  impressions: number;
  clicks: number;
  atc: number;
  adOrders: number;
  roas: number;
  acos: number;
  tacos: number;
  ctr: number;
  cpc: number;
  cpm: number;
  avgRank: number | null;
  movingAvgSales: number | null;
  movingAvgSpend: number | null;
}

export interface WeeklySeriesPoint {
  weekKey: string; // YYYY-Www
  weekLabel: string; // e.g. "W46 (09 Nov–15 Nov)"
  startDate: string;
  endDate: string;
  adSpend: number;
  adSales: number;
  overallSales: number;
  organicSales: number;
  impressions: number;
  clicks: number;
  atc: number;
  adOrders: number;
  roas: number;
  acos: number;
  tacos: number;
  ctr: number;
  cpc: number;
  cpm: number;
  avgRank: number | null;
}

export interface DayOfWeekPoint {
  dayIndex: number; // 0=Mon..6=Sun
  dayName: string; // Mon..Sun
  adSpend: number;
  adSales: number;
  overallSales: number;
  organicSales: number;
  impressions: number;
  clicks: number;
  atc: number;
  adOrders: number;
  roas: number;
  acos: number;
  tacos: number;
  ctr: number;
  cpc: number;
  cpm: number;
  avgRank: number | null;
}

export interface MonthlySummaryRow {
  yearMonth: string;
  sequenceLabel: string;
  shortLabel: string;
  kpis: KpiMetrics;
  spendMomPct: number | null;
  adSalesMomPct: number | null;
  overallSalesMomPct: number | null;
  roasMomDelta: number | null;
}

export interface DimensionSummaryRow {
  dimensionValue: string;
  secondaryLabel?: string;
  kpis: KpiMetrics;
  spendSharePct: number;
  salesSharePct: number;
  momSalesPct: number | null;
  momSpendPct: number | null;
  momRoasDelta: number | null;
}

export interface KeywordChildRow {
  keyword: string;
  matchType: string;
  adProperty: string;
  kpis: KpiMetrics;
  spendShareInCampaignPct: number;
}

export interface CampaignKeywordNode {
  campaignName: string;
  campaignId: string;
  adTypeCombined: string;
  biddingType: string;
  status: string;
  kpis: KpiMetrics;
  keywordCount: number;
  keywords: KeywordChildRow[];
}

export interface AdPropertyKeywordChild {
  keyword: string;
  matchType: string;
  adProperty: string;
  kpis: KpiMetrics;
  spendShareInPropertyPct: number;
}

export interface AdPropertyHierarchyNode {
  adTypeCombined: string;
  kpis: KpiMetrics;
  spendSharePct: number;
  hasKeywords: boolean;
  keywordCount: number;
  keywords: AdPropertyKeywordChild[];
}

export interface CannibalizationCampaignDetail {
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
  spendSharePct: number;
}

export interface CannibalizationRow {
  keyword: string;
  campaignCount: number;
  totalSpend: number;
  totalSales: number;
  totalImpressions: number;
  totalClicks: number;
  totalOrders: number;
  blendedRoas: number;
  cpc: number;
  cpm: number;
  severity: 'High' | 'Moderate' | 'Low';
  topCampaignSharePct: number;
  campaigns: CannibalizationCampaignDetail[];
}

export interface InventorySummaryMetrics {
  totalSkuCount: number;
  totalFacilityCount: number;
  totalWarehouseQty: number;
  totalDarkstoreQty: number;
  totalSellableQty: number;
  totalOpenPos: number;
  totalOpenPoQty: number;
  totalPotentialGmvLoss: number;
  avgDaysOnHand: number | null;
  lowDohSkuFacilityCount: number; // DOH <= 7
  criticalDohCount: number; // DOH <= 3 or 0
  healthyDohCount: number; // DOH > 7 && <= 45
  overstockCount: number; // DOH > 45
  totalSold7d: number;
  totalSold15d: number;
  totalSold30d: number;
  hasDarkstoreData: boolean;
  hasSold30dData: boolean;
}

export interface InventoryDimensionRow {
  name: string;
  skuCode?: string;
  subLabel?: string;
  rowCount: number;
  skuCount: number;
  warehouseQty: number;
  darkstoreQty: number;
  sellableQty: number;
  openPos: number;
  openPoQty: number;
  potentialGmvLoss: number;
  avgDoh: number | null;
  criticalCount: number;
  sold30d: number;
}

export type InventoryForecastStatus =
  | 'Out of Stock'
  | 'Critical (<=7d)'
  | 'Reorder Soon (8-15d)'
  | 'Healthy (16-45d)'
  | 'Overstock (>45d)'
  | 'No Velocity';

export interface InventoryForecastRow {
  key: string;
  name: string;
  skuCode?: string;
  subLabel?: string;
  skuCount: number;
  facilityCount: number;
  last30dUnits: number;
  last30dGmv: number;
  overallSales: number;
  adSpend: number;
  adSales: number;
  adRoas: number;
  tacos: number;
  asp: number | null;
  drr: number; // Daily Run Rate (units/day)
  warehouseQty: number;
  darkstoreQty: number;
  totalInv: number;
  openPos: number;
  openPoQty: number;
  totalWithPo: number;
  dohDays: number | null;
  dohSource: 'DRR' | 'Portal' | 'None';
  dohWithPoDays: number | null;
  stockoutDateIso: string | null;
  stockoutDateLabel: string;
  suggestedReorderQty: number;
  potentialGmvLoss: number;
  status: InventoryForecastStatus;
}

export interface InventoryForecastResult {
  velocitySource: 'Overall Sales' | 'Inventory 30d' | 'Ad Orders' | 'None';
  hasSalesMapped: boolean;
  hasAdsMapped: boolean;
  windowDays: number;
  windowStartIso: string | null;
  windowEndIso: string | null;
  referenceDateIso: string;
  hasDarkstoreData: boolean;
  byProduct: InventoryForecastRow[];
  byProductCategory: InventoryForecastRow[];
  byProductSubType: InventoryForecastRow[];
  byCity: InventoryForecastRow[];
  byZone: InventoryForecastRow[];
}

export type GrowthQuadrant = 'Stars' | 'Cash Cows' | 'Question Marks' | 'Dogs / Watchlist';

export interface GrowthMatrixItem {
  name: string;
  subLabel?: string;
  quadrant: GrowthQuadrant;
  currentSales: number;
  previousSales: number;
  salesGrowthPct: number;
  currentSpend: number;
  overallSales?: number;
  organicSales?: number;
  organicSharePct?: number;
  tacos?: number;
  roas: number;
  salesSharePct: number;
  orders: number;
  clicks?: number;
  impressions?: number;
  cpc?: number;
  cpm?: number;
  avgRank: number | null;
  isStrongOverallWeakAds?: boolean;
  diagnosticNote?: string;
}
