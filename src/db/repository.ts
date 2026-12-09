import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  applicationPreps,
  coverLetters,
  interviewPreps,
  jobs,
  masterProfiles,
  siteSettings,
  supportMessages,
  supportTickets,
  tailoredResumes,
  users,
} from './schema.ts';
import { buildEmptyMasterProfile, isUntouchedLegacySeedProfile } from './seedProfile.ts';
import {
  APPLICATION_STATUSES,
  type AdminOverviewData,
  type ApplicationPrepRecord,
  type ApplicationStatus,
  type AtsAnalysisData,
  type BillingUsageSummary,
  type CoverLetterRecord,
  type DashboardStats,
  type InterviewPrepData,
  type InterviewPrepRecord,
  type JobAnalysisData,
  type JobRecord,
  type MasterProfileData,
  type MasterProfileRecord,
  type MasterResumeAtsAudit,
  type MissingInfoPrompt,
  type PlanStatus,
  type PlanTier,
  type ScreeningAnswerItem,
  type SiteSettings,
  type SupportMessageRecord,
  type SupportTicketPriority,
  type SupportTicketRecord,
  type SupportTicketStatus,
  type SupportTicketType,
  type TailoredResumeContent,
  type TailoredResumeRecord,
} from '../types/career.ts';
import {
  PLAN_CONFIG,
  getSupportEmail,
  isLemonSqueezyConfigured,
  isPaidPlanActive,
  normalizePlanStatus,
  normalizePlanTier,
} from '../server/billingService.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error(`Unable to complete database operation (${context}). Please try again.`, {
    cause: error,
  });
}

function mapMasterProfile(row: typeof masterProfiles.$inferSelect): MasterProfileRecord {
  return {
    id: row.id,
    userId: row.userId,
    profileData: row.profileData,
    isVerified: row.isVerified,
    uploadedCvName: row.uploadedCvName,
    uploadedCvAt: row.uploadedCvAt ? row.uploadedCvAt.toISOString() : null,
    masterAtsScore: row.masterAtsScore ?? null,
    masterAtsAudit: row.masterAtsAudit ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    wrapDbError('find user by uid', error);
  }
}

export async function getOrCreateUser(uid: string, email: string, displayName: string | null) {
  try {
    const now = new Date();
    const cleanedName = displayName?.trim() || null;
    const result = await db
      .insert(users)
      .values({ uid, email, displayName: cleanedName, lastActiveAt: now })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: cleanedName ? cleanedName : sql`COALESCE(${users.displayName}, NULL)`,
          lastActiveAt: now,
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    wrapDbError('user sync', error);
  }
}

export async function getOrCreateMasterProfile(
  userId: number,
  email: string,
  displayName: string | null
): Promise<MasterProfileRecord> {
  try {
    const existing = await db
      .select()
      .from(masterProfiles)
      .where(eq(masterProfiles.userId, userId))
      .limit(1);

    if (existing.length > 0) {
      let row = existing[0];

      // Automatically clean up untouched legacy starter profiles for non-verified accounts
      // so no other user ever sees another person's pre-seeded career history.
      if (!row.isVerified && !row.uploadedCvName && isUntouchedLegacySeedProfile(row.profileData)) {
        const cleanData = buildEmptyMasterProfile(email, displayName);
        const resetRows = await db
          .update(masterProfiles)
          .set({
            profileData: cleanData,
            masterAtsScore: null,
            masterAtsAudit: null,
            updatedAt: new Date(),
          })
          .where(eq(masterProfiles.userId, userId))
          .returning();
        if (resetRows[0]) {
          row = resetRows[0];
        }
      }

      return mapMasterProfile(row);
    }

    const initialData = buildEmptyMasterProfile(email, displayName);
    const inserted = await db
      .insert(masterProfiles)
      .values({
        userId,
        profileData: initialData,
        isVerified: false,
      })
      .onConflictDoNothing()
      .returning();

    const row =
      inserted[0] ||
      (await db.select().from(masterProfiles).where(eq(masterProfiles.userId, userId)).limit(1))[0];

    return mapMasterProfile(row);
  } catch (error) {
    wrapDbError('load master profile', error);
  }
}

export async function saveMasterProfile(
  userId: number,
  profileData: MasterProfileData,
  options?: { isVerified?: boolean; uploadedCvName?: string | null; uploadedCvRawText?: string | null }
): Promise<MasterProfileRecord> {
  try {
    const now = new Date();
    const updatePayload: {
      profileData: MasterProfileData;
      updatedAt: Date;
      isVerified?: boolean;
      uploadedCvName?: string | null;
      uploadedCvRawText?: string | null;
      uploadedCvAt?: Date;
    } = {
      profileData,
      updatedAt: now,
    };

    if (typeof options?.isVerified === 'boolean') {
      updatePayload.isVerified = options.isVerified;
    }
    if (options?.uploadedCvName !== undefined) {
      updatePayload.uploadedCvName = options.uploadedCvName;
      updatePayload.uploadedCvAt = now;
    }
    if (options?.uploadedCvRawText !== undefined) {
      updatePayload.uploadedCvRawText = options.uploadedCvRawText;
    }

    const updated = await db
      .insert(masterProfiles)
      .values({
        userId,
        profileData,
        isVerified: typeof options?.isVerified === 'boolean' ? options.isVerified : false,
        uploadedCvName: options?.uploadedCvName ?? null,
        uploadedCvRawText: options?.uploadedCvRawText ?? null,
        uploadedCvAt: options?.uploadedCvName !== undefined ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: masterProfiles.userId,
        set: updatePayload,
      })
      .returning();

    return mapMasterProfile(updated[0]);
  } catch (error) {
    wrapDbError('save master profile', error);
  }
}

export async function saveMasterAtsAudit(
  userId: number,
  audit: MasterResumeAtsAudit
): Promise<MasterProfileRecord | null> {
  try {
    const updated = await db
      .update(masterProfiles)
      .set({
        masterAtsScore: audit.overallScore,
        masterAtsAudit: audit,
        updatedAt: new Date(),
      })
      .where(eq(masterProfiles.userId, userId))
      .returning();
    return updated[0] ? mapMasterProfile(updated[0]) : null;
  } catch (error) {
    wrapDbError('save master ats audit', error);
  }
}

