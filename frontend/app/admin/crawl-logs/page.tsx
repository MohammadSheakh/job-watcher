'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { safeExternalUrl } from '../../../lib/external-url';
import { useAdminApi } from '../../../lib/admin-api';
import { PaginationBar, FloatingPaginationToggle } from '../../../lib/pagination-bar';
import { CrawlLogMaintenanceModal } from '../../../lib/crawl-log-maintenance-modal';

interface CrawlLogRow {
  id: string;
  companyId: string;
  companyName: string;
  careerUrl: string | null;
  websiteUrl: string | null;
  recommendedAction: string | null;
  checkedAt: string;
  success: boolean;
  jobsFound: number;
  httpStatus: number | null;
  durationMs: number | null;
  crawlerType: string | null;
  jobsCreated: number | null;
  jobsUpdated: number | null;
  actionTaken: string | null;
  error: string | null;
}

interface CrawlLogPage {
  total: number;
  page: number;
  pageSize: number;
  rows: CrawlLogRow[];
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatDuration(ms: number | null): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function getActionDescription(
  action: string | null,
  error: string | null,
  status: number | null,
): { label: string; tip: string; tone: 'neutral' | 'warning' | 'alert' } {
  if (
    action === 'CUSTOM_ADAPTER_REQUIRED' ||
    status === 403 ||
    /403|challenge|captcha|cloudflare|waf/i.test(error ?? '')
  ) {
    return {
      label: 'CUSTOM_ADAPTER_REQUIRED',
      tip: 'Access challenge or bot protection detected. Review an allowed source or dedicated adapter; do not bypass access protections.',
      tone: 'alert',
    };
  }
  if (action === 'FIND_CAREER_PAGE' || status === 404 || /404|not found/i.test(error ?? '')) {
    return {
      label: 'FIND_CAREER_PAGE',
      tip: 'Career page URL returned 404 Not Found. Inspect official website to update the career URL.',
      tone: 'warning',
    };
  }
  if (/timeout/i.test(error ?? '')) {
    return {
      label: 'RETRY_LATER',
      tip: 'Network connection exceeded the 20-second timeout budget. Review connectivity and retry through the normal crawl workflow.',
      tone: 'warning',
    };
  }
  if (action === 'MONITOR_READY') {
    return {
      label: 'MONITOR_READY',
      tip: 'Career page crawled and parsed cleanly. Monitoring eligibility depends on the current company settings.',
      tone: 'neutral',
    };
  }
  return {
    label: action ?? 'REVIEW_REQUIRED',
    tip: 'Review error diagnostics and verify company career portal settings.',
    tone: 'warning',
  };
}

export default function AdminCrawlLogsPage() {
  const api = useAdminApi();

  // Filter state
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [successFilter, setSuccessFilter] = useState<'all' | 'success' | 'failure'>('all');

  // Data & pagination state (aligned with /admin/candidates, /admin/jobs, /admin/companies)
  const [rows, setRows] = useState<CrawlLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [navigatingPage, setNavigatingPage] = useState<number | null>(null);
  const [error, setError] = useState('');

  // Diagnostic drawer & maintenance modal state
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);

  // Toggle state to keep bottom pagination bar visible at all times vs normal scroll
  const [pinPagination, setPinPagination] = useState(false);
  const [isBarInView, setIsBarInView] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const requestId = useRef(0);
  const pageSize = 25;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasMore = page < totalPages && rows.length < total;

