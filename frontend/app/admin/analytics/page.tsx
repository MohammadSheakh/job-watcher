'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminApi } from '../../../lib/admin-api';
import { calcPct, formatInt, type AdminAnalyticsOverview } from '../../../lib/analytics-types';
import {
  ActionPipelineChart,
  CompanyConversionFunnel,
  CompanyHygieneMatrix,
  HonestyScorecard,
  JobQualityAndWorkModePanel,
  ParetoConcentrationChart,
} from './components/analytics-charts';
import { TaxonomyAnalyticsPanel } from './components/taxonomy-analytics';
import { CrawlerAnalyticsPanel } from './components/crawler-analytics';
import { DemandAnalyticsPanel } from './components/demand-analytics';

type WindowOption = 7 | 30 | 90 | 0;
type AnalyticsTab = 'overview' | 'taxonomy' | 'crawler' | 'demand';

const WINDOW_OPTIONS: Array<{ value: WindowOption; label: string }> = [
  { value: 7, label: '7D' },
  { value: 30, label: '30D' },
  { value: 90, label: '90D' },
  { value: 0, label: 'All Time' },
];

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function AdminAnalyticsPage() {
  const api = useAdminApi();
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const [windowDays, setWindowDays] = useState<WindowOption>(30);
  const [subTabRefreshTick, setSubTabRefreshTick] = useState(0);
  const [data, setData] = useState<AdminAnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  const loadOverview = useCallback(
    async (signal?: AbortSignal, isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const res = await api<AdminAnalyticsOverview>(
          `/admin/analytics/overview?windowDays=${windowDays}`,
          { signal },
        );
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Analytics could not be loaded.');
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [api, windowDays],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal, false);
    return () => controller.abort();
  }, [loadOverview, retryTick]);

  const summary = data?.summary;
  const monitorYieldRate = summary
    ? calcPct(summary.monitorReadyWithOpenJobs, summary.monitorReadyCompanies)
    : 0;
  const directTagRate = summary ? calcPct(summary.openJobsWithDirectCategory, summary.openJobs) : 0;
  const blindSpotRate = summary ? calcPct(summary.openJobsUncategorized, summary.openJobs) : 0;
  const crawlSuccessRate = summary
    ? calcPct(summary.windowCrawlSuccess, summary.windowCrawlRuns)
    : 0;
  const openShareRate = summary ? calcPct(summary.openJobs, summary.totalJobs) : 0;

  return (
    <div className="max-w-7xl space-y-6">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-100 pb-6">
        <div>
          <p className="eyebrow">Enterprise Telemetry · Complete 4-Part Suite</p>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-950">Analytics</h1>
          <p className="text-sm text-neutral-500 mt-1">
            Unvarnished operational diagnostics across companies, actions, taxonomy Match Scope,
            crawler reliability, and candidate supply/demand.
          </p>
        </div>

        {(activeTab === 'overview' || activeTab === 'crawler' || activeTab === 'demand') && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1"
              role="group"
              aria-label="Telemetry lookback window"
            >
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={windowDays === opt.value}
                  onClick={() => setWindowDays(opt.value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    windowDays === opt.value
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-950'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (activeTab === 'overview') {
                  void loadOverview(undefined, true);
                } else {
                  setSubTabRefreshTick((v) => v + 1);
                }
              }}
              disabled={activeTab === 'overview' && (loading || refreshing)}
              className="btn-pill-secondary text-xs px-4 py-1.5 cursor-pointer"
            >
              {activeTab === 'overview' && refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        )}
      </header>

      {/* Phased Suite Navigation Strip */}
      <div
        role="tablist"
        aria-label="Analytics modules"
        className="flex flex-wrap items-center gap-2 text-xs pb-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-neutral-950 text-white'
              : 'border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-neutral-950'
          }`}
        >
          1. Executive &amp; Company Pipeline
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'taxonomy'}
          onClick={() => setActiveTab('taxonomy')}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
            activeTab === 'taxonomy'
              ? 'bg-neutral-950 text-white'
              : 'border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-neutral-950'
          }`}
        >
          2. Tech, Domain, Sector &amp; Match Scope
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'crawler'}
          onClick={() => setActiveTab('crawler')}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
            activeTab === 'crawler'
              ? 'bg-neutral-950 text-white'
              : 'border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-neutral-950'
          }`}
        >
          3. Crawler Telemetry
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'demand'}
          onClick={() => setActiveTab('demand')}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
            activeTab === 'demand'
              ? 'bg-neutral-950 text-white'
              : 'border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 hover:text-neutral-950'
          }`}
        >
          4. Candidate Supply &amp; Demand
        </button>
      </div>

      {activeTab === 'taxonomy' ? (
        <TaxonomyAnalyticsPanel />
      ) : activeTab === 'crawler' ? (
        <CrawlerAnalyticsPanel windowDays={windowDays} refreshSignal={subTabRefreshTick} />
      ) : activeTab === 'demand' ? (
        <DemandAnalyticsPanel windowDays={windowDays} refreshSignal={subTabRefreshTick} />
      ) : (
        <>
          {/* Loading State */}
          {loading && !data && (
            <div className="space-y-6" aria-busy="true" aria-live="polite">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((slot) => (
                  <div
                    key={slot}
                    className="h-36 rounded-[10px] border border-neutral-200 bg-neutral-50 animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 rounded-[10px] border border-neutral-200 bg-neutral-50 animate-pulse" />
            </div>
          )}

          {/* Error State */}
          {error && (
            <div
              className="rounded-[10px] border border-rose-200 bg-rose-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              role="alert"
            >
              <div>
                <p className="text-sm font-semibold text-rose-800">Failed to compute analytics</p>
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
          )}

          {/* Loaded State */}
          {data && summary && (
            <>
              {/* Meta Timestamp */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                <span>
                  Computed directly from PostgreSQL aggregates ·{' '}
                  <strong className="text-neutral-800">
                    {windowDays === 0
                      ? 'All-time crawl history'
                      : `Last ${windowDays} days crawl window`}
                  </strong>
                </span>
                <span className="tabular-nums">Updated {formatTimestamp(data.generatedAt)}</span>
              </div>

              {/* Row 1: Brutally Honest Executive Scorecards */}
              <section aria-label="Executive integrity scorecards">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <HonestyScorecard
                    eyebrow="Effective Monitor Yield"
                    headline={`${monitorYieldRate}%`}
                    numerator={summary.monitorReadyWithOpenJobs}
                    denominator={summary.monitorReadyCompanies}
                    unitLabel="monitor-ready cos"
                    tone={
                      summary.monitorReadyCompanies === 0
                        ? 'neutral'
                        : monitorYieldRate >= 45
                          ? 'healthy'
                          : monitorYieldRate >= 20
                            ? 'watch'
                            : 'critical'
                    }
                    honestNote={`${formatInt(
                      Math.max(0, summary.monitorReadyCompanies - summary.monitorReadyWithOpenJobs),
                    )} monitor-ready companies currently yield 0 open jobs; ${formatInt(
                      summary.monitorReadyQuarantined,
                    )} quarantined.`}
                    href="/admin/companies?action=MONITOR_READY"
                  />

                  <HonestyScorecard
                    eyebrow="Live Inventory Ratio"
                    headline={`${openShareRate}%`}
                    numerator={summary.openJobs}
                    denominator={summary.totalJobs}
                    unitLabel="total jobs"
                    tone={
                      summary.totalJobs === 0
                        ? 'neutral'
                        : summary.staleOpenJobs7d > summary.openJobs * 0.25 ||
                            summary.expiredDeadlineOpenJobs > 0
                          ? 'watch'
                          : 'healthy'
                    }
                    honestNote={`${formatInt(summary.closedJobs)} closed · ${formatInt(
                      summary.staleOpenJobs7d,
                    )} OPEN unseen >7d · ${formatInt(summary.expiredDeadlineOpenJobs)} past deadline.`}
                    href="/admin/jobs"
                  />

                  <HonestyScorecard
                    eyebrow="Direct Job Tagging Coverage"
                    headline={`${directTagRate}%`}
                    numerator={summary.openJobsWithDirectCategory}
                    denominator={summary.openJobs}
                    unitLabel="open jobs"
                    tone={
                      summary.openJobs === 0
                        ? 'neutral'
                        : blindSpotRate > 15
                          ? 'critical'
                          : directTagRate >= 65
                            ? 'healthy'
                            : 'watch'
                    }
                    honestNote={`${formatInt(
                      summary.openJobsCompanyInheritedOnly,
                    )} rely on company fallback only; ${formatInt(
                      summary.openJobsUncategorized,
                    )} (${blindSpotRate}%) are completely uncategorized.`}
                    href="/admin/jobs"
                  />

                  <HonestyScorecard
                    eyebrow={`Crawl Reliability (${windowDays === 0 ? 'All' : `${windowDays}D`})`}
                    headline={`${crawlSuccessRate}%`}
                    numerator={summary.windowCrawlSuccess}
                    denominator={summary.windowCrawlRuns}
                    unitLabel="runs"
                    tone={
                      summary.windowCrawlRuns === 0
                        ? 'neutral'
                        : crawlSuccessRate >= 85
                          ? 'healthy'
                          : crawlSuccessRate >= 65
                            ? 'watch'
                            : 'critical'
                    }
                    honestNote={`${formatInt(summary.windowCrawlFailures)} failed runs · ${formatInt(
                      summary.windowZeroJobSuccessRuns,
                    )} HTTP-ok runs yielded 0 jobs across ${formatInt(
                      summary.windowUniqueCompaniesCrawled,
                    )} companies.`}
                    href="/admin/crawl-logs"
                  />
                </div>
              </section>

              {/* Row 2: Company Action Pipeline + Funnel */}
              <CompanyConversionFunnel summary={summary} />

              <ActionPipelineChart rows={data.actionPipeline} />

              {/* Row 3: Company Data Engineering Audit */}
              <CompanyHygieneMatrix rows={data.companyHygiene} />

              {/* Row 4: Concentration Risk & Job Payload Quality */}
              <ParetoConcentrationChart
                concentration={data.hiringConcentration}
                openJobsTotal={summary.openJobs}
              />

              <JobQualityAndWorkModePanel summary={summary} readiness={data.jobReadiness} />
            </>
          )}
        </>
      )}
    </div>
  );
}
