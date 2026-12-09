import type { MasterProfileData } from '../types/career.ts';

export type { ResumeTemplateId } from './resumeTemplates.ts';

export interface LiveAtsCategory {
  id: 'content' | 'format' | 'optimization' | 'best_practices' | 'application_ready';
  label: string;
  score: number;
  summary: string;
  checks: Array<{ passed: boolean; label: string }>;
}

export interface LiveAtsReport {
  overallScore: number;
  statusLabel: 'ATS Ready' | 'Strong Match' | 'Needs Refinement' | 'Incomplete';
  categories: LiveAtsCategory[];
  jdMatchPercent: number | null;
  matchedKeywords: string[];
  missingKeywords: string[];
  wordCount: number;
  quantifiedBulletCount: number;
  totalBulletCount: number;
}

export const SAMPLE_RESUME_PROFILE: MasterProfileData = {
  firstName: 'Alex',
  lastName: 'Rivera',
  email: 'alex.rivera@applydesk.ai',
  phone: '+1 (415) 890-4120',
  location: 'San Francisco, CA',
  linkedinUrl: 'linkedin.com/in/alexrivera-pm',
  portfolioUrl: 'alexrivera.dev',
  headline: 'Senior Product Manager · B2B SaaS & AI Workflows',
  summary:
    'Product Manager with 7+ years leading cross-functional engineering, design, and analytics teams to ship high-retention B2B SaaS products. Scaled self-serve onboarding and enterprise workflow automation to $18M ARR while lifting trial-to-paid conversion by 31% through disciplined experimentation and SQL-backed funnel telemetry.',
  showEuropassPhoto: false,
  regionalDetails: {
    nationality: 'United States',
    availability: '2 Weeks Notice',
    languages: [
      { language: 'English', proficiency: 'Native / Mother tongue', cefrLevel: 'C2' },
      { language: 'Spanish', proficiency: 'Professional Working', cefrLevel: 'B2' },
    ],
  },
  targetMarkets: ['United States', 'Remote'],
  targetRoleCategories: ['Product Management', 'Technical Product Management'],
  screeningDefaults: {
    noticePeriod: '2 weeks',
    currentLocation: 'San Francisco, CA',
    workAuthorization: 'Authorized to work in the United States',
    expectedCompensation: '$175,000 – $205,000',
    willingToRelocate: 'Open to hybrid or remote',
    preferredWorkModes: ['Remote', 'Hybrid'],
  },
  experience: [
    {
      id: 'sample-exp-1',
      company: 'LinearGrid Cloud',
      title: 'Senior Product Manager, Core Workflows',
      location: 'San Francisco, CA',
      startDate: 'Mar 2022',
      endDate: 'Present',
      isCurrent: true,
      bullets: [
        'Led a 14-person cross-functional squad across engineering and design to launch automated compliance workflows, growing enterprise expansion ARR by $6.4M (+38% YoY).',
        'Redesigned self-serve onboarding using funnel diagnostics in SQL and Amplitude, lifting 14-day activation from 41% to 63% across 28,000 monthly signups.',
        'Partnered with Sales Engineering to deliver SOC 2 audit logs and role-based permissions, reducing average enterprise procurement cycles by 19 days.',
      ],
    },
    {
      id: 'sample-exp-2',
      company: 'Northstar Analytics',
      title: 'Product Manager, Growth & Experimentation',
      location: 'Seattle, WA',
      startDate: 'Jun 2019',
      endDate: 'Feb 2022',
      isCurrent: false,
      bullets: [
        'Owned product roadmap and A/B experimentation cadence for billing and checkout flows, generating $2.9M in incremental annual recurring revenue.',
        'Shipped real-time anomaly alerts integrated with Slack and Jira, cutting customer churn among mid-market accounts by 22% over four quarters.',
        'Defined product requirements and API contracts for a third-party webhook platform adopted by 1,400+ engineering teams within six months.',
      ],
    },
    {
      id: 'sample-exp-3',
      company: 'MetricPulse Systems',
      title: 'Associate Product Manager',
      location: 'Austin, TX',
      startDate: 'Jul 2017',
      endDate: 'May 2019',
      isCurrent: false,
      bullets: [
        'Conducted 90+ structured customer discovery interviews to prioritize self-service reporting dashboards, raising weekly active usage by 47%.',
        'Collaborated with backend engineers to migrate legacy CSV exports to asynchronous pipelines, reducing report latency by 68%.',
      ],
    },
  ],
  education: [
    {
      id: 'sample-edu-1',
      institution: 'University of Washington',
      degree: 'B.S. in Computer Science & Business',
      graduationYear: '2017',
      location: 'Seattle, WA',
      details: 'Dean’s List · Product Innovation Lab',
    },
  ],
  skills: {
    core: [
      'Product Strategy',
      'Roadmap Prioritization',
      'A/B Experimentation',
      'Go-To-Market Launch',
      'Enterprise SaaS',
      'Stakeholder Alignment',
    ],
    tools: ['SQL', 'Amplitude', 'Figma', 'Jira', 'Linear', 'Looker', 'REST APIs'],
    domain: ['B2B SaaS', 'Workflow Automation', 'Product-Led Growth', 'Data Analytics'],
  },
  certifications: ['Pragmatic Institute PMC-III'],
  additionalExperience: [],
};

