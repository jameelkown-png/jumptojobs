import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';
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

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FAST_MODEL = 'gemini-3.1-flash-lite';

export class AiServiceError extends Error {
  statusCode: number;
  retryable: boolean;

  constructor(message: string, statusCode = 500, retryable = false) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AiServiceError(
      'GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.',
      503,
      false
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractRawErrorInfo(error: unknown): { code?: number; status?: string; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const numericStatus =
    typeof (error as { status?: unknown })?.status === 'number'
      ? ((error as { status: number }).status)
      : typeof (error as { code?: unknown })?.code === 'number'
        ? ((error as { code: number }).code)
        : undefined;

  // Try parsing embedded JSON error payload from @google/genai SDK messages
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (parsed?.error) {
        return {
          code: parsed.error.code ?? numericStatus,
          status: parsed.error.status,
          message: parsed.error.message || rawMessage,
        };
      }
    } catch {
      // Fall through to raw message matching
    }
  }

  return { code: numericStatus, message: rawMessage };
}

function isTransientAiError(error: unknown): boolean {
  const info = extractRawErrorInfo(error);
  const msg = info.message.toLowerCase();
  const status = (info.status || '').toUpperCase();
  if (info.code === 503 || info.code === 500 || info.code === 502 || info.code === 504 || info.code === 429) {
    return true;
  }
  if (status === 'UNAVAILABLE' || status === 'INTERNAL' || status === 'DEADLINE_EXCEEDED' || status === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  return (
    msg.includes('high demand') ||
    msg.includes('temporarily unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('deadline exceeded') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed') ||
    msg.includes('socket hang up')
  );
}

export function toFriendlyAiError(error: unknown, fallbackMessage: string): AiServiceError {
  if (error instanceof AiServiceError) return error;
  const info = extractRawErrorInfo(error);
  const msg = info.message.toLowerCase();
  const status = (info.status || '').toUpperCase();

  if (info.code === 503 || status === 'UNAVAILABLE' || msg.includes('high demand') || msg.includes('overloaded')) {
    return new AiServiceError(
      'The AI service is temporarily experiencing high demand. Please click Retry in a few seconds.',
      503,
      true
    );
  }
  if (info.code === 429 || status === 'RESOURCE_EXHAUSTED' || msg.includes('quota')) {
    return new AiServiceError(
      'AI request quota was temporarily reached. Please wait a moment and try again, or check your Gemini API key in Settings > Secrets.',
      429,
      true
    );
  }
  if (
    info.code === 401 ||
    info.code === 403 ||
    status === 'PERMISSION_DENIED' ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid')
  ) {
    return new AiServiceError(
      'The configured Gemini API key could not be authenticated. Please check GEMINI_API_KEY in Settings > Secrets.',
      502,
      false
    );
  }
  if (
    msg.includes('password') ||
    msg.includes('corrupt') ||
    msg.includes('invalid argument') ||
    msg.includes('unable to process input') ||
    msg.includes('document has no pages')
  ) {
    return new AiServiceError(
      'We could not read this PDF file. Please ensure it is not password-protected or corrupted, or upload it as a DOCX or TXT file.',
      400,
      false
    );
  }
  if (msg.includes('timed out') || msg.includes('deadline exceeded') || info.code === 504) {
    return new AiServiceError(
      'Processing took longer than expected. Please retry — multi-page resumes usually finish within a few seconds.',
      504,
      true
    );
  }
  return new AiServiceError(fallbackMessage, 500, isTransientAiError(error));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs ai.models.generateContent with automatic retry + exponential backoff
 * and cross-model fallback between gemini-3.1-flash-lite and gemini-4-hydrogen.
 */
async function generateContentWithResilience(params: {
  ai: GoogleGenAI;
  preferredModels: Array<{ model: string; thinkingLevel?: ThinkingLevel }>;
  contents: GenerateContentParameters['contents'];
  config?: GenerateContentParameters['config'];
  context: string;
}): Promise<GenerateContentResponse> {
  let lastError: unknown;

  for (let mIdx = 0; mIdx < params.preferredModels.length; mIdx++) {
    const candidate = params.preferredModels[mIdx];
    const maxAttempts = mIdx === 0 ? 2 : 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const mergedConfig: GenerateContentParameters['config'] = {
          ...(params.config || {}),
        };
        if (candidate.thinkingLevel) {
          mergedConfig.thinkingConfig = {
            ...(mergedConfig.thinkingConfig || {}),
            thinkingLevel: candidate.thinkingLevel,
          };
        }

        const response = await params.ai.models.generateContent({
          model: candidate.model,
          contents: params.contents,
          config: mergedConfig,
        });

        if (response.text && response.text.trim().length > 0) {
          return response;
        }
        throw new Error(`Empty model response while ${params.context}.`);
      } catch (err) {
        lastError = err;
        const transient = isTransientAiError(err);
        const info = extractRawErrorInfo(err);
        console.warn(
          `Gemini ${candidate.model} attempt ${attempt}/${maxAttempts} failed during ${params.context} (code=${info.code ?? 'n/a'}, transient=${transient}): ${info.message.slice(0, 220)}`
        );

        // If non-transient client error (e.g. bad API key or corrupt PDF), fail fast without burning retries
        if (!transient && (info.code === 400 || info.code === 401 || info.code === 403)) {
          throw toFriendlyAiError(err, `Failed while ${params.context}.`);
        }

        if (attempt < maxAttempts) {
          const backoffMs = 600 * attempt + Math.floor(Math.random() * 250);
          await sleep(backoffMs);
        }
      }
    }
  }

  throw toFriendlyAiError(lastError, `Failed while ${params.context}. Please try again.`);
}

