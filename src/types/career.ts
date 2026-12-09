export type ApplicationStatus =
  | 'Job Identified'
  | 'Under Analysis'
  | 'Resume Generated'
  | 'Ready to Apply'
  | 'Applied'
  | 'Assessment'
  | 'Interview Scheduled'
  | 'Rejected'
  | 'Offer Received';

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Job Identified',
  'Under Analysis',
  'Resume Generated',
  'Ready to Apply',
  'Applied',
  'Assessment',
  'Interview Scheduled',
  'Rejected',
  'Offer Received',
];

export interface ExperienceItem {
  id: string;
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bullets: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  graduationYear: string;
  location?: string;
  details?: string;
}

export interface ScreeningDefaults {
  noticePeriod: string;
  currentLocation: string;
  workAuthorization: string;
  expectedCompensation: string;
  willingToRelocate: string;
  preferredWorkModes: string[];
}

export interface LanguageEntry {
  language: string;
  proficiency: string;
  cefrLevel?: string;
}

export interface RegionalProfileDetails {
  nationality?: string;
  visaStatus?: string;
  drivingLicence?: string;
  availability?: string;
  dateOfBirth?: string;
  gender?: string;
  languages?: LanguageEntry[];
}

export interface MasterProfileData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  portfolioUrl: string;
  headline: string;
  summary: string;
  photoDataUrl?: string | null;
  showEuropassPhoto?: boolean;
  regionalDetails?: RegionalProfileDetails;
  targetMarkets: string[];
  targetRoleCategories: string[];
  screeningDefaults: ScreeningDefaults;
  experience: ExperienceItem[];
  education: EducationItem[];
  skills: {
    core: string[];
    tools: string[];
    domain: string[];
  };
  certifications: string[];
  additionalExperience: string[];
}

export interface MasterResumeAtsAudit {
  overallScore: number;
  readinessLabel: 'ATS Ready' | 'Strong Foundation' | 'Needs Refinement' | 'Incomplete Profile';
  disclaimer: string;
  summaryFeedback: string;
  breakdown: {
    contactAndStructure: number;
    summaryClarity: number;
    experienceImpact: number;
    skillsCoverage: number;
    educationAndCompleteness: number;
  };
  strengths: string[];
  improvements: string[];
  missingSections: string[];
  evaluatedAt: string;
}

export interface MasterProfileRecord {
  id: number;
  userId: number;
  profileData: MasterProfileData;
  isVerified: boolean;
  uploadedCvName: string | null;
  uploadedCvAt: string | null;
  masterAtsScore: number | null;
  masterAtsAudit: MasterResumeAtsAudit | null;
  updatedAt: string;
}

export interface SiteSettings {
  siteName: string;
  siteTagline: string;
  announcementBanner: string;
  maintenanceMode: boolean;
  allowNewSignups: boolean;
  enableMasterAtsScore: boolean;
  enableJobProcessing: boolean;
  updatedAt: string;
}

export type PlanTier = 'free' | 'pro_monthly' | 'job_pass' | 'lifetime';
export type PlanStatus = 'active' | 'canceled' | 'expired';

export interface BillingUsageSummary {
  plan: PlanTier;
  planLabel: string;
  planStatus: PlanStatus;
  planExpiresAt: string | null;
  isPaidActive: boolean;
  isAdminBypass: boolean;
  checkoutConfigured: boolean;
  supportEmail: string;
  usage: {
    jobsUsed: number;
    jobsLimit: number | null;
    bulletRewritesUsed: number;
    bulletRewritesLimit: number | null;
    masterAtsChecksUsed: number;
    masterAtsChecksLimit: number | null;
  };
}

export interface AdminUserSummary {
  id: number;
  email: string;
  displayName: string | null;
  isDisabled: boolean;
  isAdmin: boolean;
  plan: PlanTier;
  planStatus: PlanStatus;
  planExpiresAt: string | null;
  createdAt: string;
  lastActiveAt: string | null;
  isVerified: boolean;
  uploadedCvName: string | null;
  masterAtsScore: number | null;
  jobsCount: number;
  resumesCount: number;
  appliedCount: number;
  avgJobAtsScore: number | null;
}

export interface AdminActivityItem {
  id: number;
  userEmail: string;
  company: string;
  jobTitle: string;
  jobCategory: string;
  status: ApplicationStatus;
  atsScore: number | null;
  createdAt: string;
}

export interface AdminDailyPoint {
  date: string;
  newUsers: number;
  jobsAnalyzed: number;
  resumesGenerated: number;
}

export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    paidUsers: number;
    verifiedProfiles: number;
    disabledUsers: number;
    activeUsersLast7Days: number;
    totalJobsAnalyzed: number;
    totalResumesGenerated: number;
    totalCoverLetters: number;
    totalApplicationsSubmitted: number;
    totalInterviews: number;
    totalOffers: number;
    avgTailoredAtsScore: number | null;
    avgMasterAtsScore: number | null;
    openSupportTickets: number;
    openBugReports: number;
    unreadSupportTickets: number;
  };
  statusBreakdown: Array<{ status: ApplicationStatus; count: number }>;
  categoryBreakdown: Array<{ category: string; count: number; avgScore: number | null }>;
  dailyTrend: AdminDailyPoint[];
  users: AdminUserSummary[];
  recentActivity: AdminActivityItem[];
  siteSettings: SiteSettings;
}

