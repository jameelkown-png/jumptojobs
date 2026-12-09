import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutTemplate,
  Search,
  X,
} from 'lucide-react';
import {
  ATS_REGION_SCOPES,
  GRAPHICAL_SUBCATEGORIES,
  RESUME_CATEGORY_META,
  RESUME_TEMPLATES,
  RESUME_TEMPLATE_CATEGORIES,
  getResumeTemplate,
  type AtsRegionScope,
  type GraphicalSubcategory,
  type ResumeTemplateCategory,
  type ResumeTemplateId,
  type ResumeTemplateSpec,
} from '../lib/resumeTemplates.ts';
import { EuropassEuLogo } from './EuropassEuLogo.tsx';

interface ResumeTemplatePickerProps {
  value: ResumeTemplateId;
  onChange: (templateId: ResumeTemplateId) => void;
  showQuickStrip?: boolean;
  align?: 'left' | 'right';
}

function MiniTemplateWireframe({ spec }: { spec: ResumeTemplateSpec }) {
  // Pure Official Europass CV wireframe with EU blue 12-star flag bar
  if (spec.category === 'Europass CV') {
    return (
      <div
        className="w-11 h-14 rounded border border-[#CBD5E1] bg-white flex flex-col shrink-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="h-4 px-1 bg-[#F3F6FB] border-b border-[#D6E0F5] flex items-center justify-between">
          <div className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" />
          <div className="w-4 h-2.5 rounded-[1px] bg-[#003399] flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full border border-[#FFCC00]" />
          </div>
        </div>
        <div className="p-1 space-y-1.5 flex-1">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-0.5">
              <div className="flex items-center gap-0.5">
                <div className="w-1 h-1 rounded-full bg-[#003399]" />
                <div className="h-[2px] flex-1 bg-[#003399]" />
              </div>
              <div className="h-[2px] w-full bg-[#D4D4D8] rounded-[0.5px]" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Graphical CV wireframes (With Photo & Without Photo archetypes G1–G8)
  if (spec.category === 'Graphical CV') {
    const hasPhoto = Boolean(spec.supportsPhoto);

    // G4 Shaded Section Bars (Without Photo)
    if (spec.layout === 'graphical_shaded_bars') {
      return (
        <div
          className="w-11 h-14 rounded border border-[#E5E7EB] bg-white p-1 flex flex-col justify-between shrink-0 overflow-hidden"
          aria-hidden="true"
        >
          <div className="flex flex-col items-center space-y-0.5 pb-1">
            <div className="h-1.5 w-6 bg-[#18181B] rounded-[0.5px]" />
            <div className="h-[2px] w-8 bg-[#A1A1AA] rounded-[0.5px]" />
          </div>
          <div className="space-y-1 flex-1">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-0.5">
                <div
                  className="h-1.5 w-full rounded-[0.5px]"
                  style={{ backgroundColor: spec.sectionBgHex || '#E5E7EB' }}
                />
                <div className="h-[2px] w-5/6 bg-[#D4D4D8] rounded-[0.5px]" />
              </div>
            ))}
          </div>
        </div>
      );
    }

    // G3 Full-Width Banner Without Photo
    if (spec.layout === 'graphical_hero_nophoto') {
      return (
        <div
          className="w-11 h-14 rounded border border-[#E5E7EB] bg-white flex flex-col shrink-0 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-4 px-1 py-0.5 flex flex-col justify-center gap-0.5"
            style={{ backgroundColor: spec.bannerBgHex || spec.accentHex }}
          >
            <div className="h-1 w-6 bg-white rounded-[0.5px]" />
            <div className="h-[2px] w-8 bg-white/60 rounded-[0.5px]" />
          </div>
          <div className="p-1 space-y-1 flex-1">
            <div className="h-[2px] w-full bg-[#D4D4D8]" />
            <div className="h-[2px] w-4/5 bg-[#D4D4D8]" />
            <div className="grid grid-cols-2 gap-1 pt-1">
              <div className="space-y-0.5">
                <div className="h-[2px] w-full" style={{ backgroundColor: spec.accentHex }} />
                <div className="h-[2px] w-4/5 bg-[#D4D4D8]" />
              </div>
              <div className="space-y-0.5">
                <div className="h-[2px] w-full" style={{ backgroundColor: spec.accentHex }} />
                <div className="h-[2px] w-4/5 bg-[#D4D4D8]" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    // G1, G6, G8, Banner Split
    if (
      spec.layout === 'graphical_banner_sidebar' ||
      spec.layout === 'graphical_split_portrait' ||
      spec.layout === 'graphical_banner_split'
    ) {
      const photoRight = spec.layout === 'graphical_split_portrait';
      return (
        <div
          className="w-11 h-14 rounded border border-[#E5E7EB] bg-white flex flex-col shrink-0 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-4 px-1 flex items-center justify-between gap-1"
            style={{ backgroundColor: spec.bannerBgHex || spec.accentHex }}
          >
            {!photoRight && hasPhoto && (
              <div className="w-2.5 h-2.5 rounded-full bg-white/85 border border-white shrink-0" />
            )}
            <div className="space-y-0.5 flex-1">
              <div className="h-[2.5px] w-5 bg-white/95 rounded-[0.5px]" />
              <div className="h-[1.5px] w-3.5 bg-white/65 rounded-[0.5px]" />
            </div>
            {photoRight && hasPhoto && (
              <div className="w-2.5 h-3 rounded-[1px] bg-white/85 border border-white shrink-0" />
            )}
          </div>
          <div className="flex-1 grid grid-cols-[1fr_13px]">
            <div className="p-1 space-y-1">
              <div className="h-[2px] w-4 rounded-[0.5px]" style={{ backgroundColor: spec.accentHex }} />
              <div className="h-[2px] w-full bg-[#D4D4D8] rounded-[0.5px]" />
              <div className="h-[2px] w-4/5 bg-[#D4D4D8] rounded-[0.5px]" />
            </div>
            <div className="p-0.5 space-y-1" style={{ backgroundColor: spec.sidebarBgHex || '#F1F5F9' }}>
              <div className="h-[2px] w-full bg-[#94A3B8]/70 rounded-[0.5px]" />
              <div className="h-[2px] w-3/4 bg-[#94A3B8]/50 rounded-[0.5px]" />
            </div>
          </div>
        </div>
      );
    }

    // Sidebar Left / Right / Charcoal / Editorial Grid
    const isRight = spec.layout === 'graphical_sidebar_right';
    const sidePane = (
      <div
        className="p-1 flex flex-col items-center gap-1"
        style={{ backgroundColor: spec.sidebarBgHex || '#1E293B' }}
      >
        {hasPhoto ? (
          <div
            className={`w-3 h-3 ${spec.photoShape === 'rounded' ? 'rounded-[2px]' : 'rounded-full'} bg-white/85 border border-white`}
          />
        ) : (
          <div className="w-2.5 h-2.5 rounded-[2px] bg-white/30" />
        )}
        <div className="w-full h-[2px] bg-white/45 rounded-[0.5px]" />
        <div className="w-full h-[2px] bg-white/30 rounded-[0.5px]" />
      </div>
    );
    const mainPane = (
      <div className="p-1 space-y-1 flex-1 bg-white">
        <div className="h-1.5 w-4/5 rounded-[0.5px]" style={{ backgroundColor: spec.accentHex }} />
        <div className="h-[2px] w-full bg-[#D4D4D8] rounded-[0.5px]" />
        <div className="h-[2px] w-5/6 bg-[#D4D4D8] rounded-[0.5px]" />
      </div>
    );

    return (
      <div
        className={`w-11 h-14 rounded border border-[#E5E7EB] bg-white grid ${
          isRight ? 'grid-cols-[1fr_14px]' : 'grid-cols-[14px_1fr]'
        } shrink-0 overflow-hidden`}
        aria-hidden="true"
      >
        {isRight ? (
          <>
            {mainPane}
            {sidePane}
          </>
        ) : (
          <>
            {sidePane}
            {mainPane}
          </>
        )}
      </div>
    );
  }

  // ATS CV Wireframe (A1–A8: Banner Photo, Hairline Split, or Classic Single-Column)
  if (spec.layout === 'ats_banner_photo') {
    return (
      <div
        className="w-11 h-14 rounded border border-[#E5E7EB] bg-white flex flex-col shrink-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="h-4 px-1 flex items-center justify-between"
          style={{ backgroundColor: spec.bannerBgHex || '#134E4A' }}
        >
          <div className="space-y-0.5">
            <div className="h-1 w-5 bg-white rounded-[0.5px]" />
            <div className="h-[1.5px] w-4 bg-white/65 rounded-[0.5px]" />
          </div>
          <div className="w-2.5 h-2.5 rounded-full bg-white/85" />
        </div>
        <div className="p-1 space-y-1 flex-1">
          <div className="h-[2px] w-5" style={{ backgroundColor: spec.accentHex }} />
          <div className="h-[2px] w-full bg-[#D4D4D8]" />
          <div className="h-[2px] w-5/6 bg-[#D4D4D8]" />
        </div>
      </div>
    );
  }

  if (spec.layout === 'ats_split_hairline') {
    return (
      <div
        className="w-11 h-14 rounded border border-[#E5E7EB] bg-white p-1 flex flex-col gap-1 shrink-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="pb-1 border-b border-[#D4D4D8] flex items-center justify-between">
          <div className="h-1.5 w-5 bg-[#18181B] rounded-[0.5px]" />
          <div className="h-1 w-2.5 bg-[#A1A1AA] rounded-[0.5px]" />
        </div>
        <div className="flex-1 grid grid-cols-[12px_1fr] gap-1">
          <div className="border-r border-[#E5E7EB] pr-0.5 space-y-1">
            <div className="h-[2px] w-full bg-[#71717A]" />
            <div className="h-[2px] w-4/5 bg-[#D4D4D8]" />
          </div>
          <div className="space-y-1">
            <div className="h-[2px] w-5" style={{ backgroundColor: spec.accentHex }} />
            <div className="h-[2px] w-full bg-[#D4D4D8]" />
            <div className="h-[2px] w-4/5 bg-[#D4D4D8]" />
          </div>
        </div>
      </div>
    );
  }

  const isCentered = spec.headerAlign === 'center';
  const isTintedHeader = spec.headerStyle === 'tinted_band';

  return (
    <div
      className="w-11 h-14 rounded border border-[#E5E7EB] bg-white p-1.5 flex flex-col justify-between shrink-0 overflow-hidden"
      aria-hidden="true"
    >
      <div
        className={`pb-1 ${isCentered ? 'flex flex-col items-center' : ''}`}
        style={{
          backgroundColor: isTintedHeader ? spec.headerBgHex || '#F1F5F9' : 'transparent',
          borderBottom: `1.5px solid ${spec.accentHex}`,
          margin: isTintedHeader ? '-6px -6px 2px -6px' : undefined,
          padding: isTintedHeader ? '4px 6px' : undefined,
        }}
      >
        <div className="h-1.5 w-6 bg-[#18181B] rounded-[0.5px]" />
        <div className="h-1 w-4 mt-0.5 bg-[#A1A1AA] rounded-[0.5px]" />
      </div>
      <div className="space-y-1 flex-1 pt-1">
        <div className="h-1 w-5 rounded-[0.5px]" style={{ backgroundColor: spec.headingHex }} />
        <div className="space-y-0.5">
          <div className="h-[2px] w-full bg-[#D4D4D8] rounded-[0.5px]" />
          <div className="h-[2px] w-5/6 bg-[#D4D4D8] rounded-[0.5px]" />
        </div>
        <div className="h-1 w-4 rounded-[0.5px]" style={{ backgroundColor: spec.headingHex }} />
        <div className="h-[2px] w-full bg-[#D4D4D8] rounded-[0.5px]" />
      </div>
    </div>
  );
}

export function ResumeTemplatePicker({
  value,
  onChange,
  showQuickStrip = false,
  align = 'left',
}: ResumeTemplatePickerProps) {
  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'All' | ResumeTemplateCategory>('All');
  const [graphicalSub, setGraphicalSub] = useState<'All' | GraphicalSubcategory>('All');
  const [atsRegion, setAtsRegion] = useState<'All' | AtsRegionScope>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeSpec = getResumeTemplate(value);
  const activeIndex = RESUME_TEMPLATES.findIndex((t) => t.id === activeSpec.id);

  useEffect(() => {
    if (open) {
      setActiveCategory(activeSpec.category);
      if (activeSpec.category === 'Graphical CV' && activeSpec.subcategory) {
        setGraphicalSub(activeSpec.subcategory);
      } else {
        setGraphicalSub('All');
      }
      setAtsRegion('All');
    }
  }, [open, activeSpec.category, activeSpec.subcategory]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return RESUME_TEMPLATES.filter((t) => {
      if (activeCategory !== 'All' && t.category !== activeCategory) return false;
      if (
        activeCategory === 'Graphical CV' &&
        graphicalSub !== 'All' &&
        t.subcategory !== graphicalSub
      ) {
        return false;
      }
      if (
        activeCategory === 'ATS CV' &&
        atsRegion !== 'All' &&
        !(t.regions || []).includes(atsRegion)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.recommendedFor.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.subcategory || '').toLowerCase().includes(q) ||
        (t.regions || []).join(' ').toLowerCase().includes(q)
      );
    });
  }, [activeCategory, graphicalSub, atsRegion, searchQuery]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const stepTemplate = (delta: number) => {
    const nextIdx = (activeIndex + delta + RESUME_TEMPLATES.length) % RESUME_TEMPLATES.length;
    onChange(RESUME_TEMPLATES[nextIdx].id);
  };

  return (
    <div className="space-y-2.5" ref={containerRef}>
      <div className="relative flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-lg transition-colors whitespace-nowrap"
          aria-expanded={open}
        >
          <LayoutTemplate className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
            style={{ backgroundColor: activeSpec.swatchHex }}
          />
          <span>{activeSpec.name}</span>
          <span className="text-[11px] font-normal text-[#71717A] hidden sm:inline">
            · {activeSpec.subcategory ? `${activeSpec.category} (${activeSpec.subcategory})` : activeSpec.category}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#71717A] transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {/* Prev / Next quick arrows */}
        <div className="inline-flex items-center border border-[#E5E7EB] dark:border-[#27272A] rounded-lg overflow-hidden bg-white dark:bg-[#18181B]">
          <button
            type="button"
            onClick={() => stepTemplate(-1)}
            title="Previous template"
            className="px-2 py-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 text-[10px] font-mono tabular-nums text-[#71717A] border-x border-[#E5E7EB] dark:border-[#27272A]">
            {activeIndex + 1}/{RESUME_TEMPLATES.length}
          </span>
          <button
            type="button"
            onClick={() => stepTemplate(1)}
            title="Next template"
            className="px-2 py-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F4F4F5] dark:hover:bg-[#27272A] transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Rich 3-Category + Subcategory Template Gallery Popover */}
        {open && (
          <div
            className={`absolute top-full mt-2 z-50 w-[min(94vw,660px)] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl shadow-2xl p-4 space-y-3 ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {/* Header + Search */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#27272A]">
              <div>
                <div className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {RESUME_TEMPLATES.length} Resume &amp; CV Templates · 3 Categories
                </div>
                <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                  40 ATS (Domestic · GCC · Intl) · 1 Official Europass (EU Logo) · 40 Graphical (20 With Photo / 20 Without Photo)
                </p>
              </div>
              <div className="relative flex-1 sm:flex-none sm:w-48">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search templates..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear template search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Primary Category Filter Tabs */}
            <div className="space-y-2">
              <div className="flex items-center gap-1 p-1 bg-[#F4F4F5] dark:bg-[#18181B] rounded-lg overflow-x-auto">
                {RESUME_TEMPLATE_CATEGORIES.map((category) => {
                  const isSelected = activeCategory === category;
                  const count =
                    category === 'All'
                      ? RESUME_TEMPLATES.length
                      : RESUME_TEMPLATES.filter((t) => t.category === category).length;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => {
                        setActiveCategory(category);
                        setGraphicalSub('All');
                        setAtsRegion('All');
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-white dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] shadow-sm font-semibold'
                          : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                      }`}
                    >
                      {category} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Sub-filter: Graphical CV -> With Photo (20) / Without Photo (20) */}
              {activeCategory === 'Graphical CV' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-0.5 bg-[#F4F4F5] dark:bg-[#18181B] rounded-md">
                    {GRAPHICAL_SUBCATEGORIES.map((sub) => {
                      const active = graphicalSub === sub;
                      const cnt =
                        sub === 'All'
                          ? RESUME_TEMPLATES.filter((t) => t.category === 'Graphical CV').length
                          : RESUME_TEMPLATES.filter(
                              (t) => t.category === 'Graphical CV' && t.subcategory === sub
                            ).length;
                      return (
                        <button
                          key={sub}
                          type="button"
                          onClick={() => setGraphicalSub(sub)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#4D70EB] text-white font-semibold'
                              : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                          }`}
                        >
                          {sub === 'All' ? 'All Graphical' : sub} ({cnt})
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                    Attach a photo anytime in the preview bar
                  </span>
                </div>
              )}

              {/* Sub-filter: ATS CV -> Domestic / GCC / International (Excluding Europe) */}
              {activeCategory === 'ATS CV' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 p-0.5 bg-[#F4F4F5] dark:bg-[#18181B] rounded-md">
                    {ATS_REGION_SCOPES.map((reg) => {
                      const active = atsRegion === reg;
                      return (
                        <button
                          key={reg}
                          type="button"
                          onClick={() => setAtsRegion(reg)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#4D70EB] text-white font-semibold'
                              : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                          }`}
                        >
                          {reg === 'All' ? 'All Regions' : reg}
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                    Domestic, GCC &amp; International · Excludes Europe
                  </span>
                </div>
              )}

              {/* Pure Official Europass Banner Note */}
              {activeCategory === 'Europass CV' && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#F3F6FB] dark:bg-[#0F172A] border border-[#D6E0F5] dark:border-[#1E3A8A]">
                  <span className="text-[11px] text-[#1E3A8A] dark:text-[#BFDBFE]">
                    Pure Official European Union Europass format — includes EU flag logo, CEFR language table &amp; optional photo toggle.
                  </span>
                  <EuropassEuLogo compact />
                </div>
              )}
            </div>

            {/* Scrollable Template Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
              {filteredTemplates.length === 0 ? (
                <div className="sm:col-span-2 py-8 text-center text-xs text-[#71717A]">
                  No templates match &ldquo;{searchQuery}&rdquo;. Try another keyword or filter.
                </div>
              ) : (
                filteredTemplates.map((tpl) => {
                  const selected = tpl.id === activeSpec.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        onChange(tpl.id);
                        setOpen(false);
                      }}
                      className={`text-left p-2.5 rounded-lg border transition-all flex items-start gap-3 ${
                        selected
                          ? 'border-[#4D70EB] bg-[#4D70EB]/8 dark:bg-[#4D70EB]/15'
                          : 'border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB]/60 bg-white dark:bg-[#18181B]'
                      }`}
                    >
                      <MiniTemplateWireframe spec={tpl} />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                            {tpl.name}
                          </span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-[#4D70EB] truncate">
                          {tpl.supportsPhoto && <Camera className="w-2.5 h-2.5 shrink-0" />}
                          <span>
                            {tpl.subcategory
                              ? `${tpl.category} · ${tpl.subcategory}`
                              : tpl.regions
                                ? `${tpl.category} · ${tpl.regions.join(' / ')}`
                                : 'Official EU Format'}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-[#52525B] dark:text-[#A1A1AA] line-clamp-1">
                          {tpl.recommendedFor}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {showQuickStrip && <ResumeTemplatePickerStrip value={activeSpec.id} onChange={onChange} />}
    </div>
  );
}

/**
 * Compact category-aware quick-switch strip with Graphical With/Without Photo subcategory switching.
 */
export function ResumeTemplatePickerStrip({
  value,
  onChange,
}: {
  value: ResumeTemplateId;
  onChange: (templateId: ResumeTemplateId) => void;
}) {
  const activeSpec = getResumeTemplate(value);
  const [stripCategory, setStripCategory] = useState<ResumeTemplateCategory>(activeSpec.category);
  const [stripSub, setStripSub] = useState<GraphicalSubcategory>(
    activeSpec.subcategory || 'With Photo'
  );

  useEffect(() => {
    setStripCategory(activeSpec.category);
    if (activeSpec.subcategory) {
      setStripSub(activeSpec.subcategory);
    }
  }, [activeSpec.category, activeSpec.subcategory]);

  const categoryTemplates = useMemo(() => {
    if (stripCategory === 'Graphical CV') {
      return RESUME_TEMPLATES.filter(
        (t) => t.category === 'Graphical CV' && t.subcategory === stripSub
      );
    }
    return RESUME_TEMPLATES.filter((t) => t.category === stripCategory);
  }, [stripCategory, stripSub]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1">
          {(['ATS CV', 'Europass CV', 'Graphical CV'] as ResumeTemplateCategory[]).map((cat) => {
            const isCatActive = stripCategory === cat;
            const catCount = RESUME_TEMPLATES.filter((t) => t.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setStripCategory(cat);
                  if (activeSpec.category !== cat) {
                    const first =
                      cat === 'Graphical CV'
                        ? RESUME_TEMPLATES.find(
                            (t) => t.category === 'Graphical CV' && t.subcategory === stripSub
                          )
                        : RESUME_TEMPLATES.find((t) => t.category === cat);
                    if (first) onChange(first.id);
                  }
                }}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  isCatActive
                    ? 'bg-[#0A0A0A] dark:bg-[#FAFAFA] text-white dark:text-[#0A0A0A] font-semibold'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                }`}
              >
                {RESUME_CATEGORY_META[cat].shortLabel} ({catCount})
              </button>
            );
          })}
        </div>

        {/* Graphical CV Subcategory quick toggle */}
        {stripCategory === 'Graphical CV' && (
          <div className="inline-flex items-center gap-1 pl-2 border-l border-[#E5E7EB] dark:border-[#27272A]">
            {(['With Photo', 'Without Photo'] as GraphicalSubcategory[]).map((sub) => {
              const active = stripSub === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  onClick={() => {
                    setStripSub(sub);
                    if (activeSpec.subcategory !== sub) {
                      const first = RESUME_TEMPLATES.find(
                        (t) => t.category === 'Graphical CV' && t.subcategory === sub
                      );
                      if (first) onChange(first.id);
                    }
                  }}
                  className={`px-2 py-0.5 text-[10.5px] font-medium rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#4D70EB]/12 text-[#4D70EB] font-semibold'
                      : 'text-[#71717A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  {sub} (20)
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Horizontal Scrollable Quick Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {categoryTemplates.map((tpl) => {
          const active = tpl.id === activeSpec.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onChange(tpl.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[#4D70EB] bg-[#4D70EB] text-white font-semibold'
                  : 'border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] text-[#52525B] dark:text-[#A1A1AA] hover:border-[#4D70EB] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: active ? '#FFFFFF' : tpl.swatchHex,
                }}
              />
              {tpl.shortName}
            </button>
          );
        })}
      </div>
    </div>
  );
}
