import type { MasterProfileData } from '../types/career.ts';

/**
 * Creates a clean, empty Master Career Profile for a newly signed-in user,
 * populated strictly with their own Google account name and email.
 */
export function buildEmptyMasterProfile(email: string, displayName?: string | null): MasterProfileData {
  const parts = (displayName || '').trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  return {
    firstName,
    lastName,
    email: email || '',
    phone: '',
    location: '',
    linkedinUrl: '',
    portfolioUrl: '',
    headline: '',
    summary: '',
    targetMarkets: [],
    targetRoleCategories: [],
    screeningDefaults: {
      noticePeriod: '',
      currentLocation: '',
      workAuthorization: '',
      expectedCompensation: '',
      willingToRelocate: '',
      preferredWorkModes: [],
    },
    experience: [],
    education: [],
    skills: {
      core: [],
      tools: [],
      domain: [],
    },
    certifications: [],
    additionalExperience: [],
  };
}

/**
 * Detects an untouched legacy starter profile that was previously seeded
 * automatically for every new account. Only matches when the exact placeholder
 * starter IDs and unverified placeholder dates are still present.
 */
export function isUntouchedLegacySeedProfile(profile: MasterProfileData | null | undefined): boolean {
  if (!profile) return false;
  const exp = Array.isArray(profile.experience) ? profile.experience : [];
  const edu = Array.isArray(profile.education) ? profile.education : [];

  const hasLegacyAivx = exp.some(
    (item) =>
      item.id === 'exp-aivx' &&
      item.company === 'AIVX Studio' &&
      item.startDate === 'Verify exact start date'
  );
  const hasLegacyAmazon = exp.some(
    (item) =>
      item.id === 'exp-amazon' &&
      item.company === 'Amazon' &&
      item.startDate === 'Verify exact dates (~3 years)'
  );
  const hasLegacyBba = edu.some(
    (item) =>
      item.id === 'edu-bba' &&
      item.institution === 'Calicut University' &&
      item.graduationYear === '2019'
  );

  return hasLegacyAivx && hasLegacyAmazon && hasLegacyBba;
}

/**
 * Returns true if the user's Master Career Profile contains at least some
 * career history (summary, experience, education, or skills) suitable for job tailoring.
 */
export function hasProfileCareerContent(profile: MasterProfileData | null | undefined): boolean {
  if (!profile) return false;
  if (profile.summary?.trim()) return true;
  if (
    Array.isArray(profile.experience) &&
    profile.experience.some((e) => e.company?.trim() || e.title?.trim() || e.bullets?.some((b) => b.trim()))
  ) {
    return true;
  }
  if (
    Array.isArray(profile.education) &&
    profile.education.some((ed) => ed.institution?.trim() || ed.degree?.trim())
  ) {
    return true;
  }
  if (
    (profile.skills?.core?.length || 0) +
      (profile.skills?.tools?.length || 0) +
      (profile.skills?.domain?.length || 0) >
    0
  ) {
    return true;
  }
  return false;
}
