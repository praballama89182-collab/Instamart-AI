import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Boxes,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Grid2x2,
  LayoutDashboard,
  Megaphone,
  Package,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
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
import { ProductAnalysisTab } from '@/src/components/ProductAnalysisTab';
import { InsightsTab } from '@/src/components/InsightsTab';
import { MomAnalyticsTab } from '@/src/components/MomAnalyticsTab';
import { TrendsTab } from '@/src/components/TrendsTab';
import { InventoryCoverTab } from '@/src/components/InventoryCoverTab';
import { GrowthMatrixTab } from '@/src/components/GrowthMatrixTab';
import { fmtInt } from '@/src/utils/formatters';

const ACCEPTED_EXTENSIONS = '.csv,.xlsx,.xls,.xlsb,.xlsm';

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
  onChangeGlobalMonth: (ym: string) => void;
  attributionMode: AttributionMode;
  onChangeAttributionMode: (mode: AttributionMode) => void;
  isUploadDrawerOpen?: boolean;
  onChangeUploadDrawerOpen?: (open: boolean) => void;
  adQuickInputRef?: React.RefObject<HTMLInputElement | null>;
  salesQuickInputRef?: React.RefObject<HTMLInputElement | null>;
  invQuickInputRef?: React.RefObject<HTMLInputElement | null>;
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
  onChangeGlobalMonth,
  attributionMode,
  onChangeAttributionMode,
  isUploadDrawerOpen: controlledDrawerOpen,
  onChangeUploadDrawerOpen,
  adQuickInputRef: extAdInputRef,
  salesQuickInputRef: extSalesInputRef,
  invQuickInputRef: extInvInputRef,
}) => {
  const [internalDrawerOpen, setInternalDrawerOpen] = useState(false);
  const isUploadDrawerOpen = controlledDrawerOpen ?? internalDrawerOpen;
  const setIsUploadDrawerOpen = (val: boolean | ((prev: boolean) => boolean)) => {
    const next = typeof val === 'function' ? val(isUploadDrawerOpen) : val;
    if (onChangeUploadDrawerOpen) onChangeUploadDrawerOpen(next);
    else setInternalDrawerOpen(next);
  };

  const fallbackAdRef = useRef<HTMLInputElement>(null);
  const fallbackSalesRef = useRef<HTMLInputElement>(null);
  const fallbackInvRef = useRef<HTMLInputElement>(null);
  const adQuickInputRef = extAdInputRef ?? fallbackAdRef;
  const salesQuickInputRef = extSalesInputRef ?? fallbackSalesRef;
  const invQuickInputRef = extInvInputRef ?? fallbackInvRef;

  const hasAds = adRows.length > 0;
  const hasAnyAnalytics = adRows.length > 0 || salesRows.length > 0;
  const hasAnyData = hasAnyAnalytics || inventoryRows.length > 0;

  const adLoadedCount = adSlots.filter((s) => s.fileName !== null && !s.error).length;
  const salesLoadedCount = salesSlots.filter((s) => s.fileName !== null && !s.error).length;
  const invLoadedCount = inventorySlot.fileName !== null && !inventorySlot.error ? 1 : 0;

  const navTabs = useMemo(() => {
    const productSet = new Set<string>();
    const campaignSet = new Set<string>();
    for (const r of adRows) {
      if (r.PRODUCT_NAME) productSet.add(r.PRODUCT_NAME.trim().toLowerCase());
      if (r.CAMPAIGN_NAME) campaignSet.add(r.CAMPAIGN_NAME.trim().toLowerCase());
    }
    for (const s of salesRows) {
      if (s.ProductName) productSet.add(s.ProductName.trim().toLowerCase());
    }
    const invSkuSet = new Set(inventoryRows.map((i) => i.SkuCode || i.SkuDescription));

    return [
      { id: 'overview' as DashboardTabId, label: 'Overview', icon: LayoutDashboard, count: null },
      {
        id: 'product' as DashboardTabId,
        label: 'Product Analysis',
        icon: Package,
        count: productSet.size > 0 ? productSet.size : null,
      },
      {
        id: 'insights' as DashboardTabId,
        label: 'Campaigns Insights',
        icon: Megaphone,
        count: campaignSet.size > 0 ? campaignSet.size : null,
      },
      {
        id: 'mom' as DashboardTabId,
        label: 'MoM Analytics',
        icon: CalendarRange,
        count: monthsAsc.length > 0 ? monthsAsc.length : null,
      },
      { id: 'trends' as DashboardTabId, label: 'Trends', icon: TrendingUp, count: null },
      {
        id: 'inventory' as DashboardTabId,
        label: 'Inventory',
        icon: Boxes,
        count: invSkuSet.size > 0 ? invSkuSet.size : null,
      },
      { id: 'growth' as DashboardTabId, label: 'Growth Matrix', icon: Grid2x2, count: null },
    ];
  }, [adRows, salesRows, inventoryRows, monthsAsc.length]);

  const renderEmptyPrompt = (title: string, subtitle: string, adsOnly = false) => (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center shadow-xs">
      <h3 className="text-base font-bold text-[#1E3A8A]">{title}</h3>
      <p className="text-xs text-slate-600 mt-1.5 max-w-md mx-auto leading-relaxed">{subtitle}</p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => adQuickInputRef.current?.click()}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Ad Report
        </button>
        {!adsOnly && (
          <button
            type="button"
            onClick={() => salesQuickInputRef.current?.click()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0891B2] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Overall Sales
          </button>
        )}
        <button
          type="button"
          onClick={() => void onLoadSampleData()}
          className="px-4 py-2 text-xs font-semibold text-[#1E3A8A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
          Load Sample CSVs
        </button>
      </div>
    </div>
  );

  const renderActiveView = () => {
    if (activeTab === 'inventory') {
      return (
        <InventoryCoverTab
          inventoryRows={inventoryRows}
          adRows={adRows}
          salesRows={salesRows}
          onGoToUploads={() => setIsUploadDrawerOpen(true)}
        />
      );
    }

    if (!hasAnyAnalytics) {
      if (activeTab === 'overview' && inventoryRows.length > 0) {
        return (
          <InventoryCoverTab
            inventoryRows={inventoryRows}
            adRows={adRows}
            salesRows={salesRows}
            onGoToUploads={() => setIsUploadDrawerOpen(true)}
          />
        );
      }
      return renderEmptyPrompt(
        'Upload Instamart Reports to Unlock Analytics',
        'Upload up to 5 Ad Campaign files, 5 Overall Sales files (.xlsx 1st sheet), or an Inventory file above to view merged dashboards and formatted Excel exports.'
      );
    }

    if (activeTab === 'overview') {
      return (
        <OverviewTab
          adRows={adRows}
          salesRows={salesRows}
          monthsAsc={monthsAsc}
          globalMonth={globalMonth}
          attributionMode={attributionMode}
          onChangeAttributionMode={onChangeAttributionMode}
        />
      );
    }

    if (activeTab === 'product') {
      return (
        <ProductAnalysisTab
          adRows={adRows}
          salesRows={salesRows}
          monthsAsc={monthsAsc}
          globalMonth={globalMonth}
          attributionMode={attributionMode}
          onChangeAttributionMode={onChangeAttributionMode}
        />
      );
    }

    if (activeTab === 'insights') {
      if (!hasAds) {
        return renderEmptyPrompt(
          'Upload an Ad Campaign Report for Campaigns Insights',
          'Campaigns Insights analyzes Ad Property, Match Type, Campaign-Keyword drilldowns, and Keyword Overlap from Instamart Ad Reports.',
          true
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

  return (
    <div className="flex flex-col gap-5">
      {/* Hidden Direct File Inputs accessible from every tab */}
      <input
        ref={adQuickInputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onUploadAdBatch(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={salesQuickInputRef}
        type="file"
        multiple
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onUploadSalesBatch(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={invQuickInputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void onUploadInventory(f);
            e.target.value = '';
          }
        }}
      />

      {!hasAnyData ? (
        <>
          {/* Clean Initial Onboarding Workspace */}
          <div className="pt-1 pb-1 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <h1 className="text-2xl font-bold tracking-tight text-[#1E3A8A]">
                Instamart Merger 2026
              </h1>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Upload monthly Swiggy Instamart Ad, Overall Sales, and Inventory reports to open the multi-tab Overview, Product Analysis, Campaigns Insights, MoM Analytics, and styled Excel exports.
              </p>
            </div>

            <div className="flex flex-col items-end gap-2 shrink-0">
              <div className="text-xs text-slate-500">
                <span>5 Ad + 5 Sales + 1 Inventory</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>CSV, XLSX, XLS, XLSB, XLSM</span>
              </div>

              <button
                type="button"
                onClick={() => void onLoadSampleData()}
                className="px-3.5 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-white hover:bg-blue-50 border border-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                Load Sample CSVs
              </button>
            </div>
          </div>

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

          <InventoryUploadCard
            slot={inventorySlot}
            onUpload={onUploadInventory}
            onClear={onClearInventory}
          />
        </>
      ) : (
        /* Persistent Upload Controls + Month Switcher Strip on EVERY page */
        <div className="flex flex-col gap-3">
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            {/* Quick Upload Actions + Manage Slots Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => adQuickInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>+ Ads ({adLoadedCount}/5)</span>
              </button>

              <button
                type="button"
                onClick={() => salesQuickInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0891B2] rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>+ Sales ({salesLoadedCount}/5)</span>
              </button>

              <button
                type="button"
                onClick={() => invQuickInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
              >
                <Box className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>+ Inv ({invLoadedCount}/1)</span>
              </button>

              <button
                type="button"
                onClick={() => setIsUploadDrawerOpen((v) => !v)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  isUploadDrawerOpen
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-[#F8FAFC] text-slate-700 border-[#E2E8F0] hover:border-[#1D4ED8] hover:text-[#1E3A8A]'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Manage Slots</span>
                {isUploadDrawerOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void onLoadSampleData()}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#1E3A8A] hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
                title="Load built-in multi-month sample dataset"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>Sample</span>
              </button>
            </div>

            {/* Quick Multi-Month Toggle Pills + Merged Row Counts */}
            <div className="flex flex-wrap items-center gap-3">
              {monthsAsc.length > 0 && (
                <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeGlobalMonth('ALL')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      globalMonth === 'ALL'
                        ? 'bg-[#1E3A8A] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#1E3A8A]'
                    }`}
                  >
                    All Months
                  </button>
                  {monthsAsc.map((m) => (
                    <button
                      key={m.yearMonth}
                      type="button"
                      onClick={() => onChangeGlobalMonth(m.yearMonth)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        globalMonth === m.yearMonth
                          ? 'bg-[#1D4ED8] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#1E3A8A]'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  ))}
                </div>
              )}

              <div className="hidden xl:flex items-center gap-2.5 text-[11px] text-slate-600 tabular-nums border-l border-[#E2E8F0] pl-3">
                <span>
                  <strong className="text-[#1E3A8A]">{fmtInt(adRows.length)}</strong> Ad
                </span>
                <span className="text-slate-300">·</span>
                <span>
                  <strong className="text-[#0891B2]">{fmtInt(salesRows.length)}</strong> Sales
                </span>
                <span className="text-slate-300">·</span>
                <span>
                  <strong className="text-[#0284C7]">{fmtInt(inventoryRows.length)}</strong> Inv
                </span>
              </div>
            </div>
          </div>

          {/* Expandable Full 5+5+1 Slot Drawer (available on every tab) */}
          {isUploadDrawerOpen && (
            <div className="bg-slate-50/80 border border-[#E2E8F0] rounded-xl p-4 flex flex-col gap-4">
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

              <InventoryUploadCard
                slot={inventorySlot}
                onUpload={onUploadInventory}
                onClear={onClearInventory}
              />
            </div>
          )}
        </div>
      )}

      {/* Prominent Mid-Page Navigation Hub for Easy Browsing */}
      <nav
        aria-label="Dashboard sections"
        className="bg-white border border-[#E2E8F0] rounded-xl p-1.5 shadow-sm flex items-center justify-center flex-wrap gap-1.5"
      >
        {navTabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                isActive
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#1E3A8A] hover:bg-blue-50/80'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-sky-200' : 'text-[#1D4ED8]'}`} />
              <span>{item.label}</span>
              {item.count !== null && (
                <span
                  className={`text-[10.5px] font-semibold tabular-nums ${
                    isActive ? 'text-sky-200' : 'text-slate-400'
                  }`}
                >
                  ({fmtInt(item.count)})
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Tab View */}
      {renderActiveView()}
    </div>
  );
};
