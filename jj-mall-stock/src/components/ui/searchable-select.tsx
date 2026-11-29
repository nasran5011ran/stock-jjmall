'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Store, Layers, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
  count?: number;
  hasDot?: boolean;
  searchText?: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  searchPlaceholder?: string;
  icon?: 'store' | 'category';
  prefixLabel?: string;
  defaultValue?: string;
  className?: string;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  searchPlaceholder = 'ค้นหา...',
  icon = 'store',
  prefixLabel,
  defaultValue,
  className = '',
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  } | null>(null);

  const selectedOption = useMemo(
    () => options.find((o) => String(o.value) === String(value)) || options[0],
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      o.label.toLowerCase().includes(q) ||
      (o.searchText && o.searchText.toLowerCase().includes(q))
    );
  }, [options, search]);

  const updatePosition = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const width = Math.max(rect.width, 260);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 16));

    // If space below button is less than 250px and there is more space above, open UPWARD
    if (spaceBelow < 250 && rect.top > spaceBelow) {
      setCoords({
        bottom: window.innerHeight - rect.top + 4,
        left,
        width,
      });
    } else {
      setCoords({
        top: rect.bottom + 4,
        left,
        width,
      });
    }
  };

  const handleToggle = () => {
    if (!open) {
      updatePosition();
      setOpen(true);
      setSearch('');
    } else {
      setOpen(false);
    }
  };

  // Close on window resize or scroll
  useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => {
      updatePosition();
    };
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const isNonDefault = defaultValue !== undefined && String(value) !== String(defaultValue);

  return (
    <div className={`relative ${className || 'inline-block'}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        className={`w-full px-3.5 py-2 text-xs rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer ${
          isNonDefault || icon === 'store'
            ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-bold shadow-2xs hover:bg-emerald-100/60'
            : 'bg-slate-50 border-slate-200 text-slate-700 font-semibold hover:bg-slate-100/70'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {icon === 'store' ? (
            <Store className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}
          {prefixLabel && <span className="text-slate-500 font-semibold shrink-0">{prefixLabel}</span>}
          <span className="truncate">
            {selectedOption
              ? `${selectedOption.label}${selectedOption.count !== undefined ? ` (${selectedOption.count})` : ''}`
              : 'เลือก...'}
          </span>
          {selectedOption?.hasDot && (
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isNonDefault && defaultValue !== undefined && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                onChange(defaultValue);
              }}
              className="p-0.5 rounded-full hover:bg-emerald-200/70 text-emerald-700"
              title="รีเซ็ตตัวกรอง"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <svg
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {open && coords && (
        <>
          <div className="fixed inset-0 z-[99998]" onClick={() => setOpen(false)} />
          <div
            style={{
              position: 'fixed',
              ...(coords.top !== undefined ? { top: coords.top } : { bottom: coords.bottom }),
              left: coords.left,
              width: coords.width,
              zIndex: 99999,
            }}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100 max-h-[60vh] flex flex-col"
          >
            <div className="p-2 border-b border-slate-100 bg-slate-50/70 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  placeholder={searchPlaceholder}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin">
              {filteredOptions.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(String(opt.value));
                      setOpen(false);
                      setSearch('');
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white font-bold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{opt.label}</span>
                      {opt.hasDot && (
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                      )}
                    </div>
                    {opt.count !== undefined && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          isSelected
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })}

              {filteredOptions.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-400">
                  ไม่พบรายการ &ldquo;{search}&rdquo;
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
