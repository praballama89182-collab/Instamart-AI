import { useCallback, useMemo, useState } from 'react';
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
import { exportMasterWorkbook } from '@/src/utils/excelExport';
import { createSampleInstamartFiles } from '@/src/utils/sampleDataset';
import { Header } from '@/src/components/Header';
import { DashboardTabs } from '@/src/components/DashboardTabs';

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

  return (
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

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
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
        />
      </main>
    </div>
  );
}
