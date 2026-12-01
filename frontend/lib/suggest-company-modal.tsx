'use client';

import React, { useEffect, useState, type FormEvent } from 'react';
import { api } from './api';

export interface SuggestCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: string[];
  onSuccess: () => void;
}

export function SuggestCompanyModal({
  isOpen,
  onClose,
  categories,
  onSuccess,
}: SuggestCompanyModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  // Form fields
  const [name, setName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [careerUrl, setCareerUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [location, setLocation] = useState('');
  const [techStack, setTechStack] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // Reset state on open
  useEffect(() => {
    if (isOpen) {
      setName('');
      setWebsiteUrl('');
      setCareerUrl('');
      setLinkedinUrl('');
      setLocation('');
      setTechStack('');
      setSelectedCategories([]);
      setNotes('');
      setError('');
      setSuccess(false);
      setSubmitting(false);
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const toggleCategory = (catName: string) => {
    setSelectedCategories((prev) =>
      prev.includes(catName) ? prev.filter((c) => c !== catName) : [...prev, catName],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Company name is required.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      await api('/candidate/companies/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          websiteUrl: websiteUrl.trim() || undefined,
          careerUrl: careerUrl.trim() || undefined,
          linkedinUrl: linkedinUrl.trim() || undefined,
          location: location.trim() || undefined,
          techStack: techStack.trim() || undefined,
          categories: selectedCategories,
          notes: notes.trim() || undefined,
        }),
      });

      setSuccess(true);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit company recommendation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggest-company-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-neutral-100 max-w-xl w-full p-6 sm:p-8 flex flex-col relative my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-neutral-100">
          <div>
            <span className="eyebrow">Community Intelligence</span>
            <h2
              id="suggest-company-title"
              className="text-xl font-bold tracking-tight text-neutral-950 mt-0.5"
            >
              Suggest a Company
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Recommend a company hiring in tech. Once approved by an administrator, it will be
              added to the public directory and monitored for new vacancies.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-neutral-400 hover:text-neutral-700 text-sm font-semibold p-1 cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Success View */}
        {success ? (
          <div className="py-6 space-y-4">
            <div className="p-5 bg-emerald-50/80 border border-emerald-200/90 rounded-2xl">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm mb-1.5">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white text-xs">
                  ✓
                </span>
                Company Submitted for Review
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">
                Thank you! <strong>{name}</strong> has been submitted to the operations queue. An
                administrator will review and verify its career portal before making it publicly
                visible.
              </p>
            </div>

            <div className="p-4 bg-neutral-50 rounded-2xl border border-neutral-100 text-xs text-neutral-600 space-y-1">
              <p className="font-semibold text-neutral-900">What happens next?</p>
              <ul className="list-disc pl-4 space-y-1 text-neutral-500">
                <li>
                  The company has been added to your personal tracking as <strong>Planning</strong>.
                </li>
                <li>The admin team can verify the career URL and category tags.</li>
                <li>Upon approval, our crawler begins daily monitoring for job openings.</li>
              </ul>
            </div>

            <div className="pt-2 flex justify-end">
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
          /* Form View */
          <form onSubmit={handleSubmit} className="py-4 space-y-4">
            {error && (
              <div
                className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl"
                role="alert"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="company-name" className="text-xs font-semibold text-neutral-700 mb-1">
                Company Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="company-name"
                type="text"
                required
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Brain Station 23, Pathao, Enosis"
                className="input-clean"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="company-website"
                  className="text-xs font-semibold text-neutral-700 mb-1"
                >
                  Website URL
                </label>
                <input
                  id="company-website"
                  type="url"
                  maxLength={1000}
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="input-clean"
                />
              </div>

              <div>
                <label
                  htmlFor="company-career"
                  className="text-xs font-semibold text-neutral-700 mb-1"
                >
                  Career / Jobs Page URL
                </label>
                <input
                  id="company-career"
                  type="url"
                  maxLength={1000}
                  value={careerUrl}
                  onChange={(e) => setCareerUrl(e.target.value)}
                  placeholder="https://example.com/careers"
                  className="input-clean"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="company-location"
                  className="text-xs font-semibold text-neutral-700 mb-1"
                >
                  Location / Headquarters
                </label>
                <input
                  id="company-location"
                  type="text"
                  maxLength={200}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Dhaka, Bangladesh or Remote"
                  className="input-clean"
                />
              </div>

              <div>
                <label
                  htmlFor="company-linkedin"
                  className="text-xs font-semibold text-neutral-700 mb-1"
                >
                  LinkedIn URL
                </label>
                <input
                  id="company-linkedin"
                  type="url"
                  maxLength={1000}
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/company/..."
                  className="input-clean"
                />
              </div>
            </div>

            <div>
              <label htmlFor="company-tech" className="text-xs font-semibold text-neutral-700 mb-1">
                Tech Stack / Primary Technologies
              </label>
              <input
                id="company-tech"
                type="text"
                maxLength={500}
                value={techStack}
                onChange={(e) => setTechStack(e.target.value)}
                placeholder="e.g. Node.js, React, Python, AWS, Docker"
                className="input-clean"
              />
            </div>

            {/* Category selection */}
            {categories.length > 0 && (
              <div>
                <label className="text-xs font-semibold text-neutral-700 mb-1.5 block">
                  Categories (Select applicable)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-neutral-50 rounded-xl border border-neutral-100">
                  {categories.map((catName) => {
                    const isSelected = selectedCategories.includes(catName);
                    return (
                      <button
                        key={catName}
                        type="button"
                        onClick={() => toggleCategory(catName)}
                        className={`text-xs px-2.5 py-1 rounded-full border transition cursor-pointer ${
                          isSelected
                            ? 'bg-neutral-900 border-neutral-900 text-white font-medium'
                            : 'bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300'
                        }`}
                      >
                        {isSelected ? '✓ ' : '+ '}
                        {catName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="company-notes"
                className="text-xs font-semibold text-neutral-700 mb-1"
              >
                Notes for Admin (Why recommend this company?)
              </label>
              <textarea
                id="company-notes"
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Mention current open positions, hiring team, or special application instructions..."
                className="input-clean text-xs min-h-[60px]"
              />
            </div>

            <div className="pt-3 border-t border-neutral-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn-pill-secondary text-xs px-4 py-2 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-pill-primary text-xs px-5 py-2 cursor-pointer disabled:opacity-50 flex items-center gap-2"
              >
                {submitting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Submitting…</span>
                  </>
                ) : (
                  <span>Submit Company for Review</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
