import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  APPLICATION_STATUSES,
  type ApplicationPrepRecord,
  type ApplicationStatus,
  type CoverLetterRecord,
  type JobRecord,
  type MasterProfileRecord,
  type MissingInfoPrompt,
  type ScreeningAnswerItem,
  type TailoredResumeRecord,
} from '../types/career.ts';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import {
  getResumeTemplate,
  type ResumeTemplateId,
} from '../lib/resumeTemplates.ts';
import { mergeProfileVisualsIntoResume } from '../lib/photoUtils.ts';
import { InlineTemplatePhotoBar } from './ProfilePhotoControls.tsx';
import { ResumeDocumentPreview } from './ResumeDocumentPreview.tsx';
import {
  ResumeTemplatePicker,
  ResumeTemplatePickerStrip,
} from './ResumeTemplatePicker.tsx';

export type WorkspaceTab = 'resume' | 'ats' | 'cover_letter' | 'assistant' | 'brief';

interface JobWorkspaceModalProps {
  job: JobRecord;
  profileRecord?: MasterProfileRecord | null;
  onProfileUpdated?: (updated: MasterProfileRecord) => void;
  initialTab?: WorkspaceTab;
  template?: ResumeTemplateId;
  onTemplateChange?: (tpl: ResumeTemplateId) => void;
  onClose: () => void;
  onJobUpdated: (job: JobRecord) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function JobWorkspaceModal({
  job,
  profileRecord,
  onProfileUpdated,
  initialTab = 'resume',
  template = 'modern_blue',
  onTemplateChange,
  onClose,
  onJobUpdated,
  onToast,
}: JobWorkspaceModalProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [selectedResumeId, setSelectedResumeId] = useState<number>(job.latestResume?.id || 0);
  const [localTemplate, setLocalTemplate] = useState<ResumeTemplateId>(template);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [localPhotoOverride, setLocalPhotoOverride] = useState<string | null | undefined>(
    undefined
  );
  const [localShowEuPhoto, setLocalShowEuPhoto] = useState<boolean>(
    Boolean(profileRecord?.profileData?.showEuropassPhoto)
  );

  useEffect(() => {
    setLocalTemplate(template);
  }, [template]);

  useEffect(() => {
    if (profileRecord?.profileData) {
      setLocalShowEuPhoto(Boolean(profileRecord.profileData.showEuropassPhoto));
    }
  }, [profileRecord?.profileData?.showEuropassPhoto]);

  const selectedTemplate = onTemplateChange ? template : localTemplate;
  const activeTemplateSpec = getResumeTemplate(selectedTemplate);
  const effectivePhotoDataUrl =
    localPhotoOverride !== undefined
      ? localPhotoOverride
      : (profileRecord?.profileData?.photoDataUrl ?? null);

  const handleTemplateChange = (next: ResumeTemplateId) => {
    setLocalTemplate(next);
    onTemplateChange?.(next);
  };

  const persistProfileVisualPatch = async (patch: {
    photoDataUrl?: string | null;
    showEuropassPhoto?: boolean;
  }) => {
    if ('photoDataUrl' in patch) {
      setLocalPhotoOverride(patch.photoDataUrl ?? null);
    }
    if (typeof patch.showEuropassPhoto === 'boolean') {
      setLocalShowEuPhoto(patch.showEuropassPhoto);
    }
    if (!profileRecord) return;
    setSavingPhoto(true);
    try {
      const nextProfileData = {
        ...profileRecord.profileData,
        ...patch,
      };
      const updated = await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: {
          profileData: nextProfileData,
          isVerified: profileRecord.isVerified,
        },
      });
      onProfileUpdated?.(updated);
      if ('photoDataUrl' in patch) {
        onToast(
          patch.photoDataUrl
            ? 'Portrait saved and applied to your tailored CV and exports.'
            : 'Portrait removed.',
          'success'
        );
      }
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to save photo setting.', 'error');
    } finally {
      setSavingPhoto(false);
    }
  };

  // Regenerate new CV version
  const [focusNotes, setFocusNotes] = useState('');
  const [regenerating, setRegenerating] = useState(false);

  // Inline resume editor
  const [editingResume, setEditingResume] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState('');
  const [headlineDraft, setHeadlineDraft] = useState('');
  const [savingResume, setSavingResume] = useState(false);

  // Cover letter editing
  const [clSubject, setClSubject] = useState(job.coverLetter?.subject || '');
  const [clSalutation, setClSalutation] = useState(job.coverLetter?.salutation || '');
  const [clBody, setClBody] = useState((job.coverLetter?.paragraphs || []).join('\n\n'));
  const [clSignOff, setClSignOff] = useState(job.coverLetter?.signOff || '');
  const [savingLetter, setSavingLetter] = useState(false);

  // Application Assistant
  const [customQuestionsText, setCustomQuestionsText] = useState('');
  const [generatingPrep, setGeneratingPrep] = useState(false);
  const [screeningItems, setScreeningItems] = useState<ScreeningAnswerItem[]>(
    job.applicationPrep?.screeningItems || []
  );
  const [missingPrompts, setMissingPrompts] = useState<MissingInfoPrompt[]>(
    job.applicationPrep?.missingInfoPrompts || []
  );
  const [userApproved, setUserApproved] = useState<boolean>(
    Boolean(job.applicationPrep?.userApproved)
  );
  const [savingPrep, setSavingPrep] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Tracker fields
  const [status, setStatus] = useState<ApplicationStatus>(job.status);
  const [appliedDate, setAppliedDate] = useState(job.appliedDate || '');
  const [followUpDate, setFollowUpDate] = useState(job.followUpDate || '');
  const [interviewStatus, setInterviewStatus] = useState(job.interviewStatus || '');
  const [notes, setNotes] = useState(job.notes || '');
  const [savingTracker, setSavingTracker] = useState(false);

  const resumes = job.resumes && job.resumes.length > 0 ? job.resumes : job.latestResume ? [job.latestResume] : [];
  const activeResume: TailoredResumeRecord | undefined =
    resumes.find((r) => r.id === selectedResumeId) || resumes[0];

  useEffect(() => {
    setSelectedResumeId(job.latestResume?.id || 0);
    setClSubject(job.coverLetter?.subject || '');
    setClSalutation(job.coverLetter?.salutation || '');
    setClBody((job.coverLetter?.paragraphs || []).join('\n\n'));
    setClSignOff(job.coverLetter?.signOff || '');
    setScreeningItems(job.applicationPrep?.screeningItems || []);
    setMissingPrompts(job.applicationPrep?.missingInfoPrompts || []);
    setUserApproved(Boolean(job.applicationPrep?.userApproved));
    setStatus(job.status);
    setAppliedDate(job.appliedDate || '');
    setFollowUpDate(job.followUpDate || '');
    setInterviewStatus(job.interviewStatus || '');
    setNotes(job.notes || '');
  }, [job]);

  useEffect(() => {
    if (activeResume) {
      setHeadlineDraft(activeResume.resumeContent.headline);
      setSummaryDraft(activeResume.resumeContent.professionalSummary);
    }
  }, [activeResume?.id]);

  const handleDownload = async (url: string, fallback: string, key: string) => {
    setDownloadingKey(key);
    try {
      const fileName = await downloadAuthenticatedFile(url, fallback);
      onToast(`Downloaded ${fileName}`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Download failed.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleRegenerateResume = async () => {
    setRegenerating(true);
    try {
      const result = await apiRequest<{ resume: TailoredResumeRecord; job: JobRecord }>(
        `/api/jobs/${job.id}/regenerate-resume`,
        {
          method: 'POST',
          body: { focusNotes },
        }
      );
      onJobUpdated(result.job);
      setSelectedResumeId(result.resume.id);
      setFocusNotes('');
      onToast(`Generated independent CV version v${result.resume.version}.`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not regenerate resume.', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSaveResumeEdits = async () => {
    if (!activeResume) return;
    setSavingResume(true);
    try {
      const updatedContent = {
        ...activeResume.resumeContent,
        headline: headlineDraft.trim(),
        professionalSummary: summaryDraft.trim(),
      };
      const saved = await apiRequest<TailoredResumeRecord>(`/api/resumes/${activeResume.id}`, {
        method: 'PUT',
        body: { resumeContent: updatedContent },
      });
      const updatedResumes = resumes.map((r) => (r.id === saved.id ? saved : r));
      onJobUpdated({
        ...job,
        latestResume: job.latestResume?.id === saved.id ? saved : job.latestResume,
        resumes: updatedResumes,
      });
      setEditingResume(false);
      onToast('Saved resume edits.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Failed to save resume.', 'error');
    } finally {
      setSavingResume(false);
    }
  };

  const handleSaveCoverLetter = async () => {
    if (!job.coverLetter) return;
    setSavingLetter(true);
    try {
      const paragraphs = clBody
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
      const saved = await apiRequest<CoverLetterRecord>(`/api/cover-letters/${job.coverLetter.id}`, {
        method: 'PUT',
        body: {
          subject: clSubject.trim(),
          salutation: clSalutation.trim(),
          paragraphs,
          signOff: clSignOff.trim(),
        },
      });
      onJobUpdated({ ...job, coverLetter: saved });
      onToast('Cover letter updated.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Failed to update cover letter.', 'error');
    } finally {
      setSavingLetter(false);
    }
  };

  const handleGenerateAppPrep = async () => {
    setGeneratingPrep(true);
    try {
      const customQuestions = customQuestionsText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const saved = await apiRequest<ApplicationPrepRecord>(
        `/api/jobs/${job.id}/application-prep/generate`,
        {
          method: 'POST',
          body: { customQuestions },
        }
      );
      setScreeningItems(saved.screeningItems);
      setMissingPrompts(saved.missingInfoPrompts);
      setUserApproved(saved.userApproved);
      onJobUpdated({ ...job, applicationPrep: saved });
      onToast('Prepared screening answers from your verified Master Profile.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not prepare answers.', 'error');
    } finally {
      setGeneratingPrep(false);
    }
  };

  const handleSaveAppPrep = async (approve: boolean, markStatus?: ApplicationStatus) => {
    setSavingPrep(true);
    try {
      const res = await apiRequest<{ applicationPrep: ApplicationPrepRecord; job: JobRecord }>(
        `/api/jobs/${job.id}/application-prep`,
        {
          method: 'PUT',
          body: {
            screeningItems,
            missingInfoPrompts: missingPrompts,
            userApproved: approve,
            markStatus,
          },
        }
      );
      setUserApproved(res.applicationPrep.userApproved);
      onJobUpdated(res.job);
      if (markStatus === 'Applied') {
        onToast(`Approved and marked ${job.company} as Applied.`, 'success');
      } else if (approve) {
        onToast('Application package approved and marked Ready to Apply.', 'success');
      } else {
        onToast('Application answers saved.', 'success');
      }
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Failed to save application prep.', 'error');
    } finally {
      setSavingPrep(false);
    }
  };

  const handleSaveTracker = async () => {
    setSavingTracker(true);
    try {
      const res = await apiRequest<{ job: JobRecord }>(`/api/jobs/${job.id}`, {
        method: 'PATCH',
        body: {
          status,
          appliedDate: appliedDate || null,
          followUpDate: followUpDate || null,
          interviewStatus: interviewStatus || null,
          notes: notes || null,
        },
      });
      onJobUpdated(res.job);
      onToast('Application tracker updated.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not update tracker.', 'error');
    } finally {
      setSavingTracker(false);
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onToast('Clipboard access denied by browser.', 'error');
    }
  };

  const ats = activeResume?.atsAnalysis;
  const unresolvedMissingCount = missingPrompts.filter((m) => !m.userValue.trim()).length;

  const scoreTone =
    (ats?.overallScore ?? 0) >= 75
      ? 'text-[#10B981]'
      : (ats?.overallScore ?? 0) >= 55
        ? 'text-[#B45309]'
        : 'text-[#B91C1C]';

  const safeExternalUrl =
    job.jobUrl && /^https?:\/\//i.test(job.jobUrl) ? job.jobUrl : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#18181B]/35 backdrop-blur-[1px]">
      <div className="w-full max-w-5xl bg-[#FAFAFA] h-full flex flex-col border-l border-[#E5E7EB] overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-[#E5E7EB] px-6 py-4 flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="text-xs text-[#52525B] flex flex-wrap items-center gap-2">
              <span>{job.company}</span>
              <span aria-hidden="true">·</span>
              <span>{job.jobCategory}</span>
              <span aria-hidden="true">·</span>
              <span>{job.location}</span>
              <span aria-hidden="true">·</span>
              <span>{job.workMode}</span>
            </div>
            <h2 className="mt-1 text-xl font-semibold text-[#18181B] truncate">{job.jobTitle}</h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md transition-colors whitespace-nowrap"
              >
                Open Job Page
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close workspace"
              className="p-2 text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5] rounded-md transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white border-b border-[#E5E7EB] px-6 py-2 flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'resume', label: 'Tailored CV' },
              { id: 'ats', label: `Estimated ATS (${ats?.overallScore ?? '—'}/100)` },
              { id: 'cover_letter', label: 'Cover Letter' },
              { id: 'assistant', label: 'Application Assistant' },
              { id: 'brief', label: 'Job Analysis & Tracker' },
            ] as Array<{ id: WorkspaceTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-[#4D70EB] text-white'
                  : 'text-[#52525B] hover:text-[#18181B] hover:bg-[#F4F4F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: TAILORED CV */}
          {activeTab === 'resume' && activeResume && (
            <div className="space-y-6">
              {/* Toolbar */}
              <div className="bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-[#52525B]">Version</span>
                    <div className="flex items-center gap-1 p-0.5 bg-[#F4F4F5] rounded-md">
                      {resumes.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedResumeId(r.id)}
                          className={`px-2.5 py-1 text-xs font-mono rounded transition-colors ${
                            r.id === activeResume.id
                              ? 'bg-white text-[#18181B] font-semibold'
                              : 'text-[#52525B] hover:text-[#18181B]'
                          }`}
                        >
                          v{r.version}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="text-xs font-mono text-[#52525B]">
                    {activeResume.fileBaseName}.pdf
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingResume((v) => !v)}
                    className="px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md transition-colors whitespace-nowrap"
                  >
                    {editingResume ? 'Cancel Edit' : 'Edit Summary'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        `/api/resumes/${activeResume.id}/export/docx?template=${encodeURIComponent(selectedTemplate)}&showPhoto=${localShowEuPhoto ? '1' : '0'}`,
                        `${activeResume.fileBaseName}.docx`,
                        `docx-${activeResume.id}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingKey === `docx-${activeResume.id}` ? 'Exporting...' : 'Download DOCX'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        `/api/resumes/${activeResume.id}/export/pdf?template=${encodeURIComponent(selectedTemplate)}&showPhoto=${localShowEuPhoto ? '1' : '0'}`,
                        `${activeResume.fileBaseName}.pdf`,
                        `pdf-${activeResume.id}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingKey === `pdf-${activeResume.id}` ? 'Exporting...' : 'Download PDF'}
                  </button>
                </div>
              </div>

              {/* What Changed Explanation */}
              <div className="bg-white border border-[#E5E7EB] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#18181B]">
                  What Was Tailored for {job.company}
                </h3>
                <p className="text-sm text-[#3F3F46] leading-relaxed">{activeResume.whatChanged}</p>
                {activeResume.changeHighlights.length > 0 && (
                  <ul className="space-y-1.5 pt-1 text-xs text-[#52525B] list-disc pl-4">
                    {activeResume.changeHighlights.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Optional inline edit */}
              {editingResume && (
                <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-[#18181B]">
                    Edit Headline & Professional Summary
                  </h3>
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#52525B]">Headline</label>
                    <input
                      type="text"
                      value={headlineDraft}
                      onChange={(e) => setHeadlineDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#52525B]">
                      Professional Summary
                    </label>
                    <textarea
                      rows={4}
                      value={summaryDraft}
                      onChange={(e) => setSummaryDraft(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingResume}
                      onClick={handleSaveResumeEdits}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingResume ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              )}

              {/* 3-Category CV Template Switcher + Live Tailored CV Preview */}
              <div className="space-y-3">
                <div className="bg-white border border-[#E5E7EB] rounded-lg p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-[#18181B]">
                        Choose Tailored CV Template
                      </span>
                      <p className="text-[11px] text-[#52525B]">
                        Switch anytime across ATS CV, Europass CV, and Graphical CV — your PDF and DOCX exports automatically match your chosen template.
                      </p>
                    </div>
                    <ResumeTemplatePicker
                      value={selectedTemplate}
                      onChange={handleTemplateChange}
                      align="right"
                    />
                  </div>
                  <ResumeTemplatePickerStrip
                    value={selectedTemplate}
                    onChange={handleTemplateChange}
                  />
                  <InlineTemplatePhotoBar
                    spec={activeTemplateSpec}
                    photoDataUrl={effectivePhotoDataUrl}
                    showEuropassPhoto={localShowEuPhoto}
                    saving={savingPhoto}
                    onPhotoChange={(nextPhoto) =>
                      persistProfileVisualPatch({ photoDataUrl: nextPhoto })
                    }
                    onToggleEuropassPhoto={(show) =>
                      persistProfileVisualPatch({ showEuropassPhoto: show })
                    }
                    onError={(msg) => onToast(msg, 'error')}
                  />
                </div>

                <ResumeDocumentPreview
                  resume={mergeProfileVisualsIntoResume(
                    activeResume.resumeContent,
                    profileRecord?.profileData,
                    {
                      photoDataUrl: effectivePhotoDataUrl,
                      showEuropassPhoto: localShowEuPhoto,
                    }
                  )}
                  template={selectedTemplate}
                  paperSheet
                />
              </div>

              {/* Regenerate New Version */}
              <div className="bg-white border border-[#E5E7EB] p-5 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Generate a Fresh Tailored Version
                    </h3>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      Creates v{resumes.length + 1} cleanly from your Master Career Profile without overwriting v{activeResume.version} or your Master Resume.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={focusNotes}
                    onChange={(e) => setFocusNotes(e.target.value)}
                    placeholder="Optional angle (e.g., Emphasize stakeholder management and analytical reporting)"
                    className="flex-1 px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                  />
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={handleRegenerateResume}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                    {regenerating ? 'Generating...' : `Generate v${resumes.length + 1}`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ATS COMPATIBILITY ANALYSIS */}
          {activeTab === 'ats' && ats && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-[#E5E7EB]">
                  <div>
                    <div className="text-xs text-[#52525B]">Estimated Job Compatibility Score</div>
                    <div className="mt-1 flex items-baseline gap-3">
                      <span className={`text-4xl font-mono font-semibold tabular-nums ${scoreTone}`}>
                        {ats.overallScore}
                      </span>
                      <span className="text-sm font-mono text-[#52525B]">/ 100</span>
                      <span className={`text-sm font-semibold ${scoreTone}`}>
                        · {ats.suitabilityVerdict}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-[#52525B] max-w-md leading-relaxed">
                    {ats.disclaimer}
                  </div>
                </div>

                {/* Suitability Explanation */}
                <div className="py-4 border-b border-[#E5E7EB]">
                  <div className="text-xs font-semibold text-[#18181B]">Honest Role Fit Assessment</div>
                  <p className="mt-1.5 text-sm text-[#3F3F46] leading-relaxed">
                    {ats.suitabilityExplanation}
                  </p>
                </div>

                {/* Sub-score breakdown */}
                <div className="pt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {[
                    { label: 'Experience Match', val: ats.breakdown.experienceMatch },
                    { label: 'Technical Skills', val: ats.breakdown.technicalSkillsMatch },
                    { label: 'Soft Skills', val: ats.breakdown.softSkillsMatch },
                    { label: 'Qualifications', val: ats.breakdown.qualificationMatch },
                    { label: 'Market & Location Fit', val: ats.breakdown.marketFitMatch },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#52525B]">{item.label}</span>
                        <span className="font-mono font-semibold tabular-nums text-[#18181B]">
                          {item.val}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-[#F4F4F5] overflow-hidden rounded-sm">
                        <div
                          className="h-full bg-[#4D70EB]"
                          style={{ width: `${Math.max(0, Math.min(100, item.val))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E5E7EB] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#18181B]">Matched Keywords</h3>
                  <p className="text-sm text-[#3F3F46] leading-relaxed">
                    {ats.matchedKeywords.length > 0
                      ? ats.matchedKeywords.join(' · ')
                      : 'No direct keyword overlaps identified.'}
                  </p>
                </div>

                <div className="bg-white border border-[#E5E7EB] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#B91C1C]">Missing Keywords</h3>
                  <p className="text-sm text-[#3F3F46] leading-relaxed">
                    {ats.missingKeywords.length > 0
                      ? ats.missingKeywords.join(' · ')
                      : 'No major missing keywords detected.'}
                  </p>
                </div>

                <div className="bg-white border border-[#E5E7EB] p-5 space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#18181B]">Potential Gaps</h3>
                  <ul className="space-y-1.5 text-sm text-[#3F3F46] list-disc pl-4">
                    {ats.potentialGaps.map((gap, i) => (
                      <li key={i}>{gap}</li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white border border-[#E5E7EB] p-5 space-y-2.5">
                  <h3 className="text-sm font-semibold text-[#18181B]">Recommended Improvements</h3>
                  <ul className="space-y-1.5 text-sm text-[#3F3F46] list-disc pl-4">
                    {ats.recommendedImprovements.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: COVER LETTER */}
          {activeTab === 'cover_letter' && job.coverLetter && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs font-mono text-[#52525B]">
                  {job.coverLetter.fileBaseName}.pdf
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(job.coverLetter!.fullText, 'cover-letter')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                  >
                    {copiedId === 'cover-letter' ? (
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === 'cover-letter' ? 'Copied' : 'Copy Text'}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        `/api/cover-letters/${job.coverLetter!.id}/export/docx`,
                        `${job.coverLetter!.fileBaseName}.docx`,
                        `cl-docx-${job.coverLetter!.id}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DOCX
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      handleDownload(
                        `/api/cover-letters/${job.coverLetter!.id}/export/pdf`,
                        `${job.coverLetter!.fileBaseName}.pdf`,
                        `cl-pdf-${job.coverLetter!.id}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Subject Line</label>
                    <input
                      type="text"
                      value={clSubject}
                      onChange={(e) => setClSubject(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Salutation</label>
                    <input
                      type="text"
                      value={clSalutation}
                      onChange={(e) => setClSalutation(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#52525B]">
                    Letter Body (separate paragraphs with a blank line)
                  </label>
                  <textarea
                    rows={12}
                    value={clBody}
                    onChange={(e) => setClBody(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm leading-relaxed bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                  />
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1.5 w-64">
                    <label className="block text-xs font-medium text-[#52525B]">Sign-Off</label>
                    <input
                      type="text"
                      value={clSignOff}
                      onChange={(e) => setClSignOff(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={savingLetter}
                    onClick={handleSaveCoverLetter}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingLetter ? 'Saving...' : 'Save Cover Letter'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: APPLICATION ASSISTANT & APPROVAL GATE */}
          {activeTab === 'assistant' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18181B]">
                      Human-Approved Application Assistant
                    </h3>
                    <p className="text-xs text-[#52525B] mt-1 max-w-2xl leading-relaxed">
                      Answers are prepared strictly from your Master Career Profile. Personal details not in your profile are flagged for your review rather than invented. Applications are never submitted without your explicit approval, and portal logins or CAPTCHAs are always respected.
                    </p>
                  </div>
                  {safeExternalUrl && (
                    <a
                      href={safeExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
                    >
                      Open Employer Application Page
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {/* Ready Documents Strip */}
                {activeResume && (
                  <div className="pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-[#3F3F46]">
                      <FileText className="w-4 h-4 text-[#4D70EB]" />
                      <span className="font-medium">Paired CV for upload:</span>
                      <span className="font-mono text-[#52525B]">
                        {activeResume.fileBaseName}.pdf
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleDownload(
                          `/api/resumes/${activeResume.id}/export/pdf?template=${encodeURIComponent(selectedTemplate)}&showPhoto=${localShowEuPhoto ? '1' : '0'}`,
                          `${activeResume.fileBaseName}.pdf`,
                          `assist-pdf-${activeResume.id}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Tailored CV
                    </button>
                  </div>
                )}
              </div>

              {/* Paste Custom Portal Questions */}
              <div className="bg-white border border-[#E5E7EB] p-5 space-y-3">
                <label className="block text-xs font-semibold text-[#18181B]">
                  Paste Screening Questions from the Application Form (Optional — one per line)
                </label>
                <textarea
                  rows={3}
                  value={customQuestionsText}
                  onChange={(e) => setCustomQuestionsText(e.target.value)}
                  placeholder="Leave blank to prepare answers for standard role screening questions, or paste exact questions from LinkedIn / Workday / Greenhouse here..."
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={generatingPrep}
                    onClick={handleGenerateAppPrep}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${generatingPrep ? 'animate-spin' : ''}`} />
                    {generatingPrep
                      ? 'Preparing Verified Answers...'
                      : screeningItems.length > 0
                        ? 'Regenerate Screening Answers'
                        : 'Prepare Application Form Answers'}
                  </button>
                </div>
              </div>

              {/* Missing Info Prompts */}
              {missingPrompts.length > 0 && (
                <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
                  <div>
                    <h4 className="text-sm font-semibold text-[#B45309]">
                      Personal Information Needed Before Submitting ({unresolvedMissingCount} remaining)
                    </h4>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      These details are not present in your Master Career Profile. Provide your real answers below so nothing is fabricated.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {missingPrompts.map((item, idx) => (
                      <div key={item.id} className="space-y-1">
                        <label className="block text-xs font-medium text-[#18181B]">
                          {item.fieldLabel}
                        </label>
                        <p className="text-[11px] text-[#52525B]">{item.reason}</p>
                        <input
                          type="text"
                          value={item.userValue}
                          onChange={(e) => {
                            const next = [...missingPrompts];
                            next[idx] = { ...item, userValue: e.target.value };
                            setMissingPrompts(next);
                          }}
                          placeholder="Enter your verified detail..."
                          className="w-full px-3 py-1.5 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Screening Answers List */}
              {screeningItems.length > 0 && (
                <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
                  {screeningItems.map((item, idx) => {
                    const value = item.userEditedAnswer ?? item.suggestedAnswer;
                    return (
                      <div key={item.id} className="p-5 space-y-2.5">
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-0.5">
                            <div className="text-sm font-semibold text-[#18181B]">
                              {idx + 1}. {item.question}
                            </div>
                            <div className="text-xs text-[#52525B]">
                              Source: {item.sourceEvidence}
                              {item.needsUserInput && (
                                <span className="text-[#B45309] font-medium">
                                  {' '}
                                  · Needs your confirmation
                                  {item.missingFieldReason ? ` (${item.missingFieldReason})` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(value, item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md shrink-0"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-[#10B981]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedId === item.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={value}
                          onChange={(e) => {
                            const next = [...screeningItems];
                            next[idx] = { ...item, userEditedAnswer: e.target.value };
                            setScreeningItems(next);
                          }}
                          className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Explicit Human Approval Gate */}
              <div className="bg-white border border-[#E5E7EB] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#4D70EB] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[#18181B]">
                      Explicit Approval Before Submission
                    </div>
                    <p className="text-xs text-[#52525B] mt-0.5">
                      {userApproved
                        ? 'Approved by you. Submit on the employer portal using your tailored CV and mark as Applied once confirmed.'
                        : 'Review all answers and documents above before approving this application.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingPrep}
                    onClick={() => handleSaveAppPrep(userApproved)}
                    className="px-3.5 py-2 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={savingPrep}
                    onClick={() => handleSaveAppPrep(true, 'Ready to Apply')}
                    className="px-3.5 py-2 text-xs font-medium text-[#4D70EB] border border-[#4D70EB] bg-white hover:bg-[#4D70EB]/5 rounded-md"
                  >
                    Approve & Mark Ready
                  </button>
                  <button
                    type="button"
                    disabled={savingPrep}
                    onClick={() => handleSaveAppPrep(true, 'Applied')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                  >
                    Approve & Mark Applied
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: JOB ANALYSIS & TRACKER */}
          {activeTab === 'brief' && (
            <div className="space-y-6">
              {/* Tracker Controls */}
              <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[#18181B]">Application Progress & Notes</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Status</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    >
                      {APPLICATION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Application Date</label>
                    <input
                      type="date"
                      value={appliedDate}
                      onChange={(e) => setAppliedDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Follow-Up Date</label>
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#52525B]">Interview Stage</label>
                    <input
                      type="text"
                      value={interviewStatus}
                      onChange={(e) => setInterviewStatus(e.target.value)}
                      placeholder="e.g., Recruiter Screen"
                      className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#52525B]">Personal Notes</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Recruiter contact, referral details, compensation notes..."
                    className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingTracker}
                    onClick={handleSaveTracker}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingTracker ? 'Saving...' : 'Save Tracker Update'}
                  </button>
                </div>
              </div>

              {/* Extracted Job Intelligence */}
              <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#18181B]">Extracted Role Intelligence</h3>
                  <div className="mt-2 text-xs text-[#52525B] flex flex-wrap gap-x-4 gap-y-1">
                    <span>Category: <strong className="text-[#18181B]">{job.analysisData.jobCategory}</strong></span>
                    <span>Experience: <strong className="text-[#18181B]">{job.analysisData.experienceRequired}</strong></span>
                    <span>Employment: <strong className="text-[#18181B]">{job.analysisData.employmentType}</strong></span>
                    <span>Salary: <strong className="text-[#18181B]">{job.analysisData.salaryRange}</strong></span>
                  </div>
                  <p className="mt-3 text-sm text-[#3F3F46] leading-relaxed">
                    {job.analysisData.roleSummary}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#E5E7EB]">
                  <div>
                    <h4 className="text-xs font-semibold text-[#18181B]">Mandatory Skills</h4>
                    <p className="mt-1.5 text-sm text-[#3F3F46]">
                      {job.analysisData.mandatorySkills.join(' · ') || 'Not specified'}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#18181B]">Preferred Skills</h4>
                    <p className="mt-1.5 text-sm text-[#3F3F46]">
                      {job.analysisData.preferredSkills.join(' · ') || 'Not specified'}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#18181B]">Key ATS Keywords</h4>
                    <p className="mt-1.5 text-sm text-[#3F3F46]">
                      {job.analysisData.atsKeywords.join(' · ')}
                    </p>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#18181B]">Qualifications</h4>
                    <ul className="mt-1.5 space-y-1 text-sm text-[#3F3F46] list-disc pl-4">
                      {job.analysisData.qualificationsRequired.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E5E7EB]">
                  <h4 className="text-xs font-semibold text-[#18181B]">Core Responsibilities</h4>
                  <ul className="mt-2 space-y-1.5 text-sm text-[#3F3F46] list-disc pl-4">
                    {job.analysisData.responsibilities.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