function mapTailoredResume(row: typeof tailoredResumes.$inferSelect): TailoredResumeRecord {
  return {
    id: row.id,
    jobId: row.jobId,
    version: row.version,
    fileBaseName: row.fileBaseName,
    resumeContent: row.resumeContent,
    whatChanged: row.whatChanged,
    changeHighlights: row.changeHighlights,
    atsAnalysis: row.atsAnalysis,
    atsScore: row.atsScore,
    focusNotes: row.focusNotes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapCoverLetter(row: typeof coverLetters.$inferSelect): CoverLetterRecord {
  return {
    id: row.id,
    jobId: row.jobId,
    fileBaseName: row.fileBaseName,
    subject: row.subject,
    salutation: row.salutation,
    paragraphs: row.paragraphs,
    signOff: row.signOff,
    fullText: row.fullText,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAppPrep(row: typeof applicationPreps.$inferSelect): ApplicationPrepRecord {
  return {
    id: row.id,
    jobId: row.jobId,
    screeningItems: row.screeningItems,
    missingInfoPrompts: row.missingInfoPrompts,
    userApproved: row.userApproved,
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapInterviewPrep(row: typeof interviewPreps.$inferSelect): InterviewPrepRecord {
  return {
    id: row.id,
    jobId: row.jobId,
    prepData: row.prepData,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function findDuplicateJob(
  userId: number,
  params: { normalizedUrl?: string | null; company?: string; jobTitle?: string }
) {
  try {
    if (params.normalizedUrl) {
      const byUrl = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.userId, userId), eq(jobs.normalizedUrl, params.normalizedUrl)))
        .limit(1);
      if (byUrl.length > 0) return byUrl[0];
    }

    if (params.company && params.jobTitle) {
      const byName = await db
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.userId, userId),
            sql`lower(${jobs.company}) = lower(${params.company})`,
            sql`lower(${jobs.jobTitle}) = lower(${params.jobTitle})`
          )
        )
        .limit(1);
      if (byName.length > 0) return byName[0];
    }

    return null;
  } catch (error) {
    wrapDbError('check duplicate job', error);
  }
}

export async function createCompleteJobWorkspace(params: {
  userId: number;
  jobUrl: string | null;
  normalizedUrl: string | null;
  rawDescription: string;
  analysisData: JobAnalysisData;
  resumeFileBaseName: string;
  resumeContent: TailoredResumeContent;
  whatChanged: string;
  changeHighlights: string[];
  atsAnalysis: AtsAnalysisData;
  coverLetterFileBaseName: string;
  coverLetter: {
    subject: string;
    salutation: string;
    paragraphs: string[];
    signOff: string;
    fullText: string;
  };
}): Promise<JobRecord> {
  try {
    const insertedJob = await db
      .insert(jobs)
      .values({
        userId: params.userId,
        company: params.analysisData.company,
        jobTitle: params.analysisData.jobTitle,
        jobUrl: params.jobUrl,
        normalizedUrl: params.normalizedUrl,
        rawDescription: params.rawDescription,
        jobCategory: params.analysisData.jobCategory,
        location: params.analysisData.location,
        workMode: params.analysisData.workMode,
        employmentType: params.analysisData.employmentType,
        salaryRange: params.analysisData.salaryRange,
        analysisData: params.analysisData,
        status: 'Resume Generated',
        atsScore: params.atsAnalysis.overallScore,
      })
      .returning();

    const jobRow = insertedJob[0];

    const [insertedResume] = await db
      .insert(tailoredResumes)
      .values({
        userId: params.userId,
        jobId: jobRow.id,
        version: 1,
        fileBaseName: params.resumeFileBaseName,
        resumeContent: params.resumeContent,
        whatChanged: params.whatChanged,
        changeHighlights: params.changeHighlights,
        atsAnalysis: params.atsAnalysis,
        atsScore: params.atsAnalysis.overallScore,
      })
      .returning();

    const [insertedLetter] = await db
      .insert(coverLetters)
      .values({
        userId: params.userId,
        jobId: jobRow.id,
        fileBaseName: params.coverLetterFileBaseName,
        subject: params.coverLetter.subject,
        salutation: params.coverLetter.salutation,
        paragraphs: params.coverLetter.paragraphs,
        signOff: params.coverLetter.signOff,
        fullText: params.coverLetter.fullText,
      })
      .returning();

    const mappedResume = mapTailoredResume(insertedResume);
    return {
      id: jobRow.id,
      company: jobRow.company,
      jobTitle: jobRow.jobTitle,
      jobUrl: jobRow.jobUrl,
      rawDescription: jobRow.rawDescription,
      jobCategory: jobRow.jobCategory,
      location: jobRow.location,
      workMode: jobRow.workMode,
      employmentType: jobRow.employmentType,
      salaryRange: jobRow.salaryRange,
      analysisData: jobRow.analysisData,
      status: jobRow.status as ApplicationStatus,
      atsScore: jobRow.atsScore,
      appliedDate: jobRow.appliedDate,
      followUpDate: jobRow.followUpDate,
      interviewStatus: jobRow.interviewStatus,
      notes: jobRow.notes,
      createdAt: jobRow.createdAt.toISOString(),
      updatedAt: jobRow.updatedAt.toISOString(),
      latestResume: mappedResume,
      resumes: [mappedResume],
      coverLetter: mapCoverLetter(insertedLetter),
      applicationPrep: null,
      interviewPrep: null,
    };
  } catch (error) {
    wrapDbError('create job workspace', error);
  }
}

export async function listUserJobs(userId: number): Promise<JobRecord[]> {
  try {
    const [jobRows, resumeRows, letterRows, prepRows, interviewRows] = await Promise.all([
      db.select().from(jobs).where(eq(jobs.userId, userId)).orderBy(desc(jobs.createdAt)),
      db
        .select()
        .from(tailoredResumes)
        .where(eq(tailoredResumes.userId, userId))
        .orderBy(desc(tailoredResumes.version)),
      db.select().from(coverLetters).where(eq(coverLetters.userId, userId)),
      db.select().from(applicationPreps).where(eq(applicationPreps.userId, userId)),
      db.select().from(interviewPreps).where(eq(interviewPreps.userId, userId)),
    ]);

    const resumesByJob = new Map<number, TailoredResumeRecord[]>();
    for (const r of resumeRows) {
      const list = resumesByJob.get(r.jobId) || [];
      list.push(mapTailoredResume(r));
      resumesByJob.set(r.jobId, list);
    }

    const lettersByJob = new Map<number, CoverLetterRecord>();
    for (const l of letterRows) lettersByJob.set(l.jobId, mapCoverLetter(l));

    const prepsByJob = new Map<number, ApplicationPrepRecord>();
    for (const p of prepRows) prepsByJob.set(p.jobId, mapAppPrep(p));

    const interviewsByJob = new Map<number, InterviewPrepRecord>();
    for (const iv of interviewRows) interviewsByJob.set(iv.jobId, mapInterviewPrep(iv));

    return jobRows.map((jobRow) => {
      const list = resumesByJob.get(jobRow.id) || [];
      return {
        id: jobRow.id,
        company: jobRow.company,
        jobTitle: jobRow.jobTitle,
        jobUrl: jobRow.jobUrl,
        rawDescription: jobRow.rawDescription,
        jobCategory: jobRow.jobCategory,
        location: jobRow.location,
        workMode: jobRow.workMode,
        employmentType: jobRow.employmentType,
        salaryRange: jobRow.salaryRange,
        analysisData: jobRow.analysisData,
        status: jobRow.status as ApplicationStatus,
        atsScore: jobRow.atsScore,
        appliedDate: jobRow.appliedDate,
        followUpDate: jobRow.followUpDate,
        interviewStatus: jobRow.interviewStatus,
        notes: jobRow.notes,
        createdAt: jobRow.createdAt.toISOString(),
        updatedAt: jobRow.updatedAt.toISOString(),
        latestResume: list[0] || null,
        resumes: list,
        coverLetter: lettersByJob.get(jobRow.id) || null,
        applicationPrep: prepsByJob.get(jobRow.id) || null,
        interviewPrep: interviewsByJob.get(jobRow.id) || null,
      };
    });
  } catch (error) {
    wrapDbError('list jobs', error);
  }
}

export async function getUserJobById(userId: number, jobId: number): Promise<JobRecord | null> {
  try {
    const jobRows = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)))
      .limit(1);
    if (!jobRows.length) return null;

    const jobRow = jobRows[0];
    const [resumeRows, letterRows, prepRows, interviewRows] = await Promise.all([
      db
        .select()
        .from(tailoredResumes)
        .where(and(eq(tailoredResumes.jobId, jobId), eq(tailoredResumes.userId, userId)))
        .orderBy(desc(tailoredResumes.version)),
      db
        .select()
        .from(coverLetters)
        .where(and(eq(coverLetters.jobId, jobId), eq(coverLetters.userId, userId)))
        .limit(1),
      db
        .select()
        .from(applicationPreps)
        .where(and(eq(applicationPreps.jobId, jobId), eq(applicationPreps.userId, userId)))
        .limit(1),
      db
        .select()
        .from(interviewPreps)
        .where(and(eq(interviewPreps.jobId, jobId), eq(interviewPreps.userId, userId)))
        .limit(1),
    ]);

    const mappedResumes = resumeRows.map(mapTailoredResume);
    return {
      id: jobRow.id,
      company: jobRow.company,
      jobTitle: jobRow.jobTitle,
      jobUrl: jobRow.jobUrl,
      rawDescription: jobRow.rawDescription,
      jobCategory: jobRow.jobCategory,
      location: jobRow.location,
      workMode: jobRow.workMode,
      employmentType: jobRow.employmentType,
      salaryRange: jobRow.salaryRange,
      analysisData: jobRow.analysisData,
      status: jobRow.status as ApplicationStatus,
      atsScore: jobRow.atsScore,
      appliedDate: jobRow.appliedDate,
      followUpDate: jobRow.followUpDate,
      interviewStatus: jobRow.interviewStatus,
      notes: jobRow.notes,
      createdAt: jobRow.createdAt.toISOString(),
      updatedAt: jobRow.updatedAt.toISOString(),
      latestResume: mappedResumes[0] || null,
      resumes: mappedResumes,
      coverLetter: letterRows[0] ? mapCoverLetter(letterRows[0]) : null,
      applicationPrep: prepRows[0] ? mapAppPrep(prepRows[0]) : null,
      interviewPrep: interviewRows[0] ? mapInterviewPrep(interviewRows[0]) : null,
    };
  } catch (error) {
    wrapDbError('get job by id', error);
  }
}