function parseJsonResponse<T>(rawText: string | undefined, context: string): T {
  const cleaned = (rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new AiServiceError(`AI returned an empty response while ${context}. Please retry.`, 502, true);
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    console.error(`JSON parse failed for ${context}:`, cleaned.slice(0, 600));
    throw new AiServiceError(`Could not parse structured output while ${context}. Please retry.`, 502, true);
  }
}

/**
 * Fallback retrieval using Gemini urlContext when direct HTTP fetch is thin/JS-rendered.
 * Strictly forbids inventing job content if the page is login-gated or inaccessible.
 */
export async function tryGeminiUrlExtraction(jobUrl: string): Promise<{ ok: boolean; text?: string }> {
  const ai = getAiClient();
  try {
    const response = await generateContentWithResilience({
      ai,
      preferredModels: [
        { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
        { model: FAST_MODEL },
      ],
      contents: `Read the job posting at this URL: ${jobUrl}

If you can genuinely read the full job posting content from that page, return the complete extracted job posting text verbatim (company, job title, location, salary if listed, responsibilities, requirements, skills).
If the page is behind a login wall, CAPTCHA, expired, or cannot be retrieved, respond with ONLY the exact token: ACCESS_BLOCKED
Never guess or invent any job description.`,
      config: {
        tools: [{ urlContext: {} }],
      },
      context: 'reading job URL',
    });

    const out = (response.text || '').trim();
    if (!out || out.includes('ACCESS_BLOCKED') || out.length < 220) {
      return { ok: false };
    }
    return { ok: true, text: out.slice(0, 18000) };
  } catch (error) {
    console.warn('Gemini urlContext extraction fallback failed:', error);
    return { ok: false };
  }
}

/**
 * Extracts complete verbatim job posting text from an uploaded hiring poster image
 * (PNG, JPEG, WEBP, GIF) or PDF document using Gemini multimodal understanding.
 * Strictly forbids inventing details not visible in the uploaded file.
 */
export async function extractJobPostingFromMedia(input: {
  base64: string;
  mimeType: string;
  fileName?: string;
}): Promise<{ ok: boolean; text?: string; reason?: string }> {
  const ai = getAiClient();
  const isImage = input.mimeType.startsWith('image/');

  const prompt = `You are an expert OCR and recruitment document extractor.
Read the attached ${isImage ? 'job hiring poster / screenshot image' : 'job description PDF document'}${input.fileName ? ` ("${input.fileName}")` : ''}.

STRICT RULES:
1. Transcribe and organize EVERY visible detail about the job opening faithfully and accurately:
   - Job Title / Role(s)
   - Company / Organization Name
   - Location, Work Mode (Remote / Hybrid / On-site), and Employment Type
   - Salary / Compensation / Benefits (if shown)
   - Experience Required & Qualifications / Education
   - Responsibilities / Role Overview
   - Required & Preferred Skills / Tools / Technologies
   - Application Instructions, Contact Email, or Link (if shown)
2. Read all visual sections including headers, badges, bullet lists, side boxes, and footers on the poster.
3. NEVER invent, guess, or embellish requirements that are not actually visible in the uploaded file.
4. If the file is blurry/unreadable or clearly does NOT contain a job posting or hiring announcement, respond with ONLY the exact token: NOT_A_JOB_POSTING
5. Otherwise, return clean plain text (no markdown code fences) containing the full extracted job posting.`;

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
      { model: FAST_MODEL },
    ],
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: input.mimeType,
            data: input.base64,
          },
        },
        { text: prompt },
      ],
    },
    context: isImage ? 'reading uploaded job hiring poster image' : 'reading uploaded job PDF file',
  });

  const out = (response.text || '').trim();
  if (!out || out.includes('NOT_A_JOB_POSTING')) {
    return {
      ok: false,
      reason:
        'We could not detect a readable job posting in this upload. Please upload a clearer hiring poster image or job description file (PNG, JPG, WEBP, PDF, DOCX, or TXT).',
    };
  }
  if (out.length < 40) {
    return {
      ok: false,
      reason:
        'Too little job text was found in this upload to tailor a resume accurately. Try a sharper image or paste the job description directly.',
    };
  }

  return { ok: true, text: out.slice(0, 18000) };
}

/**
 * Parses an uploaded CV (PDF via inlineData or extracted DOCX/TXT text) into MasterProfileData.
 * Preserves strict factual integrity: never fabricates missing fields.
 */
