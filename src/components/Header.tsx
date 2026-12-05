import React from 'react';
import { Download } from 'lucide-react';
import type { DashboardTabId, MonthDescriptor } from '@/src/types/instamart';

interface HeaderProps {
  activeTab: DashboardTabId;
  onSelectTab: (tab: DashboardTabId) => void;
  monthsAsc: MonthDescriptor[];
  globalMonth: string;
  onChangeGlobalMonth: (ym: string) => void;
  onExportMaster: () => void;
  canExport: boolean;
  isExporting: boolean;
}

const NAV_ITEMS: Array<{ id: DashboardTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'product', label: 'Product Analysis' },
  { id: 'insights', label: 'Campaigns Insights' },
  { id: 'mom', label: 'MoM Analytics' },
  { id: 'trends', label: 'Trends' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'growth', label: 'Growth Matrix' },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  monthsAsc,
  globalMonth,
  onChangeGlobalMonth,
  onExportMaster,
  canExport,
  isExporting,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0] shadow-xs">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        {/* Brand Title */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-2 text-base font-bold tracking-tight text-[#1E3A8A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8] inline-block shrink-0" />
          <span>Instamart AI Merger</span>
        </button>

        {/* Single-line Section Navigation */}
        <nav
          aria-label="Primary dashboard sections"
          className="flex items-center gap-1 overflow-x-auto custom-scrollbar py-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#1E3A8A] hover:bg-blue-50/70'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Global Month Selector & Consolidated Master Workbook Export */}
        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="global-month-select" className="sr-only">
            Global Month Filter
          </label>
          <select
            id="global-month-select"
            value={globalMonth}
            onChange={(e) => onChangeGlobalMonth(e.target.value)}
            disabled={monthsAsc.length === 0}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <option value="ALL">All Months</option>
            {monthsAsc.map((m) => (
              <option key={m.yearMonth} value={m.yearMonth}>
                {m.sequenceLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onExportMaster}
            disabled={!canExport || isExporting}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            {isExporting ? 'Exporting...' : 'Consolidated Master (.xlsx)'}
          </button>
        </div>
      </div>
    </header>
  );
};
