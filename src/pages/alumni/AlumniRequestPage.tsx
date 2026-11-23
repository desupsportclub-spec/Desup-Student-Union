/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslation } from 'react-i18next';
import { collection, doc, setDoc } from 'firebase/firestore';
import { motion } from 'motion/react';
import { Clock, UserCircle } from '@phosphor-icons/react';
import { db, OperationType } from '../../lib/firebase';
import { ALUMNI_REQUEST_SLA_DAYS } from '../../config/site';
import { Alumni, AlumniRequestType } from '../../types';
import { loadAlumniProfile } from '../../lib/publicDataService';
import { useLanguage } from '../../context/LanguageContext';
import { useSiteSettings } from '../../context/SiteSettingsContext';
import { formatAlumniFullName, generateAlumniRefCode } from '../../lib/alumniUtils';
import { logAndNormalizeFirestorePermission } from '../../lib/alumniModeration';
import { SectionEyebrow, CornerBracket, LotusDivider } from '../../components/common/Ornament';
import { SeoHead } from '../../components/common/SeoHead';
import { LocLink } from '../../components/common/LocLink';
import { SuccessCheck } from '../../components/SuccessCheck';

const REQUEST_RATE_LIMIT_KEY = 'desup_last_alumni_request_time';
const RATE_LIMIT_MS = 60_000;
const REQUEST_TYPES: AlumniRequestType[] = ['edit', 'remove', 'withdraw_consent', 'add_missing'];

function createRequestSchema(t: (key: string) => string) {
  return z.object({
    type: z.enum(['edit', 'remove', 'withdraw_consent', 'add_missing']),
    cohortNumberInput: z.string().trim().max(10),
    targetAlumniId: z.string().trim().max(128),
    requesterName: z
      .string()
      .trim()
      .min(2, t('alumniRequest.errors.requesterNameRequired'))
      .max(150),
    requesterContact: z
      .string()
      .trim()
      .min(4, t('alumniRequest.errors.requesterContactRequired'))
      .max(150),
    details: z
      .string()
      .trim()
      .min(10, t('alumniRequest.errors.detailsMinLength'))
      .max(3000),
  });
}

type RequestFormValues = z.infer<ReturnType<typeof createRequestSchema>>;