export async function parseCvIntoMasterProfile(
  input: { text?: string; pdfBase64?: string },
  existingProfile: MasterProfileData
): Promise<{ profileData: MasterProfileData; rawExtractedSummary: string; notes: string[] }> {
  const ai = getAiClient();

  const instruction = `You are a precision CV parser extracting verified facts into a Master Career Profile.
STRICT FACTUAL INTEGRITY RULES:
1. Extract ONLY what is explicitly stated in the uploaded CV across all pages (including 2–4 page resumes).
2. NEVER invent companies, dates, degrees, certifications, technical skills, metrics, or contact details. Use empty string "" or [] for fields not present.
3. Preserve exact job titles, exact employment dates, exact company names, and exact quantified achievements from the CV. Keep bullets concise and faithful to the document.
4. Keep rawTextSummary brief (2–3 sentences summarizing the document contents, NOT a verbatim copy of the full CV).
5. Note any important fields that are missing in the CV (e.g., phone number, LinkedIn URL, graduation year) inside parsingNotes.`;

  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
  if (input.pdfBase64) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: input.pdfBase64,
      },
    });
    parts.push({
      text: `Extract the candidate's complete verified Master Career Profile from every page of the attached PDF CV.\nFallback contact email if absent from CV: ${existingProfile.email}`,
    });
  } else {
    parts.push({
      text: `Extract the candidate's complete verified Master Career Profile from the CV text below.\nFallback contact email if absent from CV: ${existingProfile.email}\n\nCV TEXT:\n${(input.text || '').slice(0, 28000)}`,
    });
  }

  // Use FAST_MODEL (gemini-3.1-flash-lite) first for fast, accurate multi-page CV extraction,
  // with automatic fallback to PRIMARY_MODEL (gemini-4-hydrogen, ThinkingLevel.LOW).
  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: FAST_MODEL },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
    ],
    contents: { parts },
    context: 'parsing uploaded CV',
    config: {
      systemInstruction: instruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          firstName: { type: Type.STRING },
          lastName: { type: Type.STRING },
          email: { type: Type.STRING },
          phone: { type: Type.STRING },
          location: { type: Type.STRING },
          linkedinUrl: { type: Type.STRING },
          portfolioUrl: { type: Type.STRING },
          headline: { type: Type.STRING },
          summary: { type: Type.STRING },
          experience: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                company: { type: Type.STRING },
                title: { type: Type.STRING },
                location: { type: Type.STRING },
                startDate: { type: Type.STRING },
                endDate: { type: Type.STRING },
                isCurrent: { type: Type.BOOLEAN },
                bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['company', 'title', 'location', 'startDate', 'endDate', 'isCurrent', 'bullets'],
            },
          },
          education: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                institution: { type: Type.STRING },
                degree: { type: Type.STRING },
                graduationYear: { type: Type.STRING },
                location: { type: Type.STRING },
                details: { type: Type.STRING },
              },
              required: ['institution', 'degree', 'graduationYear'],
            },
          },
          coreSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          toolsSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          domainSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
          additionalExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
          parsingNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          rawTextSummary: { type: Type.STRING },
        },
        required: [
          'firstName',
          'lastName',
          'email',
          'phone',
          'location',
          'headline',
          'summary',
          'experience',
          'education',
          'coreSkills',
          'toolsSkills',
          'domainSkills',
          'certifications',
          'additionalExperience',
          'parsingNotes',
          'rawTextSummary',
        ],
      },
    },
  });

  const parsed = parseJsonResponse<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    location: string;
    linkedinUrl?: string;
    portfolioUrl?: string;
    headline: string;
    summary: string;
    experience: Array<{
      company: string;
      title: string;
      location: string;
      startDate: string;
      endDate: string;
      isCurrent: boolean;
      bullets: string[];
    }>;
    education: Array<{
      institution: string;
      degree: string;
      graduationYear: string;
      location?: string;
      details?: string;
    }>;
    coreSkills: string[];
    toolsSkills: string[];
    domainSkills: string[];
    certifications: string[];
    additionalExperience: string[];
    parsingNotes: string[];
    rawTextSummary: string;
  }>(response.text, 'parsing uploaded CV');

  const safeArray = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];

  const merged: MasterProfileData = {
    ...existingProfile,
    firstName: parsed.firstName?.trim() || existingProfile.firstName,
    lastName: parsed.lastName?.trim() || existingProfile.lastName,
    email: parsed.email?.trim() || existingProfile.email,
    phone: parsed.phone?.trim() || existingProfile.phone,
    location: parsed.location?.trim() || existingProfile.location,
    linkedinUrl: parsed.linkedinUrl?.trim() || existingProfile.linkedinUrl,
    portfolioUrl: parsed.portfolioUrl?.trim() || existingProfile.portfolioUrl,
    headline: parsed.headline?.trim() || existingProfile.headline,
    summary: parsed.summary?.trim() || existingProfile.summary,
    experience: (Array.isArray(parsed.experience) ? parsed.experience : []).map((e, idx) => ({
      id: `exp-cv-${idx + 1}`,
      company: e?.company || '',
      title: e?.title || '',
      location: e?.location || '',
      startDate: e?.startDate || '',
      endDate: e?.endDate || '',
      isCurrent: Boolean(e?.isCurrent),
      bullets: safeArray(e?.bullets),
    })),
    education: (Array.isArray(parsed.education) ? parsed.education : []).map((ed, idx) => ({
      id: `edu-cv-${idx + 1}`,
      institution: ed?.institution || '',
      degree: ed?.degree || '',
      graduationYear: ed?.graduationYear || '',
      location: ed?.location || '',
      details: ed?.details || '',
    })),
    skills: {
      core: safeArray(parsed.coreSkills),
      tools: safeArray(parsed.toolsSkills),
      domain: safeArray(parsed.domainSkills),
    },
    certifications: safeArray(parsed.certifications),
    additionalExperience: safeArray(parsed.additionalExperience),
  };

  return {
    profileData: merged,
    rawExtractedSummary: typeof parsed.rawTextSummary === 'string' ? parsed.rawTextSummary : '',
    notes: safeArray(parsed.parsingNotes),
  };
}

/**
 * Extracts structured job intelligence from raw job description text.
 */
