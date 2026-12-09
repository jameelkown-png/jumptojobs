import React from 'react';
import { Camera } from 'lucide-react';
import type { LanguageEntry, RegionalProfileDetails, TailoredResumeContent } from '../types/career.ts';
import {
  getResumeTemplate,
  type ResumeTemplateId,
  type ResumeTemplateSpec,
} from '../lib/resumeTemplates.ts';
import { sanitizePhotoDataUrl } from '../lib/photoUtils.ts';
import { EuropassEuLogo } from './EuropassEuLogo.tsx';

interface ResumeDocumentPreviewProps {
  resume: TailoredResumeContent;
  template?: ResumeTemplateId;
  highlightKeywords?: string[];
  paperSheet?: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getInitials(fullName?: string): string {
  const parts = (fullName || 'Candidate')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function splitContactItems(contactLine?: string): string[] {
  if (!contactLine?.trim()) return [];
  return contactLine
    .split(/\s*[|·•]\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isDarkHex(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.52;
}

function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  if (!text || terms.length === 0) return <>{text}</>;
  const cleanTerms = terms
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .slice(0, 14);
  if (cleanTerms.length === 0) return <>{text}</>;

  const pattern = new RegExp(`(${cleanTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(pattern);

  return (
    <>
      {parts.map((part, idx) => {
        const isMatch = cleanTerms.some(
          (term) => term.toLowerCase() === part.toLowerCase()
        );
        if (!isMatch) return <React.Fragment key={idx}>{part}</React.Fragment>;
        return (
          <mark
            key={idx}
            className="bg-[#4D70EB]/15 text-[#0A0A0A] rounded-[2px] px-0.5 font-medium"
          >
            {part}
          </mark>
        );
      })}
    </>
  );
}

function formatRegionalMetaPairs(regional?: RegionalProfileDetails): Array<{ label: string; value: string }> {
  if (!regional) return [];
  const pairs: Array<{ label: string; value: string }> = [];
  if (regional.nationality?.trim()) pairs.push({ label: 'Nationality', value: regional.nationality.trim() });
  if (regional.visaStatus?.trim()) pairs.push({ label: 'Visa Status', value: regional.visaStatus.trim() });
  if (regional.drivingLicence?.trim()) pairs.push({ label: 'Driving Licence', value: regional.drivingLicence.trim() });
  if (regional.availability?.trim()) pairs.push({ label: 'Availability', value: regional.availability.trim() });
  if (regional.dateOfBirth?.trim()) pairs.push({ label: 'Date of Birth', value: regional.dateOfBirth.trim() });
  if (regional.gender?.trim()) pairs.push({ label: 'Gender', value: regional.gender.trim() });
  return pairs;
}

function getCleanLanguages(regional?: RegionalProfileDetails): LanguageEntry[] {
  if (!regional?.languages || regional.languages.length === 0) return [];
  return regional.languages.filter((l) => l.language && l.language.trim().length > 0);
}

/**
 * Clean, zero-broken-image portrait renderer for With Photo templates & optional Europass photo.
 */
function CandidatePortrait({
  photoDataUrl,
  fullName,
  shape = 'circle',
  sizeClass = 'w-20 h-20',
  borderColor = '#FFFFFF',
  darkSurface = false,
}: {
  photoDataUrl?: string | null;
  fullName?: string;
  shape?: 'circle' | 'rounded' | 'rect';
  sizeClass?: string;
  borderColor?: string;
  darkSurface?: boolean;
}) {
  const safePhoto = sanitizePhotoDataUrl(photoDataUrl);
  const shapeClass =
    shape === 'circle'
      ? 'rounded-full'
      : shape === 'rounded'
        ? 'rounded-lg'
        : 'rounded-[3px]';

  if (safePhoto) {
    return (
      <div
        className={`${sizeClass} ${shapeClass} overflow-hidden shrink-0 border-2 shadow-sm bg-white`}
        style={{ borderColor }}
      >
        <img
          src={safePhoto}
          alt={fullName ? `${fullName} portrait` : 'Candidate portrait'}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} ${shapeClass} shrink-0 border-2 border-dashed flex flex-col items-center justify-center gap-0.5 text-center select-none`}
      style={{
        borderColor: darkSurface ? 'rgba(255,255,255,0.42)' : '#CBD5E1',
        backgroundColor: darkSurface ? 'rgba(255,255,255,0.10)' : '#F8FAFC',
        color: darkSurface ? 'rgba(255,255,255,0.82)' : '#64748B',
      }}
    >
      <Camera className="w-4 h-4 opacity-75" />
      <span className="text-[8.5px] font-semibold uppercase tracking-[0.06em] leading-none">
        Photo
      </span>
    </div>
  );
}

// ============================================================================
// 1. PURE OFFICIAL EUROPASS CV RENDERER (Reference Pages A9–A11)
// Features EU 12-star Flag + europass logo, dot-prefixed sections & CEFR grid
// ============================================================================
function OfficialEuropassLayout({
  resume,
  spec,
  highlightKeywords,
  paperSheet,
}: {
  resume: TailoredResumeContent;
  spec: ResumeTemplateSpec;
  highlightKeywords: string[];
  paperSheet: boolean;
}) {
  const containerClass = paperSheet
    ? 'print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] shadow-[0_6px_24px_rgba(10,10,10,0.06)] w-full max-w-[794px] mx-auto min-h-[1020px] h-auto overflow-hidden'
    : 'print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] overflow-hidden';

  const contactItems = splitContactItems(resume.contactLine);
  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const regionalPairs = formatRegionalMetaPairs(resume.regionalDetails);
  const languages = getCleanLanguages(resume.regionalDetails);

  const showPhoto = Boolean(resume.showEuropassPhoto);
  const safePhoto = sanitizePhotoDataUrl(resume.photoDataUrl);

  const motherTongues = languages.filter(
    (l) =>
      l.cefrLevel === 'Native' ||
      /native|mother/i.test(l.proficiency || '')
  );
  const otherLanguages = languages.filter((l) => !motherTongues.includes(l));

  const renderEuDotSection = (title: string) => (
    <div className="mt-5 mb-2.5">
      <div className="flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: '#003399' }}
          aria-hidden="true"
        />
        <h2
          className="text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ color: '#003399' }}
        >
          {title}
        </h2>
      </div>
      <div className="h-[1.25px] w-full mt-1" style={{ backgroundColor: '#003399' }} />
    </div>
  );

  return (
    <article
      className={`${containerClass} font-sans text-[11.5px] leading-[1.52]`}
      data-template={spec.id}
      data-category="Europass CV"
    >
      {/* Top Official Europass Header Band with EU 12-Star Flag + europass Mark */}
      <header
        className="px-7 sm:px-9 pt-6 pb-5 border-b"
        style={{ backgroundColor: '#F3F6FB', borderBottomColor: '#D6E0F5' }}
      >
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#475569]">
            Curriculum Vitae
          </div>
          <EuropassEuLogo />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {showPhoto && (
            <CandidatePortrait
              photoDataUrl={safePhoto}
              fullName={resume.fullName}
              shape="circle"
              sizeClass="w-[84px] h-[84px]"
              borderColor="#003399"
            />
          )}

          <div className="flex-1 min-w-0 space-y-1.5">
            <h1 className="text-[23px] font-bold tracking-[-0.02em] text-[#0F172A] leading-tight">
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12.5px] font-semibold" style={{ color: '#003399' }}>
                <HighlightedText text={resume.headline} terms={highlightKeywords} />
              </p>
            )}

            {/* Structured Europass Personal Information Grid */}
            <div className="pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-[#334155]">
              {regionalPairs.map((pair) => (
                <span key={pair.label}>
                  <strong className="font-semibold text-[#0F172A]">{pair.label}:</strong>{' '}
                  {pair.value}
                </span>
              ))}
              {contactItems.map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5">
                  {(idx > 0 || regionalPairs.length > 0) && (
                    <span className="text-[#94A3B8]">·</span>
                  )}
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Main Europass Document Body */}
      <div className="px-7 sm:px-9 pb-8 pt-2">
        {/* ABOUT ME / Personal Profile */}
        {resume.professionalSummary?.trim() && (
          <section>
            {renderEuDotSection('About Me')}
            <p className="text-[#18181B]">
              <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
            </p>
          </section>
        )}