export async function createNewResumeVersion(params: {
  userId: number;
  jobId: number;
  fileBaseName: string;
  resumeContent: TailoredResumeContent;
  whatChanged: string;
  changeHighlights: string[];
  atsAnalysis: AtsAnalysisData;
  focusNotes?: string | null;
}): Promise<TailoredResumeRecord> {
  try {
    const existing = await db
      .select({ version: tailoredResumes.version })
      .from(tailoredResumes)
      .where(and(eq(tailoredResumes.jobId, params.jobId), eq(tailoredResumes.userId, params.userId)))
      .orderBy(desc(tailoredResumes.version))
      .limit(1);

    const nextVersion = (existing[0]?.version || 0) + 1;

    const [inserted] = await db
      .insert(tailoredResumes)
      .values({
        userId: params.userId,
        jobId: params.jobId,
        version: nextVersion,
        fileBaseName: params.fileBaseName,
        resumeContent: params.resumeContent,
        whatChanged: params.whatChanged,
        changeHighlights: params.changeHighlights,
        atsAnalysis: params.atsAnalysis,
        atsScore: params.atsAnalysis.overallScore,
        focusNotes: params.focusNotes || null,
      })
      .returning();

    await db
      .update(jobs)
      .set({ atsScore: params.atsAnalysis.overallScore, updatedAt: new Date() })
      .where(and(eq(jobs.id, params.jobId), eq(jobs.userId, params.userId)));

    return mapTailoredResume(inserted);
  } catch (error) {
    wrapDbError('create tailored resume version', error);
  }
}

