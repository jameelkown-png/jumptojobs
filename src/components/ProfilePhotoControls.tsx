import React, { useRef, useState } from 'react';
import { Camera, Eye, EyeOff, Loader2, Trash2, Upload, User } from 'lucide-react';
import { processProfilePhotoFile } from '../lib/photoUtils.ts';
import type { ResumeTemplateSpec } from '../lib/resumeTemplates.ts';

interface ProfilePhotoCardProps {
  photoDataUrl?: string | null;
  showEuropassPhoto?: boolean;
  onPhotoChange: (nextPhoto: string | null) => void;
  onToggleEuropassPhoto?: (show: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Full photo uploader card used inside Resume Builder -> Contact step.
 */
export function ProfilePhotoCard({
  photoDataUrl,
  showEuropassPhoto = false,
  onPhotoChange,
  onToggleEuropassPhoto,
  onError,
}: ProfilePhotoCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setProcessing(true);
    try {
      const normalized = await processProfilePhotoFile(file);
      onPhotoChange(normalized);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="p-4 rounded-xl border border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="w-16 h-16 rounded-full border border-[#E5E7EB] dark:border-[#3F3F46] bg-white dark:bg-[#0F172A] overflow-hidden flex items-center justify-center shrink-0">
          {photoDataUrl ? (
            <img
              src={photoDataUrl}
              alt="Candidate portrait"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-6 h-6 text-[#A1A1AA]" />
          )}
        </div>

        <div className="flex-1 min-w-[180px] space-y-1">
          <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
            Profile Photo (For Graphical With Photo &amp; Europass)
          </div>
          <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
            Auto-cropped to a sharp portrait. Appears on Graphical With Photo templates, photo-header ATS layouts, and Europass when enabled.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={processing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {processing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {photoDataUrl ? 'Replace Photo' : 'Attach Photo'}
          </button>
          {photoDataUrl && (
            <button
              type="button"
              onClick={() => onPhotoChange(null)}
              title="Remove photo"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 border border-[#E5E7EB] dark:border-[#3F3F46] bg-white dark:bg-[#111113] hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>

      {onToggleEuropassPhoto && (
        <label className="flex items-center gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#27272A] text-xs text-[#3F3F46] dark:text-[#D4D4D8] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showEuropassPhoto}
            onChange={(e) => onToggleEuropassPhoto(e.target.checked)}
            className="rounded border-[#D4D4D8] text-[#4D70EB] focus:ring-[#4D70EB]"
          />
          <span>Display profile photo on the Official Europass CV template (optional)</span>
        </label>
      )}
    </div>
  );
}

interface InlineTemplatePhotoBarProps {
  spec: ResumeTemplateSpec;
  photoDataUrl?: string | null;
  showEuropassPhoto?: boolean;
  saving?: boolean;
  onPhotoChange: (nextPhoto: string | null) => void;
  onToggleEuropassPhoto?: (show: boolean) => void;
  onError?: (message: string) => void;
}

/**
 * Compact inline photo attachment toolbar rendered above the live A4 preview
 * whenever a Graphical With Photo, Official Europass, or photo-header ATS template is selected.
 */
export function InlineTemplatePhotoBar({
  spec,
  photoDataUrl,
  showEuropassPhoto = false,
  saving = false,
  onPhotoChange,
  onToggleEuropassPhoto,
  onError,
}: InlineTemplatePhotoBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);

  if (!spec.supportsPhoto) return null;

  const isEuropass = spec.category === 'Europass CV';
  const busy = processing || saving;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setProcessing(true);
    try {
      const normalized = await processProfilePhotoFile(file);
      onPhotoChange(normalized);
      if (isEuropass && onToggleEuropassPhoto && !showEuropassPhoto) {
        onToggleEuropassPhoto(true);
      }
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B]">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-7 h-7 rounded-full border border-[#D4D4D8] dark:border-[#3F3F46] bg-white dark:bg-[#0F172A] overflow-hidden flex items-center justify-center shrink-0">
          {photoDataUrl ? (
            <img
              src={photoDataUrl}
              alt="Resume portrait"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <Camera className="w-3.5 h-3.5 text-[#71717A]" />
          )}
        </div>
        <div className="text-[11px] text-[#3F3F46] dark:text-[#D4D4D8] truncate">
          {isEuropass ? (
            <span>
              <strong className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Europass Photo:
              </strong>{' '}
              {showEuropassPhoto
                ? photoDataUrl
                  ? 'Visible on Official Europass CV'
                  : 'Enabled — attach a portrait to display'
                : 'Hidden (classic photo-free Europass)'}
            </span>
          ) : photoDataUrl ? (
            <span>
              <strong className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Portrait attached
              </strong>{' '}
              · Applied automatically to live preview, PDF &amp; DOCX
            </span>
          ) : (
            <span>
              <strong className="font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                Photo-enabled template
              </strong>{' '}
              · Attach a headshot to render on this layout
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {isEuropass && onToggleEuropassPhoto && (
          <button
            type="button"
            onClick={() => onToggleEuropassPhoto(!showEuropassPhoto)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#18181B] dark:text-[#FAFAFA] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#3F3F46] hover:border-[#4D70EB] rounded-md transition-colors whitespace-nowrap"
          >
            {showEuropassPhoto ? (
              <>
                <EyeOff className="w-3 h-3" />
                Hide Photo
              </>
            ) : (
              <>
                <Eye className="w-3 h-3" />
                Show Photo
              </>
            )}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
        >
          {busy ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Camera className="w-3 h-3" />
          )}
          {photoDataUrl ? 'Change Photo' : 'Attach Photo'}
        </button>

        {photoDataUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onPhotoChange(null)}
            title="Remove portrait photo"
            className="inline-flex items-center justify-center p-1.5 text-red-600 dark:text-red-400 bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#3F3F46] hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
}
