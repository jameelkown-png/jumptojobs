import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  FileText,
  Loader2,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useAuth } from './context/AuthContext.tsx';
import { apiRequest } from './lib/api.ts';
import type {
  BillingUsageSummary,
  DashboardStats,
  JobRecord,
  MasterProfileRecord,
  SiteSettings,
} from './types/career.ts';
import type { ResumeTemplateId } from './lib/atsScorer.ts';
import { LoginLandingView, type LoginScreenView } from './components/LoginLandingView.tsx';
import { LogoutConfirmModal, SessionTimeoutModal } from './components/LogoutConfirmModal.tsx';
import { ResumeBuilderWorkspace } from './components/ResumeBuilderWorkspace.tsx';
import { JobIntakePanel } from './components/JobIntakePanel.tsx';
import { DocumentsLibraryView } from './components/DocumentsLibraryView.tsx';
import { JobTrackerView } from './components/JobTrackerView.tsx';
import { InterviewPrepView } from './components/InterviewPrepView.tsx';
import { ProfileSettingsView } from './components/ProfileSettingsView.tsx';
import { JobWorkspaceModal, type WorkspaceTab } from './components/JobWorkspaceModal.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';
import { LegalDocsModal, type LegalDocTab } from './components/LegalDocsModal.tsx';
import { UpgradeModal } from './components/PricingSection.tsx';
import {
  CustomerSupportWidget,
  type BugPrefillPayload,
} from './components/CustomerSupportWidget.tsx';

type WorkspaceSection =
  | 'builder'
  | 'add_job'
  | 'applications'
  | 'cover_letters'
  | 'interview_prep'
  | 'settings'
  | 'admin_console';

interface AppHistoryState {
  histIdx: number;
  section: WorkspaceSection;
  jobId: number | null;
  jobTab: WorkspaceTab;
  loginView: LoginScreenView;
}

const ADMIN_ACCOUNT_EMAIL = 'jameelkown@gmail.com';
const INACTIVITY_WARNING_MS = 28 * 60 * 1000;
const INACTIVITY_LOGOUT_MS = 30 * 60 * 1000;

const SECTION_TO_PATH: Record<WorkspaceSection, string> = {
  builder: '/builder',
  add_job: '/job-tailoring',
  applications: '/applications',
  cover_letters: '/cover-letters',
  interview_prep: '/interview-prep',
  settings: '/settings',
  admin_console: '/admin',
};

const PATH_TO_SECTION: Record<string, WorkspaceSection> = {
  '/': 'builder',
  '/builder': 'builder',
  '/job-tailoring': 'add_job',
  '/applications': 'applications',
  '/cover-letters': 'cover_letters',
  '/interview-prep': 'interview_prep',
  '/settings': 'settings',
  '/admin': 'admin_console',
};

const LOGIN_VIEW_TO_PATH: Record<LoginScreenView, string> = {
  signin: '/login',
  signup: '/signup',
  reset: '/reset-password',
};

const PATH_TO_LOGIN_VIEW: Record<string, LoginScreenView> = {
  '/login': 'signin',
  '/signup': 'signup',
  '/reset-password': 'reset',
};

const VALID_JOB_TABS: readonly WorkspaceTab[] = [
  'resume',
  'ats',
  'cover_letter',
  'assistant',
  'brief',
];

function parseLocationRoute(): {
  section: WorkspaceSection;
  jobId: number | null;
  jobTab: WorkspaceTab;
  loginView: LoginScreenView;
} {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);

  const section = PATH_TO_SECTION[pathname] || 'builder';
  const loginView = PATH_TO_LOGIN_VIEW[pathname] || 'signin';

  const rawJob = params.get('job');
  const parsedJob = rawJob ? Number(rawJob) : NaN;
  const jobId = Number.isInteger(parsedJob) && parsedJob > 0 ? parsedJob : null;

  const rawTab = params.get('tab') as WorkspaceTab | null;
  const jobTab: WorkspaceTab =
    rawTab && VALID_JOB_TABS.includes(rawTab) ? rawTab : 'resume';

  return { section, jobId, jobTab, loginView };
}

function buildWorkspaceUrl(
  section: WorkspaceSection,
  jobId: number | null,
  jobTab: WorkspaceTab
): string {
  const basePath = SECTION_TO_PATH[section] || '/builder';
  if (jobId !== null) {
    const params = new URLSearchParams();
    params.set('job', String(jobId));
    if (jobTab !== 'resume') {
      params.set('tab', jobTab);
    }
    return `${basePath}?${params.toString()}`;
  }
  return basePath;
}