export async function getTailoredResumeById(
  userId: number,
  resumeId: number
): Promise<TailoredResumeRecord | null> {
  try {
    const rows = await db
      .select()
      .from(tailoredResumes)
      .where(and(eq(tailoredResumes.id, resumeId), eq(tailoredResumes.userId, userId)))
      .limit(1);
    return rows[0] ? mapTailoredResume(rows[0]) : null;
  } catch (error) {
    wrapDbError('get tailored resume', error);
  }
}

export async function updateTailoredResume(
  userId: number,
  resumeId: number,
  resumeContent: TailoredResumeContent
): Promise<TailoredResumeRecord | null> {
  try {
    const updated = await db
      .update(tailoredResumes)
      .set({ resumeContent, updatedAt: new Date() })
      .where(and(eq(tailoredResumes.id, resumeId), eq(tailoredResumes.userId, userId)))
      .returning();
    return updated[0] ? mapTailoredResume(updated[0]) : null;
  } catch (error) {
    wrapDbError('update tailored resume', error);
  }
}

export async function getCoverLetterById(
  userId: number,
  letterId: number
): Promise<CoverLetterRecord | null> {
  try {
    const rows = await db
      .select()
      .from(coverLetters)
      .where(and(eq(coverLetters.id, letterId), eq(coverLetters.userId, userId)))
      .limit(1);
    return rows[0] ? mapCoverLetter(rows[0]) : null;
  } catch (error) {
    wrapDbError('get cover letter', error);
  }
}

export async function updateCoverLetterContent(
  userId: number,
  letterId: number,
  payload: { subject: string; salutation: string; paragraphs: string[]; signOff: string; fullText: string }
): Promise<CoverLetterRecord | null> {
  try {
    const updated = await db
      .update(coverLetters)
      .set({ ...payload, updatedAt: new Date() })
      .where(and(eq(coverLetters.id, letterId), eq(coverLetters.userId, userId)))
      .returning();
    return updated[0] ? mapCoverLetter(updated[0]) : null;
  } catch (error) {
    wrapDbError('update cover letter', error);
  }
}

export async function updateJobTrackerFields(
  userId: number,
  jobId: number,
  updates: {
    status?: ApplicationStatus;
    appliedDate?: string | null;
    followUpDate?: string | null;
    interviewStatus?: string | null;
    notes?: string | null;
  }
) {
  try {
    const updated = await db
      .update(jobs)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)))
      .returning();
    return updated[0] || null;
  } catch (error) {
    wrapDbError('update job tracker', error);
  }
}

export async function deleteJobRecord(userId: number, jobId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)))
      .returning({ id: jobs.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('delete job', error);
  }
}

export async function upsertApplicationPrep(
  userId: number,
  jobId: number,
  data: {
    screeningItems: ScreeningAnswerItem[];
    missingInfoPrompts: MissingInfoPrompt[];
    userApproved?: boolean;
  }
): Promise<ApplicationPrepRecord> {
  try {
    const now = new Date();
    const approved = Boolean(data.userApproved);
    const result = await db
      .insert(applicationPreps)
      .values({
        userId,
        jobId,
        screeningItems: data.screeningItems,
        missingInfoPrompts: data.missingInfoPrompts,
        userApproved: approved,
        approvedAt: approved ? now : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: applicationPreps.jobId,
        set: {
          screeningItems: data.screeningItems,
          missingInfoPrompts: data.missingInfoPrompts,
          userApproved: approved,
          approvedAt: approved ? now : null,
          updatedAt: now,
        },
      })
      .returning();

    return mapAppPrep(result[0]);
  } catch (error) {
    wrapDbError('save application prep', error);
  }
}

export async function upsertInterviewPrep(
  userId: number,
  jobId: number,
  prepData: InterviewPrepData
): Promise<InterviewPrepRecord> {
  try {
    const now = new Date();
    const result = await db
      .insert(interviewPreps)
      .values({
        userId,
        jobId,
        prepData,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: interviewPreps.jobId,
        set: {
          prepData,
          updatedAt: now,
        },
      })
      .returning();

    return mapInterviewPrep(result[0]);
  } catch (error) {
    wrapDbError('save interview prep', error);
  }
}

export async function getDashboardStats(userId: number): Promise<DashboardStats> {
  try {
    const [jobRows, resumeRows] = await Promise.all([
      db.select({ status: jobs.status }).from(jobs).where(eq(jobs.userId, userId)),
      db.select({ id: tailoredResumes.id }).from(tailoredResumes).where(eq(tailoredResumes.userId, userId)),
    ]);

    const appliedStatuses = new Set([
      'Applied',
      'Assessment',
      'Interview Scheduled',
      'Rejected',
      'Offer Received',
    ]);
    const interviewStatuses = new Set(['Interview Scheduled', 'Offer Received']);

    return {
      totalJobsAnalysed: jobRows.length,
      resumesGenerated: resumeRows.length,
      applicationsSubmitted: jobRows.filter((j) => appliedStatuses.has(j.status)).length,
      interviewsReceived: jobRows.filter((j) => interviewStatuses.has(j.status)).length,
      offersReceived: jobRows.filter((j) => j.status === 'Offer Received').length,
    };
  } catch (error) {
    wrapDbError('compute dashboard stats', error);
  }
}

const DEFAULT_SITE_SETTINGS = {
  id: 1,
  siteName: 'ApplyDesk.ai',
  siteTagline: 'Personal Recruitment Workspace',
  announcementBanner: '',
  maintenanceMode: false,
  allowNewSignups: true,
  enableMasterAtsScore: true,
  enableJobProcessing: true,
};