export const AlumniRequestPage: React.FC = () => {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const { academicYearTH } = useSiteSettings();
  const [searchParams] = useSearchParams();

  const initialAlumniId = (searchParams.get('alumniId') || '').trim();
  const initialCohortParam = (searchParams.get('cohort') || '').trim();

  const [targetProfile, setTargetProfile] = useState<Alumni | null>(null);
  const [loadingTarget, setLoadingTarget] = useState<boolean>(Boolean(initialAlumniId));
  const [honeypot, setHoneypot] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRefCode, setSubmittedRefCode] = useState<string>('');
  const [copiedRef, setCopiedRef] = useState(false);

  const schema = useMemo(() => createRequestSchema(t), [t]);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RequestFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: 'edit',
      cohortNumberInput: initialCohortParam,
      targetAlumniId: initialAlumniId,
      requesterName: '',
      requesterContact: '',
      details: '',
    },
  });

  useEffect(() => {
    setValue('targetAlumniId', initialAlumniId);
    if (initialCohortParam) {
      setValue('cohortNumberInput', initialCohortParam);
    }
  }, [initialAlumniId, initialCohortParam, setValue]);

  useEffect(() => {
    if (!initialAlumniId) {
      setLoadingTarget(false);
      setTargetProfile(null);
      return;
    }
    let active = true;
    setLoadingTarget(true);
    loadAlumniProfile(initialAlumniId, (profile) => {
      if (!active) return;
      setTargetProfile(profile);
      setLoadingTarget(false);
    })
      .catch(() => {
        if (active) setLoadingTarget(false);
      })
      .finally(() => {
        if (active) setLoadingTarget(false);
      });
    return () => {
      active = false;
    };
  }, [initialAlumniId]);

  const selectedType = watch('type');

  const onSubmit = async (values: RequestFormValues) => {
    if (honeypot) return;
    setSubmitError(null);

    try {
      const lastStr = localStorage.getItem(REQUEST_RATE_LIMIT_KEY);
      const nowMs = Date.now();
      if (lastStr && nowMs - parseInt(lastStr, 10) < RATE_LIMIT_MS) {
        setSubmitError(t('alumniRequest.errors.rateLimited'));
        return;
      }
    } catch {
      // Ignore storage access errors
    }

    try {
      const nowISO = new Date().toISOString();
      const referenceCode = generateAlumniRefCode(academicYearTH || '2569', 'REQ');
      const parsedCohortNum = parseInt(values.cohortNumberInput, 10);

      const payload: Record<string, unknown> = {
        referenceCode,
        type: values.type,
        requesterName: values.requesterName.trim(),
        requesterContact: values.requesterContact.trim(),
        details: values.details.trim(),
        status: 'pending',
        createdAt: nowISO,
        updatedAt: nowISO,
      };

      if (values.targetAlumniId.trim()) {
        payload.targetAlumniId = values.targetAlumniId.trim();
      }
      if (!isNaN(parsedCohortNum) && parsedCohortNum >= 1 && parsedCohortNum <= 999) {
        payload.cohortNumber = Math.floor(parsedCohortNum);
      }

      const reqRef = doc(collection(db, 'alumni_requests'));
      await setDoc(reqRef, payload);

      try {
        localStorage.setItem(REQUEST_RATE_LIMIT_KEY, String(Date.now()));
      } catch {
        // Ignore storage errors
      }

      setSubmittedRefCode(referenceCode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error('Alumni request submission failed:', err);
      logAndNormalizeFirestorePermission(err, OperationType.CREATE, 'alumni_requests');
      setSubmitError(t('alumniRequest.errors.submitFailed'));
    }
  };

  const handleCopyRef = () => {
    if (!submittedRefCode) return;
    navigator.clipboard.writeText(submittedRefCode);
    setCopiedRef(true);
    window.setTimeout(() => setCopiedRef(false), 2400);
  };

  return (
    <div className="max-w-[800px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <SeoHead
        titleKey="seo.pages.alumniRequest.title"
        descriptionKey="seo.pages.alumniRequest.desc"
        noIndex
      />

      <nav aria-label="Breadcrumb" className="text-xs text-text-muted">
        <LocLink to="/alumni" className="hover:text-accent transition-colors">
          {t('alumniRequest.backToDirectory')}
        </LocLink>
      </nav>

      {/* Header */}
      <header className="border-b border-gold-border/30 pb-5 sm:pb-6 text-center max-w-2xl mx-auto space-y-2">
        <SectionEyebrow
          enText={t('alumniRequest.eyebrowEn')}
          thText={t('alumniRequest.eyebrowTh')}
          className="justify-center"
        />
        <h1 className="font-serif text-3xl md:text-4xl font-semibold text-heading">
          {t('alumniRequest.title')}
        </h1>
        <LotusDivider className="my-3" />
        <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
          {t('alumniRequest.subtitle')}
        </p>
      </header>

      {/* SLA Notice Banner */}
      <div className="p-3.5 bg-surface-elevated border border-gold-border/30 rounded-sm flex items-center justify-center gap-2.5 text-xs text-heading">
        <Clock size={16} weight="light" className="text-gold-text shrink-0" />
        <span>{t('alumniRequest.slaBanner', { days: ALUMNI_REQUEST_SLA_DAYS })}</span>
      </div>

      {/* Referenced Profile Preview (when linked from /alumni/:cohort/:id) */}
      {(loadingTarget || targetProfile) && !submittedRefCode && (
        <div className="p-4 bg-brand-soft/45 border border-gold-border/30 rounded-sm flex items-center gap-3 text-xs">
          <UserCircle size={22} weight="light" className="text-gold-text shrink-0" />
          <div className="min-w-0">
            <span className="text-text-muted">{t('alumniRequest.targetPreviewLabel')} </span>
            {loadingTarget ? (
              <span className="text-heading">{t('alumniRequest.loadingTarget')}</span>
            ) : (
              targetProfile && (
                <span className="font-semibold text-heading">
                  {formatAlumniFullName(targetProfile, lang)} · {targetProfile.classroom}
                </span>
              )
            )}
          </div>
        </div>
      )}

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
                {t('alumniRequest.success.title')}
              </h2>
              <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto leading-relaxed">
                {t('alumniRequest.success.desc', { days: ALUMNI_REQUEST_SLA_DAYS })}
              </p>
            </div>

            <div className="p-5 bg-surface-elevated border border-gold rounded-sm max-w-sm mx-auto space-y-3">
              <span className="text-[11px] uppercase tracking-widest text-gold-text font-semibold block">
                {t('alumniRequest.success.refCodeLabel')}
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
                  ? t('alumniRequest.success.copiedRefCode')
                  : t('alumniRequest.success.copyRefCode')}
              </button>
            </div>

            <div className="pt-2">
              <LocLink
                to="/alumni"
                className="inline-block px-6 py-2.5 bg-brand text-brand-contrast text-xs font-medium rounded-sm hover:bg-brand-hover transition-colors"
              >
                {t('alumniRequest.success.backToDirectory')}
              </LocLink>
            </div>
          </motion.div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          <input
            type="text"
            name="website_url_check"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
            tabIndex={-1}
            autoComplete="off"
          />

          {submitError && (
            <div className="p-3.5 bg-error-bg border-l-4 border-error text-xs text-error rounded-sm">
              {submitError}
            </div>
          )}

          {/* Request Type Cards */}
          <div className="bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-4 shadow-editorial-sm">
            <label className="block font-serif text-lg font-semibold text-heading">
              {t('alumniRequest.fields.requestTypeLabel')}
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {REQUEST_TYPES.map((typeId) => {
                const checked = selectedType === typeId;
                return (
                  <label
                    key={typeId}
                    className={`p-3.5 border rounded-sm cursor-pointer transition-all flex items-start justify-between gap-3 ${
                      checked
                        ? 'border-gold bg-brand-soft/60 ring-1 ring-gold'
                        : 'border-gold-border/25 bg-surface-elevated hover:border-gold/60'
                    }`}
                  >
                    <div className="space-y-1">
                      <span className="font-semibold text-heading block">
                        {t(`alumniRequest.types.${typeId}.label`)}
                      </span>
                      <span className="text-[11px] text-text-muted block leading-relaxed">
                        {t(`alumniRequest.types.${typeId}.desc`)}
                      </span>
                    </div>
                    <input
                      type="radio"
                      value={typeId}
                      {...register('type')}
                      className="mt-1 accent-brand shrink-0"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Request Form Fields */}
          <div className="bg-surface border border-gold-border/25 rounded-sm p-5 sm:p-7 space-y-4 text-xs shadow-editorial-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniRequest.fields.cohortNumberLabel')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  {...register('cohortNumberInput')}
                  placeholder={t('alumniRequest.fields.cohortNumberPlaceholder')}
                  className="w-full input-underline text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniRequest.fields.targetAlumniIdLabel')}
                </label>
                <input
                  type="text"
                  {...register('targetAlumniId')}
                  className="w-full input-underline text-xs font-mono"
                />
                <p className="text-[11px] text-text-muted mt-1">
                  {t('alumniRequest.fields.targetAlumniIdHint')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniRequest.fields.requesterNameLabel')}
                </label>
                <input
                  type="text"
                  {...register('requesterName')}
                  placeholder={t('alumniRequest.fields.requesterNamePlaceholder')}
                  className="w-full input-underline text-xs"
                />
                {errors.requesterName && (
                  <p className="text-[11px] text-error mt-1">{errors.requesterName.message}</p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-heading mb-1">
                  {t('alumniRequest.fields.requesterContactLabel')}
                </label>
                <input
                  type="text"
                  {...register('requesterContact')}
                  placeholder={t('alumniRequest.fields.requesterContactPlaceholder')}
                  className="w-full input-underline text-xs"
                />
                {errors.requesterContact && (
                  <p className="text-[11px] text-error mt-1">{errors.requesterContact.message}</p>
                )}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-heading mb-1">
                {t('alumniRequest.fields.detailsLabel')}
              </label>
              <textarea
                rows={5}
                {...register('details')}
                placeholder={t('alumniRequest.fields.detailsPlaceholder')}
                className="w-full input-underline text-xs"
              />
              {errors.details && (
                <p className="text-[11px] text-error mt-1">{errors.details.message}</p>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-4">
            <LocLink
              to="/alumni"
              className="text-xs text-text-muted hover:text-accent transition-colors"
            >
              {t('alumniRequest.backToDirectory')}
            </LocLink>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-3 bg-brand text-brand-contrast text-xs font-medium rounded-sm border border-gold-light/40 hover:bg-brand-hover disabled:opacity-50 transition-colors shadow-editorial cursor-pointer"
            >
              {isSubmitting ? t('alumniRequest.submitting') : t('alumniRequest.submitBtn')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
