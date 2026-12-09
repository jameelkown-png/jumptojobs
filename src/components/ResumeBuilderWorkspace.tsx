import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FileUp,
  Gauge,
  Loader2,
  Moon,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EducationItem,
  ExperienceItem,
  LanguageEntry,
  MasterProfileData,
  MasterProfileRecord,
  RegionalProfileDetails,
  TailoredResumeContent,
} from '../types/career.ts';
import {
  SAMPLE_RESUME_PROFILE,
  SAMPLE_TARGET_JD,
  calculateLiveAtsScore,
  smartLocalBulletRewrite,
  type ResumeTemplateId,
} from '../lib/atsScorer.ts';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import { getResumeTemplate } from '../lib/resumeTemplates.ts';
import {
  InlineTemplatePhotoBar,
  ProfilePhotoCard,
} from './ProfilePhotoControls.tsx';
import { ResumeDocumentPreview } from './ResumeDocumentPreview.tsx';
import {
  ResumeTemplatePicker,
  ResumeTemplatePickerStrip,
} from './ResumeTemplatePicker.tsx';

interface ResumeBuilderWorkspaceProps {
  isSignedIn: boolean;
  profileRecord: MasterProfileRecord | null;
  enableMasterAtsScore?: boolean;
  template: ResumeTemplateId;
  onTemplateChange: (tpl: ResumeTemplateId) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onProfileUpdated: (updated: MasterProfileRecord) => void;
  onUpgradeRequired?: (reason: string) => void;
  onRefreshBilling?: () => void;
  onSignIn: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

type BuilderStep =
  | 'contact'
  | 'experience'
  | 'education'
  | 'skills'
  | 'summary'
  | 'audit';

const STEPS: Array<{ id: BuilderStep; label: string; shortLabel: string }> = [
  { id: 'contact', label: 'Contact', shortLabel: 'Contact' },
  { id: 'experience', label: 'Experience', shortLabel: 'Experience' },
  { id: 'education', label: 'Education', shortLabel: 'Education' },
  { id: 'skills', label: 'Skills', shortLabel: 'Skills' },
  { id: 'summary', label: 'Summary', shortLabel: 'Summary' },
  { id: 'audit', label: 'ATS Audit & Export', shortLabel: 'ATS Audit' },
];

function isProfileBlank(data: MasterProfileData | null | undefined): boolean {
  if (!data) return true;
  return (
    !data.summary.trim() &&
    data.experience.length === 0 &&
    data.education.length === 0 &&
    data.skills.core.length === 0 &&
    data.skills.tools.length === 0 &&
    data.skills.domain.length === 0
  );
}

function CircularAtsGauge({
  score,
  onClick,
}: {
  score: number;
  onClick: () => void;
}) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference - (clamped / 100) * circumference;
  const strokeColor =
    clamped >= 75 ? '#10B981' : clamped >= 55 ? '#F59E0B' : '#EF4444';
  const textColor =
    clamped >= 75
      ? 'text-[#10B981]'
      : clamped >= 55
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-red-600 dark:text-red-400';

  return (
    <button
      type="button"
      onClick={onClick}
      title="View full 5-category ATS Score Audit"
      className="inline-flex items-center gap-2.5 pl-2 pr-3 py-1 rounded-lg bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] transition-colors shrink-0"
    >
      <div className="relative w-10 h-10 flex items-center justify-center">
        <svg className="w-10 h-10 -rotate-90" viewBox="0 0 42 42" aria-hidden="true">
          <circle
            cx="21"
            cy="21"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            className="text-[#E5E7EB] dark:text-[#27272A]"
          />
          <circle
            cx="21"
            cy="21"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-300"
          />
        </svg>
        <span className={`absolute text-[11px] font-mono font-bold tabular-nums ${textColor}`}>
          {clamped}
        </span>
      </div>
      <div className="text-left leading-tight hidden sm:block">
        <div className="text-[11px] font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
          ATS Score
        </div>
        <div className={`text-[10px] font-medium ${textColor}`}>
          {clamped >= 75 ? 'Passing' : clamped >= 55 ? 'Moderate' : 'Needs Work'}
        </div>
      </div>
    </button>
  );
}