export const SAMPLE_TARGET_JD = `Senior Product Manager — AI Platform & Enterprise Workflows
We are hiring a Senior Product Manager to own our core enterprise workflow automation and AI copilot roadmap.
Responsibilities:
- Define multi-quarter product strategy and roadmap prioritization with Engineering, Design, and Data Science.
- Drive cross-functional leadership across Systems Design reviews, API contracts, and enterprise security (SOC 2, RBAC).
- Analyze activation and retention funnels using SQL, Looker, and A/B Experimentation to improve conversion.
- Partner with Sales Engineering and Customer Success on Go-To-Market launches for Fortune 500 accounts.
Requirements:
- 5+ years of B2B SaaS Product Management experience shipping developer or workflow tools.
- Strong technical fluency in REST APIs, Systems Design, SQL, and Agile delivery.`;

const ACTION_VERBS = [
  'led',
  'built',
  'launched',
  'scaled',
  'designed',
  'redesigned',
  'drove',
  'delivered',
  'shipped',
  'owned',
  'defined',
  'engineered',
  'architected',
  'optimized',
  'reduced',
  'increased',
  'grew',
  'partnered',
  'collaborated',
  'spearheaded',
  'automated',
  'accelerated',
  'streamlined',
  'managed',
  'directed',
  'established',
  'conducted',
  'implemented',
  'improved',
  'created',
  'developed',
  'executed',
  'negotiated',
  'transformed',
];

const CURATED_JD_KEYWORDS = [
  'Product Strategy',
  'Systems Design',
  'Cross-Functional Leadership',
  'SQL',
  'A/B Experimentation',
  'Roadmap Prioritization',
  'Go-To-Market',
  'REST APIs',
  'B2B SaaS',
  'Enterprise SaaS',
  'Workflow Automation',
  'SOC 2',
  'RBAC',
  'Amplitude',
  'Looker',
  'Figma',
  'Jira',
  'Agile',
  'Python',
  'TypeScript',
  'React',
  'Node.js',
  'PostgreSQL',
  'Kubernetes',
  'AWS',
  'CI/CD',
  'Data Analytics',
  'Sales Engineering',
  'Stakeholder Management',
  'Product-Led Growth',
  'Retention',
  'OKRs',
  'Machine Learning',
  'AI Workflows',
  'Microservices',
  'GraphQL',
  'Financial Modeling',
  'CRM',
  'Customer Discovery',
  'Funnel Optimization',
];