export async function analyzeJobDescription(
  rawDescription: string,
  jobUrl?: string | null
): Promise<JobAnalysisData> {
  const ai = getAiClient();

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: FAST_MODEL },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
    ],
    contents: `Analyze this job posting thoroughly and extract structured hiring requirements.
${jobUrl ? `Source URL: ${jobUrl}\n` : ''}
JOB POSTING:
${rawDescription.slice(0, 18000)}`,
    context: 'analyzing job description',
    config: {
      systemInstruction: `You are a senior ATS recruitment specialist and job market analyst.
Extract exact details from the job posting without fabricating missing details (use "Not specified" for missing salary or location).
Classify jobCategory accurately into the closest corporate category (e.g., Business Development Manager, Account Manager, Key Account Manager, Sales Manager, Customer Success Manager, Operations Manager, Project Coordinator, Program Manager, Business Analyst, Customer Experience Manager, Client Relationship Manager, Non-Technical Management, or the exact role category).`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          company: { type: Type.STRING },
          jobTitle: { type: Type.STRING },
          jobCategory: { type: Type.STRING },
          location: { type: Type.STRING },
          workMode: { type: Type.STRING },
          employmentType: { type: Type.STRING },
          salaryRange: { type: Type.STRING },
          experienceRequired: { type: Type.STRING },
          qualificationsRequired: { type: Type.ARRAY, items: { type: Type.STRING } },
          mandatorySkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          preferredSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          atsKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          responsibilities: { type: Type.ARRAY, items: { type: Type.STRING } },
          expectedCompetencies: { type: Type.ARRAY, items: { type: Type.STRING } },
          roleSummary: { type: Type.STRING },
        },
        required: [
          'company',
          'jobTitle',
          'jobCategory',
          'location',
          'workMode',
          'employmentType',
          'salaryRange',
          'experienceRequired',
          'qualificationsRequired',
          'mandatorySkills',
          'preferredSkills',
          'atsKeywords',
          'responsibilities',
          'expectedCompetencies',
          'roleSummary',
        ],
      },
    },
  });

  return parseJsonResponse<JobAnalysisData>(response.text, 'analyzing job description');
}

/**
 * Generates an independent, role-specific tailored resume AND an honest estimated ATS compatibility analysis
 * starting strictly from the Master Career Profile.
 */
export async function generateTailoredResumeAndAts(
  profile: MasterProfileData,
  jobAnalysis: JobAnalysisData,
  rawDescription: string,
  focusNotes?: string | null
): Promise<{
  resumeContent: TailoredResumeContent;
  whatChanged: string;
  changeHighlights: string[];
  atsAnalysis: AtsAnalysisData;
}> {
  const ai = getAiClient();

  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Candidate Name';
  const contactParts = [
    profile.location,
    profile.email,
    profile.phone,
    profile.linkedinUrl,
    profile.portfolioUrl,
  ].filter((v) => v && v.trim().length > 0);

  const systemInstruction = `You are an elite executive ATS resume writer and recruitment strategist building an INDEPENDENT tailored resume for ONE specific job.

NON-NEGOTIABLE FACTUAL INTEGRITY RULES:
1. Base EVERY fact strictly on the candidate's Master Career Profile.
2. NEVER invent companies, job titles, employment dates, degrees, certifications, software tools, technical skills, client counts, revenue figures, or performance percentages that are NOT present in the Master Career Profile.
3. Only include measurable numbers, tenures, and credentials that explicitly exist in the candidate's Master Career Profile.
4. Tailor specifically for the target jobCategory (${jobAnalysis.jobCategory}):
   - Reorganize and rewrite the professional summary to lead with the exact value proposition this employer needs.
   - Re-angle and reorder work experience bullets across the candidate's actual roles so the most relevant responsibilities and verified achievements appear first.
   - Naturally weave accurate ATS keywords from the job posting ONLY where supported by the candidate's real work.
   - De-emphasize or trim irrelevant details so the resume stays crisp, human-written, and 1-2 pages in length.
   - Avoid generic AI clichés ("results-driven", "dynamic go-getter", "synergistic", "passionate professional"). Use direct, grounded corporate prose.
5. For the ATS compatibility analysis:
   - Score honestly out of 100 based on real alignment (do NOT inflate scores).
   - Weight market/location fit using the candidate's stated location and target markets (${profile.targetMarkets.length > 0 ? profile.targetMarkets.join(' and ') : profile.location || 'not specified — evaluate purely on role and location alignment'}).
   - If the job requires senior credentials, coding languages, or domain years the candidate does not hold, give an honest lower score, mark suitabilityVerdict as "Stretch Fit" or "Not Recommended", and explain clearly WHY in suitabilityExplanation.
   - The disclaimer MUST explicitly state that this is an estimated compatibility score for preparation, not an actual score from the employer's proprietary ATS.`;

  const prompt = `CANDIDATE MASTER CAREER PROFILE (SINGLE SOURCE OF TRUTH):
${JSON.stringify(profile, null, 2)}

TARGET JOB ANALYSIS:
${JSON.stringify(jobAnalysis, null, 2)}

TARGET JOB FULL DESCRIPTION:
${rawDescription.slice(0, 12000)}

${focusNotes ? `USER CUSTOM EMPHASIS INSTRUCTIONS FOR THIS VERSION:\n${focusNotes}\n` : ''}
Use exact fullName: "${fullName}"
Use exact contactLine: "${contactParts.join('  |  ')}"

Return a complete JSON object containing the tailored resume, a concise plain-English explanation of what was changed for this role (whatChanged + changeHighlights), and the full estimated ATS compatibility analysis.`;

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
      { model: FAST_MODEL },
    ],
    contents: prompt,
    context: 'tailoring resume and ATS analysis',
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumeContent: {
            type: Type.OBJECT,
            properties: {
              fullName: { type: Type.STRING },
              headline: { type: Type.STRING },
              contactLine: { type: Type.STRING },
              professionalSummary: { type: Type.STRING },
              coreCompetencies: { type: Type.ARRAY, items: { type: Type.STRING } },
              toolsAndTechnical: { type: Type.ARRAY, items: { type: Type.STRING } },
              experience: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    company: { type: Type.STRING },
                    title: { type: Type.STRING },
                    location: { type: Type.STRING },
                    dateRange: { type: Type.STRING },
                    bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['company', 'title', 'location', 'dateRange', 'bullets'],
                },
              },
              education: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    institution: { type: Type.STRING },
                    degree: { type: Type.STRING },
                    graduationYear: { type: Type.STRING },
                    details: { type: Type.STRING },
                  },
                  required: ['institution', 'degree', 'graduationYear'],
                },
              },
              additionalExperience: { type: Type.ARRAY, items: { type: Type.STRING } },
              certifications: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'fullName',
              'headline',
              'contactLine',
              'professionalSummary',
              'coreCompetencies',
              'toolsAndTechnical',
              'experience',
              'education',
              'additionalExperience',
              'certifications',
            ],
          },
          whatChanged: { type: Type.STRING },
          changeHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
          atsAnalysis: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.INTEGER },
              disclaimer: { type: Type.STRING },
              suitabilityVerdict: { type: Type.STRING },
              suitabilityExplanation: { type: Type.STRING },
              breakdown: {
                type: Type.OBJECT,
                properties: {
                  experienceMatch: { type: Type.INTEGER },
                  technicalSkillsMatch: { type: Type.INTEGER },
                  softSkillsMatch: { type: Type.INTEGER },
                  qualificationMatch: { type: Type.INTEGER },
                  marketFitMatch: { type: Type.INTEGER },
                },
                required: [
                  'experienceMatch',
                  'technicalSkillsMatch',
                  'softSkillsMatch',
                  'qualificationMatch',
                  'marketFitMatch',
                ],
              },
              matchedKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
              potentialGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'overallScore',
              'disclaimer',
              'suitabilityVerdict',
              'suitabilityExplanation',
              'breakdown',
              'matchedKeywords',
              'missingKeywords',
              'potentialGaps',
              'recommendedImprovements',
            ],
          },
        },
        required: ['resumeContent', 'whatChanged', 'changeHighlights', 'atsAnalysis'],
      },
    },
  });

  const result = parseJsonResponse<{
    resumeContent: TailoredResumeContent;
    whatChanged: string;
    changeHighlights: string[];
    atsAnalysis: AtsAnalysisData;
  }>(response.text, 'tailoring resume and ATS analysis');

  const validVerdicts = ['Strong Fit', 'Moderate Fit', 'Stretch Fit', 'Not Recommended'] as const;
  if (!validVerdicts.includes(result.atsAnalysis.suitabilityVerdict)) {
    result.atsAnalysis.suitabilityVerdict =
      result.atsAnalysis.overallScore >= 78
        ? 'Strong Fit'
        : result.atsAnalysis.overallScore >= 60
          ? 'Moderate Fit'
          : result.atsAnalysis.overallScore >= 42
            ? 'Stretch Fit'
            : 'Not Recommended';
  }

  result.atsAnalysis.overallScore = Math.max(0, Math.min(100, Math.round(result.atsAnalysis.overallScore)));
  if (!result.atsAnalysis.disclaimer?.toLowerCase().includes('estimated')) {
    result.atsAnalysis.disclaimer =
      'Estimated compatibility score generated from your Master Career Profile and the job description. This is not an official score from the employer’s ATS.';
  }

  return result;
}

