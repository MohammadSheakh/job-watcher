'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAdminApi } from '../../../lib/admin-api';
import { PaginationBar, FloatingPaginationToggle } from '../../../lib/pagination-bar';
import { JobMaintenanceModal } from '../../../lib/job-maintenance-modal';
import {
  CategoriesFiltersModal,
  FloatingCategoriesFiltersButton,
  useScrollPastRef,
} from '../../../lib/floating-filter-modal';

interface JobRow {
  id: string;
  companyId: string;
  companyName: string;
  companyWebsiteUrl: string | null;
  companyCategories: string[];
  companyCategoryDetails?: { name: string; type: string }[];
  jobCategories?: string[];
  jobCategoryDetails?: { name: string; type: string; source: string }[];
  title: string;
  location: string | null;
  workMode: string | null;
  skills: string | null;
  experience: string | null;
  applicationUrl: string | null;
  applicationDeadline: string | null;
  status: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

interface JobPage {
  total: number;
  page: number;
  pageSize: number;
  rows: JobRow[];
}

interface Category {
  id: string;
  name: string;
  type: 'technology' | 'domain' | 'sector' | 'other';
  companyCount: number;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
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

function isPastDeadline(iso: string | null): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now();
}

export default function AdminJobsPage() {
  const api = useAdminApi();
  const [filters, setFilters] = useState({
    search: '',
    technology: '',
    domain: '',
    sector: '',
    categoryScope: 'all' as 'all' | 'job' | 'company',
    status: 'OPEN',
  });
  const [searchInput, setSearchInput] = useState('');
  const [filterPopupOpen, setFilterPopupOpen] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [rows, setRows] = useState<JobRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [navigatingPage, setNavigatingPage] = useState<number | null>(null);
  const [error, setError] = useState('');

  // Toggle state to keep bottom pagination bar visible at all times vs normal scroll
  const [pinPagination, setPinPagination] = useState(false);
  const [isBarInView, setIsBarInView] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const filtersSectionRef = useRef<HTMLDivElement | null>(null);
  const showFloatingFilterBtn = useScrollPastRef(filtersSectionRef);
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

  // Fetch available categories once on mount
  useEffect(() => {
    const controller = new AbortController();
    api<Category[]>('/admin/categories', { signal: controller.signal })
      .then((data) => setCategories(data))
      .catch(() => {});
    return () => controller.abort();
  }, [api]);

  // Load initial page (Page 1) when filters change
  const loadInitial = useCallback(
    async (signal?: AbortSignal) => {
      const id = ++requestId.current;
      setLoading(true);
      setError('');

      const query = new URLSearchParams({
        page: '1',
        pageSize: String(pageSize),
      });
      if (filters.search) query.set('search', filters.search);
      if (filters.status) query.set('status', filters.status);
      if (filters.technology) query.set('technology', filters.technology);
      if (filters.domain) query.set('domain', filters.domain);
      if (filters.sector) query.set('sector', filters.sector);
      if (filters.categoryScope && filters.categoryScope !== 'all') {
        query.set('categoryScope', filters.categoryScope);
      }

      try {
        const data = await api<JobPage>(`/admin/jobs?${query.toString()}`, { signal });
        if (signal?.aborted || id !== requestId.current) return;

        setRows(data.rows);
        setTotal(data.total);
        setPage(1);
      } catch (err) {
        if (signal?.aborted || id !== requestId.current) return;
        setError(err instanceof Error ? err.message : 'Failed to load jobs.');
      } finally {
        if (!signal?.aborted && id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [api, filters],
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
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    const id = requestId.current;
    setLoadingMore(true);

    const query = new URLSearchParams({
      page: String(nextPage),
      pageSize: String(pageSize),
    });
    if (filters.search) query.set('search', filters.search);
    if (filters.status) query.set('status', filters.status);
    if (filters.technology) query.set('technology', filters.technology);
    if (filters.domain) query.set('domain', filters.domain);
    if (filters.sector) query.set('sector', filters.sector);
    if (filters.categoryScope && filters.categoryScope !== 'all') {
      query.set('categoryScope', filters.categoryScope);
    }

    try {
      const data = await api<JobPage>(`/admin/jobs?${query.toString()}`);
      if (id !== requestId.current) return;

      setRows((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const novel = data.rows.filter((r) => !existingIds.has(r.id));
        return [...prev, ...novel];
      });
      setTotal(data.total);
      setPage(nextPage);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load more jobs.');
    } finally {
      if (id === requestId.current) {
        setLoadingMore(false);
      }
    }
  }, [api, filters, hasMore, loading, loadingMore, page]);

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

      const query = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(pageSize),
      });
      if (filters.search) query.set('search', filters.search);
      if (filters.status) query.set('status', filters.status);
      if (filters.technology) query.set('technology', filters.technology);
      if (filters.domain) query.set('domain', filters.domain);
      if (filters.sector) query.set('sector', filters.sector);
      if (filters.categoryScope && filters.categoryScope !== 'all') {
        query.set('categoryScope', filters.categoryScope);
      }

      try {
        const data = await api<JobPage>(`/admin/jobs?${query.toString()}`);
        if (id !== requestId.current) return;

        setRows(data.rows);
        setTotal(data.total);
        setPage(targetPage);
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
    [api, filters, loading, loadingMore, navigatingPage, page, totalPages],
  );

  // Sentinel IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loading && !loadingMore) {
          void loadMore();
        }
      },
      { rootMargin: '300px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMore]);

  function handleFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters((prev) => ({
      ...prev,
      search: searchInput.trim(),
    }));
  }

  function handleReset() {
    setSearchInput('');
    setFilters({
      search: '',
      technology: '',
      domain: '',
      sector: '',
      categoryScope: 'all',
      status: 'OPEN',
    });
  }

  const technologies = categories
    .filter((c) => c.type.toLowerCase() === 'technology')
    .sort((a, b) => a.name.localeCompare(b.name));

  const domains = categories
    .filter((c) => c.type.toLowerCase() === 'domain')
    .sort((a, b) => a.name.localeCompare(b.name));

  const sectors = categories
    .filter((c) => c.type.toLowerCase() === 'sector')
    .sort((a, b) => a.name.localeCompare(b.name));

  const hasActiveFilters = Boolean(
    filters.search ||
    filters.technology ||
    filters.domain ||
    filters.sector ||
    filters.categoryScope !== 'all' ||
    (filters.status && filters.status !== 'OPEN'),
  );

  const activeFiltersCount = [
    Boolean(filters.search),
    Boolean(filters.technology),
    Boolean(filters.domain),
    Boolean(filters.sector),
    filters.categoryScope !== 'all',
    Boolean(filters.status && filters.status !== 'OPEN'),
  ].filter(Boolean).length;

  function renderFilterForm(idPrefix = '', inModal = false) {
    const fieldGridClass = inModal
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-4'
      : 'flex flex-wrap items-end gap-3';

    return (
      <form
        onSubmit={(e) => {
          handleFilter(e);
          if (inModal) setFilterPopupOpen(false);
        }}
        className="space-y-4"
      >
        <div className={fieldGridClass}>
          <div className={inModal ? 'sm:col-span-2' : 'w-full sm:w-60'}>
            <label
              htmlFor={`${idPrefix}job-search`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Search
            </label>
            <input
              id={`${idPrefix}job-search`}
              name="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Job, company, skills"
              className="input-clean"
            />
          </div>

          <div className={inModal ? 'w-full' : 'w-full sm:w-44'}>
            <label
              htmlFor={`${idPrefix}filter-tech`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Technology
            </label>
            <select
              id={`${idPrefix}filter-tech`}
              name="technology"
              value={filters.technology}
              onChange={(e) => setFilters((prev) => ({ ...prev, technology: e.target.value }))}
              className="select-clean"
            >
              <option value="">All technologies</option>
              {technologies.map((t) => (
                <option key={`${idPrefix}${t.id}`} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className={inModal ? 'w-full' : 'w-full sm:w-44'}>
            <label
              htmlFor={`${idPrefix}filter-domain`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Domain
            </label>
            <select
              id={`${idPrefix}filter-domain`}
              name="domain"
              value={filters.domain}
              onChange={(e) => setFilters((prev) => ({ ...prev, domain: e.target.value }))}
              className="select-clean"
            >
              <option value="">All domains</option>
              {domains.map((d) => (
                <option key={`${idPrefix}${d.id}`} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className={inModal ? 'w-full' : 'w-full sm:w-44'}>
            <label
              htmlFor={`${idPrefix}filter-sector`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Sector
            </label>
            <select
              id={`${idPrefix}filter-sector`}
              name="sector"
              value={filters.sector}
              onChange={(e) => setFilters((prev) => ({ ...prev, sector: e.target.value }))}
              className="select-clean"
            >
              <option value="">All sectors</option>
              {sectors.map((s) => (
                <option key={`${idPrefix}${s.id}`} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className={inModal ? 'w-full' : 'w-full sm:w-44'}>
            <label
              htmlFor={`${idPrefix}filter-scope`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Match Scope
            </label>
            <select
              id={`${idPrefix}filter-scope`}
              name="categoryScope"
              value={filters.categoryScope}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  categoryScope: e.target.value as 'all' | 'job' | 'company',
                }))
              }
              className="select-clean"
            >
              <option value="all">Any (Job or Company)</option>
              <option value="job">Job Role Only</option>
              <option value="company">Company Only</option>
            </select>
          </div>

          <div className={inModal ? 'w-full' : 'w-full sm:w-36'}>
            <label
              htmlFor={`${idPrefix}filter-status`}
              className="text-xs font-semibold text-neutral-500 mb-1"
            >
              Status
            </label>
            <select
              id={`${idPrefix}filter-status`}
              name="status"
              value={filters.status}
              onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
              className="select-clean"
            >
              <option value="">All statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </div>

          {!inModal && (
            <div className="flex items-center gap-2">
              <button type="submit" className="btn-pill-primary" disabled={loading}>
                Filter
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="btn-pill-secondary text-xs"
                  disabled={loading}
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>

        {/* Active Filter Chips */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-neutral-400 font-medium">Active filters:</span>
            {filters.search && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-800 text-xs font-medium">
                Search: &quot;{filters.search}&quot;
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setFilters((prev) => ({ ...prev, search: '' }));
                  }}
                  className="hover:text-black ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            {filters.technology && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200">
                Tech: {filters.technology}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, technology: '' }))}
                  className="hover:text-blue-900 ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            {filters.domain && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200">
                Domain: {filters.domain}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, domain: '' }))}
                  className="hover:text-emerald-900 ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            {filters.sector && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 text-xs font-medium border border-purple-200">
                Sector: {filters.sector}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, sector: '' }))}
                  className="hover:text-purple-900 ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            {filters.categoryScope !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 text-xs font-medium border border-violet-200">
                Scope: {filters.categoryScope === 'job' ? 'Job Role Only' : 'Company Only'}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, categoryScope: 'all' }))}
                  className="hover:text-violet-900 ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            {filters.status && filters.status !== 'OPEN' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-800 text-xs font-medium">
                Status: {filters.status}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, status: 'OPEN' }))}
                  className="hover:text-black ml-0.5 cursor-pointer"
                >
                  ✕
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-neutral-400 hover:text-neutral-900 transition underline ml-1 cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </form>
    );
  }

  return (
    <div className={`max-w-6xl ${pinPagination ? 'pb-28 sm:pb-24' : 'pb-12'}`}>
      {/* Header matching Figma image 7 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Jobs</h1>
          <p className="text-sm text-neutral-500 mt-1">Discovered and deduplicated openings</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMaintenanceOpen(true)}
            className="btn-pill-secondary text-xs px-3.5 py-2 font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-neutral-100 transition"
            title="Soft delete or hard delete jobs before fresh crawl"
          >
            <span>⚙️</span>
            <span>Job Lifecycle & Purge</span>
          </button>
        </div>
      </div>

      {/* Filter Row matching Technology, Domain, Sector grouping */}
      <div ref={filtersSectionRef} className="mb-8">
        {renderFilterForm('page-')}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 mb-6" role="alert">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </div>
      )}

      {loading && rows.length === 0 && (
        <p className="py-8 text-sm text-neutral-400">Loading jobs…</p>
      )}

      {(!loading || rows.length > 0) && !error && (
        <>
          {rows.length === 0 ? (
            <div className="py-12 text-center text-sm text-neutral-400 border border-neutral-100 rounded-2xl">
              No jobs found matching the current filters.
            </div>
          ) : (
            <div className="w-full overflow-x-auto mb-6">
              <table className="table-clean w-full">
                <thead>
                  <tr>
                    <th>Job & Company</th>
                    <th>Location</th>
                    <th>Mode</th>
                    <th>Status</th>
                    <th>First Seen</th>
                    <th>Deadline</th>
                    <th className="text-right">Link</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((job) => {
                    const expired = isPastDeadline(job.applicationDeadline);
                    return (
                      <tr key={job.id} className="hover:bg-neutral-50/50 transition">
                        <td className="max-w-[320px]">
                          <div>
                            {job.applicationUrl ? (
                              <a
                                href={job.applicationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-neutral-900 hover:underline block text-sm"
                              >
                                {job.title}
                              </a>
                            ) : (
                              <span className="font-bold text-neutral-900 block text-sm">
                                {job.title}
                              </span>
                            )}
                            <div className="text-xs text-neutral-500 mt-0.5">
                              {job.companyWebsiteUrl ? (
                                <a
                                  href={job.companyWebsiteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline text-neutral-600 font-medium"
                                >
                                  {job.companyName}
                                </a>
                              ) : (
                                <span className="font-medium text-neutral-600">
                                  {job.companyName}
                                </span>
                              )}
                            </div>
                            {/* Job Role categories */}
                            {job.jobCategories && job.jobCategories.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                <span className="text-[10px] font-semibold text-blue-600 mr-0.5">
                                  Job:
                                </span>
                                {job.jobCategories.map((c) => {
                                  const cat = categories.find(
                                    (item) => item.name.toLowerCase() === c.toLowerCase(),
                                  );
                                  return (
                                    <button
                                      key={`job-${c}`}
                                      type="button"
                                      onClick={() => {
                                        if (cat?.type === 'technology') {
                                          setFilters((prev) => ({
                                            ...prev,
                                            technology: cat.name,
                                            categoryScope: 'job',
                                            page: 1,
                                          }));
                                        } else if (cat?.type === 'domain') {
                                          setFilters((prev) => ({
                                            ...prev,
                                            domain: cat.name,
                                            categoryScope: 'job',
                                            page: 1,
                                          }));
                                        } else {
                                          setSearchInput(c);
                                          setFilters((prev) => ({
                                            ...prev,
                                            search: c,
                                          }));
                                        }
                                      }}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:border-blue-400 transition cursor-pointer"
                                      title={`Filter by Job Role: ${c}`}
                                    >
                                      {c}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {/* Company categories */}
                            {job.companyCategories.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                <span className="text-[10px] font-semibold text-neutral-400 mr-0.5">
                                  Co:
                                </span>
                                {job.companyCategories.map((c) => {
                                  const cat = categories.find(
                                    (item) => item.name.toLowerCase() === c.toLowerCase(),
                                  );
                                  return (
                                    <button
                                      key={`co-${c}`}
                                      type="button"
                                      onClick={() => {
                                        if (cat?.type === 'technology') {
                                          setFilters((prev) => ({
                                            ...prev,
                                            technology: cat.name,
                                            categoryScope: 'company',
                                            page: 1,
                                          }));
                                        } else if (cat?.type === 'domain') {
                                          setFilters((prev) => ({
                                            ...prev,
                                            domain: cat.name,
                                            categoryScope: 'company',
                                            page: 1,
                                          }));
                                        } else if (cat?.type === 'sector') {
                                          setFilters((prev) => ({
                                            ...prev,
                                            sector: cat.name,
                                            categoryScope: 'company',
                                            page: 1,
                                          }));
                                        } else {
                                          setSearchInput(c);
                                          setFilters((prev) => ({
                                            ...prev,
                                            search: c,
                                          }));
                                        }
                                      }}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-neutral-50 text-neutral-600 border border-neutral-200 hover:border-neutral-400 transition cursor-pointer"
                                      title={`Filter by Company: ${c}`}
                                    >
                                      {c}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="text-xs text-neutral-600 whitespace-nowrap">
                          {job.location || '—'}
                        </td>
                        <td className="text-xs text-neutral-600 whitespace-nowrap">
                          {job.workMode || '—'}
                        </td>
                        <td className="whitespace-nowrap">
                          <span
                            className={job.status === 'OPEN' ? 'badge-success' : 'badge-neutral'}
                          >
                            {job.status}
                          </span>
                        </td>
                        <td className="text-xs text-neutral-500 whitespace-nowrap">
                          {formatDate(job.firstSeenAt)}
                        </td>
                        <td className="text-xs whitespace-nowrap">
                          {job.applicationDeadline ? (
                            <span
                              className={expired ? 'text-rose-600 font-medium' : 'text-neutral-600'}
                            >
                              {formatDate(job.applicationDeadline)}
                              {expired && (
                                <span className="ml-1 text-[10px] text-rose-500">(expired)</span>
                              )}
                            </span>
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-right">
                          {job.applicationUrl ? (
                            <a
                              href={job.applicationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-pill-secondary text-xs px-3 py-1 inline-flex items-center gap-1"
                            >
                              Apply <span>↗</span>
                            </a>
                          ) : (
                            <span className="text-xs text-neutral-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Scrolling Sentinel for Lazy Loading / Infinite Scroll */}
          <div ref={sentinelRef} className="h-6" />

          {/* Loading More Indicator */}
          {loadingMore && (
            <div className="py-4 text-center text-xs text-neutral-500 flex items-center justify-center gap-2">
              <span className="inline-block w-3.5 h-3.5 border-2 border-neutral-300 border-t-black rounded-full animate-spin" />
              Loading more jobs…
            </div>
          )}

          {/* End of list message */}
          {!hasMore && rows.length > 0 && !loadingMore && (
            <div className="py-4 text-center text-xs text-neutral-400">
              All {total} openings loaded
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
          itemLabel={total === 1 ? 'opening' : 'openings'}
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
        show={!pinPagination && !isBarInView && (!loading || rows.length > 0)}
        onTogglePin={togglePinPagination}
      />

      {/* Enterprise Job Maintenance Modal */}
      <JobMaintenanceModal
        isOpen={maintenanceOpen}
        onClose={() => setMaintenanceOpen(false)}
        onSuccess={() => {
          void loadInitial();
        }}
      />

      {/* Floating Top-Right Filter Button */}
      <FloatingCategoriesFiltersButton
        show={showFloatingFilterBtn}
        activeFiltersCount={activeFiltersCount}
        onClick={() => setFilterPopupOpen(true)}
      />

      {/* Categories & Filters Pop-up Modal */}
      <CategoriesFiltersModal
        isOpen={filterPopupOpen}
        onClose={() => setFilterPopupOpen(false)}
        onApplyAndClose={() => {
          setFilters((prev) => ({ ...prev, search: searchInput.trim() }));
          setFilterPopupOpen(false);
        }}
        title="Filter Jobs"
        subtitle="Filter discovered openings by search, technology, domain, sector, scope, and status"
        total={total}
        summaryText={
          total === 1 ? 'opening matches current filters' : 'openings match current filters'
        }
        hasActiveFilters={hasActiveFilters}
        onReset={handleReset}
        applyLabel="Filter Jobs"
      >
        {renderFilterForm('modal-', true)}
      </CategoriesFiltersModal>
    </div>
  );
}
