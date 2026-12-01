/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

/**
 * Section Divider with diamond finial (◆)
 */
export const SectionDivider: React.FC<{ className?: string }> = ({ className = "my-12" }) => {
  return (
    <div className={`flex items-center justify-center gap-4 w-full max-w-xl mx-auto ${className}`}>
      <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-gold/40 to-gold" />
      <span className="text-gold-text text-xs font-serif select-none transform rotate-45 inline-block">◆</span>
      <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-gold/40 to-gold" />
    </div>
  );
};

/**
 * Editorial Eyebrow Label with wide tracking
 * e.g., "01 · NEWS · ข่าวประชาสัมพันธ์"
 */
interface EyebrowProps {
  number?: string;
  enText?: string;
  thText: string;
  className?: string;
  light?: boolean;
}

export const SectionEyebrow: React.FC<EyebrowProps> = ({
  number,
  enText,
  thText,
  className = "",
  light = false
}) => {
  return (
    <div className={`flex items-center gap-2 text-xs uppercase tracking-[0.2em] font-medium ${light ? 'text-anchor-gold' : 'text-gold-text'} ${className}`}>
      {number && (
        <span className="font-serif italic font-normal text-sm tracking-normal mr-1 opacity-90">
          {number}
        </span>
      )}
      {enText && (
        <>
          <span className="font-serif">{enText}</span>
          <span aria-hidden="true" className="opacity-40">·</span>
        </>
      )}
      <span className="tracking-widest">{thText}</span>
    </div>
  );
};

/**
 * Corner Gold Bracket Ornament for Cards
 */
export const CornerBracket: React.FC<{ position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' }> = ({ position }) => {
  const getStyles = () => {
    switch (position) {
      case 'top-left':
        return 'top-0 left-0 border-t border-l';
      case 'top-right':
        return 'top-0 right-0 border-t border-r';
      case 'bottom-left':
        return 'bottom-0 left-0 border-b border-l';
      case 'bottom-right':
        return 'bottom-0 right-0 border-b border-r';
    }
  };

  return (
    <div
      aria-hidden="true"
      className={`absolute w-3 h-3 pointer-events-none border-gold/50 transition-all duration-500 ${getStyles()}`}
    />
  );
};

/**
 * Editorial Pushpin SVG Icon (replaces emoji pin)
 */
export const PinIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
  >
    <path d="M12 17v5" />
    <path
      d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"
      fill="currentColor"
      fillOpacity="0.18"
    />
  </svg>
);

/**
 * Self-drawing Thai Lotus SVG Section Divider
 */
