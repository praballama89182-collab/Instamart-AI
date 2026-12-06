import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  AdRow,
  AttributionMode,
  DashboardTabId,
  FileSlot,
  InventoryRow,
  SalesRow,
} from '@/src/types/instamart';
import { getCalendarMonthsAsc, filterAdRows, filterSalesRows } from '@/src/analytics/analytics';
import {
  parseAdFile,
  parseInventoryFile,
  parseSalesFile,
} from '@/src/utils/parsers';
import { buildCanonicalProductMatcher, classifyProduct } from '@/src/utils/productMapper';
import {
  exportCampaignsInsightsWorkbook,
  exportGrowthMatrixWorkbook,
  exportInventoryWorkbook,
  exportMasterWorkbook,
  exportMomWorkbook,
  exportOverviewWorkbook,
  exportProductAnalysisWorkbook,
  exportTrendsWorkbook,
} from '@/src/utils/excelExport';
import { createSampleInstamartFiles } from '@/src/utils/sampleDataset';
import { Header } from '@/src/components/Header';
import { DashboardTabs } from '@/src/components/DashboardTabs';
import { VoiceProvider, type VoiceToolHandlers } from '@/src/voice/VoiceContext';
import { buildWorkspaceVoiceContext } from '@/src/voice/workspaceContextBuilder';
import { queryWorkspaceData } from '@/src/voice/workspaceQueryEngine';
import { VoiceAssistantBar } from '@/src/components/VoiceAssistantBar';

function makeEmptySlots(prefix: string, count: number): FileSlot[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    label: `Slot ${i + 1}`,
    fileName: null,
    sheetName: null,
    rowCount: 0,
    skippedPreambleRows: 0,
    detectedColumns: [],
    uploadedAt: null,
    error: null,
  }));
}

