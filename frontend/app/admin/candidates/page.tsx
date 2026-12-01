'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAdminApi } from '../../../lib/admin-api';
import type { CandidateAdminRecord } from '../../../lib/candidate-admin';
import { PaginationBar, FloatingPaginationToggle } from '../../../lib/pagination-bar';

export default function AdminCandidatesPage() {
  const api = useAdminApi();
  const [candidates, setCandidates] = useState<CandidateAdminRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Pagination & infinite scroll state
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [navigatingPage, setNavigatingPage] = useState<number | null>(null);
  const [visibleRows, setVisibleRows] = useState<CandidateAdminRecord[]>([]);

  // Toggle state to keep bottom pagination bar visible at all times vs normal scroll
  const [pinPagination, setPinPagination] = useState(false);
  const [isBarInView, setIsBarInView] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const pageSize = 25;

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
  }, [pinPagination, visibleRows.length]);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const list = await api<CandidateAdminRecord[]>('/admin/candidates', { signal });
        setCandidates(list);
      } catch (reason) {
        if (!signal?.aborted) {
          setError(reason instanceof Error ? reason.message : 'Failed to load candidates.');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [api],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((candidate) => {
      if (statusFilter === 'active' && !candidate.active) return false;
      if (statusFilter === 'inactive' && candidate.active) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matchName = candidate.name.toLowerCase().includes(q);
        const matchEmail = candidate.email.toLowerCase().includes(q);
        const matchExpertise = candidate.expertise?.toLowerCase().includes(q) ?? false;
        const matchSkills = candidate.skills?.toLowerCase().includes(q) ?? false;
        return matchName || matchEmail || matchExpertise || matchSkills;
      }
      return true;
    });
  }, [candidates, search, statusFilter]);

  const total = filteredCandidates.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasMore = page < totalPages && visibleRows.length < total;

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setPage(1);
    setVisibleRows(filteredCandidates.slice(0, pageSize));
  }, [filteredCandidates]);

  // Load more for infinite scroll
  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    const nextBatch = filteredCandidates.slice((nextPage - 1) * pageSize, nextPage * pageSize);

    setVisibleRows((prev) => [...prev, ...nextBatch]);
    setPage(nextPage);
    setLoadingMore(false);
  }, [filteredCandidates, hasMore, loading, loadingMore, page]);

  // Direct page jump
  const goToPage = useCallback(
    (targetPage: number) => {
      if (targetPage < 1 || targetPage > totalPages || targetPage === page || loading) return;
      setNavigatingPage(targetPage);
      const pageBatch = filteredCandidates.slice(
        (targetPage - 1) * pageSize,
        targetPage * pageSize,
      );
      setVisibleRows(pageBatch);
      setPage(targetPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setNavigatingPage(null);
    },
    [filteredCandidates, loading, page, totalPages],
  );

  // Sentinel IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loading && !loadingMore) {
          loadMore();
        }
      },
      { rootMargin: '300px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, loadMore]);

  return (
    <div className={`max-w-6xl ${pinPagination ? 'pb-28 sm:pb-24' : 'pb-12'}`}>
      {/* Header matching Figma image 9 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Candidates</h1>
          <p className="text-sm text-neutral-500 mt-1">Profiles used by the matching engine</p>
        </div>
        <Link href="/admin/candidates/new" className="btn-pill-primary">
          + Add Candidate
        </Link>
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-end gap-3 mb-8">
        <div className="w-full sm:w-80">
          <label className="text-xs font-semibold text-neutral-500 mb-1">Search</label>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name, email, or skills…"
            className="input-clean"
          />
        </div>
        <div className="w-full sm:w-48">
          <label className="text-xs font-semibold text-neutral-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="select-clean"
          >
            <option value="all">All statuses ({candidates.length})</option>
            <option value="active">Active ({candidates.filter((c) => c.active).length})</option>
            <option value="inactive">
              Inactive ({candidates.filter((c) => !c.active).length})
            </option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 mb-6" role="alert">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </div>
      )}

      {loading && visibleRows.length === 0 && (
        <p className="py-8 text-sm text-neutral-400">Loading candidates…</p>
      )}

      {(!loading || visibleRows.length > 0) && !error && (
        <>
          {filteredCandidates.length === 0 ? (
            <div className="py-12 text-center text-sm text-neutral-400 border border-neutral-100 rounded-2xl">
              No candidates found matching the criteria.
            </div>
          ) : (
            <div className="w-full overflow-x-auto mb-6">
              <table className="table-clean">
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Expertise</th>
                    <th>Experience</th>
                    <th>Threshold</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((candidate) => (
                    <tr key={candidate.id} className="hover:bg-neutral-50/50 transition">
                      <td>
                        <Link
                          href={`/admin/candidates/${encodeURIComponent(candidate.id)}`}
                          className="font-bold text-neutral-900 hover:underline block"
                        >
                          {candidate.name}
                        </Link>
                        <span className="text-xs text-neutral-500">{candidate.email}</span>
                      </td>
                      <td className="text-sm text-neutral-800">
                        {candidate.expertise || '—'}
                        {candidate.skills && (
                          <div className="text-xs text-neutral-400 mt-0.5 line-clamp-1">
                            {candidate.skills}
                          </div>
                        )}
                      </td>
                      <td className="text-xs text-neutral-600 whitespace-nowrap">
                        <span className="badge-neutral">
                          {candidate.experienceLevel || 'Not set'}
                        </span>
                        {candidate.experienceYears != null && (
                          <span className="ml-1.5 text-neutral-500">
                            ({candidate.experienceYears}y)
                          </span>
                        )}
                      </td>
                      <td className="text-sm font-mono text-neutral-700 whitespace-nowrap">
                        {candidate.minimumMatchScore}%
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={candidate.active ? 'badge-success' : 'badge-neutral'}>
                          {candidate.active ? 'Active' : 'Inactive'}
                        </span>
                        {candidate.hasPassword ? (
                          <span className="badge-neutral ml-1.5 text-[10px]">Password</span>
                        ) : null}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <Link
                          href={`/admin/candidates/${encodeURIComponent(candidate.id)}`}
                          className="text-xs font-semibold text-neutral-900 hover:underline"
                        >
                          Edit →
                        </Link>
                      </td>
                    </tr>
                  ))}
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
              Loading more candidates…
            </div>
          )}

          {/* End of list message */}
          {!hasMore && visibleRows.length > 0 && !loadingMore && (
            <div className="py-4 text-center text-xs text-neutral-400">
              All {total} candidates loaded
            </div>
          )}
        </>
      )}

      {/* Sticky Bottom Pagination & Status Bar */}
      {(!loading || visibleRows.length > 0) && visibleRows.length > 0 && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          loadedCount={visibleRows.length}
          itemLabel={total === 1 ? 'candidate' : 'candidates'}
          hasMore={hasMore}
          loading={loading}
          loadingMore={loadingMore}
          navigatingPage={navigatingPage}
          pinPagination={pinPagination}
          onTogglePin={togglePinPagination}
          onLoadMore={loadMore}
          onGoToPage={goToPage}
          barRef={barRef}
          isInsideAdmin={true}
        />
      )}

      {/* Floating Toggle Button: shown in bottom-right corner when bar is not pinned and not currently in view */}
      <FloatingPaginationToggle
        show={!pinPagination && !isBarInView && (!loading || visibleRows.length > 0)}
        onTogglePin={togglePinPagination}
      />
    </div>
  );
}
