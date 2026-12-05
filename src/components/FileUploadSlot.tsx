import React, { useRef, useState } from 'react';
import {
  Upload,
  X,
  FileSpreadsheet,
  FileText,
  Box,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { FileSlot } from '@/src/types/instamart';
import { fmtInt } from '@/src/utils/formatters';

const ACCEPTED_EXTENSIONS = '.csv,.xlsx,.xls,.xlsb,.xlsm';

interface MultiSlotGroupProps {
  title: string;
  subtitle: string;
  slotPrefix: string;
  slots: FileSlot[];
  onUploadSingleSlot: (slotIndex: number, file: File) => Promise<void>;
  onUploadBatch: (files: FileList | File[]) => Promise<void>;
  onClearSlot: (slotIndex: number) => void;
  onClearAll: () => void;
  accentTone: 'navy' | 'teal';
}

export const MultiSlotUploadGroup: React.FC<MultiSlotGroupProps> = ({
  title,
  subtitle,
  slotPrefix,
  slots,
  onUploadSingleSlot,
  onUploadBatch,
  onClearSlot,
  onClearAll,
  accentTone,
}) => {
  const batchInputRef = useRef<HTMLInputElement>(null);
  const [isCardDragging, setIsCardDragging] = useState(false);

  const loadedCount = slots.filter((s) => s.fileName !== null && !s.error).length;

  const handleCardDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsCardDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await onUploadBatch(e.dataTransfer.files);
    }
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsCardDragging(true);
      }}
      onDragLeave={() => setIsCardDragging(false)}
      onDrop={handleCardDrop}
      className={`bg-white border rounded-xl p-5 flex flex-col gap-4 transition-colors ${
        isCardDragging ? 'border-[#1D4ED8] bg-blue-50/30' : 'border-[#E2E8F0]'
      }`}
    >
      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0 ${
              accentTone === 'navy' ? 'bg-[#1D4ED8]' : 'bg-[#0284C7]'
            }`}
          >
            {accentTone === 'navy' ? (
              <FileSpreadsheet className="w-4.5 h-4.5" />
            ) : (
              <FileText className="w-4.5 h-4.5" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] truncate">{title}</h3>
              <span className="px-1.5 py-0.5 text-[11px] font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-100 rounded tabular-nums shrink-0">
                {loadedCount}/{slots.length}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate" title={subtitle}>
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={batchInputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onUploadBatch(e.target.files);
                e.target.value = '';
              }
            }}
          />

          {loadedCount > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              title="Clear all slots"
              className="p-2 text-slate-400 hover:text-rose-600 border border-[#E2E8F0] hover:border-rose-200 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => batchInputRef.current?.click()}
            className={`px-3.5 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
              accentTone === 'navy'
                ? 'bg-[#1D4ED8] hover:bg-[#1E3A8A]'
                : 'bg-[#0284C7] hover:bg-[#0891B2]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Add Files
          </button>
        </div>
      </div>

      {/* 5 Horizontal Dashed Slot Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {slots.map((slot, index) => (
          <TileSlot
            key={slot.id}
            slot={slot}
            tileLabel={`${slotPrefix} ${index + 1}`}
            accentTone={accentTone}
            onUpload={(file) => onUploadSingleSlot(index, file)}
            onClear={() => onClearSlot(index)}
          />
        ))}
      </div>
    </section>
  );
};

interface TileSlotProps {
  slot: FileSlot;
  tileLabel: string;
  accentTone: 'navy' | 'teal';
  onUpload: (file: File) => Promise<void>;
  onClear: () => void;
}

const TileSlot: React.FC<TileSlotProps> = ({
  slot,
  tileLabel,
  accentTone,
  onUpload,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleTileDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await onUpload(file);
    }
  };

  const hasFile = Boolean(slot.fileName && !slot.error);
  const hasError = Boolean(slot.error);

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        setIsDragging(false);
      }}
      onDrop={handleTileDrop}
      title={slot.error || slot.fileName || `Upload ${tileLabel}`}
      className={`relative rounded-lg px-2.5 py-3.5 min-h-[82px] flex flex-col items-center justify-center text-center cursor-pointer transition-colors border ${
        hasError
          ? 'border-rose-300 bg-rose-50/60'
          : isDragging
          ? 'border-dashed border-[#1D4ED8] bg-blue-50/70'
          : hasFile
          ? 'border-solid border-blue-200 bg-blue-50/40 hover:border-[#1D4ED8]'
          : 'border-dashed border-slate-300 bg-[#F8FAFC] hover:border-[#0284C7] hover:bg-sky-50/40'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void onUpload(f);
            e.target.value = '';
          }
        }}
      />

      {(hasFile || hasError) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClear();
          }}
          aria-label={`Remove ${tileLabel}`}
          className="absolute top-1.5 right-1.5 p-0.5 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      )}

      {hasError ? (
        <div className="flex flex-col items-center gap-1 px-1">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="text-[11px] font-semibold text-rose-700 line-clamp-2">
            Invalid file
          </span>
        </div>
      ) : hasFile ? (
        <div className="flex flex-col items-center gap-1 w-full px-1">
          <CheckCircle2
            className={`w-3.5 h-3.5 shrink-0 ${
              accentTone === 'navy' ? 'text-[#1D4ED8]' : 'text-[#0891B2]'
            }`}
          />
          <span className="text-[11px] font-semibold text-slate-900 truncate w-full">
            {slot.fileName}
          </span>
          <span className="text-[10px] text-slate-500 tabular-nums truncate w-full">
            {fmtInt(slot.rowCount)} rows
            {slot.sheetName && /\.(xlsx|xls|xlsb|xlsm)$/i.test(slot.fileName || '')
              ? ` · ${slot.sheetName}`
              : ''}
          </span>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1">
          <span className="text-xs font-semibold text-[#1E3A8A]">+ {tileLabel}</span>
          <span className="text-[11px] text-slate-400">Drop or click</span>
        </div>
      )}
    </div>
  );
};

interface InventoryUploadCardProps {
  slot: FileSlot;
  onUpload: (file: File) => Promise<void>;
  onClear: () => void;
}

export const InventoryUploadCard: React.FC<InventoryUploadCardProps> = ({
  slot,
  onUpload,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) await onUpload(f);
  };

  const hasFile = Boolean(slot.fileName && !slot.error);

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`bg-white border rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 transition-colors ${
        isDragging ? 'border-[#1D4ED8] bg-blue-50/30' : 'border-[#E2E8F0]'
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="w-9 h-9 rounded-lg bg-[#1E3A8A] flex items-center justify-center text-white shrink-0">
          <Box className="w-4.5 h-4.5" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Inventory Report (.xlsx / .csv)
            </h3>
            <span className="px-1.5 py-0.5 text-[11px] font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-100 rounded tabular-nums shrink-0">
              {hasFile ? '1/1 File' : '0/1 File'}
            </span>
          </div>

          {slot.error ? (
            <p className="text-xs text-rose-700 mt-0.5 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{slot.error}</span>
            </p>
          ) : hasFile ? (
            <p className="text-xs text-slate-700 mt-0.5 flex items-center gap-1.5 truncate">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0891B2] shrink-0" />
              <span className="font-semibold text-slate-900 truncate">{slot.fileName}</span>
              <span className="text-slate-500 tabular-nums shrink-0">
                · {fmtInt(slot.rowCount)} facility-SKU rows loaded
              </span>
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-0.5">
              Drop or upload one Instamart Inventory file to map regional stock, DOH, Open POs & Potential GMV Loss
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_EXTENSIONS}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void onUpload(f);
              e.target.value = '';
            }
          }}
        />

        {hasFile && (
          <button
            type="button"
            onClick={onClear}
            title="Clear inventory file"
            className="p-2 text-slate-400 hover:text-rose-600 border border-[#E2E8F0] hover:border-rose-200 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E3A8A] rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          {hasFile ? 'Replace Inventory' : 'Upload Inventory (.xlsx)'}
        </button>
      </div>
    </section>
  );
};