export default function App() {
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');
  const [globalMonth, setGlobalMonth] = useState<string>('ALL');
  const [attributionMode, setAttributionMode] = useState<AttributionMode>('total');
  const [isExporting, setIsExporting] = useState(false);
  const [isUploadDrawerOpen, setIsUploadDrawerOpen] = useState(false);

  const adQuickInputRef = useRef<HTMLInputElement>(null);
  const salesQuickInputRef = useRef<HTMLInputElement>(null);
  const invQuickInputRef = useRef<HTMLInputElement>(null);

  const [adSlots, setAdSlots] = useState<FileSlot[]>(() => makeEmptySlots('ads', 5));
  const [adDataBySlot, setAdDataBySlot] = useState<Record<number, AdRow[]>>({});

  const [salesSlots, setSalesSlots] = useState<FileSlot[]>(() => makeEmptySlots('sales', 5));
  const [salesDataBySlot, setSalesDataBySlot] = useState<Record<number, SalesRow[]>>({});

  const [inventorySlot, setInventorySlot] = useState<FileSlot>(() => ({
    id: 'inventory-1',
    label: 'Inventory',
    fileName: null,
    sheetName: null,
    rowCount: 0,
    skippedPreambleRows: 0,
    detectedColumns: [],
    uploadedAt: null,
    error: null,
  }));
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>([]);

  const rawAdRows = useMemo(
    () => Object.values(adDataBySlot).flat(),
    [adDataBySlot]
  );
  const rawSalesRows = useMemo(
    () => Object.values(salesDataBySlot).flat(),
    [salesDataBySlot]
  );

  // Build unified canonical product matcher across Inventory, Ads, and Sales
  // so truncated/short Sales names ("Kratos K21", "Kratos RL10...") join cleanly with Ad & Inventory SKUs
  const canonicalMatch = useMemo(() => {
    const candidates: Array<{ displayName: string; skuCode?: string; l1?: string; l2?: string }> = [];
    for (const inv of inventoryRows) {
      candidates.push({
        displayName: inv.SkuDescription.replace(/\s+\d+(?:\.\d+)?\s*(?:unit|units|pcs|pc)$/i, '').trim(),
        skuCode: inv.SkuCode,
        l1: inv.L1,
        l2: inv.L2,
      });
    }
    for (const r of rawAdRows) {
      candidates.push({
        displayName: r.PRODUCT_NAME,
        skuCode: r.SKU_CODE,
        l1: r.L1_CATEGORY,
        l2: r.L2_CATEGORY,
      });
    }
    for (const s of rawSalesRows) {
      candidates.push({
        displayName: s.ProductName,
        skuCode: s.SkuCode,
        l1: s.L1Category,
        l2: s.L2Category,
      });
    }
    return buildCanonicalProductMatcher(candidates);
  }, [rawAdRows, rawSalesRows, inventoryRows]);

  // Canonicalize & enrich Ad rows with missing L1/L2, SKU_CODE, and full product names
  const adRows = useMemo(() => {
    if (rawAdRows.length === 0) return rawAdRows;
    return rawAdRows.map((r) => {
      const matched = canonicalMatch(r.PRODUCT_NAME, r.SKU_CODE);
      const nextProd = matched?.displayName || r.PRODUCT_NAME;
      const nextL1 =
        (!r.L1_CATEGORY || r.L1_CATEGORY === 'Uncategorized') && matched?.l1
          ? matched.l1
          : r.L1_CATEGORY;
      const nextL2 =
        (!r.L2_CATEGORY || r.L2_CATEGORY === 'Uncategorized') && matched?.l2
          ? matched.l2
          : r.L2_CATEGORY;
      const nextSku = !r.SKU_CODE && matched?.skuCode ? matched.skuCode : r.SKU_CODE;
      const cls = classifyProduct({
        productName: nextProd,
        campaignName: r.CAMPAIGN_NAME,
        l2Category: nextL2,
        l1Category: nextL1,
      });
      return {
        ...r,
        PRODUCT_NAME: nextProd,
        L1_CATEGORY: nextL1,
        L2_CATEGORY: nextL2,
        SKU_CODE: nextSku,
        PRODUCT_CATEGORY: cls.productCategory,
        PRODUCT_SUBTYPE: cls.productSubType,
      };
    });
  }, [rawAdRows, canonicalMatch]);

  // Canonicalize Sales rows so truncated product names ("Kratos K21", "Kratos K20") align 1:1 with Ad & Inventory SKUs
  const salesRows = useMemo(() => {
    if (rawSalesRows.length === 0) return rawSalesRows;
    return rawSalesRows.map((s) => {
      const matched = canonicalMatch(s.ProductName, s.SkuCode);
      const nextProd = matched?.displayName || s.ProductName;
      const cls = classifyProduct({
        productName: nextProd,
        l3Category: s.L3Category,
        l2Category: s.L2Category,
        l1Category: s.L1Category,
      });
      return {
        ...s,
        ProductName: nextProd,
        ProductCategory: cls.productCategory,
        ProductSubType: cls.productSubType,
      };
    });
  }, [rawSalesRows, canonicalMatch]);

  const monthsAsc = useMemo(
    () => getCalendarMonthsAsc(adRows, salesRows),
    [adRows, salesRows]
  );

  const handleUploadAdSlot = useCallback(async (idx: number, file: File) => {
    try {
      const parsed = await parseAdFile(file);
      if (parsed.rows.length === 0) {
        setAdSlots((prev) =>
          prev.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  fileName: file.name,
                  sheetName: parsed.sheetName,
                  rowCount: 0,
                  skippedPreambleRows: parsed.skippedPreambleRows,
                  detectedColumns: parsed.detectedColumns,
                  uploadedAt: Date.now(),
                  error: 'No valid dated ad rows found. Check METRICS_DATE / Date column.',
                }
              : s
          )
        );
        setAdDataBySlot((prev) => {
          const next = { ...prev };
          delete next[idx];
          return next;
        });
        return;
      }

      setAdDataBySlot((prev) => ({ ...prev, [idx]: parsed.rows }));
      setAdSlots((prev) =>
        prev.map((s, i) =>
          i === idx
            ? {
                ...s,
                fileName: file.name,
                sheetName: parsed.sheetName,
                rowCount: parsed.rows.length,
                skippedPreambleRows: parsed.skippedPreambleRows,
                detectedColumns: parsed.detectedColumns,
                uploadedAt: Date.now(),
                error: null,
              }
            : s
        )
      );
      setActiveTab('overview');
    } catch (err) {
      setAdSlots((prev) =>
        prev.map((s, i) =>
          i === idx
            ? {
                ...s,
                fileName: file.name,
                sheetName: null,
                rowCount: 0,
                error: err instanceof Error ? err.message : 'Failed to parse Ad file.',
              }
            : s
        )
      );
    }
  }, []);

  const handleUploadAdBatch = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).slice(0, 5);
      const targetIndices: number[] = [];
      const occupied = new Set(
        adSlots.map((s, i) => (s.fileName ? i : -1)).filter((i) => i >= 0)
      );

      for (let i = 0; i < 5 && targetIndices.length < list.length; i++) {
        if (!occupied.has(i)) targetIndices.push(i);
      }
      for (let i = 0; i < 5 && targetIndices.length < list.length; i++) {
        if (!targetIndices.includes(i)) targetIndices.push(i);
      }

      await Promise.all(list.map((f, idx) => handleUploadAdSlot(targetIndices[idx], f)));
    },
    [adSlots, handleUploadAdSlot]
  );

  const handleClearAdSlot = useCallback((idx: number) => {
    setAdDataBySlot((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
    setAdSlots((prev) =>
      prev.map((s, i) =>
        i === idx
          ? {
              ...s,
              fileName: null,
              sheetName: null,
              rowCount: 0,
              skippedPreambleRows: 0,
              detectedColumns: [],
              uploadedAt: null,
              error: null,
            }
          : s
      )
    );
  }, []);

  const handleClearAllAds = useCallback(() => {
    setAdDataBySlot({});
    setAdSlots(makeEmptySlots('ads', 5));
    setGlobalMonth('ALL');
  }, []);

  const handleUploadSalesSlot = useCallback(async (idx: number, file: File) => {
    try {
      const parsed = await parseSalesFile(file);
      if (parsed.rows.length === 0) {
        setSalesSlots((prev) =>
          prev.map((s, i) =>
            i === idx
              ? {
                  ...s,
                  fileName: file.name,
                  sheetName: parsed.sheetName,
                  rowCount: 0,
                  error: 'No valid dated sales rows found on first tab. Check ORDERED_DATE / GMV columns.',
                }
              : s
          )
        );
        setSalesDataBySlot((prev) => {
          const next = { ...prev };
          delete next[idx];
          return next;
        });
        return;
      }

      setSalesDataBySlot((prev) => ({ ...prev, [idx]: parsed.rows }));
      setSalesSlots((prev) =>
        prev.map((s, i) =>
          i === idx
            ? {
                ...s,
                fileName: file.name,
                sheetName: parsed.sheetName,
                rowCount: parsed.rows.length,
                skippedPreambleRows: parsed.skippedPreambleRows,
                detectedColumns: parsed.detectedColumns,
                uploadedAt: Date.now(),
                error: null,
              }
            : s
        )
      );
      setActiveTab('overview');
    } catch (err) {
      setSalesSlots((prev) =>
        prev.map((s, i) =>
          i === idx
            ? {
                ...s,
                fileName: file.name,
                sheetName: null,
                rowCount: 0,
                error: err instanceof Error ? err.message : 'Failed to parse Sales file.',
              }
            : s
        )
      );
    }
  }, []);

  const handleUploadSalesBatch = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).slice(0, 5);
      const targetIndices: number[] = [];
      const occupied = new Set(
        salesSlots.map((s, i) => (s.fileName ? i : -1)).filter((i) => i >= 0)
      );

      for (let i = 0; i < 5 && targetIndices.length < list.length; i++) {
        if (!occupied.has(i)) targetIndices.push(i);
      }
      for (let i = 0; i < 5 && targetIndices.length < list.length; i++) {
        if (!targetIndices.includes(i)) targetIndices.push(i);
      }

      await Promise.all(list.map((f, idx) => handleUploadSalesSlot(targetIndices[idx], f)));
    },
    [salesSlots, handleUploadSalesSlot]
  );

  const handleClearSalesSlot = useCallback((idx: number) => {
    setSalesDataBySlot((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
    setSalesSlots((prev) =>
      prev.map((s, i) =>
        i === idx
          ? {
              ...s,
              fileName: null,
              sheetName: null,
              rowCount: 0,
              skippedPreambleRows: 0,
              detectedColumns: [],
              uploadedAt: null,
              error: null,
            }
          : s
      )
    );
  }, []);

  const handleClearAllSales = useCallback(() => {
    setSalesDataBySlot({});
    setSalesSlots(makeEmptySlots('sales', 5));
  }, []);

  const handleUploadInventory = useCallback(
    async (file: File) => {
      try {
        const parsed = await parseInventoryFile(file);
        if (parsed.rows.length === 0) {
          setInventorySlot((s) => ({
            ...s,
            fileName: file.name,
            sheetName: parsed.sheetName,
            rowCount: 0,
            error: 'No valid inventory rows found. Check FacilityName / SkuCode columns.',
          }));
          setInventoryRows([]);
          return;
        }
        setInventoryRows(parsed.rows);
        setInventorySlot({
          id: 'inventory-1',
          label: 'Inventory',
          fileName: file.name,
          sheetName: parsed.sheetName,
          rowCount: parsed.rows.length,
          skippedPreambleRows: parsed.skippedPreambleRows,
          detectedColumns: parsed.detectedColumns,
          uploadedAt: Date.now(),
          error: null,
        });
        setActiveTab((prev) =>
          rawAdRows.length === 0 && rawSalesRows.length === 0
            ? 'inventory'
            : prev === 'inventory'
            ? 'inventory'
            : 'overview'
        );
      } catch (err) {
        setInventorySlot((s) => ({
          ...s,
          fileName: file.name,
          sheetName: null,
          rowCount: 0,
          error: err instanceof Error ? err.message : 'Failed to parse Inventory file.',
        }));
      }
    },
    [rawAdRows.length, rawSalesRows.length]
  );

  const handleClearInventory = useCallback(() => {
    setInventoryRows([]);
    setInventorySlot({
      id: 'inventory-1',
      label: 'Inventory',
      fileName: null,
      sheetName: null,
      rowCount: 0,
      skippedPreambleRows: 0,
      detectedColumns: [],
      uploadedAt: null,
      error: null,
    });
  }, []);

  const handleLoadSampleData = useCallback(async () => {
    const sample = createSampleInstamartFiles();
    setAdDataBySlot({});
    setSalesDataBySlot({});
    setAdSlots(makeEmptySlots('ads', 5));
    setSalesSlots(makeEmptySlots('sales', 5));

    await Promise.all([
      ...sample.adFiles.map((f, i) => handleUploadAdSlot(i, f)),
      ...sample.salesFiles.map((f, i) => handleUploadSalesSlot(i, f)),
      handleUploadInventory(sample.inventoryFile),
    ]);
    setGlobalMonth('ALL');
    setActiveTab('overview');
  }, [handleUploadAdSlot, handleUploadSalesSlot, handleUploadInventory]);

  const handleExportMaster = useCallback(async () => {
    setIsExporting(true);
    try {
      const selectedList = globalMonth === 'ALL' ? ['ALL'] : [globalMonth];
      const scopedAds = filterAdRows(adRows, selectedList);
      const scopedSales = filterSalesRows(salesRows, selectedList);
      const scopeLabel =
        globalMonth === 'ALL'
          ? 'All Months'
          : monthsAsc.find((m) => m.yearMonth === globalMonth)?.shortLabel || globalMonth;

      await exportMasterWorkbook({
        adRows: scopedAds,
        salesRows: scopedSales,
        inventoryRows,
        monthsAsc:
          globalMonth === 'ALL'
            ? monthsAsc
            : monthsAsc.filter((m) => m.yearMonth === globalMonth),
        mode: attributionMode,
        scopeLabel,
      });
    } finally {
      setIsExporting(false);
    }
  }, [adRows, salesRows, inventoryRows, monthsAsc, globalMonth, attributionMode]);

  const canExport = adRows.length > 0 || salesRows.length > 0 || inventoryRows.length > 0;
  const adLoadedCount = adSlots.filter((s) => s.fileName !== null && !s.error).length;
  const salesLoadedCount = salesSlots.filter((s) => s.fileName !== null && !s.error).length;
  const invLoadedCount = inventorySlot.fileName !== null && !inventorySlot.error ? 1 : 0;

  const workspaceContextSummary = useMemo(
    () =>
      buildWorkspaceVoiceContext({
        activeTab,
        globalMonth,
        attributionMode,
        adRows,
        salesRows,
        inventoryRows,
        monthsAsc,
        adLoadedCount,
        salesLoadedCount,
        invLoadedCount,
      }),
    [
      activeTab,
      globalMonth,
      attributionMode,
      adRows,
      salesRows,
      inventoryRows,
      monthsAsc,
      adLoadedCount,
      salesLoadedCount,
      invLoadedCount,
    ]
  );

  const handleVoiceDownloadReport = useCallback(
    async (rawReport: string): Promise<{ ok: boolean; message: string }> => {
      const target = rawReport === 'current' ? activeTab : rawReport;
      if (!canExport) {
        return {
          ok: false,
          message: 'No data uploaded yet. Please upload reports or load sample CSVs first.',
        };
      }

      const selectedList = globalMonth === 'ALL' ? ['ALL'] : [globalMonth];
      const scopedAds = filterAdRows(adRows, selectedList);
      const scopedSales = filterSalesRows(salesRows, selectedList);
      const scopeLabel =
        globalMonth === 'ALL'
          ? 'All Months'
          : monthsAsc.find((m) => m.yearMonth === globalMonth)?.shortLabel || globalMonth;

      if (target === 'master') {
        await handleExportMaster();
        return { ok: true, message: `Downloaded Consolidated Master Excel (${scopeLabel}).` };
      }
      if (target === 'overview') {
        await exportOverviewWorkbook({
          adRows: scopedAds,
          salesRows: scopedSales,
          monthsAsc,
          mode: attributionMode,
          scopeLabel,
        });
        return { ok: true, message: `Downloaded Overview Excel (${scopeLabel}).` };
      }
      if (target === 'product') {
        await exportProductAnalysisWorkbook({
          adRows: scopedAds,
          salesRows: scopedSales,
          mode: attributionMode,
          scopeLabel,
        });
        return { ok: true, message: `Downloaded Product Analysis Excel (${scopeLabel}).` };
      }
      if (target === 'insights') {
        if (scopedAds.length === 0) {
          return { ok: false, message: 'No Ad rows available for Campaigns Insights Excel.' };
        }
        await exportCampaignsInsightsWorkbook({ adRows: scopedAds, mode: attributionMode });
        return { ok: true, message: 'Downloaded Campaigns Insights Excel.' };
      }
      if (target === 'mom') {
        await exportMomWorkbook({
          adRows,
          salesRows,
          monthsAsc,
          globalMonth,
          mode: attributionMode,
        });
        return { ok: true, message: 'Downloaded MoM Analytics Excel.' };
      }
      if (target === 'trends') {
        await exportTrendsWorkbook({
          adRows: scopedAds,
          salesRows: scopedSales,
          allAdRows: adRows,
          allSalesRows: salesRows,
          monthsAsc,
          mode: attributionMode,
        });
        return { ok: true, message: 'Downloaded Trends Excel.' };
      }
      if (target === 'inventory') {
        if (inventoryRows.length === 0) {
          return { ok: false, message: 'No Inventory file uploaded yet.' };
        }
        await exportInventoryWorkbook({
          inventoryRows,
          salesRows,
          adRows,
          targetCoverDays: 30,
        });
        return { ok: true, message: 'Downloaded Inventory Cover Excel.' };
      }
      if (target === 'growth') {
        await exportGrowthMatrixWorkbook({
          adRows,
          salesRows,
          monthsAsc,
          globalMonth,
          mode: attributionMode,
        });
        return { ok: true, message: 'Downloaded Growth Matrix Excel.' };
      }

      return { ok: false, message: `Unsupported report type: ${target}` };
    },
    [
      activeTab,
      adRows,
      attributionMode,
      canExport,
      globalMonth,
      handleExportMaster,
      inventoryRows,
      monthsAsc,
      salesRows,
    ]
  );

  const voiceHandlers = useMemo<VoiceToolHandlers>(
    () => ({
      onSwitchTab: (tab, subView) => {
        setActiveTab(tab);
        return subView ? `Switched to ${tab} (${subView}).` : `Switched to ${tab} tab.`;
      },
      onSetFilters: ({ month, attributionMode: nextMode }) => {
        const updates: string[] = [];
        if (month) {
          const q = month.trim().toLowerCase();
          if (q === 'all') {
            setGlobalMonth('ALL');
            updates.push('Month set to All Months');
          } else {
            const matched = monthsAsc.find(
              (m) =>
                m.yearMonth.toLowerCase() === q ||
                m.shortLabel.toLowerCase().includes(q) ||
                m.monthName.toLowerCase().includes(q)
            );
            if (matched) {
              setGlobalMonth(matched.yearMonth);
              updates.push(`Month set to ${matched.shortLabel}`);
            }
          }
        }
        if (nextMode) {
          setAttributionMode(nextMode);
          updates.push(`Attribution set to ${nextMode}`);
        }
        return updates.length > 0 ? updates.join(' · ') : 'No matching filter change.';
      },
      onDownloadReport: handleVoiceDownloadReport,
      onQueryWorkspaceData: (input) =>
        queryWorkspaceData(
          {
            adRows,
            salesRows,
            inventoryRows,
            monthsAsc,
            globalMonth,
            attributionMode,
          },
          input
        ),
      onTriggerUploadAction: async (action) => {
        if (action === 'load_sample') {
          await handleLoadSampleData();
          return { ok: true, message: 'Loaded built-in multi-month sample dataset.' };
        }
        if (action === 'open_ad_upload') {
          adQuickInputRef.current?.click();
          return { ok: true, message: 'Opened Ad Report file picker.' };
        }
        if (action === 'open_sales_upload') {
          salesQuickInputRef.current?.click();
          return { ok: true, message: 'Opened Overall Sales file picker.' };
        }
        if (action === 'open_inventory_upload') {
          invQuickInputRef.current?.click();
          return { ok: true, message: 'Opened Inventory file picker.' };
        }
        setIsUploadDrawerOpen((v) => !v);
        return { ok: true, message: 'Toggled Manage Upload Slots drawer.' };
      },
    }),
    [
      adRows,
      attributionMode,
      globalMonth,
      handleLoadSampleData,
      handleVoiceDownloadReport,
      inventoryRows,
      monthsAsc,
      salesRows,
    ]
  );

  return (
    <VoiceProvider workspaceContextSummary={workspaceContextSummary} handlers={voiceHandlers}>
      <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
        <Header
          onSelectTab={setActiveTab}
          monthsAsc={monthsAsc}
          globalMonth={globalMonth}
          onChangeGlobalMonth={setGlobalMonth}
          onExportMaster={() => void handleExportMaster()}
          canExport={canExport}
          isExporting={isExporting}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 pb-20">
          <DashboardTabs
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            adSlots={adSlots}
            salesSlots={salesSlots}
            inventorySlot={inventorySlot}
            onUploadAdSlot={handleUploadAdSlot}
            onUploadAdBatch={handleUploadAdBatch}
            onClearAdSlot={handleClearAdSlot}
            onClearAllAds={handleClearAllAds}
            onUploadSalesSlot={handleUploadSalesSlot}
            onUploadSalesBatch={handleUploadSalesBatch}
            onClearSalesSlot={handleClearSalesSlot}
            onClearAllSales={handleClearAllSales}
            onUploadInventory={handleUploadInventory}
            onClearInventory={handleClearInventory}
            onLoadSampleData={handleLoadSampleData}
            adRows={adRows}
            salesRows={salesRows}
            inventoryRows={inventoryRows}
            monthsAsc={monthsAsc}
            globalMonth={globalMonth}
            onChangeGlobalMonth={setGlobalMonth}
            attributionMode={attributionMode}
            onChangeAttributionMode={setAttributionMode}
            isUploadDrawerOpen={isUploadDrawerOpen}
            onChangeUploadDrawerOpen={setIsUploadDrawerOpen}
            adQuickInputRef={adQuickInputRef}
            salesQuickInputRef={salesQuickInputRef}
            invQuickInputRef={invQuickInputRef}
          />
        </main>

        <VoiceAssistantBar hasAnyData={canExport} />
      </div>
    </VoiceProvider>
  );
}
