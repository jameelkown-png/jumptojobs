import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  ATS_REGION_SCOPES,
  GRAPHICAL_SUBCATEGORIES,
  RESUME_TEMPLATES,
  getResumeTemplate,
  type AtsRegionScope,
  type GraphicalSubcategory,
  type ResumeTemplateCategory,
  type ResumeTemplateId,
  type ResumeTemplateSpec,
} from '../lib/resumeTemplates.ts';
import { EuropassEuLogo } from './EuropassEuLogo.tsx';
import type { LegalDocTab } from './LegalDocsModal.tsx';

export type LoginScreenView = 'signin' | 'signup' | 'reset';

interface LoginLandingViewProps {
  brandName: string;
  view: LoginScreenView;
  selectedTemplateId: ResumeTemplateId;
  allowNewSignups?: boolean;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
  onSelectTemplate: (templateId: ResumeTemplateId) => void;
  onChangeView: (nextView: LoginScreenView) => void;
  onAuthSuccess: (mode: 'signin' | 'signup' | 'google') => void;
  onOpenLegal: (tab: LegalDocTab) => void;
}

function GoogleMarkIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;
const SHOWCASE_CATEGORIES: readonly ResumeTemplateCategory[] = [
  'ATS CV',
  'Europass CV',
  'Graphical CV',
];

