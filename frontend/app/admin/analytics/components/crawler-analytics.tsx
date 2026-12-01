'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAdminApi } from '../../../../lib/admin-api';
import {
  calcPct,
  formatInt,
  formatMs,
  formatRecommendedAction,
  type AdminCrawlerAnalytics,
} from '../../../../lib/analytics-types';
import { HonestyScorecard } from './analytics-charts';

export interface CrawlerAnalyticsPanelProps {
  windowDays: 0 | 7 | 30 | 90;
  refreshSignal: number;
}

export function CrawlerAnalyticsPanel({ windowDays, refreshSignal }: CrawlerAnalyticsPanelProps) {
  const api = useAdminApi();
  const [data, setData] = useState<AdminCrawlerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryTick, setRetryTick] = useState(0);
  const [seriesMode, setSeriesMode] = useState<'runs' | 'jobs'>('runs');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const loadCrawler = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const res = await api<AdminCrawlerAnalytics>(
          `/admin/analytics/crawler?windowDays=${windowDays}`,
          { signal },
        );
        if (!signal?.aborted) {
          setData(res);
          setHoveredDayIdx(null);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : 'Crawler telemetry could not be loaded.');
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
    void loadCrawler(controller.signal);
    return () => controller.abort();
  }, [loadCrawler, refreshSignal, retryTick]);

  const dailyMax = useMemo(() => {
    if (!data || data.dailySeries.length === 0) return 1;
    if (seriesMode === 'jobs') {
      return Math.max(1, ...data.dailySeries.map((d) => d.jobsFound));
    }
    return Math.max(1, ...data.dailySeries.map((d) => d.totalRuns));
  }, [data, seriesMode]);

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
        <div className="h-72 rounded-[10px] border border-neutral-200 bg-neutral-50 animate-pulse" />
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
          <p className="text-sm font-semibold text-rose-800">Failed to load crawler telemetry</p>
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
  const productiveRate = calcPct(s.productiveRuns, s.totalRuns);
  const zeroJobRate = calcPct(s.zeroJobSuccessRuns, s.successRuns);
  const companyYieldRate = calcPct(s.uniqueCompaniesWithJobs, s.uniqueCompaniesAttempted);
  const failureTotal = Math.max(1, s.failedRuns);

  const days = data.dailySeries;
  const activeDay =
    hoveredDayIdx !== null && days[hoveredDayIdx] ? days[hoveredDayIdx] : days[days.length - 1];

  // SVG dimensions for daily bar chart
  const svgW = 720;
  const svgH = 220;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  return (
    <div className="space-y-6">
      {/* Row 1: Brutally Honest Crawler Telemetry Scorecards */}
      <section aria-label="Crawler telemetry scorecards">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <HonestyScorecard
            eyebrow="Productive Crawl Yield"
            headline={`${productiveRate}%`}
            numerator={s.productiveRuns}
            denominator={s.totalRuns}
            unitLabel="runs found ≥1 job"
            tone={
              s.totalRuns === 0
                ? 'neutral'
                : productiveRate >= 55
                  ? 'healthy'
                  : productiveRate >= 30
                    ? 'watch'
                    : 'critical'
            }
            honestNote={`${formatInt(s.uniqueCompaniesWithJobs)} / ${formatInt(
              s.uniqueCompaniesAttempted,
            )} crawled companies (${companyYieldRate}%) returned openings · ${formatInt(
              s.totalJobsCreated,
            )} created.`}
            href="/admin/crawl-logs"
          />

          <HonestyScorecard
            eyebrow="Silent Zero-Job Rate"
            headline={`${zeroJobRate}%`}
            numerator={s.zeroJobSuccessRuns}
            denominator={s.successRuns}
            unitLabel="HTTP-ok runs"
            tone={
              s.successRuns === 0
                ? 'neutral'
                : zeroJobRate > 50
                  ? 'critical'
                  : zeroJobRate > 30
                    ? 'watch'
                    : 'healthy'
            }
            honestNote="Crawls that returned HTTP 2xx yet extracted 0 jobs (either empty board or missed DOM/SPA pattern)."
            href="/admin/crawl-logs?success=true"
          />

          <div className="h-full rounded-[10px] border border-neutral-200 bg-white p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Fetch Latency (P50 / P90)
                </p>
                <span
                  className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    s.p90DurationMs === null
                      ? 'bg-neutral-100 text-neutral-700 border-neutral-200'
                      : s.p90DurationMs <= 5000
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : s.p90DurationMs <= 12000
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {s.p90DurationMs === null
                    ? '— No Data'
                    : s.p90DurationMs <= 5000
                      ? '● Fast'
                      : s.p90DurationMs <= 12000
                        ? '▲ Slow Tail'
                        : '■ Bottleneck'}
                </span>
              </div>

              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 tabular-nums">
                  {formatMs(s.p50DurationMs)}
                </span>
                <span className="text-xs font-medium text-neutral-500 tabular-nums">
                  P90 {formatMs(s.p90DurationMs)} · P99 {formatMs(s.p99DurationMs)}
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-neutral-600 tabular-nums">
              Mean duration {formatMs(s.avgDurationMs)}.{' '}
              {s.telemetryMissingCount > 0
                ? `${formatInt(s.telemetryMissingCount)} legacy logs lack timing or engine fields.`
                : 'All logs in window carry full timing telemetry.'}
            </p>
          </div>

          <HonestyScorecard
            eyebrow="Crawl Failure & Quarantine"
            headline={`${formatInt(s.quarantinedCompanies)}`}
            numerator={s.failedRuns}
            denominator={s.totalRuns}
            unitLabel="failed runs"
            tone={
              s.totalRuns === 0 && s.quarantinedCompanies === 0
                ? 'neutral'
                : s.quarantinedCompanies > 0 || calcPct(s.failedRuns, s.totalRuns) > 15
                  ? 'critical'
                  : 'healthy'
            }
            honestNote={`${formatInt(
              s.quarantinedCompanies,
            )} companies are flagged crawl_failed and skipped in standard daily runs until reset.`}
            href="/admin/companies?crawlFailed=true"
          />
        </div>
      </section>

      {/* Row 2: Daily Crawl Time-Series */}
      <section
        aria-labelledby="daily-crawl-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <p className="eyebrow">Run Cadence &amp; Ingestion Velocity</p>
            <h2
              id="daily-crawl-heading"
              className="text-base sm:text-lg font-bold text-neutral-950"
            >
              Daily Crawl Outcomes &amp; Discovery Volume
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Hover or focus any day bar to inspect exact yield, failure rate, and average latency.
            </p>
          </div>

          <div
            className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1 self-start sm:self-auto"
            role="group"
            aria-label="Daily chart view mode"
          >
            <button
              type="button"
              aria-pressed={seriesMode === 'runs'}
              onClick={() => setSeriesMode('runs')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                seriesMode === 'runs'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Run Outcomes
            </button>
            <button
              type="button"
              aria-pressed={seriesMode === 'jobs'}
              onClick={() => setSeriesMode('jobs')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                seriesMode === 'jobs'
                  ? 'bg-neutral-950 text-white'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Jobs Found / Created
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-medium text-neutral-600 mb-4">
          {seriesMode === 'runs' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" /> Productive (≥1 Job)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" /> Zero-Job Success
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-700" /> Failed
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-neutral-300" /> Jobs Found (Total)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-neutral-950" /> New Jobs Created
              </span>
            </>
          )}
        </div>

        {days.length === 0 ? (
          <div className="rounded-[8px] border border-neutral-100 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
            No crawl logs recorded in the selected lookback window.
          </div>
        ) : (
          <>
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full min-w-[480px] h-auto select-none"
                role="img"
                aria-label="Daily crawler telemetry bar chart"
              >
                {[0, 0.5, 1].map((frac) => {
                  const y = padT + plotH * (1 - frac);
                  const val = Math.round(dailyMax * frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#e8e8ea"
                        strokeWidth="1"
                      />
                      <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#6e6e73">
                        {formatInt(val)}
                      </text>
                    </g>
                  );
                })}

                {days.map((day, idx) => {
                  const slotW = plotW / days.length;
                  const barW = Math.max(3, Math.min(26, slotW * 0.72));
                  const x = padL + slotW * idx + (slotW - barW) / 2;
                  const isActive = activeDay?.date === day.date;

                  if (seriesMode === 'runs') {
                    const productive = Math.max(0, day.successRuns - day.zeroJobSuccessRuns);
                    const totalH = (day.totalRuns / dailyMax) * plotH;
                    const prodH = day.totalRuns > 0 ? (productive / day.totalRuns) * totalH : 0;
                    const zeroH =
                      day.totalRuns > 0 ? (day.zeroJobSuccessRuns / day.totalRuns) * totalH : 0;
                    const failH = day.totalRuns > 0 ? (day.failedRuns / day.totalRuns) * totalH : 0;
                    const yBase = padT + plotH;

                    return (
                      <g
                        key={day.date}
                        tabIndex={0}
                        role="button"
                        aria-label={`${day.date}: ${day.totalRuns} runs (${productive} productive, ${day.zeroJobSuccessRuns} zero-job, ${day.failedRuns} failed)`}
                        onMouseEnter={() => setHoveredDayIdx(idx)}
                        onFocus={() => setHoveredDayIdx(idx)}
                        onClick={() => setHoveredDayIdx(idx)}
                        className="cursor-pointer outline-none"
                      >
                        {isActive && (
                          <rect
                            x={x - 2}
                            y={padT}
                            width={barW + 4}
                            height={plotH}
                            fill="#f4f4f5"
                            rx="2"
                          />
                        )}
                        {prodH > 0 && (
                          <rect
                            x={x}
                            y={yBase - prodH}
                            width={barW}
                            height={prodH}
                            fill="#047857"
                          />
                        )}
                        {zeroH > 0 && (
                          <rect
                            x={x}
                            y={yBase - prodH - zeroH}
                            width={barW}
                            height={zeroH}
                            fill="#f59e0b"
                          />
                        )}
                        {failH > 0 && (
                          <rect
                            x={x}
                            y={yBase - prodH - zeroH - failH}
                            width={barW}
                            height={failH}
                            fill="#be123c"
                          />
                        )}
                        {(idx === 0 ||
                          idx === days.length - 1 ||
                          idx === Math.floor(days.length / 2)) && (
                          <text
                            x={x + barW / 2}
                            y={padT + plotH + 16}
                            textAnchor="middle"
                            fontSize="9"
                            fill="#6e6e73"
                          >
                            {day.date.slice(5)}
                          </text>
                        )}
                      </g>
                    );
                  }

                  const foundH = Math.max(
                    day.jobsFound > 0 ? 2 : 0,
                    (day.jobsFound / dailyMax) * plotH,
                  );
                  const createdH = Math.min(
                    foundH,
                    Math.max(day.jobsCreated > 0 ? 2 : 0, (day.jobsCreated / dailyMax) * plotH),
                  );
                  const yBase = padT + plotH;

                  return (
                    <g
                      key={day.date}
                      tabIndex={0}
                      role="button"
                      aria-label={`${day.date}: ${day.jobsFound} jobs found, ${day.jobsCreated} created`}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      onFocus={() => setHoveredDayIdx(idx)}
                      onClick={() => setHoveredDayIdx(idx)}
                      className="cursor-pointer outline-none"
                    >
                      {isActive && (
                        <rect
                          x={x - 2}
                          y={padT}
                          width={barW + 4}
                          height={plotH}
                          fill="#f4f4f5"
                          rx="2"
                        />
                      )}
                      {foundH > 0 && (
                        <rect
                          x={x}
                          y={yBase - foundH}
                          width={barW}
                          height={foundH}
                          fill="#d4d4d8"
                          rx="2"
                        />
                      )}
                      {createdH > 0 && (
                        <rect
                          x={x}
                          y={yBase - createdH}
                          width={barW}
                          height={createdH}
                          fill="#111114"
                          rx="2"
                        />
                      )}
                      {(idx === 0 ||
                        idx === days.length - 1 ||
                        idx === Math.floor(days.length / 2)) && (
                        <text
                          x={x + barW / 2}
                          y={padT + plotH + 16}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#6e6e73"
                        >
                          {day.date.slice(5)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeDay && (
              <div className="mt-3 rounded-[8px] border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                <span className="font-mono font-bold text-neutral-950">{activeDay.date}</span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-neutral-700">
                  <span>
                    Runs:{' '}
                    <strong className="text-neutral-950">{formatInt(activeDay.totalRuns)}</strong>
                  </span>
                  <span>
                    Productive:{' '}
                    <strong className="text-emerald-800">
                      {formatInt(Math.max(0, activeDay.successRuns - activeDay.zeroJobSuccessRuns))}
                    </strong>
                  </span>
                  <span>
                    Zero-Job:{' '}
                    <strong className="text-amber-800">
                      {formatInt(activeDay.zeroJobSuccessRuns)}
                    </strong>
                  </span>
                  <span>
                    Failed:{' '}
                    <strong className="text-rose-700">{formatInt(activeDay.failedRuns)}</strong>
                  </span>
                  <span>
                    Found / Created:{' '}
                    <strong className="text-neutral-950">
                      {formatInt(activeDay.jobsFound)} / {formatInt(activeDay.jobsCreated)}
                    </strong>
                  </span>
                  <span>
                    Avg: <strong>{formatMs(activeDay.avgDurationMs)}</strong>
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Row 3: Multi-Tier Engine Comparison */}
      <section
        aria-labelledby="engine-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="mb-4">
          <p className="eyebrow">Multi-Tier Architecture Efficiency</p>
          <h2 id="engine-heading" className="text-base sm:text-lg font-bold text-neutral-950">
            Crawler Engine Yield &amp; Latency Percentiles
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Compares structured ATS clients against Generic HTML and Playwright Headless fallbacks.
          </p>
        </div>

        {data.engines.length === 0 ? (
          <p className="text-xs text-neutral-500 py-4">No engine telemetry in this window.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-clean text-xs">
              <thead>
                <tr>
                  <th>Crawler Engine</th>
                  <th className="text-right">Runs</th>
                  <th>Outcome Mix</th>
                  <th className="text-right">Jobs Found</th>
                  <th className="text-right">Created</th>
                  <th className="text-right">P50</th>
                  <th className="text-right">P90</th>
                  <th className="text-right">P99</th>
                </tr>
              </thead>
              <tbody>
                {data.engines.map((eng) => {
                  const total = Math.max(1, eng.totalRuns);
                  const prod = Math.max(0, eng.successRuns - eng.zeroJobSuccessRuns);
                  const prodPct = (prod / total) * 100;
                  const zeroPct = (eng.zeroJobSuccessRuns / total) * 100;
                  const failPct = (eng.failedRuns / total) * 100;

                  return (
                    <tr key={eng.crawlerType} className="hover:bg-neutral-50/70">
                      <td className="font-semibold text-neutral-950 whitespace-nowrap">
                        {eng.crawlerType}
                      </td>
                      <td className="text-right tabular-nums font-medium">
                        {formatInt(eng.totalRuns)}
                      </td>
                      <td className="min-w-[160px]">
                        <div className="h-2.5 w-full rounded-[4px] bg-neutral-100 overflow-hidden flex">
                          {prod > 0 && (
                            <div
                              className="h-full bg-emerald-700"
                              style={{ width: `${prodPct}%` }}
                              title={`Productive: ${prod}`}
                            />
                          )}
                          {eng.zeroJobSuccessRuns > 0 && (
                            <div
                              className="h-full bg-amber-500"
                              style={{ width: `${zeroPct}%` }}
                              title={`Zero-job: ${eng.zeroJobSuccessRuns}`}
                            />
                          )}
                          {eng.failedRuns > 0 && (
                            <div
                              className="h-full bg-rose-700"
                              style={{ width: `${failPct}%` }}
                              title={`Failed: ${eng.failedRuns}`}
                            />
                          )}
                        </div>
                        <p className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">
                          {calcPct(prod, total)}% yield · {calcPct(eng.failedRuns, total)}% fail
                        </p>
                      </td>
                      <td className="text-right tabular-nums font-semibold">
                        {formatInt(eng.jobsFound)}
                      </td>
                      <td className="text-right tabular-nums text-emerald-800 font-medium">
                        {formatInt(eng.jobsCreated)}
                      </td>
                      <td className="text-right tabular-nums font-mono">
                        {formatMs(eng.p50DurationMs)}
                      </td>
                      <td className="text-right tabular-nums font-mono">
                        {formatMs(eng.p90DurationMs)}
                      </td>
                      <td className="text-right tabular-nums font-mono text-neutral-600">
                        {formatMs(eng.p99DurationMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Row 4: Failure Root-Cause Taxonomy & HTTP / Action Breakdown */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6">
          <div className="mb-4">
            <p className="eyebrow">Root-Cause Classification</p>
            <h2 className="text-base font-bold text-neutral-950">Failure Taxonomy</h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Categorizes failed crawl runs into actionable engineering &amp; research buckets.
            </p>
          </div>

          {data.failureTaxonomy.length === 0 ? (
            <p className="text-xs text-emerald-800 py-4 font-medium">
              Zero failed crawl runs in the selected lookback window.
            </p>
          ) : (
            <div className="space-y-3">
              {data.failureTaxonomy.map((bucket) => {
                const share = calcPct(bucket.count, failureTotal);
                return (
                  <div key={bucket.category} className="space-y-1 text-xs">
                    <div className="flex justify-between gap-2 tabular-nums">
                      <span className="font-medium text-neutral-900">{bucket.category}</span>
                      <span className="text-neutral-600 shrink-0">
                        <strong className="text-rose-700">{formatInt(bucket.count)}</strong> (
                        {share}
                        %)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-rose-700"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
          <div>
            <p className="eyebrow">Transport &amp; Remediation Signals</p>
            <h2 className="text-base font-bold text-neutral-950">
              HTTP Status &amp; Crawler Action Taken
            </h2>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              HTTP Status Distribution
            </p>
            {data.httpStatuses.length === 0 ? (
              <p className="text-xs text-neutral-500">No HTTP status data.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.httpStatuses.map((st) => (
                  <span
                    key={st.statusLabel}
                    className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs tabular-nums ${
                      st.failureCount > st.successCount
                        ? 'border-rose-200 bg-rose-50 text-rose-800'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-800'
                    }`}
                  >
                    <strong className="font-mono">{st.statusLabel}</strong>
                    <span>{formatInt(st.totalCount)}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-100">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mb-2">
              Suggested Remediation Actions Emitted
            </p>
            {data.actionTakenBreakdown.length === 0 ? (
              <p className="text-xs text-neutral-500">No action signals recorded.</p>
            ) : (
              <div className="space-y-2">
                {data.actionTakenBreakdown.map((act) => (
                  <div
                    key={act.actionTaken}
                    className="flex items-center justify-between text-xs tabular-nums"
                  >
                    <span className="font-mono text-neutral-800">{act.actionTaken}</span>
                    <strong className="text-neutral-950">{formatInt(act.count)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Row 5: Quarantined & Repeat-Offender Watchlist */}
      <section
        aria-labelledby="offenders-heading"
        className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <p className="eyebrow">Quarantine Audit</p>
            <h2 id="offenders-heading" className="text-base sm:text-lg font-bold text-neutral-950">
              Repeat-Offender &amp; Quarantined Companies
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Highlights failing targets—especially quarantined employers still holding unverified
              OPEN jobs.
            </p>
          </div>
          <Link href="/admin/companies?crawlFailed=true" className="btn-pill-secondary text-xs">
            Manage Quarantined →
          </Link>
        </div>

        {data.repeatOffenders.length === 0 ? (
          <p className="text-xs text-emerald-800 py-4 font-medium">
            No quarantined or failing companies detected.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-clean text-xs">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>State</th>
                  <th className="text-right">Streak Fails</th>
                  <th className="text-right">Window Fails</th>
                  <th className="text-right">Open Jobs</th>
                  <th>Last Error</th>
                </tr>
              </thead>
              <tbody>
                {data.repeatOffenders.map((row) => (
                  <tr key={row.companyId} className="hover:bg-neutral-50/70">
                    <td className="font-semibold text-neutral-950 whitespace-nowrap">
                      <Link
                        href={`/admin/companies/${encodeURIComponent(row.companyId)}`}
                        className="hover:underline"
                      >
                        {row.companyName}
                      </Link>
                      <p className="text-[10px] font-normal text-neutral-500">
                        {formatRecommendedAction(row.recommendedAction)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap">
                      {row.crawlFailed ? (
                        <span className="badge-danger text-[10px]">Quarantined</span>
                      ) : (
                        <span className="badge-warning text-[10px]">Prior Fails</span>
                      )}
                    </td>
                    <td className="text-right tabular-nums font-bold text-rose-700">
                      {formatInt(row.crawlFailureCount)}
                    </td>
                    <td className="text-right tabular-nums">{formatInt(row.windowFailures)}</td>
                    <td className="text-right tabular-nums">
                      <span
                        className={
                          row.crawlFailed && row.openJobs > 0
                            ? 'font-bold text-amber-800'
                            : 'text-neutral-700'
                        }
                      >
                        {formatInt(row.openJobs)}
                      </span>
                    </td>
                    <td
                      className="max-w-xs truncate font-mono text-[11px] text-neutral-500"
                      title={row.lastCrawlError ?? undefined}
                    >
                      {row.lastCrawlError ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
