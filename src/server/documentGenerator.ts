import { deflateSync } from 'node:zlib';
import PDFDocument from 'pdfkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type {
  CoverLetterRecord,
  LanguageEntry,
  MasterProfileData,
  RegionalProfileDetails,
  TailoredResumeContent,
} from '../types/career.ts';
import {
  getResumeTemplate,
  normalizeResumeTemplateId,
  type ResumeTemplateId,
  type ResumeTemplateSpec,
} from '../lib/resumeTemplates.ts';
import { decodePhotoDataUrlToBytes } from '../lib/photoUtils.ts';

export type ExportTemplateId = ResumeTemplateId;

export function normalizeExportTemplate(raw: unknown): ExportTemplateId {
  return normalizeResumeTemplateId(raw);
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

function stripHash(hex?: string, fallback = '0A0A0A'): string {
  const clean = (hex || fallback).replace(/^#/, '');
  return /^[0-9A-Fa-f]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
}

function sanitizeFileSegment(input: string, fallback: string): string {
  const cleaned = (input || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '_');
  return cleaned ? cleaned.slice(0, 40) : fallback;
}

function splitContactItems(contactLine?: string): string[] {
  if (!contactLine?.trim()) return [];
  return contactLine
    .split(/\s*[|·•]\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function getRegionalPairs(regional?: RegionalProfileDetails): Array<{ label: string; value: string }> {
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

export function buildDocumentFileBaseName(
  profile: MasterProfileData,
  company: string,
  jobTitle: string,
  suffix: 'CV' | 'CoverLetter'
): string {
  const first = sanitizeFileSegment(profile.firstName, 'Candidate');
  const last = sanitizeFileSegment(profile.lastName, 'Profile');
  const comp = sanitizeFileSegment(company, 'Company');
  const role = sanitizeFileSegment(jobTitle, 'Role');
  return `${first}_${last}_${comp}_${role}_${suffix}`;
}

export function buildMasterResumeContent(profile: MasterProfileData): TailoredResumeContent {
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Candidate Name';
  const contactParts = [
    profile.location,
    profile.email,
    profile.phone,
    profile.linkedinUrl,
    profile.portfolioUrl,
  ].filter((v) => v && v.trim().length > 0);

  return {
    fullName,
    headline: profile.headline || '',
    contactLine: contactParts.join('  |  '),
    photoDataUrl: profile.photoDataUrl ?? null,
    showEuropassPhoto: Boolean(profile.showEuropassPhoto),
    regionalDetails: profile.regionalDetails,
    professionalSummary: profile.summary || '',
    coreCompetencies: (profile.skills.core || []).map((s) => s.trim()).filter(Boolean),
    toolsAndTechnical: [...(profile.skills.tools || []), ...(profile.skills.domain || [])]
      .map((s) => s.trim())
      .filter(Boolean),
    experience: (profile.experience || []).map((exp) => ({
      company: exp.company || '',
      title: exp.title || '',
      location: exp.location || '',
      dateRange: [exp.startDate, exp.isCurrent ? 'Present' : exp.endDate]
        .map((v) => (v || '').trim())
        .filter(Boolean)
        .join(' – '),
      bullets: (exp.bullets || []).map((b) => b.trim()).filter(Boolean),
    })),
    education: (profile.education || []).map((edu) => ({
      institution: edu.institution || '',
      degree: edu.degree || '',
      graduationYear: edu.graduationYear || '',
      details: [edu.location, edu.details].map((v) => (v || '').trim()).filter(Boolean).join(' · '),
    })),
    additionalExperience: (profile.additionalExperience || []).map((a) => a.trim()).filter(Boolean),
    certifications: (profile.certifications || []).map((c) => c.trim()).filter(Boolean),
  };
}

// ============================================================================
// PURE-NODE EUROPEAN UNION 12-STAR FLAG PNG GENERATOR (For DOCX Europass Export)
// Zero external dependencies; pixel-exact 180x120 RGB PNG cached in memory.
// ============================================================================
let cachedEuFlagPng: Buffer | null = null;

function crc32Buffer(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32Buffer(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildStarPolygon(cx: number, cy: number, outerR: number, innerR: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * 36 - 90) * (Math.PI / 180);
    pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  return pts;
}

function pointInPolygon(px: number, py: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function getEuFlagPngBuffer(): Buffer {
  if (cachedEuFlagPng) return cachedEuFlagPng;

  const width = 180;
  const height = 120;
  const stars: Array<Array<[number, number]>> = [];
  for (let i = 0; i < 12; i += 1) {
    const rad = (i * 30 - 90) * (Math.PI / 180);
    const sx = width / 2 + 39 * Math.cos(rad);
    const sy = height / 2 + 39 * Math.sin(rad);
    stars.push(buildStarPolygon(sx, sy, 7.2, 2.9));
  }

  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      let isGold = false;
      for (let s = 0; s < stars.length; s += 1) {
        if (pointInPolygon(x + 0.5, y + 0.5, stars[s])) {
          isGold = true;
          break;
        }
      }
      const idx = rowStart + 1 + x * 3;
      if (isGold) {
        // #FFCC00 EU Gold
        raw[idx] = 0xff;
        raw[idx + 1] = 0xcc;
        raw[idx + 2] = 0x00;
      } else {
        // #003399 EU Blue
        raw[idx] = 0x00;
        raw[idx + 1] = 0x33;
        raw[idx + 2] = 0x99;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = deflateSync(raw);

  cachedEuFlagPng = Buffer.concat([
    pngSig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
  return cachedEuFlagPng;
}

// ============================================================================
// PDFKIT VISUAL HELPERS (Vector EU Flag + Clipped Portrait Photo)
// ============================================================================
function drawEuFlagAndLogoPdf(doc: PDFKit.PDFDocument, rightEdgeX: number, topY: number) {
  const flagW = 36;
  const flagH = 24;
  const wordmarkW = 68;
  const totalW = flagW + 6 + wordmarkW;
  const flagX = rightEdgeX - totalW;

  doc.save();
  // EU Blue Flag background
  doc.rect(flagX, topY, flagW, flagH).fill('#003399');

  // 12 Vector Five-Pointed Gold Stars
  const cx = flagX + flagW / 2;
  const cy = topY + flagH / 2;
  const ringR = flagH * 0.325;
  for (let i = 0; i < 12; i += 1) {
    const rad = (i * 30 - 90) * (Math.PI / 180);
    const sx = cx + ringR * Math.cos(rad);
    const sy = cy + ringR * Math.sin(rad);
    const pts = buildStarPolygon(sx, sy, 1.55, 0.62);
    doc.polygon(...pts).fill('#FFCC00');
  }

  // `europass` bold navy wordmark
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#003399')
    .text('europass', flagX + flagW + 6, topY + 4, {
      width: wordmarkW + 8,
      lineBreak: false,
    });
  doc.restore();
}

function drawCandidatePhotoPdf(
  doc: PDFKit.PDFDocument,
  photoDataUrl: string | null | undefined,
  x: number,
  y: number,
  size: number,
  shape: 'circle' | 'rounded' | 'rect',
  borderHex: string
): boolean {
  const decoded = decodePhotoDataUrlToBytes(photoDataUrl);
  if (!decoded || decoded.mime === 'webp') return false;

  try {
    const imgBuf = Buffer.from(decoded.bytes);
    doc.save();
    if (shape === 'circle') {
      doc.circle(x + size / 2, y + size / 2, size / 2).clip();
    } else if (shape === 'rounded') {
      doc.roundedRect(x, y, size, size, 6).clip();
    } else {
      doc.rect(x, y, size, size).clip();
    }

    doc.image(imgBuf, x, y, {
      cover: [size, size],
      align: 'center',
      valign: 'center',
    });
    doc.restore();

    // Crisp outer border
    doc.save();
    doc.lineWidth(1.5).strokeColor(borderHex);
    if (shape === 'circle') {
      doc.circle(x + size / 2, y + size / 2, size / 2).stroke();
    } else if (shape === 'rounded') {
      doc.roundedRect(x, y, size, size, 6).stroke();
    } else {
      doc.rect(x, y, size, size).stroke();
    }
    doc.restore();
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// PDF GENERATOR — Official Europass, Graphical (With/Without Photo), ATS CV
// ============================================================================
function renderOfficialEuropassPdf(doc: PDFKit.PDFDocument, resume: TailoredResumeContent) {
  const euBlue = '#003399';
  const bodyInk = '#18181B';
  const slate = '#475569';
  const left = 42;
  const right = doc.page.width - 42;
  const contentW = right - left;

  const contactItems = splitContactItems(resume.contactLine);
  const regionalPairs = getRegionalPairs(resume.regionalDetails);
  const languages = getCleanLanguages(resume.regionalDetails);
  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);

  const showPhoto = Boolean(resume.showEuropassPhoto) && Boolean(decodePhotoDataUrlToBytes(resume.photoDataUrl));
  const photoSize = 66;

  // Measure header height cleanly
  const textLeft = showPhoto ? left + photoSize + 14 : left;
  const textWidth = right - textLeft;
  const metaParts = [
    ...regionalPairs.map((p) => `${p.label}: ${p.value}`),
    ...contactItems,
  ];
  const metaText = metaParts.join('  ·  ');

  doc.font('Helvetica').fontSize(8.8);
  const metaHeight = metaText ? doc.heightOfString(metaText, { width: textWidth, lineGap: 2 }) : 0;
  const headerContentH = Math.max(showPhoto ? photoSize : 48, 22 + (resume.headline ? 16 : 0) + metaHeight + 6);
  const headerH = 38 + headerContentH + 14;

  // Soft EU header band
  doc.save();
  doc.rect(0, 0, doc.page.width, headerH).fill('#F3F6FB');
  doc.moveTo(0, headerH).lineTo(doc.page.width, headerH).lineWidth(1).strokeColor('#D6E0F5').stroke();
  doc.restore();

  // Top label + Official EU 12-star flag + europass mark
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(slate).text('CURRICULUM VITAE', left, 22);
  drawEuFlagAndLogoPdf(doc, right, 14);

  const bodyStartY = 46;
  if (showPhoto) {
    drawCandidatePhotoPdf(doc, resume.photoDataUrl, left, bodyStartY, photoSize, 'circle', euBlue);
  }

  let curY = bodyStartY;
  doc
    .font('Helvetica-Bold')
    .fontSize(18.5)
    .fillColor('#0F172A')
    .text(resume.fullName || 'Candidate Name', textLeft, curY, { width: textWidth });
  curY = doc.y + 2;

  if (resume.headline?.trim()) {
    doc.font('Helvetica-Bold').fontSize(10.2).fillColor(euBlue).text(resume.headline.trim(), textLeft, curY, {
      width: textWidth,
    });
    curY = doc.y + 3;
  }

  if (metaText) {
    doc.font('Helvetica').fontSize(8.7).fillColor('#334155').text(metaText, textLeft, curY, {
      width: textWidth,
      lineGap: 2,
    });
  }

  doc.x = left;
  doc.y = headerH + 14;

  const ensureSpace = (needed: number) => {
    if (doc.y + needed > doc.page.height - 42) {
      doc.addPage();
      doc.x = left;
      doc.y = 40;
    }
  };

  const drawEuSection = (title: string) => {
    ensureSpace(34);
    doc.y += 8;
    const dotY = doc.y + 4.5;
    doc.save();
    doc.circle(left + 3, dotY, 2.8).fill(euBlue);
    doc.restore();
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(euBlue)
      .text(title.toUpperCase(), left + 10, doc.y, { width: contentW - 10, characterSpacing: 0.6 });
    const ruleY = doc.y + 2;
    doc
      .moveTo(left, ruleY)
      .lineTo(right, ruleY)
      .lineWidth(1)
      .strokeColor(euBlue)
      .stroke();
    doc.x = left;
    doc.y = ruleY + 6;
  };

  // About Me
  if (resume.professionalSummary?.trim()) {
    drawEuSection('About Me');
    doc.font('Helvetica').fontSize(9.3).fillColor(bodyInk).text(resume.professionalSummary.trim(), left, doc.y, {
      width: contentW,
      lineGap: 2.2,
    });
    doc.x = left;
  }

  // Work Experience
  if (resume.experience && resume.experience.length > 0) {
    drawEuSection('Work Experience');
    resume.experience.forEach((exp, idx) => {
      ensureSpace(44);
      if (idx > 0) doc.y += 6;
      const rowY = doc.y;
      const dateStr = (exp.dateRange || '').trim();
      const dateW = dateStr ? Math.min(130, doc.font('Helvetica-Bold').fontSize(8.5).widthOfString(dateStr) + 8) : 0;
      const titleLine = [exp.title || 'Position', exp.company].filter(Boolean).join(' — ');
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text(titleLine, left, rowY, {
        width: contentW - dateW - 6,
      });
      const afterTitleY = doc.y;
      if (dateStr) {
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(euBlue).text(dateStr, right - dateW, rowY + 1, {
          width: dateW,
          align: 'right',
        });
      }
      doc.y = Math.max(afterTitleY, doc.y);
      if (exp.location?.trim()) {
        doc.font('Helvetica').fontSize(8.5).fillColor(slate).text(exp.location.trim(), left, doc.y, {
          width: contentW,
        });
      }
      doc.y += 2;
      for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
        ensureSpace(20);
        const by = doc.y;
        doc.font('Helvetica').fontSize(9.1).fillColor(bodyInk).text('•', left + 6, by, { lineBreak: false });
        doc.font('Helvetica').fontSize(9.1).fillColor(bodyInk).text(b, left + 16, by, {
          width: contentW - 16,
          lineGap: 1.8,
        });
        doc.y += 1.5;
      }
      doc.x = left;
    });
  }

  // Education & Training
  if (resume.education && resume.education.length > 0) {
    drawEuSection('Education and Training');
    resume.education.forEach((edu, idx) => {
      ensureSpace(28);
      if (idx > 0) doc.y += 4;
      const rowY = doc.y;
      const yr = (edu.graduationYear || '').trim();
      const yrW = yr ? 70 : 0;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text(edu.degree || 'Qualification', left, rowY, {
        width: contentW - yrW,
      });
      const afterDegY = doc.y;
      if (yr) {
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor(euBlue).text(yr, right - yrW, rowY, {
          width: yrW,
          align: 'right',
        });
      }
      doc.y = Math.max(afterDegY, doc.y);
      const sub = [edu.institution, edu.details].filter(Boolean).join(' · ');
      if (sub) {
        doc.font('Helvetica').fontSize(8.8).fillColor(slate).text(sub, left, doc.y, { width: contentW });
      }
      doc.x = left;
    });
  }

  // Digital Skills
  if (cleanCore.length > 0 || cleanTools.length > 0) {
    drawEuSection('Digital Skills & Competencies');
    if (cleanCore.length > 0) {
      doc
        .font('Helvetica-Bold')
        .fontSize(9.1)
        .fillColor('#0F172A')
        .text('Core Competencies: ', left, doc.y, { continued: true, width: contentW });
      doc.font('Helvetica').fillColor(bodyInk).text(cleanCore.join(' | '), { lineGap: 2 });
      doc.x = left;
      doc.y += 2;
    }
    if (cleanTools.length > 0) {
      doc
        .font('Helvetica-Bold')
        .fontSize(9.1)
        .fillColor('#0F172A')
        .text('Digital & Technical Tools: ', left, doc.y, { continued: true, width: contentW });
      doc.font('Helvetica').fillColor(bodyInk).text(cleanTools.join(' | '), { lineGap: 2 });
      doc.x = left;
    }
  }

  // Language Skills (Official CEFR Grid)
  if (languages.length > 0) {
    drawEuSection('Language Skills');
    const colWidths = [contentW * 0.4, contentW * 0.15, contentW * 0.15, contentW * 0.15, contentW * 0.15];
    const headers = ['Language', 'Listening', 'Reading', 'Speaking', 'Writing'];
    const rowH = 18;

    ensureSpace(rowH * (languages.length + 2));
    let tx = left;
    const headerY = doc.y;
    doc.save();
    doc.rect(left, headerY, contentW, rowH).fill('#EFF4FC');
    doc.restore();
    headers.forEach((h, i) => {
      doc
        .rect(tx, headerY, colWidths[i], rowH)
        .lineWidth(0.5)
        .strokeColor('#CBD5E1')
        .stroke();
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(euBlue)
        .text(h, tx + 4, headerY + 5, {
          width: colWidths[i] - 8,
          align: i === 0 ? 'left' : 'center',
        });
      tx += colWidths[i];
    });
    doc.y = headerY + rowH;

    for (const lang of languages) {
      ensureSpace(rowH + 6);
      const ry = doc.y;
      let cx = left;
      const lvl = lang.cefrLevel && lang.cefrLevel !== 'Native' ? lang.cefrLevel : 'C2';
      const vals = [
        `${lang.language}${lang.proficiency ? ` (${lang.proficiency})` : ''}`,
        lvl,
        lvl,
        lvl,
        lvl,
      ];
      vals.forEach((v, i) => {
        doc
          .rect(cx, ry, colWidths[i], rowH)
          .lineWidth(0.5)
          .strokeColor('#CBD5E1')
          .stroke();
        doc
          .font(i === 0 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8)
          .fillColor('#0F172A')
          .text(v, cx + 4, ry + 5, {
            width: colWidths[i] - 8,
            align: i === 0 ? 'left' : 'center',
            ellipsis: true,
            lineBreak: false,
          });
        cx += colWidths[i];
      });
      doc.y = ry + rowH;
    }
    doc.y += 4;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(slate)
      .text('Levels: A1/A2 Basic user · B1/B2 Independent user · C1/C2 Proficient user (CEFR)', left, doc.y, {
        width: contentW,
      });
    doc.x = left;
  }

  // Certifications & Additional Info
  if (cleanCerts.length > 0 || cleanAdditional.length > 0) {
    drawEuSection('Certifications & Additional Information');
    if (cleanCerts.length > 0) {
      doc
        .font('Helvetica-Bold')
        .fontSize(9.1)
        .fillColor('#0F172A')
        .text('Certifications: ', left, doc.y, { continued: true, width: contentW });
      doc.font('Helvetica').fillColor(bodyInk).text(cleanCerts.join(' · '));
      doc.x = left;
      doc.y += 3;
    }
    for (const item of cleanAdditional) {
      ensureSpace(18);
      const by = doc.y;
      doc.font('Helvetica').fontSize(9.1).fillColor(bodyInk).text('•', left + 6, by, { lineBreak: false });
      doc.font('Helvetica').fontSize(9.1).fillColor(bodyInk).text(item, left + 16, by, {
        width: contentW - 16,
      });
      doc.y += 1.5;
    }
  }
}

function renderGraphicalTwoColumnPdf(
  doc: PDFKit.PDFDocument,
  resume: TailoredResumeContent,
  spec: ResumeTemplateSpec
) {
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const sidebarW = 188;
  const isRightSidebar =
    spec.layout === 'graphical_sidebar_right' ||
    spec.layout === 'graphical_split_portrait' ||
    spec.layout === 'graphical_banner_split';
  const hasTopBanner =
    spec.layout === 'graphical_banner_sidebar' ||
    spec.layout === 'graphical_split_portrait' ||
    spec.layout === 'graphical_banner_split';

  const sidebarBg = spec.sidebarBgHex || '#1E293B';
  const sidebarIsDark = isDarkHex(sidebarBg);
  const sidebarInk = sidebarIsDark ? '#FFFFFF' : '#18181B';
  const sidebarMuted = sidebarIsDark ? '#CBD5E1' : '#52525B';
  const accent = spec.accentHex || '#1E3A5F';
  const headingHex = spec.headingHex || accent;
  const fontRegular = spec.fontStyle === 'serif' ? 'Times-Roman' : 'Helvetica';
  const fontBold = spec.fontStyle === 'serif' ? 'Times-Bold' : 'Helvetica-Bold';

  const contactItems = splitContactItems(resume.contactLine);
  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);
  const languages = getCleanLanguages(resume.regionalDetails);

  const hasPhoto = Boolean(spec.supportsPhoto) && Boolean(decodePhotoDataUrlToBytes(resume.photoDataUrl));
  let bodyTopY = 0;

  // Optional Full-Width Top Banner (G1, G6, G8, Banner Split)
  if (hasTopBanner) {
    const bannerH = 92;
    const bannerBg = spec.bannerBgHex || accent;
    const bannerInk = isDarkHex(bannerBg) ? '#FFFFFF' : '#18181B';
    const bannerSub = isDarkHex(bannerBg) ? '#E2E8F0' : '#3F3F46';

    doc.save();
    doc.rect(0, 0, pageW, bannerH).fill(bannerBg);
    doc.restore();

    const photoRight = spec.layout === 'graphical_split_portrait';
    const photoSize = 66;
    let nameX = 28;
    let nameW = pageW - 56;

    if (hasPhoto) {
      if (photoRight) {
        drawCandidatePhotoPdf(
          doc,
          resume.photoDataUrl,
          pageW - 28 - photoSize,
          13,
          photoSize,
          spec.photoShape || 'rect',
          '#FFFFFF'
        );
        nameW = pageW - 56 - photoSize - 16;
      } else {
        drawCandidatePhotoPdf(
          doc,
          resume.photoDataUrl,
          28,
          13,
          photoSize,
          spec.photoShape || 'circle',
          '#FFFFFF'
        );
        nameX = 28 + photoSize + 16;
        nameW = pageW - nameX - 28;
      }
    }

    const displayName = spec.uppercaseName
      ? (resume.fullName || 'Candidate Name').toUpperCase()
      : resume.fullName || 'Candidate Name';

    doc.font(fontBold).fontSize(20).fillColor(bannerInk).text(displayName, nameX, 20, {
      width: nameW,
    });
    if (resume.headline?.trim()) {
      doc.font(fontRegular).fontSize(10.5).fillColor(bannerSub).text(resume.headline.trim(), nameX, doc.y + 2, {
        width: nameW,
      });
    }
    if (contactItems.length > 0 && spec.layout !== 'graphical_banner_sidebar') {
      doc
        .font('Helvetica')
        .fontSize(8.2)
        .fillColor(bannerSub)
        .text(contactItems.slice(0, 4).join('  ·  '), nameX, doc.y + 5, { width: nameW });
    }
    bodyTopY = bannerH;
  }

  const sidebarX = isRightSidebar ? pageW - sidebarW : 0;
  const mainX = isRightSidebar ? 28 : sidebarW + 24;
  const mainW = pageW - sidebarW - 52;

  const paintSidebarBg = () => {
    doc.save();
    doc.rect(sidebarX, bodyTopY, sidebarW, pageH - bodyTopY).fill(sidebarBg);
    if (spec.layout === 'graphical_editorial_grid') {
      doc
        .moveTo(sidebarW, bodyTopY)
        .lineTo(sidebarW, pageH)
        .lineWidth(0.75)
        .strokeColor(spec.ruleHex || '#D6D3D1')
        .stroke();
    }
    doc.restore();
  };

  paintSidebarBg();

  // ---- SIDEBAR CONTENT (Page 1) ----
  let sY = bodyTopY + 20;
  const sLeft = sidebarX + 16;
  const sW = sidebarW - 32;

  // G2 Charcoal top-left header block
  if (spec.layout === 'graphical_charcoal_sidebar') {
    const topBlockH = hasPhoto ? 168 : 104;
    const topBg = spec.bannerBgHex || '#2D2D30';
    doc.save();
    doc.rect(0, 0, sidebarW, topBlockH).fill(topBg);
    doc.restore();
    sY = 18;
    if (hasPhoto) {
      drawCandidatePhotoPdf(doc, resume.photoDataUrl, sLeft, sY, 64, spec.photoShape || 'rounded', '#FFFFFF');
      sY += 72;
    }
    doc
      .font(fontBold)
      .fontSize(13.5)
      .fillColor('#FFFFFF')
      .text(
        spec.uppercaseName ? (resume.fullName || 'Candidate').toUpperCase() : resume.fullName || 'Candidate',
        sLeft,
        sY,
        { width: sW }
      );
    sY = doc.y + 3;
    if (resume.headline?.trim()) {
      doc.font(fontRegular).fontSize(8.5).fillColor('#D4D4D8').text(resume.headline.trim(), sLeft, sY, {
        width: sW,
      });
    }
    sY = topBlockH + 16;
  } else if (!hasTopBanner && hasPhoto) {
    const pSize = 72;
    drawCandidatePhotoPdf(
      doc,
      resume.photoDataUrl,
      sidebarX + (sidebarW - pSize) / 2,
      sY,
      pSize,
      spec.photoShape || 'circle',
      sidebarIsDark ? '#FFFFFF' : accent
    );
    sY += pSize + 16;
  }

  const drawSideHeading = (label: string) => {
    if (sY > pageH - 60) return false;
    doc
      .font('Helvetica-Bold')
      .fontSize(8.2)
      .fillColor(sidebarMuted)
      .text(label.toUpperCase(), sLeft, sY, { width: sW, characterSpacing: 0.9 });
    const ry = doc.y + 2;
    doc
      .moveTo(sLeft, ry)
      .lineTo(sLeft + sW, ry)
      .lineWidth(0.6)
      .strokeColor(sidebarIsDark ? '#475569' : '#CBD5E1')
      .stroke();
    sY = ry + 6;
    return true;
  };

  if (contactItems.length > 0 && drawSideHeading('Contact')) {
    for (const item of contactItems) {
      if (sY > pageH - 42) break;
      doc.font('Helvetica').fontSize(8.3).fillColor(sidebarInk).text(item, sLeft, sY, { width: sW });
      sY = doc.y + 3;
    }
    sY += 10;
  }

  if (resume.education && resume.education.length > 0 && drawSideHeading('Education')) {
    for (const edu of resume.education) {
      if (sY > pageH - 46) break;
      doc.font('Helvetica-Bold').fontSize(8.4).fillColor(sidebarInk).text(edu.degree, sLeft, sY, { width: sW });
      sY = doc.y + 1;
      if (edu.institution) {
        doc.font('Helvetica').fontSize(8).fillColor(sidebarMuted).text(edu.institution, sLeft, sY, { width: sW });
        sY = doc.y + 1;
      }
      if (edu.graduationYear) {
        doc.font('Helvetica').fontSize(7.6).fillColor(sidebarMuted).text(edu.graduationYear, sLeft, sY, { width: sW });
        sY = doc.y + 5;
      }
    }
    sY += 8;
  }

  if (cleanCore.length > 0 && drawSideHeading('Skills')) {
    for (const sk of cleanCore.slice(0, 10)) {
      if (sY > pageH - 36) break;
      doc.font('Helvetica').fontSize(8.3).fillColor(sidebarInk).text(`• ${sk}`, sLeft, sY, { width: sW });
      sY = doc.y + 2.5;
    }
    sY += 10;
  }

  if (cleanTools.length > 0 && drawSideHeading('Tools & Stack')) {
    doc.font('Helvetica').fontSize(8.2).fillColor(sidebarInk).text(cleanTools.join(' · '), sLeft, sY, {
      width: sW,
      lineGap: 2,
    });
    sY = doc.y + 10;
  }

  if (languages.length > 0 && drawSideHeading('Languages')) {
    for (const l of languages) {
      if (sY > pageH - 36) break;
      doc
        .font('Helvetica')
        .fontSize(8.2)
        .fillColor(sidebarInk)
        .text(`${l.language} — ${l.proficiency}`, sLeft, sY, { width: sW });
      sY = doc.y + 2.5;
    }
    sY += 10;
  }

  if (cleanCerts.length > 0 && drawSideHeading('Certifications')) {
    for (const c of cleanCerts.slice(0, 6)) {
      if (sY > pageH - 36) break;
      doc.font('Helvetica').fontSize(8.1).fillColor(sidebarInk).text(`• ${c}`, sLeft, sY, { width: sW });
      sY = doc.y + 2.5;
    }
  }

  // ---- MAIN COLUMN CONTENT ----
  let mY = bodyTopY + 22;

  const ensureMainSpace = (needed: number) => {
    if (mY + needed > pageH - 38) {
      doc.addPage();
      bodyTopY = 0;
      paintSidebarBg();
      mY = 34;
    }
  };

  // Name header in main column when not using top banner or G2 charcoal sidebar
  if (!hasTopBanner && spec.layout !== 'graphical_charcoal_sidebar') {
    const displayName = spec.uppercaseName
      ? (resume.fullName || 'Candidate Name').toUpperCase()
      : resume.fullName || 'Candidate Name';
    doc.font(fontBold).fontSize(20).fillColor('#0F172A').text(displayName, mainX, mY, { width: mainW });
    mY = doc.y + 2;
    if (resume.headline?.trim()) {
      doc.font(fontBold).fontSize(10.2).fillColor(accent).text(resume.headline.trim(), mainX, mY, {
        width: mainW,
      });
      mY = doc.y + 4;
    }
    doc
      .moveTo(mainX, mY + 2)
      .lineTo(mainX + mainW, mY + 2)
      .lineWidth(1.5)
      .strokeColor(accent)
      .stroke();
    mY += 12;
  }

  const drawMainHeading = (label: string) => {
    ensureMainSpace(32);
    mY += 6;
    doc
      .font('Helvetica-Bold')
      .fontSize(9.2)
      .fillColor(headingHex)
      .text(label.toUpperCase(), mainX, mY, { width: mainW, characterSpacing: 0.9 });
    const ry = doc.y + 2;
    doc
      .moveTo(mainX, ry)
      .lineTo(mainX + mainW, ry)
      .lineWidth(0.9)
      .strokeColor(spec.ruleHex || '#CBD5E1')
      .stroke();
    mY = ry + 6;
  };

  if (resume.professionalSummary?.trim()) {
    drawMainHeading('Profile');
    doc.font(fontRegular).fontSize(9.2).fillColor('#18181B').text(resume.professionalSummary.trim(), mainX, mY, {
      width: mainW,
      lineGap: 2.1,
    });
    mY = doc.y + 6;
  }

  if (resume.experience && resume.experience.length > 0) {
    drawMainHeading('Work Experience');
    for (const exp of resume.experience) {
      ensureMainSpace(44);
      const rowY = mY;
      const dateStr = (exp.dateRange || '').trim();
      const dateW = dateStr ? 95 : 0;
      doc
        .font(fontBold)
        .fontSize(9.8)
        .fillColor('#0F172A')
        .text(exp.title || 'Role', mainX, rowY, { width: mainW - dateW - 6 });
      const afterTitleY = doc.y;
      if (dateStr) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8.2)
          .fillColor(accent)
          .text(dateStr, mainX + mainW - dateW, rowY + 1, { width: dateW, align: 'right' });
      }
      mY = Math.max(afterTitleY, doc.y);
      const companyLoc = [exp.company, exp.location].filter(Boolean).join(' · ');
      if (companyLoc) {
        doc.font(fontRegular).fontSize(8.8).fillColor('#52525B').text(companyLoc, mainX, mY, { width: mainW });
        mY = doc.y + 2;
      }
      for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
        ensureMainSpace(18);
        const by = mY;
        doc.font(fontRegular).fontSize(8.9).fillColor('#18181B').text('•', mainX + 4, by, { lineBreak: false });
        doc.font(fontRegular).fontSize(8.9).fillColor('#18181B').text(b, mainX + 13, by, {
          width: mainW - 13,
          lineGap: 1.7,
        });
        mY = doc.y + 1.5;
      }
      mY += 6;
    }
  }

  if (cleanAdditional.length > 0) {
    drawMainHeading('Projects & Highlights');
    for (const item of cleanAdditional) {
      ensureMainSpace(18);
      const by = mY;
      doc.font(fontRegular).fontSize(8.9).fillColor('#18181B').text('•', mainX + 4, by, { lineBreak: false });
      doc.font(fontRegular).fontSize(8.9).fillColor('#18181B').text(item, mainX + 13, by, {
        width: mainW - 13,
      });
      mY = doc.y + 2;
    }
  }
}

/**
 * Generates visual PDF resume with full fidelity for:
 * - Official Europass (EU 12-star vector flag, europass wordmark, CEFR table, optional photo)
 * - Graphical CV (With Photo & Without Photo banners, sidebars, shaded bars)
 * - ATS CV (Domestic, GCC & International A1–A8 with 2-col competencies & GCC details)
 */
export async function generateResumePdfBuffer(
  resume: TailoredResumeContent,
  template: ExportTemplateId = 'modern_blue'
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const spec = getResumeTemplate(template);
    const isCompact = spec.density === 'compact';
    const isAiry = spec.density === 'airy';
    const isGraphicalTwoCol =
      spec.category === 'Graphical CV' &&
      spec.layout !== 'graphical_hero_nophoto' &&
      spec.layout !== 'graphical_shaded_bars';

    const marginX =
      spec.category === 'Europass CV' || isGraphicalTwoCol
        ? 0
        : isCompact
          ? 40
          : isAiry
            ? 50
            : 44;
    const marginTop =
      spec.category === 'Europass CV' || isGraphicalTwoCol
        ? 0
        : isCompact
          ? 36
          : isAiry
            ? 48
            : 42;
    const marginBottom = spec.category === 'Europass CV' || isGraphicalTwoCol ? 0 : 40;

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: marginTop, bottom: marginBottom, left: marginX, right: marginX },
      info: {
        Title: `${resume.fullName} — Resume`,
        Author: resume.fullName,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // 1. Official Europass CV
    if (spec.category === 'Europass CV') {
      renderOfficialEuropassPdf(doc, resume);
      doc.end();
      return;
    }

    // 2. Graphical Two-Column / Sidebar / Portrait Layouts
    if (isGraphicalTwoCol) {
      renderGraphicalTwoColumnPdf(doc, resume, spec);
      doc.end();
      return;
    }

    // 3. Single-Column ATS CV (A1–A8), Graphical Hero No-Photo (G3), and Graphical Shaded Bars (G4)
    const isSerifBody = spec.fontStyle === 'serif';
    const isSerifName = spec.fontStyle === 'serif' || spec.fontStyle === 'serif_sans';
    const isMonoAccent = spec.fontStyle === 'mono_accent';
    const isCentered = spec.headerAlign === 'center';

    const fontRegular = isSerifBody ? 'Times-Roman' : 'Helvetica';
    const fontBold = isSerifBody ? 'Times-Bold' : 'Helvetica-Bold';
    const fontItalic = isSerifBody ? 'Times-Italic' : 'Helvetica-Oblique';
    const nameFont = isSerifName ? 'Times-Bold' : 'Helvetica-Bold';
    const headingFont = isMonoAccent ? 'Courier-Bold' : fontBold;
    const metaFont = isMonoAccent ? 'Courier' : fontRegular;

    const left = marginX;
    const pageWidth = doc.page.width - marginX * 2;
    const right = left + pageWidth;
    const ink = '#0A0A0A';
    const bodyInk = '#18181B';
    const slate = '#52525B';
    const accent = spec.accentHex;
    const headingHex = spec.headingHex;
    const ruleHex = spec.ruleHex;

    const contactItems = splitContactItems(resume.contactLine);
    const regionalPairs = getRegionalPairs(resume.regionalDetails);
    const languages = getCleanLanguages(resume.regionalDetails);
    const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
    const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
    const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
    const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);

    const ensureSpace = (minHeight: number) => {
      if (doc.y + minHeight > doc.page.height - marginBottom) {
        doc.addPage();
        doc.x = left;
        doc.y = marginTop;
      }
    };

    const drawSectionHeading = (title: string) => {
      ensureSpace(34);
      doc.y += isCompact ? 10 : 13;
      const headingY = doc.y;

      if (spec.sectionStyle === 'tinted_bar' || spec.layout === 'graphical_shaded_bars') {
        const barBg = spec.sectionBgHex || '#E5E7EB';
        const barTextColor = isDarkHex(barBg) ? '#FFFFFF' : headingHex;
        const barH = 18;
        doc.save();
        doc.rect(left, headingY, pageWidth, barH).fill(barBg);
        doc.restore();
        doc
          .font(headingFont)
          .fontSize(9.2)
          .fillColor(barTextColor)
          .text(title.toUpperCase(), left + 8, headingY + 4.5, {
            width: pageWidth - 16,
            characterSpacing: 0.85,
          });
        doc.x = left;
        doc.y = headingY + barH + 6;
        return;
      }

      if (spec.sectionStyle === 'top_hairline') {
        doc
          .moveTo(left, headingY)
          .lineTo(right, headingY)
          .lineWidth(0.75)
          .strokeColor(ruleHex)
          .stroke();
        doc
          .font(headingFont)
          .fontSize(9)
          .fillColor(headingHex)
          .text(title.toUpperCase(), left, headingY + 5, {
            width: pageWidth,
            characterSpacing: 1,
          });
        doc.x = left;
        doc.y += 4;
        return;
      }

      doc
        .font(headingFont)
        .fontSize(9.3)
        .fillColor(headingHex)
        .text(title.toUpperCase(), left, headingY, {
          width: pageWidth,
          characterSpacing: 0.8,
        });
      const ruleY = doc.y + 2;
      doc.save();
      if (spec.sectionStyle === 'dashed_rule') {
        doc.dash(3, { space: 2 });
      }
      doc
        .moveTo(left, ruleY)
        .lineTo(right, ruleY)
        .lineWidth(spec.sectionStyle === 'solid_black' ? 1.0 : 0.8)
        .strokeColor(ruleHex)
        .stroke();
      doc.restore();
      doc.x = left;
      doc.y = ruleY + 6;
    };

    // ---- HEADER RENDERING ----
    const displayName = spec.uppercaseName
      ? (resume.fullName || 'Candidate Name').toUpperCase()
      : resume.fullName || 'Candidate Name';

    const isFullDarkBanner =
      spec.layout === 'ats_banner_photo' || spec.layout === 'graphical_hero_nophoto';

    if (isFullDarkBanner) {
      const bannerBg = spec.bannerBgHex || '#134E4A';
      const bannerInk = isDarkHex(bannerBg) ? '#FFFFFF' : ink;
      const bannerSub = isDarkHex(bannerBg) ? '#E2E8F0' : slate;
      const hasPhoto =
        spec.layout === 'ats_banner_photo' &&
        Boolean(spec.supportsPhoto) &&
        Boolean(decodePhotoDataUrlToBytes(resume.photoDataUrl));
      const bannerH = 92;

      doc.save();
      doc.rect(0, 0, doc.page.width, bannerH).fill(bannerBg);
      doc.restore();

      const photoSize = 62;
      const textW = hasPhoto ? pageWidth - photoSize - 16 : pageWidth;
      if (hasPhoto) {
        drawCandidatePhotoPdf(doc, resume.photoDataUrl, right - photoSize, 15, photoSize, 'circle', '#FFFFFF');
      }
      doc.font(nameFont).fontSize(19.5).fillColor(bannerInk).text(displayName, left, 18, { width: textW });
      if (resume.headline?.trim()) {
        doc
          .font(fontRegular)
          .fontSize(10.2)
          .fillColor(bannerSub)
          .text(resume.headline.trim(), left, doc.y + 2, { width: textW });
      }
      if (contactItems.length > 0) {
        doc
          .font(metaFont)
          .fontSize(8.4)
          .fillColor(bannerSub)
          .text(contactItems.join('  |  '), left, doc.y + 6, { width: textW });
      }
      doc.x = left;
      doc.y = bannerH + 10;
    } else {
      const nameColor =
        spec.id === 'navy_corporate' || spec.id === 'slate_executive' || spec.id === 'ats_a4_teal_serif'
          ? accent
          : ink;
      const align = isCentered ? 'center' : 'left';
      const gccLine = spec.showGccDetails
        ? regionalPairs
            .filter((p) => ['Visa Status', 'Driving Licence', 'Availability'].includes(p.label))
            .map((p) => `${p.label}: ${p.value}`)
            .join('  ·  ')
        : '';

      if (spec.headerStyle === 'tinted_band') {
        const bg = spec.headerBgHex || '#F4F4F5';
        const headerStartY = doc.y;
        doc.save();
        doc.rect(left - 8, headerStartY - 8, pageWidth + 16, 68).fill(bg);
        doc.restore();
      }

      doc.font(nameFont).fontSize(20).fillColor(nameColor).text(displayName, left, doc.y, {
        width: pageWidth,
        align,
      });
      if (resume.headline?.trim()) {
        doc.y += 2;
        doc.font(fontBold).fontSize(10.3).fillColor(accent === '#0A0A0A' ? slate : accent).text(resume.headline.trim(), left, doc.y, {
          width: pageWidth,
          align,
        });
      }
      if (resume.contactLine?.trim()) {
        doc.y += 3;
        doc.font(metaFont).fontSize(8.7).fillColor(slate).text(resume.contactLine.trim(), left, doc.y, {
          width: pageWidth,
          align,
        });
      }
      if (gccLine) {
        doc.y += 2;
        doc.font(fontRegular).fontSize(8.4).fillColor('#3F3F46').text(gccLine, left, doc.y, {
          width: pageWidth,
          align,
        });
      }

      const ruleY = doc.y + 7;
      doc
        .moveTo(left, ruleY)
        .lineTo(right, ruleY)
        .lineWidth(spec.headerStyle === 'minimal_rule' ? 0.75 : 1.4)
        .strokeColor(spec.headerStyle === 'minimal_rule' ? ruleHex : accent)
        .stroke();
      if (spec.headerStyle === 'double_rule') {
        doc
          .moveTo(left, ruleY + 2.5)
          .lineTo(right, ruleY + 2.5)
          .lineWidth(0.6)
          .strokeColor(ruleHex)
          .stroke();
      }
      doc.x = left;
      doc.y = ruleY + 6;
    }

    // ---- BODY SECTIONS ----
    if (resume.professionalSummary?.trim()) {
      drawSectionHeading('Professional Summary');
      doc
        .font(fontRegular)
        .fontSize(9.4)
        .fillColor(bodyInk)
        .text(resume.professionalSummary.trim(), left, doc.y, { width: pageWidth, lineGap: 2.2 });
      doc.x = left;
    }

    // Core Competencies & Technical Skills (2-Column or 3-Column Grid for A1–A8 / G4)
    if (cleanCore.length > 0 || cleanTools.length > 0) {
      drawSectionHeading('Core Competencies & Technical Skills');
      const cols = spec.layout === 'graphical_shaded_bars' ? 3 : spec.twoColSkills ? 2 : 1;
      const itemsToGrid = spec.layout === 'graphical_shaded_bars' ? [...cleanCore, ...cleanTools] : cleanCore;

      if (cols > 1 && itemsToGrid.length >= cols) {
        const colW = pageWidth / cols;
        const rows = Math.ceil(itemsToGrid.length / cols);
        for (let r = 0; r < rows; r += 1) {
          ensureSpace(16);
          const ry = doc.y;
          let maxRowBottom = ry;
          for (let c = 0; c < cols; c += 1) {
            const val = itemsToGrid[r * cols + c];
            if (!val) continue;
            doc
              .font(fontRegular)
              .fontSize(9.1)
              .fillColor(bodyInk)
              .text(`•  ${val}`, left + c * colW, ry, { width: colW - 8 });
            if (doc.y > maxRowBottom) maxRowBottom = doc.y;
          }
          doc.y = maxRowBottom + 2;
        }
        if (spec.layout !== 'graphical_shaded_bars' && cleanTools.length > 0) {
          doc.y += 3;
          doc
            .font(fontBold)
            .fontSize(9.1)
            .fillColor(ink)
            .text('Technical & Tools: ', left, doc.y, { continued: true, width: pageWidth });
          doc.font(fontRegular).fillColor(bodyInk).text(cleanTools.join(' · '), { lineGap: 2 });
        }
        doc.x = left;
      } else {
        if (cleanCore.length > 0) {
          doc.font(fontBold).fontSize(9.2).fillColor(ink).text('Core Skills: ', left, doc.y, {
            continued: true,
            width: pageWidth,
          });
          doc.font(fontRegular).fillColor(bodyInk).text(cleanCore.join(' · '));
          doc.x = left;
          doc.y += 2;
        }
        if (cleanTools.length > 0) {
          doc.font(fontBold).fontSize(9.2).fillColor(ink).text('Tools & Domain: ', left, doc.y, {
            continued: true,
            width: pageWidth,
          });
          doc.font(fontRegular).fillColor(bodyInk).text(cleanTools.join(' · '));
          doc.x = left;
        }
      }
    }

    // Work Experience
    if (resume.experience && resume.experience.length > 0) {
      drawSectionHeading('Professional Experience');
      resume.experience.forEach((exp, idx) => {
        ensureSpace(46);
        if (idx > 0) doc.y += isCompact ? 6 : 8;
        const rowY = doc.y;
        const dateStr = (exp.dateRange || '').trim();
        const dateW = dateStr ? 120 : 0;
        doc
          .font(fontBold)
          .fontSize(10.1)
          .fillColor(ink)
          .text(exp.title || 'Role Title', left, rowY, { width: pageWidth - dateW - 6 });
        const afterTitleY = doc.y;
        if (dateStr) {
          doc.font(metaFont).fontSize(8.7).fillColor(slate).text(dateStr, right - dateW, rowY + 1, {
            width: dateW,
            align: 'right',
          });
        }
        doc.y = Math.max(afterTitleY, doc.y);

        const compLoc = [exp.company, exp.location].filter(Boolean).join(' · ');
        if (compLoc) {
          doc
            .font(spec.italicCompany ? fontItalic : fontRegular)
            .fontSize(9.1)
            .fillColor(slate)
            .text(compLoc, left, doc.y, { width: pageWidth });
        }
        doc.y += 2;

        for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
          ensureSpace(18);
          const by = doc.y;
          doc.font(fontRegular).fontSize(9.2).fillColor(bodyInk).text('•', left + 6, by, { lineBreak: false });
          doc.font(fontRegular).fontSize(9.2).fillColor(bodyInk).text(b, left + 16, by, {
            width: pageWidth - 16,
            lineGap: 1.8,
          });
          doc.y += 1.5;
        }
        doc.x = left;
      });
    }

    // Education
    if (resume.education && resume.education.length > 0) {
      drawSectionHeading('Education');
      resume.education.forEach((edu, idx) => {
        ensureSpace(26);
        if (idx > 0) doc.y += 4;
        const rowY = doc.y;
        const yr = (edu.graduationYear || '').trim();
        const yrW = yr ? 70 : 0;
        const degLine = [edu.degree, edu.institution].filter(Boolean).join(' — ');
        doc.font(fontBold).fontSize(9.5).fillColor(ink).text(degLine, left, rowY, {
          width: pageWidth - yrW - 6,
        });
        const afterY = doc.y;
        if (yr) {
          doc.font(metaFont).fontSize(8.6).fillColor(slate).text(yr, right - yrW, rowY, {
            width: yrW,
            align: 'right',
          });
        }
        doc.y = Math.max(afterY, doc.y);
        if (edu.details?.trim()) {
          doc.font(fontRegular).fontSize(8.7).fillColor(slate).text(edu.details.trim(), left, doc.y, {
            width: pageWidth,
          });
        }
        doc.x = left;
      });
    }

    // Certifications
    if (cleanCerts.length > 0) {
      drawSectionHeading('Certifications');
      doc
        .font(fontRegular)
        .fontSize(9.2)
        .fillColor(bodyInk)
        .text(cleanCerts.join(' · '), left, doc.y, { width: pageWidth, lineGap: 2 });
      doc.x = left;
    }

    // Additional Experience
    if (cleanAdditional.length > 0) {
      drawSectionHeading('Additional Experience');
      for (const item of cleanAdditional) {
        ensureSpace(18);
        const by = doc.y;
        doc.font(fontRegular).fontSize(9.2).fillColor(bodyInk).text('•', left + 6, by, { lineBreak: false });
        doc.font(fontRegular).fontSize(9.2).fillColor(bodyInk).text(item, left + 16, by, {
          width: pageWidth - 16,
        });
        doc.y += 1.5;
      }
      doc.x = left;
    }

    // Languages & GCC / Regional Additional Details
    if (languages.length > 0 || (spec.showGccDetails && regionalPairs.length > 0)) {
      drawSectionHeading('Languages & Additional Details');
      if (languages.length > 0) {
        doc.font(fontBold).fontSize(9.1).fillColor(ink).text('Languages: ', left, doc.y, {
          continued: true,
          width: pageWidth,
        });
        doc
          .font(fontRegular)
          .fillColor(bodyInk)
          .text(languages.map((l) => `${l.language} (${l.proficiency})`).join(' · '));
        doc.x = left;
        doc.y += 2;
      }
      if (spec.showGccDetails && regionalPairs.length > 0) {
        doc
          .font(fontRegular)
          .fontSize(9)
          .fillColor(bodyInk)
          .text(regionalPairs.map((p) => `${p.label}: ${p.value}`).join('  ·  '), left, doc.y, {
            width: pageWidth,
            lineGap: 2,
          });
      }
    }

    doc.end();
  });
}

// ============================================================================
// DOCX GENERATOR — Official Europass (EU Flag PNG + CEFR Table), Graphical
// Sidebars/Banners (with Embedded Photo), and Clean ATS Layouts
// ============================================================================
const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
} as const;

function buildDocxPhotoRun(
  photoDataUrl: string | null | undefined,
  widthPx = 76,
  heightPx = 76
): ImageRun | null {
  const decoded = decodePhotoDataUrlToBytes(photoDataUrl);
  if (!decoded || decoded.mime === 'webp') return null;
  try {
    return new ImageRun({
      data: Buffer.from(decoded.bytes),
      transformation: { width: widthPx, height: heightPx },
      type: decoded.mime === 'png' ? 'png' : 'jpg',
    });
  } catch {
    return null;
  }
}

export async function generateResumeDocxBuffer(
  resume: TailoredResumeContent,
  template: ExportTemplateId = 'modern_blue'
): Promise<Buffer> {
  const spec = getResumeTemplate(template);
  const isSerifBody = spec.fontStyle === 'serif';
  const isSerifName = spec.fontStyle === 'serif' || spec.fontStyle === 'serif_sans';
  const isMonoAccent = spec.fontStyle === 'mono_accent';
  const isCompact = spec.density === 'compact';

  const font = isSerifBody ? 'Georgia' : 'Calibri';
  const nameFont = isSerifName ? 'Georgia' : 'Calibri';
  const headingFont = isMonoAccent ? 'Consolas' : font;
  const metaFont = isMonoAccent ? 'Consolas' : font;

  const ink = '0A0A0A';
  const bodyInk = '18181B';
  const slate = '52525B';
  const accent = stripHash(spec.accentHex, '4D70EB');
  const headingColor = stripHash(spec.headingHex, accent);
  const ruleColor = stripHash(spec.ruleHex, 'CBD5E1');
  const rightTabPos = 10186;

  const contactItems = splitContactItems(resume.contactLine);
  const regionalPairs = getRegionalPairs(resume.regionalDetails);
  const languages = getCleanLanguages(resume.regionalDetails);
  const cleanCore = (resume.coreCompetencies || []).map((s) => s.trim()).filter(Boolean);
  const cleanTools = (resume.toolsAndTechnical || []).map((s) => s.trim()).filter(Boolean);
  const cleanCerts = (resume.certifications || []).map((c) => c.trim()).filter(Boolean);
  const cleanAdditional = (resume.additionalExperience || []).map((a) => a.trim()).filter(Boolean);

  // ---- 1. OFFICIAL EUROPASS DOCX (WITH EMBEDDED EU 12-STAR FLAG PNG + CEFR TABLE) ----
  if (spec.category === 'Europass CV') {
    const euBlue = '003399';
    const euFlagImg = new ImageRun({
      data: getEuFlagPngBuffer(),
      transformation: { width: 45, height: 30 },
      type: 'png',
    });
    const photoRun = resume.showEuropassPhoto ? buildDocxPhotoRun(resume.photoDataUrl, 74, 74) : null;

    const metaLine = [
      ...regionalPairs.map((p) => `${p.label}: ${p.value}`),
      ...contactItems,
    ].join('  ·  ');

    const headerCells: TableCell[] = [];
    if (photoRun) {
      headerCells.push(
        new TableCell({
          width: { size: 16, type: WidthType.PERCENTAGE },
          borders: NO_BORDERS,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3F6FB' },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 140, bottom: 140, left: 160, right: 80 },
          children: [new Paragraph({ children: [photoRun] })],
        })
      );
    }

    headerCells.push(
      new TableCell({
        width: { size: photoRun ? 56 : 72, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3F6FB' },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 160, bottom: 160, left: photoRun ? 80 : 180, right: 120 },
        children: [
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'CURRICULUM VITAE', bold: true, size: 16, color: '475569', font: 'Calibri' }),
            ],
          }),
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: resume.fullName || 'Candidate Name',
                bold: true,
                size: 36,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
          ...(resume.headline?.trim()
            ? [
                new Paragraph({
                  spacing: { after: 50 },
                  children: [
                    new TextRun({
                      text: resume.headline.trim(),
                      bold: true,
                      size: 22,
                      color: euBlue,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ]
            : []),
          ...(metaLine
            ? [
                new Paragraph({
                  children: [new TextRun({ text: metaLine, size: 17, color: '334155', font: 'Calibri' })],
                }),
              ]
            : []),
        ],
      })
    );

    headerCells.push(
      new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3F6FB' },
        verticalAlign: VerticalAlign.TOP,
        margins: { top: 160, bottom: 140, left: 80, right: 180 },
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              euFlagImg,
              new TextRun({ text: '  europass', bold: true, size: 28, color: euBlue, font: 'Calibri' }),
            ],
          }),
        ],
      })
    );

    const euChildren: Array<Paragraph | Table> = [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({ children: headerCells })],
      }),
    ];

    const euHeading = (title: string) =>
      new Paragraph({
        spacing: { before: 220, after: 80 },
        keepNext: true,
        border: { bottom: { color: euBlue, space: 3, style: BorderStyle.SINGLE, size: 8 } },
        children: [
          new TextRun({ text: '●  ', bold: true, size: 18, color: euBlue, font: 'Calibri' }),
          new TextRun({ text: title.toUpperCase(), bold: true, size: 20, color: euBlue, font: 'Calibri' }),
        ],
      });

    if (resume.professionalSummary?.trim()) {
      euChildren.push(
        euHeading('About Me'),
        new Paragraph({
          spacing: { after: 80, line: 260 },
          children: [new TextRun({ text: resume.professionalSummary.trim(), size: 20, color: bodyInk, font: 'Calibri' })],
        })
      );
    }

    if (resume.experience && resume.experience.length > 0) {
      euChildren.push(euHeading('Work Experience'));
      for (const exp of resume.experience) {
        euChildren.push(
          new Paragraph({
            spacing: { before: 100, after: 20 },
            tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
            children: [
              new TextRun({ text: exp.title || 'Position', bold: true, size: 21, color: '0F172A', font: 'Calibri' }),
              ...(exp.company
                ? [new TextRun({ text: ` — ${exp.company}`, size: 20, color: '334155', font: 'Calibri' })]
                : []),
              ...(exp.dateRange
                ? [new TextRun({ text: `\t${exp.dateRange}`, bold: true, size: 18, color: euBlue, font: 'Calibri' })]
                : []),
            ],
          })
        );
        if (exp.location?.trim()) {
          euChildren.push(
            new Paragraph({
              spacing: { after: 30 },
              children: [new TextRun({ text: exp.location.trim(), size: 18, color: slate, font: 'Calibri' })],
            })
          );
        }
        for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
          euChildren.push(
            new Paragraph({
              spacing: { after: 30, line: 248 },
              indent: { left: 300, hanging: 180 },
              children: [new TextRun({ text: `•\t${b}`, size: 19, color: bodyInk, font: 'Calibri' })],
            })
          );
        }
      }
    }

    if (resume.education && resume.education.length > 0) {
      euChildren.push(euHeading('Education and Training'));
      for (const edu of resume.education) {
        euChildren.push(
          new Paragraph({
            spacing: { before: 70, after: 30 },
            tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
            children: [
              new TextRun({ text: edu.degree || 'Qualification', bold: true, size: 20, color: '0F172A', font: 'Calibri' }),
              ...(edu.institution
                ? [new TextRun({ text: ` — ${edu.institution}`, size: 19, color: '334155', font: 'Calibri' })]
                : []),
              ...(edu.graduationYear
                ? [new TextRun({ text: `\t${edu.graduationYear}`, bold: true, size: 18, color: euBlue, font: 'Calibri' })]
                : []),
            ],
          })
        );
      }
    }

    if (cleanCore.length > 0 || cleanTools.length > 0) {
      euChildren.push(euHeading('Digital Skills & Competencies'));
      if (cleanCore.length > 0) {
        euChildren.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Core Competencies: ', bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
              new TextRun({ text: cleanCore.join(' | '), size: 19, color: bodyInk, font: 'Calibri' }),
            ],
          })
        );
      }
      if (cleanTools.length > 0) {
        euChildren.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Digital & Technical Tools: ', bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
              new TextRun({ text: cleanTools.join(' | '), size: 19, color: bodyInk, font: 'Calibri' }),
            ],
          })
        );
      }
    }

    if (languages.length > 0) {
      euChildren.push(euHeading('Language Skills'));
      const cellBorder = {
        top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      };
      const cefrRows: TableRow[] = [
        new TableRow({
          children: ['Language', 'Listening', 'Reading', 'Speaking', 'Writing'].map((hdr, idx) =>
            new TableCell({
              borders: cellBorder,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EFF4FC' },
              margins: { top: 60, bottom: 60, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: idx === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
                  children: [new TextRun({ text: hdr, bold: true, size: 17, color: euBlue, font: 'Calibri' })],
                }),
              ],
            })
          ),
        }),
        ...languages.map((l) => {
          const lvl = l.cefrLevel && l.cefrLevel !== 'Native' ? l.cefrLevel : 'C2';
          return new TableRow({
            children: [
              `${l.language}${l.proficiency ? ` (${l.proficiency})` : ''}`,
              lvl,
              lvl,
              lvl,
              lvl,
            ].map((val, idx) =>
              new TableCell({
                borders: cellBorder,
                margins: { top: 55, bottom: 55, left: 80, right: 80 },
                children: [
                  new Paragraph({
                    alignment: idx === 0 ? AlignmentType.LEFT : AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: val,
                        bold: idx === 0,
                        size: 17,
                        color: '0F172A',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              })
            ),
          });
        }),
      ];
      euChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: cefrRows,
        })
      );
    }

    if (cleanCerts.length > 0 || cleanAdditional.length > 0) {
      euChildren.push(euHeading('Certifications & Additional Information'));
      if (cleanCerts.length > 0) {
        euChildren.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Certifications: ', bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
              new TextRun({ text: cleanCerts.join(' · '), size: 19, color: bodyInk, font: 'Calibri' }),
            ],
          })
        );
      }
      for (const item of cleanAdditional) {
        euChildren.push(
          new Paragraph({
            spacing: { after: 30 },
            indent: { left: 300, hanging: 180 },
            children: [new TextRun({ text: `•\t${item}`, size: 19, color: bodyInk, font: 'Calibri' })],
          })
        );
      }
    }

    const euDoc = new Document({
      sections: [
        {
          properties: {
            page: { margin: { top: 560, right: 760, bottom: 680, left: 760 } },
          },
          children: euChildren,
        },
      ],
    });
    return Buffer.from(await Packer.toBuffer(euDoc));
  }

  // ---- 2. GRAPHICAL TWO-COLUMN DOCX (SIDEBARS / PORTRAITS / BANNERS) ----
  const isGraphicalTwoCol =
    spec.category === 'Graphical CV' &&
    spec.layout !== 'graphical_hero_nophoto' &&
    spec.layout !== 'graphical_shaded_bars';

  if (isGraphicalTwoCol) {
    const sidebarBg = stripHash(spec.sidebarBgHex, '1E293B');
    const sidebarIsDark = isDarkHex(spec.sidebarBgHex || '#1E293B');
    const sideText = sidebarIsDark ? 'FFFFFF' : '18181B';
    const sideMuted = sidebarIsDark ? 'CBD5E1' : '52525B';
    const photoRun = spec.supportsPhoto ? buildDocxPhotoRun(resume.photoDataUrl, 82, 82) : null;
    const isRight =
      spec.layout === 'graphical_sidebar_right' ||
      spec.layout === 'graphical_split_portrait' ||
      spec.layout === 'graphical_banner_split';

    const sideParagraphs: Paragraph[] = [];
    if (photoRun) {
      sideParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 140 },
          children: [photoRun],
        })
      );
    }

    const pushSideTitle = (label: string) => {
      sideParagraphs.push(
        new Paragraph({
          spacing: { before: 140, after: 50 },
          border: {
            bottom: { color: sidebarIsDark ? '475569' : 'CBD5E1', space: 2, style: BorderStyle.SINGLE, size: 4 },
          },
          children: [new TextRun({ text: label.toUpperCase(), bold: true, size: 17, color: sideMuted, font })],
        })
      );
    };

    if (contactItems.length > 0) {
      pushSideTitle('Contact');
      for (const item of contactItems) {
        sideParagraphs.push(
          new Paragraph({
            spacing: { after: 35 },
            children: [new TextRun({ text: item, size: 17, color: sideText, font })],
          })
        );
      }
    }

    if (resume.education && resume.education.length > 0) {
      pushSideTitle('Education');
      for (const edu of resume.education) {
        sideParagraphs.push(
          new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: edu.degree, bold: true, size: 17, color: sideText, font })],
          })
        );
        if (edu.institution || edu.graduationYear) {
          sideParagraphs.push(
            new Paragraph({
              spacing: { after: 55 },
              children: [
                new TextRun({
                  text: [edu.institution, edu.graduationYear].filter(Boolean).join(' · '),
                  size: 16,
                  color: sideMuted,
                  font,
                }),
              ],
            })
          );
        }
      }
    }

    if (cleanCore.length > 0) {
      pushSideTitle('Skills');
      for (const sk of cleanCore.slice(0, 10)) {
        sideParagraphs.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [new TextRun({ text: `• ${sk}`, size: 17, color: sideText, font })],
          })
        );
      }
    }

    if (cleanTools.length > 0) {
      pushSideTitle('Tools & Stack');
      sideParagraphs.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [new TextRun({ text: cleanTools.join(' · '), size: 17, color: sideText, font })],
        })
      );
    }

    if (languages.length > 0) {
      pushSideTitle('Languages');
      for (const l of languages) {
        sideParagraphs.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [new TextRun({ text: `${l.language} — ${l.proficiency}`, size: 17, color: sideText, font })],
          })
        );
      }
    }

    if (cleanCerts.length > 0) {
      pushSideTitle('Certifications');
      for (const c of cleanCerts) {
        sideParagraphs.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [new TextRun({ text: `• ${c}`, size: 17, color: sideText, font })],
          })
        );
      }
    }

    const mainParagraphs: Paragraph[] = [
      new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: spec.uppercaseName
              ? (resume.fullName || 'Candidate Name').toUpperCase()
              : resume.fullName || 'Candidate Name',
            bold: true,
            size: 36,
            color: '0F172A',
            font: nameFont,
          }),
        ],
      }),
    ];

    if (resume.headline?.trim()) {
      mainParagraphs.push(
        new Paragraph({
          spacing: { after: 120 },
          border: { bottom: { color: accent, space: 6, style: BorderStyle.SINGLE, size: 10 } },
          children: [new TextRun({ text: resume.headline.trim(), bold: true, size: 21, color: accent, font })],
        })
      );
    }

    const pushMainHeading = (title: string) => {
      mainParagraphs.push(
        new Paragraph({
          spacing: { before: 180, after: 70 },
          keepNext: true,
          border: { bottom: { color: ruleColor, space: 3, style: BorderStyle.SINGLE, size: 6 } },
          children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 19, color: headingColor, font: headingFont })],
        })
      );
    };

    if (resume.professionalSummary?.trim()) {
      pushMainHeading('Profile');
      mainParagraphs.push(
        new Paragraph({
          spacing: { after: 80, line: 256 },
          children: [new TextRun({ text: resume.professionalSummary.trim(), size: 19, color: bodyInk, font })],
        })
      );
    }

    if (resume.experience && resume.experience.length > 0) {
      pushMainHeading('Work Experience');
      for (const exp of resume.experience) {
        mainParagraphs.push(
          new Paragraph({
            spacing: { before: 90, after: 20 },
            children: [
              new TextRun({ text: exp.title || 'Role', bold: true, size: 20, color: ink, font }),
              ...(exp.dateRange
                ? [new TextRun({ text: `   (${exp.dateRange})`, bold: true, size: 17, color: accent, font: metaFont })]
                : []),
            ],
          })
        );
        const comp = [exp.company, exp.location].filter(Boolean).join(' · ');
        if (comp) {
          mainParagraphs.push(
            new Paragraph({
              spacing: { after: 35 },
              children: [new TextRun({ text: comp, size: 18, color: slate, font })],
            })
          );
        }
        for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
          mainParagraphs.push(
            new Paragraph({
              spacing: { after: 30, line: 244 },
              indent: { left: 260, hanging: 160 },
              children: [new TextRun({ text: `•\t${b}`, size: 18, color: bodyInk, font })],
            })
          );
        }
      }
    }

    if (cleanAdditional.length > 0) {
      pushMainHeading('Projects & Highlights');
      for (const item of cleanAdditional) {
        mainParagraphs.push(
          new Paragraph({
            spacing: { after: 30 },
            indent: { left: 260, hanging: 160 },
            children: [new TextRun({ text: `•\t${item}`, size: 18, color: bodyInk, font })],
          })
        );
      }
    }

    const sideCell = new TableCell({
      width: { size: 32, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: sidebarBg },
      margins: { top: 240, bottom: 240, left: 200, right: 200 },
      children: sideParagraphs,
    });

    const mainCell = new TableCell({
      width: { size: 68, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      margins: { top: 240, bottom: 240, left: 240, right: 200 },
      children: mainParagraphs,
    });

    const graphDoc = new Document({
      sections: [
        {
          properties: {
            page: { margin: { top: 320, right: 320, bottom: 320, left: 320 } },
          },
          children: [
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [new TableRow({ children: isRight ? [mainCell, sideCell] : [sideCell, mainCell] })],
            }),
          ],
        },
      ],
    });
    return Buffer.from(await Packer.toBuffer(graphDoc));
  }

  // ---- 3. SINGLE-COLUMN ATS CV (A1–A8) + GRAPHICAL HERO NO-PHOTO (G3) + SHADED BARS (G4) ----
  const sectionBefore = isCompact ? 150 : 200;
  const children: Array<Paragraph | Table> = [];

  const sectionHeading = (label: string) => {
    if (spec.sectionStyle === 'tinted_bar' || spec.layout === 'graphical_shaded_bars') {
      const barBg = spec.sectionBgHex || '#E5E7EB';
      const barTextColor = isDarkHex(barBg) ? 'FFFFFF' : headingColor;
      return new Paragraph({
        spacing: { before: sectionBefore, after: 80 },
        keepNext: true,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: stripHash(barBg, 'E5E7EB') },
        children: [
          new TextRun({
            text: `  ${label.toUpperCase()}`,
            bold: true,
            size: 19,
            color: barTextColor,
            font: headingFont,
          }),
        ],
      });
    }
    return new Paragraph({
      spacing: { before: sectionBefore, after: 80 },
      keepNext: true,
      border: {
        bottom: {
          color: ruleColor,
          space: 4,
          style: spec.sectionStyle === 'dashed_rule' ? BorderStyle.DASHED : BorderStyle.SINGLE,
          size: 6,
        },
      },
      children: [
        new TextRun({ text: label.toUpperCase(), bold: true, size: 19, color: headingColor, font: headingFont }),
      ],
    });
  };

  const displayName = spec.uppercaseName
    ? (resume.fullName || 'Candidate Name').toUpperCase()
    : resume.fullName || 'Candidate Name';

  const isBannerHeader = spec.layout === 'ats_banner_photo' || spec.layout === 'graphical_hero_nophoto';
  if (isBannerHeader) {
    const bannerBg = stripHash(spec.bannerBgHex, '134E4A');
    const bannerDark = isDarkHex(spec.bannerBgHex || '#134E4A');
    const bannerInk = bannerDark ? 'FFFFFF' : ink;
    const bannerSub = bannerDark ? 'E2E8F0' : slate;
    const photoRun =
      spec.layout === 'ats_banner_photo' && spec.supportsPhoto
        ? buildDocxPhotoRun(resume.photoDataUrl, 68, 68)
        : null;

    const cells: TableCell[] = [
      new TableCell({
        width: { size: photoRun ? 80 : 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: bannerBg },
        margins: { top: 200, bottom: 200, left: 220, right: 180 },
        children: [
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: displayName, bold: true, size: 36, color: bannerInk, font: nameFont })],
          }),
          ...(resume.headline?.trim()
            ? [
                new Paragraph({
                  spacing: { after: 50 },
                  children: [new TextRun({ text: resume.headline.trim(), size: 21, color: bannerSub, font })],
                }),
              ]
            : []),
          ...(contactItems.length > 0
            ? [
                new Paragraph({
                  children: [new TextRun({ text: contactItems.join('  |  '), size: 17, color: bannerSub, font: metaFont })],
                }),
              ]
            : []),
        ],
      }),
    ];
    if (photoRun) {
      cells.push(
        new TableCell({
          width: { size: 20, type: WidthType.PERCENTAGE },
          borders: NO_BORDERS,
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: bannerBg },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 140, bottom: 140, left: 80, right: 180 },
          children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [photoRun] })],
        })
      );
    }
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({ children: cells })],
      })
    );
  } else {
    const align = spec.headerAlign === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT;
    children.push(
      new Paragraph({
        alignment: align,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: displayName,
            bold: true,
            size: 38,
            color: spec.id === 'navy_corporate' || spec.id === 'slate_executive' ? accent : ink,
            font: nameFont,
          }),
        ],
      })
    );
    if (resume.headline?.trim()) {
      children.push(
        new Paragraph({
          alignment: align,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: resume.headline.trim(),
              bold: true,
              size: 21,
              color: accent === '0A0A0A' ? slate : accent,
              font,
            }),
          ],
        })
      );
    }
    if (resume.contactLine?.trim()) {
      children.push(
        new Paragraph({
          alignment: align,
          spacing: { after: 120 },
          border: {
            bottom: {
              color: spec.headerStyle === 'minimal_rule' ? ruleColor : accent,
              space: 6,
              style: spec.headerStyle === 'double_rule' ? BorderStyle.DOUBLE : BorderStyle.SINGLE,
              size: 8,
            },
          },
          children: [new TextRun({ text: resume.contactLine.trim(), size: 18, color: slate, font: metaFont })],
        })
      );
    }
  }

  if (resume.professionalSummary?.trim()) {
    children.push(
      sectionHeading('Professional Summary'),
      new Paragraph({
        spacing: { after: 80, line: 260 },
        children: [new TextRun({ text: resume.professionalSummary.trim(), size: 20, color: bodyInk, font })],
      })
    );
  }

  if (cleanCore.length > 0 || cleanTools.length > 0) {
    children.push(sectionHeading('Core Competencies & Technical Skills'));
    if (spec.twoColSkills && cleanCore.length >= 4) {
      const half = Math.ceil(cleanCore.length / 2);
      const leftCol = cleanCore.slice(0, half);
      const rightCol = cleanCore.slice(half);
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [leftCol, rightCol].map(
                (colItems) =>
                  new TableCell({
                    width: { size: 50, type: WidthType.PERCENTAGE },
                    borders: NO_BORDERS,
                    children: colItems.map(
                      (s) =>
                        new Paragraph({
                          spacing: { after: 30 },
                          children: [new TextRun({ text: `•  ${s}`, size: 19, color: bodyInk, font })],
                        })
                    ),
                  })
              ),
            }),
          ],
        })
      );
      if (cleanTools.length > 0) {
        children.push(
          new Paragraph({
            spacing: { before: 60, after: 40 },
            children: [
              new TextRun({ text: 'Technical & Tools: ', bold: true, size: 19, color: ink, font }),
              new TextRun({ text: cleanTools.join(' · '), size: 19, color: bodyInk, font }),
            ],
          })
        );
      }
    } else {
      if (cleanCore.length > 0) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Core Skills: ', bold: true, size: 19, color: ink, font }),
              new TextRun({ text: cleanCore.join(' · '), size: 19, color: bodyInk, font }),
            ],
          })
        );
      }
      if (cleanTools.length > 0) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Tools & Domain: ', bold: true, size: 19, color: ink, font }),
              new TextRun({ text: cleanTools.join(' · '), size: 19, color: bodyInk, font }),
            ],
          })
        );
      }
    }
  }

  if (resume.experience && resume.experience.length > 0) {
    children.push(sectionHeading('Professional Experience'));
    for (const exp of resume.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 110, after: 20 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
          children: [
            new TextRun({ text: exp.title || 'Role Title', bold: true, size: 21, color: ink, font }),
            ...(exp.dateRange
              ? [new TextRun({ text: `\t${exp.dateRange}`, size: 18, color: slate, font: metaFont })]
              : []),
          ],
        })
      );
      const compLoc = [exp.company, exp.location].filter(Boolean).join(' · ');
      if (compLoc) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: compLoc, italics: Boolean(spec.italicCompany), size: 19, color: slate, font })],
          })
        );
      }
      for (const b of (exp.bullets || []).map((x) => x.trim()).filter(Boolean)) {
        children.push(
          new Paragraph({
            spacing: { after: 35, line: 250 },
            indent: { left: 300, hanging: 180 },
            children: [new TextRun({ text: `•\t${b}`, size: 19, color: bodyInk, font })],
          })
        );
      }
    }
  }

  if (resume.education && resume.education.length > 0) {
    children.push(sectionHeading('Education'));
    for (const edu of resume.education) {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 35 },
          tabStops: [{ type: TabStopType.RIGHT, position: rightTabPos }],
          children: [
            new TextRun({ text: edu.degree || 'Degree', bold: true, size: 20, color: ink, font }),
            ...(edu.institution
              ? [new TextRun({ text: ` — ${edu.institution}`, size: 19, color: slate, font })]
              : []),
            ...(edu.graduationYear
              ? [new TextRun({ text: `\t${edu.graduationYear}`, size: 18, color: slate, font: metaFont })]
              : []),
          ],
        })
      );
    }
  }

  if (cleanCerts.length > 0) {
    children.push(
      sectionHeading('Certifications'),
      new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: cleanCerts.join(' · '), size: 19, color: bodyInk, font })],
      })
    );
  }

  if (cleanAdditional.length > 0) {
    children.push(sectionHeading('Additional Experience'));
    for (const item of cleanAdditional) {
      children.push(
        new Paragraph({
          spacing: { after: 30 },
          indent: { left: 300, hanging: 180 },
          children: [new TextRun({ text: `•\t${item}`, size: 19, color: bodyInk, font })],
        })
      );
    }
  }

  if (languages.length > 0 || (spec.showGccDetails && regionalPairs.length > 0)) {
    children.push(sectionHeading('Languages & Additional Details'));
    if (languages.length > 0) {
      children.push(
        new Paragraph({
          spacing: { after: 35 },
          children: [
            new TextRun({ text: 'Languages: ', bold: true, size: 19, color: ink, font }),
            new TextRun({
              text: languages.map((l) => `${l.language} (${l.proficiency})`).join(' · '),
              size: 19,
              color: bodyInk,
              font,
            }),
          ],
        })
      );
    }
    if (spec.showGccDetails && regionalPairs.length > 0) {
      children.push(
        new Paragraph({
          spacing: { after: 35 },
          children: [
            new TextRun({
              text: regionalPairs.map((p) => `${p.label}: ${p.value}`).join('  ·  '),
              size: 18,
              color: bodyInk,
              font,
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 720, right: 860, bottom: 720, left: 860 } },
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

// ============================================================================
// COVER LETTER PDF & DOCX GENERATORS (Preserved Intact)
// ============================================================================
export async function generateCoverLetterPdfBuffer(
  profile: MasterProfileData,
  letter: Pick<CoverLetterRecord, 'subject' | 'salutation' | 'paragraphs' | 'signOff'>
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 54, left: 56, right: 56 },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Candidate';
    const contactLine = [profile.location, profile.email, profile.phone, profile.linkedinUrl]
      .filter(Boolean)
      .join('  |  ');
    const left = doc.page.margins.left;
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0A0A0A').text(fullName, left, doc.y, {
      width: pageWidth,
    });
    if (contactLine) {
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(9.2).fillColor('#52525B').text(contactLine, left, doc.y, {
        width: pageWidth,
      });
    }

    const ruleY = doc.y + 10;
    doc
      .moveTo(left, ruleY)
      .lineTo(left + pageWidth, ruleY)
      .lineWidth(0.75)
      .strokeColor('#E5E7EB')
      .stroke();
    doc.x = left;
    doc.y = ruleY + 18;

    const dateStr = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    doc.font('Helvetica').fontSize(10).fillColor('#52525B').text(dateStr, left, doc.y, {
      width: pageWidth,
    });
    doc.moveDown(0.8);

    if (letter.subject) {
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor('#4D70EB')
        .text(`Re: ${letter.subject}`, left, doc.y, { width: pageWidth });
      doc.moveDown(0.8);
    }

    doc.font('Helvetica').fontSize(10.5).fillColor('#0A0A0A').text(letter.salutation, left, doc.y, {
      width: pageWidth,
    });
    doc.moveDown(0.6);

    for (const para of letter.paragraphs) {
      doc.font('Helvetica').fontSize(10.3).fillColor('#18181B').text(para, left, doc.y, {
        width: pageWidth,
        lineGap: 3.5,
      });
      doc.moveDown(0.7);
    }

    doc.moveDown(0.4);
    doc.font('Helvetica').fontSize(10.3).fillColor('#18181B').text(letter.signOff, left, doc.y, {
      width: pageWidth,
    });
    doc.moveDown(0.3);
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0A0A0A').text(fullName, left, doc.y, {
      width: pageWidth,
    });

    doc.end();
  });
}

