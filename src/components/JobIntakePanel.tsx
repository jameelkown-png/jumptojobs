import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  ScanText,
  UploadCloud,
  X,
} from 'lucide-react';
import type { DashboardStats, JobRecord } from '../types/career.ts';
import { apiRequest } from '../lib/api.ts';

interface JobIntakePanelProps {
  compact?: boolean;
  profileEmpty?: boolean;
  onGoToMasterResume?: () => void;
  onUpgradeRequired?: (reason: string) => void;
  onJobCreated: (job: JobRecord, stats: DashboardStats) => void;
  onOpenExistingJob: (jobId: number) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

type IntakeMode = 'text' | 'upload';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.docx', '.txt'];
const ACCEPT_ATTR =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf,.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,.gif';

const PIPELINE_STEPS = [
  'Extracting job posting content',
  'Analyzing role requirements & ATS keywords',
  'Tailoring independent CV from Master Profile',
  'Computing estimated ATS compatibility & gaps',
  'Drafting personalized cover letter',
];

function looksLikeSingleUrl(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.includes('\n') || trimmed.includes(' ')) return false;
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif')
  );
}

function validateSelectedFile(file: File): string | null {
  if (file.size === 0) {
    return 'The selected file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'This file is larger than 15 MB. Please choose a smaller image or document.';
  }
  const lower = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  const hasValidMime =
    file.type.startsWith('image/') ||
    file.type === 'application/pdf' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    file.type === 'text/plain';

  if (!hasValidExt && !hasValidMime) {
    return 'Unsupported file format. Please upload a hiring poster image (PNG, JPG, WEBP) or document (PDF, DOCX, TXT).';
  }
  return null;
}

