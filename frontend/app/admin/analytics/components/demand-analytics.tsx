'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAdminApi } from '../../../../lib/admin-api';
import {
  calcPct,
  formatInt,
  type AdminDemandAnalytics,
  type SupplyDemandGapRow,
} from '../../../../lib/analytics-types';
import { HonestyScorecard } from './analytics-charts';

export interface DemandAnalyticsPanelProps {
  windowDays: 0 | 7 | 30 | 90;
  refreshSignal: number;
}

type GapDimension = 'all' | 'technology' | 'domain' | 'sector';
type GapSort = 'demand' | 'undersupplied' | 'unmatched';

export function DemandAnalyticsPanel({ windowDays, refreshSignal }: DemandAnalyticsPanelProps) {
  const api = useAdminApi();
  const [data, setData] = useState<AdminDemandAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  const [dimFilter, setDimFilter] = useState<GapDimension>('all');
  const [supplyScope, setSupplyScope] = useState<'all' | 'job'>('all');
  const [gapSort, setGapSort] = useState<GapSort>('demand');

  const loadDemand = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const res = await api<AdminDemandAnalytics>(
          `/admin/analytics/demand?windowDays=${windowDays}`,
          { signal },
        );
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Demand analytics could not be loaded.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [api, windowDays],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDemand(controller.signal);
    return () => controller.abort();
  }, [loadDemand, refreshSignal, retryTick]);

  const sortedGaps = useMemo(() => {
    if (!data) return [];
    const list =
      dimFilter === 'all'
        ? data.supplyDemandGaps
        : data.supplyDemandGaps.filter((g) => g.type === dimFilter);

    const supplyVal = (g: SupplyDemandGapRow) =>
      supplyScope === 'job' ? g.openJobsDirectOnly : g.openJobsScopeAll;

    return [...list].sort((a, b) => {
      if (gapSort === 'undersupplied') {
        const gapA = a.preferredByCandidates - supplyVal(a);
        const gapB = b.preferredByCandidates - supplyVal(b);
        return gapB - gapA || b.preferredByCandidates - a.preferredByCandidates;
      }
      if (gapSort === 'unmatched') {
        const unmA = a.preferredByCandidates === 0 ? supplyVal(a) : -1;
        const unmB = b.preferredByCandidates === 0 ? supplyVal(b) : -1;
        return unmB - unmA || supplyVal(b) - supplyVal(a);
      }
      return (
        b.preferredByCandidates - a.preferredByCandidates ||
        supplyVal(b) - supplyVal(a) ||
        a.name.localeCompare(b.name)
      );
    });
  }, [data, dimFilter, gapSort, supplyScope]);

  const maxGapVals = useMemo(() => {
    const maxDemand = Math.max(
      1,
      ...sortedGaps.map((g) => Math.max(g.preferredByCandidates, g.excludedByCandidates)),
    );
    const maxSupply = Math.max(
      1,
      ...sortedGaps.map((g) => (supplyScope === 'job' ? g.openJobsDirectOnly : g.openJobsScopeAll)),
    );
    return { maxDemand, maxSupply };
  }, [sortedGaps, supplyScope]);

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
          <p className="text-sm font-semibold text-rose-800">Failed to load demand analytics</p>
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

  const s = data.summary;
  const alertReachRate = calcPct(s.candidatesWithNotifications, s.approvedActiveCandidates);
  const passwordFrictionRate = calcPct(s.mustChangePasswordCount, s.approvedActiveCandidates);
  const zeroMatchRate = calcPct(s.zeroMatchSearchRuns, s.successfulSearchRuns);
  const totalHist = Math.max(
    1,
    data.matchScoreHistogram.reduce((sum, b) => sum + b.count, 0),
  );
  const maxWorkModeAlign = Math.max(
    1,
    ...data.workModeAlignment.map((w) => Math.max(w.candidatesPreferring, w.openJobsOffering)),
  );

  return (
    <div className="space-y-6">
      {/* Row 1: Brutally Honest Candidate & Match Scorecards */}
      <section aria-label="Candidate supply and match quality scorecards">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <HonestyScorecard
            eyebrow="Active Candidate Alert Reach"
            headline={`${alertReachRate}%`}
            numerator={s.candidatesWithNotifications}
            denominator={s.approvedActiveCandidates}
            unitLabel="active candidates"
            tone={
              s.approvedActiveCandidates === 0
                ? 'neutral'
                : alertReachRate >= 65
                  ? 'healthy'
                  : alertReachRate >= 35
                    ? 'watch'
                    : 'critical'
            }
            honestNote={`${formatInt(
              Math.max(0, s.approvedActiveCandidates - s.candidatesWithNotifications),
            )} active candidates have received 0 notifications (${formatInt(
              s.pendingCandidates,
            )} pending approval).`}
            href="/admin/candidates"
          />

          <HonestyScorecard
            eyebrow="Onboarding Password Friction"
            headline={`${passwordFrictionRate}%`}
            numerator={s.mustChangePasswordCount}
            denominator={s.approvedActiveCandidates}
            unitLabel="must reset"
            tone={
              s.approvedActiveCandidates === 0
                ? 'neutral'
                : passwordFrictionRate > 25
                  ? 'critical'
                  : passwordFrictionRate > 10
                    ? 'watch'
                    : 'healthy'
            }
            honestNote={`${formatInt(
              s.googleLinkedCount,
            )} Google-linked · ${formatInt(s.candidatesWithPreferences)} / ${formatInt(
              s.totalCandidates,
            )} have category preferences.`}
            href="/admin/candidates"
          />

          <div className="h-full rounded-[10px] border border-neutral-200 bg-white p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Match Alert Score ({windowDays === 0 ? 'All' : `${windowDays}D`})
                </p>
                <span
                  className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    s.avgMatchScore === null
                      ? 'bg-neutral-100 text-neutral-700 border-neutral-200'
                      : s.avgMatchScore >= 80
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : s.avgMatchScore >= 70
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {s.avgMatchScore === null
                    ? '— No Alerts'
                    : s.avgMatchScore >= 80
                      ? '● High Fit'
                      : s.avgMatchScore >= 70
                        ? '▲ Borderline'
                        : '■ Weak'}
                </span>
              </div>

              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 tabular-nums">
                  {s.avgMatchScore !== null ? `${s.avgMatchScore}%` : '—'}
                </span>
                <span className="text-xs font-medium text-neutral-500 tabular-nums">
                  P50 {s.p50MatchScore ?? '—'}% · P90 {s.p90MatchScore ?? '—'}%
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-neutral-600 tabular-nums">
              {formatInt(s.windowNotifications)} alerts across {formatInt(s.uniqueJobsNotified)}{' '}
              jobs (avg candidate cutoff {s.avgMinimumMatchScore ?? '—'}%).
            </p>
          </div>

          <HonestyScorecard
            eyebrow="Quick Search Zero-Match Rate"
            headline={`${zeroMatchRate}%`}
            numerator={s.zeroMatchSearchRuns}
            denominator={s.successfulSearchRuns}
            unitLabel="successful runs"
            tone={
              s.successfulSearchRuns === 0
                ? 'neutral'
                : zeroMatchRate > 40
                  ? 'critical'
                  : zeroMatchRate > 20
                    ? 'watch'
                    : 'healthy'
            }
            honestNote={`${formatInt(s.totalSearchRuns)} total quick searches (${formatInt(
              s.failedSearchRuns,
            )} errored) in window.`}
          />
        </div>
      </section>

      {/* Row 2: Supply vs Demand Category Gap Matrix */}
      <section
        aria-labelledby="supply-demand-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-5">
          <div>
            <p className="eyebrow">Market Imbalance Diagnostics</p>
            <h2
              id="supply-demand-heading"
              className="text-base sm:text-lg font-bold text-neutral-950"
            >
              Candidate Category Demand vs. Live OPEN Job Supply
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Compares active candidate preferences &amp; exclusions against real open job supply.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1"
              role="group"
              aria-label="Filter gap dimension"
            >
              {(['all', 'technology', 'domain', 'sector'] as const).map((dim) => (
                <button
                  key={dim}
                  type="button"
                  aria-pressed={dimFilter === dim}
                  onClick={() => setDimFilter(dim)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                    dimFilter === dim
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {dim}
                </button>
              ))}
            </div>

            <div
              className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1"
              role="group"
              aria-label="Supply scope"
            >
              <button
                type="button"
                aria-pressed={supplyScope === 'all'}
                onClick={() => setSupplyScope('all')}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  supplyScope === 'all'
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Any Scope
              </button>
              <button
                type="button"
                aria-pressed={supplyScope === 'job'}
                onClick={() => setSupplyScope('job')}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  supplyScope === 'job'
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                Job Role Only
              </button>
            </div>

            <select
              aria-label="Sort supply demand gaps"
              value={gapSort}
              onChange={(e) => setGapSort(e.target.value as GapSort)}
              className="select-clean w-auto text-xs py-1.5"
            >
              <option value="demand">Sort: Highest Demand</option>
              <option value="undersupplied">Sort: Biggest Undersupply</option>
              <option value="unmatched">Sort: Unmatched Job Supply</option>
            </select>
          </div>
        </div>

        {sortedGaps.length === 0 ? (
          <p className="text-xs text-neutral-500 py-6">No categories available for gap analysis.</p>
        ) : (
          <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
            <table className="table-clean text-xs">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Candidate Demand (Pref vs Excl)</th>
                  <th>OPEN Job Supply</th>
                  <th>Diagnostic</th>
                </tr>
              </thead>
              <tbody>
                {sortedGaps.map((row) => {
                  const supply =
                    supplyScope === 'job' ? row.openJobsDirectOnly : row.openJobsScopeAll;
                  const prefPct = (row.preferredByCandidates / maxGapVals.maxDemand) * 100;
                  const exclPct = (row.excludedByCandidates / maxGapVals.maxDemand) * 100;
                  const supPct = (supply / maxGapVals.maxSupply) * 100;

                  let diagnostic: { label: string; cls: string } = {
                    label: 'Balanced',
                    cls: 'badge-neutral',
                  };
                  if (row.preferredByCandidates > 0 && supply === 0) {
                    diagnostic = { label: 'Zero Supply', cls: 'badge-danger' };
                  } else if (row.preferredByCandidates > supply && row.preferredByCandidates >= 2) {
                    diagnostic = { label: 'Undersupplied', cls: 'badge-warning' };
                  } else if (row.preferredByCandidates === 0 && supply >= 5) {
                    diagnostic = { label: 'Unmatched Supply', cls: 'badge-neutral' };
                  } else if (row.preferredByCandidates > 0 && supply > row.preferredByCandidates) {
                    diagnostic = { label: 'Healthy Surplus', cls: 'badge-success' };
                  }

                  const jobFilterHref =
                    row.type === 'technology' || row.type === 'domain' || row.type === 'sector'
                      ? `/admin/jobs?${row.type}=${encodeURIComponent(row.name)}&categoryScope=${supplyScope}`
                      : '/admin/jobs';

                  return (
                    <tr key={row.categoryId} className="hover:bg-neutral-50/70">
                      <td className="whitespace-nowrap">
                        <Link
                          href={jobFilterHref}
                          className="font-semibold text-neutral-950 hover:underline"
                        >
                          {row.name}
                        </Link>
                        <span className="ml-2 text-[10px] uppercase tracking-wider text-neutral-400">
                          {row.type}
                        </span>
                      </td>
                      <td className="min-w-[180px]">
                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-neutral-100 overflow-hidden">
                              <div
                                className="h-full bg-neutral-950 rounded-full"
                                style={{ width: `${prefPct}%` }}
                              />
                            </div>
                            <span className="w-14 text-right font-semibold text-neutral-950">
                              +{formatInt(row.preferredByCandidates)}
                            </span>
                          </div>
                          {row.excludedByCandidates > 0 && (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                                <div
                                  className="h-full bg-rose-700 rounded-full"
                                  style={{ width: `${exclPct}%` }}
                                />
                              </div>
                              <span className="w-14 text-right text-[11px] text-rose-700">
                                −{formatInt(row.excludedByCandidates)} excl
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="min-w-[170px]">
                        <div className="flex items-center gap-2 tabular-nums">
                          <div className="flex-1 h-2 rounded-full bg-neutral-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-700 rounded-full"
                              style={{ width: `${supPct}%` }}
                            />
                          </div>
                          <span className="w-20 text-right font-semibold text-neutral-950">
                            {formatInt(supply)} jobs
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={`${diagnostic.cls} text-[10px]`}>{diagnostic.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Row 3: Match Score Histogram + Quick Search Funnel */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Match Score Histogram */}
        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <p className="eyebrow">Matching Engine Calibration</p>
            <h2 className="text-base font-bold text-neutral-950">
              Notification Match Score Distribution
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Shows whether delivered alerts cluster near cutoff or achieve strong skill/category
              fit.
            </p>
          </div>

          {data.matchScoreHistogram.length === 0 ? (
            <p className="text-xs text-neutral-500 py-6">
              No notifications dispatched in this lookback window.
            </p>
          ) : (
            <div className="space-y-3">
              {data.matchScoreHistogram.map((b) => {
                const share = calcPct(b.count, totalHist);
                const barCls =
                  b.bucket === '90-100'
                    ? 'bg-emerald-700'
                    : b.bucket === '80-89'
                      ? 'bg-neutral-950'
                      : b.bucket === '70-79'
                        ? 'bg-neutral-600'
                        : b.bucket === 'Unscored'
                          ? 'bg-neutral-300'
                          : 'bg-amber-600';

                return (
                  <div key={b.bucket} className="text-xs space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="font-mono font-semibold text-neutral-900">{b.bucket}%</span>
                      <span className="text-neutral-600">
                        <strong className="text-neutral-950">{formatInt(b.count)}</strong> ({share}
                        %)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barCls}`}
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Search Mode Funnel */}
        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <p className="eyebrow">On-Demand Search ROI</p>
            <h2 className="text-base font-bold text-neutral-950">
              Quick Search Conversion (Standard vs. AI)
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Compares quota runs, crawled companies, discovered jobs, and matched outputs.
            </p>
          </div>

          {data.quickSearchModes.length === 0 ? (
            <p className="text-xs text-neutral-500 py-6">
              No candidate quick-search runs recorded in this window.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-clean text-xs">
                <thead>
                  <tr>
                    <th>Mode</th>
                    <th className="text-right">Runs</th>
                    <th className="text-right">Zero-Match</th>
                    <th className="text-right">Cos Checked</th>
                    <th className="text-right">Jobs Found</th>
                    <th className="text-right">Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {data.quickSearchModes.map((m) => (
                    <tr key={m.mode}>
                      <td className="font-bold text-neutral-950">{m.mode}</td>
                      <td className="text-right tabular-nums">
                        {formatInt(m.totalRuns)}
                        <span className="block text-[10px] text-neutral-500">
                          {calcPct(m.successfulRuns, m.totalRuns)}% ok
                        </span>
                      </td>
                      <td className="text-right tabular-nums text-amber-800 font-medium">
                        {formatInt(m.zeroMatchRuns)}
                      </td>
                      <td className="text-right tabular-nums">{formatInt(m.companiesChecked)}</td>
                      <td className="text-right tabular-nums">{formatInt(m.jobsFound)}</td>
                      <td className="text-right tabular-nums font-bold text-emerald-800">
                        {formatInt(m.matchesFound)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Row 4: Work-Mode Alignment & Candidate Company Pipeline Sentiment */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Work-Mode Alignment */}
        <div className="lg:col-span-5 rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <p className="eyebrow">Work-Mode Friction</p>
            <h2 className="text-base font-bold text-neutral-950">
              Candidate Preference vs. Job Supply
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Active candidate work-mode preferences compared to OPEN job postings.
            </p>
          </div>

          <div className="space-y-4">
            {data.workModeAlignment.map((wm) => {
              const candPct = (wm.candidatesPreferring / maxWorkModeAlign) * 100;
              const jobPct = (wm.openJobsOffering / maxWorkModeAlign) * 100;
              return (
                <div key={wm.workMode} className="space-y-1.5 text-xs">
                  <div className="flex justify-between font-semibold text-neutral-950">
                    <span>{wm.workMode}</span>
                    <span className="tabular-nums text-neutral-600 font-normal">
                      {formatInt(wm.candidatesPreferring)} candidates ·{' '}
                      {formatInt(wm.openJobsOffering)} open jobs
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full bg-neutral-950 rounded-full"
                        style={{ width: `${candPct}%` }}
                        title={`Candidates: ${wm.candidatesPreferring}`}
                      />
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full"
                        style={{ width: `${jobPct}%` }}
                        title={`Open Jobs: ${wm.openJobsOffering}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-neutral-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              Candidate Pipeline Tracking Totals
            </p>
            {data.pipelineStates.length === 0 ? (
              <p className="text-xs text-neutral-500">
                No candidate pipeline tracking entries yet.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                {data.pipelineStates.map((ps) => (
                  <div
                    key={ps.status}
                    className="rounded-[8px] border border-neutral-200 bg-neutral-50 p-2.5"
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      {ps.status}
                    </p>
                    <p className="text-lg font-bold text-neutral-950 mt-0.5">
                      {formatInt(ps.totalEntries)}
                    </p>
                    <p className="text-[10px] text-neutral-500">
                      {formatInt(ps.uniqueCandidates)} cand · {formatInt(ps.uniqueCompanies)} cos
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Company Sentiment Table */}
        <div className="lg:col-span-7 rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <p className="eyebrow">Employer Sentiment</p>
            <h2 className="text-base font-bold text-neutral-950">
              Most Applied &amp; Most Excluded Companies
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Reveals which employers attract candidate applications versus repeated blacklisting.
            </p>
          </div>

          {data.companySentiment.length === 0 ? (
            <p className="text-xs text-neutral-500 py-6">
              No candidate company tracking records yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-clean text-xs">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th className="text-right">Planning</th>
                    <th className="text-right">Applied</th>
                    <th className="text-right">Excluded</th>
                  </tr>
                </thead>
                <tbody>
                  {data.companySentiment.map((cs) => (
                    <tr key={cs.companyId} className="hover:bg-neutral-50/70">
                      <td className="font-semibold text-neutral-950">
                        <Link
                          href={`/admin/companies/${encodeURIComponent(cs.companyId)}`}
                          className="hover:underline"
                        >
                          {cs.companyName}
                        </Link>
                      </td>
                      <td className="text-right tabular-nums text-neutral-600">
                        {formatInt(cs.planningCount)}
                      </td>
                      <td className="text-right tabular-nums font-semibold text-emerald-800">
                        {formatInt(cs.appliedCount)}
                      </td>
                      <td className="text-right tabular-nums font-semibold text-rose-700">
                        {formatInt(cs.excludedCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
