'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  calcPct,
  formatInt,
  formatRecommendedAction,
  type ActionPipelineRow,
  type AnalyticsSummaryMetrics,
  type HiringConcentrationMetrics,
  type HygieneAuditRow,
  type JobCompletenessMetrics,
} from '../../../../lib/analytics-types';

type Tone = 'healthy' | 'watch' | 'critical' | 'neutral';

const TONE_BADGE: Record<Tone, string> = {
  healthy: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  watch: 'bg-amber-50 text-amber-800 border-amber-200',
  critical: 'bg-rose-50 text-rose-800 border-rose-200',
  neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

const TONE_BAR: Record<Tone, string> = {
  healthy: 'bg-emerald-700',
  watch: 'bg-amber-600',
  critical: 'bg-rose-700',
  neutral: 'bg-neutral-900',
};

const TONE_LABEL: Record<Tone, string> = {
  healthy: '● Healthy',
  watch: '▲ Watch',
  critical: '■ Risk',
  neutral: '— Baseline',
};

export interface HonestyScorecardProps {
  eyebrow: string;
  headline: string;
  numerator: number;
  denominator: number;
  unitLabel: string;
  tone: Tone;
  honestNote: string;
  href?: string;
}

export function HonestyScorecard({
  eyebrow,
  headline,
  numerator,
  denominator,
  unitLabel,
  tone,
  honestNote,
  href,
}: HonestyScorecardProps) {
  const rate = calcPct(numerator, denominator);
  const clamped = Math.max(0, Math.min(100, rate));

  const body = (
    <div className="h-full rounded-[10px] border border-neutral-200 bg-white p-4 sm:p-5 flex flex-col justify-between transition hover:border-neutral-300">
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            {eyebrow}
          </p>
          <span
            className={`shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TONE_BADGE[tone]}`}
          >
            {TONE_LABEL[tone]}
          </span>
        </div>

        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 tabular-nums">
            {headline}
          </span>
          <span className="text-xs font-medium text-neutral-500 tabular-nums">
            {formatInt(numerator)} / {formatInt(denominator)} {unitLabel}
          </span>
        </div>

        <div
          className="mt-3 h-1.5 w-full rounded-full bg-neutral-100 overflow-hidden"
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={eyebrow}
        >
          <div
            className={`h-full rounded-full transition-all ${TONE_BAR[tone]}`}
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-neutral-600">{honestNote}</p>
    </div>
  );

  if (!href) return body;
  return (
    <Link
      href={href}
      className="block h-full rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
    >
      {body}
    </Link>
  );
}

export function CompanyConversionFunnel({ summary }: { summary: AnalyticsSummaryMetrics }) {
  const steps = useMemo(() => {
    const raw = [
      {
        label: 'Total Catalog Companies',
        count: summary.totalCompanies,
        note: `${formatInt(summary.pendingCompanies)} pending · ${formatInt(summary.rejectedCompanies)} rejected`,
        barClass: 'bg-neutral-900',
      },
      {
        label: 'Approved & Active',
        count: Math.min(summary.approvedCompanies, summary.activeCompanies),
        note: 'Passed admin approval & active flag',
        barClass: 'bg-neutral-700',
      },
      {
        label: 'Monitor Ready (Career URL Set)',
        count: summary.monitorReadyCompanies,
        note: `${formatInt(summary.neverCrawledMonitorReady)} never crawled yet`,
        barClass: 'bg-neutral-600',
      },
      {
        label: 'Healthy Monitor Ready (Not Quarantined)',
        count: summary.monitorReadyHealthy,
        note: `${formatInt(summary.monitorReadyQuarantined)} quarantined (crawl_failed)`,
        barClass: 'bg-amber-600',
      },
      {
        label: 'Actively Yielding ≥1 Open Job',
        count: summary.monitorReadyWithOpenJobs,
        note: `${formatInt(
          Math.max(0, summary.monitorReadyCompanies - summary.monitorReadyWithOpenJobs),
        )} monitor-ready companies have 0 open jobs`,
        barClass: 'bg-emerald-700',
      },
    ];

    const baseline = Math.max(1, raw[0].count);
    return raw.map((step, idx) => {
      const prevCount = idx === 0 ? step.count : raw[idx - 1].count;
      const shareOfTotal = calcPct(step.count, baseline);
      const stepRetention = idx === 0 ? 100 : calcPct(step.count, prevCount);
      const dropped = idx === 0 ? 0 : Math.max(0, prevCount - step.count);
      return {
        ...step,
        shareOfTotal,
        stepRetention,
        dropped,
      };
    });
  }, [summary]);

  return (
    <section
      aria-labelledby="funnel-heading"
      className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
        <div>
          <p className="eyebrow">Pipeline Attrition</p>
          <h2 id="funnel-heading" className="text-base sm:text-lg font-bold text-neutral-950">
            Company-to-Yield Conversion Funnel
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Where catalog companies drop off before ever producing a live opening.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-neutral-400">
            End-to-End Yield Rate
          </p>
          <p className="text-xl font-bold text-neutral-950 tabular-nums">
            {calcPct(summary.monitorReadyWithOpenJobs, summary.totalCompanies)}%
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {steps.map((step, index) => (
          <div key={step.label} className="space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[11px] font-bold text-neutral-700 tabular-nums">
                  {index + 1}
                </span>
                <span className="font-semibold text-neutral-900 truncate">{step.label}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-neutral-600 tabular-nums pl-7 sm:pl-0">
                <span className="font-bold text-neutral-950">{formatInt(step.count)}</span>
                <span>({step.shareOfTotal}% of total)</span>
                {index > 0 && (
                  <span className="text-[11px] text-rose-700 font-medium">
                    −{formatInt(step.dropped)} drop ({step.stepRetention}% step retention)
                  </span>
                )}
              </div>
            </div>

            <div className="h-3 w-full rounded-[6px] bg-neutral-100 overflow-hidden">
              <div
                className={`h-full rounded-[6px] transition-all ${step.barClass}`}
                style={{ width: `${Math.max(step.count > 0 ? 2 : 0, step.shareOfTotal)}%` }}
              />
            </div>

            <p className="text-[11px] text-neutral-500 pl-7 sm:pl-0">{step.note}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ActionPipelineChart({ rows }: { rows: ActionPipelineRow[] }) {
  const [viewMode, setViewMode] = useState<'companies' | 'jobs'>('companies');
  const [selectedAction, setSelectedAction] = useState<string | null>(null);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    if (viewMode === 'jobs') {
      copy.sort(
        (a, b) =>
          b.openJobs + b.closedJobs - (a.openJobs + a.closedJobs) ||
          b.totalCompanies - a.totalCompanies,
      );
    } else {
      copy.sort((a, b) => b.totalCompanies - a.totalCompanies);
    }
    return copy;
  }, [rows, viewMode]);

  const maxMetric = useMemo(() => {
    if (viewMode === 'jobs') {
      return Math.max(1, ...sortedRows.map((r) => r.openJobs + r.closedJobs));
    }
    return Math.max(1, ...sortedRows.map((r) => r.totalCompanies));
  }, [sortedRows, viewMode]);

  const activeRow = sortedRows.find((r) => r.action === selectedAction) ?? sortedRows[0] ?? null;

  return (
    <section
      aria-labelledby="action-pipeline-heading"
      className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div>
          <p className="eyebrow">Operational Routing</p>
          <h2
            id="action-pipeline-heading"
            className="text-base sm:text-lg font-bold text-neutral-950"
          >
            Companies &amp; Job Inventory by Recommended Action
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Reveals workflow bottlenecks and whether jobs remain open under non-monitorable actions.
          </p>
        </div>

        <div
          className="inline-flex rounded-full border border-neutral-200 bg-neutral-50 p-1 self-start lg:self-auto"
          role="group"
          aria-label="Action chart metric mode"
        >
          <button
            type="button"
            onClick={() => setViewMode('companies')}
            aria-pressed={viewMode === 'companies'}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              viewMode === 'companies'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            Companies by Action
          </button>
          <button
            type="button"
            onClick={() => setViewMode('jobs')}
            aria-pressed={viewMode === 'jobs'}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              viewMode === 'jobs'
                ? 'bg-neutral-950 text-white'
                : 'text-neutral-600 hover:text-neutral-950'
            }`}
          >
            Jobs by Parent Action
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-medium text-neutral-600 pb-4 mb-4 border-b border-neutral-100">
        {viewMode === 'companies' ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />
              Producing ≥1 Open Job
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-neutral-400" aria-hidden="true" />
              Active / Zero Open Jobs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-rose-700" aria-hidden="true" />
              Crawl Quarantined
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-neutral-200" aria-hidden="true" />
              Inactive / Other
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />
              OPEN Jobs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-neutral-300" aria-hidden="true" />
              CLOSED Jobs
            </span>
          </>
        )}
      </div>

      {sortedRows.length === 0 ? (
        <p className="text-xs text-neutral-500 py-6">No company action records found.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Bar List */}
          <div className="lg:col-span-8 space-y-3">
            {sortedRows.map((row) => {
              const isSelected = activeRow?.action === row.action;
              const barTotal =
                viewMode === 'jobs' ? row.openJobs + row.closedJobs : row.totalCompanies;
              const trackWidthPct = Math.max(barTotal > 0 ? 2 : 0, (barTotal / maxMetric) * 100);

              // Segment splits inside the bar
              let seg1Pct = 0;
              let seg2Pct = 0;
              let seg3Pct = 0;
              let seg4Pct = 0;

              if (viewMode === 'companies' && row.totalCompanies > 0) {
                const producing = Math.min(row.companiesWithOpenJobs, row.totalCompanies);
                const quarantinedNotProducing = Math.min(
                  row.crawlFailedCompanies,
                  Math.max(0, row.totalCompanies - producing),
                );
                const activeIdle = Math.max(
                  0,
                  row.activeCompanies - producing - quarantinedNotProducing,
                );
                const remainder = Math.max(
                  0,
                  row.totalCompanies - producing - quarantinedNotProducing - activeIdle,
                );
                seg1Pct = (producing / row.totalCompanies) * 100;
                seg2Pct = (activeIdle / row.totalCompanies) * 100;
                seg3Pct = (quarantinedNotProducing / row.totalCompanies) * 100;
                seg4Pct = (remainder / row.totalCompanies) * 100;
              } else if (viewMode === 'jobs' && barTotal > 0) {
                seg1Pct = (row.openJobs / barTotal) * 100;
                seg4Pct = (row.closedJobs / barTotal) * 100;
              }

              return (
                <button
                  key={row.action}
                  type="button"
                  onClick={() => setSelectedAction(row.action)}
                  onFocus={() => setSelectedAction(row.action)}
                  className={`w-full text-left rounded-[8px] border p-2.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${
                    isSelected
                      ? 'border-neutral-900 bg-neutral-50'
                      : 'border-transparent hover:border-neutral-200 hover:bg-neutral-50/60'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                    <span className="font-semibold text-neutral-900 truncate">
                      {formatRecommendedAction(row.action)}
                    </span>
                    <span className="tabular-nums text-neutral-600 shrink-0">
                      {viewMode === 'companies' ? (
                        <>
                          <strong className="text-neutral-950">
                            {formatInt(row.totalCompanies)}
                          </strong>{' '}
                          cos · {formatInt(row.openJobs)} open jobs
                        </>
                      ) : (
                        <>
                          <strong className="text-emerald-800">{formatInt(row.openJobs)}</strong>{' '}
                          open / {formatInt(row.closedJobs)} closed
                        </>
                      )}
                    </span>
                  </div>

                  <div className="h-3 w-full rounded-[4px] bg-neutral-100 overflow-hidden">
                    <div
                      className="h-full flex overflow-hidden rounded-[4px]"
                      style={{ width: `${trackWidthPct}%` }}
                    >
                      {seg1Pct > 0 && (
                        <div className="h-full bg-emerald-700" style={{ width: `${seg1Pct}%` }} />
                      )}
                      {seg2Pct > 0 && (
                        <div className="h-full bg-neutral-400" style={{ width: `${seg2Pct}%` }} />
                      )}
                      {seg3Pct > 0 && (
                        <div className="h-full bg-rose-700" style={{ width: `${seg3Pct}%` }} />
                      )}
                      {seg4Pct > 0 && (
                        <div className="h-full bg-neutral-300" style={{ width: `${seg4Pct}%` }} />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Action Diagnostic Inspector */}
          {activeRow && (
            <aside className="lg:col-span-4 rounded-[10px] border border-neutral-200 bg-neutral-50 p-4 flex flex-col justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                  Selected Action Diagnostics
                </p>
                <h3 className="text-base font-bold text-neutral-950 mt-0.5">
                  {formatRecommendedAction(activeRow.action)}
                </h3>
                <p className="text-[11px] font-mono text-neutral-500 mb-4">{activeRow.action}</p>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                    <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                      Companies
                    </dt>
                    <dd className="text-lg font-bold text-neutral-950 tabular-nums mt-0.5">
                      {formatInt(activeRow.totalCompanies)}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                    <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                      Yielding Cos
                    </dt>
                    <dd className="text-lg font-bold text-emerald-800 tabular-nums mt-0.5">
                      {formatInt(activeRow.companiesWithOpenJobs)}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                    <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                      Open Jobs
                    </dt>
                    <dd className="text-lg font-bold text-neutral-950 tabular-nums mt-0.5">
                      {formatInt(activeRow.openJobs)}
                    </dd>
                  </div>
                  <div className="rounded-[8px] border border-neutral-200 bg-white p-2.5">
                    <dt className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">
                      Closed Jobs
                    </dt>
                    <dd className="text-lg font-bold text-neutral-600 tabular-nums mt-0.5">
                      {formatInt(activeRow.closedJobs)}
                    </dd>
                  </div>
                </dl>

                <ul className="mt-4 space-y-1.5 text-xs text-neutral-600 tabular-nums">
                  <li className="flex justify-between">
                    <span>Active / Approved</span>
                    <strong className="text-neutral-900">
                      {formatInt(activeRow.activeCompanies)} /{' '}
                      {formatInt(activeRow.approvedCompanies)}
                    </strong>
                  </li>
                  <li className="flex justify-between">
                    <span>Crawl Quarantined</span>
                    <strong
                      className={
                        activeRow.crawlFailedCompanies > 0 ? 'text-rose-700' : 'text-neutral-900'
                      }
                    >
                      {formatInt(activeRow.crawlFailedCompanies)}
                    </strong>
                  </li>
                  <li className="flex justify-between">
                    <span>Needs Manual Review</span>
                    <strong className="text-neutral-900">
                      {formatInt(activeRow.needsManualReview)}
                    </strong>
                  </li>
                  <li className="flex justify-between">
                    <span>Needs Enrichment</span>
                    <strong className="text-neutral-900">
                      {formatInt(activeRow.needsEnrichment)}
                    </strong>
                  </li>
                  <li className="flex justify-between">
                    <span>Never Crawled</span>
                    <strong className="text-neutral-900">
                      {formatInt(activeRow.neverCrawled)}
                    </strong>
                  </li>
                </ul>
              </div>

              {activeRow.action !== 'UNASSIGNED' && (
                <Link
                  href={`/admin/companies?action=${encodeURIComponent(activeRow.action)}`}
                  className="mt-5 btn-pill-secondary text-xs w-full text-center"
                >
                  Inspect in Companies →
                </Link>
              )}
            </aside>
          )}
        </div>
      )}
    </section>
  );
}

export function CompanyHygieneMatrix({ rows }: { rows: HygieneAuditRow[] }) {
  const readinessRows = rows.filter((r) => r.group === 'readiness');
  const riskRows = rows.filter((r) => r.group === 'risk');

  return (
    <section
      aria-labelledby="hygiene-heading"
      className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="mb-5">
        <p className="eyebrow">Data Engineering Audit</p>
        <h2 id="hygiene-heading" className="text-base sm:text-lg font-bold text-neutral-950">
          Company Metadata Completeness &amp; Operational Risk Flags
        </h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          Exact field coverage across all companies—no silent imputation or placeholder inflation.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Readiness Signals */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3">
            Metadata Coverage (Higher = Better)
          </h3>
          <div className="space-y-3">
            {readinessRows.map((row) => (
              <Link
                key={row.key}
                href={row.filterHref}
                className="block group rounded-[8px] p-1.5 -mx-1.5 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                  <span className="font-medium text-neutral-800 group-hover:text-neutral-950">
                    {row.label}
                  </span>
                  <span className="tabular-nums text-neutral-600 shrink-0">
                    <strong className="text-neutral-950">{row.ratePct}%</strong> (
                    {formatInt(row.count)}/{formatInt(row.total)})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.ratePct >= 75
                        ? 'bg-emerald-700'
                        : row.ratePct >= 45
                          ? 'bg-neutral-800'
                          : 'bg-amber-600'
                    }`}
                    style={{ width: `${Math.max(row.count > 0 ? 1.5 : 0, row.ratePct)}%` }}
                  />
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Risk / Blocker Signals */}
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 mb-3">
            Operational Blockers &amp; Queues (Lower = Healthier)
          </h3>
          <div className="space-y-3">
            {riskRows.map((row) => (
              <Link
                key={row.key}
                href={row.filterHref}
                className="block group rounded-[8px] p-1.5 -mx-1.5 hover:bg-neutral-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                  <span className="font-medium text-neutral-800 group-hover:text-neutral-950">
                    {row.label}
                  </span>
                  <span className="tabular-nums text-neutral-600 shrink-0">
                    <strong className={row.count > 0 ? 'text-rose-700' : 'text-emerald-800'}>
                      {row.ratePct}%
                    </strong>{' '}
                    ({formatInt(row.count)}/{formatInt(row.total)})
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.count === 0
                        ? 'bg-emerald-700'
                        : row.ratePct >= 15
                          ? 'bg-rose-700'
                          : 'bg-amber-600'
                    }`}
                    style={{ width: `${Math.max(row.count > 0 ? 2 : 0, row.ratePct)}%` }}
                  />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ParetoConcentrationChart({
  concentration,
  openJobsTotal,
}: {
  concentration: HiringConcentrationMetrics;
  openJobsTotal: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const items = concentration.topCompanies;
  const maxOpen = Math.max(1, ...items.map((c) => c.openJobs));

  // Responsive SVG coordinate space
  const width = 640;
  const height = 240;
  const padLeft = 40;
  const padRight = 40;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const polylinePoints = items
    .map((item, idx) => {
      const slotW = plotW / Math.max(1, items.length);
      const x = padLeft + slotW * idx + slotW / 2;
      const y = padTop + plotH - (item.cumulativeSharePct / 100) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const pareto80Y = padTop + plotH * 0.2;
  const activeItem = hoveredIdx !== null ? items[hoveredIdx] : items[0];

  return (
    <section
      aria-labelledby="pareto-heading"
      className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div>
          <p className="eyebrow">Supply Concentration Risk</p>
          <h2 id="pareto-heading" className="text-base sm:text-lg font-bold text-neutral-950">
            Top-10 Company Pareto Concentration (Open Jobs)
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Measures how heavily live job supply depends on a handful of employers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs tabular-nums">
          <span className="rounded-[8px] border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-neutral-700">
            Top 5 Share: <strong className="text-neutral-950">{concentration.top5SharePct}%</strong>
          </span>
          <span className="rounded-[8px] border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-neutral-700">
            Top 10 Share:{' '}
            <strong className="text-neutral-950">{concentration.top10SharePct}%</strong>
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-[8px] border border-neutral-100 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
          Zero companies currently hold OPEN jobs.
        </div>
      ) : (
        <>
          {/* SVG Pareto Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[440px] h-auto select-none"
              role="img"
              aria-label="Pareto chart of top 10 companies by open job volume and cumulative percentage share"
            >
              {/* Horizontal Grid Lines */}
              {[0, 25, 50, 75, 100].map((mark) => {
                const y = padTop + plotH - (mark / 100) * plotH;
                return (
                  <g key={mark}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={width - padRight}
                      y2={y}
                      stroke="#e8e8ea"
                      strokeWidth="1"
                    />
                    <text
                      x={width - padRight + 6}
                      y={y + 3}
                      fontSize="9"
                      fill="#6e6e73"
                      className="tabular-nums"
                    >
                      {mark}%
                    </text>
                  </g>
                );
              })}

              {/* 80% Pareto Threshold Line */}
              <line
                x1={padLeft}
                y1={pareto80Y}
                x2={width - padRight}
                y2={pareto80Y}
                stroke="#b45309"
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              <text x={padLeft + 4} y={pareto80Y - 4} fontSize="9" fill="#b45309" fontWeight="600">
                80% concentration threshold
              </text>

              {/* Left Y-axis top label */}
              <text x={padLeft - 6} y={padTop + 4} textAnchor="end" fontSize="9" fill="#6e6e73">
                {formatInt(maxOpen)}
              </text>
              <text x={padLeft - 6} y={padTop + plotH} textAnchor="end" fontSize="9" fill="#6e6e73">
                0
              </text>

              {/* Bars */}
              {items.map((item, idx) => {
                const slotW = plotW / items.length;
                const barW = Math.min(34, slotW * 0.58);
                const x = padLeft + slotW * idx + (slotW - barW) / 2;
                const barH = Math.max(2, (item.openJobs / maxOpen) * plotH);
                const y = padTop + plotH - barH;
                const isActive = hoveredIdx === idx;

                return (
                  <g
                    key={item.companyId}
                    tabIndex={0}
                    role="button"
                    aria-label={`${item.companyName}: ${item.openJobs} open jobs (${item.shareOfOpenJobsPct}% share, ${item.cumulativeSharePct}% cumulative)`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onFocus={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="3"
                      fill={isActive ? '#111114' : item.crawlFailed ? '#be123c' : '#3f3f46'}
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 5}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="600"
                      fill="#111114"
                    >
                      {item.openJobs}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={padTop + plotH + 14}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#6e6e73"
                    >
                      #{idx + 1}
                    </text>
                  </g>
                );
              })}

              {/* Cumulative Share Polyline */}
              {items.length > 1 && (
                <polyline fill="none" stroke="#047857" strokeWidth="2" points={polylinePoints} />
              )}

              {items.map((item, idx) => {
                const slotW = plotW / items.length;
                const cx = padLeft + slotW * idx + slotW / 2;
                const cy = padTop + plotH - (item.cumulativeSharePct / 100) * plotH;
                return (
                  <circle
                    key={`pt-${item.companyId}`}
                    cx={cx}
                    cy={cy}
                    r={hoveredIdx === idx ? 4.5 : 3}
                    fill="#047857"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>
          </div>

          {/* Active Company Bar Inspector */}
          {activeItem && (
            <div className="mt-3 rounded-[8px] border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <Link
                  href={`/admin/companies/${encodeURIComponent(activeItem.companyId)}`}
                  className="font-bold text-neutral-950 hover:underline truncate inline-block max-w-full"
                >
                  {activeItem.companyName}
                </Link>
                <span className="text-neutral-500 ml-2">
                  ({formatRecommendedAction(activeItem.recommendedAction)}
                  {activeItem.crawlFailed ? ' · Quarantined' : ''})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 tabular-nums text-neutral-700 shrink-0">
                <span>
                  Open:{' '}
                  <strong className="text-neutral-950">{formatInt(activeItem.openJobs)}</strong>
                </span>
                <span>
                  Share: <strong>{activeItem.shareOfOpenJobsPct}%</strong>
                </span>
                <span>
                  Cumulative:{' '}
                  <strong className="text-emerald-800">{activeItem.cumulativeSharePct}%</strong>
                </span>
              </div>
            </div>
          )}

          {/* Compact Table of Top Employers */}
          <div className="mt-4 overflow-x-auto">
            <table className="table-clean text-xs">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Company</th>
                  <th>Action</th>
                  <th className="text-right">Open</th>
                  <th className="text-right">Closed</th>
                  <th className="text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr
                    key={item.companyId}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    className="hover:bg-neutral-50/70"
                  >
                    <td className="font-mono text-neutral-400">{idx + 1}</td>
                    <td className="font-semibold text-neutral-900">
                      <Link
                        href={`/admin/companies/${encodeURIComponent(item.companyId)}`}
                        className="hover:underline"
                      >
                        {item.companyName}
                      </Link>
                    </td>
                    <td className="text-neutral-600">
                      {formatRecommendedAction(item.recommendedAction)}
                      {item.crawlFailed && (
                        <span className="ml-1.5 badge-danger text-[10px]">Failed</span>
                      )}
                    </td>
                    <td className="text-right font-semibold tabular-nums">
                      {formatInt(item.openJobs)}
                    </td>
                    <td className="text-right text-neutral-500 tabular-nums">
                      {formatInt(item.closedJobs)}
                    </td>
                    <td className="text-right font-mono tabular-nums">
                      {item.shareOfOpenJobsPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="mt-4 text-[11px] text-neutral-500 tabular-nums">
        Active hiring breadth: <strong>{formatInt(concentration.companiesWithOpenJobs)}</strong>{' '}
        companies contribute {formatInt(openJobsTotal)} open jobs;{' '}
        <strong className="text-amber-800">
          {formatInt(concentration.zeroOpenJobMonitorReadyCount)}
        </strong>{' '}
        monitor-ready companies currently yield 0 open jobs.
      </p>
    </section>
  );
}

const WORK_MODE_COLORS = ['#111114', '#52525b', '#047857', '#d4d4d8', '#b45309'];

export function JobQualityAndWorkModePanel({
  summary,
  readiness,
}: {
  summary: AnalyticsSummaryMetrics;
  readiness: JobCompletenessMetrics;
}) {
  const openTotal = summary.openJobs;

  const attributeBars = [
    {
      label: 'Application URL Present',
      count: readiness.openJobsWithApplicationUrl,
      badIfLow: true,
    },
    { label: 'Location Parsed', count: readiness.openJobsWithLocation, badIfLow: true },
    { label: 'Skills Extracted', count: readiness.openJobsWithSkills, badIfLow: false },
    { label: 'Work Mode Normalized', count: readiness.openJobsWithWorkMode, badIfLow: false },
    { label: 'Experience Extracted', count: readiness.openJobsWithExperience, badIfLow: false },
    { label: 'Application Deadline Set', count: readiness.openJobsWithDeadline, badIfLow: false },
  ];

  // Build SVG Donut segments for OPEN jobs by Work Mode
  const workModeOpenSum = Math.max(
    1,
    readiness.workModes.reduce((sum, w) => sum + w.openJobs, 0),
  );
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offsetAccumulator = 0;

  const donutSlices = readiness.workModes
    .filter((w) => w.openJobs > 0)
    .slice(0, 5)
    .map((item, idx) => {
      const fraction = item.openJobs / workModeOpenSum;
      const dashLength = fraction * circumference;
      const slice = {
        ...item,
        color: WORK_MODE_COLORS[idx % WORK_MODE_COLORS.length],
        dashArray: `${dashLength} ${circumference - dashLength}`,
        dashOffset: -offsetAccumulator,
        pct: calcPct(item.openJobs, workModeOpenSum),
      };
      offsetAccumulator += dashLength;
      return slice;
    });

  return (
    <section
      aria-labelledby="job-quality-heading"
      className="rounded-[10px] border border-neutral-200 bg-white p-5 sm:p-6"
    >
      <div className="mb-5">
        <p className="eyebrow">Job Payload Integrity</p>
        <h2 id="job-quality-heading" className="text-base sm:text-lg font-bold text-neutral-950">
          Open Job Completeness, Work Mode &amp; Freshness Decay
        </h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          Measures how matchable and trustworthy active OPEN job listings really are.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Work Mode Donut */}
        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5 border-b lg:border-b-0 lg:border-r border-neutral-100 pb-6 lg:pb-0 lg:pr-6">
          <div className="relative shrink-0 w-36 h-36">
            <svg
              viewBox="0 0 140 140"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label="Open jobs by work mode distribution"
            >
              <circle cx="70" cy="70" r={radius} fill="none" stroke="#f4f4f5" strokeWidth="18" />
              {donutSlices.map((slice) => (
                <circle
                  key={slice.workMode}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="18"
                  strokeDasharray={slice.dashArray}
                  strokeDashoffset={slice.dashOffset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl font-bold text-neutral-950 tabular-nums">
                {formatInt(openTotal)}
              </span>
              <span className="text-[10px] uppercase tracking-wider font-semibold text-neutral-400">
                Open Jobs
              </span>
            </div>
          </div>

          <div className="w-full space-y-2 text-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Work Mode Split (Open)
            </p>
            {readiness.workModes.length === 0 ? (
              <p className="text-neutral-500">No job records available.</p>
            ) : (
              readiness.workModes.slice(0, 6).map((wm, idx) => (
                <div key={wm.workMode} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-neutral-800 truncate">
                    <span
                      className="h-2.5 w-2.5 rounded-xs shrink-0"
                      style={{
                        backgroundColor:
                          wm.openJobs > 0
                            ? WORK_MODE_COLORS[idx % WORK_MODE_COLORS.length]
                            : '#e5e5e5',
                      }}
                    />
                    <span className="truncate">{wm.workMode}</span>
                  </span>
                  <span className="tabular-nums text-neutral-600 shrink-0">
                    <strong className="text-neutral-950">{formatInt(wm.openJobs)}</strong> (
                    {calcPct(wm.openJobs, openTotal)}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Field Fill Rates + Decay Alerts */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {attributeBars.map((bar) => {
              const rate = calcPct(bar.count, openTotal);
              return (
                <div key={bar.label} className="rounded-[8px] border border-neutral-100 p-3">
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                    <span className="font-medium text-neutral-800">{bar.label}</span>
                    <span className="tabular-nums font-bold text-neutral-950">{rate}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-neutral-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        rate >= 70
                          ? 'bg-emerald-700'
                          : bar.badIfLow && rate < 60
                            ? 'bg-rose-700'
                            : 'bg-neutral-800'
                      }`}
                      style={{ width: `${Math.max(bar.count > 0 ? 2 : 0, rate)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                    {formatInt(bar.count)} / {formatInt(openTotal)} open jobs
                  </p>
                </div>
              );
            })}
          </div>

          {/* Brutal Freshness & Hygiene Callouts */}
          <div className="grid gap-3 sm:grid-cols-3 text-xs tabular-nums">
            <div className="rounded-[8px] border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Stale &gt;7d Unseen
              </p>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  summary.staleOpenJobs7d > 0 ? 'text-amber-800' : 'text-neutral-950'
                }`}
              >
                {formatInt(summary.staleOpenJobs7d)}
              </p>
              <p className="text-[11px] text-neutral-500">
                {calcPct(summary.staleOpenJobs7d, openTotal)}% of OPEN (
                {formatInt(summary.staleOpenJobs14d)} &gt;14d)
              </p>
            </div>

            <div className="rounded-[8px] border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Expired Deadlines
              </p>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  summary.expiredDeadlineOpenJobs > 0 ? 'text-rose-700' : 'text-neutral-950'
                }`}
              >
                {formatInt(summary.expiredDeadlineOpenJobs)}
              </p>
              <p className="text-[11px] text-neutral-500">Still marked OPEN past deadline</p>
            </div>

            <div className="rounded-[8px] border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                Zero-Job Crawl Runs
              </p>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  summary.windowZeroJobSuccessRuns > 0 ? 'text-amber-800' : 'text-neutral-950'
                }`}
              >
                {formatInt(summary.windowZeroJobSuccessRuns)}
              </p>
              <p className="text-[11px] text-neutral-500">Succeeded HTTP yet yielded 0 jobs</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