function mapSiteSettings(row: typeof siteSettings.$inferSelect): SiteSettings {
  return {
    siteName: row.siteName,
    siteTagline: row.siteTagline,
    announcementBanner: row.announcementBanner,
    maintenanceMode: row.maintenanceMode,
    allowNewSignups: row.allowNewSignups,
    enableMasterAtsScore: row.enableMasterAtsScore,
    enableJobProcessing: row.enableJobProcessing,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getOrCreateSiteSettings(): Promise<SiteSettings> {
  try {
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1);
    if (existing[0]) return mapSiteSettings(existing[0]);

    const inserted = await db
      .insert(siteSettings)
      .values({ ...DEFAULT_SITE_SETTINGS, updatedAt: new Date() })
      .onConflictDoNothing()
      .returning();
    const row =
      inserted[0] || (await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1))[0];
    return mapSiteSettings(row);
  } catch (error) {
    wrapDbError('load site settings', error);
  }
}

export async function updateSiteSettings(
  updates: Partial<Omit<SiteSettings, 'updatedAt'>>
): Promise<SiteSettings> {
  try {
    const current = await getOrCreateSiteSettings();
    const now = new Date();
    const nextValues = {
      siteName: updates.siteName !== undefined ? updates.siteName : current.siteName,
      siteTagline: updates.siteTagline !== undefined ? updates.siteTagline : current.siteTagline,
      announcementBanner:
        updates.announcementBanner !== undefined ? updates.announcementBanner : current.announcementBanner,
      maintenanceMode:
        updates.maintenanceMode !== undefined ? updates.maintenanceMode : current.maintenanceMode,
      allowNewSignups:
        updates.allowNewSignups !== undefined ? updates.allowNewSignups : current.allowNewSignups,
      enableMasterAtsScore:
        updates.enableMasterAtsScore !== undefined
          ? updates.enableMasterAtsScore
          : current.enableMasterAtsScore,
      enableJobProcessing:
        updates.enableJobProcessing !== undefined
          ? updates.enableJobProcessing
          : current.enableJobProcessing,
      updatedAt: now,
    };

    const updated = await db
      .insert(siteSettings)
      .values({ id: 1, ...nextValues })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: nextValues,
      })
      .returning();
    return mapSiteSettings(updated[0]);
  } catch (error) {
    wrapDbError('update site settings', error);
  }
}

export async function getAdminOverviewData(adminEmail: string): Promise<AdminOverviewData> {
  try {
    const [allUsers, allProfiles, allJobs, allResumes, allLetters, allTickets, settings] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(masterProfiles),
      db.select().from(jobs).orderBy(desc(jobs.createdAt)),
      db.select({ id: tailoredResumes.id, userId: tailoredResumes.userId, createdAt: tailoredResumes.createdAt }).from(tailoredResumes),
      db.select({ id: coverLetters.id }).from(coverLetters),
      db
        .select({
          id: supportTickets.id,
          type: supportTickets.type,
          status: supportTickets.status,
          hasUnreadUserMessage: supportTickets.hasUnreadUserMessage,
        })
        .from(supportTickets),
      getOrCreateSiteSettings(),
    ]);

    const appliedStatuses = new Set<string>([
      'Applied',
      'Assessment',
      'Interview Scheduled',
      'Rejected',
      'Offer Received',
    ]);
    const interviewStatuses = new Set<string>(['Interview Scheduled', 'Offer Received']);

    const profileByUser = new Map<number, typeof masterProfiles.$inferSelect>();
    for (const p of allProfiles) profileByUser.set(p.userId, p);

    const userEmailById = new Map<number, string>();
    for (const u of allUsers) userEmailById.set(u.id, u.email);

    const jobsByUser = new Map<number, Array<typeof jobs.$inferSelect>>();
    for (const j of allJobs) {
      const list = jobsByUser.get(j.userId) || [];
      list.push(j);
      jobsByUser.set(j.userId, list);
    }

    const resumeCountByUser = new Map<number, number>();
    for (const r of allResumes) {
      resumeCountByUser.set(r.userId, (resumeCountByUser.get(r.userId) || 0) + 1);
    }

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const activeUsersLast7Days = allUsers.filter((u) => {
      const ts = u.lastActiveAt ? u.lastActiveAt.getTime() : u.createdAt.getTime();
      return ts >= sevenDaysAgo;
    }).length;

    const jobScores = allJobs
      .map((j) => j.atsScore)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));
    const avgTailoredAtsScore =
      jobScores.length > 0
        ? Math.round(jobScores.reduce((a, b) => a + b, 0) / jobScores.length)
        : null;

    const masterScores = allProfiles
      .map((p) => p.masterAtsScore)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s));
    const avgMasterAtsScore =
      masterScores.length > 0
        ? Math.round(masterScores.reduce((a, b) => a + b, 0) / masterScores.length)
        : null;

    // Status funnel across all standard ApplicationStatuses
    const statusCounts = new Map<string, number>();
    for (const j of allJobs) {
      statusCounts.set(j.status, (statusCounts.get(j.status) || 0) + 1);
    }
    const statusBreakdown = APPLICATION_STATUSES.map((status) => ({
      status,
      count: statusCounts.get(status) || 0,
    }));

    // Top job categories
    const catMap = new Map<string, { count: number; scoreSum: number; scoreCount: number }>();
    for (const j of allJobs) {
      const key = j.jobCategory || 'General';
      const prev = catMap.get(key) || { count: 0, scoreSum: 0, scoreCount: 0 };
      prev.count += 1;
      if (typeof j.atsScore === 'number') {
        prev.scoreSum += j.atsScore;
        prev.scoreCount += 1;
      }
      catMap.set(key, prev);
    }
    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, info]) => ({
        category,
        count: info.count,
        avgScore: info.scoreCount > 0 ? Math.round(info.scoreSum / info.scoreCount) : null,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // 14-day daily activity trend
    const dailyMap = new Map<string, { newUsers: number; jobsAnalyzed: number; resumesGenerated: number }>();
    const todayUtc = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - i));
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, { newUsers: 0, jobsAnalyzed: 0, resumesGenerated: 0 });
    }
    for (const u of allUsers) {
      const k = u.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(k);
      if (bucket) bucket.newUsers += 1;
    }
    for (const j of allJobs) {
      const k = j.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(k);
      if (bucket) bucket.jobsAnalyzed += 1;
    }
    for (const r of allResumes) {
      const k = r.createdAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(k);
      if (bucket) bucket.resumesGenerated += 1;
    }
    const dailyTrend = Array.from(dailyMap.entries()).map(([date, counts]) => ({
      date,
      ...counts,
    }));

    const adminEmailLower = adminEmail.trim().toLowerCase();
    const paidUsersCount = allUsers.filter((u) => isPaidPlanActive(u)).length;
    const userSummaries = allUsers.map((u) => {
      const prof = profileByUser.get(u.id);
      const userJobs = jobsByUser.get(u.id) || [];
      const uScores = userJobs
        .map((j) => j.atsScore)
        .filter((s): s is number => typeof s === 'number');
      return {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        isDisabled: u.isDisabled,
        isAdmin: u.email.trim().toLowerCase() === adminEmailLower,
        plan: normalizePlanTier(u.plan),
        planStatus: normalizePlanStatus(u.planStatus),
        planExpiresAt: u.planExpiresAt ? u.planExpiresAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        lastActiveAt: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
        isVerified: Boolean(prof?.isVerified),
        uploadedCvName: prof?.uploadedCvName ?? null,
        masterAtsScore: prof?.masterAtsScore ?? null,
        jobsCount: userJobs.length,
        resumesCount: resumeCountByUser.get(u.id) || 0,
        appliedCount: userJobs.filter((j) => appliedStatuses.has(j.status)).length,
        avgJobAtsScore:
          uScores.length > 0 ? Math.round(uScores.reduce((a, b) => a + b, 0) / uScores.length) : null,
      };
    });

    const recentActivity = allJobs.slice(0, 15).map((j) => ({
      id: j.id,
      userEmail: userEmailById.get(j.userId) || 'Unknown user',
      company: j.company,
      jobTitle: j.jobTitle,
      jobCategory: j.jobCategory,
      status: j.status as ApplicationStatus,
      atsScore: j.atsScore ?? null,
      createdAt: j.createdAt.toISOString(),
    }));

    return {
      kpis: {
        totalUsers: allUsers.length,
        paidUsers: paidUsersCount,
        verifiedProfiles: allProfiles.filter((p) => p.isVerified).length,
        disabledUsers: allUsers.filter((u) => u.isDisabled).length,
        activeUsersLast7Days,
        totalJobsAnalyzed: allJobs.length,
        totalResumesGenerated: allResumes.length,
        totalCoverLetters: allLetters.length,
        totalApplicationsSubmitted: allJobs.filter((j) => appliedStatuses.has(j.status)).length,
        totalInterviews: allJobs.filter((j) => interviewStatuses.has(j.status)).length,
        totalOffers: allJobs.filter((j) => j.status === 'Offer Received').length,
        avgTailoredAtsScore,
        avgMasterAtsScore,
        openSupportTickets: allTickets.filter(
          (t) => t.status === 'open' || t.status === 'in_progress'
        ).length,
        openBugReports: allTickets.filter(
          (t) => t.type === 'bug' && (t.status === 'open' || t.status === 'in_progress')
        ).length,
        unreadSupportTickets: allTickets.filter((t) => t.hasUnreadUserMessage).length,
      },
      statusBreakdown,
      categoryBreakdown,
      dailyTrend,
      users: userSummaries,
      recentActivity,
      siteSettings: settings,
    };
  } catch (error) {
    wrapDbError('load admin analytics', error);
  }
}

