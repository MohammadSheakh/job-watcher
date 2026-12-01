'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAdminApi } from '../../../../lib/admin-api';
import {
  companyActions,
  type Category,
  type CompanyDetail,
} from '../../../../lib/company-intelligence';

export default function AdminCompanyPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const api = useAdminApi();
  const [company, setCompany] = useState<CompanyDetail | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completingReview, setCompletingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');
  const [enriching, setEnriching] = useState(false);
  const [enrichmentMsg, setEnrichmentMsg] = useState('');
  const [enrichWebsiteOverride, setEnrichWebsiteOverride] = useState('');
  const [retry, setRetry] = useState(0);

  // Delete modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Candidate recommendation approval state
  const [approving, setApproving] = useState(false);
  const [approvalMsg, setApprovalMsg] = useState('');
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Crawl failure reset state
  const [resettingCrawlFailure, setResettingCrawlFailure] = useState(false);
  const [crawlResetMsg, setCrawlResetMsg] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setCompany(null);
    setError('');
    setSaved(false);
    setReviewMsg('');
    setEnrichmentMsg('');
    Promise.all([
      api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`, {
        signal: controller.signal,
      }),
      api<Category[]>('/admin/categories', { signal: controller.signal }),
    ])
      .then(([detail, catalog]) => {
        setCompany(detail);
        setCategories(catalog);
        if (detail.websiteUrl) {
          setEnrichWebsiteOverride(detail.websiteUrl);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : 'Company could not be loaded.');
      });
    return () => controller.abort();
  }, [api, id, retry]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await api(`/admin/companies/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: text('name'),
          websiteUrl: text('websiteUrl') || undefined,
          careerUrl: text('careerUrl') || undefined,
          linkedinUrl: text('linkedinUrl') || undefined,
          email: text('email') || undefined,
          location: text('location') || undefined,
          techStack: text('techStack') || undefined,
          notes: text('notes') || undefined,
          recommendedAction: text('recommendedAction') || undefined,
          statusResearchHint: text('statusResearchHint') || undefined,
          approvalStatus: text('approvalStatus') || undefined,
          active: form.has('active'),
          categories: form.getAll('categories').map(String),
        }),
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Company could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function approveCompany() {
    setApproving(true);
    setError('');
    setApprovalMsg('');
    try {
      await api(`/admin/companies/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setApprovalMsg(
        'Company approved! It is now active, publicly listed in the catalog, and queued for crawling.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Company approval failed.');
    } finally {
      setApproving(false);
    }
  }

  async function rejectCompany() {
    setRejecting(true);
    setError('');
    try {
      await api(`/admin/companies/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() || undefined }),
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setRejectModalOpen(false);
      setApprovalMsg(
        'Company recommendation declined. It remains inactive and hidden from the public catalog.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to decline recommendation.');
    } finally {
      setRejecting(false);
    }
  }

  async function completeReview() {
    setCompletingReview(true);
    setError('');
    setReviewMsg('');
    try {
      const res = await api<{
        ok: boolean;
        recommendedAction: string;
        needsManualReview: boolean;
      }>(`/admin/companies/${encodeURIComponent(id)}/complete-review`, {
        method: 'POST',
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setReviewMsg(
        `Manual review completed! Recommended action recalculated to "${res.recommendedAction}".`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Review could not be completed.');
    } finally {
      setCompletingReview(false);
    }
  }

  async function enrichCompany() {
    setEnriching(true);
    setError('');
    setEnrichmentMsg('');
    try {
      const res = await api<{
        ok: boolean;
        recommendedAction: string;
        careerUrl: string | null;
        discoveredFromHtml: boolean;
      }>(`/admin/companies/${encodeURIComponent(id)}/enrich`, {
        method: 'POST',
        body: JSON.stringify({
          websiteUrl: enrichWebsiteOverride.trim() || undefined,
        }),
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setEnrichmentMsg(
        res.discoveredFromHtml
          ? `Enrichment successful: Discovered career page "${res.careerUrl}" and updated status to "${res.recommendedAction}".`
          : `Enrichment processed: Status updated to "${res.recommendedAction}". ${res.careerUrl ? 'Career page confirmed.' : 'No career link found on homepage.'}`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enrichment failed.');
    } finally {
      setEnriching(false);
    }
  }

  async function enrichFromLinkedIn() {
    setEnriching(true);
    setError('');
    setEnrichmentMsg('');
    try {
      const res = await api<{
        companyId: string;
        companyName: string;
        websiteUrl: string | null;
        careerUrl: string | null;
        success: boolean;
        actionTaken: string;
        error?: string;
      }>(`/admin/companies/${encodeURIComponent(id)}/enrich-linkedin`, {
        method: 'POST',
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      if (refreshed.websiteUrl) {
        setEnrichWebsiteOverride(refreshed.websiteUrl);
      }
      if (res.success) {
        setEnrichmentMsg(
          `LinkedIn enrichment successful: Extracted website "${res.websiteUrl}"${res.careerUrl ? ` and discovered career page "${res.careerUrl}"` : ''} (action: ${refreshed.recommendedAction}).`,
        );
      } else {
        setError(
          `LinkedIn enrichment was not able to find website: ${res.error || 'No official website link identified'}`,
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'LinkedIn enrichment failed.');
    } finally {
      setEnriching(false);
    }
  }

  async function resetCrawlFailure() {
    setResettingCrawlFailure(true);
    setError('');
    setCrawlResetMsg('');
    try {
      await api(`/admin/companies/${encodeURIComponent(id)}/reset-crawl-failure`, {
        method: 'POST',
      });
      const refreshed = await api<CompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`);
      setCompany(refreshed);
      setCrawlResetMsg(
        'Crawl failure cleared. This company will be included in the next pnpm run crawl:daily sweep.',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to reset crawl failure.');
    } finally {
      setResettingCrawlFailure(false);
    }
  }

  async function confirmDeleteCompany() {
    if (!company) return;
    setIsDeleting(true);
    setDeleteError('');
    try {
      await api(`/admin/companies/${encodeURIComponent(company.id)}`, {
        method: 'DELETE',
      });
      router.push('/admin/companies');
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete company. Please try again.',
      );
      setIsDeleting(false);
    }
  }

  // Handle ESC key for modal dismissal
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (deleteModalOpen && !isDeleting) {
          setDeleteModalOpen(false);
          setDeleteError('');
        } else if (rejectModalOpen && !rejecting) {
          setRejectModalOpen(false);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteModalOpen, isDeleting, rejectModalOpen, rejecting]);

  return (
    <>
      <Link href="/admin/companies">← Back to companies</Link>
      <h1>{company?.name ?? 'Company details'}</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!company ? (
        error ? (
          <button onClick={() => setRetry((value) => value + 1)}>Retry</button>
        ) : (
          <p role="status">Loading company…</p>
        )
      ) : (
        <>
          {/* Candidate Recommendation Approval Banner */}
          {company.approvalStatus === 'PENDING' && (
            <div
              style={{
                border: '1px solid #fde68a',
                backgroundColor: '#fffbeb',
                borderRadius: '12px',
                padding: '1.25rem',
                marginBottom: '1.5rem',
              }}
              role="region"
              aria-label="Pending Candidate Submission Approval"
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <div style={{ flex: '1 1 300px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '0.2rem 0.6rem',
                        borderRadius: '9999px',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        backgroundColor: '#fef3c7',
                        color: '#92400e',
                        border: '1px solid #fde68a',
                      }}
                    >
                      AWAITING ADMIN APPROVAL
                    </span>
                    <span style={{ fontSize: '0.75rem', color: '#6e6e73' }}>
                      Candidate Recommendation
                    </span>
                  </div>
                  <h2
                    style={{
                      fontSize: '1.125rem',
                      fontWeight: 700,
                      margin: '0 0 0.35rem 0',
                      color: '#111114',
                    }}
                  >
                    Review Candidate Submission
                  </h2>
                  {company.suggestedByCandidate && (
                    <p style={{ margin: '0 0 0.5rem 0', fontSize: '0.875rem', color: '#374151' }}>
                      Suggested by: <strong>{company.suggestedByCandidate.name}</strong>{' '}
                      <span style={{ color: '#6e6e73' }}>
                        ({company.suggestedByCandidate.email})
                      </span>
                    </p>
                  )}
                  {company.submissionNotes && (
                    <div
                      style={{
                        padding: '0.75rem',
                        backgroundColor: '#ffffff',
                        border: '1px solid #fde68a',
                        borderRadius: '8px',
                        fontSize: '0.8125rem',
                        color: '#1f2937',
                        marginTop: '0.5rem',
                      }}
                    >
                      <strong
                        style={{
                          display: 'block',
                          marginBottom: '0.25rem',
                          color: '#111114',
                        }}
                      >
                        Candidate Notes:
                      </strong>
                      <p style={{ margin: 0, fontStyle: 'italic' }}>{company.submissionNotes}</p>
                    </div>
                  )}
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.75rem', color: '#6e6e73' }}>
                    💡{' '}
                    <em>
                      You can edit any information in the form below before approving. Once
                      approved, the company is publicly listed and monitored for jobs.
                    </em>
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setRejectModalOpen(true)}
                    disabled={approving || rejecting}
                    className="btn-pill-secondary"
                    style={{ fontSize: '0.8125rem', padding: '0.45rem 1rem', cursor: 'pointer' }}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={approveCompany}
                    disabled={approving || rejecting}
                    className="btn-pill-primary"
                    style={{
                      fontSize: '0.8125rem',
                      padding: '0.5rem 1.25rem',
                      cursor: approving ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {approving ? 'Approving…' : '✓ Approve & Make Public'}
                  </button>
                </div>
              </div>

              {approvalMsg && (
                <p
                  style={{
                    marginTop: '0.75rem',
                    marginBottom: 0,
                    fontSize: '0.875rem',
                    color: '#15803d',
                    fontWeight: 600,
                  }}
                >
                  {approvalMsg}
                </p>
              )}
            </div>
          )}

          {company.approvalStatus !== 'PENDING' && approvalMsg && (
            <div
              style={{
                border: '1px solid #bbf7d0',
                backgroundColor: '#f0fdf4',
                borderRadius: '10px',
                padding: '1rem',
                marginBottom: '1.5rem',
                fontSize: '0.875rem',
                color: '#15803d',
                fontWeight: 600,
              }}
            >
              {approvalMsg}
            </div>
          )}

          {company.crawlFailed && (
            <div
              style={{
                border: '1px solid #fecdd3',
                backgroundColor: '#fff1f2',
                borderRadius: '10px',
                padding: '1.25rem',
                marginBottom: '1.5rem',
              }}
              role="region"
              aria-label="Crawl failure status"
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ flex: '1 1 320px' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '0.2rem 0.6rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      backgroundColor: '#ffe4e6',
                      color: '#9f1239',
                      marginBottom: '0.5rem',
                    }}
                  >
                    CRAWL FAILED · SKIPPED BY DAILY CRAWL
                  </span>
                  <h2 style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.25rem 0' }}>
                    Failed {company.crawlFailureCount ?? 1} consecutive time
                    {(company.crawlFailureCount ?? 1) === 1 ? '' : 's'}
                  </h2>
                  {company.lastCrawlFailedAt && (
                    <p style={{ margin: '0 0 0.25rem 0', fontSize: '0.75rem', color: '#881337' }}>
                      Last failed: {new Date(company.lastCrawlFailedAt).toLocaleString()}
                    </p>
                  )}
                  {company.lastCrawlError && (
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.8125rem',
                        color: '#9f1239',
                        fontFamily: 'monospace',
                        wordBreak: 'break-word',
                      }}
                    >
                      {company.lastCrawlError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={resetCrawlFailure}
                  disabled={resettingCrawlFailure}
                  style={{
                    backgroundColor: '#be123c',
                    color: '#ffffff',
                    padding: '0.5rem 1.25rem',
                    borderRadius: '9999px',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    border: 'none',
                    cursor: resettingCrawlFailure ? 'not-allowed' : 'pointer',
                  }}
                >
                  {resettingCrawlFailure ? 'Resetting…' : 'Reset Crawl Failure'}
                </button>
              </div>
            </div>
          )}

          {crawlResetMsg && (
            <div
              style={{
                border: '1px solid #bbf7d0',
                backgroundColor: '#f0fdf4',
                borderRadius: '10px',
                padding: '1rem',
                marginBottom: '1.5rem',
                fontSize: '0.875rem',
                color: '#15803d',
                fontWeight: 600,
              }}
            >
              {crawlResetMsg}
            </div>
          )}

          {company.needsManualReview && (
            <div
              style={{
                border: '1px solid #fde68a',
                backgroundColor: '#fefce8',
                borderRadius: '10px',
                padding: '1.25rem',
                marginBottom: '1.5rem',
              }}
              role="region"
              aria-label="Manual review queue details"
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '0.2rem 0.6rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      marginBottom: '0.5rem',
                    }}
                  >
                    NEEDS MANUAL REVIEW
                  </span>
                  <h2 style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.25rem 0' }}>
                    Review Required
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#4b5563' }}>
                    Reason: {company.reviewReasons || 'No specific review reason recorded.'}
                  </p>
                  {(company.nameSource || company.sourceRows) && (
                    <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.75rem', color: '#6b7280' }}>
                      Source: {company.nameSource || 'inferred'} · Rows:{' '}
                      {company.sourceRows || 'none'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={completeReview}
                  disabled={completingReview}
                  style={{
                    backgroundColor: '#111114',
                    color: '#ffffff',
                    padding: '0.5rem 1.25rem',
                    borderRadius: '9999px',
                    fontSize: '0.875rem',
                    cursor: completingReview ? 'not-allowed' : 'pointer',
                  }}
                >
                  {completingReview ? 'Completing…' : 'Complete Review'}
                </button>
              </div>
              {reviewMsg && (
                <p
                  style={{
                    marginTop: '0.75rem',
                    marginBottom: 0,
                    fontSize: '0.875rem',
                    color: '#15803d',
                    fontWeight: 500,
                  }}
                >
                  {reviewMsg}
                </p>
              )}
            </div>
          )}

          {(company.recommendedAction === 'ENRICH_FROM_LINKEDIN' || company.needsEnrichment) && (
            <div
              style={{
                border: '1px solid #bfdbfe',
                backgroundColor: '#eff6ff',
                borderRadius: '10px',
                padding: '1.25rem',
                marginBottom: '1.5rem',
              }}
              role="region"
              aria-label="Enrichment queue details"
            >
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    backgroundColor: '#dbeafe',
                    color: '#1e40af',
                    marginBottom: '0.5rem',
                  }}
                >
                  ENRICHMENT QUEUE
                </span>
                <h2 style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 0.25rem 0' }}>
                  Controlled Enrichment Lifecycle
                </h2>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#374151' }}>
                  {company.enrichmentReasons ||
                    'Official company website and hiring page need verification.'}
                </p>
                <p style={{ margin: '0.25rem 0 0.75rem 0', fontSize: '0.75rem', color: '#6b7280' }}>
                  Inspects official website for career page without bypassing LinkedIn anti-bot
                  controls.
                </p>
                {company.linkedinUrl && (
                  <div
                    style={{
                      marginBottom: '0.875rem',
                      display: 'flex',
                      gap: '0.75rem',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button
                      type="button"
                      onClick={enrichFromLinkedIn}
                      disabled={enriching}
                      style={{
                        backgroundColor: '#0a66c2',
                        color: '#ffffff',
                        padding: '0.5rem 1.25rem',
                        borderRadius: '9999px',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                        cursor: enriching ? 'not-allowed' : 'pointer',
                        border: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.375rem',
                      }}
                    >
                      {enriching ? 'Scraping LinkedIn…' : '⚡ Crawl LinkedIn for Website & Careers'}
                    </button>
                    <a
                      href={company.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: '#2563eb',
                        textDecoration: 'underline',
                        fontSize: '0.8125rem',
                      }}
                    >
                      Open LinkedIn profile ↗
                    </a>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <input
                    placeholder="Official website URL (e.g. https://company.com)"
                    value={enrichWebsiteOverride}
                    onChange={(e) => setEnrichWebsiteOverride(e.target.value)}
                    style={{ flex: '1 1 300px', maxWidth: '450px' }}
                  />
                  <button
                    type="button"
                    onClick={enrichCompany}
                    disabled={enriching}
                    style={{
                      backgroundColor: '#1e40af',
                      color: '#ffffff',
                      padding: '0.5rem 1.25rem',
                      borderRadius: '9999px',
                      fontSize: '0.875rem',
                      cursor: enriching ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {enriching ? 'Enriching…' : 'Enrich Company'}
                  </button>
                </div>
              </div>
              {enrichmentMsg && (
                <p
                  style={{
                    marginTop: '0.75rem',
                    marginBottom: 0,
                    fontSize: '0.875rem',
                    color: '#15803d',
                    fontWeight: 500,
                  }}
                >
                  {enrichmentMsg}
                </p>
              )}
            </div>
          )}

          <form key={JSON.stringify(company)} className="card form-grid" onSubmit={save}>
            <p>
              Last checked:{' '}
              {company.lastCheckedAt
                ? new Date(company.lastCheckedAt).toLocaleString()
                : 'Not yet checked'}
            </p>
            <label>
              Company name
              <input name="name" defaultValue={company.name} maxLength={300} required />
            </label>
            <div className="admin-fields">
              <label>
                Website
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    name="websiteUrl"
                    defaultValue={company.websiteUrl ?? ''}
                    maxLength={2000}
                    style={{ flex: 1 }}
                  />
                  {company.websiteUrl && (
                    <a
                      href={company.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: '0.8125rem',
                        whiteSpace: 'nowrap',
                        textDecoration: 'underline',
                      }}
                    >
                      Open ↗
                    </a>
                  )}
                </div>
              </label>
              <label>
                Career page
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    name="careerUrl"
                    defaultValue={company.careerUrl ?? ''}
                    maxLength={2000}
                    style={{ flex: 1 }}
                  />
                  {company.careerUrl && (
                    <a
                      href={company.careerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: '0.8125rem',
                        whiteSpace: 'nowrap',
                        textDecoration: 'underline',
                      }}
                    >
                      Open ↗
                    </a>
                  )}
                </div>
              </label>
              <label>
                LinkedIn URL
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    name="linkedinUrl"
                    defaultValue={company.linkedinUrl ?? ''}
                    maxLength={2000}
                    style={{ flex: 1 }}
                  />
                  {company.linkedinUrl && (
                    <a
                      href={company.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: '0.8125rem',
                        whiteSpace: 'nowrap',
                        textDecoration: 'underline',
                      }}
                    >
                      Open ↗
                    </a>
                  )}
                </div>
              </label>
              <label>
                Contact email
                <input
                  name="email"
                  type="email"
                  defaultValue={company.email ?? ''}
                  maxLength={320}
                />
              </label>
              <label>
                Location
                <input name="location" defaultValue={company.location ?? ''} maxLength={500} />
              </label>
              <label>
                Research action
                <select
                  aria-label="Research action"
                  name="recommendedAction"
                  defaultValue={company.recommendedAction ?? ''}
                >
                  <option value="">Not set</option>
                  {company.recommendedAction &&
                    !companyActions.some(([value]) => value === company.recommendedAction) && (
                      <option value={company.recommendedAction} disabled>
                        {company.recommendedAction} (choose a supported action)
                      </option>
                    )}
                  {companyActions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Approval status
                <select
                  aria-label="Approval status"
                  name="approvalStatus"
                  defaultValue={company.approvalStatus ?? 'APPROVED'}
                >
                  <option value="APPROVED">Approved (Public Catalog)</option>
                  <option value="PENDING">Pending approval</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </label>
            </div>
            <label>
              Technology stack
              <textarea name="techStack" defaultValue={company.techStack ?? ''} maxLength={4000} />
            </label>
            <label>
              Research status hint
              <input
                name="statusResearchHint"
                defaultValue={company.statusResearchHint ?? ''}
                maxLength={500}
              />
            </label>
            <label>
              Notes
              <textarea name="notes" defaultValue={company.notes ?? ''} maxLength={10000} />
            </label>
            <label className="check">
              <input name="active" type="checkbox" defaultChecked={company.active} />
              Active company
            </label>
            <fieldset>
              <legend>Company categories</legend>
              <p>Choose all that apply. Clearing every category assigns Other.</p>
              <div className="check-list">
                {categories.map((category) => (
                  <label className="check" key={category.id}>
                    <input
                      name="categories"
                      type="checkbox"
                      value={category.name}
                      defaultChecked={company.categories.includes(category.name)}
                    />
                    {category.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {saved && (
              <p className="success" role="status">
                Company saved.
              </p>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '1.25rem',
                paddingTop: '1rem',
                borderTop: '1px solid #f3f4f6',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <button disabled={saving}>{saving ? 'Saving…' : 'Save company'}</button>
                {company.approvalStatus === 'PENDING' && (
                  <button
                    type="button"
                    onClick={approveCompany}
                    disabled={approving || saving}
                    className="btn-pill-primary"
                    style={{
                      backgroundColor: '#15803d',
                      borderColor: '#15803d',
                      color: '#ffffff',
                      fontSize: '0.875rem',
                      cursor: approving ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {approving ? 'Approving…' : '✓ Approve & Make Public'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(true);
                  setDeleteError('');
                }}
                className="btn-pill-danger"
                style={{ cursor: 'pointer' }}
              >
                Delete company
              </button>
            </div>
          </form>

          {/* Delete Confirmation Modal */}
          {deleteModalOpen && company && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/50 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-detail-company-title"
              onClick={() => {
                if (!isDeleting) {
                  setDeleteModalOpen(false);
                  setDeleteError('');
                }
              }}
            >
              <div
                className="bg-white rounded-2xl shadow-2xl border border-neutral-100 max-w-md w-full p-6 flex flex-col relative"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0">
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
                    </div>
                    <div>
                      <h3
                        id="delete-detail-company-title"
                        className="text-base font-bold text-neutral-900"
                      >
                        Delete Company
                      </h3>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Confirm deletion of company profile
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isDeleting) {
                        setDeleteModalOpen(false);
                        setDeleteError('');
                      }
                    }}
                    disabled={isDeleting}
                    className="text-neutral-400 hover:text-neutral-700 text-sm font-semibold p-1 cursor-pointer disabled:opacity-50"
                    aria-label="Close modal"
                  >
                    ✕
                  </button>
                </div>

                <div className="py-4 space-y-3">
                  <p className="text-sm text-neutral-700 leading-relaxed">
                    Are you sure you want to delete{' '}
                    <span className="font-bold text-neutral-900 bg-neutral-100 px-1.5 py-0.5 rounded">
                      {company.name}
                    </span>
                    ?
                  </p>

                  <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs text-amber-900 leading-relaxed">
                    ⚠️ <strong>Permanent Action:</strong> Associated crawl logs, discovered jobs,
                    and candidate bookmarks for this company will also be removed. This action{' '}
                    <strong>cannot be undone</strong>.
                  </div>

                  {deleteError && (
                    <div
                      className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700"
                      role="alert"
                    >
                      {deleteError}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-neutral-100 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      setDeleteError('');
                    }}
                    disabled={isDeleting}
                    className="btn-pill-secondary text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteCompany}
                    disabled={isDeleting}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-rose-600 hover:bg-rose-700 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:shadow disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isDeleting ? (
                      <>
                        <div className="inline-block animate-spin rounded-full h-3 w-3 border-2 border-white border-t-transparent" />
                        <span>Deleting…</span>
                      </>
                    ) : (
                      <span>Yes, Delete</span>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Decline Suggestion Modal */}
          {rejectModalOpen && company && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/50 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reject-candidate-suggestion-title"
              onClick={() => {
                if (!rejecting) {
                  setRejectModalOpen(false);
                }
              }}
            >
              <div
                className="bg-white rounded-2xl shadow-2xl border border-neutral-100 max-w-md w-full p-6 flex flex-col relative"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 text-sm font-bold">
                      ✕
                    </div>
                    <div>
                      <h3
                        id="reject-candidate-suggestion-title"
                        className="text-base font-bold text-neutral-900"
                      >
                        Decline Company Suggestion
                      </h3>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Exclude company recommendation from catalog
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!rejecting) setRejectModalOpen(false);
                    }}
                    disabled={rejecting}
                    className="text-neutral-400 hover:text-neutral-700 text-sm font-semibold p-1 cursor-pointer disabled:opacity-50"
                    aria-label="Close modal"
                  >
                    ✕
                  </button>
                </div>

                <div className="py-4 space-y-3">
                  <p className="text-sm text-neutral-700 leading-relaxed">
                    Are you sure you want to decline the candidate recommendation for{' '}
                    <strong className="text-neutral-900">{company.name}</strong>?
                  </p>
                  <div>
                    <label
                      htmlFor="decline-reason"
                      className="text-xs font-semibold text-neutral-700 block mb-1"
                    >
                      Reason for declining (Optional)
                    </label>
                    <textarea
                      id="decline-reason"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="e.g. Duplicate entry, not a tech hiring company, invalid career portal..."
                      className="input-clean text-xs min-h-[70px] w-full"
                      maxLength={500}
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-neutral-100 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setRejectModalOpen(false)}
                    disabled={rejecting}
                    className="btn-pill-secondary text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={rejectCompany}
                    disabled={rejecting}
                    className="btn-pill-danger text-xs px-4 py-2 cursor-pointer disabled:opacity-50"
                  >
                    {rejecting ? 'Declining…' : 'Decline Suggestion'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