export function ResumeBuilderWorkspace({
  isSignedIn,
  profileRecord,
  enableMasterAtsScore = true,
  template,
  onTemplateChange,
  darkMode,
  onToggleDarkMode,
  onProfileUpdated,
  onUpgradeRequired,
  onRefreshBilling,
  onSignIn,
  onToast,
}: ResumeBuilderWorkspaceProps) {
  const [activeStep, setActiveStep] = useState<BuilderStep>('experience');
  const [usingSampleData, setUsingSampleData] = useState<boolean>(
    !isSignedIn || isProfileBlank(profileRecord?.profileData)
  );
  const [draft, setDraft] = useState<MasterProfileData>(() => {
    if (isSignedIn && profileRecord && !isProfileBlank(profileRecord.profileData)) {
      return profileRecord.profileData;
    }
    return SAMPLE_RESUME_PROFILE;
  });

  // Target Job Description Drawer
  const [jdDrawerOpen, setJdDrawerOpen] = useState(false);
  const [targetJd, setTargetJd] = useState(SAMPLE_TARGET_JD);
  const [highlightKeywordsOnPaper, setHighlightKeywordsOnPaper] = useState(true);

  // Interactive states
  const [rewritingKey, setRewritingKey] = useState<string | null>(null);
  const [polishingSummary, setPolishingSummary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportingServer, setExportingServer] = useState<'pdf' | 'docx' | null>(null);

  // Real CV upload states (signed-in)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingCv, setUploadingCv] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastUploadFile, setLastUploadFile] = useState<File | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    fileName: string;
    profileData: MasterProfileData;
    parsingNotes: string[];
    rawText: string;
  } | null>(null);
  const [confirmingUpload, setConfirmingUpload] = useState(false);

  // Real Deep Gemini Master ATS Audit (signed-in)
  const [runningDeepAts, setRunningDeepAts] = useState(false);

  // Skill quick-add inputs
  const [newCoreSkill, setNewCoreSkill] = useState('');
  const [newToolSkill, setNewToolSkill] = useState('');
  const [newDomainSkill, setNewDomainSkill] = useState('');

  // Sync draft when signed-in profile loads
  useEffect(() => {
    if (isSignedIn && profileRecord) {
      if (!isProfileBlank(profileRecord.profileData)) {
        setDraft(profileRecord.profileData);
        setUsingSampleData(false);
      } else {
        // Keep rich sample pre-populated on load so preview & ATS meter look functional immediately,
        // while letting user upload their CV or clear to start fresh.
        setUsingSampleData(true);
      }
    }
  }, [isSignedIn, profileRecord?.id, profileRecord?.updatedAt]);

  const liveAts = useMemo(
    () => calculateLiveAtsScore(draft, targetJd),
    [draft, targetJd]
  );

  const activeTemplateSpec = useMemo(() => getResumeTemplate(template), [template]);

  const updateRegionalDetails = (patch: Partial<RegionalProfileDetails>) => {
    setDraft((prev) => ({
      ...prev,
      regionalDetails: {
        ...(prev.regionalDetails || {}),
        ...patch,
      },
    }));
  };

  const addLanguageRow = () => {
    setDraft((prev) => {
      const current = prev.regionalDetails?.languages || [];
      return {
        ...prev,
        regionalDetails: {
          ...(prev.regionalDetails || {}),
          languages: [...current, { language: '', proficiency: 'Professional Working', cefrLevel: 'B2' }],
        },
      };
    });
  };

  const updateLanguageRow = (idx: number, patch: Partial<LanguageEntry>) => {
    setDraft((prev) => {
      const current = [...(prev.regionalDetails?.languages || [])];
      current[idx] = { ...current[idx], ...patch };
      return {
        ...prev,
        regionalDetails: {
          ...(prev.regionalDetails || {}),
          languages: current,
        },
      };
    });
  };

  const removeLanguageRow = (idx: number) => {
    setDraft((prev) => {
      const current = (prev.regionalDetails?.languages || []).filter((_, i) => i !== idx);
      return {
        ...prev,
        regionalDetails: {
          ...(prev.regionalDetails || {}),
          languages: current,
        },
      };
    });
  };

  const previewResumeContent: TailoredResumeContent = useMemo(
    () => ({
      fullName: [draft.firstName, draft.lastName].filter(Boolean).join(' ') || 'Your Name',
      headline: draft.headline,
      contactLine: [
        draft.location,
        draft.email,
        draft.phone,
        draft.linkedinUrl,
        draft.portfolioUrl,
      ]
        .filter(Boolean)
        .join('  ·  '),
      photoDataUrl: draft.photoDataUrl ?? null,
      showEuropassPhoto: Boolean(draft.showEuropassPhoto),
      regionalDetails: draft.regionalDetails,
      professionalSummary: draft.summary,
      coreCompetencies: draft.skills.core,
      toolsAndTechnical: [...draft.skills.tools, ...draft.skills.domain],
      experience: draft.experience.map((e) => ({
        company: e.company,
        title: e.title,
        location: e.location,
        dateRange: [e.startDate, e.isCurrent ? 'Present' : e.endDate]
          .filter(Boolean)
          .join(' – '),
        bullets: e.bullets.map((b) => b.trim()).filter(Boolean),
      })),
      education: draft.education.map((ed) => ({
        institution: ed.institution,
        degree: ed.degree,
        graduationYear: ed.graduationYear,
        details: [ed.location, ed.details].filter(Boolean).join(' · '),
      })),
      additionalExperience: draft.additionalExperience.filter(Boolean),
      certifications: draft.certifications.filter(Boolean),
    }),
    [draft]
  );

  const currentStepIndex = STEPS.findIndex((s) => s.id === activeStep);

  const handleSaveToCloud = async (markVerified?: boolean) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setSaving(true);
    try {
      const saved = await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: {
          profileData: draft,
          isVerified:
            typeof markVerified === 'boolean'
              ? markVerified
              : profileRecord?.isVerified ?? true,
        },
      });
      setUsingSampleData(false);
      onProfileUpdated(saved);
      onToast('Master Resume saved to your private workspace.', 'success');
    } catch (error: unknown) {
      onToast(
        error instanceof Error ? error.message : 'Failed to save resume.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAiRewriteBullet = async (expIdx: number, bulletIdx: number) => {
    const exp = draft.experience[expIdx];
    if (!exp) return;
    const original = exp.bullets[bulletIdx] || '';
    const key = `${exp.id}-${bulletIdx}`;
    setRewritingKey(key);

    try {
      let rewritten = '';
      if (isSignedIn && original.trim().length >= 3) {
        try {
          const res = await apiRequest<{ rewrittenBullet: string }>(
            '/api/profile/rewrite-bullet',
            {
              method: 'POST',
              body: {
                bullet: original,
                roleTitle: exp.title,
                company: exp.company,
                targetKeywords: liveAts.missingKeywords.slice(0, 4),
              },
            }
          );
          rewritten = res.rewrittenBullet;
          onRefreshBilling?.();
        } catch (err: unknown) {
          const apiErr = err as Error & { status?: number };
          if (apiErr.status === 402) {
            onUpgradeRequired?.(apiErr.message);
            onToast(apiErr.message, 'error');
            return;
          }
          rewritten = smartLocalBulletRewrite(
            original,
            exp.title,
            liveAts.missingKeywords
          );
        }
      } else {
        await new Promise((r) => setTimeout(r, 420));
        rewritten = smartLocalBulletRewrite(
          original,
          exp.title,
          liveAts.missingKeywords
        );
      }

      setDraft((prev) => {
        const nextExp = [...prev.experience];
        const bullets = [...nextExp[expIdx].bullets];
        bullets[bulletIdx] = rewritten;
        nextExp[expIdx] = { ...nextExp[expIdx], bullets };
        return { ...prev, experience: nextExp };
      });
      onToast('Bullet upgraded for stronger ATS impact.', 'success');
    } finally {
      setRewritingKey(null);
    }
  };

  const handlePolishSummary = async () => {
    setPolishingSummary(true);
    try {
      const topSkills = [...draft.skills.core, ...draft.skills.tools].slice(0, 4).join(', ');
      const primaryRole = draft.experience[0]?.title || draft.headline || 'Product & Engineering Professional';
      if (isSignedIn && draft.summary.trim().length >= 5) {
        try {
          const res = await apiRequest<{ rewrittenBullet: string }>(
            '/api/profile/rewrite-bullet',
            {
              method: 'POST',
              body: {
                bullet: draft.summary,
                roleTitle: primaryRole,
                targetKeywords: liveAts.missingKeywords.slice(0, 4),
              },
            }
          );
          setDraft((prev) => ({ ...prev, summary: res.rewrittenBullet }));
          onRefreshBilling?.();
          onToast('Professional summary refined for ATS clarity.', 'success');
          return;
        } catch (err: unknown) {
          const apiErr = err as Error & { status?: number };
          if (apiErr.status === 402) {
            onUpgradeRequired?.(apiErr.message);
            onToast(apiErr.message, 'error');
            return;
          }
          // Fallback below
        }
      }
      await new Promise((r) => setTimeout(r, 380));
      setDraft((prev) => ({
        ...prev,
        summary: `Results-driven ${primaryRole} combining strategic execution across ${
          topSkills || 'cross-functional delivery and analytics'
        } to ship scalable initiatives, streamline workflows, and deliver measurable revenue and retention gains.`,
      }));
      onToast('Professional summary polished.', 'success');
    } finally {
      setPolishingSummary(false);
    }
  };

  const handleAddMissingKeyword = (keyword: string) => {
    const exists = [
      ...draft.skills.core,
      ...draft.skills.tools,
      ...draft.skills.domain,
    ].some((s) => s.toLowerCase() === keyword.toLowerCase());
    if (exists) return;

    setDraft((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        core: [...prev.skills.core, keyword],
      },
    }));
    onToast(`Added "${keyword}" to Core Skills & updated ATS score.`, 'success');
  };

  const uploadCvFile = async (file: File) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setUploadingCv(true);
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
      onToast(`Parsed "${parsed.fileName}". Confirm below to populate your workspace.`, 'success');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Could not parse uploaded CV.';
      setUploadError(msg);
      onToast(msg, 'error');
    } finally {
      setUploadingCv(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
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
      setDraft(saved.profileData);
      setUsingSampleData(false);
      onProfileUpdated(saved);
      setPendingUpload(null);
      onToast('Uploaded CV confirmed and saved as your Master Profile.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not confirm uploaded CV.', 'error');
    } finally {
      setConfirmingUpload(false);
    }
  };

  const handleRunDeepMasterAts = async () => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setRunningDeepAts(true);
    try {
      // Save current draft first so Gemini evaluates exact edits
      const saved = await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: {
          profileData: draft,
          isVerified: profileRecord?.isVerified ?? true,
        },
      });
      onProfileUpdated(saved);
      const audited = await apiRequest<MasterProfileRecord>('/api/profile/ats-score', {
        method: 'POST',
      });
      setUsingSampleData(false);
      onProfileUpdated(audited);
      onRefreshBilling?.();
      onToast(
        `AI Master Resume ATS Audit saved: ${audited.masterAtsScore ?? '—'}/100`,
        'success'
      );
    } catch (error: unknown) {
      const apiErr = error as Error & { status?: number };
      if (apiErr.status === 402) {
        onUpgradeRequired?.(apiErr.message);
      }
      onToast(
        error instanceof Error ? error.message : 'Could not run deep ATS audit.',
        'error'
      );
    } finally {
      setRunningDeepAts(false);
    }
  };

  const handleServerExport = async (format: 'pdf' | 'docx') => {
    if (!isSignedIn) {
      onToast('Use "Print / Save as PDF" below, or sign in to export server-generated DOCX/PDF.', 'error');
      return;
    }
    setExportingServer(format);
    try {
      await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: {
          profileData: draft,
          isVerified: profileRecord?.isVerified ?? true,
        },
      });
      const showPhotoFlag = draft.showEuropassPhoto ? '1' : '0';
      const fileName = await downloadAuthenticatedFile(
        `/api/profile/export/${format}?template=${encodeURIComponent(template)}&showPhoto=${showPhotoFlag}`,
        `${[draft.firstName, draft.lastName].filter(Boolean).join('_') || 'Resume'}_${activeTemplateSpec.shortName.replace(/\s+/g, '_')}.${format}`
      );
      onToast(`Downloaded ${fileName}`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Export failed.', 'error');
    } finally {
      setExportingServer(null);
    }
  };

  const updateExperience = (index: number, patch: Partial<ExperienceItem>) => {
    setDraft((prev) => {
      const next = [...prev.experience];
      next[index] = { ...next[index], ...patch };
      return { ...prev, experience: next };
    });
  };

  const updateBullet = (expIndex: number, bulletIndex: number, value: string) => {
    setDraft((prev) => {
      const next = [...prev.experience];
      const bullets = [...next[expIndex].bullets];
      bullets[bulletIndex] = value;
      next[expIndex] = { ...next[expIndex], bullets };
      return { ...prev, experience: next };
    });
  };

  const addBullet = (expIndex: number) => {
    setDraft((prev) => {
      const next = [...prev.experience];
      next[expIndex] = { ...next[expIndex], bullets: [...next[expIndex].bullets, ''] };
      return { ...prev, experience: next };
    });
  };

  const removeBullet = (expIndex: number, bulletIndex: number) => {
    setDraft((prev) => {
      const next = [...prev.experience];
      next[expIndex] = {
        ...next[expIndex],
        bullets: next[expIndex].bullets.filter((_, idx) => idx !== bulletIndex),
      };
      return { ...prev, experience: next };
    });
  };

  const addExperience = () => {
    setDraft((prev) => ({
      ...prev,
      experience: [
        {
          id: `exp-${Date.now()}`,
          company: '',
          title: '',
          location: '',
          startDate: '',
          endDate: 'Present',
          isCurrent: true,
          bullets: [''],
        },
        ...prev.experience,
      ],
    }));
  };

  const removeExperience = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      experience: prev.experience.filter((_, i) => i !== index),
    }));
  };

  const updateEducation = (index: number, patch: Partial<EducationItem>) => {
    setDraft((prev) => {
      const next = [...prev.education];
      next[index] = { ...next[index], ...patch };
      return { ...prev, education: next };
    });
  };

  const addEducation = () => {
    setDraft((prev) => ({
      ...prev,
      education: [
        ...prev.education,
        {
          id: `edu-${Date.now()}`,
          institution: '',
          degree: '',
          graduationYear: '',
          location: '',
          details: '',
        },
      ],
    }));
  };

  const removeEducation = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      education: prev.education.filter((_, i) => i !== index),
    }));
  };

  const addSkillToGroup = (group: 'core' | 'tools' | 'domain', value: string) => {
    const cleaned = value.trim();
    if (!cleaned) return;
    setDraft((prev) => {
      if (prev.skills[group].some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        skills: {
          ...prev.skills,
          [group]: [...prev.skills[group], cleaned],
        },
      };
    });
  };

  const removeSkillFromGroup = (group: 'core' | 'tools' | 'domain', idx: number) => {
    setDraft((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        [group]: prev.skills[group].filter((_, i) => i !== idx),
      },
    }));
  };

  const inputClass =
    'w-full px-3 py-2 text-xs sm:text-sm bg-[#FAFAFA] dark:bg-[#18181B] text-[#0A0A0A] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg focus:outline-none focus:border-[#4D70EB] transition-colors';

  return (
    <div className="min-h-[calc(100vh-57px)] flex flex-col bg-[#FAFAFA] dark:bg-[#09090B]">
      {/* TOP STEPPER NAVIGATION + LIVE CIRCULAR ATS SCORE GAUGE */}
      <div className="no-print sticky top-[57px] z-20 bg-white dark:bg-[#111113] border-b border-[#E5E7EB] dark:border-[#27272A]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
          <nav
            aria-label="Resume sections"
            className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0"
          >
            {STEPS.map((step, idx) => {
              const active = activeStep === step.id;
              return (
                <React.Fragment key={step.id}>
                  <button
                    type="button"
                    onClick={() => setActiveStep(step.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#4D70EB] text-white'
                        : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] hover:bg-[#F4F4F5] dark:hover:bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`font-mono text-[10px] ${
                        active ? 'text-white/80' : 'text-[#A1A1AA]'
                      }`}
                    >
                      0{idx + 1}
                    </span>
                    <span className="hidden md:inline">{step.label}</span>
                    <span className="md:hidden">{step.shortLabel}</span>
                  </button>
                  {idx < STEPS.length - 1 && (
                    <ChevronRight className="w-3.5 h-3.5 text-[#D1D5DB] dark:text-[#3F3F46] shrink-0 hidden sm:block" />
                  )}
                </React.Fragment>
              );
            })}
          </nav>

          {/* Live Updating Circular ATS Score Gauge */}
          <div className="flex items-center gap-2.5 shrink-0">
            <CircularAtsGauge
              score={liveAts.overallScore}
              onClick={() => setActiveStep('audit')}
            />
          </div>
        </div>
      </div>

      {/* MAIN SPLIT-SCREEN WORKSPACE */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT PANEL: GUIDED FORM + AI WRITER + TARGET JD DRAWER */}
        <section className="no-print lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] flex flex-col">
          {/* Action Utility Strip */}
          <div className="px-5 py-3 border-b border-[#E5E7EB] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFA]/70 dark:bg-[#09090B]/50">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setJdDrawerOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                  jdDrawerOpen
                    ? 'bg-[#4D70EB] text-white border-[#4D70EB]'
                    : 'bg-white dark:bg-[#111113] text-[#0A0A0A] dark:text-[#FAFAFA] border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB]'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Target Job Description</span>
                {liveAts.jdMatchPercent !== null && (
                  <span
                    className={`font-mono tabular-nums ${
                      jdDrawerOpen ? 'text-white' : 'text-[#10B981]'
                    }`}
                  >
                    · {liveAts.jdMatchPercent}%
                  </span>
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadCvFile(file);
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingCv}
                onClick={() => {
                  if (!isSignedIn) {
                    onSignIn();
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md whitespace-nowrap"
              >
                {uploadingCv ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D70EB]" />
                ) : (
                  <FileUp className="w-3.5 h-3.5" />
                )}
                <span>{uploadingCv ? 'Parsing...' : 'Import CV'}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveToCloud()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-md whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSignedIn ? (saving ? 'Saving...' : 'Save') : 'Sign in to Save'}</span>
            </button>
          </div>

          {/* Sample Data Info Strip if Signed Out or Blank Account */}
          {usingSampleData && (
            <div className="px-5 py-2.5 border-b border-[#E5E7EB] dark:border-[#27272A] bg-[#4D70EB]/6 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#0A0A0A] dark:text-[#FAFAFA]">
                {isSignedIn
                  ? 'Previewing sample resume. Edit freely, import your PDF/DOCX, or save as your Master Profile.'
                  : 'Editing pre-populated sample resume. Sign in anytime to save to your private account.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setDraft({
                    ...draft,
                    firstName: '',
                    lastName: '',
                    headline: '',
                    summary: '',
                    experience: [],
                    education: [],
                    skills: { core: [], tools: [], domain: [] },
                    certifications: [],
                  });
                  setUsingSampleData(false);
                }}
                className="text-xs font-semibold text-[#4D70EB] hover:underline whitespace-nowrap"
              >
                Start Blank
              </button>
            </div>
          )}

          {/* Upload Error / Review Banner */}
          {uploadError && !uploadingCv && (
            <div className="mx-5 mt-4 p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50/50 dark:bg-red-950/30 flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
              {lastUploadFile && (
                <button
                  type="button"
                  onClick={() => void uploadCvFile(lastUploadFile)}
                  className="px-2.5 py-1 text-xs font-semibold bg-[#4D70EB] text-white rounded-md shrink-0"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {pendingUpload && (
            <div className="mx-5 mt-4 p-4 rounded-lg border border-[#4D70EB] bg-[#4D70EB]/5 space-y-3 text-xs">
              <div className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Extracted "{pendingUpload.fileName}" ({pendingUpload.profileData.experience.length} roles, {pendingUpload.profileData.education.length} education entries)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={confirmingUpload}
                  onClick={() => void handleConfirmUploadedCv()}
                  className="px-3 py-1.5 font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                >
                  {confirmingUpload ? 'Applying...' : 'Apply & Save Profile'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingUpload(null)}
                  className="px-3 py-1.5 font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A]"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* COLLAPSIBLE TARGET JOB DESCRIPTION DRAWER */}
          {jdDrawerOpen && (
            <div className="p-5 border-b border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#09090B] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Target Job Description Keyword Scanner
                  </div>
                  <div className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                    Paste a job description to scan missing keywords in real time.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetJd(SAMPLE_TARGET_JD)}
                    className="text-[11px] font-medium text-[#4D70EB] hover:underline"
                  >
                    Sample JD
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetJd('')}
                    className="text-[11px] text-[#52525B] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setJdDrawerOpen(false)}
                    aria-label="Close Target JD Drawer"
                    className="p-1 text-[#52525B] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                value={targetJd}
                onChange={(e) => setTargetJd(e.target.value)}
                placeholder="Paste the job description here to compare required skills against your resume..."
                className={inputClass}
              />

              {liveAts.jdMatchPercent !== null && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#52525B] dark:text-[#A1A1AA]">
                      Keyword Match Rate
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#10B981]">
                      {liveAts.jdMatchPercent}% ({liveAts.matchedKeywords.length}/
                      {liveAts.matchedKeywords.length + liveAts.missingKeywords.length})
                    </span>
                  </div>

                  {liveAts.missingKeywords.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Missing Keywords (click to add to Skills):
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {liveAts.missingKeywords.map((kw) => (
                          <button
                            key={kw}
                            type="button"
                            onClick={() => handleAddMissingKeyword(kw)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] text-[#0A0A0A] dark:text-[#FAFAFA] rounded-md transition-colors"
                          >
                            <Plus className="w-3 h-3 text-[#4D70EB]" />
                            {kw}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {liveAts.matchedKeywords.length > 0 && (
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                      <span className="truncate">
                        Matched: {liveAts.matchedKeywords.slice(0, 5).join(', ')}
                        {liveAts.matchedKeywords.length > 5
                          ? ` +${liveAts.matchedKeywords.length - 5} more`
                          : ''}
                      </span>
                      <label className="inline-flex items-center gap-1.5 shrink-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={highlightKeywordsOnPaper}
                          onChange={(e) => setHighlightKeywordsOnPaper(e.target.checked)}
                          className="accent-[#4D70EB]"
                        />
                        <span>Highlight on preview</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* GUIDED STEP CONTENT */}
          <div className="flex-1 p-5 sm:p-6 space-y-5 overflow-y-auto">
            {/* STEP 1: CONTACT */}
            {activeStep === 'contact' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Contact & Header Details
                  </h2>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                    Keep your header clean and parseable—avoid icons or graphics inside contact fields.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      First Name
                    </label>
                    <input
                      type="text"
                      value={draft.firstName}
                      onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
                      placeholder="Alex"
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Last Name
                    </label>
                    <input
                      type="text"
                      value={draft.lastName}
                      onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
                      placeholder="Rivera"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Target Headline / Role Title
                    </label>
                    <input
                      type="text"
                      value={draft.headline}
                      onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                      placeholder="Senior Product Manager · B2B SaaS"
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={draft.phone}
                      onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Location (City, State / Country)
                    </label>
                    <input
                      type="text"
                      value={draft.location}
                      onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      LinkedIn URL
                    </label>
                    <input
                      type="text"
                      value={draft.linkedinUrl}
                      onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
                      placeholder="linkedin.com/in/yourname"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Portfolio / GitHub (optional)
                    </label>
                    <input
                      type="text"
                      value={draft.portfolioUrl}
                      onChange={(e) => setDraft({ ...draft, portfolioUrl: e.target.value })}
                      placeholder="yourportfolio.com"
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Profile Photo Attachment for Graphical With Photo & Europass */}
                <ProfilePhotoCard
                  photoDataUrl={draft.photoDataUrl}
                  showEuropassPhoto={Boolean(draft.showEuropassPhoto)}
                  onPhotoChange={(nextPhoto) => {
                    setDraft((prev) => ({ ...prev, photoDataUrl: nextPhoto }));
                    onToast(nextPhoto ? 'Profile photo attached to resume.' : 'Profile photo removed.', 'success');
                  }}
                  onToggleEuropassPhoto={(show) =>
                    setDraft((prev) => ({ ...prev, showEuropassPhoto: show }))
                  }
                  onError={(msg) => onToast(msg, 'error')}
                />

                {/* Optional Regional & Languages Details (GCC ATS & Official Europass) */}
                <div className="p-4 rounded-xl border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] space-y-4">
                  <div>
                    <h3 className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Regional &amp; Languages Details (Optional — GCC &amp; Europass)
                    </h3>
                    <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      Displayed automatically on GCC ATS and Official Europass templates when filled in; left hidden when blank.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Nationality
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.nationality || ''}
                        onChange={(e) => updateRegionalDetails({ nationality: e.target.value })}
                        placeholder="e.g., Indian / British / UAE"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Visa Status / Work Permit
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.visaStatus || ''}
                        onChange={(e) => updateRegionalDetails({ visaStatus: e.target.value })}
                        placeholder="e.g., UAE Residence Visa / Visit Visa"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Driving Licence
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.drivingLicence || ''}
                        onChange={(e) => updateRegionalDetails({ drivingLicence: e.target.value })}
                        placeholder="e.g., Valid UAE Driving Licence"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Availability / Notice
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.availability || ''}
                        onChange={(e) => updateRegionalDetails({ availability: e.target.value })}
                        placeholder="e.g., Immediate Joiner / 30 Days"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Date of Birth (Europass / GCC)
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.dateOfBirth || ''}
                        onChange={(e) => updateRegionalDetails({ dateOfBirth: e.target.value })}
                        placeholder="e.g., 14/08/1995"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Gender (Optional)
                      </label>
                      <input
                        type="text"
                        value={draft.regionalDetails?.gender || ''}
                        onChange={(e) => updateRegionalDetails({ gender: e.target.value })}
                        placeholder="e.g., Male / Female"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* Languages & CEFR Table Inputs */}
                  <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#27272A] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#18181B] dark:text-[#FAFAFA]">
                        Languages (Supports Europass CEFR Levels A1–C2)
                      </span>
                      <button
                        type="button"
                        onClick={addLanguageRow}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#4D70EB] border border-[#C7D2FE] dark:border-[#312E81] hover:bg-[#EEF2FF] dark:hover:bg-[#1E1B4B]/40 rounded-md whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        Add Language
                      </button>
                    </div>

                    {(draft.regionalDetails?.languages || []).length === 0 ? (
                      <p className="text-[11px] text-[#71717A]">
                        No languages added yet. Add spoken languages for GCC ATS and Europass CEFR language grids.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(draft.regionalDetails?.languages || []).map((lang, lIdx) => (
                          <div
                            key={lIdx}
                            className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_92px_32px] gap-2 items-center"
                          >
                            <input
                              type="text"
                              value={lang.language}
                              onChange={(e) =>
                                updateLanguageRow(lIdx, { language: e.target.value })
                              }
                              placeholder="Language (e.g. English)"
                              className={inputClass}
                            />
                            <input
                              type="text"
                              value={lang.proficiency}
                              onChange={(e) =>
                                updateLanguageRow(lIdx, { proficiency: e.target.value })
                              }
                              placeholder="Native / Fluent / Working"
                              className={inputClass}
                            />
                            <select
                              value={lang.cefrLevel || 'B2'}
                              onChange={(e) =>
                                updateLanguageRow(lIdx, { cefrLevel: e.target.value })
                              }
                              className={inputClass}
                              aria-label="CEFR level"
                            >
                              <option value="Native">Native</option>
                              <option value="C2">C2</option>
                              <option value="C1">C1</option>
                              <option value="B2">B2</option>
                              <option value="B1">B1</option>
                              <option value="A2">A2</option>
                              <option value="A1">A1</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => removeLanguageRow(lIdx)}
                              title="Remove language"
                              className="inline-flex items-center justify-center p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: EXPERIENCE + INTERACTIVE AI REWRITE BULLET */}
            {activeStep === 'experience' && (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Work Experience
                    </h2>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      Lead every bullet with an action verb and measurable outcome. Use AI Rewrite Bullet to strengthen weak drafts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addExperience}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Role
                  </button>
                </div>

                {draft.experience.length === 0 ? (
                  <div className="p-8 border border-dashed border-[#E5E7EB] dark:border-[#27272A] rounded-xl text-center space-y-3">
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                      No roles added yet. Add your most recent position or import an existing CV.
                    </p>
                    <button
                      type="button"
                      onClick={addExperience}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#4D70EB] border border-[#4D70EB] rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add First Role
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {draft.experience.map((exp, expIdx) => (
                      <div
                        key={exp.id}
                        className="pb-6 border-b border-[#E5E2DC] dark:border-[#27272A] last:border-b-0 space-y-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                            Role 0{expIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeExperience(expIdx)}
                            className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400 hover:underline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={exp.title}
                            onChange={(e) => updateExperience(expIdx, { title: e.target.value })}
                            placeholder="Job Title (e.g. Senior Product Manager)"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={exp.company}
                            onChange={(e) => updateExperience(expIdx, { company: e.target.value })}
                            placeholder="Company Name"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={exp.location}
                            onChange={(e) => updateExperience(expIdx, { location: e.target.value })}
                            placeholder="Location (e.g. San Francisco, CA)"
                            className={inputClass}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={exp.startDate}
                              onChange={(e) =>
                                updateExperience(expIdx, { startDate: e.target.value })
                              }
                              placeholder="Start (Mar 2022)"
                              className={inputClass}
                            />
                            <input
                              type="text"
                              value={exp.isCurrent ? 'Present' : exp.endDate}
                              onChange={(e) =>
                                updateExperience(expIdx, {
                                  endDate: e.target.value,
                                  isCurrent: e.target.value.trim().toLowerCase() === 'present',
                                })
                              }
                              placeholder="End / Present"
                              className={inputClass}
                            />
                          </div>
                        </div>

                        {/* Individual Bullets with AI Rewrite Bullet Button */}
                        <div className="space-y-2.5 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                              Achievement Bullets
                            </span>
                            <button
                              type="button"
                              onClick={() => addBullet(expIdx)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4D70EB] hover:underline"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add Bullet
                            </button>
                          </div>

                          {exp.bullets.map((bullet, bIdx) => {
                            const key = `${exp.id}-${bIdx}`;
                            const isRewriting = rewritingKey === key;
                            return (
                              <div key={bIdx} className="space-y-1.5">
                                <textarea
                                  rows={2}
                                  value={bullet}
                                  onChange={(e) => updateBullet(expIdx, bIdx, e.target.value)}
                                  placeholder="Describe what you built, led, or improved..."
                                  className={inputClass}
                                />
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    disabled={isRewriting}
                                    onClick={() => void handleAiRewriteBullet(expIdx, bIdx)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#4D70EB] bg-[#4D70EB]/8 hover:bg-[#4D70EB]/15 rounded-md transition-colors disabled:opacity-60"
                                  >
                                    {isRewriting ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="w-3 h-3" />
                                    )}
                                    <span>
                                      {isRewriting ? 'Rewriting...' : '✨ AI Rewrite Bullet'}
                                    </span>
                                  </button>
                                  {exp.bullets.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeBullet(expIdx, bIdx)}
                                      className="text-[11px] text-[#52525B] hover:text-red-600"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* STEP 3: EDUCATION */}
            {activeStep === 'education' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Education & Credentials
                    </h2>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      Include degree title, institution, graduation year, and notable honors.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addEducation}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Education
                  </button>
                </div>

                {draft.education.length === 0 ? (
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] py-6 text-center border border-dashed border-[#E5E7EB] dark:border-[#27272A] rounded-lg">
                    No education entries yet. Click "Add Education" above.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {draft.education.map((edu, idx) => (
                      <div
                        key={edu.id}
                        className="pb-4 border-b border-[#E5E7EB] dark:border-[#27272A] last:border-b-0 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-mono text-[#52525B]">
                            Degree 0{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeEducation(idx)}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            value={edu.degree}
                            onChange={(e) => updateEducation(idx, { degree: e.target.value })}
                            placeholder="Degree (e.g. B.S. Computer Science)"
                            className={`sm:col-span-2 ${inputClass}`}
                          />
                          <input
                            type="text"
                            value={edu.graduationYear}
                            onChange={(e) =>
                              updateEducation(idx, { graduationYear: e.target.value })
                            }
                            placeholder="Year"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={edu.institution}
                            onChange={(e) =>
                              updateEducation(idx, { institution: e.target.value })
                            }
                            placeholder="University / Institution"
                            className={`sm:col-span-2 ${inputClass}`}
                          />
                          <input
                            type="text"
                            value={edu.location || ''}
                            onChange={(e) => updateEducation(idx, { location: e.target.value })}
                            placeholder="Location"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={edu.details || ''}
                            onChange={(e) => updateEducation(idx, { details: e.target.value })}
                            placeholder="Honors, GPA, or relevant coursework (optional)"
                            className={`sm:col-span-3 ${inputClass}`}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 space-y-1.5">
                  <label className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                    Certifications (comma-separated)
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
                    placeholder="AWS Solutions Architect, PMP, Pragmatic Institute..."
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            {/* STEP 4: SKILLS */}
            {activeStep === 'skills' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Skills & ATS Keywords
                  </h2>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                    Group hard skills cleanly so ATS parsers index them without loss.
                  </p>
                </div>

                {liveAts.missingKeywords.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] space-y-2">
                    <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Suggested from Target Job Description
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {liveAts.missingKeywords.map((kw) => (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => handleAddMissingKeyword(kw)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-md"
                        >
                          <Plus className="w-3 h-3 text-[#4D70EB]" />
                          {kw}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(
                  [
                    {
                      key: 'core' as const,
                      label: 'Core Competencies',
                      placeholder: 'Add a skill (e.g. Product Strategy) and press Enter',
                      value: newCoreSkill,
                      setValue: setNewCoreSkill,
                    },
                    {
                      key: 'tools' as const,
                      label: 'Technical Tools & Platforms',
                      placeholder: 'Add a tool (e.g. SQL, Figma, TypeScript)',
                      value: newToolSkill,
                      setValue: setNewToolSkill,
                    },
                    {
                      key: 'domain' as const,
                      label: 'Domain & Industry Expertise',
                      placeholder: 'Add domain (e.g. B2B SaaS, FinTech)',
                      value: newDomainSkill,
                      setValue: setNewDomainSkill,
                    },
                  ] as const
                ).map((group) => (
                  <div key={group.key} className="space-y-2">
                    <label className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {group.label}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={group.value}
                        onChange={(e) => group.setValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addSkillToGroup(group.key, group.value);
                            group.setValue('');
                          }
                        }}
                        placeholder={group.placeholder}
                        className={inputClass}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addSkillToGroup(group.key, group.value);
                          group.setValue('');
                        }}
                        className="px-3 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg shrink-0"
                      >
                        Add
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {draft.skills[group.key].map((skill, idx) => (
                        <span
                          key={`${skill}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA]"
                        >
                          <span>{skill}</span>
                          <button
                            type="button"
                            onClick={() => removeSkillFromGroup(group.key, idx)}
                            aria-label={`Remove ${skill}`}
                            className="text-[#71717A] hover:text-red-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* STEP 5: SUMMARY */}
            {activeStep === 'summary' && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Professional Summary
                    </h2>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      2–3 crisp sentences positioning your years of experience, core specialization, and headline impact.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={polishingSummary}
                    onClick={() => void handlePolishSummary()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#4D70EB] bg-[#4D70EB]/10 hover:bg-[#4D70EB]/15 rounded-md whitespace-nowrap shrink-0"
                  >
                    {polishingSummary ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{polishingSummary ? 'Polishing...' : '✨ AI Polish'}</span>
                  </button>
                </div>

                <textarea
                  rows={6}
                  value={draft.summary}
                  onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                  placeholder="Write a crisp, recruiter-ready summary with zero first-person pronouns..."
                  className={inputClass}
                />

                <div className="flex items-center justify-between text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  <span className="font-mono tabular-nums">
                    {draft.summary.trim() ? draft.summary.trim().split(/\s+/).length : 0} words
                  </span>
                  <span>Recommended: 35–75 words</span>
                </div>
              </div>
            )}

            {/* STEP 6: ATS AUDIT & EXPORT */}
            {activeStep === 'audit' && (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Real-Time ATS Score Audit
                    </h2>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                      Live 5-category evaluation based on your current resume and target job description.
                    </p>
                  </div>
                  <span
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      liveAts.overallScore >= 75
                        ? 'text-[#10B981]'
                        : liveAts.overallScore >= 55
                          ? 'text-amber-600'
                          : 'text-red-600'
                    }`}
                  >
                    {liveAts.overallScore}/100
                  </span>
                </div>

                {/* 5-Category Breakdown */}
                <div className="space-y-3">
                  {liveAts.categories.map((cat) => {
                    const barColor =
                      cat.score >= 75
                        ? 'bg-[#10B981]'
                        : cat.score >= 55
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                    const scoreText =
                      cat.score >= 75
                        ? 'text-[#10B981]'
                        : cat.score >= 55
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400';

                    return (
                      <div
                        key={cat.id}
                        className="p-3.5 rounded-lg bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {cat.label}
                          </span>
                          <span className={`font-mono font-semibold tabular-nums ${scoreText}`}>
                            {cat.score}/100
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#E5E7EB] dark:bg-[#27272A] rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${Math.max(3, cat.score)}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                          {cat.summary}
                        </div>
                        <div className="space-y-1 pt-1">
                          {cat.checks.map((chk) => (
                            <div
                              key={chk.label}
                              className="flex items-center gap-2 text-[11px]"
                            >
                              {chk.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              )}
                              <span
                                className={
                                  chk.passed
                                    ? 'text-[#52525B] dark:text-[#A1A1AA]'
                                    : 'text-[#0A0A0A] dark:text-[#FAFAFA] font-medium'
                                }
                              >
                                {chk.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Deep Persisted AI Master Resume ATS Score */}
                {enableMasterAtsScore && (
                  <div className="p-4 rounded-lg border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Gauge className="w-4 h-4 text-[#4D70EB]" />
                        <span className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          Deep AI Master Resume ATS Audit
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={runningDeepAts}
                        onClick={() => void handleRunDeepMasterAts()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-md"
                      >
                        {runningDeepAts ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {runningDeepAts
                            ? 'Running AI Audit...'
                            : profileRecord?.masterAtsAudit
                              ? 'Recalculate AI Audit'
                              : isSignedIn
                                ? 'Run AI Audit'
                                : 'Sign in for AI Audit'}
                        </span>
                      </button>
                    </div>

                    {profileRecord?.masterAtsAudit ? (
                      <div className="space-y-2 text-xs pt-2 border-t border-[#E5E7EB] dark:border-[#27272A]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#10B981]">
                            Saved AI Score: {profileRecord.masterAtsAudit.overallScore}/100 ·{' '}
                            {profileRecord.masterAtsAudit.readinessLabel}
                          </span>
                        </div>
                        <p className="text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                          {profileRecord.masterAtsAudit.summaryFeedback}
                        </p>
                        {profileRecord.masterAtsAudit.improvements.length > 0 && (
                          <ul className="list-disc pl-4 space-y-1 text-[#0A0A0A] dark:text-[#FAFAFA]">
                            {profileRecord.masterAtsAudit.improvements.slice(0, 3).map((imp, i) => (
                              <li key={i}>{imp}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        Run a persisted AI audit to store your official Master Resume ATS score and detailed strengths & improvements in your account.
                      </p>
                    )}
                  </div>
                )}

                {/* Export Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowExportModal(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print / Export PDF
                  </button>
                  {isSignedIn && (
                    <button
                      type="button"
                      disabled={exportingServer !== null}
                      onClick={() => void handleServerExport('docx')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportingServer === 'docx' ? 'Exporting...' : 'DOCX'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step Pagination Footer */}
          <div className="px-5 py-3 border-t border-[#E5E7EB] dark:border-[#27272A] flex items-center justify-between gap-3 bg-[#FAFAFA]/70 dark:bg-[#09090B]/50">
            <button
              type="button"
              disabled={currentStepIndex === 0}
              onClick={() => setActiveStep(STEPS[currentStepIndex - 1].id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            <span className="text-[11px] font-mono text-[#52525B] dark:text-[#A1A1AA]">
              Step {currentStepIndex + 1} of {STEPS.length}
            </span>
            <button
              type="button"
              disabled={currentStepIndex === STEPS.length - 1}
              onClick={() => setActiveStep(STEPS[currentStepIndex + 1].id)}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-40 rounded-md"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* RIGHT PANEL: LIVE A4 DOCUMENT CANVAS */}
        <section className="lg:col-span-7 flex flex-col bg-[#F4F4F5] dark:bg-[#18181B] print-canvas-wrapper">
          {/* Paper Canvas Top Toolbar */}
          <div className="no-print px-4 sm:px-6 py-3 bg-white dark:bg-[#111113] border-b border-[#E5E7EB] dark:border-[#27272A] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* 10-Template Picker Trigger & Prev/Next */}
              <div className="min-w-0">
                <ResumeTemplatePicker
                  value={template}
                  onChange={onTemplateChange}
                />
              </div>

              {/* Dark/Light Mode + Export Modal Trigger */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  title={darkMode ? 'Switch to Light UI' : 'Switch to Dark UI'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-md whitespace-nowrap shrink-0"
                >
                  {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>
            </div>

            {/* 1-Click Category-Aware Template Quick Strip */}
            <ResumeTemplatePickerStrip
              value={template}
              onChange={onTemplateChange}
            />

            {/* Inline Photo Attachment & Europass Photo Toggle Bar */}
            <InlineTemplatePhotoBar
              spec={activeTemplateSpec}
              photoDataUrl={draft.photoDataUrl}
              showEuropassPhoto={Boolean(draft.showEuropassPhoto)}
              onPhotoChange={(nextPhoto) => {
                setDraft((prev) => ({ ...prev, photoDataUrl: nextPhoto }));
                onToast(
                  nextPhoto ? 'Photo attached to your resume preview.' : 'Photo removed from resume.',
                  'success'
                );
              }}
              onToggleEuropassPhoto={(show) =>
                setDraft((prev) => ({ ...prev, showEuropassPhoto: show }))
              }
              onError={(msg) => onToast(msg, 'error')}
            />
          </div>

          {/* Live A4 Paper Preview Area */}
          <div className="flex-1 p-4 sm:p-8 overflow-y-auto print-canvas-wrapper">
            <ResumeDocumentPreview
              resume={previewResumeContent}
              template={template}
              paperSheet
              highlightKeywords={
                highlightKeywordsOnPaper ? liveAts.matchedKeywords : []
              }
            />
          </div>
        </section>
      </div>

      {/* CLEAN PRINT / PDF EXPORT MODAL */}
      {showExportModal && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setShowExportModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl shadow-xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#4D70EB]/10 flex items-center justify-center">
                  <FileText className="w-4 h-4 text-[#4D70EB]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Export ATS-Ready Resume
                  </h3>
                  <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                    Single-column vector text · Zero hidden tables
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                aria-label="Close export modal"
                className="p-1 text-[#52525B] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-lg bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A1A1AA]">Document Name</span>
                <span className="font-mono font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {[draft.firstName, draft.lastName].filter(Boolean).join('_') || 'Resume'}_ATS.pdf
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A1A1AA]">Active Template</span>
                <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {getResumeTemplate(template).name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A1A1AA]">Live ATS Score</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    liveAts.overallScore >= 75 ? 'text-[#10B981]' : 'text-amber-600'
                  }`}
                >
                  {liveAts.overallScore}/100 ({liveAts.statusLabel})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B] dark:text-[#A1A1AA]">Word Count</span>
                <span className="font-mono tabular-nums text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {liveAts.wordCount} words
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {isSignedIn ? (
                <>
                  <button
                    type="button"
                    disabled={exportingServer !== null}
                    onClick={() => void handleServerExport('pdf')}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    {exportingServer === 'pdf'
                      ? 'Generating Aligned PDF...'
                      : 'Download ATS PDF (Exact Alignment)'}
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={exportingServer !== null}
                      onClick={() => void handleServerExport('docx')}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportingServer === 'docx' ? 'Exporting...' : 'Download DOCX'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportModal(false);
                        setTimeout(() => window.print(), 120);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-lg"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Browser Print
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowExportModal(false);
                    setTimeout(() => window.print(), 120);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Print / Save as PDF (Exact Template)
                </button>
              )}

              <div className="flex items-center gap-2 text-[11px] text-[#52525B] dark:text-[#A1A1AA] pt-1">
                <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>
                  Matches your active{' '}
                  <strong className="text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {getResumeTemplate(template).name}
                  </strong>{' '}
                  template with flush-right dates and clean multi-page pagination.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
