'use client';

import React, { useEffect, useState } from 'react';
import { useAdminApi } from './admin-api';

export type JobMaintenanceMode = 'soft' | 'hard' | 'restore';

export interface JobMaintenancePreview {
  totalJobs: number;
  openJobs: number;
  closedJobs: number;
  associatedCategories: number;
  associatedNotifications: number;
  companiesWithJobs: number;
}

export interface BulkJobOperationResult {
  success: boolean;
  mode: JobMaintenanceMode;
  affectedCount: number;
  openJobsBefore: number;
  totalJobsBefore: number;
  openJobsAfter: number;
  totalJobsAfter: number;
  durationMs: number;
  timestamp: string;
  message: string;
}

export interface JobMaintenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: JobMaintenanceMode;
  onSuccess?: () => void;
}

export function JobMaintenanceModal({
  isOpen,
  onClose,
  initialMode = 'soft',
  onSuccess,
}: JobMaintenanceModalProps) {
  const api = useAdminApi();

  const [mode, setMode] = useState<JobMaintenanceMode>(initialMode);
  const [preview, setPreview] = useState<JobMaintenancePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [confirmInput, setConfirmInput] = useState('');
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BulkJobOperationResult | null>(null);

  // Sync initialMode when modal opens
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setConfirmInput('');
      setError('');
      setResult(null);
    }
  }, [isOpen, initialMode]);

  // Fetch real-time preview data from database
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setLoadingPreview(true);
    setPreviewError('');

    api<JobMaintenancePreview>('/admin/jobs/maintenance/preview')
      .then((data) => {
        if (isMounted) setPreview(data);
      })
      .catch((err) => {
        if (isMounted) {
          setPreviewError(err instanceof Error ? err.message : 'Failed to retrieve preview.');
        }
      })
      .finally(() => {
        if (isMounted) setLoadingPreview(false);
      });

    return () => {
      isMounted = false;
    };
  }, [api, isOpen]);

  // Handle ESC key to dismiss
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !executing) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, executing, onClose]);

  if (!isOpen) return null;

  const isHardDelete = mode === 'hard';
  const isSoftDelete = mode === 'soft';
  const isRestore = mode === 'restore';

  // Safeguard requirement: exact confirmation token expected by the backend per mode
  const confirmationToken = isHardDelete
    ? 'CONFIRM_HARD_DELETE'
    : isSoftDelete
      ? 'CONFIRM_SOFT_DELETE'
      : 'CONFIRM_RESTORE';

  const isConfirmationSatisfied = isHardDelete ? confirmInput.trim() === 'DELETE ALL JOBS' : true; // Soft delete and restore use direct confirmation button click (payload sends exact backend token)

  const handleExecute = async () => {
    if (!isConfirmationSatisfied || executing) return;

    setExecuting(true);
    setError('');
    setResult(null);

    try {
      const response = await api<BulkJobOperationResult>('/admin/jobs/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          confirmation: confirmationToken,
        }),
      });

      setResult(response);
      if (onSuccess) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed. Please try again.');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-maintenance-title"
      onClick={() => {
        if (!executing) onClose();
      }}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-neutral-100 max-w-xl w-full p-6 sm:p-8 flex flex-col relative my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-5 border-b border-neutral-100">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                isHardDelete
                  ? 'bg-rose-50 border-rose-100 text-rose-600'
                  : isSoftDelete
                    ? 'bg-amber-50 border-amber-100 text-amber-600'
                    : 'bg-emerald-50 border-emerald-100 text-emerald-600'
              }`}
            >
              {isHardDelete ? (
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2m-6 5v6m4-6v6" />
                </svg>
              ) : isSoftDelete ? (
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4" />
                </svg>
              ) : (
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                  <path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                  <path d="M8 16H3v5" />
                </svg>
              )}
            </div>
            <div>
              <h2
                id="job-maintenance-title"
                className="text-lg font-bold text-neutral-900 tracking-tight"
              >
                Job Lifecycle & Crawler Preparation
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Enterprise bulk job inventory control · PostgreSQL Neon
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={executing}
            className="text-neutral-400 hover:text-neutral-700 text-sm font-semibold p-1.5 cursor-pointer disabled:opacity-50 transition"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Success View */}
        {result ? (
          <div className="py-6 space-y-5">
            <div className="p-5 bg-emerald-50/80 border border-emerald-200/90 rounded-2xl">
              <div className="flex items-center gap-2.5 text-emerald-800 font-bold text-sm mb-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white text-xs">
                  ✓
                </span>
                Operation Completed Successfully
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">{result.message}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Mode
                </p>
                <p className="text-xs font-bold text-neutral-900 uppercase mt-0.5">{result.mode}</p>
              </div>
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Affected
                </p>
                <p className="text-xs font-bold text-neutral-900 mt-0.5">
                  {result.affectedCount.toLocaleString()}
                </p>
              </div>
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Remaining
                </p>
                <p className="text-xs font-bold text-neutral-900 mt-0.5">
                  {result.totalJobsAfter.toLocaleString()}
                </p>
              </div>
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Duration
                </p>
                <p className="text-xs font-bold text-neutral-900 mt-0.5">{result.durationMs}ms</p>
              </div>
            </div>

            <div className="p-3.5 bg-neutral-100/60 rounded-xl text-xs text-neutral-600 leading-relaxed">
              💡 <strong>Next Step:</strong> You can now run your fresh crawler sweep via{' '}
              <code className="bg-white px-1.5 py-0.5 rounded border border-neutral-200 text-neutral-800 font-mono text-[11px]">
                pnpm crawl:daily
              </code>{' '}
              or the admin Crawler section. Any newly discovered jobs will cleanly populate the
              catalog!
            </div>

            <div className="pt-4 border-t border-neutral-100 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="btn-pill-primary text-xs px-6 py-2 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Configuration & Execution View */
          <div className="py-5 space-y-5">
            {/* Mode Switcher Tabs */}
            <div className="flex p-1 bg-neutral-100 rounded-xl text-xs font-semibold text-neutral-600">
              <button
                type="button"
                onClick={() => {
                  setMode('soft');
                  setConfirmInput('');
                  setError('');
                }}
                disabled={executing}
                className={`flex-1 py-2 px-3 rounded-lg text-center transition cursor-pointer ${
                  isSoftDelete
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'hover:text-neutral-900 disabled:opacity-50'
                }`}
              >
                Soft Delete (Archive)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('hard');
                  setConfirmInput('');
                  setError('');
                }}
                disabled={executing}
                className={`flex-1 py-2 px-3 rounded-lg text-center transition cursor-pointer ${
                  isHardDelete
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'hover:text-neutral-900 disabled:opacity-50'
                }`}
              >
                Hard Delete (Purge)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('restore');
                  setConfirmInput('');
                  setError('');
                }}
                disabled={executing}
                className={`flex-1 py-2 px-3 rounded-lg text-center transition cursor-pointer ${
                  isRestore
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'hover:text-neutral-900 disabled:opacity-50'
                }`}
              >
                Restore (Reopen All)
              </button>
            </div>

            {/* Impact Analysis Breakdown */}
            <div className="p-4 bg-neutral-50/80 rounded-2xl border border-neutral-200/80">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-neutral-800 uppercase tracking-wider">
                  Live Database Impact Analysis
                </span>
                {loadingPreview && (
                  <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 border-2 border-neutral-300 border-t-neutral-800 rounded-full animate-spin" />
                    Fetching metrics…
                  </span>
                )}
              </div>

              {previewError ? (
                <p className="text-xs text-rose-600">{previewError}</p>
              ) : preview ? (
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                    <p className="text-[10px] text-neutral-400 font-medium">Total Jobs in DB</p>
                    <p className="text-sm font-bold text-neutral-900 mt-0.5">
                      {preview.totalJobs.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                    <p className="text-[10px] text-neutral-400 font-medium">Active (OPEN)</p>
                    <p className="text-sm font-bold text-emerald-700 mt-0.5">
                      {preview.openJobs.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                    <p className="text-[10px] text-neutral-400 font-medium">Archived (CLOSED)</p>
                    <p className="text-sm font-bold text-neutral-600 mt-0.5">
                      {preview.closedJobs.toLocaleString()}
                    </p>
                  </div>
                </div>
              ) : null}

              {preview && (
                <div className="mt-3 pt-2.5 border-t border-neutral-200/60 flex items-center justify-between text-[11px] text-neutral-500">
                  <span>Linked companies: {preview.companiesWithJobs}</span>
                  <span>Job-category links: {preview.associatedCategories.toLocaleString()}</span>
                  <span>Notification logs: {preview.associatedNotifications.toLocaleString()}</span>
                </div>
              )}
            </div>

            {/* Mode Specific Explanation & Warning */}
            {isSoftDelete && (
              <div className="space-y-3">
                <div className="p-4 bg-amber-50/70 border border-amber-200/80 rounded-2xl text-xs text-amber-900 leading-relaxed">
                  <p className="font-bold text-amber-950 mb-1 flex items-center gap-1.5">
                    <span>📦</span> Non-Destructive Soft Delete
                  </p>
                  <p>
                    Marks all <strong>{preview?.openJobs ?? 0} active OPEN jobs</strong> as{' '}
                    <code className="bg-amber-100/70 px-1 py-0.5 rounded font-mono text-[11px] font-semibold text-amber-900">
                      CLOSED
                    </code>
                    .
                  </p>
                  <ul className="list-disc pl-4 mt-2 space-y-1 text-amber-800">
                    <li>
                      Preserves job history, job hashes, categories, job-category links, candidate
                      bookmarks, and logs.
                    </li>
                    <li>
                      <strong>After fresh crawl:</strong> Any vacancy still open on career pages is
                      automatically re-opened (
                      <code className="bg-amber-100/70 px-1 py-0.5 rounded font-mono text-[10px]">
                        OPEN
                      </code>
                      ), while removed vacancies remain closed.
                    </li>
                    <li>You can instantly filter by OPEN to see only newly active listings.</li>
                  </ul>
                </div>
              </div>
            )}

            {isHardDelete && (
              <div className="space-y-3">
                <div className="p-4 bg-rose-50/80 border border-rose-200 rounded-2xl text-xs text-rose-950 leading-relaxed">
                  <p className="font-bold text-rose-900 mb-1 flex items-center gap-1.5">
                    <span>🚨</span> Permanent Hard Delete (Purge All)
                  </p>
                  <p>
                    Permanently purges all <strong>{preview?.totalJobs ?? 0} jobs</strong> from the
                    database via cascading delete.
                  </p>
                  <ul className="list-disc pl-4 mt-2 space-y-1 text-rose-800">
                    <li>
                      Cascades and removes {preview?.associatedCategories ?? 0} per-job category
                      links and {preview?.associatedNotifications ?? 0} notification logs.
                    </li>
                    <li>
                      <strong>Categories &amp; companies preserved:</strong> Master categories and
                      company category assignments remain intact.
                    </li>
                    <li>
                      <strong>After fresh crawl:</strong> Every discovered vacancy will be ingested
                      as a brand-new opening with current discovery timestamps and new IDs.
                    </li>
                    <li className="font-bold text-rose-900">
                      This action is irreversible. No database undo exists.
                    </li>
                  </ul>
                </div>

                <div>
                  <label
                    htmlFor="hard-delete-confirmation"
                    className="block text-xs font-bold text-neutral-800 mb-1.5"
                  >
                    Type <span className="text-rose-600 font-mono">DELETE ALL JOBS</span> to
                    confirm:
                  </label>
                  <input
                    id="hard-delete-confirmation"
                    type="text"
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder="DELETE ALL JOBS"
                    disabled={executing}
                    className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:outline-none focus:border-rose-500 font-mono tracking-wide"
                    autoComplete="off"
                  />
                </div>
              </div>
            )}

            {isRestore && (
              <div className="space-y-3">
                <div className="p-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl text-xs text-emerald-900 leading-relaxed">
                  <p className="font-bold text-emerald-950 mb-1 flex items-center gap-1.5">
                    <span>🔄</span> Restore All Postings to OPEN
                  </p>
                  <p>
                    Transitions all <strong>{preview?.closedJobs ?? 0} closed jobs</strong> back to{' '}
                    <code className="bg-emerald-100/70 px-1 py-0.5 rounded font-mono text-[11px] font-semibold text-emerald-900">
                      OPEN
                    </code>{' '}
                    status. Useful if a soft delete was run by mistake before a crawl.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div
                className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* Modal Actions */}
            <div className="pt-4 border-t border-neutral-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={executing}
                className="btn-pill-secondary text-xs px-4 py-2 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleExecute}
                disabled={!isConfirmationSatisfied || executing}
                className={`text-xs px-5 py-2 rounded-full font-semibold transition cursor-pointer flex items-center gap-2 shadow-xs ${
                  isHardDelete
                    ? 'bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-40 disabled:hover:bg-rose-600'
                    : isSoftDelete
                      ? 'bg-neutral-900 hover:bg-neutral-800 text-white disabled:opacity-40'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40'
                }`}
              >
                {executing ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Processing…</span>
                  </>
                ) : isHardDelete ? (
                  <span>Purge All Jobs Permanently</span>
                ) : isSoftDelete ? (
                  <span>Archive All Open Jobs</span>
                ) : (
                  <span>Restore All to OPEN</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
