import React, { useMemo, useState } from 'react';
import { Briefcase, ExternalLink, Search, Trash2 } from 'lucide-react';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type DashboardStats,
  type JobRecord,
} from '../types/career.ts';
import type { WorkspaceTab } from './JobWorkspaceModal.tsx';
import { apiRequest } from '../lib/api.ts';

interface JobTrackerViewProps {
  jobs: JobRecord[];
  onOpenWorkspace: (job: JobRecord, tab?: WorkspaceTab) => void;
  onJobUpdated: (job: JobRecord, stats?: DashboardStats) => void;
  onJobDeleted: (jobId: number, stats: DashboardStats) => void;
  onNavigateAddJob: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

type SortKey = 'newest' | 'ats_desc' | 'company_asc' | 'status';

export function JobTrackerView({
  jobs,
  onOpenWorkspace,
  onJobUpdated,
  onJobDeleted,
  onNavigateAddJob,
  onToast,
}: JobTrackerViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [busyJobId, setBusyJobId] = useState<number | null>(null);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = jobs.filter((job) => {
      if (statusFilter !== 'ALL' && job.status !== statusFilter) return false;
      if (!q) return true;
      return (
        job.company.toLowerCase().includes(q) ||
        job.jobTitle.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        job.jobCategory.toLowerCase().includes(q) ||
        (job.notes || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'ats_desc') return (b.atsScore ?? -1) - (a.atsScore ?? -1);
      if (sortBy === 'company_asc') return a.company.localeCompare(b.company);
      if (sortBy === 'status') {
        return APPLICATION_STATUSES.indexOf(a.status) - APPLICATION_STATUSES.indexOf(b.status);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [jobs, search, statusFilter, sortBy]);

  const handleQuickStatusChange = async (job: JobRecord, nextStatus: ApplicationStatus) => {
    setBusyJobId(job.id);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const res = await apiRequest<{ job: JobRecord; stats: DashboardStats }>(`/api/jobs/${job.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          appliedDate: nextStatus === 'Applied' && !job.appliedDate ? today : job.appliedDate,
        },
      });
      onJobUpdated(res.job, res.stats);
      onToast(`Updated ${job.company} to "${nextStatus}".`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Status update failed.', 'error');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDelete = async (job: JobRecord) => {
    setBusyJobId(job.id);
    try {
      const res = await apiRequest<{ deleted: boolean; stats: DashboardStats }>(
        `/api/jobs/${job.id}`,
        { method: 'DELETE' }
      );
      onJobDeleted(job.id, res.stats);
      onToast(`Removed ${job.jobTitle} at ${job.company}.`, 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not remove job.', 'error');
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#18181B]">Job Applications Tracker</h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Monitor every analyzed opportunity, tailored resume, estimated ATS match, follow-up date, and interview stage.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateAddJob}
          className="px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
        >
          Add New Job
        </button>
      </div>

      {/* Controls */}
      <div className="bg-white border border-[#E5E7EB] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, role, location, or notes..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ApplicationStatus)}
            className="px-3 py-2 text-xs font-medium bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
          >
            <option value="ALL">All Statuses ({jobs.length})</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s} ({jobs.filter((j) => j.status === s).length})
              </option>
            ))}
          </select>

          <select
            aria-label="Sort jobs"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="px-3 py-2 text-xs font-medium bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
          >
            <option value="newest">Sort: Date Added (Newest)</option>
            <option value="ats_desc">Sort: Estimated ATS Score (High to Low)</option>
            <option value="company_asc">Sort: Company (A–Z)</option>
            <option value="status">Sort: Pipeline Stage</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {filteredJobs.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
          <Briefcase className="w-8 h-8 mx-auto text-[#A1A1AA]" />
          <div className="text-base font-semibold text-[#18181B]">
            {jobs.length === 0 ? 'No job applications tracked yet' : 'No matching applications'}
          </div>
          <p className="text-sm text-[#52525B] max-w-md mx-auto">
            {jobs.length === 0
              ? 'Paste your first job URL or job description to analyze requirements and create an independent tailored CV.'
              : 'Try adjusting your search query or status filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E5E7EB] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[11px] font-semibold text-[#52525B] uppercase tracking-wider">
                <th className="py-3 px-4">Company & Role</th>
                <th className="py-3 px-3">Date Added</th>
                <th className="py-3 px-3 text-right">Est. ATS</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Applied / Follow-Up</th>
                <th className="py-3 px-3">Interview</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-sm">
              {filteredJobs.map((job) => {
                const scoreColor =
                  (job.atsScore ?? 0) >= 75
                    ? 'text-[#10B981]'
                    : (job.atsScore ?? 0) >= 55
                      ? 'text-[#B45309]'
                      : 'text-[#B91C1C]';

                const safeUrl = job.jobUrl && /^https?:\/\//i.test(job.jobUrl) ? job.jobUrl : null;

                return (
                  <tr key={job.id} className="hover:bg-[#FAFAFA]/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenWorkspace(job, 'resume')}
                        className="text-left group"
                      >
                        <div className="font-semibold text-[#18181B] group-hover:text-[#4D70EB] transition-colors">
                          {job.jobTitle}
                        </div>
                        <div className="text-xs text-[#52525B] mt-0.5 flex items-center gap-1.5">
                          <span>{job.company}</span>
                          <span aria-hidden="true">·</span>
                          <span>{job.location}</span>
                          <span aria-hidden="true">·</span>
                          <span>{job.workMode}</span>
                        </div>
                      </button>
                    </td>

                    <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-[#52525B] whitespace-nowrap">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </td>

                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      <span className={`font-mono font-semibold tabular-nums text-xs ${scoreColor}`}>
                        {job.atsScore !== null ? `${job.atsScore}/100` : '—'}
                      </span>
                    </td>

                    <td className="py-3.5 px-3">
                      <select
                        disabled={busyJobId === job.id}
                        value={job.status}
                        onChange={(e) =>
                          handleQuickStatusChange(job, e.target.value as ApplicationStatus)
                        }
                        className="px-2.5 py-1.5 text-xs font-medium bg-[#FAFAFA] border border-[#E5E7EB] rounded-md text-[#18181B] focus:outline-none focus:border-[#4D70EB]"
                      >
                        {APPLICATION_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-[#52525B] whitespace-nowrap">
                      <div>A: {job.appliedDate || '—'}</div>
                      <div className="text-[11px] text-[#78716C]">F: {job.followUpDate || '—'}</div>
                    </td>

                    <td className="py-3.5 px-3 text-xs text-[#52525B]">
                      {job.interviewStatus || '—'}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenWorkspace(job, 'resume')}
                          className="px-2.5 py-1.5 text-xs font-medium text-[#18181B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                        >
                          CV
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenWorkspace(job, 'assistant')}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
                        >
                          Apply
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${job.company} job link`}
                            className="p-1.5 text-[#52525B] hover:text-[#18181B]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={busyJobId === job.id}
                          onClick={() => handleDelete(job)}
                          aria-label={`Remove ${job.company}`}
                          className="p-1.5 text-[#78716C] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