function MiniPortrait({
  shape = 'circle',
  accentHex,
  darkBg = false,
  size = 'sm',
}: {
  shape?: 'circle' | 'rounded' | 'rect';
  accentHex: string;
  darkBg?: boolean;
  size?: 'xs' | 'sm' | 'md';
}) {
  const dims =
    size === 'md' ? 'w-11 h-11' : size === 'sm' ? 'w-8 h-8' : 'w-6 h-6';
  const radius =
    shape === 'circle' ? 'rounded-full' : shape === 'rounded' ? 'rounded-md' : 'rounded-[2px]';
  return (
    <div
      className={`${dims} ${radius} shrink-0 flex items-center justify-center border ${
        darkBg ? 'border-white/60 bg-white/15' : 'border-slate-300 bg-slate-100'
      }`}
    >
      <UserIcon
        className={size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5'}
        style={{ color: darkBg ? '#FFFFFF' : accentHex }}
      />
    </div>
  );
}

function TemplateMiniSheet({
  spec,
  featured = false,
}: {
  spec: ResumeTemplateSpec;
  featured?: boolean;
}) {
  const isCentered = spec.headerAlign === 'center';
  const isLightText = (hex?: string) => {
    if (!hex) return false;
    const c = hex.replace('#', '');
    if (c.length !== 6) return false;
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 150;
  };

  // Official Europass CV miniature sheet with authentic EU 12-star flag + europass wordmark
  if (spec.layout === 'europass_official') {
    return (
      <div className="w-full h-full bg-white text-[#0F172A] flex flex-col overflow-hidden select-none">
        <div className="px-4 pt-3.5 pb-2.5 bg-[#F3F6FB] border-b-2 border-[#003399] flex items-center justify-between gap-2">
          <EuropassEuLogo compact={!featured} />
          <div className="flex items-center gap-2">
            <div className="text-right space-y-1">
              <div className="h-1.5 w-16 bg-[#003399]/80 rounded-[1px] ml-auto" />
              <div className="h-1 w-12 bg-slate-400 rounded-[1px] ml-auto" />
            </div>
            <MiniPortrait shape="circle" accentHex="#003399" size={featured ? 'md' : 'xs'} />
          </div>
        </div>
        <div className={featured ? 'p-4 space-y-3 flex-1' : 'p-2.5 space-y-2 flex-1'}>
          <div className="grid grid-cols-2 gap-1.5 text-[7px] text-slate-500 border-b border-slate-200 pb-2">
            <div className="space-y-1">
              <div className="h-1 w-4/5 bg-slate-300 rounded-[1px]" />
              <div className="h-1 w-3/5 bg-slate-200 rounded-[1px]" />
            </div>
            <div className="space-y-1">
              <div className="h-1 w-3/4 bg-slate-300 rounded-[1px]" />
              <div className="h-1 w-2/3 bg-slate-200 rounded-[1px]" />
            </div>
          </div>

          {['WORK EXPERIENCE', 'EDUCATION & TRAINING', 'LANGUAGE SKILLS (CEFR)'].map((label, i) => (
            <div key={label} className="space-y-1">
              <div className="flex items-center gap-1 border-b border-[#003399]/30 pb-0.5">
                <span className="w-1 h-1 rounded-full bg-[#003399]" />
                <span
                  className={`${
                    featured ? 'text-[7px]' : 'text-[5.5px]'
                  } font-bold tracking-wider text-[#003399]`}
                >
                  {label}
                </span>
              </div>
              {i < 2 ? (
                <div className="space-y-1 pt-0.5">
                  <div className="h-1.5 w-3/5 bg-slate-700/80 rounded-[1px]" />
                  <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
                  <div className="h-1 w-11/12 bg-slate-200 rounded-[1px]" />
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1 pt-0.5">
                  {['A1–C2', 'C2', 'B2', 'B1'].map((cell) => (
                    <div
                      key={cell}
                      className="h-3 rounded-[2px] border border-[#003399]/20 bg-[#F8FAFC] flex items-center justify-center text-[6px] font-mono text-[#003399]"
                    >
                      {cell}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Graphical banner + sidebar (G1 / G6 / G2)
  if (
    spec.layout === 'graphical_banner_sidebar' ||
    spec.layout === 'graphical_charcoal_sidebar'
  ) {
    const bannerBg = spec.bannerBgHex || spec.accentHex;
    const bannerDark = isLightText(bannerBg);
    const sidebarBg = spec.sidebarBgHex || '#F1F5F9';
    const sidebarDark = isLightText(sidebarBg);

    return (
      <div className="w-full h-full bg-white flex flex-col overflow-hidden select-none">
        <div
          className="px-3 py-2.5 flex items-center justify-between gap-2"
          style={{ backgroundColor: bannerBg }}
        >
          <MiniPortrait
            shape={spec.photoShape || 'circle'}
            accentHex={spec.accentHex}
            darkBg={bannerDark}
            size="sm"
          />
          <div className="flex-1 space-y-1">
            <div
              className="h-2 w-3/4 rounded-[1px]"
              style={{ backgroundColor: bannerDark ? '#FFFFFF' : '#0F172A' }}
            />
            <div
              className="h-1 w-1/2 rounded-[1px] opacity-70"
              style={{ backgroundColor: bannerDark ? '#E2E8F0' : '#334155' }}
            />
          </div>
        </div>
        <div className="flex-1 grid grid-cols-12">
          <div
            className="col-span-4 p-2 space-y-2"
            style={{ backgroundColor: sidebarBg }}
          >
            {[0, 1, 2].map((b) => (
              <div key={b} className="space-y-1">
                <div
                  className="h-1 w-3/4 rounded-[1px]"
                  style={{ backgroundColor: sidebarDark ? '#FFFFFF' : spec.accentHex }}
                />
                <div
                  className="h-1 w-full rounded-[1px] opacity-40"
                  style={{ backgroundColor: sidebarDark ? '#CBD5E1' : '#64748B' }}
                />
                <div
                  className="h-1 w-5/6 rounded-[1px] opacity-30"
                  style={{ backgroundColor: sidebarDark ? '#CBD5E1' : '#64748B' }}
                />
              </div>
            ))}
          </div>
          <div className="col-span-8 p-2.5 space-y-2">
            {[0, 1, 2].map((b) => (
              <div key={b} className="space-y-1">
                <div
                  className="h-1.5 w-1/3 rounded-[1px]"
                  style={{ backgroundColor: spec.headingHex }}
                />
                <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-11/12 bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-4/5 bg-slate-200 rounded-[1px]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Graphical full sidebar left or right (G7 / right sidebar / split portrait G8)
  if (
    spec.layout === 'graphical_sidebar_left' ||
    spec.layout === 'graphical_sidebar_right' ||
    spec.layout === 'graphical_split_portrait'
  ) {
    const isRight =
      spec.layout === 'graphical_sidebar_right' || spec.layout === 'graphical_split_portrait';
    const sidebarBg = spec.sidebarBgHex || spec.accentHex;
    const sidebarDark = isLightText(sidebarBg);

    const sidebarEl = (
      <div
        className="col-span-4 p-2.5 flex flex-col gap-2"
        style={{ backgroundColor: sidebarBg }}
      >
        {spec.supportsPhoto && (
          <div className="flex justify-center pb-0.5">
            <MiniPortrait
              shape={spec.photoShape || 'circle'}
              accentHex={spec.accentHex}
              darkBg={sidebarDark}
              size="sm"
            />
          </div>
        )}
        {[0, 1, 2].map((b) => (
          <div key={b} className="space-y-1">
            <div
              className="h-1 w-3/4 rounded-[1px]"
              style={{ backgroundColor: sidebarDark ? '#FFFFFF' : spec.accentHex }}
            />
            <div
              className="h-1 w-full rounded-[1px] opacity-40"
              style={{ backgroundColor: sidebarDark ? '#E2E8F0' : '#64748B' }}
            />
            <div
              className="h-1 w-4/5 rounded-[1px] opacity-30"
              style={{ backgroundColor: sidebarDark ? '#E2E8F0' : '#64748B' }}
            />
          </div>
        ))}
      </div>
    );

    const mainEl = (
      <div className="col-span-8 p-2.5 space-y-2.5">
        <div className="space-y-1 border-b border-slate-200 pb-2">
          <div className="h-2 w-4/5 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
          <div className="h-1 w-1/2 bg-slate-300 rounded-[1px]" />
        </div>
        {[0, 1, 2].map((b) => (
          <div key={b} className="space-y-1">
            <div className="h-1.5 w-2/5 rounded-[1px]" style={{ backgroundColor: spec.accentHex }} />
            <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
            <div className="h-1 w-11/12 bg-slate-200 rounded-[1px]" />
          </div>
        ))}
      </div>
    );

    return (
      <div className="w-full h-full bg-white grid grid-cols-12 overflow-hidden select-none">
        {isRight ? (
          <>
            {mainEl}
            {sidebarEl}
          </>
        ) : (
          <>
            {sidebarEl}
            {mainEl}
          </>
        )}
      </div>
    );
  }

  // Graphical Hero No-Photo (G3) & Banner Split & ATS Teal Banner (A3)
  if (
    spec.layout === 'graphical_hero_nophoto' ||
    spec.layout === 'graphical_banner_split' ||
    spec.layout === 'ats_banner_photo'
  ) {
    const bannerBg = spec.bannerBgHex || spec.accentHex;
    const bannerDark = isLightText(bannerBg);
    return (
      <div className="w-full h-full bg-white flex flex-col overflow-hidden select-none">
        <div
          className="px-3 py-3 flex items-center justify-between gap-2"
          style={{ backgroundColor: bannerBg }}
        >
          <div className="space-y-1 flex-1">
            <div
              className="h-2 w-2/3 rounded-[1px]"
              style={{ backgroundColor: bannerDark ? '#FFFFFF' : '#0F172A' }}
            />
            <div
              className="h-1 w-1/2 rounded-[1px] opacity-70"
              style={{ backgroundColor: bannerDark ? '#CBD5E1' : '#334155' }}
            />
          </div>
          {spec.supportsPhoto && (
            <MiniPortrait
              shape={spec.photoShape || 'circle'}
              accentHex={spec.accentHex}
              darkBg={bannerDark}
              size="xs"
            />
          )}
        </div>
        <div className="flex-1 p-2.5 space-y-2">
          {[0, 1].map((b) => (
            <div key={b} className="space-y-1">
              <div className="h-1.5 w-1/3 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
              <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
              <div className="h-1 w-10/12 bg-slate-200 rounded-[1px]" />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
            <div className="space-y-1">
              <div className="h-1 w-2/3 rounded-[1px]" style={{ backgroundColor: spec.accentHex }} />
              <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
            </div>
            <div className="space-y-1">
              <div className="h-1 w-2/3 rounded-[1px]" style={{ backgroundColor: spec.accentHex }} />
              <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Graphical Editorial Cross-Grid (G5) & ATS Split Hairline (A6 / A8)
  if (spec.layout === 'graphical_editorial_grid' || spec.layout === 'ats_split_hairline') {
    return (
      <div className="w-full h-full bg-white p-2.5 flex flex-col gap-2 overflow-hidden select-none">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
          {spec.supportsPhoto && (
            <MiniPortrait shape={spec.photoShape || 'circle'} accentHex={spec.accentHex} size="xs" />
          )}
          <div className="flex-1 space-y-1">
            <div className="h-2 w-3/4 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
            <div className="h-1 w-1/2 bg-slate-300 rounded-[1px]" />
          </div>
        </div>
        <div className="flex-1 grid grid-cols-12 gap-2">
          <div className="col-span-5 pr-2 border-r border-slate-200 space-y-2">
            {[0, 1, 2].map((b) => (
              <div key={b} className="space-y-1">
                <div className="h-1 w-2/3 rounded-[1px]" style={{ backgroundColor: spec.accentHex }} />
                <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-4/5 bg-slate-200 rounded-[1px]" />
              </div>
            ))}
          </div>
          <div className="col-span-7 space-y-2">
            {[0, 1, 2].map((b) => (
              <div key={b} className="space-y-1">
                <div className="h-1 w-1/2 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
                <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-11/12 bg-slate-200 rounded-[1px]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Graphical Shaded Section Bars (G4) & Standard Single-Column ATS (A1, A2, A4, A5, A7...)
  const useShadedBars =
    spec.layout === 'graphical_shaded_bars' || spec.sectionStyle === 'tinted_bar';

  return (
    <div className="w-full h-full bg-white p-3 flex flex-col gap-2 overflow-hidden select-none">
      <div
        className={`pb-2 space-y-1 ${isCentered ? 'flex flex-col items-center' : ''}`}
        style={{
          borderBottom: `1.5px solid ${spec.ruleHex}`,
          backgroundColor: spec.headerBgHex || 'transparent',
          padding: spec.headerBgHex ? '6px' : undefined,
        }}
      >
        <div className="h-2 w-3/5 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
        <div className="h-1 w-4/5 bg-slate-300 rounded-[1px]" />
      </div>

      {[0, 1, 2].map((block) => (
        <div key={block} className="space-y-1">
          <div
            className="h-2.5 w-full rounded-[1px] flex items-center px-1"
            style={{
              backgroundColor: useShadedBars ? spec.sectionBgHex || '#EEF2FF' : 'transparent',
              borderBottom: useShadedBars ? 'none' : `1px solid ${spec.ruleHex}`,
            }}
          >
            <div className="h-1 w-1/3 rounded-[1px]" style={{ backgroundColor: spec.headingHex }} />
          </div>
          {block === 1 && spec.twoColSkills ? (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <div className="space-y-1">
                <div className="h-1 w-5/6 bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-4/6 bg-slate-200 rounded-[1px]" />
              </div>
              <div className="space-y-1">
                <div className="h-1 w-5/6 bg-slate-200 rounded-[1px]" />
                <div className="h-1 w-4/6 bg-slate-200 rounded-[1px]" />
              </div>
            </div>
          ) : (
            <div className="space-y-1 pt-0.5">
              <div className="h-1 w-full bg-slate-200 rounded-[1px]" />
              <div className="h-1 w-11/12 bg-slate-200 rounded-[1px]" />
              <div className="h-1 w-4/5 bg-slate-200 rounded-[1px]" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function LoginLandingView({
  brandName,
  view,
  selectedTemplateId,
  allowNewSignups = true,
  sessionNotice,
  onDismissNotice,
  onSelectTemplate,
  onChangeView,
  onAuthSuccess,
  onOpenLegal,
}: LoginLandingViewProps) {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    clearAuthError,
  } = useAuth();

  // Auth form states
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  // Client-side progressive sign-in throttle alongside Firebase server rate limiting
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownRemaining, setCooldownRemaining] = useState(0);

  // Template showcase filter states
  const [activeCategory, setActiveCategory] = useState<ResumeTemplateCategory>('ATS CV');
  const [atsRegion, setAtsRegion] = useState<'All' | AtsRegionScope>('All');
  const [graphicalSub, setGraphicalSub] = useState<'All' | GraphicalSubcategory>('All');
  const [showAllInCategory, setShowAllInCategory] = useState(false);
  const [pickedTemplateNotice, setPickedTemplateNotice] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTemplate = useMemo(
    () => getResumeTemplate(selectedTemplateId),
    [selectedTemplateId]
  );

  const categoryCounts = useMemo(
    () => ({
      'ATS CV': RESUME_TEMPLATES.filter((t) => t.category === 'ATS CV').length,
      'Europass CV': RESUME_TEMPLATES.filter((t) => t.category === 'Europass CV').length,
      'Graphical CV': RESUME_TEMPLATES.filter((t) => t.category === 'Graphical CV').length,
    }),
    []
  );

  const filteredTemplates = useMemo(() => {
    let list = RESUME_TEMPLATES.filter((t) => t.category === activeCategory);
    if (activeCategory === 'ATS CV' && atsRegion !== 'All') {
      list = list.filter((t) => t.regions?.includes(atsRegion));
    }
    if (activeCategory === 'Graphical CV' && graphicalSub !== 'All') {
      list = list.filter((t) => t.subcategory === graphicalSub);
    }
    return list;
  }, [activeCategory, atsRegion, graphicalSub]);

  const visibleTemplates = useMemo(() => {
    if (showAllInCategory || activeCategory === 'Europass CV') {
      return filteredTemplates;
    }
    return filteredTemplates.slice(0, 9);
  }, [filteredTemplates, showAllInCategory, activeCategory]);

  // Clear sensitive password fields and stale errors whenever auth view changes
  useEffect(() => {
    setFormError(null);
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearAuthError();
  }, [view]);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownRemaining(0);
      return;
    }
    const tick = () => {
      const remaining = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCooldownUntil(null);
        setCooldownRemaining(0);
        setFailedAttempts(0);
      } else {
        setCooldownRemaining(remaining);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const isBusy = submitting || googleSubmitting;
  const isLockedOut = cooldownRemaining > 0;
  const hasMinLength = password.length >= 8;
  const hasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const switchView = (nextView: LoginScreenView) => {
    if (isBusy || nextView === view) return;
    onDismissNotice?.();
    onChangeView(nextView);
  };

  const handlePickShowcaseTemplate = (spec: ResumeTemplateSpec) => {
    onSelectTemplate(spec.id);
    setPickedTemplateNotice(true);
    if (window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    emailInputRef.current?.focus();
  };

  const handleGoogleClick = async () => {
    setFormError(null);
    onDismissNotice?.();
    setGoogleSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (result.ok) {
        setFailedAttempts(0);
        onAuthSuccess('google');
      } else if (result.error) {
        setFormError(result.error);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    onDismissNotice?.();

    if (isLockedOut) {
      setFormError(`Too many failed attempts. Please wait ${cooldownRemaining}s before trying again.`);
      return;
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithEmail(trimmedEmail, password);
      if (result.ok) {
        setFailedAttempts(0);
        setPassword('');
        onAuthSuccess('signin');
      } else {
        const nextFails = failedAttempts + 1;
        setFailedAttempts(nextFails);
        setPassword('');
        if (nextFails >= MAX_FAILED_ATTEMPTS) {
          setCooldownUntil(Date.now() + COOLDOWN_SECONDS * 1000);
          setFormError(
            `Multiple unsuccessful sign-in attempts detected. Sign-in is paused for ${COOLDOWN_SECONDS} seconds.`
          );
        } else {
          setFormError(result.error || 'Unable to sign in. Please try again.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    onDismissNotice?.();

    if (!allowNewSignups) {
      setFormError('New account registration is currently paused by the administrator.');
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!hasMinLength) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    if (!hasLetterAndNumber) {
      setFormError('Password must include at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match. Please re-enter to confirm.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerWithEmail(trimmedName, trimmedEmail, password);
      if (result.ok) {
        setPassword('');
        setConfirmPassword('');
        onAuthSuccess('signup');
      } else {
        setFormError(result.error || 'Unable to create your account. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetSent(false);
    onDismissNotice?.();

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await sendPasswordReset(trimmedEmail);
      if (result.ok) {
        setResetSent(true);
      } else {
        setFormError(result.error || 'Could not send password reset email.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#09090B] text-[#0F172A] dark:text-[#FAFAFA] flex flex-col">
      <div className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-10 py-6 lg:py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* LEFT COLUMN: Minimal Headline + Sign-In Card */}
        <section className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-8 flex flex-col gap-6">
          {/* Brand + Short 5-Word Headline */}
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2.5 text-base font-bold tracking-[-0.02em] text-[#0F172A] dark:text-[#FAFAFA]">
              <span className="w-7 h-7 rounded-lg bg-[#2563EB] text-white inline-flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </span>
              <span>{brandName}</span>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-[clamp(1.75rem,2.5vw,2.25rem)] font-bold tracking-[-0.03em] leading-[1.12] text-[#0F172A] dark:text-[#FAFAFA]">
                Resumes built to get hired.
              </h1>
              <p className="text-xs text-[#475569] dark:text-[#A1A1AA]">
                {categoryCounts['ATS CV']} ATS
                <span aria-hidden="true"> · </span>
                {categoryCounts['Europass CV']} Official Europass
                <span aria-hidden="true"> · </span>
                {categoryCounts['Graphical CV']} Graphical
              </p>
            </div>
          </div>

          {/* Swiss Graphite & Cobalt Sign-In Card */}
          <div className="bg-white dark:bg-[#111113] border border-[#E4E7EC] dark:border-[#27272A] rounded-xl p-6 space-y-5">
            {/* Selected Template Confirmation Line */}
            {pickedTemplateNotice && (
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7EC] dark:border-[#27272A] text-xs">
                <span className="text-[#475569] dark:text-[#A1A1AA] truncate">
                  Template:{' '}
                  <strong className="font-semibold text-[#0F172A] dark:text-[#FAFAFA]">
                    {selectedTemplate.name}
                  </strong>
                </span>
                <span className="text-[11px] font-medium text-[#2563EB] whitespace-nowrap shrink-0">
                  Ready after sign-in
                </span>
              </div>
            )}

            {/* Session Notice */}
            {sessionNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-xs text-[#334155] dark:text-[#E4E4E7] leading-relaxed"
              >
                <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {/* Segmented Mode Switcher */}
            {view !== 'reset' ? (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] dark:bg-[#18181B] rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signin'}
                  disabled={isBusy}
                  onClick={() => switchView('signin')}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    view === 'signin'
                      ? 'bg-white dark:bg-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] shadow-xs'
                      : 'text-[#475569] dark:text-[#A1A1AA] hover:text-[#0F172A] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'signup'}
                  disabled={isBusy}
                  onClick={() => switchView('signup')}
                  className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    view === 'signup'
                      ? 'bg-white dark:bg-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] shadow-xs'
                      : 'text-[#475569] dark:text-[#A1A1AA] hover:text-[#0F172A] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#0F172A] dark:text-[#FAFAFA]">
                  Reset your password
                </h2>
                <p className="text-xs text-[#475569] dark:text-[#A1A1AA]">
                  Enter your email to receive a reset link.
                </p>
              </div>
            )}

            {/* Social Sign-In */}
            {view !== 'reset' && (
              <div className="space-y-3.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGoogleClick()}
                  className="w-full min-h-[44px] px-4 py-2.5 inline-flex items-center justify-center gap-2.5 text-xs font-semibold text-[#0F172A] dark:text-[#FAFAFA] bg-white dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] hover:bg-[#F8F9FB] dark:hover:bg-[#27272A]/80 hover:border-[#CBD5E1] dark:hover:border-[#3F3F46] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {googleSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                  ) : (
                    <GoogleMarkIcon />
                  )}
                  <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}</span>
                </button>

                <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                  <span className="h-px flex-1 bg-[#E4E7EC] dark:bg-[#27272A]" />
                  <span>{view === 'signin' ? 'or with email' : 'or register with email'}</span>
                  <span className="h-px flex-1 bg-[#E4E7EC] dark:bg-[#27272A]" />
                </div>
              </div>
            )}

            {/* Error Alert */}
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Lockout Countdown */}
            {isLockedOut && (
              <div
                role="status"
                className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300"
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span className="font-mono tabular-nums">
                  Retry unlocked in {cooldownRemaining}s
                </span>
              </div>
            )}

            {/* Admin Registration Paused Notice */}
            {view === 'signup' && !allowNewSignups && !formError && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>New account registration is currently paused. Existing users can sign in.</span>
              </div>
            )}

            {/* SIGN IN FORM */}
            {view === 'signin' && (
              <form onSubmit={(e) => void handleSignInSubmit(e)} className="space-y-3.5" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-signin-email"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={emailInputRef}
                      id="login-signin-email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={isBusy || isLockedOut}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-signin-password"
                      className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => switchView('reset')}
                      className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline whitespace-nowrap"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-signin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      disabled={isBusy || isLockedOut}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy || isLockedOut}
                  className="w-full min-h-[44px] px-4 py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? 'Signing in...'
                      : isLockedOut
                        ? `Locked (${cooldownRemaining}s)`
                        : 'Sign In'}
                  </span>
                </button>
              </form>
            )}

            {/* CREATE ACCOUNT FORM */}
            {view === 'signup' && (
              <form onSubmit={(e) => void handleSignUpSubmit(e)} className="space-y-3" noValidate>
                <div className="space-y-1">
                  <label
                    htmlFor="login-signup-name"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-signup-name"
                      type="text"
                      autoComplete="name"
                      required
                      disabled={isBusy || !allowNewSignups}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="login-signup-email"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={emailInputRef}
                      id="login-signup-email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={isBusy || !allowNewSignups}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="login-signup-password"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      disabled={isBusy || !allowNewSignups}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex items-center gap-4 pt-0.5 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hasMinLength
                          ? 'text-[#047857] dark:text-emerald-400 font-medium'
                          : 'text-[#64748B] dark:text-[#A1A1AA]'
                      }`}
                    >
                      <Check className={`w-3 h-3 ${hasMinLength ? 'opacity-100' : 'opacity-40'}`} />
                      8+ chars
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hasLetterAndNumber
                          ? 'text-[#047857] dark:text-emerald-400 font-medium'
                          : 'text-[#64748B] dark:text-[#A1A1AA]'
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 ${hasLetterAndNumber ? 'opacity-100' : 'opacity-40'}`}
                      />
                      Letters & numbers
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="login-signup-confirm-password"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-signup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      disabled={isBusy || !allowNewSignups}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && (
                    <p
                      className={`text-[11px] inline-flex items-center gap-1 ${
                        passwordsMatch
                          ? 'text-[#047857] dark:text-emerald-400 font-medium'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {passwordsMatch ? (
                        <>
                          <Check className="w-3 h-3" />
                          Passwords match
                        </>
                      ) : (
                        'Passwords do not match'
                      )}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isBusy || !allowNewSignups}
                  className="w-full min-h-[44px] px-4 py-2.5 mt-1 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD FORM */}
            {view === 'reset' && (
              <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-4" noValidate>
                {resetSent && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Reset link sent to <strong className="font-mono">{email.trim()}</strong>.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-reset-email"
                    className="block text-xs font-medium text-[#0F172A] dark:text-[#FAFAFA]"
                  >
                    Account Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={emailInputRef}
                      id="login-reset-email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={isBusy}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] placeholder:text-[#94A3B8] rounded-lg focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full min-h-[44px] px-4 py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{submitting ? 'Sending link...' : 'Send Reset Link'}</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => switchView('signin')}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-[#475569] dark:text-[#A1A1AA] hover:text-[#0F172A] dark:hover:text-[#FAFAFA] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign In
                </button>
              </form>
            )}
          </div>

          {/* Quiet Legal Links */}
          <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hover:text-[#0F172A] dark:hover:text-[#FAFAFA] hover:underline underline-offset-2"
            >
              Terms
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-[#0F172A] dark:hover:text-[#FAFAFA] hover:underline underline-offset-2"
            >
              Privacy
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onOpenLegal('refund')}
              className="hover:text-[#0F172A] dark:hover:text-[#FAFAFA] hover:underline underline-offset-2"
            >
              Refund Policy
            </button>
          </footer>
        </section>

        {/* RIGHT COLUMN: Live CV Template Showcase */}
        <section
          aria-label="Resume template showcase"
          className="lg:col-span-7 xl:col-span-8 bg-white dark:bg-[#111113] border border-[#E4E7EC] dark:border-[#27272A] rounded-xl p-5 sm:p-6 space-y-5"
        >
          {/* Top Controls: Category Switcher + Sub-filter */}
          <div className="flex flex-col gap-3.5 pb-4 border-b border-[#E4E7EC] dark:border-[#27272A]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Template categories"
                className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#18181B] rounded-lg"
              >
                {SHOWCASE_CATEGORIES.map((category) => {
                  const active = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setActiveCategory(category);
                        setShowAllInCategory(false);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        active
                          ? 'bg-white dark:bg-[#27272A] text-[#0F172A] dark:text-[#FAFAFA] shadow-xs'
                          : 'text-[#475569] dark:text-[#A1A1AA] hover:text-[#0F172A] dark:hover:text-[#FAFAFA]'
                      }`}
                    >
                      {category} ({categoryCounts[category]})
                    </button>
                  );
                })}
              </div>

              <span className="text-xs text-[#64748B] dark:text-[#A1A1AA] whitespace-nowrap">
                Click any template to start
              </span>
            </div>

            {/* Secondary Contextual Filter Row */}
            {activeCategory === 'ATS CV' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1">
                  {ATS_REGION_SCOPES.map((scope) => {
                    const active = atsRegion === scope;
                    return (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => {
                          setAtsRegion(scope);
                          setShowAllInCategory(false);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#475569] dark:text-[#A1A1AA] hover:bg-[#F1F5F9] dark:hover:bg-[#18181B]'
                        }`}
                      >
                        {scope === 'All' ? 'All Regions' : scope}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                  Domestic, GCC & International (excluding Europe)
                </span>
              </div>
            )}

            {activeCategory === 'Graphical CV' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1">
                  {GRAPHICAL_SUBCATEGORIES.map((sub) => {
                    const active = graphicalSub === sub;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setGraphicalSub(sub);
                          setShowAllInCategory(false);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#475569] dark:text-[#A1A1AA] hover:bg-[#F1F5F9] dark:hover:bg-[#18181B]'
                        }`}
                      >
                        {sub === 'All' ? 'All Graphical (40)' : `${sub} (20)`}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                  Photo & photo-free layouts
                </span>
              </div>
            )}
          </div>

          {/* Official Europass Single Spotlight */}
          {activeCategory === 'Europass CV' ? (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center py-2">
              {visibleTemplates.map((spec) => {
                const isSelected = selectedTemplateId === spec.id;
                return (
                  <React.Fragment key={spec.id}>
                    <div className="md:col-span-6">
                      <button
                        type="button"
                        onClick={() => handlePickShowcaseTemplate(spec)}
                        className={`group w-full text-left rounded-xl p-3 bg-[#F1F5F9] dark:bg-[#18181B] border transition-all ${
                          isSelected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                            : 'border-[#E4E7EC] dark:border-[#27272A] hover:border-[#2563EB]/60'
                        }`}
                      >
                        <div className="aspect-[210/297] w-full rounded-md overflow-hidden border border-[#E4E7EC] shadow-xs">
                          <TemplateMiniSheet spec={spec} featured />
                        </div>
                      </button>
                    </div>
                    <div className="md:col-span-6 space-y-4">
                      <EuropassEuLogo />
                      <div className="space-y-1.5">
                        <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#FAFAFA]">
                          {spec.name}
                        </h2>
                        <p className="text-xs text-[#475569] dark:text-[#A1A1AA] leading-relaxed">
                          Official European Union format with 12-star EU emblem, CEFR language
                          proficiency table, and optional photo toggle.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePickShowcaseTemplate(spec)}
                        className="inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap"
                      >
                        {isSelected ? 'Selected — Sign In to Use' : 'Use Official Europass'}
                      </button>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          ) : (
            /* ATS & Graphical Clean Visual Grid */
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {visibleTemplates.map((spec) => {
                  const isSelected = selectedTemplateId === spec.id;
                  const metaLine =
                    spec.category === 'Graphical CV'
                      ? spec.subcategory || ''
                      : spec.regions?.join(' · ') || 'ATS';

                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => handlePickShowcaseTemplate(spec)}
                      className={`group text-left rounded-xl p-2.5 transition-all border flex flex-col gap-2.5 ${
                        isSelected
                          ? 'bg-[#EFF6FF]/60 dark:bg-[#2563EB]/10 border-[#2563EB] ring-2 ring-[#2563EB]/20'
                          : 'bg-[#F8F9FB] dark:bg-[#18181B]/70 border-[#E4E7EC] dark:border-[#27272A] hover:border-[#2563EB]/60 hover:bg-white dark:hover:bg-[#18181B]'
                      }`}
                    >
                      <div className="aspect-[210/297] w-full rounded-md overflow-hidden border border-[#E4E7EC] dark:border-[#27272A] bg-white shadow-2xs transition-transform duration-200 group-hover:-translate-y-0.5">
                        <TemplateMiniSheet spec={spec} />
                      </div>
                      <div className="px-0.5 space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[#0F172A] dark:text-[#FAFAFA] truncate">
                            {spec.name}
                          </span>
                          {isSelected && (
                            <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                          )}
                        </div>
                        <span className="block text-[11px] text-[#64748B] dark:text-[#A1A1AA] truncate">
                          {metaLine}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredTemplates.length > 9 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllInCategory((prev) => !prev)}
                    className="px-4 py-2 text-xs font-semibold text-[#0F172A] dark:text-[#FAFAFA] bg-[#F8F9FB] dark:bg-[#18181B] border border-[#E4E7EC] dark:border-[#27272A] hover:border-[#2563EB] rounded-lg transition-colors whitespace-nowrap"
                  >
                    {showAllInCategory
                      ? 'Show fewer templates'
                      : `View all ${filteredTemplates.length} templates`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