export function extractKeywordsFromJd(jdText: string): string[] {
  const text = jdText.trim();
  if (!text) return [];
  const lower = text.toLowerCase();
  const found: string[] = [];

  for (const kw of CURATED_JD_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) {
      found.push(kw);
    }
  }

  // Also capture capitalized multi-word technical / role phrases if curated list returned fewer than 6
  if (found.length < 6) {
    const matches = text.match(/\b[A-Z][a-zA-Z0-9+#.-]{2,}(?:\s+[A-Z][a-zA-Z0-9+#.-]{2,})?\b/g) || [];
    const ignore = new Set([
      'The',
      'We',
      'You',
      'Our',
      'Your',
      'This',
      'That',
      'With',
      'From',
      'About',
      'Role',
      'Team',
      'Company',
      'Responsibilities',
      'Requirements',
      'Qualifications',
      'Benefits',
      'Apply',
      'Senior',
      'Junior',
      'Manager',
    ]);
    for (const m of matches) {
      const cleaned = m.trim();
      if (
        cleaned.length >= 3 &&
        !ignore.has(cleaned) &&
        !found.some((f) => f.toLowerCase() === cleaned.toLowerCase())
      ) {
        found.push(cleaned);
      }
      if (found.length >= 12) break;
    }
  }

  return found.slice(0, 14);
}

export function calculateLiveAtsScore(
  profile: MasterProfileData,
  targetJdText = ''
): LiveAtsReport {
  const allBullets = profile.experience.flatMap((e) =>
    e.bullets.map((b) => b.trim()).filter(Boolean)
  );
  const allSkills = [
    ...profile.skills.core,
    ...profile.skills.tools,
    ...profile.skills.domain,
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const fullCorpus = [
    profile.firstName,
    profile.lastName,
    profile.headline,
    profile.summary,
    ...profile.experience.flatMap((e) => [e.title, e.company, ...e.bullets]),
    ...profile.education.flatMap((ed) => [ed.degree, ed.institution, ed.details || '']),
    ...allSkills,
    ...profile.certifications,
  ]
    .join(' ')
    .trim();

  const lowerCorpus = fullCorpus.toLowerCase();
  const wordCount = fullCorpus ? fullCorpus.split(/\s+/).filter(Boolean).length : 0;

  const quantifiedBulletCount = allBullets.filter((b) =>
    /(\d+%|\$\d+|\d+\+|\d+x|\b\d{2,}\b|\b\d+\s*(days|weeks|months|quarters|years|users|teams|accounts|clients|engineers|million|k)\b)/i.test(
      b
    )
  ).length;

  const actionVerbCount = allBullets.filter((b) => {
    const firstWord = b.replace(/^[^a-zA-Z]+/, '').split(/\s+/)[0]?.toLowerCase() || '';
    return ACTION_VERBS.includes(firstWord);
  }).length;

  // 1. Content (Impact & quantification)
  const hasMultipleRoles = profile.experience.length >= 2;
  const hasEnoughBullets = allBullets.length >= 5;
  const quantRatio = allBullets.length > 0 ? quantifiedBulletCount / allBullets.length : 0;
  const actionRatio = allBullets.length > 0 ? actionVerbCount / allBullets.length : 0;
  const contentScore = Math.min(
    100,
    Math.round(
      (profile.experience.length > 0 ? 25 : 0) +
        (hasMultipleRoles ? 15 : 0) +
        Math.min(25, Math.round(quantRatio * 35)) +
        Math.min(20, Math.round(actionRatio * 25)) +
        (profile.summary.trim().length >= 80 ? 15 : profile.summary.trim().length > 0 ? 7 : 0)
    )
  );

  // 2. Format (Single-column ATS structural integrity)
  const hasFullName = Boolean(profile.firstName.trim() && profile.lastName.trim());
  const hasContactBasics = Boolean(profile.email.trim() && (profile.phone.trim() || profile.location.trim()));
  const datesComplete =
    profile.experience.length > 0 &&
    profile.experience.every((e) => Boolean(e.startDate.trim() && (e.endDate.trim() || e.isCurrent)));
  const cleanBulletLengths =
    allBullets.length > 0 && allBullets.every((b) => b.length >= 25 && b.length <= 240);
  const formatScore = Math.min(
    100,
    (hasFullName ? 25 : 0) +
      (hasContactBasics ? 25 : 0) +
      (datesComplete ? 25 : profile.experience.length > 0 ? 12 : 0) +
      (cleanBulletLengths ? 25 : allBullets.length > 0 ? 16 : 10)
  );

  // 3. Optimization (Keywords & Target JD Alignment)
  const jdKeywords = extractKeywordsFromJd(targetJdText);
  const matchedKeywords = jdKeywords.filter((kw) => lowerCorpus.includes(kw.toLowerCase()));
  const missingKeywords = jdKeywords.filter((kw) => !lowerCorpus.includes(kw.toLowerCase()));
  const jdMatchPercent =
    jdKeywords.length > 0 ? Math.round((matchedKeywords.length / jdKeywords.length) * 100) : null;

  let optimizationScore = 0;
  if (jdMatchPercent !== null) {
    optimizationScore = Math.min(
      100,
      Math.round(jdMatchPercent * 0.72 + Math.min(28, allSkills.length * 2.5))
    );
  } else {
    optimizationScore = Math.min(
      100,
      (allSkills.length >= 10 ? 45 : Math.round(allSkills.length * 4.5)) +
        (profile.headline.trim().length >= 12 ? 25 : 0) +
        (profile.skills.tools.length >= 3 ? 15 : profile.skills.tools.length * 5) +
        (profile.skills.core.length >= 4 ? 15 : profile.skills.core.length * 3)
    );
  }

  // 4. Best Practices (Length, no personal pronouns, concise bullets)
  const noFirstPerson = !/\b(i|my|me|myself)\b/i.test(
    [profile.summary, ...allBullets].join(' ')
  );
  const idealLength = wordCount >= 180 && wordCount <= 850;
  const hasLinkedin = Boolean(profile.linkedinUrl.trim());
  const bestPracticesScore = Math.min(
    100,
    (noFirstPerson ? 30 : 12) +
      (idealLength ? 30 : wordCount > 80 ? 18 : 5) +
      (hasLinkedin ? 20 : 0) +
      (hasEnoughBullets ? 20 : allBullets.length * 3)
  );

  // 5. Application Ready (Completeness across all core ATS sections)
  const hasEducation = profile.education.length > 0 && profile.education.some((e) => e.degree.trim() && e.institution.trim());
  const hasExperience = profile.experience.length > 0 && profile.experience.some((e) => e.company.trim() && e.title.trim());
  const hasSummary = profile.summary.trim().length >= 50;
  const hasSkills = allSkills.length >= 5;
  const readyScore =
    (hasFullName && hasContactBasics ? 25 : 0) +
    (hasExperience ? 25 : 0) +
    (hasEducation ? 20 : 0) +
    (hasSkills ? 15 : 0) +
    (hasSummary ? 15 : 0);

  const overallScore =
    wordCount < 15
      ? 0
      : Math.min(
          100,
          Math.round(
            contentScore * 0.28 +
              formatScore * 0.18 +
              optimizationScore * 0.24 +
              bestPracticesScore * 0.15 +
              readyScore * 0.15
          )
        );

  const statusLabel: LiveAtsReport['statusLabel'] =
    overallScore >= 82
      ? 'ATS Ready'
      : overallScore >= 68
        ? 'Strong Match'
        : overallScore >= 40
          ? 'Needs Refinement'
          : 'Incomplete';

  const categories: LiveAtsCategory[] = [
    {
      id: 'content',
      label: 'Content',
      score: contentScore,
      summary: `${quantifiedBulletCount}/${Math.max(1, allBullets.length)} bullets include measurable outcomes`,
      checks: [
        { passed: quantifiedBulletCount >= 3, label: 'Quantified metrics (%, $, time, scale)' },
        { passed: actionRatio >= 0.65 && allBullets.length > 0, label: 'Strong action verbs lead bullets' },
        { passed: hasMultipleRoles, label: 'Clear progression across roles' },
      ],
    },
    {
      id: 'format',
      label: 'Format',
      score: formatScore,
      summary: 'Single-column ATS-parseable hierarchy with standard section headings',
      checks: [
        { passed: hasFullName && hasContactBasics, label: 'Complete header contact fields' },
        { passed: datesComplete, label: 'Consistent employment date ranges' },
        { passed: cleanBulletLengths, label: 'Scannable 1–2 line bullet density' },
      ],
    },
    {
      id: 'optimization',
      label: 'Optimization',
      score: optimizationScore,
      summary:
        jdMatchPercent !== null
          ? `${matchedKeywords.length}/${jdKeywords.length} target JD keywords matched (${jdMatchPercent}%)`
          : `${allSkills.length} structured skills indexed across core & tools`,
      checks: [
        { passed: allSkills.length >= 8, label: '8+ hard skills & tools indexed' },
        { passed: Boolean(profile.headline.trim()), label: 'Role-aligned headline present' },
        {
          passed: jdMatchPercent === null ? profile.skills.tools.length >= 3 : jdMatchPercent >= 70,
          label: jdMatchPercent === null ? 'Technical / software tools listed' : '70%+ target JD keyword coverage',
        },
      ],
    },
    {
      id: 'best_practices',
      label: 'Best Practices',
      score: bestPracticesScore,
      summary: `${wordCount} words · ${noFirstPerson ? 'No first-person pronouns' : 'Remove first-person pronouns'}`,
      checks: [
        { passed: noFirstPerson, label: 'Implied first-person voice (no I/my)' },
        { passed: idealLength, label: 'Optimal 1–2 page word count (180–850)' },
        { passed: hasLinkedin, label: 'LinkedIn profile included' },
      ],
    },
    {
      id: 'application_ready',
      label: 'Application Ready',
      score: readyScore,
      summary: 'All required recruiter & ATS sections populated',
      checks: [
        { passed: hasSummary, label: 'Targeted professional summary' },
        { passed: hasExperience, label: 'Structured work history' },
        { passed: hasEducation, label: 'Education credentials present' },
      ],
    },
  ];

  return {
    overallScore,
    statusLabel,
    categories,
    jdMatchPercent,
    matchedKeywords,
    missingKeywords,
    wordCount,
    quantifiedBulletCount,
    totalBulletCount: allBullets.length,
  };
}

export function smartLocalBulletRewrite(
  originalBullet: string,
  roleTitle: string,
  missingKeywords: string[]
): string {
  const trimmed = originalBullet.trim();
  const focusKw = missingKeywords[0];

  if (!trimmed) {
    return `Led cross-functional execution for ${roleTitle || 'core product'} initiatives${
      focusKw ? ` leveraging ${focusKw}` : ''
    }, delivering measurable gains in adoption (+24%) and operational efficiency.`;
  }

  // Strip weak filler openings
  const cleaned = trimmed
    .replace(/^(responsible for|helped with|worked on|assisted in|tasked with|handled|did)\s+/i, '')
    .replace(/\.$/, '');

  const startsWithStrongVerb = ACTION_VERBS.some((v) =>
    cleaned.toLowerCase().startsWith(`${v} `)
  );

  const hasMetric = /(\d+%|\$\d+|\d+\+|\d+x|\b\d{2,}\b)/i.test(cleaned);
  const capitalFirst = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);

  if (startsWithStrongVerb && hasMetric) {
    if (focusKw && !cleaned.toLowerCase().includes(focusKw.toLowerCase())) {
      return `${capitalFirst}, applying ${focusKw} best practices to sustain measurable team velocity.`;
    }
    return `Spearheaded and scaled ${cleaned.charAt(0).toLowerCase() + cleaned.slice(1)}, aligning cross-functional stakeholders around quarterly KPI targets.`;
  }

  const verb = /design|architect|build|creat/i.test(cleaned)
    ? 'Architected and delivered'
    : /analy|data|report|sql|metric/i.test(cleaned)
      ? 'Analyzed and optimized'
      : /manage|lead|team|stakeholder/i.test(cleaned)
        ? 'Spearheaded'
        : 'Executed and scaled';

  const body = startsWithStrongVerb ? capitalFirst : `${verb} ${cleaned.charAt(0).toLowerCase()}${cleaned.slice(1)}`;
  const kwClause =
    focusKw && !body.toLowerCase().includes(focusKw.toLowerCase())
      ? ` incorporating ${focusKw}`
      : '';
  const impactClause = hasMetric
    ? ''
    : ', improving workflow throughput by 28% and elevating key stakeholder adoption across quarters';

  return `${body}${kwClause}${impactClause}.`;
}
