'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAdminApi } from '../../../../lib/admin-api';
import {
  calcPct,
  formatInt,
  type AdminTaxonomyAnalytics,
  type CategoryAttributionRow,
  type JobStatusFilter,
  type MatchScopeMode,
} from '../../../../lib/analytics-types';
import { HonestyScorecard } from './analytics-charts';

type DimensionFilter = 'all' | 'technology' | 'domain' | 'sector';

const DIMENSION_LABELS: Record<'technology' | 'domain' | 'sector', string> = {
  technology: 'Technology',
  domain: 'Domain',
  sector: 'Sector',
};

function buildJobsDrilldownHref(
  category: CategoryAttributionRow,
  scope: MatchScopeMode,
  jobStatus: JobStatusFilter,
): string {
  const params = new URLSearchParams();
  if (category.type === 'technology' || category.type === 'domain' || category.type === 'sector') {
    params.set(category.type, category.name);
  }
  if (scope !== 'all') {
    params.set('categoryScope', scope);
  }
  if (jobStatus !== 'ALL') {
    params.set('status', jobStatus);
  }
  const qs = params.toString();
  return qs ? `/admin/jobs?${qs}` : '/admin/jobs';
}

function getScopeCount(row: CategoryAttributionRow, scope: MatchScopeMode): number {
  if (scope === 'job') return row.scopeJobOnlyJobs;
  if (scope === 'company') return row.scopeCompanyOnlyJobs;
  return row.scopeAllJobs;
}

