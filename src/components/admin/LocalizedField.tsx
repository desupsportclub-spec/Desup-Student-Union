/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { L10n } from '../../types';

interface LocalizedFieldProps {
  label: string;
  value: L10n;
  onChange: (next: L10n) => void;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
  placeholderTh?: string;
  placeholderEn?: string;
  helperText?: string;
}

export const LocalizedField: React.FC<LocalizedFieldProps> = ({
  label,
  value,
  onChange,
  required = false,
  multiline = false,
  rows = 3,
  maxLength,
  placeholderTh = '',
  placeholderEn = '',
  helperText,
}) => {
  const [activeTab, setActiveTab] = useState<'th' | 'en'>('th');
  const hasEn = Boolean(value?.en && value.en.trim().length > 0);
  const currentValue = activeTab === 'th' ? value?.th || '' : value?.en || '';

  const handleValueChange = (text: string) => {
    if (activeTab === 'th') {
      onChange({ ...value, th: text });
    } else {
      onChange({ ...value, en: text });
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold text-heading">
          {label}
          {required && <span className="text-error ml-0.5">*</span>}
        </label>

        <div
          role="tablist"
          aria-label={`${label} language tabs`}
          className="inline-flex items-center rounded-sm border border-gold-border/25 bg-surface p-0.5 text-[11px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'th'}
            onClick={() => setActiveTab('th')}
            className={`px-2.5 py-0.5 rounded-xs font-medium transition-colors ${
              activeTab === 'th'
                ? 'bg-brand text-brand-contrast'
                : 'text-text-muted hover:text-heading'
            }`}
          >
            ไทย
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'en'}
            onClick={() => setActiveTab('en')}
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xs font-medium transition-colors ${
              activeTab === 'en'
                ? 'bg-brand text-brand-contrast'
                : 'text-text-muted hover:text-heading'
            }`}
          >
            <span>English</span>
            {hasEn && (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeTab === 'en' ? 'bg-anchor-gold' : 'bg-success'
                }`}
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </div>

      {multiline ? (
        <textarea
          value={currentValue}
          onChange={(e) => handleValueChange(e.target.value)}
          rows={rows}
          maxLength={maxLength}
          placeholder={activeTab === 'th' ? placeholderTh : placeholderEn}
          className="w-full p-2.5 bg-surface border border-gold-border/25 focus:border-gold rounded-sm text-xs text-text leading-relaxed focus:outline-none transition-colors"
        />
      ) : (
        <input
          type="text"
          value={currentValue}
          onChange={(e) => handleValueChange(e.target.value)}
          maxLength={maxLength}
          placeholder={activeTab === 'th' ? placeholderTh : placeholderEn}
          className="w-full input-underline text-xs"
        />
      )}

      {helperText && (
        <p className="text-[11px] text-text-muted">{helperText}</p>
      )}
    </div>
  );
};
