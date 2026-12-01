'use client';

import React, { useEffect, useState, type ReactNode, type RefObject } from 'react';

/**
 * Tracks whether the user has scrolled past the bottom edge of `targetRef`.
 */
export function useScrollPastRef(
  targetRef: RefObject<HTMLElement | null>,
  thresholdPx = 16,
): boolean {
  const [isPast, setIsPast] = useState(false);

  useEffect(() => {
    const checkPosition = () => {
      const el = targetRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setIsPast(rect.bottom < thresholdPx);
    };

    window.addEventListener('scroll', checkPosition, { passive: true });
    window.addEventListener('resize', checkPosition, { passive: true });
    checkPosition();

    return () => {
      window.removeEventListener('scroll', checkPosition);
      window.removeEventListener('resize', checkPosition);
    };
  }, [targetRef, thresholdPx]);

  return isPast;
}

export function FilterFunnelIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
  );
}

export interface FloatingCategoriesFiltersButtonProps {
  show: boolean;
  activeFiltersCount: number;
  onClick: () => void;
  positionClassName?: string;
}

export function FloatingCategoriesFiltersButton({
  show,
  activeFiltersCount,
  onClick,
  positionClassName = 'top-5 right-5 sm:top-6 sm:right-8',
}: FloatingCategoriesFiltersButtonProps) {
  if (!show) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`fixed ${positionClassName} z-40 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-neutral-900 hover:bg-black text-white shadow-xl hover:shadow-2xl border border-neutral-800 transition-all duration-200 cursor-pointer text-xs font-semibold group animate-in fade-in slide-in-from-top-2`}
      aria-label="Open Categories & Filters Popup"
      title="Open Categories & Filters"
    >
      <FilterFunnelIcon className="w-3.5 h-3.5 text-neutral-300 group-hover:text-white transition shrink-0" />
      <span>Categories &amp; Filters</span>
      {activeFiltersCount > 0 && (
        <span className="px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-amber-400 text-neutral-950">
          {activeFiltersCount}
        </span>
      )}
    </button>
  );
}

export interface CategoriesFiltersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyAndClose?: () => void;
  title: string;
  subtitle: string;
  total: number;
  summaryText: string;
  hasActiveFilters: boolean;
  onReset?: () => void;
  applyLabel?: string;
  children: ReactNode;
}

export function CategoriesFiltersModal({
  isOpen,
  onClose,
  onApplyAndClose,
  title,
  subtitle,
  total,
  summaryText,
  hasActiveFilters,
  onReset,
  applyLabel = 'Apply Filters',
  children,
}: CategoriesFiltersModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/50 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="categories-filters-modal-heading"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-neutral-200 max-w-2xl w-full max-h-[85vh] flex flex-col relative my-auto animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-neutral-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-800 shrink-0">
              <FilterFunnelIcon className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="categories-filters-modal-heading"
                className="text-base font-bold text-neutral-900"
              >
                {title}
              </h2>
              <p className="text-xs text-neutral-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-800 text-sm font-bold p-1.5 rounded-lg hover:bg-neutral-100 cursor-pointer transition"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1">{children}</div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-neutral-100 bg-neutral-50/70 rounded-b-2xl shrink-0 text-xs">
          <div className="text-neutral-600 font-medium">
            <strong className="text-neutral-900">{total}</strong> {summaryText}
          </div>
          <div className="flex items-center gap-2">
            {hasActiveFilters && onReset && (
              <button
                type="button"
                onClick={onReset}
                className="btn-pill-secondary text-xs px-3.5 py-1.5 cursor-pointer"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={onApplyAndClose ?? onClose}
              className="btn-pill-primary text-xs px-4 py-1.5 cursor-pointer"
            >
              {applyLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
