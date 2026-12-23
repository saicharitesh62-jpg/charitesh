import React from 'react';

export const SAFEPIN_LOGO_SRC = '/src/assets/images/safepin_logo_1798015677471.jpg';

interface SafePinLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  inverted?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<SafePinLogoProps['size']>, { box: string; text: string }> = {
  sm: { box: 'w-8 h-8 rounded-lg', text: 'text-base' },
  md: { box: 'w-9 h-9 rounded-xl', text: 'text-lg' },
  lg: { box: 'w-10 h-10 rounded-xl', text: 'text-xl' },
};

export function SafePinLogo({
  size = 'md',
  showWordmark = true,
  inverted = false,
  className = '',
}: SafePinLogoProps) {
  const { box, text } = SIZE_CLASSES[size];

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className={`${box} overflow-hidden shrink-0 inline-flex items-center justify-center bg-blue-600 shadow-xs ring-1 ${
          inverted ? 'ring-white/25' : 'ring-blue-700/15'
        }`}
      >
        <img
          src={SAFEPIN_LOGO_SRC}
          alt="SafePin logo"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-110"
        />
      </span>
      {showWordmark && (
        <span
          className={`${text} font-bold tracking-tight font-[var(--font-display)] ${
            inverted ? 'text-white' : 'text-slate-900'
          }`}
        >
          SafePin
        </span>
      )}
    </span>
  );
}
