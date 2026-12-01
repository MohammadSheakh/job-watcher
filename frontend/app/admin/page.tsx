'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAdminApi } from '../../lib/admin-api';
import { JobMaintenanceModal, type JobMaintenanceMode } from '../../lib/job-maintenance-modal';

interface DashboardData {
  stats: {
    companies: number;
    monitorReady: number;
    jobs: number;
    openJobs: number;
    candidates: number;
    notifications: number;
    crawlFailures24h: number;
  };
  settings: {
    aiEnabled: boolean;
    aiMatchingEnabled: boolean;
    aiProvider: string;
    aiDailyLimit: number;
    aiSkillExtractionEnabled: boolean;
    defaultMatchThreshold: number;
    emailEnabled: boolean;
    quickSearchDailyLimit: number;
    quickSearchAiDailyLimit: number;
    quickSearchCompanyLimit: number;
  };
  recentCrawlLogs: Array<{
    id: string;
    companyName: string;
    checkedAt: string;
    success: boolean;
    jobsFound: number;
    error: string | null;
  }>;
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

export default function AdminDashboardPage() {
  const api = useAdminApi();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Bulk Maintenance Modal state
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState<JobMaintenanceMode>('soft');

  const fetchDashboard = useCallback(() => {
    return api<DashboardData>('/admin/dashboard')
      .then((res) => setData(res))
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
      });
  }, [api]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    api<DashboardData>('/admin/dashboard', { signal: controller.signal })
      .then((res) => setData(res))
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [api]);

  const openMaintenance = (mode: JobMaintenanceMode) => {
    setMaintenanceMode(mode);
    setMaintenanceOpen(true);
  };

  if (loading) {
    return (
      <div className="py-12">
        <p className="text-sm text-neutral-400">Loading dashboard…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="py-12">
        <p className="text-sm text-rose-600" role="alert">
          {error || 'Dashboard unavailable.'}
        </p>
      </div>
    );
  }

  const { stats, settings, recentCrawlLogs } = data;
  const closedJobs = Math.max(0, stats.jobs - stats.openJobs);

  return (
    <div className="max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Dashboard</h1>
          <p className="text-sm text-neutral-500 mt-1">Live Neon-backed operational intelligence</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openMaintenance('soft')}
            className="btn-pill-secondary text-xs px-3.5 py-2 font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-neutral-100 transition"
          >
            <span>📦</span>
            <span>Soft Delete Jobs</span>
          </button>
          <button
            type="button"
            onClick={() => openMaintenance('hard')}
            className="text-xs px-3.5 py-2 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100 transition flex items-center gap-1.5 cursor-pointer"
          >
            <span>🚨</span>
            <span>Hard Delete Jobs</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-7 border-b border-neutral-100 pb-8 mb-10">
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Companies
          </p>
          <p className="text-4xl font-bold tracking-tight text-neutral-900">{stats.companies}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Monitor Ready
          </p>
          <p className="text-4xl font-bold tracking-tight text-neutral-900">{stats.monitorReady}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Total Jobs
          </p>
          <p className="text-4xl font-bold tracking-tight text-neutral-900">{stats.jobs}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Open Jobs
          </p>
          <p className="text-4xl font-bold tracking-tight text-emerald-700">{stats.openJobs}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Candidates
          </p>
          <p className="text-4xl font-bold tracking-tight text-neutral-900">{stats.candidates}</p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Notifications
          </p>
          <p className="text-4xl font-bold tracking-tight text-neutral-900">
            {stats.notifications}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-neutral-400 tracking-wider uppercase mb-1">
            Crawler Failures
          </p>
          <p
            className={`text-4xl font-bold tracking-tight ${
              stats.crawlFailures24h > 0 ? 'text-rose-600' : 'text-neutral-900'
            }`}
          >
            {stats.crawlFailures24h}
          </p>
        </div>
      </div>

      {/* Job Lifecycle & Fresh Crawl Preparation Suite */}
      <div className="mb-10 p-6 bg-neutral-50/70 rounded-3xl border border-neutral-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-neutral-900">
                Job Lifecycle & Fresh Crawl Preparation
              </h2>
              <span className="badge-neutral text-[11px] font-mono">Neon DB</span>
            </div>
            <p className="text-xs text-neutral-500 mt-1">
              Soft delete or purge current job inventory before running fresh crawler cycles to
              clearly isolate newly populated vacancies.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="bg-white border border-neutral-200 px-2.5 py-1 rounded-lg text-neutral-700 font-medium">
              Total: <strong className="text-neutral-950 font-bold">{stats.jobs}</strong>
            </span>
            <span className="bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg text-emerald-800 font-medium">
              Active OPEN: <strong className="font-bold">{stats.openJobs}</strong>
            </span>
            <span className="bg-white border border-neutral-200 px-2.5 py-1 rounded-lg text-neutral-500 font-medium">
              Archived CLOSED: <strong className="font-bold text-neutral-700">{closedJobs}</strong>
            </span>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Option A: Soft Delete Card */}
          <div className="rounded-2xl border border-neutral-200 bg-white p-5 flex flex-col justify-between shadow-2xs hover:border-neutral-300 transition">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg">📦</span>
                  <span className="text-sm font-bold text-neutral-900">Soft Delete (Archive)</span>
                </div>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                  Non-Destructive · Reversible
                </span>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                Transitions all <strong>{stats.openJobs} active OPEN jobs</strong> to{' '}
                <code className="bg-neutral-100 px-1 py-0.5 rounded text-[11px] font-mono text-neutral-800">
                  CLOSED
                </code>
                . Retains all database records, master categories, job-category links, and applicant
                notification logs.
              </p>
              <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-100 text-[11px] text-amber-900 mb-4 leading-normal">
                ✨ <strong>Why use this:</strong> On fresh crawl, live postings found on career
                pages will automatically flip back to{' '}
                <code className="font-mono text-amber-950">OPEN</code>, while removed vacancies stay
                closed.
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
              {closedJobs > 0 ? (
                <button
                  type="button"
                  onClick={() => openMaintenance('restore')}
                  className="text-[11px] font-semibold text-neutral-500 hover:text-neutral-900 underline cursor-pointer"
                >
                  Restore closed ({closedJobs})
                </button>
              ) : (
                <span className="text-[11px] text-neutral-400">All jobs open</span>
              )}

              <button
                type="button"
                onClick={() => openMaintenance('soft')}
                disabled={stats.openJobs === 0}
                className="btn-pill-primary text-xs px-4 py-1.5 font-semibold cursor-pointer disabled:opacity-40"
              >
                Archive All Open Jobs ({stats.openJobs})
              </button>
            </div>
          </div>

          {/* Option B: Hard Delete Card */}
          <div className="rounded-2xl border border-rose-200 bg-white p-5 flex flex-col justify-between shadow-2xs hover:border-rose-300 transition">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🚨</span>
                  <span className="text-sm font-bold text-neutral-900">Hard Delete (Purge)</span>
                </div>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                  Permanent · Irreversible
                </span>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                Permanently eradicates all <strong>{stats.jobs} jobs</strong> from PostgreSQL via
                cascading delete. Removes per-job links and applicant notification history while
                preserving master categories and company categories.
              </p>
              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-100 text-[11px] text-rose-900 mb-4 leading-normal">
                ⚠️ <strong>Full Clean Slate:</strong> The next crawl will ingest every posting as a
                completely fresh discovery with current timestamps and new unique IDs.
              </div>
            </div>

            <div className="pt-3 border-t border-rose-100 flex items-center justify-between gap-2">
              <span className="text-[11px] text-rose-500 font-medium">
                Cascades to notifications
              </span>
              <button
                type="button"
                onClick={() => openMaintenance('hard')}
                disabled={stats.jobs === 0}
                className="text-xs px-4 py-1.5 rounded-full font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer disabled:opacity-40 shadow-xs"
              >
                Purge All Jobs Permanently ({stats.jobs})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Controls Section */}
      <div className="mb-10">
        <h2 className="text-base font-semibold text-neutral-900 mb-4">Controls</h2>
        <div className="grid gap-5 sm:grid-cols-2 max-w-4xl">
          {/* AI Control Card */}
          <div className="rounded-2xl border border-neutral-200/80 p-5 bg-white flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-neutral-900">AI</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  settings.aiEnabled
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {settings.aiEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              Matching: {settings.aiMatchingEnabled ? 'enabled' : 'disabled'} · daily limit{' '}
              {settings.aiDailyLimit}
            </p>
          </div>

          {/* Email Control Card */}
          <div className="rounded-2xl border border-neutral-200/80 p-5 bg-white flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-neutral-900">Email</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  settings.emailEnabled
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {settings.emailEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              Default match threshold {settings.defaultMatchThreshold}%
            </p>
          </div>
        </div>
      </div>

      {/* Recent Crawler Activity Table */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-neutral-900">Recent crawler activity</h2>
          <Link
            href="/admin/crawl-logs"
            className="text-xs font-medium text-neutral-500 hover:text-black transition"
          >
            View all logs →
          </Link>
        </div>
        <div className="w-full overflow-x-auto">
          {recentCrawlLogs.length === 0 ? (
            <p className="py-6 text-xs text-neutral-400">No crawler runs recorded yet.</p>
          ) : (
            <table className="table-clean">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Checked</th>
                  <th>Status</th>
                  <th>Jobs</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {recentCrawlLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="font-semibold text-neutral-900">{log.companyName}</td>
                    <td className="text-xs text-neutral-500 whitespace-nowrap">
                      {formatDate(log.checkedAt)}
                    </td>
                    <td>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium inline-flex items-center ${
                          log.success
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {log.success ? 'Success' : 'Failed'}
                      </span>
                    </td>
                    <td className="text-sm text-neutral-800">{log.jobsFound}</td>
                    <td className="text-xs text-neutral-400">{log.error ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Enterprise Job Maintenance Modal */}
      <JobMaintenanceModal
        isOpen={maintenanceOpen}
        initialMode={maintenanceMode}
        onClose={() => setMaintenanceOpen(false)}
        onSuccess={() => {
          void fetchDashboard();
        }}
      />
    </div>
  );
}
