'use client';

import React, { useState } from 'react';

export function getPaginationItems(current: number, total: number): (number | '...')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }

  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }

  return [1, '...', current - 1, current, current + 1, '...', total];
}

export function PaginationDockIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M 7.5 6.5 L 2 12 L 7.5 17.5"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="miter"
      />
      <circle cx="9.75" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="14.25" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <path
        d="M 16.5 6.5 L 22 12 L 16.5 17.5"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="miter"
      />
    </svg>
  );
}

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  loadedCount: number;
  itemLabel: string;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  navigatingPage: number | null;
  pinPagination: boolean;
  onTogglePin: () => void;
  onLoadMore: () => void;
  onGoToPage: (page: number) => void;
  barRef?: React.RefObject<HTMLElement | null>;
  matchedCount?: number;
  matchedLabel?: string;
  isInsideAdmin?: boolean;
}

export function PaginationBar({
  page,
  totalPages,
  total,
  loadedCount,
  itemLabel,
  hasMore,
  loading,
  loadingMore,
  navigatingPage,
  pinPagination,
  onTogglePin,
  onLoadMore,
  onGoToPage,
  barRef,
  matchedCount,
  matchedLabel = 'matching profile',
  isInsideAdmin = false,
}: PaginationBarProps) {
  const [jumpInput, setJumpInput] = useState('');

  return (
    <aside
      ref={barRef}
      aria-label="Pagination and scroll controls"
      className={`${
        pinPagination
          ? `fixed bottom-0 left-0 right-0 ${isInsideAdmin ? 'md:left-60' : ''} w-auto z-30 shadow-[0_-4px_24px_rgba(0,0,0,0.08)]`
          : 'sticky bottom-0 z-30 w-full shadow-[0_-4px_16px_rgba(0,0,0,0.04)]'
      } max-w-full bg-white/95 backdrop-blur-md border-t border-neutral-200/90 transition-all`}
    >
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex flex-col xl:flex-row items-center justify-between gap-2.5 sm:gap-3 flex-wrap">
        {/* Left: Loaded count & info */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-neutral-600 shrink-0">
          <span className="font-bold text-neutral-900">
            Loaded {loadedCount} of {total} {itemLabel}
          </span>
          {typeof matchedCount === 'number' && matchedCount > 0 && (
            <span className="badge-success text-[11px] font-semibold">
              {matchedCount} {matchedLabel}
            </span>
          )}
          <span className="text-neutral-300">·</span>
          <span className="text-neutral-500">
            Page {page} of {totalPages}
          </span>
          {!hasMore && (
            <span className="text-[11px] text-neutral-400 font-medium">(All loaded)</span>
          )}
        </div>

        {/* Middle: Page numbers (1, 2, 3 .. >> , >>>) */}
        {totalPages > 1 && (
          <nav
            aria-label={`${itemLabel} pages`}
            className="flex items-center gap-1 flex-wrap justify-center my-1 xl:my-0"
          >
            {/* <<< First page */}
            <button
              type="button"
              disabled={page === 1 || loading || navigatingPage !== null}
              onClick={() => onGoToPage(1)}
              className="text-xs font-semibold px-2 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="First page (Page 1)"
            >
              {'<<<'}
            </button>

            {/* << Back 5 pages */}
            <button
              type="button"
              disabled={page <= 1 || loading || navigatingPage !== null}
              onClick={() => onGoToPage(Math.max(1, page - 5))}
              className="text-xs font-semibold px-2 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="Jump back 5 pages"
            >
              {'<<'}
            </button>

            {/* < Previous page */}
            <button
              type="button"
              disabled={page <= 1 || loading || navigatingPage !== null}
              onClick={() => onGoToPage(page - 1)}
              className="text-xs font-semibold px-1.5 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="Previous page"
            >
              {'<'}
            </button>

            {/* Page Number Buttons & Ellipsis */}
            {getPaginationItems(page, totalPages).map((item, idx) => {
              if (item === '...') {
                const isLeftEllipsis = idx === 1;
                const jumpTarget = isLeftEllipsis
                  ? Math.max(1, page - 5)
                  : Math.min(totalPages, page + 5);
                return (
                  <button
                    key={`ellipsis-${idx}`}
                    type="button"
                    disabled={loading || navigatingPage !== null}
                    onClick={() => onGoToPage(jumpTarget)}
                    className="text-xs font-bold text-neutral-400 hover:text-neutral-800 hover:bg-neutral-100 px-1.5 h-7 rounded-md transition cursor-pointer select-none"
                    title={isLeftEllipsis ? 'Jump back 5 pages' : 'Jump forward 5 pages'}
                  >
                    ..
                  </button>
                );
              }

              const isActive = item === page;
              const isNavigating = navigatingPage === item;

              return (
                <button
                  key={`page-${item}`}
                  type="button"
                  disabled={isActive || loading || navigatingPage !== null}
                  onClick={() => onGoToPage(item)}
                  className={`text-xs h-7 min-w-[28px] px-2 rounded-md flex items-center justify-center transition cursor-pointer ${
                    isActive
                      ? 'bg-neutral-950 text-white font-bold shadow-xs'
                      : 'font-medium text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100'
                  }`}
                  title={`Go to page ${item}`}
                >
                  {isNavigating ? (
                    <span className="inline-block w-3 h-3 border-2 border-neutral-400 border-t-neutral-900 rounded-full animate-spin" />
                  ) : (
                    item
                  )}
                </button>
              );
            })}

            {/* > Next page */}
            <button
              type="button"
              disabled={page >= totalPages || loading || navigatingPage !== null}
              onClick={() => onGoToPage(page + 1)}
              className="text-xs font-semibold px-1.5 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="Next page"
            >
              {'>'}
            </button>

            {/* >> Forward 5 pages */}
            <button
              type="button"
              disabled={page >= totalPages || loading || navigatingPage !== null}
              onClick={() => onGoToPage(Math.min(totalPages, page + 5))}
              className="text-xs font-semibold px-2 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title="Jump forward 5 pages"
            >
              {'>>'}
            </button>

            {/* >>> Last page */}
            <button
              type="button"
              disabled={page >= totalPages || loading || navigatingPage !== null}
              onClick={() => onGoToPage(totalPages)}
              className="text-xs font-semibold px-2 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:hover:bg-transparent transition cursor-pointer disabled:cursor-not-allowed"
              title={`Last page (Page ${totalPages})`}
            >
              {'>>>'}
            </button>

            {/* Direct Page Input for quick jump */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const target = parseInt(jumpInput, 10);
                if (!Number.isNaN(target) && target >= 1 && target <= totalPages) {
                  onGoToPage(target);
                  setJumpInput('');
                }
              }}
              className="hidden 2xl:flex items-center gap-1 ml-2 text-xs text-neutral-500"
            >
              <span className="text-[11px] font-medium text-neutral-400">Go:</span>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="#"
                className="w-12 h-6 px-1 text-xs text-center border border-neutral-200 rounded-md bg-white focus:outline-none focus:border-neutral-900"
                title={`Type page (1-${totalPages}) and press Enter`}
              />
            </form>
          </nav>
        )}

        {/* Right: Controls (Top, Load More, Smart Icon Toggle) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="btn-pill-secondary text-xs px-3 py-1 flex items-center gap-1 cursor-pointer"
            title="Scroll back to top"
          >
            <span>↑</span> Top
          </button>

          {hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="btn-pill-primary text-xs px-4 py-1 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? (
                <>
                  <span className="inline-block w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Loading…</span>
                </>
              ) : (
                <>
                  <span>Load More</span>
                  <span className="text-[10px]">↓</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-xs text-neutral-400 font-medium px-2 py-1">✓ Caught up</span>
          )}

          {/* Always Visible / Normal Toggle: Smart Icon Button (no green dot) */}
          <button
            type="button"
            onClick={onTogglePin}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
              pinPagination
                ? 'bg-neutral-950 text-white shadow-xs hover:bg-neutral-800'
                : 'btn-pill-secondary text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100'
            }`}
            title={
              pinPagination
                ? 'Pagination pinned: always visible (click to switch to normal scroll)'
                : 'Keep pagination bar visible all the time'
            }
            aria-label={
              pinPagination
                ? 'Pagination pinned: always visible'
                : 'Keep pagination bar visible all the time'
            }
          >
            <PaginationDockIcon className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}

export function FloatingPaginationToggle({
  show,
  onTogglePin,
}: {
  show: boolean;
  onTogglePin: () => void;
}) {
  if (!show) return null;

  return (
    <div className="fixed bottom-5 right-5 z-40">
      <button
        type="button"
        onClick={onTogglePin}
        className="w-10 h-10 rounded-full bg-white/95 hover:bg-neutral-50 text-neutral-800 hover:text-neutral-950 border border-neutral-200/90 shadow-lg backdrop-blur-md flex items-center justify-center transition cursor-pointer hover:scale-105 active:scale-95 group"
        title="Keep pagination bar visible all the time"
        aria-label="Keep pagination bar visible all the time"
      >
        <PaginationDockIcon className="w-5 h-5 text-neutral-700 group-hover:text-neutral-950" />
      </button>
    </div>
  );
}