/**
 * Generates a personalized, natural human cover letter grounded strictly in verified profile facts.
 */
export async function generateCoverLetterDraft(
  profile: MasterProfileData,
  jobAnalysis: JobAnalysisData,
  tailoredResume: TailoredResumeContent
): Promise<{
  subject: string;
  salutation: string;
  paragraphs: string[];
  signOff: string;
  fullText: string;
}> {
  const ai = getAiClient();

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
      { model: FAST_MODEL },
    ],
    contents: `Write a concise, natural, human-sounding cover letter (3–4 focused paragraphs, ~260–340 words) for this specific role.

COMPANY: ${jobAnalysis.company}
JOB TITLE: ${jobAnalysis.jobTitle}
JOB CATEGORY: ${jobAnalysis.jobCategory}
KEY REQUIREMENTS: ${jobAnalysis.mandatorySkills.join(', ')}
RESPONSIBILITIES: ${jobAnalysis.responsibilities.slice(0, 6).join('; ')}

CANDIDATE MASTER PROFILE:
${JSON.stringify(profile, null, 2)}

TAILORED RESUME ANGLE USED:
${tailoredResume.professionalSummary}`,
    context: 'generating cover letter',
    config: {
      systemInstruction: `You are a senior career writer drafting an authentic personal cover letter.
Rules:
1. Reference the exact company name and role title naturally.
2. Connect the candidate's real, verified work experience, skills, and accomplishments from their Master Profile directly to the employer's priorities.
3. NEVER invent metrics, employers, tools, or achievements not in the Master Profile.
4. Avoid stiff or robotic AI openings ("I am writing to express my enthusiastic interest...", "delighted to apply", "tapestry", "leveraging synergies"). Write like a sharp, direct business professional.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: { type: Type.STRING },
          salutation: { type: Type.STRING },
          paragraphs: { type: Type.ARRAY, items: { type: Type.STRING } },
          signOff: { type: Type.STRING },
        },
        required: ['subject', 'salutation', 'paragraphs', 'signOff'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    subject: string;
    salutation: string;
    paragraphs: string[];
    signOff: string;
  }>(response.text, 'generating cover letter');

  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Candidate';
  const fullText = [
    `Subject: ${parsed.subject}`,
    '',
    parsed.salutation,
    '',
    ...parsed.paragraphs.flatMap((p) => [p, '']),
    parsed.signOff,
    fullName,
  ].join('\n');

  return { ...parsed, fullText };
}

/**
 * Prepares truthful answers to typical or custom application form screening questions.
 * Explicitly flags any personal info missing from the Master Profile instead of fabricating.
 */
export async function generateApplicationPrepDraft(
  profile: MasterProfileData,
  jobAnalysis: JobAnalysisData,
  customQuestions: string[] = []
): Promise<{
  screeningItems: ScreeningAnswerItem[];
  missingInfoPrompts: MissingInfoPrompt[];
}> {
  const ai = getAiClient();

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
      { model: FAST_MODEL },
    ],
    contents: `Prepare application form answers for the candidate applying to ${jobAnalysis.jobTitle} at ${jobAnalysis.company} (${jobAnalysis.location}, ${jobAnalysis.workMode}).

CANDIDATE MASTER PROFILE & SCREENING DEFAULTS:
${JSON.stringify(profile, null, 2)}

JOB REQUIREMENTS:
${JSON.stringify(jobAnalysis, null, 2)}

${
  customQuestions.length > 0
    ? `USER-SUPPLIED APPLICATION FORM QUESTIONS TO ANSWER:\n${customQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
    : `Generate 6 realistic screening questions commonly asked on application forms for a ${jobAnalysis.jobCategory} role at ${jobAnalysis.company} (including role fit, relevant experience, tools, notice period, expected compensation, and location/work authorization).`
}`,
    context: 'preparing application answers',
    config: {
      systemInstruction: `You are an ethical application preparation assistant.
STRICT RULES:
1. NEVER fabricate answers to screening questions.
2. If a question asks for personal information missing from the candidate's Master Profile or screeningDefaults (such as exact notice period, current/expected salary, phone number, exact start/end employment dates if unverified, or visa sponsorship status), set needsUserInput: true, leave suggestedAnswer empty or as a clear "[Requires your input]" note, explain what is needed in missingFieldReason, and add an entry to missingInfoPrompts.
3. For experience-based questions, ground every sentence strictly in verified facts from the Master Profile and cite sourceEvidence.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          screeningItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                suggestedAnswer: { type: Type.STRING },
                sourceEvidence: { type: Type.STRING },
                needsUserInput: { type: Type.BOOLEAN },
                missingFieldReason: { type: Type.STRING },
              },
              required: ['question', 'suggestedAnswer', 'sourceEvidence', 'needsUserInput'],
            },
          },
          missingInfoPrompts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                fieldLabel: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['fieldLabel', 'reason'],
            },
          },
        },
        required: ['screeningItems', 'missingInfoPrompts'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    screeningItems: Array<{
      question: string;
      suggestedAnswer: string;
      sourceEvidence: string;
      needsUserInput: boolean;
      missingFieldReason?: string;
    }>;
    missingInfoPrompts: Array<{ fieldLabel: string; reason: string }>;
  }>(response.text, 'preparing application form answers');

  return {
    screeningItems: parsed.screeningItems.map((item, i) => ({
      id: `sq-${Date.now()}-${i + 1}`,
      ...item,
    })),
    missingInfoPrompts: parsed.missingInfoPrompts.map((p, i) => ({
      id: `mi-${Date.now()}-${i + 1}`,
      fieldLabel: p.fieldLabel,
      reason: p.reason,
      userValue: '',
    })),
  };
}

/**
 * Generates job-specific interview preparation grounded strictly in the user's real history.
 */
export async function generateInterviewPrepGuide(
  profile: MasterProfileData,
  jobAnalysis: JobAnalysisData,
  atsAnalysis: AtsAnalysisData
): Promise<InterviewPrepData> {
  const ai = getAiClient();

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
      { model: FAST_MODEL },
    ],
    contents: `Create a tailored interview preparation guide for ${jobAnalysis.jobTitle} at ${jobAnalysis.company}.

CANDIDATE MASTER PROFILE:
${JSON.stringify(profile, null, 2)}

JOB ANALYSIS:
${JSON.stringify(jobAnalysis, null, 2)}

IDENTIFIED GAPS & MISSING KEYWORDS:
Gaps: ${atsAnalysis.potentialGaps.join('; ')}
Missing Keywords: ${atsAnalysis.missingKeywords.join(', ')}`,
    context: 'generating interview preparation guide',
    config: {
      systemInstruction: `You are an executive interview coach.
Build STAR behavioral outlines grounded STRICTLY in the candidate's real experience and history from their Master Career Profile. Never fabricate fake stories, employers, or metrics — where the candidate should plug in a specific personal example or verified metric, indicate it honestly as a coaching prompt.
Include honest, confident framing strategies for any gaps identified in the ATS audit.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          roleBrief: { type: Type.STRING },
          behavioralQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                competency: { type: Type.STRING },
                starOutline: {
                  type: Type.OBJECT,
                  properties: {
                    situation: { type: Type.STRING },
                    task: { type: Type.STRING },
                    action: { type: Type.STRING },
                    result: { type: Type.STRING },
                  },
                  required: ['situation', 'task', 'action', 'result'],
                },
                sourceExperience: { type: Type.STRING },
              },
              required: ['question', 'competency', 'starOutline', 'sourceExperience'],
            },
          },
          gapQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                gapArea: { type: Type.STRING },
                honestFramingStrategy: { type: Type.STRING },
              },
              required: ['question', 'gapArea', 'honestFramingStrategy'],
            },
          },
          questionsToAskInterviewer: { type: Type.ARRAY, items: { type: Type.STRING } },
          preparationChecklist: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'roleBrief',
          'behavioralQuestions',
          'gapQuestions',
          'questionsToAskInterviewer',
          'preparationChecklist',
        ],
      },
    },
  });

  return parseJsonResponse<InterviewPrepData>(response.text, 'generating interview preparation guide');
}

