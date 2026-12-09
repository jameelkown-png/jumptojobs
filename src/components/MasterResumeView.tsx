import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  Gauge,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  EducationItem,
  ExperienceItem,
  MasterProfileData,
  MasterProfileRecord,
} from '../types/career.ts';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import { ResumeDocumentPreview } from './ResumeDocumentPreview.tsx';

interface MasterResumeViewProps {
  profileRecord: MasterProfileRecord;
  enableAtsScore?: boolean;
  onProfileUpdated: (updated: MasterProfileRecord) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function MasterResumeView({
  profileRecord,
  enableAtsScore = true,
  onProfileUpdated,
  onToast,
}: MasterResumeViewProps) {
  const [draft, setDraft] = useState<MasterProfileData>(profileRecord.profileData);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | null>(null);

  // Master Resume ATS Readiness Score
  const [showAtsPanel, setShowAtsPanel] = useState(false);
  const [calculatingAts, setCalculatingAts] = useState(false);
  const [atsError, setAtsError] = useState<string | null>(null);

  // CV Upload & Review Flow
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastUploadFile, setLastUploadFile] = useState<File | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    fileName: string;
    profileData: MasterProfileData;
    parsingNotes: string[];
    rawText: string;
  } | null>(null);
  const [confirmingUpload, setConfirmingUpload] = useState(false);

  useEffect(() => {
    setDraft(profileRecord.profileData);
  }, [profileRecord]);

  const handleSave = async (markVerified?: boolean) => {
    setSaving(true);
    try {
      const saved = await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: {
          profileData: draft,
          isVerified: typeof markVerified === 'boolean' ? markVerified : profileRecord.isVerified,
        },
      });
      onProfileUpdated(saved);
      onToast(
        markVerified
          ? 'Master Career Profile verified and saved as source of truth.'
          : 'Master Career Profile saved.',
        'success'
      );
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const uploadCvFile = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    setLastUploadFile(file);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const parsed = await apiRequest<{
        fileName: string;
        profileData: MasterProfileData;
        parsingNotes: string[];
        rawText: string;
      }>('/api/profile/parse-cv', {
        method: 'POST',
        formData,
      });
      setPendingUpload(parsed);
      setLastUploadFile(null);
      setUploadError(null);
      onToast(`Parsed "${parsed.fileName}". Review and confirm below to update your Master Profile.`, 'success');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Could not parse uploaded CV. Please try again.';
      setUploadError(msg);
      onToast(msg, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadCvFile(file);
  };

  const handleConfirmUploadedCv = async () => {
    if (!pendingUpload) return;
    setConfirmingUpload(true);
    try {
      const saved = await apiRequest<MasterProfileRecord>('/api/profile/confirm-cv', {
        method: 'POST',
        body: {
          profileData: pendingUpload.profileData,
          fileName: pendingUpload.fileName,
          rawText: pendingUpload.rawText,
        },
      });
      onProfileUpdated(saved);
      setPendingUpload(null);
      onToast('Uploaded CV confirmed as your verified Master Career Profile.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Failed to confirm uploaded CV.', 'error');
    } finally {
      setConfirmingUpload(false);
    }
  };

  const handleExportMaster = async (format: 'pdf' | 'docx') => {
    setExporting(format);
    try {
      const fileName = await downloadAuthenticatedFile(
        `/api/profile/export/${format}`,
        `Master_Resume.${format}`
      );
      onToast(`Downloaded ${fileName}`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Export failed.', 'error');
    } finally {
      setExporting(null);
    }
  };

  const handleEvaluateMasterAts = async () => {
    setShowAtsPanel(true);
    if (isBlankProfile) {
      setAtsError('Upload your CV or add your career details first to calculate an ATS score.');
      return;
    }

    setCalculatingAts(true);
    setAtsError(null);
    try {
      const hasUnsavedChanges =
        JSON.stringify(draft) !== JSON.stringify(profileRecord.profileData);
      if (hasUnsavedChanges) {
        const saved = await apiRequest<MasterProfileRecord>('/api/profile', {
          method: 'PUT',
          body: {
            profileData: draft,
            isVerified: profileRecord.isVerified,
          },
        });
        onProfileUpdated(saved);
      }

      const updated = await apiRequest<MasterProfileRecord>('/api/profile/ats-score', {
        method: 'POST',
      });
      onProfileUpdated(updated);
      onToast(
        `Master Resume estimated ATS score: ${updated.masterAtsScore ?? '—'}/100`,
        'success'
      );
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Could not evaluate your Master Resume ATS score. Please try again.';
      setAtsError(msg);
      onToast(msg, 'error');
    } finally {
      setCalculatingAts(false);
    }
  };

  const handleToggleAtsPanel = () => {
    if (!showAtsPanel && !profileRecord.masterAtsAudit && !isBlankProfile && !calculatingAts) {
      void handleEvaluateMasterAts();
      return;
    }
    setShowAtsPanel((v) => !v);
  };

  const updateExperience = (index: number, patch: Partial<ExperienceItem>) => {
    const next = [...draft.experience];
    next[index] = { ...next[index], ...patch };
    setDraft({ ...draft, experience: next });
  };

  const addExperience = () => {
    setDraft({
      ...draft,
      experience: [
        ...draft.experience,
        {
          id: `exp-${Date.now()}`,
          company: '',
          title: '',
          location: '',
          startDate: '',
          endDate: '',
          isCurrent: false,
          bullets: [''],
        },
      ],
    });
  };

  const removeExperience = (index: number) => {
    setDraft({ ...draft, experience: draft.experience.filter((_, i) => i !== index) });
  };

  const updateEducation = (index: number, patch: Partial<EducationItem>) => {
    const next = [...draft.education];
    next[index] = { ...next[index], ...patch };
    setDraft({ ...draft, education: next });
  };

  const addEducation = () => {
    setDraft({
      ...draft,
      education: [
        ...draft.education,
        {
          id: `edu-${Date.now()}`,
          institution: '',
          degree: '',
          graduationYear: '',
          location: '',
          details: '',
        },
      ],
    });
  };

  const removeEducation = (index: number) => {
    setDraft({ ...draft, education: draft.education.filter((_, i) => i !== index) });
  };

  const isBlankProfile =
    !draft.summary.trim() &&
    draft.experience.length === 0 &&
    draft.education.length === 0 &&
    draft.skills.core.length === 0 &&
    draft.skills.tools.length === 0 &&
    draft.skills.domain.length === 0;

  const previewResumeContent = {
    fullName: [draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'Candidate Name',
    headline: draft.headline,
    contactLine: [draft.location, draft.email, draft.phone, draft.linkedinUrl, draft.portfolioUrl]
      .filter(Boolean)
      .join('  |  '),
    professionalSummary: draft.summary,
    coreCompetencies: draft.skills.core,
    toolsAndTechnical: [...draft.skills.tools, ...draft.skills.domain],
    experience: draft.experience.map((e) => ({
      company: e.company,
      title: e.title,
      location: e.location,
      dateRange: `${e.startDate} – ${e.isCurrent ? 'Present' : e.endDate}`,
      bullets: e.bullets.filter(Boolean),
    })),
    education: draft.education.map((ed) => ({
      institution: ed.institution,
      degree: ed.degree,
      graduationYear: ed.graduationYear,
      details: [ed.location, ed.details].filter(Boolean).join(' · '),
    })),
    additionalExperience: draft.additionalExperience.filter(Boolean),
    certifications: draft.certifications.filter(Boolean),
  };

  return (
    <div className="space-y-6">
      {/* Header & Verification Status */}
      <div className="bg-white border border-[#E5E7EB] p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs">
            {profileRecord.isVerified ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#10B981]">
                <CheckCircle2 className="w-4 h-4" />
                Verified Source of Truth
                {profileRecord.uploadedCvName ? ` · Imported from ${profileRecord.uploadedCvName}` : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#B45309]">
                <ShieldAlert className="w-4 h-4" />
                {isBlankProfile
                  ? 'Profile Setup Needed · Upload your latest CV or enter your career details below'
                  : 'Draft Profile · Upload your latest CV or save and mark verified once reviewed'}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-semibold text-[#18181B]">Master Career Profile</h1>
          <p className="text-sm text-[#52525B]">
            This profile is never overwritten by tailored job applications. Every new job pulls verified facts strictly from here without inventing dates, companies, or metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md transition-colors whitespace-nowrap"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
            {uploading ? 'Parsing CV...' : 'Upload Latest CV (PDF / DOCX)'}
          </button>
          {enableAtsScore && (
            <button
              type="button"
              disabled={calculatingAts}
              onClick={handleToggleAtsPanel}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                showAtsPanel
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'text-[#18181B] border-[#E5E7EB] bg-white hover:bg-[#F4F4F5]'
              }`}
            >
              {calculatingAts ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Gauge className="w-3.5 h-3.5" />
              )}
              {calculatingAts ? (
                'Scoring ATS...'
              ) : profileRecord.masterAtsScore !== null ? (
                <span>
                  ATS Score{' '}
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      showAtsPanel
                        ? 'text-white'
                        : profileRecord.masterAtsScore >= 75
                          ? 'text-[#10B981]'
                          : profileRecord.masterAtsScore >= 55
                            ? 'text-[#B45309]'
                            : 'text-[#B91C1C]'
                    }`}
                  >
                    {profileRecord.masterAtsScore}/100
                  </span>
                </span>
              ) : (
                'Check ATS Score'
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            {showPreview ? 'Back to Editor' : 'Preview Layout'}
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExportMaster('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === 'pdf' ? '...' : 'PDF'}
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExportMaster('docx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === 'docx' ? '...' : 'DOCX'}
          </button>
        </div>
      </div>

      {/* Master Resume ATS Readiness Audit Panel */}
      {enableAtsScore && showAtsPanel && (
        <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs">
                <Gauge className="w-4 h-4 text-[#4D70EB]" />
                <span className="font-medium text-[#4D70EB]">Master Resume ATS Readiness</span>
                {profileRecord.masterAtsAudit?.evaluatedAt && (
                  <>
                    <span className="text-[#A1A1AA]" aria-hidden="true">·</span>
                    <span className="text-[#78716C]">
                      Last checked {new Date(profileRecord.masterAtsAudit.evaluatedAt).toLocaleString()}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-lg font-semibold text-[#18181B]">
                General ATS Compatibility Audit
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={calculatingAts || isBlankProfile}
                onClick={handleEvaluateMasterAts}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 rounded-md whitespace-nowrap"
              >
                {calculatingAts ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                {calculatingAts
                  ? 'Calculating...'
                  : profileRecord.masterAtsAudit
                    ? 'Recalculate Score'
                    : 'Calculate ATS Score'}
              </button>
              <button
                type="button"
                onClick={() => setShowAtsPanel(false)}
                className="px-3 py-2 text-xs font-medium text-[#52525B] hover:text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
              >
                Hide
              </button>
            </div>
          </div>

          {calculatingAts && (
            <div className="flex items-center gap-3 py-3 text-xs text-[#52525B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#4D70EB] shrink-0" />
              <span>
                Auditing contact completeness, summary clarity, quantified experience impact, skills coverage, and education structure...
              </span>
            </div>
          )}

          {atsError && !calculatingAts && (
            <div className="border border-[#B91C1C]/30 bg-[#FAFAFA] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-[#B91C1C]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{atsError}</span>
              </div>
              {!isBlankProfile && (
                <button
                  type="button"
                  onClick={handleEvaluateMasterAts}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {!calculatingAts && !profileRecord.masterAtsAudit && !atsError && (
            <div className="py-4 text-xs text-[#52525B]">
              {isBlankProfile
                ? 'Upload your latest CV or enter your work history, skills, and education below before calculating your Master Resume ATS score.'
                : 'Click "Calculate ATS Score" to audit how well your Master Career Profile parses and scores across general Applicant Tracking Systems.'}
            </div>
          )}

          {profileRecord.masterAtsAudit && !calculatingAts && (() => {
            const audit = profileRecord.masterAtsAudit;
            const scoreColor =
              audit.overallScore >= 75
                ? 'text-[#10B981]'
                : audit.overallScore >= 55
                  ? 'text-[#B45309]'
                  : 'text-[#B91C1C]';
            const barColor = (val: number) =>
              val >= 75 ? 'bg-[#10B981]' : val >= 55 ? 'bg-[#B45309]' : 'bg-[#B91C1C]';

            const breakdownRows = [
              { label: 'Contact & Structure', value: audit.breakdown.contactAndStructure },
              { label: 'Summary Clarity', value: audit.breakdown.summaryClarity },
              { label: 'Experience Impact', value: audit.breakdown.experienceImpact },
              { label: 'Skills Coverage', value: audit.breakdown.skillsCoverage },
              { label: 'Education & Completeness', value: audit.breakdown.educationAndCompleteness },
            ];

            return (
              <div className="space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Overall Score Column */}
                  <div className="lg:col-span-4 space-y-2.5 lg:pr-4 lg:border-r lg:border-[#E5E7EB]">
                    <div className="text-xs font-medium text-[#52525B]">Estimated General ATS Score</div>
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-5xl font-mono font-semibold tabular-nums ${scoreColor}`}>
                        {audit.overallScore}
                      </span>
                      <span className="text-lg font-mono text-[#78716C]">/100</span>
                    </div>
                    <div className={`text-sm font-semibold ${scoreColor}`}>
                      {audit.readinessLabel}
                    </div>
                    <p className="text-xs text-[#78716C] leading-relaxed">
                      {audit.disclaimer}
                    </p>
                  </div>

                  {/* Summary & 5-Dimension Breakdown */}
                  <div className="lg:col-span-8 space-y-4">
                    <p className="text-sm text-[#18181B] leading-relaxed">
                      {audit.summaryFeedback}
                    </p>
                    <div className="space-y-2.5">
                      {breakdownRows.map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#52525B] font-medium">{row.label}</span>
                            <span className="font-mono font-semibold tabular-nums text-[#18181B]">
                              {row.value}/100
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#F4F4F5] overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${barColor(row.value)}`}
                              style={{ width: `${Math.max(2, Math.min(100, row.value))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Strengths, Improvements & Missing Sections */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-[#E5E7EB]">
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#52525B]">
                      Verified Strengths
                    </div>
                    {audit.strengths.length > 0 ? (
                      <ul className="space-y-2 text-xs text-[#18181B]">
                        {audit.strengths.map((item, i) => (
                          <li key={i} className="flex items-start gap-2 leading-relaxed">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#78716C]">No key strengths recorded yet.</p>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#52525B]">
                        Actionable Improvements
                      </div>
                      {audit.improvements.length > 0 ? (
                        <ul className="space-y-2 text-xs text-[#18181B]">
                          {audit.improvements.map((item, i) => (
                            <li key={i} className="flex items-start gap-2 leading-relaxed">
                              <span className="font-mono text-[#B45309] font-semibold shrink-0">
                                0{i + 1}
                              </span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[#78716C]">No urgent improvements flagged.</p>
                      )}
                    </div>

                    {audit.missingSections.length > 0 && (
                      <div className="pt-3 border-t border-[#E5E7EB] space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wide text-[#B45309]">
                          Missing or Sparse Sections
                        </div>
                        <p className="text-xs text-[#52525B] leading-relaxed">
                          {audit.missingSections.join(' · ')}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Active CV Parsing Progress Banner */}
      {uploading && (
        <div className="bg-white border border-[#E5E7EB] p-4 flex items-center gap-3 text-xs text-[#52525B]">
          <Loader2 className="w-4 h-4 animate-spin text-[#4D70EB] shrink-0" />
          <span>
            Extracting work history, education, and skills from{' '}
            <strong className="text-[#18181B]">{lastUploadFile?.name || 'your CV'}</strong>. Multi-page resumes usually complete in a few seconds.
          </span>
        </div>
      )}

      {/* Upload Error Callout with One-Click Retry */}
      {uploadError && !uploading && (
        <div className="bg-white border border-[#B91C1C]/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#B91C1C]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-semibold">CV Upload Could Not Complete</div>
              <div className="text-[#52525B]">{uploadError}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastUploadFile && (
              <button
                type="button"
                onClick={() => uploadCvFile(lastUploadFile)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Upload
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setUploadError(null);
                setLastUploadFile(null);
              }}
              className="px-3 py-2 text-xs font-medium text-[#52525B] hover:text-[#18181B] bg-[#F4F4F5] rounded-md"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Pending CV Upload Confirmation Review */}
      {pendingUpload && (
        <div className="bg-white border border-[#4D70EB] p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#18181B]">
                Review Extracted Facts from "{pendingUpload.fileName}"
              </h2>
              <p className="text-xs text-[#52525B] mt-1">
                Verify the parsed details below before saving to your Master Career Profile.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingUpload(null)}
                className="px-3.5 py-2 text-xs font-medium text-[#52525B] hover:text-[#18181B] bg-[#F4F4F5] rounded-md"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={confirmingUpload}
                onClick={handleConfirmUploadedCv}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {confirmingUpload ? 'Saving...' : 'Confirm as Verified Master Profile'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#E5E7EB] text-xs">
            <div>
              <span className="text-[#52525B]">Name: </span>
              <span className="font-medium text-[#18181B]">
                {[pendingUpload.profileData.firstName, pendingUpload.profileData.lastName]
                  .filter(Boolean)
                  .join(' ') || 'Not found'}
              </span>
            </div>
            <div>
              <span className="text-[#52525B]">Roles Extracted: </span>
              <span className="font-mono font-medium text-[#18181B]">
                {pendingUpload.profileData.experience.length}
              </span>
            </div>
            <div>
              <span className="text-[#52525B]">Education Entries: </span>
              <span className="font-mono font-medium text-[#18181B]">
                {pendingUpload.profileData.education.length}
              </span>
            </div>
          </div>

          {pendingUpload.parsingNotes.length > 0 && (
            <div className="pt-2 text-xs text-[#52525B]">
              <div className="font-semibold text-[#18181B] mb-1">Parser Notes:</div>
              <ul className="list-disc pl-4 space-y-0.5">
                {pendingUpload.parsingNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {showPreview ? (
        <ResumeDocumentPreview resume={previewResumeContent} />
      ) : (
        <div className="space-y-6">
          {/* Identity & Contact */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#18181B]">Contact & Identity</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">First Name (used in CV filename)</label>
                <input
                  type="text"
                  value={draft.firstName}
                  onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
                  placeholder="First name"
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Last Name (used in CV filename)</label>
                <input
                  type="text"
                  value={draft.lastName}
                  onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
                  placeholder="Last name"
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Email</label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Phone</label>
                <input
                  type="text"
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  placeholder="+1 / +91 ..."
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Location</label>
                <input
                  type="text"
                  value={draft.location}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">LinkedIn URL</label>
                <input
                  type="text"
                  value={draft.linkedinUrl}
                  onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
                  placeholder="linkedin.com/in/..."
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#52525B]">Master Headline</label>
              <input
                type="text"
                value={draft.headline}
                onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#52525B]">Master Professional Summary</label>
              <textarea
                rows={4}
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
              />
            </div>
          </div>

          {/* Work Experience */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#18181B]">Verified Work Experience</h2>
              <button
                type="button"
                onClick={addExperience}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Role
              </button>
            </div>

            {draft.experience.length === 0 ? (
              <div className="py-8 border-t border-[#E5E7EB] text-center space-y-3">
                <p className="text-sm text-[#52525B]">
                  No work experience added yet. Upload your latest CV above to auto-fill, or add your roles manually.
                </p>
                <button
                  type="button"
                  onClick={addExperience}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#4D70EB] border border-[#4D70EB] bg-white hover:bg-[#4D70EB]/5 rounded-md"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Your First Role
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                {draft.experience.map((exp, idx) => (
                  <div key={exp.id} className={idx > 0 ? 'pt-6 mt-6 space-y-3' : 'space-y-3'}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-[#52525B]">Role 0{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeExperience(idx)}
                        className="inline-flex items-center gap-1 text-xs text-[#B91C1C] hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      type="text"
                      value={exp.company}
                      onChange={(e) => updateExperience(idx, { company: e.target.value })}
                      placeholder="Company"
                      className="px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <input
                      type="text"
                      value={exp.title}
                      onChange={(e) => updateExperience(idx, { title: e.target.value })}
                      placeholder="Exact Job Title"
                      className="lg:col-span-2 px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <input
                      type="text"
                      value={exp.startDate}
                      onChange={(e) => updateExperience(idx, { startDate: e.target.value })}
                      placeholder="Start (e.g. Jan 2021)"
                      className="px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <input
                      type="text"
                      value={exp.endDate}
                      onChange={(e) =>
                        updateExperience(idx, {
                          endDate: e.target.value,
                          isCurrent: e.target.value.toLowerCase() === 'present',
                        })
                      }
                      placeholder="End or Present"
                      className="px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B]">
                      Verified Responsibilities & Achievements (one per line)
                    </label>
                    <textarea
                      rows={4}
                      value={exp.bullets.join('\n')}
                      onChange={(e) =>
                        updateExperience(idx, {
                          bullets: e.target.value.split('\n'),
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                </div>
                ))}
              </div>
            )}
          </div>

          {/* Education & Skills */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-[#18181B]">Education & Additional Experience</h2>
                <button
                  type="button"
                  onClick={addEducation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Education
                </button>
              </div>
              {draft.education.length === 0 ? (
                <p className="text-xs text-[#52525B] py-3 border-y border-[#E5E7EB]">
                  No education entries yet. Upload your CV above or click Add Education to enter your degrees.
                </p>
              ) : (
                <div className="space-y-4">
                  {draft.education.map((edu, idx) => (
                    <div key={edu.id} className="space-y-2 pb-3 border-b border-[#E5E7EB] last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono text-[#52525B]">Education 0{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() => removeEducation(idx)}
                          className="inline-flex items-center gap-1 text-xs text-[#B91C1C] hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={edu.degree}
                          onChange={(e) => updateEducation(idx, { degree: e.target.value })}
                          placeholder="Degree"
                          className="sm:col-span-2 px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                        />
                        <input
                          type="text"
                          value={edu.graduationYear}
                          onChange={(e) => updateEducation(idx, { graduationYear: e.target.value })}
                          placeholder="Year"
                          className="px-3 py-2 text-sm font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                        />
                        <input
                          type="text"
                          value={edu.institution}
                          onChange={(e) => updateEducation(idx, { institution: e.target.value })}
                          placeholder="Institution"
                          className="sm:col-span-3 px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1 pt-2">
                <label className="text-xs font-medium text-[#52525B]">
                  Additional Experience (one per line)
                </label>
                <textarea
                  rows={3}
                  value={draft.additionalExperience.join('\n')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      additionalExperience: e.target.value.split('\n'),
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">
                  Verified Certifications (comma-separated)
                </label>
                <input
                  type="text"
                  value={draft.certifications.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      certifications: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Only list certifications you actually hold"
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#18181B]">Verified Skills Inventory</h2>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">
                  Core Competencies (comma-separated)
                </label>
                <textarea
                  rows={3}
                  value={draft.skills.core.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      skills: {
                        ...draft.skills,
                        core: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">
                  Tools & Software (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={draft.skills.tools.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      skills: {
                        ...draft.skills,
                        tools: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">
                  Industry & Domain Exposure (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={draft.skills.domain.join(', ')}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      skills: {
                        ...draft.skills,
                        domain: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
            </div>
          </div>

          {/* Save Bar */}
          <div className="bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#52525B]">
              Last updated {new Date(profileRecord.updatedAt).toLocaleDateString()}
            </span>
            <div className="flex items-center gap-2">
              {!profileRecord.isVerified && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="px-4 py-2 text-xs font-medium text-[#4D70EB] border border-[#4D70EB] bg-white hover:bg-[#4D70EB]/5 rounded-md"
                >
                  Save & Mark Verified
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save Master Profile'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