const EMPTY_STATS: DashboardStats = {
  totalJobsAnalysed: 0,
  resumesGenerated: 0,
  applicationsSubmitted: 0,
  interviewsReceived: 0,
  offersReceived: 0,
};

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'ApplyDesk.ai',
  siteTagline: 'AI Resume Builder Engineered to Beat the ATS',
  announcementBanner: '',
  maintenanceMode: false,
  allowNewSignups: true,
  enableMasterAtsScore: true,
  enableJobProcessing: true,
  updatedAt: '',
};

const WORKSPACE_TABS: Array<{
  id: WorkspaceSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'builder', label: 'Resume Builder', icon: FileText },
  { id: 'add_job', label: 'Job Tailoring', icon: FilePlus2 },
  { id: 'applications', label: 'Applications', icon: Briefcase },
  { id: 'cover_letters', label: 'Cover Letters', icon: Mail },
  { id: 'interview_prep', label: 'Interview Prep', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export default function App() {
  const {
    user,
    loading: authLoading,
    authError,
    isPasswordAccount,
    isGoogleAccount,
    sendVerificationEmail,
    changePassword,
    logout,
  } = useAuth();

  const initialRoute = useRef(parseLocationRoute()).current;

  const [workspaceSection, setWorkspaceSection] = useState<WorkspaceSection>(initialRoute.section);
  const [loginView, setLoginView] = useState<LoginScreenView>(initialRoute.loginView);
  const [workspaceJobId, setWorkspaceJobId] = useState<number | null>(initialRoute.jobId);
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<WorkspaceTab>(
    initialRoute.jobTab
  );

  // Track genuine browser history index for accurate Back / Forward controls
  const [histIdx, setHistIdx] = useState<number>(() => {
    const existing = window.history.state as Partial<AppHistoryState> | null;
    return typeof existing?.histIdx === 'number' && existing.histIdx >= 0 ? existing.histIdx : 0;
  });
  const [maxHistIdx, setMaxHistIdx] = useState<number>(() => {
    const existing = window.history.state as Partial<AppHistoryState> | null;
    return typeof existing?.histIdx === 'number' && existing.histIdx >= 0 ? existing.histIdx : 0;
  });
  const histIdxRef = useRef(histIdx);
  histIdxRef.current = histIdx;

  const [activeTemplate, setActiveTemplate] = useState<ResumeTemplateId>('modern_blue');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [bootstrapping, setBootstrapping] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [billing, setBilling] = useState<BillingUsageSummary | null>(null);
  const [profile, setProfile] = useState<MasterProfileRecord | null>(null);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [jobs, setJobs] = useState<JobRecord[]>([]);

  const [legalTab, setLegalTab] = useState<LegalDocTab | null>(null);
  const [upgradeModal, setUpgradeModal] = useState<{ open: boolean; reason?: string | null }>({
    open: false,
    reason: null,
  });

  // Security states: explicit sign-out confirmation + inactivity session timeout
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [timeoutWarningOpen, setTimeoutWarningOpen] = useState(false);
  const [timeoutSecondsLeft, setTimeoutSecondsLeft] = useState(120);
  const lastActivityRef = useRef<number>(Date.now());

  const [bugReportRequest, setBugReportRequest] = useState<{
    id: number;
    payload: BugPrefillPayload;
  } | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: 'success' | 'error';
  } | null>(null);

  const triggerBugReport = useCallback((payload: BugPrefillPayload) => {
    setBugReportRequest({ id: Date.now(), payload });
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  // Push or replace browser history state cleanly so normal Back & Forward work everywhere
  const commitHistory = useCallback(
    (
      next: {
        section: WorkspaceSection;
        jobId: number | null;
        jobTab: WorkspaceTab;
        loginView: LoginScreenView;
      },
      url: string,
      mode: 'push' | 'replace' = 'push'
    ) => {
      if (mode === 'replace') {
        const state: AppHistoryState = {
          histIdx: histIdxRef.current,
          ...next,
        };
        window.history.replaceState(state, '', url);
        return;
      }
      const nextIdx = histIdxRef.current + 1;
      const state: AppHistoryState = {
        histIdx: nextIdx,
        ...next,
      };
      window.history.pushState(state, '', url);
      histIdxRef.current = nextIdx;
      setHistIdx(nextIdx);
      setMaxHistIdx(nextIdx);
    },
    []
  );

  // Initialize history state on first load and listen to browser Back / Forward (popstate)
  useEffect(() => {
    const currentState = window.history.state as Partial<AppHistoryState> | null;
    if (typeof currentState?.histIdx !== 'number') {
      const initialState: AppHistoryState = {
        histIdx: 0,
        section: initialRoute.section,
        jobId: initialRoute.jobId,
        jobTab: initialRoute.jobTab,
        loginView: initialRoute.loginView,
      };
      window.history.replaceState(initialState, '', window.location.pathname + window.location.search);
    }

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as Partial<AppHistoryState> | null;
      const parsed = parseLocationRoute();

      const nextSection = state?.section || parsed.section;
      const nextJobId = state && 'jobId' in state ? (state.jobId ?? null) : parsed.jobId;
      const nextJobTab = state?.jobTab || parsed.jobTab;
      const nextLoginView = state?.loginView || parsed.loginView;
      const nextIdx = typeof state?.histIdx === 'number' ? state.histIdx : 0;

      histIdxRef.current = nextIdx;
      setHistIdx(nextIdx);
      setMaxHistIdx((prev) => Math.max(prev, nextIdx));
      setWorkspaceSection(nextSection);
      setWorkspaceJobId(nextJobId);
      setWorkspaceInitialTab(nextJobTab);
      setLoginView(nextLoginView);
      setMobileMenuOpen(false);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [initialRoute]);

  // Sync URL with authenticated vs unauthenticated state once Firebase Auth resolves
  useEffect(() => {
    if (authLoading) return;
    const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
    if (!user) {
      if (!PATH_TO_LOGIN_VIEW[pathname]) {
        commitHistory(
          {
            section: 'builder',
            jobId: null,
            jobTab: 'resume',
            loginView,
          },
          LOGIN_VIEW_TO_PATH[loginView],
          'replace'
        );
      }
    } else {
      if (PATH_TO_LOGIN_VIEW[pathname] || pathname === '/') {
        const targetUrl = buildWorkspaceUrl(workspaceSection, workspaceJobId, workspaceInitialTab);
        commitHistory(
          {
            section: workspaceSection,
            jobId: workspaceJobId,
            jobTab: workspaceInitialTab,
            loginView: 'signin',
          },
          targetUrl,
          'replace'
        );
      }
    }
  }, [
    authLoading,
    user?.uid,
    loginView,
    workspaceSection,
    workspaceJobId,
    workspaceInitialTab,
    commitHistory,
  ]);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Fetch public live site settings
  useEffect(() => {
    let active = true;
    fetch('/api/site-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SiteSettings | null) => {
        if (active && data && typeof data.siteName === 'string') {
          setSiteSettings(data);
        }
      })
      .catch(() => {
        // Fallback to defaults
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const brand = siteSettings.siteName?.trim() || 'ApplyDesk.ai';
    document.title = user
      ? `${brand} — Workspace`
      : `Sign In — ${brand}`;
  }, [siteSettings.siteName, user]);

  const refreshBilling = useCallback(async () => {
    if (!user) return;
    try {
      const next = await apiRequest<BillingUsageSummary>('/api/billing/status');
      setBilling(next);
    } catch {
      // Non-fatal background refresh
    }
  }, [user]);

  const loadWorkspace = useCallback(async () => {
    setBootstrapping(true);
    setLoadError(null);
    try {
      const data = await apiRequest<{
        isAdmin?: boolean;
        siteSettings?: SiteSettings;
        billing?: BillingUsageSummary;
        profile: MasterProfileRecord;
        stats: DashboardStats;
        jobs: JobRecord[];
      }>('/api/bootstrap');
      setIsAdmin(Boolean(data.isAdmin));
      if (data.siteSettings) {
        setSiteSettings(data.siteSettings);
      }
      if (data.billing) {
        setBilling(data.billing);
      }
      setProfile(data.profile);
      setStats(data.stats);
      setJobs(data.jobs);
    } catch (error: unknown) {
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load your cloud workspace.'
      );
    } finally {
      setBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    setProfile(null);
    setBilling(null);
    setJobs([]);
    setStats(EMPTY_STATS);
    setIsAdmin(false);
    setLoadError(null);
    setLogoutConfirmOpen(false);
    setTimeoutWarningOpen(false);
    if (user) {
      lastActivityRef.current = Date.now();
      void loadWorkspace();
    } else {
      setWorkspaceJobId(null);
      if (workspaceSection === 'admin_console') {
        setWorkspaceSection('builder');
      }
    }
  }, [user?.uid, loadWorkspace]);

  // Show confirmation banner when returning from checkout
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') === 'success') {
      showToast('Thank you for upgrading! Your plan status is updating now.', 'success');
      const cleanUrl = user
        ? buildWorkspaceUrl(workspaceSection, workspaceJobId, workspaceInitialTab)
        : LOGIN_VIEW_TO_PATH[loginView];
      commitHistory(
        {
          section: workspaceSection,
          jobId: workspaceJobId,
          jobTab: workspaceInitialTab,
          loginView,
        },
        cleanUrl,
        'replace'
      );
    }
  }, [showToast, user, workspaceSection, workspaceJobId, workspaceInitialTab, loginView, commitHistory]);

  const isAdminAccountEmail =
    user?.email?.trim().toLowerCase() === ADMIN_ACCOUNT_EMAIL;
  const canAccessAdmin = Boolean(user && isAdmin && isAdminAccountEmail);
  const showUserSupportControls = Boolean(user && !isAdmin && !isAdminAccountEmail);

  useEffect(() => {
    if (workspaceSection === 'admin_console' && !canAccessAdmin && !bootstrapping) {
      setWorkspaceSection('builder');
    }
  }, [workspaceSection, canAccessAdmin, bootstrapping]);

  // Navigation helpers backed by genuine browser History API
  const navigateToSection = useCallback(
    (nextSection: WorkspaceSection) => {
      setMobileMenuOpen(false);
      if (nextSection === workspaceSection && workspaceJobId === null) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setWorkspaceSection(nextSection);
      setWorkspaceJobId(null);
      commitHistory(
        {
          section: nextSection,
          jobId: null,
          jobTab: 'resume',
          loginView: 'signin',
        },
        buildWorkspaceUrl(nextSection, null, 'resume'),
        'push'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [workspaceSection, workspaceJobId, commitHistory]
  );

  const navigateLoginView = useCallback(
    (nextView: LoginScreenView) => {
      if (nextView === loginView) return;
      setLoginView(nextView);
      commitHistory(
        {
          section: 'builder',
          jobId: null,
          jobTab: 'resume',
          loginView: nextView,
        },
        LOGIN_VIEW_TO_PATH[nextView],
        'push'
      );
    },
    [loginView, commitHistory]
  );

  const openJobWorkspace = useCallback(
    (job: JobRecord, tab: WorkspaceTab = 'resume') => {
      setWorkspaceInitialTab(tab);
      setWorkspaceJobId(job.id);
      commitHistory(
        {
          section: workspaceSection,
          jobId: job.id,
          jobTab: tab,
          loginView: 'signin',
        },
        buildWorkspaceUrl(workspaceSection, job.id, tab),
        'push'
      );
    },
    [workspaceSection, commitHistory]
  );

  const openJobById = useCallback(
    (jobId: number, tab: WorkspaceTab = 'resume') => {
      setWorkspaceInitialTab(tab);
      setWorkspaceJobId(jobId);
      commitHistory(
        {
          section: workspaceSection,
          jobId,
          jobTab: tab,
          loginView: 'signin',
        },
        buildWorkspaceUrl(workspaceSection, jobId, tab),
        'push'
      );
    },
    [workspaceSection, commitHistory]
  );

  const closeJobWorkspace = useCallback(() => {
    setWorkspaceJobId(null);
    commitHistory(
      {
        section: workspaceSection,
        jobId: null,
        jobTab: 'resume',
        loginView: 'signin',
      },
      buildWorkspaceUrl(workspaceSection, null, 'resume'),
      'push'
    );
  }, [workspaceSection, commitHistory]);

  // Confirmed Sign-Out handler (wipes private in-memory state + resets to /login)
  const performConfirmedSignOut = useCallback(
    async (noticeMessage?: string) => {
      setLogoutConfirmOpen(false);
      setTimeoutWarningOpen(false);
      setMobileMenuOpen(false);
      setProfile(null);
      setBilling(null);
      setJobs([]);
      setStats(EMPTY_STATS);
      setIsAdmin(false);
      setWorkspaceJobId(null);
      setWorkspaceSection('builder');
      setLoginView('signin');
      setSessionNotice(noticeMessage || 'You have been securely signed out.');

      // Reset browser history entry to /login so navigating Back cannot surface stale views
      const resetState: AppHistoryState = {
        histIdx: 0,
        section: 'builder',
        jobId: null,
        jobTab: 'resume',
        loginView: 'signin',
      };
      window.history.replaceState(resetState, '', '/login');
      histIdxRef.current = 0;
      setHistIdx(0);
      setMaxHistIdx(0);

      await logout();
    },
    [logout]
  );

  const requestSignOut = useCallback(() => {
    setMobileMenuOpen(false);
    setLogoutConfirmOpen(true);
  }, []);

  // Inactivity session timeout monitor (28m warning, 30m automatic sign-out)
  useEffect(() => {
    if (!user) return;
    lastActivityRef.current = Date.now();

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 4000) {
        lastActivityRef.current = now;
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));

    const interval = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= INACTIVITY_LOGOUT_MS) {
        void performConfirmedSignOut(
          'You were automatically signed out after 30 minutes of inactivity to protect your account.'
        );
      } else if (idleMs >= INACTIVITY_WARNING_MS) {
        const remaining = Math.max(1, Math.ceil((INACTIVITY_LOGOUT_MS - idleMs) / 1000));
        setTimeoutSecondsLeft(remaining);
        setTimeoutWarningOpen(true);
      } else {
        setTimeoutWarningOpen(false);
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      window.clearInterval(interval);
    };
  }, [user?.uid, performConfirmedSignOut]);

  const handleStaySignedIn = () => {
    lastActivityRef.current = Date.now();
    setTimeoutWarningOpen(false);
  };

  const handleJobCreated = (newJob: JobRecord, nextStats: DashboardStats) => {
    setJobs((prev) => [newJob, ...prev]);
    setStats(nextStats);
    openJobById(newJob.id, 'resume');
    void refreshBilling();
  };

  const handleJobUpdated = (updated: JobRecord, nextStats?: DashboardStats) => {
    setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    if (nextStats) setStats(nextStats);
  };

  const handleJobDeleted = (jobId: number, nextStats: DashboardStats) => {
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    setStats(nextStats);
    if (workspaceJobId === jobId) {
      closeJobWorkspace();
    }
    void refreshBilling();
  };

  const handleOpenUpgrade = (reason?: string) => {
    setUpgradeModal({ open: true, reason: reason || null });
  };

  const handleAccountDeleted = async () => {
    await performConfirmedSignOut(
      'Your account and stored career data have been permanently deleted.'
    );
  };

  const activeWorkspaceJob = jobs.find((j) => j.id === workspaceJobId) || null;
  const brandName = siteSettings.siteName?.trim() || 'ApplyDesk.ai';
  const masterAtsEnabled = siteSettings.enableMasterAtsScore || canAccessAdmin;
  const currentPageLabel =
    WORKSPACE_TABS.find((t) => t.id === workspaceSection)?.label ||
    (workspaceSection === 'admin_console' ? 'Admin Console' : 'Workspace');
  const isProfileEmpty = Boolean(
    profile &&
      !profile.profileData.summary?.trim() &&
      profile.profileData.experience.length === 0 &&
      profile.profileData.education.length === 0 &&
      profile.profileData.skills.core.length === 0 &&
      profile.profileData.skills.tools.length === 0 &&
      profile.profileData.skills.domain.length === 0
  );

  const canGoBack = histIdx > 0;
  const canGoForward = histIdx < maxHistIdx;

  // 1. Auth Initialization Screen (prevents flashing login or workspace while checking session)
  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAFAFA] dark:bg-[#09090B] text-[#0A0A0A] dark:text-[#FAFAFA] gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#4D70EB]" />
        <p className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
          Verifying your session...
        </p>
      </div>
    );
  }

  // 2. Unauthenticated Entry Screen — Login & Social Sign-In Options ONLY
  if (!user) {
    return (
      <>
        <LoginLandingView
          brandName={brandName}
          view={loginView}
          selectedTemplateId={activeTemplate}
          allowNewSignups={siteSettings.allowNewSignups}
          sessionNotice={sessionNotice}
          onDismissNotice={() => setSessionNotice(null)}
          onSelectTemplate={setActiveTemplate}
          onChangeView={navigateLoginView}
          onAuthSuccess={(completedMode) => {
            setSessionNotice(null);
            if (completedMode === 'signup') {
              showToast('Account created! Welcome to your workspace.', 'success');
            } else {
              showToast('Signed in successfully.', 'success');
            }
          }}
          onOpenLegal={setLegalTab}
        />

        <LegalDocsModal
          activeTab={legalTab}
          brandName={brandName}
          supportEmail={billing?.supportEmail}
          onChangeTab={setLegalTab}
          onClose={() => setLegalTab(null)}
        />

        {toast && (
          <div
            role="status"
            className="no-print fixed bottom-5 right-5 z-50 max-w-sm bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs"
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="text-[#0A0A0A] dark:text-[#FAFAFA] leading-relaxed">
              {toast.message}
            </span>
          </div>
        )}
      </>
    );
  }

  // 3. Authenticated Private Workspace (No Landing Page Option)
  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-[#09090B] text-[#0A0A0A] dark:text-[#FAFAFA]">
      {/* STICKY MINIMAL TOP NAVBAR */}
      <header className="no-print sticky top-0 z-30 h-[57px] bg-white/95 dark:bg-[#111113]/95 backdrop-blur-sm border-b border-[#E5E7EB] dark:border-[#27272A]">
        <div className="max-w-[1440px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Brand Wordmark + Normal Browser Back / Forward Controls */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigateToSection('builder')}
              className="inline-flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#FAFAFA] whitespace-nowrap shrink-0"
            >
              <span className="w-6 h-6 rounded-md bg-[#4D70EB] text-white inline-flex items-center justify-center">
                <FileText className="w-3.5 h-3.5" />
              </span>
              <span>{brandName}</span>
            </button>

            <div
              className="hidden sm:inline-flex items-center border-l border-[#E5E7EB] dark:border-[#27272A] pl-2.5 gap-0.5"
              aria-label="History navigation"
            >
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => window.history.back()}
                title="Go back"
                aria-label="Go back"
                className="p-1.5 rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] hover:bg-[#F4F4F5] dark:hover:bg-[#18181B] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => window.history.forward()}
                title="Go forward"
                aria-label="Go forward"
                className="p-1.5 rounded-md text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] hover:bg-[#F4F4F5] dark:hover:bg-[#18181B] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Center: Workspace Section Navigation */}
          <nav
            aria-label="Workspace sections"
            className="hidden lg:flex items-center gap-1 text-xs font-medium"
          >
            {WORKSPACE_TABS.map((tab) => {
              const active = workspaceSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateToSection(tab.id)}
                  className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#F4F4F5] dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] font-semibold'
                      : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            {canAccessAdmin && (
              <button
                type="button"
                onClick={() => navigateToSection('admin_console')}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  workspaceSection === 'admin_console'
                    ? 'bg-[#4D70EB]/12 text-[#4D70EB] font-semibold'
                    : 'text-[#4D70EB] hover:bg-[#4D70EB]/8 font-medium'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin Console
              </button>
            )}
          </nav>

          {/* Right: Confirmed Account Sign Out + Mobile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={requestSignOut}
              title={`Signed in as ${user.email} — Click to sign out`}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#D4D4D8] dark:hover:border-[#3F3F46] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="max-w-[140px] truncate">{user.email}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="lg:hidden p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white dark:bg-[#111113] border-b border-[#E5E7EB] dark:border-[#27272A] px-4 py-3 space-y-2 shadow-sm">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#27272A]">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => {
                  setMobileMenuOpen(false);
                  window.history.back();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E7EB] dark:border-[#27272A] rounded-md disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => {
                  setMobileMenuOpen(false);
                  window.history.forward();
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E5E7EB] dark:border-[#27272A] rounded-md disabled:opacity-40"
              >
                Forward
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex flex-col gap-1 text-xs font-medium">
              {WORKSPACE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateToSection(tab.id)}
                  className={`text-left px-3 py-2 rounded-md ${
                    workspaceSection === tab.id
                      ? 'bg-[#4D70EB] text-white font-semibold'
                      : 'hover:bg-[#F4F4F5] dark:hover:bg-[#18181B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={() => navigateToSection('admin_console')}
                  className="text-left px-3 py-2 rounded-md text-[#4D70EB] font-semibold hover:bg-[#4D70EB]/8"
                >
                  Admin Console
                </button>
              )}
              <button
                type="button"
                onClick={requestSignOut}
                className="text-left px-3 py-2 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                Sign Out ({user.email})
              </button>
            </div>
          </div>
        )}
      </header>

      {/* GLOBAL ANNOUNCEMENT & ADMIN MAINTENANCE BANNERS */}
      {siteSettings.announcementBanner.trim() && (
        <div className="no-print bg-white dark:bg-[#111113] border-b border-[#E5E7EB] dark:border-[#27272A] px-6 py-2.5">
          <div className="max-w-[1440px] mx-auto flex items-center justify-center gap-2 text-xs text-[#0A0A0A] dark:text-[#FAFAFA]">
            <Megaphone className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />
            <span>{siteSettings.announcementBanner}</span>
          </div>
        </div>
      )}

      {canAccessAdmin && siteSettings.maintenanceMode && (
        <div className="no-print bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-6 py-2">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 font-medium">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Maintenance Mode is enabled — non-admin workspaces are paused.</span>
            </div>
            <button
              type="button"
              onClick={() => navigateToSection('admin_console')}
              className="font-semibold text-[#4D70EB] hover:underline"
            >
              Manage Controls
            </button>
          </div>
        </div>
      )}

      {/* AUTHENTICATED WORKSPACE CONTENT */}
      <main className="flex-1 flex flex-col">
        {/* Cloud load / auth error strip */}
        {(loadError || authError) && (
          <div className="no-print max-w-[1440px] w-full mx-auto px-4 sm:px-6 pt-4">
            <div className="bg-white dark:bg-[#111113] border border-red-300 dark:border-red-900 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loadError || authError}</span>
              </div>
              <div className="flex items-center gap-2">
                {showUserSupportControls && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerBugReport({
                        subject: 'Workspace loading or authentication error',
                        errorDetails: loadError || authError || '',
                        pageContext: currentPageLabel,
                      })
                    }
                    className="px-3 py-1 font-medium text-[#4D70EB] bg-[#4D70EB]/8 border border-[#4D70EB]/25 hover:bg-[#4D70EB]/15 rounded-md whitespace-nowrap"
                  >
                    Report Error
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadWorkspace()}
                  className="px-3 py-1 font-medium bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] rounded-md"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={requestSignOut}
                  className="px-3 py-1 font-medium text-red-700 dark:text-red-300 hover:underline"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Primary Interactive Resume Builder */}
        {workspaceSection === 'builder' && (
          <ResumeBuilderWorkspace
            isSignedIn={true}
            profileRecord={profile}
            enableMasterAtsScore={masterAtsEnabled}
            template={activeTemplate}
            onTemplateChange={setActiveTemplate}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onProfileUpdated={setProfile}
            onUpgradeRequired={handleOpenUpgrade}
            onRefreshBilling={() => {
              void refreshBilling();
            }}
            onSignIn={() => {}}
            onToast={showToast}
          />
        )}

        {/* Secondary Cloud-Backed Tools */}
        {workspaceSection !== 'builder' && (
          <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
            {bootstrapping && !profile ? (
              <div className="space-y-4">
                <div className="h-36 bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl animate-pulse" />
                <div className="h-56 bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl animate-pulse" />
              </div>
            ) : (
              <>
                {workspaceSection === 'add_job' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <h1 className="text-2xl font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                          Job-Specific Resume Tailoring
                        </h1>
                        <p className="mt-1 text-sm text-[#52525B] dark:text-[#A1A1AA]">
                          Paste a job URL or description, or upload a hiring poster image, PDF, or
                          DOCX to generate an independent tailored resume, ATS compatibility score,
                          and cover letter from your saved profile.
                        </p>
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
                        {stats.totalJobsAnalysed} jobs · {stats.resumesGenerated} tailored CVs
                      </div>
                    </div>
                    <JobIntakePanel
                      profileEmpty={isProfileEmpty}
                      onGoToMasterResume={() => navigateToSection('builder')}
                      onUpgradeRequired={handleOpenUpgrade}
                      onJobCreated={handleJobCreated}
                      onOpenExistingJob={(jobId) => openJobById(jobId, 'resume')}
                      onToast={showToast}
                    />
                  </div>
                )}

                {workspaceSection === 'applications' && (
                  <JobTrackerView
                    jobs={jobs}
                    onOpenWorkspace={openJobWorkspace}
                    onJobUpdated={handleJobUpdated}
                    onJobDeleted={handleJobDeleted}
                    onNavigateAddJob={() => navigateToSection('add_job')}
                    onToast={showToast}
                  />
                )}

                {workspaceSection === 'cover_letters' && (
                  <DocumentsLibraryView
                    mode="cover_letters"
                    jobs={jobs}
                    onOpenWorkspace={openJobWorkspace}
                    onNavigateAddJob={() => navigateToSection('add_job')}
                    onToast={showToast}
                  />
                )}

                {workspaceSection === 'interview_prep' && (
                  <InterviewPrepView
                    jobs={jobs}
                    onJobUpdated={(updated) => handleJobUpdated(updated)}
                    onNavigateAddJob={() => navigateToSection('add_job')}
                    onToast={showToast}
                  />
                )}

                {workspaceSection === 'settings' && profile && (
                  <ProfileSettingsView
                    profileRecord={profile}
                    userEmail={user.email || ''}
                    isAdmin={canAccessAdmin}
                    isPasswordAccount={isPasswordAccount}
                    isGoogleAccount={isGoogleAccount}
                    emailVerified={Boolean(user.emailVerified)}
                    lastSignInTime={user.metadata?.lastSignInTime ?? null}
                    billing={billing}
                    onProfileUpdated={setProfile}
                    onOpenUpgrade={handleOpenUpgrade}
                    onOpenLegal={setLegalTab}
                    onChangePassword={changePassword}
                    onSendVerificationEmail={sendVerificationEmail}
                    onAccountDeleted={handleAccountDeleted}
                    onSignOut={requestSignOut}
                    onToast={showToast}
                  />
                )}

                {workspaceSection === 'admin_console' && canAccessAdmin && (
                  <AdminConsoleView
                    onSettingsUpdated={setSiteSettings}
                    onToast={showToast}
                  />
                )}
              </>
            )}
          </div>
        )}
      </main>

      {/* Job Detail Workspace Slide-Over */}
      {activeWorkspaceJob && (
        <JobWorkspaceModal
          job={activeWorkspaceJob}
          profileRecord={profile}
          onProfileUpdated={setProfile}
          initialTab={workspaceInitialTab}
          template={activeTemplate}
          onTemplateChange={setActiveTemplate}
          onClose={closeJobWorkspace}
          onJobUpdated={(updated) => handleJobUpdated(updated)}
          onToast={showToast}
        />
      )}

      {/* Legal & Compliance Policies Modal */}
      <LegalDocsModal
        activeTab={legalTab}
        brandName={brandName}
        supportEmail={billing?.supportEmail}
        onChangeTab={setLegalTab}
        onClose={() => setLegalTab(null)}
      />

      {/* Subscription Upgrade Modal */}
      <UpgradeModal
        open={upgradeModal.open}
        reason={upgradeModal.reason}
        billing={billing}
        isSignedIn={true}
        onSignIn={() => {}}
        onClose={() => setUpgradeModal({ open: false, reason: null })}
        onToast={showToast}
      />

      {/* Mandatory Sign-Out Confirmation Modal */}
      <LogoutConfirmModal
        open={logoutConfirmOpen}
        userEmail={user.email || ''}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => performConfirmedSignOut('You have been securely signed out.')}
      />

      {/* Inactivity Session Timeout Warning Modal */}
      <SessionTimeoutModal
        open={timeoutWarningOpen}
        secondsRemaining={timeoutSecondsLeft}
        onStaySignedIn={handleStaySignedIn}
        onSignOutNow={() => performConfirmedSignOut('You signed out from the inactivity prompt.')}
      />

      {/* Customer Service Chat & Bug Report Widget (shown ONLY to signed-in regular users) */}
      {showUserSupportControls && (
        <CustomerSupportWidget
          isSignedIn={true}
          currentPageContext={currentPageLabel}
          externalBugRequest={bugReportRequest}
          onSignIn={() => {}}
          onToast={showToast}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed ${
            showUserSupportControls ? 'bottom-18' : 'bottom-5'
          } right-5 z-50 max-w-sm bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs`}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1.5 min-w-0">
            <span className="block text-[#0A0A0A] dark:text-[#FAFAFA] leading-relaxed">
              {toast.message}
            </span>
            {toast.tone === 'error' && showUserSupportControls && (
              <button
                type="button"
                onClick={() => {
                  const errText = toast.message;
                  setToast(null);
                  triggerBugReport({
                    subject: 'Reported error from workspace',
                    errorDetails: errText,
                    pageContext: currentPageLabel,
                  });
                }}
                className="text-[11px] font-semibold text-[#4D70EB] hover:underline"
              >
                Report this error to Support →
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