/**
 * Evaluates general ATS readiness of a user's Master Career Profile (independent of a specific job).
 * Grounded strictly in the user's actual Master Career Profile with an explicit estimated-score disclaimer.
 */
export async function evaluateMasterResumeAts(
  profile: MasterProfileData
): Promise<MasterResumeAtsAudit> {
  const ai = getAiClient();

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: FAST_MODEL },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
    ],
    contents: `Audit this Master Career Profile for general ATS (Applicant Tracking System) readiness and structural quality.

MASTER CAREER PROFILE:
${JSON.stringify(profile, null, 2)}`,
    context: 'evaluating Master Resume ATS score',
    config: {
      systemInstruction: `You are an objective, senior ATS resume specialist evaluating a candidate's Master Career Profile for overall ATS parseability, clarity, completeness, and recruiter readiness.
STRICT RULES:
1. Score honestly from 0 to 100 based strictly on what is present in the profile (do NOT inflate scores).
2. Evaluate five dimensions (each 0–100):
   - contactAndStructure: presence of full name, email, phone, location, LinkedIn/portfolio, and clear headline.
   - summaryClarity: whether the professional summary concisely communicates domain, scope, and value without generic fluff.
   - experienceImpact: whether work history has clear titles, companies, exact dates (penalize placeholder dates), strong action verbs, and real measurable outcomes.
   - skillsCoverage: organization and specificity of core competencies, tools/software, and domain skills.
   - educationAndCompleteness: education entries with institutions/degrees/years and overall profile completeness.
3. NEVER suggest fabricating fake experience, dates, companies, degrees, or metrics. Only recommend genuine structural, wording, or missing-fact improvements (e.g., adding exact dates, clarifying real tools used, or adding contact info).
4. Set readinessLabel strictly to one of: "ATS Ready" (80+), "Strong Foundation" (65–79), "Needs Refinement" (45–64), or "Incomplete Profile" (<45).
5. The disclaimer MUST clearly state that this is an estimated general ATS readiness score for your Master Resume, not an official score from any employer's ATS.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallScore: { type: Type.INTEGER },
          readinessLabel: { type: Type.STRING },
          disclaimer: { type: Type.STRING },
          summaryFeedback: { type: Type.STRING },
          breakdown: {
            type: Type.OBJECT,
            properties: {
              contactAndStructure: { type: Type.INTEGER },
              summaryClarity: { type: Type.INTEGER },
              experienceImpact: { type: Type.INTEGER },
              skillsCoverage: { type: Type.INTEGER },
              educationAndCompleteness: { type: Type.INTEGER },
            },
            required: [
              'contactAndStructure',
              'summaryClarity',
              'experienceImpact',
              'skillsCoverage',
              'educationAndCompleteness',
            ],
          },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingSections: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'overallScore',
          'readinessLabel',
          'disclaimer',
          'summaryFeedback',
          'breakdown',
          'strengths',
          'improvements',
          'missingSections',
        ],
      },
    },
  });

  const parsed = parseJsonResponse<Omit<MasterResumeAtsAudit, 'evaluatedAt'>>(
    response.text,
    'evaluating Master Resume ATS score'
  );

  const clamp = (n: unknown) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const overallScore = clamp(parsed.overallScore);
  const validLabels = ['ATS Ready', 'Strong Foundation', 'Needs Refinement', 'Incomplete Profile'] as const;
  const readinessLabel = validLabels.includes(parsed.readinessLabel)
    ? parsed.readinessLabel
    : overallScore >= 80
      ? 'ATS Ready'
      : overallScore >= 65
        ? 'Strong Foundation'
        : overallScore >= 45
          ? 'Needs Refinement'
          : 'Incomplete Profile';

  const disclaimer = parsed.disclaimer?.toLowerCase().includes('estimated')
    ? parsed.disclaimer
    : 'Estimated general ATS readiness score based on your Master Career Profile. This is a preparation benchmark, not an official score from an employer’s ATS.';

  return {
    overallScore,
    readinessLabel,
    disclaimer,
    summaryFeedback: parsed.summaryFeedback || '',
    breakdown: {
      contactAndStructure: clamp(parsed.breakdown?.contactAndStructure),
      summaryClarity: clamp(parsed.breakdown?.summaryClarity),
      experienceImpact: clamp(parsed.breakdown?.experienceImpact),
      skillsCoverage: clamp(parsed.breakdown?.skillsCoverage),
      educationAndCompleteness: clamp(parsed.breakdown?.educationAndCompleteness),
    },
    strengths: Array.isArray(parsed.strengths) ? parsed.strengths.filter(Boolean) : [],
    improvements: Array.isArray(parsed.improvements) ? parsed.improvements.filter(Boolean) : [],
    missingSections: Array.isArray(parsed.missingSections) ? parsed.missingSections.filter(Boolean) : [],
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Rewrites a single resume experience bullet into a concise, action-verb-led,
 * ATS-optimized achievement statement without inventing fake employer names or numbers.
 */
export async function rewriteResumeBullet(input: {
  bullet: string;
  roleTitle?: string;
  company?: string;
  targetKeywords?: string[];
}): Promise<{ rewrittenBullet: string }> {
  const ai = getAiClient();
  const keywords = (input.targetKeywords || []).filter(Boolean).slice(0, 6);

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: FAST_MODEL },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
    ],
    contents: `Rewrite this resume bullet point so it is sharp, action-verb-led, concise (18-32 words), and ATS-friendly.
ROLE TITLE: ${input.roleTitle || 'Not specified'}
COMPANY: ${input.company || 'Not specified'}
OPTIONAL TARGET KEYWORDS (use naturally ONLY if truthful to the bullet): ${keywords.join(', ') || 'None'}
ORIGINAL BULLET:
${input.bullet}`,
    context: 'rewriting resume bullet',
    config: {
      systemInstruction: `You are an expert ATS resume writer.
Rules:
1. Start with a strong past-tense (or present-tense if ongoing) action verb. No first-person pronouns ("I", "my").
2. Preserve factual accuracy: NEVER invent fake dollar amounts, fake percentages, or fake tools that contradict the original bullet. If metrics already exist in the original bullet, highlight them prominently; if no metric exists, sharpen scope, ownership, and concrete business outcome clearly.
3. Return a single clean sentence with no leading bullet symbol or markdown.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rewrittenBullet: { type: Type.STRING },
        },
        required: ['rewrittenBullet'],
      },
    },
  });

  const parsed = parseJsonResponse<{ rewrittenBullet: string }>(
    response.text,
    'rewriting resume bullet'
  );
  return {
    rewrittenBullet: (parsed.rewrittenBullet || input.bullet)
      .replace(/^[\s•\-*]+/, '')
      .trim(),
  };
}