export async function setUserDisabledStatus(
  targetUserId: number,
  isDisabled: boolean,
  adminEmail: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const existing = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!existing[0]) return { ok: false, error: 'User not found.' };
    if (existing[0].email.trim().toLowerCase() === adminEmail.trim().toLowerCase()) {
      return { ok: false, error: 'Cannot disable the primary administrator account.' };
    }
    await db.update(users).set({ isDisabled }).where(eq(users.id, targetUserId));
    return { ok: true };
  } catch (error) {
    wrapDbError('update user status', error);
  }
}

export async function adminResetUserProfile(
  targetUserId: number,
  adminEmail: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const existing = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!existing[0]) return { ok: false, error: 'User not found.' };
    if (existing[0].email.trim().toLowerCase() === adminEmail.trim().toLowerCase()) {
      return { ok: false, error: 'Use Master Resume directly to edit the administrator profile.' };
    }
    const cleanData = buildEmptyMasterProfile(existing[0].email, existing[0].displayName);
    const now = new Date();
    await db
      .insert(masterProfiles)
      .values({
        userId: targetUserId,
        profileData: cleanData,
        isVerified: false,
        uploadedCvName: null,
        uploadedCvRawText: null,
        uploadedCvAt: null,
        masterAtsScore: null,
        masterAtsAudit: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: masterProfiles.userId,
        set: {
          profileData: cleanData,
          isVerified: false,
          uploadedCvName: null,
          uploadedCvRawText: null,
          uploadedCvAt: null,
          masterAtsScore: null,
          masterAtsAudit: null,
          updatedAt: now,
        },
      });
    return { ok: true };
  } catch (error) {
    wrapDbError('admin reset user profile', error);
  }
}

