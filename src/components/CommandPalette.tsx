import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Command, Search, X } from 'lucide-react';
import {
  filterCommandPaletteItems,
  getCommandPaletteItems,
  type CommandPaletteItem,
} from '../utils/workspaceLogic';
import { resolveNaturalCommand } from '../utils/ecosystemLogic';

interface CommandPaletteProps {
  open: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onSelect: (item: CommandPaletteItem) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  isAdmin,
  onClose,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo(() => getCommandPaletteItems(isAdmin), [isAdmin]);
  const filtered = useMemo(() => {
    const base = filterCommandPaletteItems(allItems, query);
    const natural = resolveNaturalCommand(query);
    if (!natural) return base;
    const synthetic: CommandPaletteItem = {
      id: 'natural-intent-match',
      group: 'Hành động nhanh',
      label: `⚡ ${natural.label}`,
      subtitle: natural.subtitle,
      targetTab: natural.targetTab,
      actionKey: natural.actionKey,
    };
    return [synthetic, ...base];
  }, [allItems, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const grouped = filtered.reduce<Record<string, CommandPaletteItem[]>>((acc, item) => {
    acc[item.group] = acc[item.group] ?? [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      onSelect(filtered[activeIndex]);
      onClose();
    }
  };

  let flatCursor = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập lệnh tự nhiên (VD: lập báo cáo tháng, xem chi tiêu...) hoặc /help..."
            className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Không tìm thấy lệnh hoặc phân hệ khớp với "{query}".
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupItems]) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {groupName}
                </p>
                {groupItems.map((item) => {
                  flatCursor += 1;
                  const idx = flatCursor;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelect(item);
                        onClose();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left transition-colors ${
                        isActive
                          ? 'bg-teal-50 text-teal-900 dark:bg-teal-950/60 dark:text-teal-100'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.label}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.subtitle}
                        </p>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Command className="h-3 w-3" />
            <span>Mở nhanh bằng Ctrl+K / ⌘K</span>
          </div>
          <span>↑↓ di chuyển • Enter chọn • Esc đóng</span>
        </div>
      </div>
    </div>
  );
};