export function JobIntakePanel({
  compact = false,
  profileEmpty = false,
  onGoToMasterResume,
  onUpgradeRequired,
  onJobCreated,
  onOpenExistingJob,
  onToast,
}: JobIntakePanelProps) {
  const [intakeMode, setIntakeMode] = useState<IntakeMode>('text');
  const [inputValue, setInputValue] = useState('');
  const [linkedUrl, setLinkedUrl] = useState<string | null>(null);
  const [pastedJd, setPastedJd] = useState('');
  const [focusNotes, setFocusNotes] = useState('');
  const [needsManualPaste, setNeedsManualPaste] = useState(false);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);
  const [extractedSourceLabel, setExtractedSourceLabel] = useState<string | null>(null);

  // Poster / File Upload State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extractedCacheRef = useRef<{ file: File; text: string } | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [extractingOnly, setExtractingOnly] = useState(false);

  const [duplicateInfo, setDuplicateInfo] = useState<{
    id: number;
    company: string;
    jobTitle: string;
  } | null>(null);
  const [processingStep, setProcessingStep] = useState<number>(-1);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isWorking = processingStep >= 0 || extractingOnly;

  // Create & clean up object URL for uploaded poster image preview
  useEffect(() => {
    if (selectedFile && isImageFile(selectedFile)) {
      const objectUrl = URL.createObjectURL(selectedFile);
      setImagePreviewUrl(objectUrl);
      return () => {
        URL.revokeObjectURL(objectUrl);
      };
    }
    setImagePreviewUrl(null);
    return undefined;
  }, [selectedFile]);

  const handleSelectFile = (file: File | null | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setDuplicateInfo(null);
    const validationErr = validateSelectedFile(file);
    if (validationErr) {
      setErrorMessage(validationErr);
      return;
    }
    setSelectedFile(file);
    setIntakeMode('upload');
    setNeedsManualPaste(false);
    setBlockedReason(null);
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setErrorMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePasteEvent = (e: React.ClipboardEvent) => {
    if (isWorking) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          e.preventDefault();
          const ext = pastedFile.type.split('/')[1] || 'png';
          const namedFile = new File(
            [pastedFile],
            pastedFile.name && pastedFile.name !== 'image.png'
              ? pastedFile.name
              : `hiring-poster-${Date.now()}.${ext}`,
            { type: pastedFile.type }
          );
          handleSelectFile(namedFile);
          onToast('Hiring poster image pasted and ready to analyze.', 'success');
          return;
        }
      }
    }
  };

  const extractTextFromUploadedFile = async (file: File): Promise<string> => {
    if (extractedCacheRef.current && extractedCacheRef.current.file === file) {
      return extractedCacheRef.current.text;
    }
    const formData = new FormData();
    formData.append('file', file);
    const extracted = await apiRequest<{
      ok: boolean;
      fileName: string;
      fileKind: 'image' | 'pdf' | 'docx' | 'txt';
      extractedText: string;
    }>('/api/jobs/extract-file', {
      method: 'POST',
      formData,
    });
    extractedCacheRef.current = { file, text: extracted.extractedText };
    return extracted.extractedText;
  };

  const handleExtractForReview = async () => {
    if (!selectedFile || isWorking) return;
    setErrorMessage(null);
    setDuplicateInfo(null);
    setExtractingOnly(true);
    try {
      const text = await extractTextFromUploadedFile(selectedFile);
      setInputValue(text);
      setExtractedSourceLabel(selectedFile.name);
      setIntakeMode('text');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onToast(`Extracted job details from ${selectedFile.name}. Review or click Analyze.`, 'success');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to extract job details from this file.'
      );
    } finally {
      setExtractingOnly(false);
    }
  };

  const runProcessingPipeline = async (
    rawDescription: string,
    jobUrl: string | null,
    allowDuplicate = false
  ) => {
    setErrorMessage(null);
    setDuplicateInfo(null);
    setProcessingStep(1);

    const stepTimer1 = setTimeout(() => setProcessingStep((s) => (s >= 1 ? 2 : s)), 2600);
    const stepTimer2 = setTimeout(() => setProcessingStep((s) => (s >= 2 ? 3 : s)), 6000);
    const stepTimer3 = setTimeout(() => setProcessingStep((s) => (s >= 3 ? 4 : s)), 9500);

    try {
      const result = await apiRequest<{ job: JobRecord; stats: DashboardStats }>(
        '/api/jobs/process',
        {
          method: 'POST',
          body: {
            jobUrl,
            rawDescription,
            allowDuplicate,
            focusNotes: focusNotes.trim() || null,
          },
        }
      );

      setInputValue('');
      setLinkedUrl(null);
      setPastedJd('');
      setFocusNotes('');
      setNeedsManualPaste(false);
      setBlockedReason(null);
      setExtractedSourceLabel(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setDuplicateInfo(null);
      onToast(
        `Created independent tailored CV and cover letter for ${result.job.company}.`,
        'success'
      );
      onJobCreated(result.job, result.stats);
    } catch (err: unknown) {
      const apiErr = err as Error & {
        status?: number;
        payload?: {
          duplicate?: boolean;
          existingJob?: { id: number; company: string; jobTitle: string };
        };
      };
      if (apiErr.status === 409 && apiErr.payload?.duplicate && apiErr.payload.existingJob) {
        setDuplicateInfo(apiErr.payload.existingJob);
        setErrorMessage(apiErr.message);
      } else if (apiErr.status === 402) {
        setErrorMessage(apiErr.message);
        onUpgradeRequired?.(apiErr.message);
      } else {
        setErrorMessage(apiErr.message || 'Could not process this job posting.');
      }
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      clearTimeout(stepTimer3);
      setProcessingStep(-1);
    }
  };

  const handleSubmit = async (e: React.FormEvent, allowDuplicate = false) => {
    e.preventDefault();
    if (isWorking) return;
    setErrorMessage(null);

    if (profileEmpty) {
      setErrorMessage(
        'Please upload your CV or add your background on the Master Resume page before analyzing a job.'
      );
      return;
    }

    // Mode 1: Uploaded hiring poster image or job file (PDF / DOCX / TXT)
    if (intakeMode === 'upload') {
      if (!selectedFile) {
        setErrorMessage(
          'Please drop or choose a hiring poster image (PNG, JPG, WEBP) or job file (PDF, DOCX, TXT).'
        );
        return;
      }
      setProcessingStep(0);
      setDuplicateInfo(null);
      try {
        const extractedText = await extractTextFromUploadedFile(selectedFile);
        // Save extracted text in case a duplicate warning occurs and user clicks "Create Separate Run Anyway"
        setInputValue(extractedText);
        setExtractedSourceLabel(selectedFile.name);
        await runProcessingPipeline(extractedText, null, allowDuplicate);
      } catch (err: unknown) {
        setProcessingStep(-1);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to extract job details from the uploaded file.'
        );
      }
      return;
    }

    if (needsManualPaste) {
      if (pastedJd.trim().length < 40) {
        setErrorMessage('Please paste the full job description (at least 40 characters).');
        return;
      }
      await runProcessingPipeline(pastedJd.trim(), linkedUrl, allowDuplicate);
      return;
    }

    const trimmed = inputValue.trim();
    if (!trimmed) {
      setErrorMessage(
        'Paste a job URL, paste a job description, or switch to Upload Poster / File.'
      );
      return;
    }

    if (looksLikeSingleUrl(trimmed)) {
      setProcessingStep(0);
      setBlockedReason(null);
      setDuplicateInfo(null);
      try {
        const extracted = await apiRequest<{
          ok: boolean;
          normalizedUrl: string;
          extractedText?: string;
          reason?: string;
          duplicateJob?: { id: number; company: string; jobTitle: string } | null;
        }>('/api/jobs/extract-url', {
          method: 'POST',
          body: { url: trimmed },
        });

        if (extracted.duplicateJob && !allowDuplicate) {
          setDuplicateInfo(extracted.duplicateJob);
          setLinkedUrl(trimmed);
          if (extracted.ok && extracted.extractedText) {
            setPastedJd(extracted.extractedText);
            setNeedsManualPaste(true);
          }
          setErrorMessage(
            `This job link matches "${extracted.duplicateJob.jobTitle}" at ${extracted.duplicateJob.company}.`
          );
          setProcessingStep(-1);
          return;
        }

        if (!extracted.ok || !extracted.extractedText) {
          setLinkedUrl(trimmed);
          setNeedsManualPaste(true);
          setBlockedReason(
            extracted.reason ||
              'This job site blocked automated retrieval. Please paste the job description text below or upload a screenshot/poster so we tailor accurately without guessing.'
          );
          setProcessingStep(-1);
          return;
        }

        await runProcessingPipeline(extracted.extractedText, trimmed, allowDuplicate);
      } catch (err: unknown) {
        setProcessingStep(-1);
        setErrorMessage(err instanceof Error ? err.message : 'Unable to read that URL.');
      }
    } else {
      if (trimmed.length < 40) {
        setErrorMessage(
          'Please enter a valid https:// job URL or paste a complete job description (at least 40 characters).'
        );
        return;
      }
      await runProcessingPipeline(trimmed, null, allowDuplicate);
    }
  };

  return (
    <div
      onPaste={handlePasteEvent}
      className="bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h2
            className={`${compact ? 'text-xl' : 'text-2xl'} font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]`}
          >
            Add a Job Posting to Tailor
          </h2>
          <p className="mt-1 text-sm text-[#52525B] dark:text-[#A1A1AA]">
            Paste a job URL or description, or upload a hiring poster image (PNG, JPG, WEBP) or job file (PDF, DOCX, TXT).
          </p>
        </div>

        {/* Mode Switcher: Paste URL/Text vs Upload Poster/File */}
        <div
          role="tablist"
          aria-label="Job input method"
          className="inline-flex items-center p-1 bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg self-start shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={intakeMode === 'text'}
            disabled={isWorking}
            onClick={() => {
              setIntakeMode('text');
              setErrorMessage(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              intakeMode === 'text'
                ? 'bg-white dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] font-semibold shadow-xs'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>URL or Text</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={intakeMode === 'upload'}
            disabled={isWorking}
            onClick={() => {
              setIntakeMode('upload');
              setNeedsManualPaste(false);
              setErrorMessage(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              intakeMode === 'upload'
                ? 'bg-white dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] font-semibold shadow-xs'
                : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Upload Poster / File</span>
          </button>
        </div>
      </div>

      {profileEmpty && (
        <div className="mt-4 p-4 bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
            <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <span>
              <strong className="text-[#0A0A0A] dark:text-[#FAFAFA]">
                Complete your Master Resume first.
              </strong>{' '}
              Upload your latest CV or enter your work history so every tailored resume is grounded in your real profile.
            </span>
          </div>
          {onGoToMasterResume && (
            <button
              type="button"
              onClick={onGoToMasterResume}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap shrink-0"
            >
              Set Up Master Resume
            </button>
          )}
        </div>
      )}

      <form onSubmit={(e) => handleSubmit(e, false)} className="mt-5 space-y-4">
        {intakeMode === 'upload' ? (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              disabled={isWorking}
              onChange={(e) => {
                handleSelectFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />

            {!selectedFile ? (
              <div
                role="button"
                tabIndex={0}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isWorking) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (!isWorking) handleSelectFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => {
                  if (!isWorking) fileInputRef.current?.click();
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isWorking) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border border-dashed p-7 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-[#4D70EB] bg-[#4D70EB]/5'
                    : 'border-[#D1D5DB] dark:border-[#3F3F46] bg-[#FAFAFA] dark:bg-[#18181B]/60 hover:border-[#4D70EB]'
                }`}
              >
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-11 h-11 rounded-lg bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] flex items-center justify-center mx-auto">
                    <UploadCloud className="w-5 h-5 text-[#4D70EB]" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Drop a job hiring poster image or job description file here
                    </div>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                      Supports PNG, JPG, WEBP hiring posters/screenshots, or PDF, DOCX, and TXT files (max 15 MB). You can also paste a copied screenshot with Ctrl+V / Cmd+V.
                    </p>
                  </div>
                  <div className="pt-1">
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-md">
                      Choose Image or File
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {imagePreviewUrl ? (
                      <div className="w-16 h-16 rounded-lg border border-[#E5E7EB] dark:border-[#27272A] bg-white overflow-hidden shrink-0 flex items-center justify-center">
                        <img
                          src={imagePreviewUrl}
                          alt="Uploaded hiring poster preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-12 h-12 rounded-lg border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-[#4D70EB]" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                        {selectedFile.name}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1">
                          {imagePreviewUrl ? (
                            <ImageIcon className="w-3.5 h-3.5 text-[#4D70EB]" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#4D70EB]" />
                          )}
                          {imagePreviewUrl ? 'Hiring Poster Image' : 'Job Description File'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatFileSize(selectedFile.size)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={() => void handleExtractForReview()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {extractingOnly ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D70EB]" />
                          Extracting...
                        </>
                      ) : (
                        <>
                          <ScanText className="w-3.5 h-3.5 text-[#4D70EB]" />
                          Extract & Review Text
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md whitespace-nowrap shrink-0"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={handleClearFile}
                      aria-label="Remove uploaded file"
                      className="p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#B91C1C] rounded-md"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {imagePreviewUrl && (
                  <div className="rounded-lg border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] p-2 flex justify-center">
                    <img
                      src={imagePreviewUrl}
                      alt="Full hiring poster preview"
                      className="max-h-64 w-auto object-contain rounded"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : !needsManualPaste ? (
          <div className="space-y-2.5">
            {extractedSourceLabel && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#10B981]/8 border border-[#10B981]/25 text-xs">
                <div className="flex items-center gap-2 text-[#0A0A0A] dark:text-[#FAFAFA] min-w-0">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                  <span className="truncate">
                    Extracted from <strong className="font-semibold">{extractedSourceLabel}</strong> — edit if needed, then click Analyze.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setExtractedSourceLabel(null)}
                  aria-label="Dismiss extracted banner"
                  className="text-[#52525B] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <textarea
              rows={compact ? 3 : 5}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              disabled={isWorking}
              placeholder="Paste a job link (https://...), paste the full job description, or press Ctrl+V / Cmd+V to paste a hiring poster screenshot..."
              className="w-full px-4 py-3 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#78716C] focus:outline-none focus:border-[#4D70EB] transition-colors resize-y"
            />
          </div>
        ) : (
          <div className="space-y-4">
            {blockedReason && (
              <div className="p-4 bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs leading-relaxed">
                  <div className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    Automatic page fetch unavailable — paste job description or upload a screenshot
                  </div>
                  <p className="text-[#52525B] dark:text-[#A1A1AA]">{blockedReason}</p>
                  {linkedUrl && (
                    <div className="flex items-center gap-1.5 text-[#4D70EB] font-mono pt-1 break-all">
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{linkedUrl}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Job Description Text
                </label>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setIntakeMode('upload');
                      setNeedsManualPaste(false);
                    }}
                    className="text-[#4D70EB] font-medium hover:underline"
                  >
                    Upload screenshot instead
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNeedsManualPaste(false);
                      setBlockedReason(null);
                      setLinkedUrl(null);
                      setPastedJd('');
                    }}
                    className="text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] underline"
                  >
                    Start over
                  </button>
                </div>
              </div>
              <textarea
                rows={7}
                value={pastedJd}
                onChange={(e) => setPastedJd(e.target.value)}
                disabled={isWorking}
                placeholder="Copy the role title, company, responsibilities, and requirements from the job page and paste them here..."
                className="w-full px-4 py-3 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB]"
              />
            </div>
          </div>
        )}

        {/* Optional Tailoring Focus (available in both URL/Text and Upload Poster/File modes) */}
        {!compact && !needsManualPaste && (
          <div>
            <label className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
              Optional Tailoring Focus (e.g., Emphasize B2B sales pipeline, client retention, or operations leadership)
            </label>
            <input
              type="text"
              value={focusNotes}
              onChange={(e) => setFocusNotes(e.target.value)}
              disabled={isWorking}
              placeholder="Leave blank to let the agent prioritize automatically based on the job posting"
              className="w-full px-3.5 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
        )}

        {/* Duplicate Warning */}
        {duplicateInfo && (
          <div className="p-4 bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#0A0A0A] dark:text-[#FAFAFA]">
              <span className="font-semibold">Duplicate role detected:</span> {duplicateInfo.jobTitle} at{' '}
              {duplicateInfo.company} is already in your tracker.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenExistingJob(duplicateInfo.id)}
                className="px-3 py-1.5 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] rounded-md whitespace-nowrap"
              >
                Open Existing Workspace
              </button>
              <button
                type="button"
                onClick={(e) => handleSubmit(e, true)}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
              >
                Create Separate Run Anyway
              </button>
            </div>
          </div>
        )}

        {/* Error notice */}
        {errorMessage && !duplicateInfo && (
          <div className="text-xs text-[#B91C1C] dark:text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Active multi-step workflow progress */}
        {processingStep >= 0 && (
          <div className="p-4 bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg space-y-2.5">
            <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Running Independent Tailoring Workflow
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {PIPELINE_STEPS.map((label, idx) => {
                const done = idx < processingStep;
                const current = idx === processingStep;
                return (
                  <div
                    key={label}
                    className={`text-xs flex items-start gap-2 ${
                      done
                        ? 'text-[#10B981]'
                        : current
                          ? 'text-[#0A0A0A] dark:text-[#FAFAFA] font-medium'
                          : 'text-[#A1A1AA]'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : current ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 mt-0.5 animate-spin text-[#4D70EB]" />
                    ) : (
                      <span className="w-3.5 h-3.5 shrink-0 font-mono text-[11px]">{idx + 1}.</span>
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
            Master Resume is never overwritten · Every job generates an independent CV & Cover Letter
          </div>
          <button
            type="submit"
            disabled={isWorking}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {processingStep >= 0 ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing & Tailoring...
              </>
            ) : (
              <>
                Analyze & Tailor New CV
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