  // Restore pagination pin preference from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('admin_pin_pagination');
      if (saved !== null) {
        setPinPagination(saved === 'true');
      }
    } catch {
      // Storage access restrictions
    }
  }, []);

  const togglePinPagination = () => {
    setPinPagination((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('admin_pin_pagination', String(next));
      } catch {
        // Storage access restrictions
      }
      return next;
    });
  };

  // Track if pagination bar is in view when in normal mode
  useEffect(() => {
    if (pinPagination) {
      setIsBarInView(true);
      return;
    }
    const bar = barRef.current;
    if (!bar) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsBarInView(entry?.isIntersecting ?? false);
      },
      { threshold: 0.1 },
    );

    observer.observe(bar);
    return () => observer.disconnect();
  }, [pinPagination, rows.length]);

  // Debounce search input to prevent excessive requests while typing
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === search) return;
    const timer = setTimeout(() => {
      setSearch(trimmed);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  const buildQuery = useCallback(
    (targetPage: number) => {
      const query = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });
      if (search) query.set('search', search);
      if (successFilter === 'success') query.set('success', 'true');
      if (successFilter === 'failure') query.set('success', 'false');
      return query.toString();
    },
    [search, successFilter],
  );

  // Load initial page (Page 1) when filters change or after purge
  const loadInitial = useCallback(
    async (signal?: AbortSignal) => {
      const id = ++requestId.current;
      setLoading(true);
      setError('');

      try {
        const res = await api<CrawlLogPage>(`/admin/crawl-logs?${buildQuery(1)}`, { signal });
        if (signal?.aborted || id !== requestId.current) return;

        setRows(res.rows);
        setTotal(res.total);
        setPage(1);
        setExpandedIds(new Set());
      } catch (err) {
        if (signal?.aborted || id !== requestId.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load crawler logs.');
      } finally {
        if (!signal?.aborted && id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [api, buildQuery],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadInitial(controller.signal);
    return () => {
      controller.abort();
      requestId.current += 1;
    };
  }, [loadInitial]);

  // Load more for infinite scroll
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || navigatingPage !== null || !hasMore) return;
    const nextPage = page + 1;
    const id = requestId.current;
    setLoadingMore(true);

    try {
      const res = await api<CrawlLogPage>(`/admin/crawl-logs?${buildQuery(nextPage)}`);
      if (id !== requestId.current) return;

      setRows((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const novel = res.rows.filter((r) => !existingIds.has(r.id));
        return [...prev, ...novel];
      });
      setTotal(res.total);
      setPage(nextPage);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load more crawler logs.');
    } finally {
      if (id === requestId.current) {
        setLoadingMore(false);
      }
    }
  }, [api, buildQuery, hasMore, loading, loadingMore, navigatingPage, page]);

  // Direct page jump
  const goToPage = useCallback(
    async (targetPage: number) => {
      if (
        targetPage < 1 ||
        targetPage > totalPages ||
        targetPage === page ||
        loading ||
        loadingMore ||
        navigatingPage !== null
      ) {
        return;
      }

      const id = ++requestId.current;
      setNavigatingPage(targetPage);
      setError('');

      try {
        const res = await api<CrawlLogPage>(`/admin/crawl-logs?${buildQuery(targetPage)}`);
        if (id !== requestId.current) return;

        setRows(res.rows);
        setTotal(res.total);
        setPage(targetPage);
        setExpandedIds(new Set());
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err.message : `Failed to load page ${targetPage}.`);
      } finally {
        if (id === requestId.current) {
          setNavigatingPage(null);
        }
      }
    },
    [api, buildQuery, loading, loadingMore, navigatingPage, page, totalPages],
  );

  // Sentinel IntersectionObserver for infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0]?.isIntersecting &&
          hasMore &&
          !loading &&
          !loadingMore &&
          navigatingPage === null
        ) {
          void loadMore();
        }
      },
      { rootMargin: '300px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, navigatingPage, loadMore]);

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className={`max-w-6xl ${pinPagination ? 'pb-28 sm:pb-24' : 'pb-12'}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Crawler</h1>
          <p className="text-sm text-neutral-500 mt-1">Recent career-page checks</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMaintenanceOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200/80 hover:border-rose-600 transition shadow-xs cursor-pointer"
            title="Permanently purge all crawl logs from PostgreSQL"
          >
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2m-6 5v6m4-6v6" />
            </svg>
            <span>Purge All Crawl Logs</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 px-4 py-3 text-xs text-neutral-600 font-mono mb-6">
        This page is monitoring only. Run the crawler through the scheduled worker or npm run
        crawl:daily.
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-end gap-3 mb-8">
        <div className="w-full sm:w-80">
          <label
            htmlFor="crawl-logs-search"
            className="text-xs font-semibold text-neutral-500 mb-1"
          >
            Search
          </label>
          <input
            id="crawl-logs-search"
            type="search"
            maxLength={120}
            value={searchInput}
            onChange={(e) => {
              const next = e.target.value;
              setSearchInput(next);
              if (!next.trim()) {
                setSearch('');
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setSearch(searchInput.trim());
              }
            }}
            placeholder="Search company name…"
            className="input-clean"
          />
        </div>

        <div className="w-full sm:w-48">
          <label
            htmlFor="crawl-logs-outcome"
            className="text-xs font-semibold text-neutral-500 mb-1"
          >
            Outcome
          </label>
          <select
            id="crawl-logs-outcome"
            value={successFilter}
            onChange={(e) => setSuccessFilter(e.target.value as 'all' | 'success' | 'failure')}
            className="select-clean"
          >
            <option value="all">All crawl outcomes</option>
            <option value="success">Success only</option>
            <option value="failure">Failures only</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 mb-6" role="alert">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </div>
      )}

      {loading && rows.length === 0 && (
        <p className="py-8 text-sm text-neutral-400">Loading crawl logs…</p>
      )}

      {(!loading || rows.length > 0) && !error && (
        <>
          {rows.length === 0 ? (
            <div className="py-12 text-center text-sm text-neutral-400 border border-neutral-100 rounded-2xl">
              No crawl logs recorded matching the criteria.
            </div>
          ) : (
            <div className="w-full overflow-x-auto mb-6">
              <table className="table-clean w-full">
                <thead>
                  <tr>
                    <th>COMPANY</th>
                    <th>CHECKED</th>
                    <th>STATUS</th>
                    <th>JOBS FOUND</th>
                    <th>ERROR / ACTION</th>
                    <th className="text-right">DETAILS</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((log) => {
                    const isExpanded = expandedIds.has(log.id);
                    const actionInfo = getActionDescription(
                      log.actionTaken,
                      log.error,
                      log.httpStatus,
                    );

                    return (
                      <tr key={log.id} className="group hover:bg-neutral-50/50 transition">
                        <td className="max-w-[220px]">
                          <Link
                            href={`/admin/companies/${encodeURIComponent(log.companyId)}`}
                            className="font-semibold text-neutral-900 hover:underline block"
                          >
                            {log.companyName}
                          </Link>
                          {safeExternalUrl(log.careerUrl) ? (
                            <a
                              href={safeExternalUrl(log.careerUrl)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-neutral-400 hover:text-neutral-700 transition"
                            >
                              Career page ↗
                            </a>
                          ) : null}
                        </td>

                        <td className="whitespace-nowrap text-xs text-neutral-500">
                          {formatDate(log.checkedAt)}
                        </td>

                        <td>
                          <div className="flex items-center gap-1.5">
                            <span className={log.success ? 'badge-success' : 'badge-danger'}>
                              {log.success ? 'Success' : 'Failed'}
                            </span>
                            {log.httpStatus && (
                              <span className="font-mono text-xs text-neutral-400">
                                {log.httpStatus}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="text-xs text-neutral-800">
                          {log.success ? (
                            <div>
                              <span className="font-semibold">{log.jobsFound}</span>
                              <span className="text-[11px] text-neutral-400 ml-1.5">
                                ({log.jobsCreated ?? 0} new)
                              </span>
                            </div>
                          ) : (
                            <span className="text-neutral-400">0</span>
                          )}
                        </td>

                        <td className="text-xs text-neutral-600 max-w-[260px]">
                          {log.error ? (
                            <span className="text-rose-600 font-mono text-[11px] truncate block">
                              {log.error}
                            </span>
                          ) : (
                            <span className="text-neutral-400 text-xs font-mono">
                              {actionInfo.label}
                            </span>
                          )}
                        </td>

                        <td className="text-right">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-controls={isExpanded ? `crawl-detail-${log.id}` : undefined}
                            aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${log.companyName}`}
                            onClick={() => toggleExpand(log.id)}
                            className="btn-pill-secondary text-xs px-3 py-1"
                          >
                            {isExpanded ? 'Hide' : 'Details'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Render detail drawers for expanded rows */}
          <div className="space-y-4">
            {rows
              .filter((log) => expandedIds.has(log.id))
              .map((log) => {
                const actionInfo = getActionDescription(log.actionTaken, log.error, log.httpStatus);

                return (
                  <div
                    id={`crawl-detail-${log.id}`}
                    key={`expanded-${log.id}`}
                    className="rounded-2xl border border-neutral-200 bg-neutral-50/50 p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-neutral-900">
                          Crawl Diagnostic · {log.companyName}
                        </h2>
                        <p className="text-xs text-neutral-400">
                          Run ID #{log.id} · Checked at {formatDate(log.checkedAt)}
                        </p>
                      </div>
                      <div className="flex gap-3 text-xs">
                        {safeExternalUrl(log.careerUrl) && (
                          <a
                            href={safeExternalUrl(log.careerUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-neutral-700 hover:text-black hover:underline"
                          >
                            Career page ↗
                          </a>
                        )}
                        {safeExternalUrl(log.websiteUrl) && (
                          <a
                            href={safeExternalUrl(log.websiteUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-neutral-700 hover:text-black hover:underline"
                          >
                            Website ↗
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-3.5 rounded-xl border border-neutral-100 text-xs">
                      <div>
                        <span className="text-neutral-400 block text-[11px] mb-0.5">Engine</span>
                        <span className="font-medium text-neutral-900">
                          {log.crawlerType ?? 'Standard'}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[11px] mb-0.5">
                          HTTP Status
                        </span>
                        <span className="font-mono font-medium text-neutral-900">
                          {log.httpStatus ?? '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[11px] mb-0.5">Duration</span>
                        <span className="font-mono font-medium text-neutral-900">
                          {formatDuration(log.durationMs)}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-400 block text-[11px] mb-0.5">
                          Jobs Result
                        </span>
                        <span className="font-medium text-neutral-900">
                          {log.jobsFound} found ({log.jobsCreated ?? 0} new, {log.jobsUpdated ?? 0}{' '}
                          updated)
                        </span>
                      </div>
                    </div>

                    <div
                      className={`p-3 rounded-xl text-xs ${
                        actionInfo.tone === 'alert'
                          ? 'bg-rose-50 text-rose-800 border border-rose-100'
                          : actionInfo.tone === 'warning'
                            ? 'bg-amber-50 text-amber-800 border border-amber-100'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-100'
                      }`}
                    >
                      <span className="font-bold">{actionInfo.label}:</span> {actionInfo.tip}
                    </div>

                    {log.error && (
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                          Raw Diagnostics
                        </span>
                        <pre className="p-3 bg-neutral-900 text-neutral-200 rounded-xl text-xs font-mono whitespace-pre-wrap break-all overflow-x-auto">
                          {log.error}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>

          {/* Scrolling Sentinel for Lazy Loading / Infinite Scroll */}
          <div ref={sentinelRef} className="h-6" />

          {/* Loading More Indicator */}
          {loadingMore && (
            <div className="py-4 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
              <span className="inline-block w-3.5 h-3.5 border-2 border-neutral-300 border-t-black rounded-full animate-spin" />
              Loading more crawl logs…
            </div>
          )}

          {/* End of list message */}
          {!hasMore && rows.length > 0 && !loadingMore && (
            <div className="py-4 text-center text-xs text-neutral-400">
              All {total} crawl logs loaded
            </div>
          )}
        </>
      )}

      {/* Sticky Bottom Pagination & Status Bar */}
      {(!loading || rows.length > 0) && rows.length > 0 && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          loadedCount={rows.length}
          itemLabel={total === 1 ? 'crawl log' : 'crawl logs'}
          hasMore={hasMore}
          loading={loading}
          loadingMore={loadingMore}
          navigatingPage={navigatingPage}
          pinPagination={pinPagination}
          onTogglePin={togglePinPagination}
          onLoadMore={() => void loadMore()}
          onGoToPage={(p) => void goToPage(p)}
          barRef={barRef}
          isInsideAdmin={true}
        />
      )}

      {/* Floating Toggle Button: shown in bottom-right corner when bar is not pinned and not currently in view */}
      <FloatingPaginationToggle
        show={!pinPagination && !isBarInView && rows.length > 0}
        onTogglePin={togglePinPagination}
      />

      {/* Enterprise Crawl Log Purge Modal */}
      <CrawlLogMaintenanceModal
        isOpen={maintenanceOpen}
        onClose={() => setMaintenanceOpen(false)}
        onSuccess={() => {
          setRows([]);
          setTotal(0);
          setExpandedIds(new Set());
          void loadInitial();
        }}
      />
    </div>
  );
}
