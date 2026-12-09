import React, { useState } from 'react';
import { Copy, Download, Eye, FileText, Mail } from 'lucide-react';
import type { JobRecord } from '../types/career.ts';
import type { WorkspaceTab } from './JobWorkspaceModal.tsx';
import { downloadAuthenticatedFile } from '../lib/api.ts';

interface DocumentsLibraryViewProps {
  mode: 'resumes' | 'cover_letters';
  jobs: JobRecord[];
  onOpenWorkspace: (job: JobRecord, tab: WorkspaceTab) => void;
  onNavigateAddJob: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function DocumentsLibraryView({
  mode,
  jobs,
  onOpenWorkspace,
  onNavigateAddJob,
  onToast,
}: DocumentsLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const filtered = jobs.filter((j) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      j.company.toLowerCase().includes(q) ||
      j.jobTitle.toLowerCase().includes(q) ||
      j.jobCategory.toLowerCase().includes(q)
    );
  });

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

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Cover letter copied to clipboard.', 'success');
    } catch {
      onToast('Could not copy text.', 'error');
    }
  };

  const isResumes = mode === 'resumes';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#18181B]">
            {isResumes ? 'Tailored Resumes Library' : 'Personalized Cover Letters'}
          </h1>
          <p className="mt-1 text-sm text-[#52525B]">
            {isResumes
              ? 'Every analyzed job receives an independent Modern Corporate CV tailored cleanly from your Master Career Profile.'
              : 'Role-specific cover letters connecting your verified experience directly to each hiring brief.'}
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search company, role, or category..."
          className="w-full sm:w-72 px-3.5 py-2 text-sm bg-white border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
          {isResumes ? (
            <FileText className="w-8 h-8 mx-auto text-[#A1A1AA]" />
          ) : (
            <Mail className="w-8 h-8 mx-auto text-[#A1A1AA]" />
          )}
          <div className="text-base font-semibold text-[#18181B]">
            {jobs.length === 0
              ? isResumes
                ? 'No tailored resumes generated yet'
                : 'No cover letters generated yet'
              : 'No documents match your search'}
          </div>
          <p className="text-sm text-[#52525B] max-w-md mx-auto">
            Paste any job link or description to generate an independent tailored CV, estimated ATS audit, and cover letter.
          </p>
          {jobs.length === 0 && (
            <button
              type="button"
              onClick={onNavigateAddJob}
              className="mt-2 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
            >
              Analyze Your First Job
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
          {filtered.map((job) => {
            const resume = job.latestResume;
            const letter = job.coverLetter;
            const versionCount = job.resumes?.length || (resume ? 1 : 0);

            if (isResumes && !resume) return null;
            if (!isResumes && !letter) return null;

            return (
              <div
                key={job.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAFA]/70 transition-colors"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="text-xs text-[#52525B] flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#18181B]">{job.company}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.jobCategory}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </span>
                    {isResumes && resume && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {versionCount} {versionCount === 1 ? 'version' : 'versions'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            resume.atsScore >= 75
                              ? 'text-[#10B981]'
                              : resume.atsScore >= 55
                                ? 'text-[#B45309]'
                                : 'text-[#B91C1C]'
                          }`}
                        >
                          Est. ATS {resume.atsScore}/100
                        </span>
                      </>
                    )}
                  </div>

                  <div className="text-base font-semibold text-[#18181B]">{job.jobTitle}</div>

                  {isResumes && resume ? (
                    <>
                      <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                        {resume.whatChanged}
                      </p>
                      <div className="text-[11px] font-mono text-[#78716C] truncate">
                        {resume.fileBaseName}.pdf
                      </div>
                    </>
                  ) : (
                    letter && (
                      <>
                        <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                          {letter.paragraphs[0]}
                        </p>
                        <div className="text-[11px] font-mono text-[#78716C] truncate">
                          {letter.fileBaseName}.pdf
                        </div>
                      </>
                    )
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenWorkspace(job, isResumes ? 'resume' : 'cover_letter')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {isResumes ? 'Inspect & Versions' : 'View & Edit'}
                  </button>

                  {!isResumes && letter && (
                    <button
                      type="button"
                      onClick={() => handleCopy(letter.fullText)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      isResumes && resume
                        ? handleDownload(
                            `/api/resumes/${resume.id}/export/docx`,
                            `${resume.fileBaseName}.docx`,
                            `r-docx-${resume.id}`
                          )
                        : letter &&
                          handleDownload(
                            `/api/cover-letters/${letter.id}/export/docx`,
                            `${letter.fileBaseName}.docx`,
                            `l-docx-${letter.id}`
                          )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    DOCX
                  </button>

                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      isResumes && resume
                        ? handleDownload(
                            `/api/resumes/${resume.id}/export/pdf`,
                            `${resume.fileBaseName}.pdf`,
                            `r-pdf-${resume.id}`
                          )
                        : letter &&
                          handleDownload(
                            `/api/cover-letters/${letter.id}/export/pdf`,
                            `${letter.fileBaseName}.pdf`,
                            `l-pdf-${letter.id}`
                          )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
