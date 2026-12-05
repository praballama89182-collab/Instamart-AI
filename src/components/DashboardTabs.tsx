import React from 'react';
import { Sparkles } from 'lucide-react';
import type {
  AdRow,
  AttributionMode,
  DashboardTabId,
  FileSlot,
  InventoryRow,
  MonthDescriptor,
  SalesRow,
} from '@/src/types/instamart';
import { InventoryUploadCard, MultiSlotUploadGroup } from '@/src/components/FileUploadSlot';
import { OverviewTab } from '@/src/components/OverviewTab';
import { TrendsTab } from '@/src/components/TrendsTab';
import { MomAnalyticsTab } from '@/src/components/MomAnalyticsTab';
import { InsightsTab } from '@/src/components/InsightsTab';
import { InventoryCoverTab } from '@/src/components/InventoryCoverTab';
import { GrowthMatrixTab } from '@/src/components/GrowthMatrixTab';
import { fmtInt } from '@/src/utils/formatters';

interface DashboardTabsProps {
  activeTab: DashboardTabId;
  onSelectTab: (tab: DashboardTabId) => void;
  adSlots: FileSlot[];
  salesSlots: FileSlot[];
  inventorySlot: FileSlot;
  onUploadAdSlot: (idx: number, file: File) => Promise<void>;
  onUploadAdBatch: (files: FileList | File[]) => Promise<void>;
  onClearAdSlot: (idx: number) => void;
  onClearAllAds: () => void;
  onUploadSalesSlot: (idx: number, file: File) => Promise<void>;
  onUploadSalesBatch: (files: FileList | File[]) => Promise<void>;
  onClearSalesSlot: (idx: number) => void;
  onClearAllSales: () => void;
  onUploadInventory: (file: File) => Promise<void>;
  onClearInventory: () => void;
  onLoadSampleData: () => Promise<void>;
  adRows: AdRow[];
  salesRows: SalesRow[];
  inventoryRows: InventoryRow[];
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
}