export type SupportTicketType = 'chat' | 'bug';
export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type SupportTicketPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface SupportMessageRecord {
  id: number;
  ticketId: number;
  senderRole: 'user' | 'admin';
  senderName: string;
  body: string;
  createdAt: string;
}

export interface SupportTicketRecord {
  id: number;
  userId: number;
  userEmail: string;
  userDisplayName: string | null;
  type: SupportTicketType;
  subject: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  pageContext: string | null;
  errorDetails: string | null;
  hasUnreadAdminReply: boolean;
  hasUnreadUserMessage: boolean;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessageRecord[];
}

export interface JobAnalysisData {
  company: string;
  jobTitle: string;
  jobCategory: string;
  location: string;
  workMode: string;
  employmentType: string;
  salaryRange: string;
  experienceRequired: string;
  qualificationsRequired: string[];
  mandatorySkills: string[];
  preferredSkills: string[];
  atsKeywords: string[];
  responsibilities: string[];
  expectedCompetencies: string[];
  roleSummary: string;
}

export interface TailoredResumeContent {
  fullName: string;
  headline: string;
  contactLine: string;
  photoDataUrl?: string | null;
  showEuropassPhoto?: boolean;
  regionalDetails?: RegionalProfileDetails;
  professionalSummary: string;
  coreCompetencies: string[];
  toolsAndTechnical: string[];
  experience: Array<{
    company: string;
    title: string;
    location: string;
    dateRange: string;
    bullets: string[];
  }>;
  education: Array<{
    institution: string;
    degree: string;
    graduationYear: string;
    details?: string;
  }>;
  additionalExperience: string[];
  certifications: string[];
}

export interface AtsAnalysisData {
  overallScore: number;
  disclaimer: string;
  suitabilityVerdict: 'Strong Fit' | 'Moderate Fit' | 'Stretch Fit' | 'Not Recommended';
  suitabilityExplanation: string;
  breakdown: {
    experienceMatch: number;
    technicalSkillsMatch: number;
    softSkillsMatch: number;
    qualificationMatch: number;
    marketFitMatch: number;
  };
  matchedKeywords: string[];
  missingKeywords: string[];
  potentialGaps: string[];
  recommendedImprovements: string[];
}

export interface TailoredResumeRecord {
  id: number;
  jobId: number;
  version: number;
  fileBaseName: string;
  resumeContent: TailoredResumeContent;
  whatChanged: string;
  changeHighlights: string[];
  atsAnalysis: AtsAnalysisData;
  atsScore: number;
  focusNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CoverLetterRecord {
  id: number;
  jobId: number;
  fileBaseName: string;
  subject: string;
  salutation: string;
  paragraphs: string[];
  signOff: string;
  fullText: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScreeningAnswerItem {
  id: string;
  question: string;
  suggestedAnswer: string;
  sourceEvidence: string;
  needsUserInput: boolean;
  missingFieldReason?: string;
  userEditedAnswer?: string;
}

export interface MissingInfoPrompt {
  id: string;
  fieldLabel: string;
  reason: string;
  userValue: string;
}

export interface ApplicationPrepRecord {
  id: number;
  jobId: number;
  screeningItems: ScreeningAnswerItem[];
  missingInfoPrompts: MissingInfoPrompt[];
  userApproved: boolean;
  approvedAt: string | null;
  updatedAt: string;
}

export interface InterviewPrepData {
  roleBrief: string;
  behavioralQuestions: Array<{
    question: string;
    competency: string;
    starOutline: {
      situation: string;
      task: string;
      action: string;
      result: string;
    };
    sourceExperience: string;
  }>;
  gapQuestions: Array<{
    question: string;
    gapArea: string;
    honestFramingStrategy: string;
  }>;
  questionsToAskInterviewer: string[];
  preparationChecklist: string[];
}

export interface InterviewPrepRecord {
  id: number;
  jobId: number;
  prepData: InterviewPrepData;
  createdAt: string;
  updatedAt: string;
}

export interface JobRecord {
  id: number;
  company: string;
  jobTitle: string;
  jobUrl: string | null;
  rawDescription: string;
  jobCategory: string;
  location: string;
  workMode: string;
  employmentType: string;
  salaryRange: string;
  analysisData: JobAnalysisData;
  status: ApplicationStatus;
  atsScore: number | null;
  appliedDate: string | null;
  followUpDate: string | null;
  interviewStatus: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  latestResume?: TailoredResumeRecord | null;
  resumes?: TailoredResumeRecord[];
  coverLetter?: CoverLetterRecord | null;
  applicationPrep?: ApplicationPrepRecord | null;
  interviewPrep?: InterviewPrepRecord | null;
}

export interface DashboardStats {
  totalJobsAnalysed: number;
  resumesGenerated: number;
  applicationsSubmitted: number;
  interviewsReceived: number;
  offersReceived: number;
}