export async function getUserBillingSummary(
  userId: number,
  isAdmin: boolean
): Promise<BillingUsageSummary> {
  try {
    const [userRows, jobRows] = await Promise.all([
      db.select().from(users).where(eq(users.id, userId)).limit(1),
      db.select({ id: jobs.id }).from(jobs).where(eq(jobs.userId, userId)),
    ]);

    const userRow = userRows[0];
    if (!userRow) {
      throw new Error('User record not found.');
    }

    const plan = normalizePlanTier(userRow.plan);
    const planStatus = normalizePlanStatus(userRow.planStatus);
    const paidActive = isPaidPlanActive(userRow);
    const unlimited = isAdmin || paidActive;
    const cfg = PLAN_CONFIG[unlimited && plan === 'free' ? 'pro_monthly' : plan];
    const freeCfg = PLAN_CONFIG.free;

    return {
      plan,
      planLabel: isAdmin && plan === 'free' ? 'Admin (Unlimited)' : PLAN_CONFIG[plan].label,
      planStatus,
      planExpiresAt: userRow.planExpiresAt ? userRow.planExpiresAt.toISOString() : null,
      isPaidActive: paidActive,
      isAdminBypass: isAdmin,
      checkoutConfigured: isLemonSqueezyConfigured(),
      supportEmail: getSupportEmail(),
      usage: {
        jobsUsed: jobRows.length,
        jobsLimit: unlimited ? null : freeCfg.jobsLimit,
        bulletRewritesUsed: userRow.bulletRewritesCount,
        bulletRewritesLimit: unlimited ? null : cfg.bulletRewritesLimit ?? freeCfg.bulletRewritesLimit,
        masterAtsChecksUsed: userRow.masterAtsChecksCount,
        masterAtsChecksLimit: unlimited ? null : cfg.masterAtsChecksLimit ?? freeCfg.masterAtsChecksLimit,
      },
    };
  } catch (error) {
    wrapDbError('load billing usage summary', error);
  }
}

export async function incrementUserUsage(
  userId: number,
  field: 'bulletRewritesCount' | 'masterAtsChecksCount'
): Promise<void> {
  try {
    if (field === 'bulletRewritesCount') {
      await db
        .update(users)
        .set({ bulletRewritesCount: sql`${users.bulletRewritesCount} + 1` })
        .where(eq(users.id, userId));
    } else {
      await db
        .update(users)
        .set({ masterAtsChecksCount: sql`${users.masterAtsChecksCount} + 1` })
        .where(eq(users.id, userId));
    }
  } catch (error) {
    wrapDbError('increment user usage counter', error);
  }
}

export async function updateUserPlanById(
  targetUserId: number,
  patch: {
    plan: PlanTier;
    planStatus?: PlanStatus;
    planExpiresAt?: Date | null;
    billingProvider?: string | null;
    billingCustomerId?: string | null;
    billingSubscriptionId?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const existing = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!existing[0]) return { ok: false, error: 'User not found.' };

    const updateSet: {
      plan: string;
      planStatus: string;
      planExpiresAt?: Date | null;
      billingProvider?: string | null;
      billingCustomerId?: string | null;
      billingSubscriptionId?: string | null;
    } = {
      plan: patch.plan,
      planStatus: patch.planStatus || 'active',
    };

    if (patch.planExpiresAt !== undefined) updateSet.planExpiresAt = patch.planExpiresAt;
    if (patch.billingProvider !== undefined) updateSet.billingProvider = patch.billingProvider;
    if (patch.billingCustomerId !== undefined) updateSet.billingCustomerId = patch.billingCustomerId;
    if (patch.billingSubscriptionId !== undefined) {
      updateSet.billingSubscriptionId = patch.billingSubscriptionId;
    }

    await db.update(users).set(updateSet).where(eq(users.id, targetUserId));
    return { ok: true };
  } catch (error) {
    wrapDbError('update user plan', error);
  }
}

export async function deleteUserAccountAndData(
  userId: number,
  adminEmail: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const existing = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!existing[0]) return { ok: false, error: 'Account not found.' };
    if (existing[0].email.trim().toLowerCase() === adminEmail.trim().toLowerCase()) {
      return {
        ok: false,
        error: 'The primary administrator account cannot be self-deleted from this screen.',
      };
    }

    // All child tables reference users.id with onDelete: 'cascade'
    await db.delete(users).where(eq(users.id, userId));
    return { ok: true };
  } catch (error) {
    wrapDbError('delete user account', error);
  }
}

// ============================================================
// CUSTOMER SERVICE CHAT & BUG REPORT REPOSITORY
// ============================================================

