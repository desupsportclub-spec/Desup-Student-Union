/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { motion } from 'motion/react';
import { LockKey, ShieldCheck } from '@phosphor-icons/react';
import { db, OperationType } from '../../lib/firebase';
import { Cohort, ImageAsset, L10n } from '../../types';
import { loadPublishedCohorts, getCachedCohortsSync } from '../../lib/publicDataService';
import { estimateDocumentUtf8Bytes } from '../../lib/imageService';
import { useLanguage } from '../../context/LanguageContext';
import { useSiteSettings } from '../../context/SiteSettingsContext';
import { pick } from '../../lib/l10n';
import { formatAcademicYear } from '../../lib/format';
import { normalizeContactsByConsent, sanitizeSocialContact } from '../../lib/socialSanitize';
import {
  generateAlumniRefCode,
  isM3Classroom,
  normalizeClassroomTag,
  sortClassrooms,
} from '../../lib/alumniUtils';
import { logAndNormalizeFirestorePermission } from '../../lib/alumniModeration';
import { SectionEyebrow, CornerBracket, LotusDivider } from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import { LocLink } from '../../components/common/LocLink';
import { ImageUploader } from '../../components/common/ImageUploader';
import { SuccessCheck } from '../../components/SuccessCheck';

const RATE_LIMIT_KEY = 'desup_last_alumni_submit_time';
const RATE_LIMIT_MS = 60_000;
const CUSTOM_ROOM_VALUE = '__custom__';

function createSubmitSchema(t: (key: string) => string) {
  return z
    .object({
      cohortId: z.string().trim().min(1, t('alumniSubmit.errors.cohortRequired')),
      classroomM3: z.string().trim().max(40),
      classroom: z.string().trim().max(40),
      prefixTh: z.string().trim().max(40),
      prefixEn: z.string().trim().max(40),
      firstNameTh: z.string().trim().min(1, t('alumniSubmit.errors.firstNameRequired')).max(100),
      firstNameEn: z.string().trim().max(100),
      lastNameTh: z.string().trim().min(1, t('alumniSubmit.errors.lastNameRequired')).max(100),
      lastNameEn: z.string().trim().max(100),
      nicknameTh: z.string().trim().max(60),
      nicknameEn: z.string().trim().max(60),
      studentId: z.string().trim().max(40),
      phone: z.string().trim().max(40),
      email: z.string().trim().max(120),
      publishContacts: z.boolean(),
      instagram: z.string().trim().max(200),
      facebook: z.string().trim().max(200),
      line: z.string().trim().max(200),
      tiktok: z.string().trim().max(200),
      publishProfile: z.boolean().refine((val) => val === true, {
        message: t('alumniSubmit.errors.publishProfileRequired'),
      }),
      guardianConsent: z.boolean(),
    })
    .superRefine((data, ctx) => {
      if (!data.classroomM3.trim() && !data.classroom.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['classroom'],
          message: t('alumniSubmit.errors.classroomRequired'),
        });
      }

      if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: t('alumniSubmit.errors.invalidEmail'),
        });
      }

      const hasVerification = Boolean(
        data.studentId.trim() || data.phone.trim() || data.email.trim()
      );
      if (!hasVerification) {
        ctx.addIssue({
          code: 'custom',
          path: ['studentId'],
          message: t('alumniSubmit.errors.verificationRequired'),
        });
      }

      if (data.publishContacts) {
        const platforms = ['instagram', 'facebook', 'line', 'tiktok'] as const;
        for (const platform of platforms) {
          const val = data[platform].trim();
          if (val && !sanitizeSocialContact(platform, val)) {
            ctx.addIssue({
              code: 'custom',
              path: [platform],
              message: t('alumniSubmit.errors.invalidContactUrl'),
            });
          }
        }
      }
    });
}

type SubmitFormValues = z.infer<ReturnType<typeof createSubmitSchema>>;

