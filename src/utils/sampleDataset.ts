function makeCsvFile(filename: string, lines: string[]): File {
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  return new File([blob], filename, { type: 'text/csv' });
}

export function createSampleInstamartFiles(): {
  adFiles: File[];
  salesFiles: File[];
  inventoryFile: File;
} {
  // Realistic Swiggy Instamart Granular Ad Report preamble + rows for Nov 2026 & Dec 2026
  const adNovLines: string[] = [
    'Selected Filters,""',
    'From Date,01/11/2026,""',
    'To Date,30/11/2026,""',
    'Ads Type,"Keyword Based Ads, Guaranteed Top Slot Ads - Branded"',
    'Campaign Name or ID,All Campaigns,""',
    '"","",""',
    'METRICS_DATE,CAMPAIGN_ID,CAMPAIGN_NAME,GOAL,CAMPAIGN_START_DATE,CAMPAIGN_END_DATE,CAMPAIGN_STATUS,BIDDING_TYPE,BUDGET_TYPE,AD_PROPERTY,KEYWORD,MATCH_TYPE,L1_CATEGORY,L2_CATEGORY,PRODUCT_NAME,CITY,TARGETING,BRAND_NAME,BID_BOOSTER_CATEGORY,BID_BOOSTER_PERC,eCPM,eCPC,TOTAL_IMPRESSIONS,TOTAL_BUDGET,TOTAL_BUDGET_BURNT,TOTAL_CLICKS,BRANDED_SEARCHES_CLICKS,TOTAL_CTR,TOTAL_A2C,A2C_RATE,TOTAL_GMV,TOTAL_CONVERSIONS,TOTAL_ROI,TOTAL_DIRECT_GMV_7_DAYS,TOTAL_DIRECT_ROI_7_DAYS,TOTAL_DIRECT_GMV_14_DAYS,TOTAL_DIRECT_ROI_14_DAYS,AD_RANK',
  ];

  const adDecLines: string[] = [
    'Selected Filters,""',
    'From Date,01/12/2026,""',
    'To Date,15/12/2026,""',
    'Ads Type,"Keyword Based Ads, Guaranteed Top Slot Ads - Branded"',
    'Campaign Name or ID,All Campaigns,""',
    '"","",""',
    'METRICS_DATE,CAMPAIGN_ID,CAMPAIGN_NAME,GOAL,CAMPAIGN_START_DATE,CAMPAIGN_END_DATE,CAMPAIGN_STATUS,BIDDING_TYPE,BUDGET_TYPE,AD_PROPERTY,KEYWORD,MATCH_TYPE,L1_CATEGORY,L2_CATEGORY,PRODUCT_NAME,CITY,TARGETING,BRAND_NAME,BID_BOOSTER_CATEGORY,BID_BOOSTER_PERC,eCPM,eCPC,TOTAL_IMPRESSIONS,TOTAL_BUDGET,TOTAL_BUDGET_BURNT,TOTAL_CLICKS,BRANDED_SEARCHES_CLICKS,TOTAL_CTR,TOTAL_A2C,A2C_RATE,TOTAL_GMV,TOTAL_CONVERSIONS,TOTAL_ROI,TOTAL_DIRECT_GMV_7_DAYS,TOTAL_DIRECT_ROI_7_DAYS,TOTAL_DIRECT_GMV_14_DAYS,TOTAL_DIRECT_ROI_14_DAYS,AD_RANK',
  ];

  // Matching exact Overall Sales schema from Instamart export
  const salesHeader =
    ',BRAND,ORDERED_DATE,CITY,AREA_NAME,STORE_ID,L1_CATEGORY,L2_CATEGORY,L3_CATEGORY,PRODUCT_NAME,VARIANT,ITEM_CODE,COMBO,COMBO_ITEM_CODE,COMBO_UNITS,BASE_MRP,UNITS_SOLD,GMV';
  const salesNovLines: string[] = [salesHeader];
  const salesDecLines: string[] = [salesHeader];

  const templates = [
    {
      cid: 'IM-101',
      cname: 'Ring Light Exact Search',
      prop: 'Keyword Based Ads',
      kw: 'ring light',
      mt: 'KEYWORD_MATCH_TYPE_EXACT',
      bid: 'BIDDING_STRATEGY_TYPE_CPC',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'lights',
      prod: 'Kratos RL10 Ring Light Without Stand - 10 Inches',
      sku: '555618',
      mrp: 999,
      city: 'Bangalore',
      area: 'koramangala',
      store: '1403177',
      spend: 1850,
      impr: 14200,
      clicks: 940,
      atc: 310,
      orders: 122,
      gmv: 21450,
      rank: 1.4,
    },
    {
      cid: 'IM-102',
      cname: 'Ring Light Broad Discovery',
      prop: 'Keyword Based Ads',
      kw: 'ring light',
      mt: 'KEYWORD_MATCH_TYPE_BROAD',
      bid: 'BIDDING_STRATEGY_TYPE_CPC',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'lights',
      prod: 'Kratos RL12 Ring Light Without Stand - 12 Inches',
      sku: '458282',
      mrp: 1299,
      city: 'Mumbai',
      area: 'andheri west',
      store: '1403146',
      spend: 1240,
      impr: 11800,
      clicks: 620,
      atc: 170,
      orders: 58,
      gmv: 11840,
      rank: 2.8,
    },
    {
      cid: 'IM-103',
      cname: 'Selfie Stick High Intent',
      prop: 'Keyword Based Ads',
      kw: 'selfie stick',
      mt: 'KEYWORD_MATCH_TYPE_EXACT',
      bid: 'BIDDING_STRATEGY_TYPE_CPC',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'selfie sticks',
      prod: 'Kratos K9 Selfie Stick with Tripod - 170 Cm Long',
      sku: '946492',
      mrp: 2699,
      city: 'Chennai',
      area: 'thiruvottiyur',
      store: '1400982',
      spend: 2150,
      impr: 18400,
      clicks: 1180,
      atc: 405,
      orders: 165,
      gmv: 39700,
      rank: 1.2,
    },
    {
      cid: 'IM-104',
      cname: 'Tripod Broad Defense',
      prop: 'Keyword Based Ads',
      kw: 'selfie stick',
      mt: 'KEYWORD_MATCH_TYPE_BROAD',
      bid: 'BIDDING_STRATEGY_TYPE_CPC',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'selfie sticks',
      prod: 'Kratos K2 Selfie Stick with Tripod - 70 Cms Long',
      sku: '704307',
      mrp: 1499,
      city: 'Noida',
      area: 'shalimar garden',
      store: '1399806',
      spend: 1620,
      impr: 16500,
      clicks: 820,
      atc: 245,
      orders: 94,
      gmv: 15210,
      rank: 2.1,
    },
    {
      cid: 'IM-105',
      cname: 'Studio Light Bundle',
      prop: 'Keyword Based Ads',
      kw: 'video light',
      mt: 'KEYWORD_MATCH_TYPE_EXACT',
      bid: 'BIDDING_STRATEGY_TYPE_CPC',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'lights',
      prod: 'Kratos K21 Ring Light With Stand - 12 Inches',
      sku: '352158',
      mrp: 2999,
      city: 'Hyderabad',
      area: 'madhapur',
      store: '1402787',
      spend: 980,
      impr: 7800,
      clicks: 490,
      atc: 148,
      orders: 54,
      gmv: 12400,
      rank: 1.9,
    },
    {
      cid: 'IM-106',
      cname: 'GTS_All_EV',
      prop: 'Guaranteed Top Slot Ads - Branded',
      kw: 'kratos',
      mt: 'KEYWORD_MATCH_TYPE_EXACT',
      bid: 'BIDDING_STRATEGY_TYPE_CPM',
      l1: 'electronics and appliances',
      l2: 'phone accessories',
      l3: 'lights',
      prod: 'Kratos K20 Ring Light With Stand - 10 Inches',
      sku: '415050',
      mrp: 2399,
      city: 'Delhi',
      area: 'saket',
      store: '1403368',
      spend: 1120,
      impr: 22400,
      clicks: 540,
      atc: 92,
      orders: 28,
      gmv: 9960,
      rank: 1.0,
    },
  ];

  let novIdx = 0;
  for (let d = 1; d <= 14; d++) {
    const dateStr = `2026-11-${String(d).padStart(2, '0')}`;
    const wave = 0.85 + ((d % 5) * 0.08);
    for (const t of templates) {
      const spend = (t.spend * wave).toFixed(2);
      const impr = Math.round(t.impr * wave);
      const clicks = Math.round(t.clicks * wave);
      const ctr = `${((clicks / impr) * 100).toFixed(2)}%`;
      const atc = Math.round(t.atc * wave);
      const orders = Math.round(t.orders * wave);
      const gmv = (t.gmv * wave).toFixed(2);
      const gmv7 = (t.gmv * wave * 0.84).toFixed(2);
      const gmv14 = (t.gmv * wave * 0.93).toFixed(2);
      adNovLines.push(
        `${dateStr},${t.cid},${t.cname},NA,2026-11-01,2026-12-31,CAMPAIGN_STATUS_BOOKED,${t.bid},Daily,${t.prop},${t.kw},${t.mt},,,${t.prod.toLowerCase()},${t.city},,Kratos,NA,NA,79.5,2.0,${impr},5000,${spend},${clicks},0,${ctr},${atc},33.00%,${gmv},${orders},4.2,${gmv7},3.6,${gmv14},4.0,${t.rank.toFixed(1)}`
      );

      const totalQty = Math.round(orders * 1.95);
      const totalGross = (Number(gmv) * 1.88).toFixed(2);
      salesNovLines.push(
        `${novIdx++},kratos,${dateStr},${t.city.toLowerCase()},${t.area},${t.store},${t.l1},${t.l2},${t.l3},${t.prod},1 unit,${t.sku},No,,0,${t.mrp},${totalQty},${totalGross}`
      );
    }
  }

  let decIdx = 0;
  for (let d = 1; d <= 14; d++) {
    const dateStr = `2026-12-${String(d).padStart(2, '0')}`;
    const wave = 0.95 + ((d % 4) * 0.09);
    for (const t of templates) {
      const spendMult = t.cid === 'IM-103' ? 1.18 : t.cid === 'IM-106' ? 0.92 : 1.08;
      const gmvMult = t.cid === 'IM-103' ? 1.28 : t.cid === 'IM-101' ? 1.19 : t.cid === 'IM-106' ? 0.88 : 1.12;
      const spend = (t.spend * wave * spendMult).toFixed(2);
      const impr = Math.round(t.impr * wave * spendMult);
      const clicks = Math.round(t.clicks * wave * spendMult * 1.04);
      const ctr = `${((clicks / impr) * 100).toFixed(2)}%`;
      const atc = Math.round(t.atc * wave * gmvMult);
      const orders = Math.round(t.orders * wave * gmvMult);
      const gmv = (t.gmv * wave * gmvMult).toFixed(2);
      const gmv7 = (t.gmv * wave * gmvMult * 0.86).toFixed(2);
      const gmv14 = (t.gmv * wave * gmvMult * 0.95).toFixed(2);
      const rank = Math.max(1.0, t.rank - (t.cid === 'IM-101' || t.cid === 'IM-103' ? 0.2 : -0.1));
      adDecLines.push(
        `${dateStr},${t.cid},${t.cname},NA,2026-11-01,2026-12-31,CAMPAIGN_STATUS_BOOKED,${t.bid},Daily,${t.prop},${t.kw},${t.mt},,,${t.prod.toLowerCase()},${t.city},,Kratos,NA,NA,79.5,2.0,${impr},5000,${spend},${clicks},0,${ctr},${atc},33.00%,${gmv},${orders},4.2,${gmv7},3.6,${gmv14},4.0,${rank.toFixed(1)}`
      );

      const totalQty = Math.round(orders * 2.05);
      const totalGross = (Number(gmv) * 1.96).toFixed(2);
      salesDecLines.push(
        `${decIdx++},kratos,${dateStr},${t.city.toLowerCase()},${t.area},${t.store},${t.l1},${t.l2},${t.l3},${t.prod},1 unit,${t.sku},No,,0,${t.mrp},${totalQty},${totalGross}`
      );
    }
  }

  // Matches exact 14-column Instamart Inventory CSV schema
  const invLines: string[] = [
    'StorageType,FacilityName,City,SkuCode,SkuDescription,L1,L2,ShelfLifeDays,BusinessCategory,DaysOnHand,PotentialGmvLoss,OpenPos,OpenPoQuantity,WarehouseQtyAvailable',
    'Ambient,HYD IM2,HYDERABAD,555618,Kratos RL10 Ring Light Without Stand - 10 Inches 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,2,14850.50,[CADPO242698],24,4',
    'Ambient,MUM FC22,MUMBAI,458282,Kratos RL12 Ring Light Without Stand - 12 Inches 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,29,1000.09,[],0,38',
    'Ambient,NOI IM1,NOIDA,704307,"Kratos K2 Selfie Stick with Tripod - 70 Cms Long 1.0 unit",Electronics and Appliances,Phone Accessories,2000,Electricals,6,2658.67,[ETPPO132025],24,14',
    'Ambient,DLHY GGNFC5,GURGAON,946492,Kratos K9 Selfie Stick with Tripod - 170 Cm Long 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,200,188.93,[FC5PO470421],21,2',
    'Ambient,CHE AMB IM2,CHENNAI,946492,Kratos K9 Selfie Stick with Tripod - 170 Cm Long 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,10,24183.04,[JN2PO157224],35,13',
    'Ambient,KOC IM1,KOCHI,946492,Kratos K9 Selfie Stick with Tripod - 170 Cm Long 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,0,23049.46,[KOCPO168321],32,0',
    'Ambient,BLR IM4,BANGALORE,946492,Kratos K9 Selfie Stick with Tripod - 170 Cm Long 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,0,188.93,[],0,0',
    'Ambient,BLR IM1,BANGALORE,352158,Kratos K21 Ring Light With Stand - 12 Inches 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,42,0,[],0,50',
    'Ambient,DLHY GGNFC9,DELHI,415050,Kratos K20 Ring Light With Stand - 10 Inches 1.0 unit,Electronics and Appliances,Phone Accessories,2000,Electricals,18,0,[GGNPO418125],12,14',
  ];

  return {
    adFiles: [
      makeCsvFile('Instamart_Ads_Nov2026_Sample.csv', adNovLines),
      makeCsvFile('Instamart_Ads_Dec2026_Sample.csv', adDecLines),
    ],
    salesFiles: [
      makeCsvFile('Instamart_Sales_Nov2026_Sample.csv', salesNovLines),
      makeCsvFile('Instamart_Sales_Dec2026_Sample.csv', salesDecLines),
    ],
    inventoryFile: makeCsvFile('Instamart_Inventory_Snapshot_Sample.csv', invLines),
  };
}