export const LotusDivider: React.FC<{ className?: string }> = ({ className = 'my-6' }) => {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center gap-4 w-full max-w-md ${className}`}
    >
      <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-gold/40 to-gold/80" />
      <svg
        width="44"
        height="24"
        viewBox="0 0 44 24"
        fill="none"
        className="text-gold-text shrink-0"
      >
        <motion.path
          d="M22 3 C24.5 9, 25 14.5, 22 19 C19 14.5, 19.5 9, 22 3 Z"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0.3 }}
          whileInView={{ pathLength: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d="M22 19 C16 17.5, 13.5 12.5, 14 7.5 C17.5 10, 19.5 13.5, 22 19 Z"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0.25 }}
          whileInView={{ pathLength: 1, opacity: 0.9 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.9, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d="M22 19 C28 17.5, 30.5 12.5, 30 7.5 C26.5 10, 24.5 13.5, 22 19 Z"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0.25 }}
          whileInView={{ pathLength: 1, opacity: 0.9 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.9, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d="M9 17.5 C13 19.5, 18 20.5, 22 19.5 C26 20.5, 31 19.5, 35 17.5"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          initial={prefersReduced ? false : { pathLength: 0, opacity: 0.2 }}
          whileInView={{ pathLength: 1, opacity: 0.75 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.75, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-gold/40 to-gold/80" />
    </div>
  );
};

/**
 * Subtle Thai Ogee Arch SVG Watermark for card backgrounds
 */
export const OgeeArchWatermark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 120 150"
    fill="none"
    className={`pointer-events-none select-none text-gold ${className}`}
  >
    <path
      d="M60 8 C66 28, 98 34, 106 66 L106 144 L14 144 L14 66 C22 34, 54 28, 60 8 Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeOpacity="0.6"
    />
    <path
      d="M60 22 C65 38, 90 43, 96 69 L96 144 M60 22 C55 38, 30 43, 24 69 L24 144"
      stroke="currentColor"
      strokeWidth="1"
      strokeOpacity="0.35"
    />
    <circle cx="60" cy="4" r="2" fill="currentColor" fillOpacity="0.6" />
  </svg>
);

/**
 * Thai Ogee (ซุ้มโค้ง) Portrait Frame Wrapper
 */
interface OgeeFrameProps {
  children: React.ReactNode;
  className?: string;
  aspectClassName?: string;
}

export const OgeeFrame: React.FC<OgeeFrameProps> = ({
  children,
  className = '',
  aspectClassName = 'aspect-[3/4]',
}) => {
  return (
    <div className={`relative ${aspectClassName} ${className}`}>
      <div className="w-full h-full overflow-hidden rounded-t-[44%] rounded-b-sm border border-gold-border/35 bg-bg-alt relative transition-colors duration-300 group-hover:border-gold">
        {children}
      </div>
      {/* Inner hairline ogee arch accent */}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        className="pointer-events-none absolute top-0 left-0 right-0 w-full h-7 text-gold-light/55"
        fill="none"
      >
        <path
          d="M6 31 C8 14, 42 12, 50 3 C58 12, 92 14, 94 31"
          stroke="currentColor"
          strokeWidth="0.9"
        />
      </svg>
    </div>
  );
};

/**
 * Chamfered Manuscript Card Border Container with animated gold hover frame draw
 */
interface ManuscriptBorderProps {
  children: React.ReactNode;
  className?: string;
}

export const ManuscriptBorder: React.FC<ManuscriptBorderProps> = ({
  children,
  className = '',
}) => {
  return (
    <div
      className={`group relative bg-surface border border-gold-border/25 chamfered-frame-body shadow-editorial transition-colors duration-300 hover:border-gold ${className}`}
    >
      {/* Animated corner brackets */}
      <CornerBracket position="top-left" />
      <CornerBracket position="top-right" />
      <CornerBracket position="bottom-left" />
      <CornerBracket position="bottom-right" />

      {/* Top/Bottom hairline draw accent on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-4 right-4 h-[1px] bg-gold scale-x-0 group-hover:scale-x-100 origin-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-4 right-4 h-[1px] bg-gold scale-x-0 group-hover:scale-x-100 origin-center transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
      />

      {children}
    </div>
  );
};

/**
 * Self-drawing vertical Thai golden vine axis for Career Path timelines
 */
export const VineLine: React.FC<{ className?: string }> = ({ className = '' }) => {
  const prefersReduced = useReducedMotion();

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 200"
      preserveAspectRatio="none"
      fill="none"
      className={`pointer-events-none select-none text-gold ${className}`}
    >
      <motion.path
        d="M10 0 C12.5 28, 7.5 56, 10 86 C12.5 116, 7.5 152, 10 200"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeOpacity="0.65"
        strokeLinecap="round"
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0.35 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: prefersReduced ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d="M10 38 C15 35, 16 30, 12 28 C10.5 31, 10 35, 10 38 Z"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.6"
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.85 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: prefersReduced ? 0 : 0.6, delay: 0.2 }}
      />
      <motion.path
        d="M10 108 C5 105, 4 100, 8 98 C9.5 101, 10 105, 10 108 Z"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.6"
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.85 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: prefersReduced ? 0 : 0.6, delay: 0.35 }}
      />
      <motion.path
        d="M10 166 C15 163, 16 158, 12 156 C10.5 159, 10 163, 10 166 Z"
        stroke="currentColor"
        strokeWidth="1"
        strokeOpacity="0.6"
        initial={prefersReduced ? false : { pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 0.85 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: prefersReduced ? 0 : 0.6, delay: 0.45 }}
      />
    </svg>
  );
};


