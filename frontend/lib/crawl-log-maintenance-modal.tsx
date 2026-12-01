'use client';

import React, { useEffect, useState } from 'react';
import { useAdminApi } from './admin-api';

export interface CrawlLogMaintenancePreview {
  totalLogs: number;
  linkedLogs: number;
  unlinkedLogs: number;
  successLogs: number;
  failureLogs: number;
  companiesWithLogs: number;
}

export interface PurgeCrawlLogsResult {
  success: boolean;
  affectedCount: number;
  totalLogsBefore: number;
  linkedLogsBefore: number;
  totalLogsAfter: number;
  durationMs: number;
  timestamp: string;
  message: string;
}

export interface CrawlLogMaintenanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const REQUIRED_PHRASE = 'DELETE ALL CRAWL LOGS';

export function CrawlLogMaintenanceModal({
  isOpen,
  onClose,
  onSuccess,
}: CrawlLogMaintenanceModalProps) {
  const api = useAdminApi();

  const [preview, setPreview] = useState<CrawlLogMaintenancePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [confirmInput, setConfirmInput] = useState('');
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PurgeCrawlLogsResult | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConfirmInput('');
      setError('');
      setResult(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    setLoadingPreview(true);
    setPreviewError('');

    api<CrawlLogMaintenancePreview>('/admin/crawl-logs/maintenance/preview', {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setPreview(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setPreviewError(err instanceof Error ? err.message : 'Failed to retrieve preview.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingPreview(false);
      });

    return () => controller.abort();
  }, [api, isOpen]);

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

  const hasLogsToPurge = preview ? preview.totalLogs > 0 : true;
  const isConfirmationSatisfied = confirmInput.trim() === REQUIRED_PHRASE && hasLogsToPurge;

  const handleExecute = async () => {
    if (!isConfirmationSatisfied || executing) return;

    setExecuting(true);
    setError('');
    setResult(null);

    try {
      const response = await api<PurgeCrawlLogsResult>('/admin/crawl-logs/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation: 'CONFIRM_HARD_DELETE',
        }),
      });

      setResult(response);
      if (onSuccess) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to purge crawl logs.');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crawl-log-maintenance-title"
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
            <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border bg-rose-50 border-rose-100 text-rose-600">
              <svg
                className="w-5 h-5"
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
            </div>
            <div>
              <h2
                id="crawl-log-maintenance-title"
                className="text-lg font-bold text-neutral-900 tracking-tight"
              >
                Hard Delete All Crawl Logs
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Permanent crawl_logs audit purge · PostgreSQL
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
                Crawl Logs Purged Successfully
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">{result.message}</p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Deleted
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
                  {result.totalLogsAfter.toLocaleString()}
                </p>
              </div>
              <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                <p className="text-[10px] font-semibold uppercase text-neutral-400 tracking-wider">
                  Duration
                </p>
                <p className="text-xs font-bold text-neutral-900 mt-0.5">{result.durationMs}ms</p>
              </div>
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
          <div className="py-5 space-y-5">
            {/* Live Database Impact Analysis */}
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
                <>
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                      <p className="text-[10px] text-neutral-400 font-medium">Total Logs in DB</p>
                      <p className="text-sm font-bold text-neutral-900 mt-0.5">
                        {preview.totalLogs.toLocaleString()}
                      </p>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                      <p className="text-[10px] text-neutral-400 font-medium">Success Runs</p>
                      <p className="text-sm font-bold text-emerald-700 mt-0.5">
                        {preview.successLogs.toLocaleString()}
                      </p>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-neutral-100 shadow-2xs">
                      <p className="text-[10px] text-neutral-400 font-medium">Failed Runs</p>
                      <p className="text-sm font-bold text-rose-600 mt-0.5">
                        {preview.failureLogs.toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-neutral-200/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                    <span>Linked logs: {preview.linkedLogs.toLocaleString()}</span>
                    <span>Unlinked logs: {preview.unlinkedLogs.toLocaleString()}</span>
                    <span>Companies with logs: {preview.companiesWithLogs.toLocaleString()}</span>
                  </div>
                </>
              ) : null}
            </div>

            {/* Warning */}
            <div className="p-4 bg-rose-50/80 border border-rose-200 rounded-2xl text-xs text-rose-950 leading-relaxed">
              <p className="font-bold text-rose-900 mb-1 flex items-center gap-1.5">
                <span>Permanent Hard Delete (Purge All Crawl Logs)</span>
              </p>
              <p>
                Permanently deletes all{' '}
                <strong>{preview ? preview.totalLogs.toLocaleString() : '—'} crawl logs</strong>{' '}
                from the database inside an atomic transaction.
              </p>
              <ul className="list-disc pl-4 mt-2 space-y-1 text-rose-800">
                <li>
                  Removes both company-linked telemetry ({preview?.linkedLogs.toLocaleString() ?? 0}
                  ) and any unlinked crawl logs ({preview?.unlinkedLogs.toLocaleString() ?? 0}).
                </li>
                <li>
                  <strong>Core data preserved:</strong> Companies, jobs, categories, candidates, and
                  notification records remain completely intact.
                </li>
                <li className="font-bold text-rose-900">
                  This action is irreversible. No database undo exists.
                </li>
              </ul>
            </div>

            {preview && preview.totalLogs === 0 ? (
              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded-xl text-xs text-neutral-600">
                No crawl logs currently exist in the database to purge.
              </div>
            ) : (
              <div>
                <label
                  htmlFor="hard-delete-crawl-logs-confirmation"
                  className="block text-xs font-bold text-neutral-800 mb-1.5"
                >
                  Type <span className="text-rose-600 font-mono">{REQUIRED_PHRASE}</span> to
                  confirm:
                </label>
                <input
                  id="hard-delete-crawl-logs-confirmation"
                  type="text"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  placeholder={REQUIRED_PHRASE}
                  disabled={executing}
                  className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:outline-none focus:border-rose-500 font-mono tracking-wide"
                  autoComplete="off"
                />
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
                onClick={() => void handleExecute()}
                disabled={!isConfirmationSatisfied || executing}
                className="text-xs px-5 py-2 rounded-full font-semibold transition cursor-pointer flex items-center gap-2 shadow-xs bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-40 disabled:hover:bg-rose-600 disabled:cursor-not-allowed"
              >
                {executing ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Purging…</span>
                  </>
                ) : (
                  <span>Purge All Crawl Logs Permanently</span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