        {/* WORK EXPERIENCE */}
        {resume.experience && resume.experience.length > 0 && (
          <section>
            {renderEuDotSection('Work Experience')}
            <div className="space-y-3.5">
              {resume.experience.map((exp, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-bold text-[#0F172A] text-[12px]">
                      {exp.title || 'Position Held'}
                      {exp.company && (
                        <span className="font-semibold text-[#334155]"> — {exp.company}</span>
                      )}
                    </h3>
                    {exp.dateRange?.trim() && (
                      <span className="text-[10.5px] font-semibold tabular-nums text-[#003399] shrink-0">
                        {exp.dateRange}
                      </span>
                    )}
                  </div>
                  {exp.location?.trim() && (
                    <p className="text-[10.5px] text-[#64748B]">{exp.location}</p>
                  )}
                  {exp.bullets && exp.bullets.length > 0 && (
                    <ul className="mt-1 space-y-1 pl-4 list-disc text-[#18181B]">
                      {exp.bullets
                        .map((b) => b.trim())
                        .filter(Boolean)
                        .map((bullet, bIdx) => (
                          <li key={bIdx} className="pl-0.5">
                            <HighlightedText text={bullet} terms={highlightKeywords} />
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* EDUCATION AND TRAINING */}
        {resume.education && resume.education.length > 0 && (
          <section>
            {renderEuDotSection('Education and Training')}
            <div className="space-y-2.5">
              {resume.education.map((edu, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-baseline justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-[#0F172A]">{edu.degree}</div>
                    {edu.institution && (
                      <div className="text-[11px] text-[#334155]">{edu.institution}</div>
                    )}
                    {edu.details && (
                      <p className="text-[10.5px] text-[#64748B] mt-0.5">{edu.details}</p>
                    )}
                  </div>
                  {edu.graduationYear && (
                    <span className="text-[10.5px] font-semibold tabular-nums text-[#003399] shrink-0">
                      {edu.graduationYear}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* DIGITAL SKILLS & CORE COMPETENCIES */}
        {(cleanCore.length > 0 || cleanTools.length > 0) && (
          <section>
            {renderEuDotSection('Digital Skills & Competencies')}
            <div className="space-y-1.5 text-[#18181B]">
              {cleanCore.length > 0 && (
                <p>
                  <span className="font-bold text-[#0F172A]">Core Competencies: </span>
                  <HighlightedText text={cleanCore.join(' | ')} terms={highlightKeywords} />
                </p>
              )}
              {cleanTools.length > 0 && (
                <p>
                  <span className="font-bold text-[#0F172A]">Digital &amp; Technical Tools: </span>
                  <HighlightedText text={cleanTools.join(' | ')} terms={highlightKeywords} />
                </p>
              )}
            </div>
          </section>
        )}

        {/* LANGUAGE SKILLS (Official Europass CEFR Table) */}
        {languages.length > 0 && (
          <section>
            {renderEuDotSection('Language Skills')}
            <div className="space-y-2">
              {motherTongues.length > 0 && (
                <p className="text-[11px] text-[#18181B]">
                  <strong className="font-bold text-[#0F172A]">Mother tongue(s): </strong>
                  {motherTongues.map((l) => l.language).join(', ')}
                </p>
              )}

              {(otherLanguages.length > 0 || motherTongues.length === 0) && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[10px] border border-[#CBD5E1]">
                    <thead>
                      <tr className="bg-[#EFF4FC] text-[#003399]">
                        <th className="border border-[#CBD5E1] px-2 py-1 text-left font-bold">
                          Language
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1 text-center font-bold">
                          Listening
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1 text-center font-bold">
                          Reading
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1 text-center font-bold">
                          Spoken Interaction
                        </th>
                        <th className="border border-[#CBD5E1] px-2 py-1 text-center font-bold">
                          Writing
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(otherLanguages.length > 0 ? otherLanguages : languages).map((lang, idx) => {
                        const lvl = lang.cefrLevel && lang.cefrLevel !== 'Native' ? lang.cefrLevel : 'C2';
                        return (
                          <tr key={idx}>
                            <td className="border border-[#CBD5E1] px-2 py-1 font-semibold text-[#0F172A]">
                              {lang.language}
                              {lang.proficiency && (
                                <span className="font-normal text-[#64748B]"> ({lang.proficiency})</span>
                              )}
                            </td>
                            <td className="border border-[#CBD5E1] px-2 py-1 text-center font-mono">
                              {lvl}
                            </td>
                            <td className="border border-[#CBD5E1] px-2 py-1 text-center font-mono">
                              {lvl}
                            </td>
                            <td className="border border-[#CBD5E1] px-2 py-1 text-center font-mono">
                              {lvl}
                            </td>
                            <td className="border border-[#CBD5E1] px-2 py-1 text-center font-mono">
                              {lvl}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="text-[9px] text-[#64748B] mt-1">
                    Levels: A1 and A2: Basic user · B1 and B2: Independent user · C1 and C2: Proficient user (CEFR)
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* CERTIFICATIONS & ADDITIONAL PROJECTS */}
        {(cleanCerts.length > 0 || cleanAdditional.length > 0) && (
          <section>
            {renderEuDotSection('Certifications & Additional Information')}
            <div className="space-y-2">
              {cleanCerts.length > 0 && (
                <p className="text-[#18181B]">
                  <strong className="font-bold text-[#0F172A]">Certifications: </strong>
                  <HighlightedText text={cleanCerts.join(' · ')} terms={highlightKeywords} />
                </p>
              )}
              {cleanAdditional.length > 0 && (
                <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanAdditional.map((item, idx) => (
                    <li key={idx}>
                      <HighlightedText text={item} terms={highlightKeywords} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}
      </div>
    </article>
  );
}

// ============================================================================
// 2. GRAPHICAL CV RENDERER (With Photo G1/G2/G5/G6/G7/G8 & Without Photo G3/G4)
// ============================================================================
function GraphicalResumeLayout({
  resume,
  spec,
  highlightKeywords,
  paperSheet,
}: {
  resume: TailoredResumeContent;
  spec: ResumeTemplateSpec;
  highlightKeywords: string[];
  paperSheet: boolean;
}) {
  const isSerifBody = spec.fontStyle === 'serif';
  const isSerifName = spec.fontStyle === 'serif' || spec.fontStyle === 'serif_sans';
  const isMono = spec.fontStyle === 'mono_accent';
  const showPhotoSlot = Boolean(spec.supportsPhoto);
  const safePhoto = sanitizePhotoDataUrl(resume.photoDataUrl);
  const initials = getInitials(resume.fullName);

  const contactItems = splitContactItems(resume.contactLine);
  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const languages = getCleanLanguages(resume.regionalDetails);

  const sidebarBg = spec.sidebarBgHex || '#1E293B';
  const sidebarText = spec.sidebarTextHex || '#FFFFFF';
  const sidebarIsDark = isDarkHex(sidebarBg);
  const sidebarMuted = sidebarIsDark ? 'rgba(255,255,255,0.74)' : '#52525B';
  const sidebarDivider = sidebarIsDark ? 'rgba(255,255,255,0.18)' : spec.ruleHex;
  const barTrackBg = sidebarIsDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.10)';
  const barFillBg = sidebarIsDark ? '#FFFFFF' : spec.accentHex;

  const bodyTextClass =
    spec.density === 'compact'
      ? 'text-[11.5px] leading-[1.45]'
      : spec.density === 'airy'
        ? 'text-[12.2px] leading-[1.58]'
        : 'text-[11.8px] leading-[1.5]';

  const containerClass = paperSheet
    ? 'print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] shadow-[0_6px_24px_rgba(10,10,10,0.06)] w-full max-w-[794px] mx-auto min-h-[1020px] h-auto overflow-hidden'
    : 'print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] overflow-hidden';

  const renderMainHeading = (title: string) => (
    <div className="flex items-center gap-2.5 mb-2.5">
      <h2
        className={`text-[10.5px] font-bold uppercase tracking-[0.12em] shrink-0 ${
          isMono ? 'font-mono' : ''
        }`}
        style={{ color: spec.headingHex || spec.accentHex }}
      >
        {title}
      </h2>
      <div className="h-[1.25px] flex-1" style={{ backgroundColor: spec.ruleHex }} />
    </div>
  );

  const renderExperienceBlock = () => (
    <div className="space-y-3.5">
      {(resume.experience || []).map((exp, idx) => (
        <div
          key={idx}
          className={spec.showTimeline ? 'relative pl-4 border-l-2' : ''}
          style={spec.showTimeline ? { borderLeftColor: spec.ruleHex } : undefined}
        >
          {spec.showTimeline && (
            <span
              className="w-2.5 h-2.5 rounded-full absolute -left-[6px] top-1 border-2 border-white"
              style={{ backgroundColor: spec.accentHex }}
              aria-hidden="true"
            />
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-bold text-[#0A0A0A] text-[12.2px]">
              {exp.title || 'Role Title'}
            </h3>
            {exp.dateRange?.trim() && (
              <span
                className={`text-[10px] font-semibold tabular-nums shrink-0 ${
                  isMono ? 'font-mono' : ''
                }`}
                style={{ color: spec.accentHex }}
              >
                {exp.dateRange}
              </span>
            )}
          </div>
          {(exp.company || exp.location) && (
            <p className="text-[11px] font-medium text-[#52525B]">
              {[exp.company, exp.location].filter(Boolean).join(' · ')}
            </p>
          )}
          {exp.bullets && exp.bullets.length > 0 && (
            <ul className="mt-1.5 space-y-1 pl-4 list-disc text-[#18181B]">
              {exp.bullets
                .map((b) => b.trim())
                .filter(Boolean)
                .map((bullet, bIdx) => (
                  <li key={bIdx} className="pl-0.5">
                    <HighlightedText text={bullet} terms={highlightKeywords} />
                  </li>
                ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );

  const renderSidebarSections = (includeContact: boolean, includeEducationInSidebar: boolean) => (
    <div className="space-y-5">
      {includeContact && contactItems.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Contact
          </div>
          <ul className="space-y-1 text-[10.5px] leading-snug break-words">
            {contactItems.map((item, idx) => (
              <li key={idx} style={{ color: sidebarText }}>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {includeEducationInSidebar && resume.education && resume.education.length > 0 && (
        <div className="space-y-2">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Education
          </div>
          <div className="space-y-2 text-[10.5px]">
            {resume.education.map((edu, idx) => (
              <div key={idx}>
                <div className="font-bold" style={{ color: sidebarText }}>
                  {edu.degree}
                </div>
                {edu.institution && (
                  <div style={{ color: sidebarMuted }}>{edu.institution}</div>
                )}
                {edu.graduationYear && (
                  <div className="text-[9.5px] tabular-nums" style={{ color: sidebarMuted }}>
                    {edu.graduationYear}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {cleanCore.length > 0 && (
        <div className="space-y-2">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Skills
          </div>
          <div className="space-y-1.5">
            {cleanCore.slice(0, 8).map((skill, idx) => {
              const barPct = Math.max(68, 96 - idx * 4);
              return (
                <div key={idx} className="space-y-1">
                  <div className="text-[10.5px] font-medium leading-tight">
                    <HighlightedText text={skill} terms={highlightKeywords} />
                  </div>
                  {spec.showSkillBars && (
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: barTrackBg }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${barPct}%`, backgroundColor: barFillBg }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {cleanTools.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Tools &amp; Stack
          </div>
          <div className="text-[10.5px] leading-relaxed" style={{ color: sidebarText }}>
            {cleanTools.join(' · ')}
          </div>
        </div>
      )}

      {languages.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Languages
          </div>
          <ul className="space-y-1 text-[10.5px]">
            {languages.map((lang, idx) => (
              <li key={idx} style={{ color: sidebarText }}>
                <span className="font-semibold">{lang.language}</span>
                {lang.proficiency && (
                  <span style={{ color: sidebarMuted }}> — {lang.proficiency}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {cleanCerts.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
            style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
          >
            Certifications
          </div>
          <ul className="space-y-1 text-[10.5px] leading-snug">
            {cleanCerts.map((cert, idx) => (
              <li key={idx} style={{ color: sidebarText }}>
                {cert}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  // ---- ARCHETYPE G4: SHADED SECTION BARS (WITHOUT PHOTO) ----
  if (spec.layout === 'graphical_shaded_bars') {
    const barBg = spec.sectionBgHex || '#E5E7EB';
    const barIsDark = isDarkHex(barBg);
    const barTextColor = barIsDark ? '#FFFFFF' : spec.headingHex || '#18181B';
    const allSkills = [...cleanCore, ...cleanTools];

    const renderShadedBar = (label: string) => (
      <div
        className="w-full px-3 py-1.5 mt-5 mb-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em]"
        style={{ backgroundColor: barBg, color: barTextColor }}
      >
        {label}
      </div>
    );

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} px-7 sm:px-10 py-8`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header className="text-center pb-4 border-b" style={{ borderBottomColor: spec.ruleHex }}>
          <h1
            className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[24px] ${
              spec.uppercaseName ? 'uppercase tracking-[0.1em]' : 'tracking-[-0.02em]'
            }`}
            style={{ color: '#0A0A0A' }}
          >
            {resume.fullName || 'Candidate Name'}
          </h1>
          {resume.headline?.trim() && (
            <p className="text-[12.5px] font-semibold mt-1" style={{ color: spec.accentHex }}>
              <HighlightedText text={resume.headline} terms={highlightKeywords} />
            </p>
          )}
          {contactItems.length > 0 && (
            <p className="text-[10.5px] text-[#52525B] mt-1.5">
              {contactItems.join('  ·  ')}
            </p>
          )}
        </header>

        {resume.professionalSummary?.trim() && (
          <section>
            {renderShadedBar('Summary')}
            <p className="text-[#18181B]">
              <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
            </p>
          </section>
        )}

        {resume.experience && resume.experience.length > 0 && (
          <section>
            {renderShadedBar('Work Experience')}
            {renderExperienceBlock()}
          </section>
        )}

        {resume.education && resume.education.length > 0 && (
          <section>
            {renderShadedBar('Education')}
            <div className="space-y-2">
              {resume.education.map((edu, idx) => (
                <div key={idx} className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0A0A0A]">{edu.degree}</span>
                    {edu.institution && <span className="text-[#3F3F46]"> — {edu.institution}</span>}
                    {edu.details && <p className="text-[10.5px] text-[#52525B]">{edu.details}</p>}
                  </div>
                  {edu.graduationYear && (
                    <span className="text-[10.5px] font-mono tabular-nums text-[#52525B]">
                      {edu.graduationYear}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {allSkills.length > 0 && (
          <section>
            {renderShadedBar('Key Skills')}
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 pl-4 list-disc text-[#18181B]">
              {allSkills.map((skill, idx) => (
                <li key={idx}>
                  <HighlightedText text={skill} terms={highlightKeywords} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {(cleanCerts.length > 0 || languages.length > 0) && (
          <section>
            {renderShadedBar('Certifications & Languages')}
            <div className="space-y-1.5 text-[#18181B]">
              {cleanCerts.length > 0 && (
                <p>
                  <strong className="font-bold">Certifications: </strong>
                  {cleanCerts.join(' · ')}
                </p>
              )}
              {languages.length > 0 && (
                <p>
                  <strong className="font-bold">Languages: </strong>
                  {languages.map((l) => `${l.language} (${l.proficiency})`).join(' · ')}
                </p>
              )}
            </div>
          </section>
        )}
      </article>
    );
  }

  // ---- ARCHETYPE G3: FULL-WIDTH HERO BANNER + BOTTOM 2-COL SPLIT (WITHOUT PHOTO) ----
  if (spec.layout === 'graphical_hero_nophoto') {
    const bannerBg = spec.bannerBgHex || '#2C3E50';
    const bannerText = spec.bannerTextHex || '#FFFFFF';

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} flex flex-col`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header
          className="px-7 sm:px-9 py-6"
          style={{ backgroundColor: bannerBg, color: bannerText }}
        >
          <h1
            className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[24px] ${
              spec.uppercaseName ? 'uppercase tracking-[0.08em]' : 'tracking-[-0.02em]'
            }`}
          >
            {resume.fullName || 'Candidate Name'}
          </h1>
          {resume.headline?.trim() && (
            <p className="text-[12.5px] font-medium opacity-90 mt-1">
              <HighlightedText text={resume.headline} terms={highlightKeywords} />
            </p>
          )}
          {contactItems.length > 0 && (
            <div className="pt-3 mt-3 border-t border-white/20 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] opacity-90">
              {contactItems.map((item, idx) => (
                <span key={idx}>{item}</span>
              ))}
            </div>
          )}
        </header>

        <div className="px-7 sm:px-9 py-6 space-y-5 flex-1">
          {resume.professionalSummary?.trim() && (
            <section>
              {renderMainHeading('Summary')}
              <p className="text-[#18181B]">
                <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
              </p>
            </section>
          )}

          {resume.experience && resume.experience.length > 0 && (
            <section>
              {renderMainHeading('Work Experience')}
              {renderExperienceBlock()}
            </section>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1">
            <div className="space-y-4">
              {resume.education && resume.education.length > 0 && (
                <section>
                  {renderMainHeading('Education')}
                  <div className="space-y-2">
                    {resume.education.map((edu, idx) => (
                      <div key={idx}>
                        <div className="font-bold text-[#0A0A0A]">{edu.degree}</div>
                        <div className="text-[11px] text-[#52525B]">
                          {[edu.institution, edu.graduationYear].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {cleanCerts.length > 0 && (
                <section>
                  {renderMainHeading('Certifications')}
                  <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                    {cleanCerts.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>

            <div className="space-y-4">
              {(cleanCore.length > 0 || cleanTools.length > 0) && (
                <section>
                  {renderMainHeading('Key Skills')}
                  <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                    {[...cleanCore, ...cleanTools].slice(0, 12).map((s, idx) => (
                      <li key={idx}>
                        <HighlightedText text={s} terms={highlightKeywords} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {languages.length > 0 && (
                <section>
                  {renderMainHeading('Languages')}
                  <p className="text-[#18181B]">
                    {languages.map((l) => `${l.language} (${l.proficiency})`).join(' · ')}
                  </p>
                </section>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }

  // ---- ARCHETYPE G1 & G6: TOP HERO BAND + OVERLAPPING CIRCULAR PHOTO + SIDEBAR ----
  if (spec.layout === 'graphical_banner_sidebar') {
    const bannerBg = spec.bannerBgHex || '#1E3A5F';
    const bannerText = spec.bannerTextHex || '#FFFFFF';
    const bannerIsDark = isDarkHex(bannerBg);

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} flex flex-col`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header
          className="px-6 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-center gap-5"
          style={{ backgroundColor: bannerBg, color: bannerText }}
        >
          {showPhotoSlot && (
            <CandidatePortrait
              photoDataUrl={safePhoto}
              fullName={resume.fullName}
              shape={spec.photoShape || 'circle'}
              sizeClass="w-[88px] h-[88px]"
              borderColor="#FFFFFF"
              darkSurface={bannerIsDark}
            />
          )}
          <div className="min-w-0">
            <h1
              className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[24px] ${
                spec.uppercaseName ? 'uppercase tracking-[0.08em]' : 'tracking-[-0.02em]'
              }`}
            >
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12.5px] font-medium opacity-90 mt-0.5">
                <HighlightedText text={resume.headline} terms={highlightKeywords} />
              </p>
            )}
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-[225px_1fr] flex-1">
          <aside className="p-6" style={{ backgroundColor: sidebarBg, color: sidebarText }}>
            {renderSidebarSections(true, true)}
          </aside>
          <div className="p-6 sm:p-7 space-y-5 min-w-0">
            {resume.professionalSummary?.trim() && (
              <section>
                {renderMainHeading('About Me')}
                <p className="text-[#18181B]">
                  <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
                </p>
              </section>
            )}
            {resume.experience && resume.experience.length > 0 && (
              <section>
                {renderMainHeading('Work Experience')}
                {renderExperienceBlock()}
              </section>
            )}
            {cleanAdditional.length > 0 && (
              <section>
                {renderMainHeading('Projects & Highlights')}
                <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanAdditional.map((item, idx) => (
                    <li key={idx}>
                      <HighlightedText text={item} terms={highlightKeywords} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </article>
    );
  }

  // ---- ARCHETYPE G2: DARK TOP-LEFT PORTRAIT BLOCK + TINTED SIDEBAR + TIMELINE ----
  if (spec.layout === 'graphical_charcoal_sidebar') {
    const topBg = spec.bannerBgHex || '#2D2D30';
    const topText = spec.bannerTextHex || '#FFFFFF';

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} grid grid-cols-1 sm:grid-cols-[235px_1fr]`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <div className="flex flex-col">
          <div className="p-6 space-y-3" style={{ backgroundColor: topBg, color: topText }}>
            {showPhotoSlot && (
              <CandidatePortrait
                photoDataUrl={safePhoto}
                fullName={resume.fullName}
                shape={spec.photoShape || 'rounded'}
                sizeClass="w-24 h-24"
                borderColor="rgba(255,255,255,0.65)"
                darkSurface
              />
            )}
            <div>
              <h1
                className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[19px] leading-tight ${
                  spec.uppercaseName ? 'uppercase tracking-[0.06em]' : ''
                }`}
              >
                {resume.fullName || 'Candidate Name'}
              </h1>
              {resume.headline?.trim() && (
                <p className="text-[11px] opacity-85 mt-1">{resume.headline}</p>
              )}
            </div>
            {contactItems.length > 0 && (
              <ul className="pt-2 border-t border-white/15 space-y-1 text-[10px] opacity-90 break-words">
                {contactItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </div>
          <aside className="p-6 flex-1" style={{ backgroundColor: sidebarBg, color: sidebarText }}>
            {renderSidebarSections(false, true)}
          </aside>
        </div>

        <div className="p-6 sm:p-7 space-y-5 min-w-0">
          {resume.professionalSummary?.trim() && (
            <section>
              {renderMainHeading('Career Summary')}
              <p className="text-[#18181B]">
                <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
              </p>
            </section>
          )}
          {resume.experience && resume.experience.length > 0 && (
            <section>
              {renderMainHeading('Work Experience')}
              {renderExperienceBlock()}
            </section>
          )}
          {cleanAdditional.length > 0 && (
            <section>
              {renderMainHeading('Key Highlights')}
              <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                {cleanAdditional.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </article>
    );
  }

  // ---- ARCHETYPE G5: MINIMALIST EDITORIAL HAIRLINE CROSS-GRID (WITH PHOTO) ----
  if (spec.layout === 'graphical_editorial_grid') {
    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} flex flex-col`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header
          className="px-7 sm:px-9 py-7 flex flex-col sm:flex-row sm:items-center gap-6 border-b"
          style={{ borderBottomColor: spec.ruleHex }}
        >
          {showPhotoSlot && (
            <CandidatePortrait
              photoDataUrl={safePhoto}
              fullName={resume.fullName}
              shape="circle"
              sizeClass="w-[86px] h-[86px]"
              borderColor={spec.accentHex}
            />
          )}
          <div>
            <h1
              className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[25px] uppercase tracking-[0.12em] leading-tight`}
              style={{ color: spec.accentHex }}
            >
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12px] font-medium text-[#52525B] uppercase tracking-[0.1em] mt-1">
                {resume.headline}
              </p>
            )}
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-[225px_1fr] flex-1">
          <aside
            className="p-6 sm:p-7 sm:border-r"
            style={{ borderRightColor: spec.ruleHex, color: '#18181B' }}
          >
            {renderSidebarSections(true, true)}
          </aside>
          <div className="p-6 sm:p-7 space-y-5 min-w-0">
            {resume.professionalSummary?.trim() && (
              <section>
                {renderMainHeading('Summary')}
                <p className="text-[#18181B]">
                  <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
                </p>
              </section>
            )}
            {resume.experience && resume.experience.length > 0 && (
              <section>
                {renderMainHeading('Work Experience')}
                {renderExperienceBlock()}
              </section>
            )}
            {cleanAdditional.length > 0 && (
              <section>
                {renderMainHeading('Selected Projects')}
                <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanAdditional.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </article>
    );
  }

  // ---- ARCHETYPE G8: WARM SPLIT HEADER WITH RIGHT RECTANGULAR PORTRAIT ----
  if (spec.layout === 'graphical_split_portrait') {
    const headerBg = spec.bannerBgHex || '#EDE6DC';
    const headerText = spec.bannerTextHex || '#1C1917';

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} flex flex-col`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header
          className="px-7 sm:px-9 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 border-b"
          style={{ backgroundColor: headerBg, color: headerText, borderBottomColor: spec.ruleHex }}
        >
          <div className="space-y-2 flex-1 min-w-0">
            <h1
              className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[24px] leading-tight ${
                spec.uppercaseName ? 'uppercase tracking-[0.06em]' : ''
              }`}
            >
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12px] font-semibold" style={{ color: spec.accentHex }}>
                <HighlightedText text={resume.headline} terms={highlightKeywords} />
              </p>
            )}
            {contactItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[10.5px] opacity-85 pt-1">
                {contactItems.map((item, idx) => (
                  <div key={idx} className="truncate">
                    {item}
                  </div>
                ))}
              </div>
            )}
          </div>
          {showPhotoSlot && (
            <CandidatePortrait
              photoDataUrl={safePhoto}
              fullName={resume.fullName}
              shape={spec.photoShape || 'rect'}
              sizeClass="w-[92px] h-[108px]"
              borderColor="#FFFFFF"
              darkSurface={isDarkHex(headerBg)}
            />
          )}
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_235px] flex-1">
          <div className="p-6 sm:p-7 space-y-5 min-w-0">
            {resume.experience && resume.experience.length > 0 && (
              <section>
                {renderMainHeading('Work Experience')}
                {renderExperienceBlock()}
              </section>
            )}
            {cleanAdditional.length > 0 && (
              <section>
                {renderMainHeading('Projects & References')}
                <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanAdditional.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="p-6 space-y-5" style={{ backgroundColor: sidebarBg, color: sidebarText }}>
            {resume.professionalSummary?.trim() && (
              <div className="space-y-1.5">
                <div
                  className="text-[9.5px] font-bold uppercase tracking-[0.14em] pb-1 border-b"
                  style={{ borderBottomColor: sidebarDivider, color: sidebarMuted }}
                >
                  Summary
                </div>
                <p className="text-[10.5px] leading-relaxed" style={{ color: sidebarText }}>
                  <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
                </p>
              </div>
            )}
            {renderSidebarSections(false, true)}
          </aside>
        </div>
      </article>
    );
  }

  // ---- BANNER SPLIT (With Photo OR Without Photo) ----
  if (spec.layout === 'graphical_banner_split') {
    const bannerBg = spec.bannerBgHex || spec.accentHex;
    const bannerText = spec.bannerTextHex || '#FFFFFF';
    const bannerIsDark = isDarkHex(bannerBg);

    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} flex flex-col`}
        data-template={spec.id}
        data-category="Graphical CV"
      >
        <header
          className="px-6 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
          style={{ backgroundColor: bannerBg, color: bannerText }}
        >
          <div className="flex items-center gap-4 min-w-0">
            {showPhotoSlot ? (
              <CandidatePortrait
                photoDataUrl={safePhoto}
                fullName={resume.fullName}
                shape={spec.photoShape || 'circle'}
                sizeClass="w-[74px] h-[74px]"
                borderColor="#FFFFFF"
                darkSurface={bannerIsDark}
              />
            ) : spec.showMonogram ? (
              <div
                className="w-12 h-12 rounded-lg flex items-center justify-center text-base font-bold tracking-[0.06em] shrink-0"
                style={{
                  backgroundColor: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.28)',
                  color: bannerText,
                }}
              >
                {initials}
              </div>
            ) : null}

            <div className="min-w-0">
              <h1
                className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold ${
                  spec.uppercaseName
                    ? 'text-[21px] uppercase tracking-[0.06em]'
                    : 'text-[24px] tracking-[-0.02em]'
                }`}
              >
                {resume.fullName || 'Candidate Name'}
              </h1>
              {resume.headline?.trim() && (
                <p className="text-[12px] font-medium opacity-90 mt-0.5">
                  <HighlightedText text={resume.headline} terms={highlightKeywords} />
                </p>
              )}
            </div>
          </div>

          {contactItems.length > 0 && (
            <div className="text-[10.5px] opacity-90 sm:text-right space-y-0.5 shrink-0">
              {contactItems.slice(0, 4).map((item, idx) => (
                <div key={idx}>{item}</div>
              ))}
            </div>
          )}
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_230px] flex-1">
          <div className="p-6 sm:p-7 space-y-5 min-w-0">
            {resume.professionalSummary?.trim() && (
              <section>
                {renderMainHeading('Profile')}
                <p className="text-[#18181B]">
                  <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
                </p>
              </section>
            )}
            {resume.experience && resume.experience.length > 0 && (
              <section>
                {renderMainHeading('Experience')}
                {renderExperienceBlock()}
              </section>
            )}
            {resume.education && resume.education.length > 0 && (
              <section>
                {renderMainHeading('Education')}
                <div className="space-y-2">
                  {resume.education.map((edu, idx) => (
                    <div key={idx} className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#0A0A0A]">{edu.degree}</span>
                        {edu.institution && <span className="text-[#3F3F46]"> — {edu.institution}</span>}
                      </div>
                      {edu.graduationYear && (
                        <span className="text-[10.5px] font-mono text-[#52525B]">{edu.graduationYear}</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
          <aside className="p-6" style={{ backgroundColor: sidebarBg, color: sidebarText }}>
            {renderSidebarSections(false, false)}
          </aside>
        </div>
      </article>
    );
  }

  // ---- ARCHETYPE G7 & LEFT / RIGHT SIDEBAR (With Photo OR Without Photo) ----
  const isRightSidebar = spec.layout === 'graphical_sidebar_right';

  const sidebarNode = (
    <aside
      className="p-6 space-y-5 flex flex-col"
      style={{ backgroundColor: sidebarBg, color: sidebarText }}
    >
      {showPhotoSlot ? (
        <div className="flex justify-center pb-1">
          <CandidatePortrait
            photoDataUrl={safePhoto}
            fullName={resume.fullName}
            shape={spec.photoShape || 'circle'}
            sizeClass="w-[92px] h-[92px]"
            borderColor={sidebarIsDark ? 'rgba(255,255,255,0.85)' : spec.accentHex}
            darkSurface={sidebarIsDark}
          />
        </div>
      ) : spec.showMonogram ? (
        <div
          className="w-12 h-12 rounded-lg flex items-center justify-center text-base font-bold tracking-[0.06em]"
          style={{
            backgroundColor: sidebarIsDark ? 'rgba(255,255,255,0.14)' : spec.accentHex,
            color: '#FFFFFF',
            border: sidebarIsDark ? '1px solid rgba(255,255,255,0.25)' : 'none',
          }}
        >
          {initials}
        </div>
      ) : null}

      {renderSidebarSections(true, true)}
    </aside>
  );

  const mainNode = (
    <div className="p-6 sm:p-7 space-y-5 flex-1 min-w-0">
      <header className="pb-4 border-b-2" style={{ borderBottomColor: spec.accentHex }}>
        <h1
          className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold ${
            spec.uppercaseName
              ? 'text-[22px] uppercase tracking-[0.07em]'
              : 'text-[25px] tracking-[-0.02em]'
          }`}
          style={{ color: spec.accentHex === '#0A0A0A' ? '#0A0A0A' : '#0F172A' }}
        >
          {resume.fullName || 'Candidate Name'}
        </h1>
        {resume.headline?.trim() && (
          <p className="text-[12.5px] font-semibold mt-0.5" style={{ color: spec.accentHex }}>
            <HighlightedText text={resume.headline} terms={highlightKeywords} />
          </p>
        )}
      </header>

      {resume.professionalSummary?.trim() && (
        <section>
          {renderMainHeading('Profile')}
          <p className="text-[#18181B]">
            <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
          </p>
        </section>
      )}

      {resume.experience && resume.experience.length > 0 && (
        <section>
          {renderMainHeading('Work Experience')}
          {renderExperienceBlock()}
        </section>
      )}

      {cleanAdditional.length > 0 && (
        <section>
          {renderMainHeading('Highlights & Projects')}
          <ul className="space-y-1 pl-4 list-disc text-[#18181B]">
            {cleanAdditional.map((item, idx) => (
              <li key={idx}>
                <HighlightedText text={item} terms={highlightKeywords} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  return (
    <article
      className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass} grid grid-cols-1 ${
        isRightSidebar ? 'sm:grid-cols-[1fr_230px]' : 'sm:grid-cols-[230px_1fr]'
      }`}
      data-template={spec.id}
      data-category="Graphical CV"
    >
      {isRightSidebar ? (
        <>
          {mainNode}
          {sidebarNode}
        </>
      ) : (
        <>
          {sidebarNode}
          {mainNode}
        </>
      )}
    </article>
  );
}

// ============================================================================
// 3. ATS CV RENDERER (Domestic, GCC & International — Excluding Europe, A1–A8)
// ============================================================================
function AtsResumeLayout({
  resume,
  spec,
  highlightKeywords,
  paperSheet,
}: {
  resume: TailoredResumeContent;
  spec: ResumeTemplateSpec;
  highlightKeywords: string[];
  paperSheet: boolean;
}) {
  const isSerifBody = spec.fontStyle === 'serif';
  const isSerifName = spec.fontStyle === 'serif' || spec.fontStyle === 'serif_sans';
  const isMonoAccent = spec.fontStyle === 'mono_accent';
  const isCentered = spec.headerAlign === 'center';
  const safePhoto = sanitizePhotoDataUrl(resume.photoDataUrl);

  const densityPadding =
    spec.density === 'compact'
      ? paperSheet
        ? 'p-6 sm:p-8'
        : 'p-5 sm:p-6'
      : spec.density === 'airy'
        ? paperSheet
          ? 'p-8 sm:p-11'
          : 'p-6 sm:p-8'
        : paperSheet
          ? 'p-7 sm:p-10'
          : 'p-6 sm:p-8';

  const bodyTextClass =
    spec.density === 'compact'
      ? 'text-[11.5px] leading-[1.45]'
      : spec.density === 'airy'
        ? 'text-[12.5px] leading-[1.6]'
        : 'text-[12px] leading-[1.52]';

  const sectionSpacingClass =
    spec.density === 'compact' ? 'mt-3.5' : spec.density === 'airy' ? 'mt-6' : 'mt-5';

  const expListSpacingClass =
    spec.density === 'compact'
      ? 'mt-2 space-y-2.5'
      : spec.density === 'airy'
        ? 'mt-3 space-y-4'
        : 'mt-2.5 space-y-3.5';

  const bulletSpacingClass =
    spec.density === 'compact' ? 'mt-1 space-y-0.5' : 'mt-1.5 space-y-1';

  const containerClass = paperSheet
    ? `print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] shadow-[0_6px_24px_rgba(10,10,10,0.06)] w-full max-w-[794px] mx-auto min-h-[1020px] h-auto ${
        spec.layout === 'ats_banner_photo' ? 'overflow-hidden' : densityPadding
      }`
    : `print-resume-sheet bg-white text-[#0A0A0A] border border-[#E5E7EB] ${
        spec.layout === 'ats_banner_photo' ? 'overflow-hidden' : densityPadding
      }`;

  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const regionalPairs = formatRegionalMetaPairs(resume.regionalDetails);
  const languages = getCleanLanguages(resume.regionalDetails);
  const contactItems = splitContactItems(resume.contactLine);

  const gccHeaderLine = spec.showGccDetails
    ? [
        ...regionalPairs
          .filter((p) => ['Visa Status', 'Driving Licence', 'Availability'].includes(p.label))
          .map((p) => `${p.label}: ${p.value}`),
      ]
    : [];

  const renderSectionHeading = (title: string) => {
    if (spec.sectionStyle === 'tinted_bar') {
      return (
        <h2
          className="text-[10.5px] font-bold uppercase tracking-[0.1em] px-2.5 py-1 border-b"
          style={{
            color: spec.headingHex,
            backgroundColor: spec.sectionBgHex || '#EFF6FF',
            borderBottomColor: spec.ruleHex,
          }}
        >
          {title}
        </h2>
      );
    }

    if (spec.sectionStyle === 'top_hairline') {
      return (
        <h2
          className="text-[10px] font-semibold uppercase tracking-[0.14em] pt-2.5 border-t"
          style={{ color: spec.headingHex, borderTopColor: spec.ruleHex }}
        >
          {title}
        </h2>
      );
    }

    if (spec.sectionStyle === 'dashed_rule') {
      return (
        <h2
          className="font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] pb-1 border-b border-dashed"
          style={{ color: spec.headingHex, borderBottomColor: spec.ruleHex }}
        >
          {title}
        </h2>
      );
    }

    return (
      <h2
        className="text-[10.5px] font-bold uppercase tracking-[0.11em] pb-1 border-b"
        style={{ color: spec.headingHex, borderBottomColor: spec.ruleHex }}
      >
        {title}
      </h2>
    );
  };

  // ---- ATS ARCHETYPE A6 & A8: HAIRLINE SPLIT TWO-COLUMN ATS ----
  if (spec.layout === 'ats_split_hairline') {
    const hasDarkRoleBar = Boolean(spec.bannerBgHex);
    return (
      <article
        className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass}`}
        data-template={spec.id}
        data-category="ATS CV"
      >
        <header
          className="pb-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{ borderBottomColor: spec.ruleHex }}
        >
          <div className="space-y-1.5 flex-1 min-w-0">
            <h1
              className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[23px] ${
                spec.uppercaseName ? 'uppercase tracking-[0.06em]' : 'tracking-[-0.02em]'
              }`}
              style={{ color: '#0A0A0A' }}
            >
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              hasDarkRoleBar ? (
                <div
                  className="inline-block px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]"
                  style={{
                    backgroundColor: spec.bannerBgHex,
                    color: spec.bannerTextHex || '#FFFFFF',
                  }}
                >
                  <HighlightedText text={resume.headline} terms={highlightKeywords} />
                </div>
              ) : (
                <p className="text-[12px] font-semibold" style={{ color: spec.accentHex }}>
                  <HighlightedText text={resume.headline} terms={highlightKeywords} />
                </p>
              )
            )}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {contactItems.length > 0 && (
              <div className="text-[10.5px] text-[#3F3F46] sm:text-right space-y-0.5">
                {contactItems.slice(0, 4).map((item, idx) => (
                  <div key={idx}>{item}</div>
                ))}
              </div>
            )}
            {spec.supportsPhoto && safePhoto && (
              <CandidatePortrait
                photoDataUrl={safePhoto}
                fullName={resume.fullName}
                shape="circle"
                sizeClass="w-16 h-16"
                borderColor={spec.ruleHex}
              />
            )}
          </div>
        </header>

        {resume.professionalSummary?.trim() && (
          <section className="py-3.5 border-b" style={{ borderBottomColor: spec.ruleHex }}>
            <p className="text-[#18181B]">
              <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
            </p>
          </section>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-[215px_1fr] gap-6 pt-4">
          {/* Left Hairline Column: Education, Skills, Languages, Regional Details */}
          <div
            className="space-y-4 sm:pr-5 sm:border-r"
            style={{ borderRightColor: spec.ruleHex }}
          >
            {resume.education && resume.education.length > 0 && (
              <section>
                {renderSectionHeading('Education')}
                <div className="mt-2 space-y-2">
                  {resume.education.map((edu, idx) => (
                    <div key={idx}>
                      <div className="font-bold text-[#0A0A0A] text-[11.5px]">{edu.degree}</div>
                      {edu.institution && (
                        <div className="text-[11px] text-[#3F3F46]">{edu.institution}</div>
                      )}
                      {edu.graduationYear && (
                        <div className="text-[10px] font-mono text-[#71717A]">{edu.graduationYear}</div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {cleanCore.length > 0 && (
              <section>
                {renderSectionHeading('Core Competencies')}
                <ul className="mt-2 space-y-1 pl-4 list-disc text-[11px] text-[#18181B]">
                  {cleanCore.map((s, idx) => (
                    <li key={idx}>
                      <HighlightedText text={s} terms={highlightKeywords} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {cleanTools.length > 0 && (
              <section>
                {renderSectionHeading('Technical Skills')}
                <p className="mt-2 text-[11px] text-[#18181B]">{cleanTools.join(' · ')}</p>
              </section>
            )}

            {languages.length > 0 && (
              <section>
                {renderSectionHeading('Languages')}
                <ul className="mt-2 space-y-1 text-[11px] text-[#18181B]">
                  {languages.map((l, idx) => (
                    <li key={idx}>
                      <span className="font-semibold">{l.language}</span> ({l.proficiency})
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {spec.showGccDetails && regionalPairs.length > 0 && (
              <section>
                {renderSectionHeading('Personal Details')}
                <dl className="mt-2 space-y-1 text-[10.5px] text-[#3F3F46]">
                  {regionalPairs.map((pair) => (
                    <div key={pair.label}>
                      <dt className="inline font-semibold text-[#0A0A0A]">{pair.label}: </dt>
                      <dd className="inline">{pair.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>

          {/* Right Column: Experience, Certifications, Projects */}
          <div className="space-y-4 min-w-0">
            {resume.experience && resume.experience.length > 0 && (
              <section>
                {renderSectionHeading('Professional Experience')}
                <div className="mt-2.5 space-y-3.5">
                  {resume.experience.map((exp, idx) => (
                    <div key={idx}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-bold text-[#0A0A0A] text-[12px]">
                          {exp.title || 'Role Title'}
                        </h3>
                        {exp.dateRange?.trim() && (
                          <span className="text-[10px] font-mono text-[#52525B] tabular-nums">
                            {exp.dateRange}
                          </span>
                        )}
                      </div>
                      {(exp.company || exp.location) && (
                        <p className="text-[11px] font-medium text-[#52525B]">
                          {[exp.company, exp.location].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {exp.bullets && exp.bullets.length > 0 && (
                        <ul className="mt-1 space-y-1 pl-4 list-disc text-[#18181B]">
                          {exp.bullets
                            .map((b) => b.trim())
                            .filter(Boolean)
                            .map((bullet, bIdx) => (
                              <li key={bIdx}>
                                <HighlightedText text={bullet} terms={highlightKeywords} />
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {cleanCerts.length > 0 && (
              <section>
                {renderSectionHeading('Certifications')}
                <ul className="mt-2 space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanCerts.map((cert, idx) => (
                    <li key={idx}>{cert}</li>
                  ))}
                </ul>
              </section>
            )}

            {cleanAdditional.length > 0 && (
              <section>
                {renderSectionHeading('Additional Experience')}
                <ul className="mt-2 space-y-1 pl-4 list-disc text-[#18181B]">
                  {cleanAdditional.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </article>
    );
  }

  // ---- ATS ARCHETYPE A3: FULL-WIDTH COLORED BANNER + OPTIONAL CIRCULAR PHOTO + CLEAN ATS BODY ----
  const isBannerAts = spec.layout === 'ats_banner_photo';

  const renderStandardHeader = () => {
    if (isBannerAts) {
      const bannerBg = spec.bannerBgHex || '#134E4A';
      const bannerText = spec.bannerTextHex || '#FFFFFF';
      return (
        <header
          className="px-7 sm:px-9 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{ backgroundColor: bannerBg, color: bannerText }}
        >
          <div className="space-y-1.5 flex-1 min-w-0">
            <h1
              className={`${isSerifName ? 'font-doc-serif' : 'font-sans'} font-bold text-[23px] ${
                spec.uppercaseName ? 'uppercase tracking-[0.06em]' : ''
              }`}
            >
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12px] font-medium opacity-90">
                <HighlightedText text={resume.headline} terms={highlightKeywords} />
              </p>
            )}
            {contactItems.length > 0 && (
              <p className="text-[10.5px] opacity-85 pt-1">
                {contactItems.join('  |  ')}
              </p>
            )}
          </div>
          {spec.supportsPhoto && (
            <CandidatePortrait
              photoDataUrl={safePhoto}
              fullName={resume.fullName}
              shape="circle"
              sizeClass="w-[74px] h-[74px]"
              borderColor="rgba(255,255,255,0.85)"
              darkSurface
            />
          )}
        </header>
      );
    }

    const nameClasses = `${
      isSerifName ? 'font-doc-serif' : 'font-sans'
    } font-bold ${
      spec.uppercaseName
        ? 'text-[22px] uppercase tracking-[0.06em]'
        : spec.density === 'compact'
          ? 'text-[21px] tracking-[-0.02em]'
          : 'text-[24px] tracking-[-0.02em]'
    }`;

    const nameColor =
      spec.id === 'navy_corporate' ||
      spec.id === 'slate_executive' ||
      spec.id === 'ats_a4_teal_serif'
        ? spec.accentHex
        : '#0A0A0A';

    if (spec.headerStyle === 'split_inline') {
      return (
        <header
          className="pb-3 border-b-2 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2"
          style={{ borderBottomColor: spec.ruleHex }}
        >
          <div>
            <h1 className={nameClasses} style={{ color: nameColor }}>
              {resume.fullName || 'Candidate Name'}
            </h1>
            {resume.headline?.trim() && (
              <p className="text-[12px] font-medium text-[#3F3F46] mt-0.5">
                <HighlightedText text={resume.headline} terms={highlightKeywords} />
              </p>
            )}
          </div>
          {resume.contactLine?.trim() && (
            <p className="text-[10.5px] text-[#3F3F46] sm:text-right leading-snug max-w-[330px]">
              {resume.contactLine}
            </p>
          )}
        </header>
      );
    }

    if (spec.headerStyle === 'tinted_band') {
      return (
        <header
          className="-mx-4 sm:-mx-5 px-4 sm:px-5 py-4 rounded-sm border-b"
          style={{
            backgroundColor: spec.headerBgHex || '#F4F4F5',
            borderBottomColor: spec.ruleHex,
          }}
        >
          <h1 className={nameClasses} style={{ color: nameColor }}>
            {resume.fullName || 'Candidate Name'}
          </h1>
          {resume.headline?.trim() && (
            <p className="text-[12.5px] font-semibold mt-0.5" style={{ color: spec.accentHex }}>
              <HighlightedText text={resume.headline} terms={highlightKeywords} />
            </p>
          )}
          {resume.contactLine?.trim() && (
            <p className="text-[11px] text-[#52525B] mt-1.5 leading-snug">{resume.contactLine}</p>
          )}
          {gccHeaderLine.length > 0 && (
            <p className="text-[10.5px] text-[#3F3F46] mt-1">{gccHeaderLine.join('  ·  ')}</p>
          )}
        </header>
      );
    }

    if (spec.headerStyle === 'double_rule') {
      return (
        <header
          className={`pb-3.5 ${isCentered ? 'text-center' : 'text-left'}`}
          style={{ borderBottom: `3px double ${spec.ruleHex}` }}
        >
          <h1 className={nameClasses} style={{ color: nameColor }}>
            {resume.fullName || 'Candidate Name'}
          </h1>
          {resume.headline?.trim() && (
            <p className="text-[12.5px] font-medium text-[#3F3F46] mt-0.5">
              <HighlightedText text={resume.headline} terms={highlightKeywords} />
            </p>
          )}
          {resume.contactLine?.trim() && (
            <p className="text-[11px] text-[#52525B] mt-1.5 leading-snug">{resume.contactLine}</p>
          )}
          {gccHeaderLine.length > 0 && (
            <p className="text-[10.5px] text-[#3F3F46] mt-1">{gccHeaderLine.join('  ·  ')}</p>
          )}
        </header>
      );
    }

    const headerBorderWidth = spec.headerStyle === 'minimal_rule' ? 'border-b' : 'border-b-2';
    const headerBorderColor =
      spec.headerStyle === 'minimal_rule' ? spec.ruleHex : spec.accentHex;

    return (
      <header
        className={`pb-3.5 ${headerBorderWidth} ${isCentered ? 'text-center' : 'text-left'}`}
        style={{ borderBottomColor: headerBorderColor }}
      >
        <h1 className={nameClasses} style={{ color: nameColor }}>
          {resume.fullName || 'Candidate Name'}
        </h1>
        {resume.headline?.trim() && (
          <p
            className={`text-[12.5px] font-medium mt-0.5 ${isMonoAccent ? 'font-mono text-[11.5px]' : ''}`}
            style={{
              color:
                spec.accentHex === '#0A0A0A' || spec.accentHex === '#0F172A'
                  ? '#3F3F46'
                  : spec.accentHex,
            }}
          >
            <HighlightedText text={resume.headline} terms={highlightKeywords} />
          </p>
        )}
        {resume.contactLine?.trim() && (
          <p
            className={`text-[11px] text-[#52525B] mt-1.5 leading-snug ${
              isMonoAccent ? 'font-mono text-[10px]' : ''
            }`}
          >
            {resume.contactLine}
          </p>
        )}
        {gccHeaderLine.length > 0 && (
          <p className="text-[10.5px] text-[#3F3F46] mt-1">{gccHeaderLine.join('  ·  ')}</p>
        )}
      </header>
    );
  };

  return (
    <article
      className={`${containerClass} ${isSerifBody ? 'font-doc-serif' : 'font-sans'} ${bodyTextClass}`}
      data-template={spec.id}
      data-category="ATS CV"
    >
      {renderStandardHeader()}

      <div className={isBannerAts ? 'px-7 sm:px-9 pb-8 pt-2' : ''}>
        {resume.professionalSummary?.trim() && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Professional Summary')}
            <p className="mt-2 text-[#18181B]">
              <HighlightedText text={resume.professionalSummary} terms={highlightKeywords} />
            </p>
          </section>
        )}

        {(cleanCore.length > 0 || cleanTools.length > 0) && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Core Competencies & Technical Skills')}
            {spec.twoColSkills && cleanCore.length >= 4 ? (
              <div className="mt-2 space-y-2 text-[#18181B]">
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pl-4 list-disc">
                  {cleanCore.map((skill, idx) => (
                    <li key={idx}>
                      <HighlightedText text={skill} terms={highlightKeywords} />
                    </li>
                  ))}
                </ul>
                {cleanTools.length > 0 && (
                  <p className="pt-0.5">
                    <span className="font-bold text-[#0A0A0A]">Technical &amp; Tools: </span>
                    <HighlightedText text={cleanTools.join(' · ')} terms={highlightKeywords} />
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1 text-[#18181B]">
                {cleanCore.length > 0 && (
                  <p>
                    <span className="font-bold text-[#0A0A0A]">Core Skills: </span>
                    <HighlightedText text={cleanCore.join(' · ')} terms={highlightKeywords} />
                  </p>
                )}
                {cleanTools.length > 0 && (
                  <p>
                    <span className="font-bold text-[#0A0A0A]">Tools &amp; Domain: </span>
                    <HighlightedText text={cleanTools.join(' · ')} terms={highlightKeywords} />
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {resume.experience && resume.experience.length > 0 && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Professional Experience')}
            <div className={expListSpacingClass}>
              {resume.experience.map((exp, idx) => (
                <div key={idx}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-bold text-[#0A0A0A] text-[12.5px]">
                      {exp.title || 'Role Title'}
                    </h3>
                    {exp.dateRange?.trim() && (
                      <span
                        className={`text-[10.5px] text-[#52525B] tabular-nums shrink-0 ${
                          isSerifBody ? '' : 'font-mono'
                        }`}
                      >
                        {exp.dateRange}
                      </span>
                    )}
                  </div>
                  {(exp.company || exp.location) && (
                    <p
                      className={`text-[11.5px] text-[#52525B] ${
                        spec.italicCompany ? 'italic' : 'font-medium'
                      }`}
                    >
                      {[exp.company, exp.location].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {exp.bullets && exp.bullets.length > 0 && (
                    <ul className={`${bulletSpacingClass} pl-4 list-disc text-[#18181B]`}>
                      {exp.bullets
                        .map((b) => b.trim())
                        .filter(Boolean)
                        .map((bullet, bIdx) => (
                          <li key={bIdx} className="pl-0.5">
                            <HighlightedText text={bullet} terms={highlightKeywords} />
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {resume.education && resume.education.length > 0 && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Education')}
            <div className="mt-2 space-y-2">
              {resume.education.map((edu, idx) => (
                <div key={idx} className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0A0A0A]">{edu.degree}</span>
                    {edu.institution && (
                      <span className={`text-[#3F3F46] ${spec.italicCompany ? 'italic' : ''}`}>
                        {' '}
                        — {edu.institution}
                      </span>
                    )}
                    {edu.details && (
                      <p className="text-[11px] text-[#52525B] mt-0.5">{edu.details}</p>
                    )}
                  </div>
                  {edu.graduationYear && (
                    <span
                      className={`text-[10.5px] text-[#52525B] tabular-nums shrink-0 ${
                        isSerifBody ? '' : 'font-mono'
                      }`}
                    >
                      {edu.graduationYear}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {cleanCerts.length > 0 && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Certifications')}
            <p className="mt-2 text-[#18181B]">
              <HighlightedText text={cleanCerts.join(' · ')} terms={highlightKeywords} />
            </p>
          </section>
        )}

        {cleanAdditional.length > 0 && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Additional Experience')}
            <ul className={`${bulletSpacingClass} pl-4 list-disc text-[#18181B]`}>
              {cleanAdditional.map((item, idx) => (
                <li key={idx} className="pl-0.5">
                  <HighlightedText text={item} terms={highlightKeywords} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Languages & GCC / Regional Additional Details (rendered only when populated) */}
        {(languages.length > 0 || (spec.showGccDetails && regionalPairs.length > 0)) && (
          <section className={sectionSpacingClass}>
            {renderSectionHeading('Languages & Additional Details')}
            <div className="mt-2 space-y-1 text-[11.5px] text-[#18181B]">
              {languages.length > 0 && (
                <p>
                  <strong className="font-bold text-[#0A0A0A]">Languages: </strong>
                  {languages.map((l) => `${l.language} (${l.proficiency})`).join(' · ')}
                </p>
              )}
              {spec.showGccDetails && regionalPairs.length > 0 && (
                <p>
                  {regionalPairs.map((pair, idx) => (
                    <React.Fragment key={pair.label}>
                      {idx > 0 && <span className="text-[#A1A1AA]"> · </span>}
                      <strong className="font-semibold text-[#0A0A0A]">{pair.label}: </strong>
                      <span>{pair.value}</span>
                    </React.Fragment>
                  ))}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </article>
  );
}

// ============================================================================
// MAIN EXPORT: Routes cleanly to Official Europass, Graphical CV, or ATS CV
// ============================================================================
export function ResumeDocumentPreview({
  resume,
  template = 'modern_blue',
  highlightKeywords = [],
  paperSheet = true,
}: ResumeDocumentPreviewProps) {
  const spec = getResumeTemplate(template);

  if (spec.category === 'Europass CV') {
    return (
      <OfficialEuropassLayout
        resume={resume}
        spec={spec}
        highlightKeywords={highlightKeywords}
        paperSheet={paperSheet}
      />
    );
  }

  if (spec.category === 'Graphical CV') {
    return (
      <GraphicalResumeLayout
        resume={resume}
        spec={spec}
        highlightKeywords={highlightKeywords}
        paperSheet={paperSheet}
      />
    );
  }

  return (
    <AtsResumeLayout
      resume={resume}
      spec={spec}
      highlightKeywords={highlightKeywords}
      paperSheet={paperSheet}
    />
  );
}