export async function generateCoverLetterDocxBuffer(
  profile: MasterProfileData,
  letter: Pick<CoverLetterRecord, 'subject' | 'salutation' | 'paragraphs' | 'signOff'>
): Promise<Buffer> {
  const font = 'Calibri';
  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Candidate';
  const contactLine = [profile.location, profile.email, profile.phone, profile.linkedinUrl]
    .filter(Boolean)
    .join('  |  ');
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const children: Paragraph[] = [
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: fullName, bold: true, size: 34, color: '0A0A0A', font })],
    }),
    new Paragraph({
      spacing: { after: 200 },
      border: {
        bottom: { color: 'E5E7EB', space: 8, style: BorderStyle.SINGLE, size: 6 },
      },
      children: [new TextRun({ text: contactLine, size: 19, color: '52525B', font })],
    }),
    new Paragraph({
      spacing: { before: 120, after: 160 },
      alignment: AlignmentType.LEFT,
      children: [new TextRun({ text: dateStr, size: 21, color: '52525B', font })],
    }),
  ];

  if (letter.subject) {
    children.push(
      new Paragraph({
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: `Re: ${letter.subject}`,
            bold: true,
            size: 22,
            color: '4D70EB',
            font,
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun({ text: letter.salutation, size: 22, color: '0A0A0A', font })],
    })
  );

  for (const para of letter.paragraphs) {
    children.push(
      new Paragraph({
        spacing: { after: 160, line: 288 },
        children: [new TextRun({ text: para, size: 21, color: '18181B', font })],
      })
    );
  }

  children.push(
    new Paragraph({
      spacing: { before: 120, after: 60 },
      children: [new TextRun({ text: letter.signOff, size: 21, color: '18181B', font })],
    }),
    new Paragraph({
      children: [new TextRun({ text: fullName, bold: true, size: 22, color: '0A0A0A', font })],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 } },
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
