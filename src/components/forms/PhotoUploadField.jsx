import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import FieldError from './FieldError';
import { MAX_PHOTOS, sniffImageType, validateImageFile, ALLOWED_IMAGE_TYPES } from '../../utils/validation';
import { signedPhotoUrls } from '../../services/contributorService';
import { cn } from '../../utils/format';

/**
 * Up to 3 photos: [{ kind:'existing', path } | { kind:'new', file, id }].
 * Type, size and real content (magic bytes) are checked immediately and the
 * error is shown inline under the field.
 */
export default function PhotoUploadField({ form, name = 'photos', label }) {
  const { t } = useTranslation();
  const watched = form.watch(name);
  // Stable reference: a fresh [] on every render would re-run the preview effect forever.
  const photos = useMemo(() => watched || [], [watched]);
  const error = form.formState.errors[name];
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const [previews, setPreviews] = useState({});

  useEffect(() => {
    const urls = {};
    const existing = [];
    for (const p of photos) {
      if (p.kind === 'new') urls[p.id] = URL.createObjectURL(p.file);
      else existing.push(p.path);
    }
    let active = true;
    setPreviews(urls);
    if (existing.length) {
      signedPhotoUrls(existing)
        .then((map) => active && setPreviews((prev) => ({ ...prev, ...Object.fromEntries(existing.map((path) => [path, map[path]])) })))
        .catch(() => {});
    }
    return () => {
      active = false;
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  const setPhotos = (next) => form.setValue(name, next, { shouldValidate: true, shouldDirty: true, shouldTouch: true });

  const onFiles = async (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    if (photos.length + files.length > MAX_PHOTOS) {
      form.setError(name, { type: 'manual', message: 'validation.photoMax' });
      return;
    }
    const accepted = [];
    for (const file of files) {
      const key = validateImageFile(file);
      if (key) {
        form.setError(name, { type: 'manual', message: key });
        return;
      }
      const sniffed = await sniffImageType(file);
      if (!sniffed || sniffed !== ALLOWED_IMAGE_TYPES[file.type]) {
        form.setError(name, { type: 'manual', message: 'validation.photoContentInvalid' });
        return;
      }
      accepted.push({ kind: 'new', file, id: crypto.randomUUID() });
    }
    setPhotos([...photos, ...accepted]);
  };

  const remove = (idx) => setPhotos(photos.filter((_, i) => i !== idx));
  const full = photos.length >= MAX_PHOTOS;
  const id = `f-${name}`;

  return (
    <fieldset aria-describedby={`${id}-hint ${id}-error`} aria-invalid={error ? 'true' : 'false'}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">
        {label} <span className="text-danger" aria-hidden="true">*</span>
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {photos.map((p, i) => {
          const key = p.kind === 'new' ? p.id : p.path;
          return (
            <div key={key} className="relative aspect-square overflow-hidden rounded-xl border border-surface-line bg-surface-bg">
              {previews[key] ? <img src={previews[key]} alt={t('submission.photoAlt', { n: i + 1 })} className="h-full w-full object-cover" /> : null}
              <button
                type="button"
                onClick={() => remove(i)}
                className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-ink shadow"
                aria-label={t('submission.removePhoto', { n: i + 1 })}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
        {!full
          ? Array.from({ length: MAX_PHOTOS - photos.length }).map((_, i) => (
              <div
                key={`slot-${i}`}
                className={cn('flex aspect-square items-center justify-center rounded-xl border-2 border-dashed', error ? 'border-danger/60' : 'border-surface-line')}
                aria-hidden="true"
              >
                <ImagePlus className="h-6 w-6 text-ink-muted" />
              </div>
            ))
          : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          id={id}
          disabled={full}
          onClick={() => cameraRef.current?.click()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-surface-line bg-white px-3 text-sm font-semibold text-ink hover:border-brand-teal disabled:opacity-50"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          {t('submission.takePhoto')}
        </button>
        <button
          type="button"
          disabled={full}
          onClick={() => galleryRef.current?.click()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-surface-line bg-white px-3 text-sm font-semibold text-ink hover:border-brand-teal disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {t('submission.choosePhotos')}
        </button>
        <input
          ref={cameraRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <p id={`${id}-hint`} className="mt-1 text-xs text-ink-muted">
        {t('submission.photoHint', { count: photos.length, max: MAX_PHOTOS })}
      </p>
      <FieldError id={`${id}-error`} error={error} />
    </fieldset>
  );
}