function mapSupportMessageRow(row: typeof supportMessages.$inferSelect): SupportMessageRecord {
  return {
    id: row.id,
    ticketId: row.ticketId,
    senderRole: row.senderRole === 'admin' ? 'admin' : 'user',
    senderName: row.senderName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

async function hydrateSupportTickets(
  ticketRows: Array<typeof supportTickets.$inferSelect>
): Promise<SupportTicketRecord[]> {
  if (ticketRows.length === 0) return [];
  const ticketIds = ticketRows.map((t) => t.id);
  const userIds = Array.from(new Set(ticketRows.map((t) => t.userId)));

  const [msgRows, userRows] = await Promise.all([
    db
      .select()
      .from(supportMessages)
      .where(inArray(supportMessages.ticketId, ticketIds))
      .orderBy(asc(supportMessages.createdAt)),
    db
      .select({ id: users.id, email: users.email, displayName: users.displayName })
      .from(users)
      .where(inArray(users.id, userIds)),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const msgMap = new Map<number, SupportMessageRecord[]>();
  for (const m of msgRows) {
    const list = msgMap.get(m.ticketId) || [];
    list.push(mapSupportMessageRow(m));
    msgMap.set(m.ticketId, list);
  }

  return ticketRows.map((t) => {
    const owner = userMap.get(t.userId);
    const normalizedType: SupportTicketType = t.type === 'bug' ? 'bug' : 'chat';
    const normalizedStatus: SupportTicketStatus =
      t.status === 'in_progress' || t.status === 'resolved' || t.status === 'closed'
        ? t.status
        : 'open';
    const normalizedPriority: SupportTicketPriority =
      t.priority === 'low' || t.priority === 'high' || t.priority === 'urgent'
        ? t.priority
        : 'normal';

    return {
      id: t.id,
      userId: t.userId,
      userEmail: owner?.email || 'Unknown user',
      userDisplayName: owner?.displayName ?? null,
      type: normalizedType,
      subject: t.subject,
      status: normalizedStatus,
      priority: normalizedPriority,
      pageContext: t.pageContext ?? null,
      errorDetails: t.errorDetails ?? null,
      hasUnreadAdminReply: t.hasUnreadAdminReply,
      hasUnreadUserMessage: t.hasUnreadUserMessage,
      lastMessageAt: t.lastMessageAt.toISOString(),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      messages: msgMap.get(t.id) || [],
    };
  });
}

export async function listUserSupportTickets(userId: number): Promise<SupportTicketRecord[]> {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.userId, userId))
      .orderBy(desc(supportTickets.lastMessageAt));
    return hydrateSupportTickets(rows);
  } catch (error) {
    wrapDbError('list user support tickets', error);
  }
}

export async function listAllSupportTicketsForAdmin(): Promise<SupportTicketRecord[]> {
  try {
    const rows = await db
      .select()
      .from(supportTickets)
      .orderBy(desc(supportTickets.lastMessageAt));
    return hydrateSupportTickets(rows);
  } catch (error) {
    wrapDbError('list admin support tickets', error);
  }
}

export async function createSupportTicket(params: {
  userId: number;
  senderName: string;
  type: SupportTicketType;
  subject: string;
  message: string;
  priority?: SupportTicketPriority;
  pageContext?: string | null;
  errorDetails?: string | null;
}): Promise<SupportTicketRecord> {
  try {
    const now = new Date();
    const inserted = await db
      .insert(supportTickets)
      .values({
        userId: params.userId,
        type: params.type,
        subject: params.subject.trim(),
        status: 'open',
        priority: params.priority || (params.type === 'bug' ? 'high' : 'normal'),
        pageContext: params.pageContext?.trim() || null,
        errorDetails: params.errorDetails?.trim() || null,
        hasUnreadAdminReply: false,
        hasUnreadUserMessage: true,
        lastMessageAt: now,
        updatedAt: now,
      })
      .returning();

    const ticket = inserted[0];
    await db.insert(supportMessages).values({
      ticketId: ticket.id,
      senderUserId: params.userId,
      senderRole: 'user',
      senderName: params.senderName,
      body: params.message.trim(),
    });

    const hydrated = await hydrateSupportTickets([ticket]);
    return hydrated[0];
  } catch (error) {
    wrapDbError('create support ticket', error);
  }
}

export async function addSupportMessage(params: {
  ticketId: number;
  senderUserId: number;
  senderRole: 'user' | 'admin';
  senderName: string;
  body: string;
  enforceUserId?: number;
  preserveAdminUnread?: boolean;
  bumpPriorityIfLower?: SupportTicketPriority;
}): Promise<SupportTicketRecord | null> {
  try {
    const existingRows = await db
      .select()
      .from(supportTickets)
      .where(
        params.enforceUserId !== undefined
          ? and(
              eq(supportTickets.id, params.ticketId),
              eq(supportTickets.userId, params.enforceUserId)
            )
          : eq(supportTickets.id, params.ticketId)
      )
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return null;

    const now = new Date();
    await db.insert(supportMessages).values({
      ticketId: existing.id,
      senderUserId: params.senderUserId,
      senderRole: params.senderRole,
      senderName: params.senderName,
      body: params.body.trim(),
    });

    const nextStatus =
      params.senderRole === 'admin'
        ? params.preserveAdminUnread
          ? existing.status
          : existing.status === 'open'
            ? 'in_progress'
            : existing.status
        : existing.status === 'resolved' || existing.status === 'closed'
          ? 'open'
          : existing.status;

    const priorityRank: Record<string, number> = { low: 1, normal: 2, high: 3, urgent: 4 };
    const nextPriority =
      params.bumpPriorityIfLower &&
      (priorityRank[params.bumpPriorityIfLower] || 0) > (priorityRank[existing.priority] || 0)
        ? params.bumpPriorityIfLower
        : existing.priority;

    const updatedRows = await db
      .update(supportTickets)
      .set({
        status: nextStatus,
        priority: nextPriority,
        hasUnreadAdminReply: params.senderRole === 'admin',
        hasUnreadUserMessage:
          params.senderRole === 'user'
            ? true
            : Boolean(params.preserveAdminUnread && existing.hasUnreadUserMessage),
        lastMessageAt: now,
        updatedAt: now,
      })
      .where(eq(supportTickets.id, existing.id))
      .returning();

    const hydrated = await hydrateSupportTickets(updatedRows);
    return hydrated[0] || null;
  } catch (error) {
    wrapDbError('send support message', error);
  }
}

export async function markSupportTicketRead(params: {
  ticketId: number;
  readerRole: 'user' | 'admin';
  enforceUserId?: number;
}): Promise<boolean> {
  try {
    const updated = await db
      .update(supportTickets)
      .set(
        params.readerRole === 'admin'
          ? { hasUnreadUserMessage: false }
          : { hasUnreadAdminReply: false }
      )
      .where(
        params.enforceUserId !== undefined
          ? and(
              eq(supportTickets.id, params.ticketId),
              eq(supportTickets.userId, params.enforceUserId)
            )
          : eq(supportTickets.id, params.ticketId)
      )
      .returning({ id: supportTickets.id });
    return updated.length > 0;
  } catch (error) {
    wrapDbError('mark support ticket read', error);
  }
}

export async function updateSupportTicketByAdmin(
  ticketId: number,
  patch: { status?: SupportTicketStatus; priority?: SupportTicketPriority }
): Promise<SupportTicketRecord | null> {
  try {
    const updateValues: Partial<typeof supportTickets.$inferInsert> = {
      hasUnreadUserMessage: false,
      updatedAt: new Date(),
    };
    if (patch.status) updateValues.status = patch.status;
    if (patch.priority) updateValues.priority = patch.priority;

    const updatedRows = await db
      .update(supportTickets)
      .set(updateValues)
      .where(eq(supportTickets.id, ticketId))
      .returning();

    if (!updatedRows[0]) return null;
    const hydrated = await hydrateSupportTickets(updatedRows);
    return hydrated[0] || null;
  } catch (error) {
    wrapDbError('update support ticket', error);
  }
}

export async function getSupportTicketOwnerId(ticketId: number): Promise<number | null> {
  try {
    const rows = await db
      .select({ userId: supportTickets.userId })
      .from(supportTickets)
      .where(eq(supportTickets.id, ticketId))
      .limit(1);
    return rows[0]?.userId ?? null;
  } catch (error) {
    wrapDbError('get support ticket owner', error);
  }
}