export function TaxonomyAnalyticsPanel() {
  const api = useAdminApi();
  const [jobStatus, setJobStatus] = useState<JobStatusFilter>('OPEN');
  const [matchScope, setMatchScope] = useState<MatchScopeMode>('all');
  const [dimensionFilter, setDimensionFilter] = useState<DimensionFilter>('all');
  const [matrixMode, setMatrixMode] = useState<'direct' | 'all'>('direct');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const [data, setData] = useState<AdminTaxonomyAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  const loadTaxonomy = useCallback(
    async (signal?: AbortSignal, isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const res = await api<AdminTaxonomyAnalytics>(
          `/admin/analytics/taxonomy?jobStatus=${jobStatus}`,
          { signal },
        );
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Taxonomy analytics could not be loaded.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [api, jobStatus],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTaxonomy(controller.signal, false);
    return () => controller.abort();
  }, [loadTaxonomy, retryTick]);

  const meaningfulCategories = useMemo(() => {
    if (!data) return [];
    return data.categories.filter((c) => c.type !== 'other' && c.name.toLowerCase() !== 'other');
  }, [data]);

  const otherCategory = useMemo(() => {
    if (!data) return null;
    return (
      data.categories.find((c) => c.type === 'other' || c.name.toLowerCase() === 'other') ?? null
    );
  }, [data]);

  const visibleCategories = useMemo(() => {
    const filtered =
      dimensionFilter === 'all'
        ? meaningfulCategories
        : meaningfulCategories.filter((c) => c.type === dimensionFilter);

    return [...filtered].sort(
      (a, b) =>
        getScopeCount(b, matchScope) - getScopeCount(a, matchScope) ||
        b.totalCompanies - a.totalCompanies ||
        a.name.localeCompare(b.name),
    );
  }, [dimensionFilter, matchScope, meaningfulCategories]);

  const activeCategory = useMemo(() => {
    return (
      visibleCategories.find((c) => c.categoryId === selectedCategoryId) ??
      visibleCategories[0] ??
      null
    );
  }, [selectedCategoryId, visibleCategories]);

  const maxCategoryValue = useMemo(() => {
    return Math.max(1, ...visibleCategories.map((c) => getScopeCount(c, matchScope)));
  }, [matchScope, visibleCategories]);

  const anomalies = useMemo(() => {
    const zeroJobCategories = meaningfulCategories.filter(
      (c) => c.totalCompanies > 0 && c.scopeAllJobs === 0,
    );
    const inheritanceOnlyCategories = meaningfulCategories.filter(
      (c) => c.scopeAllJobs > 0 && c.scopeJobOnlyJobs === 0,
    );
    const zeroCompanyCategories = meaningfulCategories.filter((c) => c.totalCompanies === 0);
    return { zeroJobCategories, inheritanceOnlyCategories, zeroCompanyCategories };
  }, [meaningfulCategories]);

  const matrixLookup = useMemo(() => {
    const map = new Map<string, { direct: number; all: number }>();
    if (!data) return { map, maxVal: 1 };
    let maxVal = 1;
    for (const pair of data.techDomainMatrix.pairs) {
      map.set(`${pair.technology}::${pair.domain}`, {
        direct: pair.directCount,
        all: pair.allScopeCount,
      });
      const val = matrixMode === 'direct' ? pair.directCount : pair.allScopeCount;
      if (val > maxVal) maxVal = val;
    }
    return { map, maxVal };
  }, [data, matrixMode]);

  if (loading && !data) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-36 rounded-[10px] border border-neutral-200 bg-neutral-50 animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-[10px] border border-neutral-200 bg-neutral-50 animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="rounded-[10px] border border-rose-200 bg-rose-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        role="alert"
      >
        <div>
          <p className="text-sm font-semibold text-rose-800">
            Failed to compute taxonomy analytics
          </p>
          <p className="text-xs text-rose-700 mt-0.5">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => setRetryTick((v) => v + 1)}
          className="btn-pill-secondary text-xs self-start sm:self-auto cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const s = data.scopeSummary;
  const allScopeRate = calcPct(s.scopeAllJobs, s.totalJobs);
  const jobOnlyRate = calcPct(s.scopeJobOnlyJobs, s.totalJobs);
  const bothRate = calcPct(s.bothVerifiedJobs, s.totalJobs);
  const inheritedOnlyRate = calcPct(s.companyInheritedOnlyJobs, s.totalJobs);

  const totalJobSignals = Math.max(
    1,
    data.jobSignalSources.reduce((sum, item) => sum + item.count, 0),
  );
  const totalCompanySignals = Math.max(
    1,
    data.companySignalSources.reduce((sum, item) => sum + item.count, 0),
  );

  return (
    <div className="space-y-6">
      {/* Part 2 Filter & Match Scope Bar */}
      <section
        aria-label="Taxonomy filters"
        className="rounded-[10px] border border-neutral-200 bg-neutral-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
              Job Inventory Slice
            </p>
            <div
              className="inline-flex rounded-full border border-neutral-200 bg-white p-0.5"
              role="group"
              aria-label="Job status filter"
            >
              {(['OPEN', 'CLOSED', 'ALL'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={jobStatus === status}
                  onClick={() => setJobStatus(status)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    jobStatus === status
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {status === 'ALL' ? 'All Jobs' : status}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 mb-1">
              Match Scope Ranking
            </p>
            <div
              className="inline-flex flex-wrap rounded-full border border-neutral-200 bg-white p-0.5"
              role="group"
              aria-label="Match Scope ranking selector"
            >
              {[
                { id: 'all' as const, label: 'Any (Job or Company)' },
                { id: 'job' as const, label: 'Job Role Only' },
                { id: 'company' as const, label: 'Company Only' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={matchScope === opt.id}
                  onClick={() => setMatchScope(opt.id)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    matchScope === opt.id
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-3 text-xs text-neutral-500">
          {otherCategory && (
            <span className="rounded-[8px] border border-neutral-200 bg-white px-2.5 py-1 text-[11px] tabular-nums">
              Placeholder &ldquo;Other&rdquo;:{' '}
              <strong>{formatInt(otherCategory.totalCompanies)}</strong> cos ·{' '}
              <strong>{formatInt(otherCategory.scopeAllJobs)}</strong> jobs
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadTaxonomy(undefined, true)}
            disabled={loading || refreshing}
            className="btn-pill-secondary text-xs px-3.5 py-1.5 cursor-pointer"
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </section>

      {/* Row 1: Match Scope Brutal Honesty Scorecards */}
      <section aria-label="Match Scope attribution summary">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <HonestyScorecard
            eyebrow="Any Scope Reachable (All)"
            headline={`${allScopeRate}%`}
            numerator={s.scopeAllJobs}
            denominator={s.totalJobs}
            unitLabel={`${jobStatus.toLowerCase()} jobs`}
            tone={
              s.totalJobs === 0
                ? 'neutral'
                : s.uncategorizedJobs > s.totalJobs * 0.15
                  ? 'critical'
                  : allScopeRate >= 85
                    ? 'healthy'
                    : 'watch'
            }
            honestNote={`${formatInt(s.uncategorizedJobs)} (${calcPct(
              s.uncategorizedJobs,
              s.totalJobs,
            )}%) have zero meaningful job or company tags.`}
          />

          <HonestyScorecard
            eyebrow="Job Role Only Signal"
            headline={`${jobOnlyRate}%`}
            numerator={s.scopeJobOnlyJobs}
            denominator={s.totalJobs}
            unitLabel="jobs"
            tone={
              s.totalJobs === 0
                ? 'neutral'
                : jobOnlyRate >= 65
                  ? 'healthy'
                  : jobOnlyRate >= 35
                    ? 'watch'
                    : 'critical'
            }
            honestNote={`${formatInt(s.directOnlyJobs)} discovered solely from job text; ${formatInt(
              s.bothVerifiedJobs,
            )} also match parent company.`}
          />

          <HonestyScorecard
            eyebrow="Verified Overlap (Job ∩ Co)"
            headline={`${bothRate}%`}
            numerator={s.bothVerifiedJobs}
            denominator={s.totalJobs}
            unitLabel="jobs"
            tone={
              s.totalJobs === 0
                ? 'neutral'
                : bothRate >= 40
                  ? 'healthy'
                  : bothRate >= 20
                    ? 'watch'
                    : 'critical'
            }
            honestNote="Jobs where extracted role tags independently agree with parent company classification."
          />

          <HonestyScorecard
            eyebrow="Pure Company Fallback"
            headline={`${inheritedOnlyRate}%`}
            numerator={s.companyInheritedOnlyJobs}
            denominator={s.totalJobs}
            unitLabel="jobs"
            tone={
              s.totalJobs === 0
                ? 'neutral'
                : inheritedOnlyRate > 45
                  ? 'critical'
                  : inheritedOnlyRate > 25
                    ? 'watch'
                    : 'healthy'
            }
            honestNote="Jobs carrying zero direct role tags—matched only by inheriting parent company categories."
          />
        </div>
      </section>

      {/* Row 2: Dimension x Match Scope Matrix */}
      <section
        aria-labelledby="dim-scope-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <p className="eyebrow">Scope Attribution by Taxonomy Axis</p>
            <h2 id="dim-scope-heading" className="text-base sm:text-lg font-bold text-neutral-950">
              Technology vs. Domain vs. Sector across Match Scopes
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Exposes whether filtering by Job Role Only collapses an entire axis (e.g., Sectors).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-neutral-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />
              Both Verified
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-neutral-950" aria-hidden="true" />
              Direct Job Only
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
              Company Inherited Only
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-neutral-200" aria-hidden="true" />
              Uncovered
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {data.dimensionScopes.map((dim) => {
            const total = Math.max(1, dim.totalJobs);
            const bothPct = calcPct(dim.bothVerifiedJobs, total);
            const directPct = calcPct(dim.directOnlyJobs, total);
            const compPct = calcPct(dim.companyInheritedOnlyJobs, total);
            const uncovPct = Math.max(
              0,
              Math.round((100 - bothPct - directPct - compPct) * 10) / 10,
            );

            return (
              <div key={dim.dimension} className="space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs">
                  <span className="font-bold text-neutral-950">
                    {DIMENSION_LABELS[dim.dimension]}
                  </span>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 tabular-nums text-neutral-600">
                    <span>
                      Any:{' '}
                      <strong className="text-neutral-950">{formatInt(dim.scopeAllJobs)}</strong> (
                      {calcPct(dim.scopeAllJobs, total)}%)
                    </span>
                    <span>
                      Job Only:{' '}
                      <strong
                        className={
                          dim.scopeJobOnlyJobs === 0 ? 'text-rose-700' : 'text-neutral-950'
                        }
                      >
                        {formatInt(dim.scopeJobOnlyJobs)}
                      </strong>{' '}
                      ({calcPct(dim.scopeJobOnlyJobs, total)}%)
                    </span>
                    <span>
                      Company Only:{' '}
                      <strong className="text-neutral-950">
                        {formatInt(dim.scopeCompanyOnlyJobs)}
                      </strong>{' '}
                      ({calcPct(dim.scopeCompanyOnlyJobs, total)}%)
                    </span>
                  </div>
                </div>

                <div className="h-3.5 w-full rounded-[5px] bg-neutral-100 overflow-hidden flex">
                  {dim.bothVerifiedJobs > 0 && (
                    <div
                      className="h-full bg-emerald-700"
                      style={{ width: `${bothPct}%` }}
                      title={`Both Verified: ${dim.bothVerifiedJobs}`}
                    />
                  )}
                  {dim.directOnlyJobs > 0 && (
                    <div
                      className="h-full bg-neutral-950"
                      style={{ width: `${directPct}%` }}
                      title={`Direct Job Only: ${dim.directOnlyJobs}`}
                    />
                  )}
                  {dim.companyInheritedOnlyJobs > 0 && (
                    <div
                      className="h-full bg-amber-600"
                      style={{ width: `${compPct}%` }}
                      title={`Company Inherited Only: ${dim.companyInheritedOnlyJobs}`}
                    />
                  )}
                  {dim.uncoveredJobs > 0 && (
                    <div
                      className="h-full bg-neutral-200"
                      style={{ width: `${uncovPct}%` }}
                      title={`Uncovered: ${dim.uncoveredJobs}`}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Row 3: Category Attribution Explorer (Tech / Domain / Sector) */}
      <section
        aria-labelledby="category-attribution-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <p className="eyebrow">Category Supply &amp; Attribution</p>
            <h2
              id="category-attribution-heading"
              className="text-base sm:text-lg font-bold text-neutral-950"
            >
              Jobs &amp; Companies by Technology, Domain &amp; Sector
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Ranked by{' '}
              <strong>
                {matchScope === 'all'
                  ? 'Any Scope'
                  : matchScope === 'job'
                    ? 'Job Role Only'
                    : 'Company Only'}
              </strong>
              . Select any bar to inspect signal provenance and drill down.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap rounded-full border border-neutral-200 bg-neutral-50 p-1 self-start lg:self-auto"
            role="group"
            aria-label="Filter category dimension"
          >
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'technology' as const, label: 'Technology' },
              { id: 'domain' as const, label: 'Domain' },
              { id: 'sector' as const, label: 'Sector' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={dimensionFilter === tab.id}
                onClick={() => setDimensionFilter(tab.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  dimensionFilter === tab.id
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {visibleCategories.length === 0 ? (
          <p className="text-xs text-neutral-500 py-6">No categories match this filter.</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Scrollable Ranked Attribution Bars */}
            <div className="lg:col-span-8 space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {visibleCategories.map((cat) => {
                const primaryCount = getScopeCount(cat, matchScope);
                const barWidthPct = Math.max(
                  primaryCount > 0 ? 2 : 0,
                  (primaryCount / maxCategoryValue) * 100,
                );
                const isSelected = activeCategory?.categoryId === cat.categoryId;

                // Segment splits matching selected Match Scope
                let segBoth = 0;
                let segDirect = 0;
                let segCompany = 0;
                if (primaryCount > 0) {
                  if (matchScope === 'all') {
                    segBoth = (cat.bothVerifiedJobs / primaryCount) * 100;
                    segDirect = (cat.directOnlyJobs / primaryCount) * 100;
                    segCompany = (cat.companyInheritedOnlyJobs / primaryCount) * 100;
                  } else if (matchScope === 'job') {
                    segBoth = (cat.bothVerifiedJobs / primaryCount) * 100;
                    segDirect = (cat.directOnlyJobs / primaryCount) * 100;
                  } else {
                    segBoth = (cat.bothVerifiedJobs / primaryCount) * 100;
                    segCompany = (cat.companyInheritedOnlyJobs / primaryCount) * 100;
                  }
                }

                return (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.categoryId)}
                    onFocus={() => setSelectedCategoryId(cat.categoryId)}
                    className={`w-full text-left rounded-[8px] border p-2.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${
                      isSelected
                        ? 'border-neutral-900 bg-neutral-50'
                        : 'border-transparent hover:border-neutral-200 hover:bg-neutral-50/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-neutral-950 truncate">{cat.name}</span>
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-600 shrink-0">
                          {cat.type}
                        </span>
                      </div>
                      <span className="tabular-nums text-neutral-600 shrink-0">
                        <strong className="text-neutral-950">{formatInt(primaryCount)}</strong> jobs
                        · {formatInt(cat.totalCompanies)} cos
                      </span>
                    </div>

                    <div className="h-2.5 w-full rounded-[4px] bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full flex overflow-hidden rounded-[4px]"
                        style={{ width: `${barWidthPct}%` }}
                      >
                        {segBoth > 0 && (
                          <div className="h-full bg-emerald-700" style={{ width: `${segBoth}%` }} />
                        )}
                        {segDirect > 0 && (
                          <div
                            className="h-full bg-neutral-950"
                            style={{ width: `${segDirect}%` }}
                          />
                        )}
                        {segCompany > 0 && (
                          <div
                            className="h-full bg-amber-600"
                            style={{ width: `${segCompany}%` }}
                          />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Category Attribution Inspector */}
            {activeCategory && (
              <aside className="lg:col-span-4 rounded-[10px] border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    Category Inspector · {activeCategory.type}
                  </p>
                  <h3 className="text-lg font-bold text-neutral-950 mt-0.5">
                    {activeCategory.name}
                  </h3>

                  <dl className="grid grid-cols-3 gap-2 mt-4 text-xs tabular-nums">
                    <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                      <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                        All Scope
                      </dt>
                      <dd className="text-base font-bold text-neutral-950 mt-0.5">
                        {formatInt(activeCategory.scopeAllJobs)}
                      </dd>
                    </div>
                    <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                      <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                        Job Only
                      </dt>
                      <dd className="text-base font-bold text-neutral-950 mt-0.5">
                        {formatInt(activeCategory.scopeJobOnlyJobs)}
                      </dd>
                    </div>
                    <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                      <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                        Co. Only
                      </dt>
                      <dd className="text-base font-bold text-amber-800 mt-0.5">
                        {formatInt(activeCategory.scopeCompanyOnlyJobs)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 pt-4 border-t border-neutral-200 space-y-2 text-xs tabular-nums text-neutral-700">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                      3-Way Overlap Breakdown
                    </p>
                    <div className="flex justify-between">
                      <span>Both Job &amp; Company</span>
                      <strong className="text-emerald-800">
                        {formatInt(activeCategory.bothVerifiedJobs)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Direct Job Role Only</span>
                      <strong className="text-neutral-950">
                        {formatInt(activeCategory.directOnlyJobs)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Company Inherited Only</span>
                      <strong className="text-amber-800">
                        {formatInt(activeCategory.companyInheritedOnlyJobs)}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-neutral-200 space-y-2 text-xs tabular-nums text-neutral-700">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                      Classifier Signal &amp; Company Supply
                    </p>
                    <div className="flex justify-between">
                      <span>Tagged via Title / Skills / Desc</span>
                      <strong className="text-neutral-950">
                        {formatInt(activeCategory.titleTaggedJobs)} /{' '}
                        {formatInt(activeCategory.skillsTaggedJobs)} /{' '}
                        {formatInt(activeCategory.descriptionTaggedJobs)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Companies (Monitor Ready)</span>
                      <strong className="text-neutral-950">
                        {formatInt(activeCategory.totalCompanies)} (
                        {formatInt(activeCategory.monitorReadyCompanies)})
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Companies Yielding Jobs</span>
                      <strong className="text-neutral-950">
                        {formatInt(activeCategory.companiesWithJobs)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-col gap-2">
                  <Link
                    href={buildJobsDrilldownHref(activeCategory, matchScope, jobStatus)}
                    className="btn-pill-primary text-xs w-full text-center"
                  >
                    View Matching Jobs →
                  </Link>
                  <Link
                    href={`/admin/companies?category=${encodeURIComponent(activeCategory.name)}`}
                    className="btn-pill-secondary text-xs w-full text-center"
                  >
                    Inspect Tagged Companies
                  </Link>
                </div>
              </aside>
            )}
          </div>
        )}
      </section>

      {/* Row 4: Tech x Domain Co-Occurrence Matrix */}
      <section
        aria-labelledby="cooccurrence-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <p className="eyebrow">Cross-Axis Stack Intersection</p>
            <h2
              id="cooccurrence-heading"
              className="text-base sm:text-lg font-bold text-neutral-950"
            >
              Top Technology × Domain Co-Occurrence Matrix
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Compare confirmed direct job pairings against company-inherited overlap.
            </p>
          </div>

          <div
            className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1 self-start sm:self-auto"
            role="group"
            aria-label="Co-occurrence matrix scope"
          >
            <button
              type="button"
              aria-pressed={matrixMode === 'direct'}
              onClick={() => setMatrixMode('direct')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                matrixMode === 'direct'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Direct Job Tags
            </button>
            <button
              type="button"
              aria-pressed={matrixMode === 'all'}
              onClick={() => setMatrixMode('all')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                matrixMode === 'all'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Any Scope (All)
            </button>
          </div>
        </div>

        {data.techDomainMatrix.technologies.length === 0 ||
        data.techDomainMatrix.domains.length === 0 ? (
          <p className="text-xs text-neutral-500 py-4">
            Not enough cross-tagged Technology and Domain jobs to build the matrix yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="text-left py-2 px-3 border-b border-neutral-200 font-semibold text-neutral-500 uppercase tracking-wider">
                    Tech \ Domain
                  </th>
                  {data.techDomainMatrix.domains.map((dom) => (
                    <th
                      key={dom}
                      className="text-right py-2 px-2.5 border-b border-neutral-200 font-semibold text-neutral-700 whitespace-nowrap"
                    >
                      {dom}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.techDomainMatrix.technologies.map((tech) => (
                  <tr key={tech} className="border-b border-neutral-100">
                    <td className="py-2.5 px-3 font-semibold text-neutral-900 whitespace-nowrap">
                      {tech}
                    </td>
                    {data.techDomainMatrix.domains.map((dom) => {
                      const entry = matrixLookup.map.get(`${tech}::${dom}`);
                      const val =
                        matrixMode === 'direct' ? (entry?.direct ?? 0) : (entry?.all ?? 0);
                      const intensity = val / matrixLookup.maxVal;
                      const cellBg =
                        val === 0
                          ? 'bg-white text-neutral-300'
                          : intensity >= 0.65
                            ? 'bg-neutral-950 text-white font-bold'
                            : intensity >= 0.3
                              ? 'bg-neutral-700 text-white font-semibold'
                              : 'bg-neutral-100 text-neutral-900 font-medium';

                      return (
                        <td key={dom} className="p-1 text-right tabular-nums">
                          <Link
                            href={`/admin/jobs?technology=${encodeURIComponent(
                              tech,
                            )}&domain=${encodeURIComponent(dom)}&categoryScope=${
                              matrixMode === 'direct' ? 'job' : 'all'
                            }${jobStatus !== 'ALL' ? `&status=${jobStatus}` : ''}`}
                            className={`block rounded-[6px] px-2 py-1.5 transition hover:ring-1 hover:ring-neutral-950 ${cellBg}`}
                            title={`${tech} + ${dom}: ${val} jobs (${matrixMode === 'direct' ? 'Job Role Only' : 'Any Scope'})`}
                          >
                            {val}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Row 5: Classification Source Provenance & Brutally Honest Taxonomy Anomalies */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Signal Source Audit */}
        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
          <div>
            <p className="eyebrow">Classification Provenance</p>
            <h2 className="text-base font-bold text-neutral-950">
              Signal Source Distribution (Job vs. Company)
            </h2>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              Job Category Assignment Sources
            </p>
            {data.jobSignalSources.length === 0 ? (
              <p className="text-xs text-neutral-500">No job category assignments recorded.</p>
            ) : (
              data.jobSignalSources.map((src) => {
                const rate = calcPct(src.count, totalJobSignals);
                return (
                  <div key={`job-${src.source}`} className="text-xs space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-mono text-neutral-800">{src.source}</span>
                      <span className="text-neutral-600">
                        <strong className="text-neutral-950">{formatInt(src.count)}</strong> ({rate}
                        %)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full bg-neutral-900 rounded-full"
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="pt-4 border-t border-neutral-100 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
              Company Category Assignment Sources
            </p>
            {data.companySignalSources.length === 0 ? (
              <p className="text-xs text-neutral-500">No company category assignments recorded.</p>
            ) : (
              data.companySignalSources.map((src) => {
                const rate = calcPct(src.count, totalCompanySignals);
                return (
                  <div key={`comp-${src.source}`} className="text-xs space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-mono text-neutral-800">{src.source}</span>
                      <span className="text-neutral-600">
                        <strong className="text-neutral-950">{formatInt(src.count)}</strong> ({rate}
                        %)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full"
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Dead & Inheritance-Only Category Audit */}
        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
          <div>
            <p className="eyebrow">Taxonomy Blind Spots</p>
            <h2 className="text-base font-bold text-neutral-950">
              Zero-Yield &amp; Inheritance-Only Categories
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Categories that look active in the catalog yet fail to extract direct job matches.
            </p>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 mb-2">
              100% Company-Inherited ({anomalies.inheritanceOnlyCategories.length})
            </p>
            {anomalies.inheritanceOnlyCategories.length === 0 ? (
              <p className="text-xs text-neutral-500">
                Every active category has at least one direct job-level match.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {anomalies.inheritanceOnlyCategories.map((cat) => (
                  <span
                    key={`inh-${cat.categoryId}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 tabular-nums"
                  >
                    <span>{cat.name}</span>
                    <span className="text-[10px] uppercase text-amber-700">{cat.type}</span>
                    <span className="font-bold">({formatInt(cat.scopeAllJobs)})</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              Tagged Companies with 0 {jobStatus} Jobs ({anomalies.zeroJobCategories.length})
            </p>
            {anomalies.zeroJobCategories.length === 0 ? (
              <p className="text-xs text-neutral-500">
                All company-assigned categories currently have matching jobs.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {anomalies.zeroJobCategories.map((cat) => (
                  <span
                    key={`zero-${cat.categoryId}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-700 tabular-nums"
                  >
                    <span>{cat.name}</span>
                    <span className="text-[10px] text-neutral-500">
                      {formatInt(cat.totalCompanies)} cos
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {anomalies.zeroCompanyCategories.length > 0 && (
            <div className="pt-4 border-t border-neutral-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">
                Unused Catalog Categories ({anomalies.zeroCompanyCategories.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {anomalies.zeroCompanyCategories.map((cat) => (
                  <span
                    key={`unused-${cat.categoryId}`}
                    className="rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] text-neutral-600"
                  >
                    {cat.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