export const AlumniSubmit: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { academicYearTH } = useSiteSettings();

  const [cohorts, setCohorts] = useState<Cohort[]>(() => getCachedCohortsSync() || []);
  const [loadingCohorts, setLoadingCohorts] = useState<boolean>(() => !getCachedCohortsSync());
  const [photoThen, setPhotoThen] = useState<ImageAsset>({ url: '', alt: '' });
  const [photoNow, setPhotoNow] = useState<ImageAsset>({ url: '', alt: '' });
  const [honeypot, setHoneypot] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRefCode, setSubmittedRefCode] = useState<string>('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [customM3Mode, setCustomM3Mode] = useState(false);
  const [customM6Mode, setCustomM6Mode] = useState(false);

  const schema = useMemo(() => createSubmitSchema(t), [t]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SubmitFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      cohortId: '',
      classroomM3: '',
      classroom: '',
      prefixTh: '',
      prefixEn: '',
      firstNameTh: '',
      firstNameEn: '',
      lastNameTh: '',
      lastNameEn: '',
      nicknameTh: '',
      nicknameEn: '',
      studentId: '',
      phone: '',
      email: '',
      publishContacts: false,
      instagram: '',
      facebook: '',
      line: '',
      tiktok: '',
      publishProfile: false,
      guardianConsent: false,
    },
  });

  useEffect(() => {
    let active = true;
    loadPublishedCohorts((list) => {
      if (!active) return;
      setCohorts(list);
      setLoadingCohorts(false);
    })
      .catch((err) => console.warn('Could not load cohorts for submit form:', err))
      .finally(() => {
        if (active) setLoadingCohorts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedCohortId = watch('cohortId');
  const publishContacts = watch('publishContacts');

  const selectedCohort = useMemo(
    () => cohorts.find((c) => c.id === selectedCohortId) || null,
    [cohorts, selectedCohortId]
  );

  const m3Rooms = useMemo(
    () => sortClassrooms((selectedCohort?.classrooms || []).filter(isM3Classroom)),
    [selectedCohort]
  );

  const m6Rooms = useMemo(
    () => sortClassrooms((selectedCohort?.classrooms || []).filter((r) => !isM3Classroom(r))),
    [selectedCohort]
  );

  // Reset classroom fields when switching cohorts if existing values do not match preset rooms
  useEffect(() => {
    if (!selectedCohort) {
      setCustomM3Mode(false);
      setCustomM6Mode(false);
      return;
    }
    const currentM3 = watch('classroomM3');
    const currentM6 = watch('classroom');
    if (m3Rooms.length > 0 && currentM3 && !m3Rooms.includes(currentM3)) {
      setValue('classroomM3', '');
    }
    if (m6Rooms.length > 0 && currentM6 && !m6Rooms.includes(currentM6)) {
      setValue('classroom', '');
    }
    setCustomM3Mode(false);
    setCustomM6Mode(false);
  }, [selectedCohort, m3Rooms, m6Rooms, setValue, watch]);

  const buildL10n = (thVal: string, enVal?: string): L10n => {
    const cleanTh = thVal.trim();
    const cleanEn = (enVal || '').trim();
    return cleanEn ? { th: cleanTh, en: cleanEn } : { th: cleanTh };
  };

  const onSubmit = async (values: SubmitFormValues) => {
    if (honeypot) return;
    setSubmitError(null);

    try {
      const lastStr = localStorage.getItem(RATE_LIMIT_KEY);
      const nowMs = Date.now();
      if (lastStr && nowMs - parseInt(lastStr, 10) < RATE_LIMIT_MS) {
        setSubmitError(t('alumniSubmit.errors.rateLimited'));
        return;
      }
    } catch {
      // Ignore storage access restrictions
    }

    try {
      const nowISO = new Date().toISOString();
      const alumniRef = doc(collection(db, 'alumni'));
      const alumniId = alumniRef.id;
      const yearForCode = selectedCohort?.graduationYearTH || academicYearTH || '2569';
      const referenceCode = generateAlumniRefCode(yearForCode, 'AL');

      const displayAltName = `${values.prefixTh.trim()}${values.firstNameTh.trim()} ${values.lastNameTh.trim()}`.trim();

      const sanitizedContacts = normalizeContactsByConsent(
        {
          instagram: values.instagram,
          facebook: values.facebook,
          line: values.line,
          tiktok: values.tiktok,
        },
        values.publishContacts
      );

      const cleanM3 = normalizeClassroomTag(values.classroomM3);
      const cleanM6 = normalizeClassroomTag(values.classroom);
      const primaryClassroom = cleanM6 || cleanM3;

      const publicDoc: Record<string, unknown> = {
        cohortId: values.cohortId,
        classroom: primaryClassroom,
        ...(cleanM3 ? { classroomM3: cleanM3 } : {}),
        prefix: buildL10n(values.prefixTh, values.prefixEn),
        firstName: buildL10n(values.firstNameTh, values.firstNameEn),
        lastName: buildL10n(values.lastNameTh, values.lastNameEn),
        contacts: sanitizedContacts,
        consent: {
          publishProfile: true,
          publishContacts: values.publishContacts,
          guardianConsent: values.guardianConsent,
          basis: 'self',
          consentedAt: nowISO,
        },
        status: 'pending',
        published: false,
        submittedBy: 'alumni',
        referenceCode,
        createdAt: nowISO,
        updatedAt: nowISO,
      };

      if (values.nicknameTh.trim() || values.nicknameEn.trim()) {
        publicDoc.nickname = buildL10n(
          values.nicknameTh.trim() || values.nicknameEn.trim(),
          values.nicknameEn.trim()
        );
      }

      if (photoThen.url) {
        publicDoc.photoThen = {
          url: photoThen.url,
          alt: photoThen.alt || displayAltName,
          ...(photoThen.width ? { width: photoThen.width } : {}),
          ...(photoThen.height ? { height: photoThen.height } : {}),
        };
      }

      if (photoNow.url) {
        publicDoc.photoNow = {
          url: photoNow.url,
          alt: photoNow.alt || displayAltName,
          ...(photoNow.width ? { width: photoNow.width } : {}),
          ...(photoNow.height ? { height: photoNow.height } : {}),
        };
      }

      const privateDoc: Record<string, unknown> = {
        alumniId,
        submittedAt: nowISO,
      };
      if (values.studentId.trim()) privateDoc.studentId = values.studentId.trim();
      if (values.phone.trim()) privateDoc.phone = values.phone.trim();
      if (values.email.trim()) privateDoc.email = values.email.trim();

      if (estimateDocumentUtf8Bytes(publicDoc) > 950_000) {
        setSubmitError(t('alumniSubmit.errors.submitFailed'));
        return;
      }

      const batch = writeBatch(db);
      batch.set(alumniRef, publicDoc);
      batch.set(doc(db, 'alumni_private', alumniId), privateDoc);
      await batch.commit();

      try {
        localStorage.setItem(RATE_LIMIT_KEY, String(Date.now()));
      } catch {
        // Ignore storage errors
      }

      setSubmittedRefCode(referenceCode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Alumni self-submission failed:', err);
      logAndNormalizeFirestorePermission(err, OperationType.CREATE, 'alumni');
      setSubmitError(t('alumniSubmit.errors.submitFailed'));
    }
  };

  const handleCopyRef = () => {
    if (!submittedRefCode) return;
    navigator.clipboard.writeText(submittedRefCode);
    setCopiedRef(true);
    window.setTimeout(() => setCopiedRef(false), 2400);
  };

  const handleResetAnother = () => {
    reset();
    setCustomM3Mode(false);
    setCustomM6Mode(false);
    setPhotoThen({ url: '', alt: '' });
    setPhotoNow({ url: '', alt: '' });
    setSubmittedRefCode('');
    setSubmitError(null);
  };

  return (
    <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <SeoHead
        titleKey="seo.pages.alumniSubmit.title"
        descriptionKey="seo.pages.alumniSubmit.desc"
        noIndex
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-text-muted flex items-center justify-between gap-2">
        <LocLink to="/alumni" className="hover:text-accent transition-colors">
          {t('alumniSubmit.backToDirectory')}
        </LocLink>
        <LocLink to="/alumni/request" className="text-gold-text hover:underline">
          {t('alumniSubmit.goToRequest')}
        </LocLink>
      </nav>

      {/* Header */}
      <header className="border-b border-gold-border/30 pb-5 sm:pb-6 text-center max-w-2xl mx-auto space-y-2">
        <SectionEyebrow
          enText={t('alumniSubmit.eyebrowEn')}
          thText={t('alumniSubmit.eyebrowTh')}
          className="justify-center"
        />
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading">
          {t('alumniSubmit.title')}
        </h1>
        <LotusDivider className="my-3" />
        <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
          {t('alumniSubmit.subtitle')}
        </p>
      </header>

      {submittedRefCode ? (
        <div className="relative bg-surface border border-gold-border/50 p-6 sm:p-10 rounded-sm shadow-editorial text-center space-y-6">
          <CornerBracket position="top-left" />
          <CornerBracket position="top-right" />
          <CornerBracket position="bottom-left" />
          <CornerBracket position="bottom-right" />

          <div className="flex justify-center">
            <SuccessCheck size={112} />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7, duration: 0.4 }}
            className="space-y-5"
          >
            <div className="space-y-2">
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-heading">
                {t('alumniSubmit.success.title')}
              </h2>
              <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto leading-relaxed">
                {t('alumniSubmit.success.desc')}
              </p>
            </div>

            <div className="p-5 bg-surface-elevated border border-gold rounded-sm max-w-sm mx-auto space-y-3">
              <span className="text-[11px] uppercase tracking-widest text-gold-text font-semibold block">
                {t('alumniSubmit.success.refCodeLabel')}
              </span>
              <div className="font-mono text-2xl sm:text-3xl font-bold text-accent tracking-wider">
                {submittedRefCode}
              </div>
              <button
                type="button"
                onClick={handleCopyRef}
                className="px-4 py-1.5 bg-surface border border-gold-border/40 text-xs text-heading rounded-sm hover:border-gold transition-colors cursor-pointer"
              >
                {copiedRef
                  ? t('alumniSubmit.success.copiedRefCode')
                  : t('alumniSubmit.success.copyRefCode')}
              </button>
              <p className="text-[11px] text-text-muted">
                {t('alumniSubmit.success.pendingNotice')}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <LocLink
                to="/alumni"
                className="px-6 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
              >
                {t('alumniSubmit.success.backToDirectory')}
              </LocLink>
              <button
                type="button"
                onClick={handleResetAnother}
                className="px-5 py-2.5 border border-gold-border/40 text-heading text-xs font-medium rounded-sm hover:border-gold transition-colors cursor-pointer"
              >
                {t('alumniSubmit.success.submitAnother')}
              </button>
              <LocLink
                to="/alumni/request"
                className="btn-secondary-link text-xs text-text-muted hover:text-accent py-2"
              >
                {t('alumniSubmit.success.requestLink')}
              </LocLink>
            </div>
          </motion.div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {/* Honeypot */}
          <input
            type="text"
            name="website_url_check"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            tabIndex={-1}
            autoComplete="off"
          />

          {!loadingCohorts && cohorts.length === 0 && (
            <div className="p-4 bg-warning-bg border-l-4 border-warning text-xs text-warning rounded-sm">
              {t('alumniSubmit.noCohortsWarning')}
            </div>
          )}

          {submitError && (
            <div className="p-3.5 bg-error-bg border-l-4 border-error text-xs text-error rounded-sm">
              {submitError}
            </div>
          )}

          {/* Section 1: Cohort, Classroom & Name */}
          <section className="relative bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-5 shadow-editorial-sm">
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading border-b border-gold-border/20 pb-2.5">
              {t('alumniSubmit.sectionProfile.heading')}
            </h2>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1.5">
                  {t('alumniSubmit.sectionProfile.cohortLabel')}
                </label>
                <select
                  {...register('cohortId')}
                  disabled={loadingCohorts || cohorts.length === 0}
                  className="w-full border border-gold-border/35 bg-surface-elevated text-text p-2.5 rounded-sm focus:outline-none focus:border-gold"
                >
                  <option value="">{t('alumniSubmit.sectionProfile.cohortPlaceholder')}</option>
                  {cohorts.map((c) => {
                    const nameRes = pick(c.name, lang);
                    const gradYear = formatAcademicYear(c.graduationYearTH, lang);
                    return (
                      <option key={c.id} value={c.id}>
                        {t('alumniSubmit.sectionProfile.cohortOption', {
                          number: c.number,
                          name: nameRes.text,
                          year: gradYear,
                        })}
                      </option>
                    );
                  })}
                </select>
                {errors.cohortId && (
                  <p className="text-[11px] text-error mt-1">{errors.cohortId.message}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-heading mb-1.5">
                    {t('alumniSubmit.sectionProfile.classroomM3Label')}
                  </label>
                  {m3Rooms.length > 0 && !customM3Mode ? (
                    <select
                      value={watch('classroomM3')}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === CUSTOM_ROOM_VALUE) {
                          setCustomM3Mode(true);
                          setValue('classroomM3', '', { shouldValidate: true });
                        } else {
                          setValue('classroomM3', val, { shouldValidate: true });
                        }
                      }}
                      className="w-full border border-gold-border/35 bg-surface-elevated text-text p-2.5 rounded-sm focus:outline-none focus:border-gold"
                    >
                      <option value="">{t('alumniSubmit.sectionProfile.classroomM3Placeholder')}</option>
                      {m3Rooms.map((room) => (
                        <option key={room} value={room}>
                          {room}
                        </option>
                      ))}
                      <option value={CUSTOM_ROOM_VALUE}>
                        {t('alumniSubmit.sectionProfile.classroomM3CustomOption')}
                      </option>
                    </select>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        {...register('classroomM3')}
                        placeholder={t('alumniSubmit.sectionProfile.classroomM3CustomPlaceholder')}
                        className="w-full input-underline text-xs"
                      />
                      {m3Rooms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomM3Mode(false);
                            setValue('classroomM3', '', { shouldValidate: true });
                          }}
                          className="shrink-0 px-2 py-1 text-[11px] text-text-muted border border-gold-border/30 rounded-sm hover:text-heading cursor-pointer"
                        >
                          {t('site.back')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-heading mb-1.5">
                    {t('alumniSubmit.sectionProfile.classroomLabel')}
                  </label>
                  {m6Rooms.length > 0 && !customM6Mode ? (
                    <select
                      value={watch('classroom')}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === CUSTOM_ROOM_VALUE) {
                          setCustomM6Mode(true);
                          setValue('classroom', '', { shouldValidate: true });
                        } else {
                          setValue('classroom', val, { shouldValidate: true });
                        }
                      }}
                      className="w-full border border-gold-border/35 bg-surface-elevated text-text p-2.5 rounded-sm focus:outline-none focus:border-gold"
                    >
                      <option value="">{t('alumniSubmit.sectionProfile.classroomPlaceholder')}</option>
                      {m6Rooms.map((room) => (
                        <option key={room} value={room}>
                          {room}
                        </option>
                      ))}
                      <option value={CUSTOM_ROOM_VALUE}>
                        {t('alumniSubmit.sectionProfile.classroomCustomOption')}
                      </option>
                    </select>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        {...register('classroom')}
                        placeholder={t('alumniSubmit.sectionProfile.classroomCustomPlaceholder')}
                        className="w-full input-underline text-xs"
                      />
                      {m6Rooms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomM6Mode(false);
                            setValue('classroom', '', { shouldValidate: true });
                          }}
                          className="shrink-0 px-2 py-1 text-[11px] text-text-muted border border-gold-border/30 rounded-sm hover:text-heading cursor-pointer"
                        >
                          {t('site.back')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-text-muted">
                {t('alumniSubmit.sectionProfile.classroomNote')}
              </p>
              {errors.classroom && (
                <p className="text-[11px] text-error">{errors.classroom.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.prefixThLabel')}
                </label>
                <input
                  type="text"
                  {...register('prefixTh')}
                  placeholder={t('alumniSubmit.sectionProfile.prefixThPlaceholder')}
                  className="w-full input-underline text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.prefixEnLabel')}
                </label>
                <input
                  type="text"
                  {...register('prefixEn')}
                  placeholder={t('alumniSubmit.sectionProfile.prefixEnPlaceholder')}
                  className="w-full input-underline text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.firstNameThLabel')}
                </label>
                <input
                  type="text"
                  {...register('firstNameTh')}
                  className="w-full input-underline text-xs"
                />
                {errors.firstNameTh && (
                  <p className="text-[11px] text-error mt-1">{errors.firstNameTh.message}</p>
                )}
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.firstNameEnLabel')}
                </label>
                <input
                  type="text"
                  {...register('firstNameEn')}
                  className="w-full input-underline text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.lastNameThLabel')}
                </label>
                <input
                  type="text"
                  {...register('lastNameTh')}
                  className="w-full input-underline text-xs"
                />
                {errors.lastNameTh && (
                  <p className="text-[11px] text-error mt-1">{errors.lastNameTh.message}</p>
                )}
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.lastNameEnLabel')}
                </label>
                <input
                  type="text"
                  {...register('lastNameEn')}
                  className="w-full input-underline text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.nicknameThLabel')}
                </label>
                <input
                  type="text"
                  {...register('nicknameTh')}
                  className="w-full input-underline text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionProfile.nicknameEnLabel')}
                </label>
                <input
                  type="text"
                  {...register('nicknameEn')}
                  className="w-full input-underline text-xs"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Photos ("Then" & "Now") */}
          <section className="bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-4 shadow-editorial-sm">
            <div className="border-b border-gold-border/20 pb-2.5 space-y-1">
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading">
                {t('alumniSubmit.sectionPhotos.heading')}
              </h2>
              <p className="text-xs text-text-muted">
                {t('alumniSubmit.sectionPhotos.subtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              <div className="space-y-2">
                <label className="block font-semibold text-heading">
                  {t('alumniSubmit.sectionPhotos.photoThenLabel')}
                </label>
                <ImageUploader
                  value={photoThen}
                  onChange={setPhotoThen}
                  aspectRatioLabel={t('alumniSubmit.sectionPhotos.photoRatioHint')}
                  folder="alumni_photos"
                  maxDimension={720}
                  maxSizeMB={0.16}
                  hideUrlTab
                  hideAltText
                  useI18n
                />
              </div>

              <div className="space-y-2">
                <label className="block font-semibold text-heading">
                  {t('alumniSubmit.sectionPhotos.photoNowLabel')}
                </label>
                <ImageUploader
                  value={photoNow}
                  onChange={setPhotoNow}
                  aspectRatioLabel={t('alumniSubmit.sectionPhotos.photoRatioHint')}
                  folder="alumni_photos"
                  maxDimension={720}
                  maxSizeMB={0.16}
                  hideUrlTab
                  hideAltText
                  useI18n
                />
              </div>
            </div>
          </section>

          {/* Section 3: Private Identity Verification */}
          <section className="bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-4 shadow-editorial-sm">
            <div className="border-b border-gold-border/20 pb-2.5 space-y-2">
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading flex items-center gap-2">
                <LockKey size={18} weight="light" className="text-gold-text shrink-0" />
                <span>{t('alumniSubmit.sectionVerification.heading')}</span>
              </h2>
              <p className="text-xs text-text-muted bg-bg-alt/70 border-l-2 border-gold p-2.5 leading-relaxed">
                {t('alumniSubmit.sectionVerification.privacyNote')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionVerification.studentIdLabel')}
                </label>
                <input
                  type="text"
                  {...register('studentId')}
                  placeholder={t('alumniSubmit.sectionVerification.studentIdPlaceholder')}
                  className="w-full input-underline text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionVerification.phoneLabel')}
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  {...register('phone')}
                  placeholder={t('alumniSubmit.sectionVerification.phonePlaceholder')}
                  className="w-full input-underline text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniSubmit.sectionVerification.emailLabel')}
                </label>
                <input
                  type="email"
                  {...register('email')}
                  placeholder={t('alumniSubmit.sectionVerification.emailPlaceholder')}
                  className="w-full input-underline text-xs"
                />
                {errors.email && (
                  <p className="text-[11px] text-error mt-1">{errors.email.message}</p>
                )}
              </div>
            </div>
            {errors.studentId && (
              <p className="text-[11px] text-error">{errors.studentId.message}</p>
            )}
          </section>

          {/* Section 4: Opt-In Social Contacts */}
          <section className="bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-4 shadow-editorial-sm">
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading border-b border-gold-border/20 pb-2.5">
              {t('alumniSubmit.sectionContacts.heading')}
            </h2>

            <label className="flex items-start gap-2.5 text-xs text-heading cursor-pointer">
              <input
                type="checkbox"
                {...register('publishContacts')}
                className="mt-0.5 accent-brand"
              />
              <span className="font-medium leading-relaxed">
                {t('alumniSubmit.sectionContacts.publishContactsLabel')}
              </span>
            </label>

            {!publishContacts ? (
              <p className="text-[11px] text-text-muted flex items-center gap-1.5 bg-bg-alt/60 p-2.5 rounded-sm border border-gold-border/15">
                <ShieldCheck size={14} weight="light" className="text-gold-text shrink-0" />
                <span>{t('alumniSubmit.sectionContacts.withheldHint')}</span>
              </p>
            ) : (
              <div className="space-y-4 pt-2 border-t border-gold-border/15 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      {t('alumniSubmit.sectionContacts.instagramLabel')}
                    </label>
                    <input
                      type="text"
                      {...register('instagram')}
                      placeholder="@username"
                      className="w-full input-underline text-xs"
                    />
                    {errors.instagram && (
                      <p className="text-[11px] text-error mt-1">{errors.instagram.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      {t('alumniSubmit.sectionContacts.facebookLabel')}
                    </label>
                    <input
                      type="text"
                      {...register('facebook')}
                      placeholder="username / facebook.com/..."
                      className="w-full input-underline text-xs"
                    />
                    {errors.facebook && (
                      <p className="text-[11px] text-error mt-1">{errors.facebook.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      {t('alumniSubmit.sectionContacts.lineLabel')}
                    </label>
                    <input
                      type="text"
                      {...register('line')}
                      placeholder="line_id / line.me/..."
                      className="w-full input-underline text-xs"
                    />
                    {errors.line && (
                      <p className="text-[11px] text-error mt-1">{errors.line.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-heading mb-1">
                      {t('alumniSubmit.sectionContacts.tiktokLabel')}
                    </label>
                    <input
                      type="text"
                      {...register('tiktok')}
                      placeholder="@username"
                      className="w-full input-underline text-xs"
                    />
                    {errors.tiktok && (
                      <p className="text-[11px] text-error mt-1">{errors.tiktok.message}</p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-text-muted">
                  {t('alumniSubmit.sectionContacts.handleHint')}
                </p>
              </div>
            )}
          </section>

          {/* Section 5: PDPA Consent */}
          <section className="relative bg-surface-elevated border border-gold-border/35 rounded-sm p-5 sm:p-7 space-y-4 shadow-editorial-sm">
            <CornerBracket position="top-left" />
            <CornerBracket position="top-right" />
            <CornerBracket position="bottom-left" />
            <CornerBracket position="bottom-right" />

            <h2 className="font-serif text-lg sm:text-xl font-semibold text-heading">
              {t('alumniSubmit.sectionConsent.heading')}
            </h2>

            <div className="space-y-3 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer text-text">
                <input
                  type="checkbox"
                  {...register('publishProfile')}
                  className="mt-0.5 accent-brand"
                />
                <span className="leading-relaxed">
                  {t('alumniSubmit.sectionConsent.publishProfileLabel')}
                </span>
              </label>
              {errors.publishProfile && (
                <p className="text-[11px] text-error">{errors.publishProfile.message}</p>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer text-text-muted pt-2 border-t border-gold-border/15">
                <input
                  type="checkbox"
                  {...register('guardianConsent')}
                  className="mt-0.5 accent-brand"
                />
                <span className="leading-relaxed">
                  {t('alumniSubmit.sectionConsent.guardianConsentLabel')}
                </span>
              </label>
            </div>
          </section>

          {/* Submit Bar */}
          <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-4 pt-2">
            <LocLink
              to="/alumni"
              className="text-xs text-text-muted hover:text-accent transition-colors"
            >
              {t('alumniSubmit.backToDirectory')}
            </LocLink>

            <button
              type="submit"
              disabled={isSubmitting || cohorts.length === 0}
              className="w-full sm:w-auto px-8 py-3 bg-brand text-brand-contrast text-xs font-medium rounded-sm border border-gold-light/40 hover:bg-brand-hover disabled:opacity-50 transition-colors shadow-editorial cursor-pointer"
            >
              {isSubmitting ? t('alumniSubmit.submitting') : t('alumniSubmit.submitBtn')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
