import type {
  LanguageEntry,
  MasterProfileData,
  RegionalProfileDetails,
  TailoredResumeContent,
} from '../types/career.ts';

const ALLOWED_PHOTO_DATA_URL_REGEX =
  /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

// Strict 240 KB decoded image byte cap for database and PDF/DOCX safety
export const MAX_PHOTO_DECODED_BYTES = 240_000;
export const MAX_PHOTO_UPLOAD_FILE_BYTES = 8 * 1024 * 1024; // 8 MB source file before resize

/**
 * Strictly validates a candidate photo data URL.
 * Allows ONLY raster JPEG, PNG, or WebP base64 data URLs within the size cap.
 * Rejects SVG, HTML, arbitrary URLs, or malformed payloads.
 */
export function sanitizePhotoDataUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = ALLOWED_PHOTO_DATA_URL_REGEX.exec(trimmed);
  if (!match) return null;

  const base64Body = match[2];
  const approxDecodedBytes = Math.floor((base64Body.length * 3) / 4);
  if (approxDecodedBytes <= 0 || approxDecodedBytes > MAX_PHOTO_DECODED_BYTES) {
    return null;
  }

  return trimmed;
}

/**
 * Decodes a validated raster image data URL into its raw binary Buffer + MIME subtype.
 * Returns null if invalid.
 */
export function decodePhotoDataUrlToBytes(
  raw: unknown
): { mime: 'jpeg' | 'png' | 'webp'; bytes: Uint8Array } | null {
  const safe = sanitizePhotoDataUrl(raw);
  if (!safe) return null;
  const match = ALLOWED_PHOTO_DATA_URL_REGEX.exec(safe);
  if (!match) return null;

  const rawSubtype = match[1].toLowerCase();
  const mime: 'jpeg' | 'png' | 'webp' =
    rawSubtype === 'jpg' ? 'jpeg' : (rawSubtype as 'jpeg' | 'png' | 'webp');
  const base64 = match[2];

  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    if (buf.length === 0 || buf.length > MAX_PHOTO_DECODED_BYTES) return null;
    return { mime, bytes: new Uint8Array(buf) };
  }

  const binary = atob(base64);
  if (binary.length === 0 || binary.length > MAX_PHOTO_DECODED_BYTES) return null;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

/**
 * Sanitizes optional Regional & Languages details (GCC & Europass metadata).
 */
export function sanitizeRegionalDetails(
  raw: unknown
): RegionalProfileDetails | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const cleanStr = (v: unknown, max = 120): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const t = v.trim().slice(0, max);
    return t || undefined;
  };

  let languages: LanguageEntry[] | undefined;
  if (Array.isArray(obj.languages)) {
    const cleaned = obj.languages
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const entry = item as Record<string, unknown>;
        const language = cleanStr(entry.language, 60);
        if (!language) return null;
        return {
          language,
          proficiency: cleanStr(entry.proficiency, 60) || 'Professional',
          cefrLevel: cleanStr(entry.cefrLevel, 10),
        } as LanguageEntry;
      })
      .filter((x): x is LanguageEntry => x !== null)
      .slice(0, 10);
    if (cleaned.length > 0) languages = cleaned;
  }

  const result: RegionalProfileDetails = {
    nationality: cleanStr(obj.nationality, 80),
    visaStatus: cleanStr(obj.visaStatus, 100),
    drivingLicence: cleanStr(obj.drivingLicence, 100),
    availability: cleanStr(obj.availability, 80),
    dateOfBirth: cleanStr(obj.dateOfBirth, 40),
    gender: cleanStr(obj.gender, 40),
    languages,
  };

  const hasAny = Boolean(
    result.nationality ||
      result.visaStatus ||
      result.drivingLicence ||
      result.availability ||
      result.dateOfBirth ||
      result.gender ||
      (result.languages && result.languages.length > 0)
  );
  return hasAny ? result : undefined;
}

/**
 * Merges a candidate's latest Master Profile photo, Europass photo preference,
 * and optional Regional/Languages details into any TailoredResumeContent so
 * switching templates or uploading a photo reflects immediately without mutating
 * the Master Resume copy.
 */
export function mergeProfileVisualsIntoResume(
  resume: TailoredResumeContent,
  profile?: MasterProfileData | null,
  overrides?: {
    photoDataUrl?: string | null;
    showEuropassPhoto?: boolean;
  }
): TailoredResumeContent {
  const effectivePhoto =
    overrides && 'photoDataUrl' in overrides
      ? sanitizePhotoDataUrl(overrides.photoDataUrl)
      : sanitizePhotoDataUrl(profile?.photoDataUrl ?? resume.photoDataUrl);

  const effectiveShowEuPhoto =
    typeof overrides?.showEuropassPhoto === 'boolean'
      ? overrides.showEuropassPhoto
      : typeof profile?.showEuropassPhoto === 'boolean'
        ? profile.showEuropassPhoto
        : typeof resume.showEuropassPhoto === 'boolean'
          ? resume.showEuropassPhoto
          : Boolean(effectivePhoto);

  const effectiveRegional =
    sanitizeRegionalDetails(profile?.regionalDetails) ||
    sanitizeRegionalDetails(resume.regionalDetails);

  return {
    ...resume,
    photoDataUrl: effectivePhoto,
    showEuropassPhoto: effectiveShowEuPhoto,
    regionalDetails: effectiveRegional,
  };
}

/**
 * Client-side headshot normalizer:
 * Validates JPG/PNG/WebP file, center-crops to 1:1 square, resizes to 320x320,
 * and compresses cleanly as JPEG under ~120 KB for instant preview & PDF/DOCX embedding.
 */
export async function processProfilePhotoFile(file: File): Promise<string> {
  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    throw new Error('Please upload a JPG, PNG, or WebP portrait image.');
  }
  if (file.size > MAX_PHOTO_UPLOAD_FILE_BYTES) {
    throw new Error('Image is too large. Please select a photo under 8 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid or unsupported image file.'));
    el.src = rawDataUrl;
  });

  const targetSize = 320;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }

  // White background so transparent PNGs stay clean on PDF/DOCX exports
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetSize, targetSize);

  const srcSize = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const srcX = Math.max(0, Math.floor(((img.naturalWidth || img.width) - srcSize) / 2));
  // Slight upward bias (35% instead of 50%) keeps faces centered cleanly in portrait photos
  const srcY = Math.max(0, Math.floor(((img.naturalHeight || img.height) - srcSize) * 0.35));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, targetSize, targetSize);

  let output = canvas.toDataURL('image/jpeg', 0.86);
  if (!sanitizePhotoDataUrl(output)) {
    output = canvas.toDataURL('image/jpeg', 0.72);
  }
  const safe = sanitizePhotoDataUrl(output);
  if (!safe) {
    throw new Error('Processed photo exceeded the size limit. Please choose a simpler photo.');
  }
  return safe;
}