export const DashboardTabs: React.FC<DashboardTabsProps> = ({
  activeTab,
  onSelectTab,
  adSlots,
  salesSlots,
  inventorySlot,
  onUploadAdSlot,
  onUploadAdBatch,
  onClearAdSlot,
  onClearAllAds,
  onUploadSalesSlot,
  onUploadSalesBatch,
  onClearSalesSlot,
  onClearAllSales,
  onUploadInventory,
  onClearInventory,
  onLoadSampleData,
  adRows,
  salesRows,
  inventoryRows,
  monthsAsc,
  globalMonth,
  attributionMode,
  onChangeAttributionMode,
}) => {
  const hasAds = adRows.length > 0;
  const hasAnyAnalytics = adRows.length > 0 || salesRows.length > 0;
  const hasAnyData = hasAnyAnalytics || inventoryRows.length > 0;

  // Upload section + Overview dashboard directly below when data is uploaded
  if (activeTab === 'uploads' || activeTab === 'overview') {
    return (
      <div className="flex flex-col gap-5">
        {/* Clean Hero Header matching reference layout */}
        <div className="pt-1 pb-1 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl">
            <h1 className="text-2xl font-bold tracking-tight text-[#1E3A8A]">
              Instamart Merger 2026
            </h1>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Merge monthly Ad Campaign &amp; Sales Reports into copy-ready Arial dashboards, MoM pivots, trend charts, SKU insights, and bordered Excel workbooks.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <div className="text-xs text-slate-500">
              <span>5 Ad + 5 Sales + 1 Inventory</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>CSV, XLSX, XLS, XLSB, XLSM</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Local browser engine</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onLoadSampleData()}
                className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-white hover:bg-blue-50 border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                Load Sample CSVs
              </button>
            </div>
          </div>
        </div>

        {/* 2-Column 5-Tile Ads + 5-Tile Sales Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <MultiSlotUploadGroup
            title="Ad Campaign Reports"
            subtitle="Drop or select up to 5 monthly Instamart Ads files"
            slotPrefix="Ad"
            slots={adSlots}
            onUploadSingleSlot={onUploadAdSlot}
            onUploadBatch={onUploadAdBatch}
            onClearSlot={onClearAdSlot}
            onClearAll={onClearAllAds}
            accentTone="navy"
          />

          <MultiSlotUploadGroup
            title="Overall Sales Reports"
            subtitle="Reads 1st tab only for .xlsx · Unlock TACOS, TROAS & Organic split"
            slotPrefix="Sales"
            slots={salesSlots}
            onUploadSingleSlot={onUploadSalesSlot}
            onUploadBatch={onUploadSalesBatch}
            onClearSlot={onClearSalesSlot}
            onClearAll={onClearAllSales}
            accentTone="teal"
          />
        </div>

        {/* Wide 1-Slot Inventory Card */}
        <InventoryUploadCard
          slot={inventorySlot}
          onUpload={onUploadInventory}
          onClear={onClearInventory}
        />

        {/* Compact Merged Status Strip */}
        {hasAnyData && (
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-700 tabular-nums">
            <div className="flex flex-wrap items-center gap-5">
              <span>
                <strong className="text-[#1E3A8A]">{fmtInt(adRows.length)}</strong> Ad rows merged
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <strong className="text-[#0891B2]">{fmtInt(salesRows.length)}</strong> Sales rows merged
              </span>
              <span className="text-slate-300">|</span>
              <span>
                <strong className="text-[#0284C7]">{fmtInt(inventoryRows.length)}</strong> Inventory rows loaded
              </span>
              <span className="text-slate-300">|</span>
              <span>
                Calendar Months:{' '}
                <strong className="text-slate-900">
                  {monthsAsc.length > 0 ? monthsAsc.map((m) => m.shortLabel).join(', ') : 'None'}
                </strong>
              </span>
            </div>
          </div>
        )}

        {/* Overview Dashboard immediately below the upload buttons once data is uploaded */}
        {hasAnyAnalytics ? (
          <div className="pt-2 border-t border-[#E2E8F0]">
            <OverviewTab
              adRows={adRows}
              salesRows={salesRows}
              monthsAsc={monthsAsc}
              globalMonth={globalMonth}
              attributionMode={attributionMode}
              onChangeAttributionMode={onChangeAttributionMode}
            />
          </div>
        ) : inventoryRows.length > 0 ? (
          <div className="pt-2 border-t border-[#E2E8F0]">
            <InventoryCoverTab
              inventoryRows={inventoryRows}
              adRows={adRows}
              salesRows={salesRows}
              onGoToUploads={() => onSelectTab('uploads')}
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (activeTab === 'inventory') {
    return (
      <InventoryCoverTab
        inventoryRows={inventoryRows}
        adRows={adRows}
        salesRows={salesRows}
        onGoToUploads={() => onSelectTab('uploads')}
      />
    );
  }

  if (!hasAnyAnalytics) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
        <h3 className="text-base font-bold text-[#1E3A8A]">Upload Instamart Reports to View Analytics</h3>
        <p className="text-xs text-slate-600 mt-1.5 max-w-md mx-auto">
          Add at least one Instamart Ad or Sales report in Data Sources, or load the built-in sample CSVs to explore all analytics tabs.
        </p>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onSelectTab('uploads')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] rounded-md cursor-pointer"
          >
            Go to Data Sources
          </button>
          <button
            type="button"
            onClick={() => void onLoadSampleData()}
            className="px-4 py-2 text-xs font-semibold text-[#1E3A8A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer"
          >
            Load Sample Instamart CSVs
          </button>
        </div>
      </div>
    );
  }

  if (activeTab === 'trends') {
    return (
      <TrendsTab
        adRows={adRows}
        salesRows={salesRows}
        monthsAsc={monthsAsc}
        globalMonth={globalMonth}
        attributionMode={attributionMode}
        onChangeAttributionMode={onChangeAttributionMode}
      />
    );
  }

  if (activeTab === 'mom') {
    return (
      <MomAnalyticsTab
        adRows={adRows}
        salesRows={salesRows}
        monthsAsc={monthsAsc}
        globalMonth={globalMonth}
        attributionMode={attributionMode}
      />
    );
  }

  if (activeTab === 'insights') {
    if (!hasAds) {
      return (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center text-xs text-slate-600">
          Upload an Instamart Ad Report to inspect Campaign-Keyword drilldowns and Keyword Cannibalization overlap.
        </div>
      );
    }
    return (
      <InsightsTab
        adRows={adRows}
        monthsAsc={monthsAsc}
        globalMonth={globalMonth}
        attributionMode={attributionMode}
        onChangeAttributionMode={onChangeAttributionMode}
      />
    );
  }

  return (
    <GrowthMatrixTab
      adRows={adRows}
      salesRows={salesRows}
      monthsAsc={monthsAsc}
      globalMonth={globalMonth}
      attributionMode={attributionMode}
    />
  );
};
