import React, { useState } from 'react';
import { BookOpen, CheckSquare, Loader2, RefreshCw, Square } from 'lucide-react';
import type { InterviewPrepRecord, JobRecord } from '../types/career.ts';
import { apiRequest } from '../lib/api.ts';

interface InterviewPrepViewProps {
  jobs: JobRecord[];
  onJobUpdated: (job: JobRecord) => void;
  onNavigateAddJob: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function InterviewPrepView({
  jobs,
  onJobUpdated,
  onNavigateAddJob,
  onToast,
}: InterviewPrepViewProps) {
  const [selectedJobId, setSelectedJobId] = useState<number>(jobs[0]?.id || 0);
  const [generating, setGenerating] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const activeJob = jobs.find((j) => j.id === selectedJobId) || jobs[0];

  const handleGenerate = async () => {
    if (!activeJob) return;
    setGenerating(true);
    try {
      const saved = await apiRequest<InterviewPrepRecord>(
        `/api/jobs/${activeJob.id}/interview-prep/generate`,
        { method: 'POST' }
      );
      onJobUpdated({ ...activeJob, interviewPrep: saved });
      onToast(`Generated interview preparation guide for ${activeJob.company}.`, 'success');
    } catch (error: unknown) {
      onToast(
        error instanceof Error ? error.message : 'Failed to generate interview guide.',
        'error'
      );
    } finally {
      setGenerating(false);
    }
  };

  if (jobs.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] p-12 text-center space-y-3">
        <BookOpen className="w-8 h-8 mx-auto text-[#A1A1AA]" />
        <div className="text-base font-semibold text-[#18181B]">No roles ready for interview prep</div>
        <p className="text-sm text-[#52525B] max-w-md mx-auto">
          Analyze a job first to build STAR behavioral outlines, gap defense strategies, and interviewer questions grounded in your actual experience.
        </p>
        <button
          type="button"
          onClick={onNavigateAddJob}
          className="px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
        >
          Analyze a Job
        </button>
      </div>
    );
  }

  const prep = activeJob?.interviewPrep?.prepData;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#18181B]">Interview Preparation</h1>
          <p className="mt-1 text-sm text-[#52525B]">
            STAR behavioral stories and gap-framing guides anchored strictly in your verified Master Career Profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeJob?.id || ''}
            onChange={(e) => setSelectedJobId(Number(e.target.value))}
            className="px-3.5 py-2 text-sm bg-white border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.company} — {j.jobTitle}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {generating
              ? 'Building Guide...'
              : prep
                ? 'Regenerate Guide'
                : 'Generate Interview Guide'}
          </button>
        </div>
      </div>

      {!prep ? (
        <div className="bg-white border border-[#E5E7EB] p-10 text-center space-y-3">
          <div className="text-base font-semibold text-[#18181B]">
            Ready to prepare for {activeJob.jobTitle} at {activeJob.company}
          </div>
          <p className="text-sm text-[#52525B] max-w-lg mx-auto">
            Click "Generate Interview Guide" to map this role's competencies and ATS gaps against your real experience.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Role Brief */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-2">
            <h2 className="text-lg font-semibold text-[#18181B]">Executive Interview Brief</h2>
            <p className="text-sm text-[#3F3F46] leading-relaxed">{prep.roleBrief}</p>
          </div>

          {/* Behavioral STAR Questions */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
            <h2 className="text-lg font-semibold text-[#18181B]">
              Role-Specific Behavioral Questions & STAR Outlines
            </h2>
            <div className="divide-y divide-[#E5E7EB]">
              {prep.behavioralQuestions.map((item, idx) => (
                <div key={idx} className={idx > 0 ? 'pt-5 mt-5 space-y-3' : 'space-y-3'}>
                  <div>
                    <div className="text-xs text-[#52525B]">
                      {item.competency} · Grounded in: {item.sourceExperience}
                    </div>
                    <h3 className="mt-1 text-base font-semibold text-[#18181B]">
                      {idx + 1}. {item.question}
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-[#3F3F46]">
                    <div>
                      <span className="font-semibold text-[#18181B]">Situation: </span>
                      {item.starOutline.situation}
                    </div>
                    <div>
                      <span className="font-semibold text-[#18181B]">Task: </span>
                      {item.starOutline.task}
                    </div>
                    <div>
                      <span className="font-semibold text-[#18181B]">Action: </span>
                      {item.starOutline.action}
                    </div>
                    <div>
                      <span className="font-semibold text-[#18181B]">Result: </span>
                      {item.starOutline.result}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Gap & Transition Questions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <h2 className="text-lg font-semibold text-[#18181B]">
                Addressing Gaps & Career Transitions Honestly
              </h2>
              <div className="divide-y divide-[#E5E7EB]">
                {prep.gapQuestions.map((g, i) => (
                  <div key={i} className={i > 0 ? 'pt-4 mt-4 space-y-1.5' : 'space-y-1.5'}>
                    <div className="text-xs font-medium text-[#B45309]">{g.gapArea}</div>
                    <div className="text-sm font-semibold text-[#18181B]">{g.question}</div>
                    <p className="text-sm text-[#3F3F46] leading-relaxed">
                      {g.honestFramingStrategy}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] p-6 space-y-3">
                <h2 className="text-lg font-semibold text-[#18181B]">
                  Smart Questions to Ask the Interviewer
                </h2>
                <ul className="space-y-2 text-sm text-[#3F3F46] list-disc pl-4">
                  {prep.questionsToAskInterviewer.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>

              <div className="bg-white border border-[#E5E7EB] p-6 space-y-3">
                <h2 className="text-lg font-semibold text-[#18181B]">Pre-Interview Checklist</h2>
                <div className="space-y-2">
                  {prep.preparationChecklist.map((item, i) => {
                    const key = `${activeJob.id}-${i}`;
                    const done = Boolean(checkedItems[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCheckedItems((prev) => ({ ...prev, [key]: !done }))}
                        className="w-full text-left flex items-start gap-2.5 text-sm text-[#3F3F46] hover:text-[#18181B]"
                      >
                        {done ? (
                          <CheckSquare className="w-4 h-4 text-[#4D70EB] shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-[#A1A1AA] shrink-0 mt-0.5" />
                        )}
                        <span className={done ? 'line-through text-[#A1A1AA]' : ''}>{item}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
