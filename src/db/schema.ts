import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type {
  AtsAnalysisData,
  InterviewPrepData,
  JobAnalysisData,
  MasterProfileData,
  MasterResumeAtsAudit,
  MissingInfoPrompt,
  ScreeningAnswerItem,
  TailoredResumeContent,
} from '../types/career.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  isDisabled: boolean('is_disabled').default(false).notNull(),
  plan: text('plan').default('free').notNull(),
  planStatus: text('plan_status').default('active').notNull(),
  planExpiresAt: timestamp('plan_expires_at'),
  billingProvider: text('billing_provider'),
  billingCustomerId: text('billing_customer_id'),
  billingSubscriptionId: text('billing_subscription_id'),
  bulletRewritesCount: integer('bullet_rewrites_count').default(0).notNull(),
  masterAtsChecksCount: integer('master_ats_checks_count').default(0).notNull(),
  lastActiveAt: timestamp('last_active_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey(),
  siteName: text('site_name').default('ApplyDesk.ai').notNull(),
  siteTagline: text('site_tagline').default('Personal Recruitment Workspace').notNull(),
  announcementBanner: text('announcement_banner').default('').notNull(),
  maintenanceMode: boolean('maintenance_mode').default(false).notNull(),
  allowNewSignups: boolean('allow_new_signups').default(true).notNull(),
  enableMasterAtsScore: boolean('enable_master_ats_score').default(true).notNull(),
  enableJobProcessing: boolean('enable_job_processing').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const masterProfiles = pgTable('master_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  profileData: jsonb('profile_data').$type<MasterProfileData>().notNull(),
  isVerified: boolean('is_verified').default(false).notNull(),
  uploadedCvName: text('uploaded_cv_name'),
  uploadedCvRawText: text('uploaded_cv_raw_text'),
  uploadedCvAt: timestamp('uploaded_cv_at'),
  masterAtsScore: integer('master_ats_score'),
  masterAtsAudit: jsonb('master_ats_audit').$type<MasterResumeAtsAudit | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobs = pgTable('jobs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  company: text('company').notNull(),
  jobTitle: text('job_title').notNull(),
  jobUrl: text('job_url'),
  normalizedUrl: text('normalized_url'),
  rawDescription: text('raw_description').notNull(),
  jobCategory: text('job_category').notNull(),
  location: text('location').notNull(),
  workMode: text('work_mode').notNull(),
  employmentType: text('employment_type').notNull(),
  salaryRange: text('salary_range').notNull(),
  analysisData: jsonb('analysis_data').$type<JobAnalysisData>().notNull(),
  status: text('status').default('Job Identified').notNull(),
  atsScore: integer('ats_score'),
  appliedDate: text('applied_date'),
  followUpDate: text('follow_up_date'),
  interviewStatus: text('interview_status'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tailoredResumes = pgTable('tailored_resumes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').default(1).notNull(),
  fileBaseName: text('file_base_name').notNull(),
  resumeContent: jsonb('resume_content').$type<TailoredResumeContent>().notNull(),
  whatChanged: text('what_changed').notNull(),
  changeHighlights: jsonb('change_highlights').$type<string[]>().notNull(),
  atsAnalysis: jsonb('ats_analysis').$type<AtsAnalysisData>().notNull(),
  atsScore: integer('ats_score').notNull(),
  focusNotes: text('focus_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const coverLetters = pgTable('cover_letters', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fileBaseName: text('file_base_name').notNull(),
  subject: text('subject').notNull(),
  salutation: text('salutation').notNull(),
  paragraphs: jsonb('paragraphs').$type<string[]>().notNull(),
  signOff: text('sign_off').notNull(),
  fullText: text('full_text').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const applicationPreps = pgTable('application_preps', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  screeningItems: jsonb('screening_items').$type<ScreeningAnswerItem[]>().notNull(),
  missingInfoPrompts: jsonb('missing_info_prompts').$type<MissingInfoPrompt[]>().notNull(),
  userApproved: boolean('user_approved').default(false).notNull(),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const interviewPreps = pgTable('interview_preps', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  jobId: integer('job_id')
    .references(() => jobs.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  prepData: jsonb('prep_data').$type<InterviewPrepData>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').default('chat').notNull(),
  subject: text('subject').notNull(),
  status: text('status').default('open').notNull(),
  priority: text('priority').default('normal').notNull(),
  pageContext: text('page_context'),
  errorDetails: text('error_details'),
  hasUnreadAdminReply: boolean('has_unread_admin_reply').default(false).notNull(),
  hasUnreadUserMessage: boolean('has_unread_user_message').default(true).notNull(),
  lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supportMessages = pgTable('support_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => supportTickets.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id').references(() => users.id, { onDelete: 'set null' }),
  senderRole: text('sender_role').notNull(),
  senderName: text('sender_name').notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  masterProfile: one(masterProfiles, {
    fields: [users.id],
    references: [masterProfiles.userId],
  }),
  jobs: many(jobs),
  tailoredResumes: many(tailoredResumes),
  coverLetters: many(coverLetters),
  applicationPreps: many(applicationPreps),
  interviewPreps: many(interviewPreps),
  supportTickets: many(supportTickets),
}));

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  user: one(users, {
    fields: [jobs.userId],
    references: [users.id],
  }),
  tailoredResumes: many(tailoredResumes),
  coverLetter: one(coverLetters, {
    fields: [jobs.id],
    references: [coverLetters.jobId],
  }),
  applicationPrep: one(applicationPreps, {
    fields: [jobs.id],
    references: [applicationPreps.jobId],
  }),
  interviewPrep: one(interviewPreps, {
    fields: [jobs.id],
    references: [interviewPreps.jobId],
  }),
}));

export const tailoredResumesRelations = relations(tailoredResumes, ({ one }) => ({
  user: one(users, {
    fields: [tailoredResumes.userId],
    references: [users.id],
  }),
  job: one(jobs, {
    fields: [tailoredResumes.jobId],
    references: [jobs.id],
  }),
}));

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
  user: one(users, {
    fields: [supportTickets.userId],
    references: [users.id],
  }),
  messages: many(supportMessages),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
  ticket: one(supportTickets, {
    fields: [supportMessages.ticketId],
    references: [supportTickets.id],
  }),
}));