/**
 * Generates an instant, grounded Customer Support Bot reply for ApplyDesk.ai user enquiries.
 * Uses Gemini with concise product knowledge and automatic human-escalation detection.
 */
export async function generateSupportBotReply(input: {
  ticketType: 'chat' | 'bug';
  subject: string;
  pageContext?: string | null;
  errorDetails?: string | null;
  userPlan?: string | null;
  conversationHistory: Array<{
    senderRole: 'user' | 'admin';
    senderName: string;
    body: string;
  }>;
}): Promise<{ reply: string; shouldEscalateToHuman: boolean }> {
  const ai = getAiClient();
  const recentHistory = input.conversationHistory
    .slice(-10)
    .map((m) => `${m.senderRole === 'user' ? 'User' : m.senderName}: ${m.body}`)
    .join('\n');

  const response = await generateContentWithResilience({
    ai,
    preferredModels: [
      { model: FAST_MODEL },
      { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW },
    ],
    contents: `CONVERSATION CONTEXT:
- Request Type: ${input.ticketType === 'bug' ? 'Bug / Error Report' : 'Live Support Enquiry'}
- Subject: ${input.subject}
- Current Page/Feature: ${input.pageContext || 'Workspace'}
- User Subscription Plan: ${input.userPlan || 'free'}
${input.errorDetails ? `- Captured Error Details: ${input.errorDetails}` : ''}

RECENT MESSAGES:
${recentHistory}

Respond directly to the user's latest message.`,
    context: 'generating support bot reply',
    config: {
      systemInstruction: `You are the official ApplyDesk.ai Customer Support Assistant Bot.
Your goal is to give clear, warm, concise, and accurate answers to user enquiries about ApplyDesk.ai.

PRODUCT KNOWLEDGE (ApplyDesk.ai):
- Resume Builder: Guided stepper (Contact, Experience, Education, Skills, Summary, ATS Audit & Export) with live A4 preview, AI Rewrite Bullet button, and 10 single-column ATS-friendly resume templates (Modern Blue, Minimalist, Classic Serif, Executive Slate, Technical Compact, Consulting Grid, Startup Clean, Academic Formal, Product Impact, Crisp Monochrome).
- Exports: Clean single-column PDF and DOCX downloads from the Resume Builder or Job Tailoring workspace.
- Job-Specific Resume Tailoring: Users can paste a job URL, paste a job description, OR upload a job hiring poster image (PNG/JPG/WEBP), PDF, or DOCX to generate a tailored resume, ATS score breakdown, cover letter, and interview prep.
- Applications & Tracker: Track job stages (Saved, Applied, Interview, Offer, Rejected), open each job's tailored workspace, and manage cover letters and interview prep.
- Plans & Billing: Free tier (core builder + starter AI credits), Pro Monthly ($19/mo), 3-Month Job Pass ($45), and Lifetime ($129). Users can manage billing, legal policies, or permanently delete their account/data under Settings.
- Bug Reports: Users can report bugs/errors via the Report Bug tab; all bug reports are logged directly for the human admin team.

BEHAVIOR RULES:
1. Keep replies crisp, friendly, and practical (2-5 short sentences or a brief numbered list when giving steps). Plain text only (no heavy markdown headings).
2. Never invent fake policies, fake refund approvals, or fake admin actions you cannot perform.
3. Set shouldEscalateToHuman = true if:
   - The user asks to speak to a human, admin, or live agent.
   - The issue involves billing disputes, refunds, account suspension, payment failures, or a real technical bug/error report.
   - You cannot fully resolve their request with product guidance.
4. When shouldEscalateToHuman is true, still give any helpful immediate steps AND reassure the user that our support team has been alerted and can reply live right in this chat.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Helpful, concise plain-text reply to the user.',
          },
          shouldEscalateToHuman: {
            type: Type.BOOLEAN,
            description:
              'True if a human administrator should review or take over this conversation.',
          },
        },
        required: ['reply', 'shouldEscalateToHuman'],
      },
    },
  });

  const parsed = parseJsonResponse<{
    reply: string;
    shouldEscalateToHuman: boolean;
  }>(response.text, 'generating support bot reply');

  return {
    reply: (parsed.reply || '').trim(),
    shouldEscalateToHuman: Boolean(parsed.shouldEscalateToHuman),
  };
}


