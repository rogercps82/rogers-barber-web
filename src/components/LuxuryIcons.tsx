import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

/**
 * Refined modern ultra-thin hairline geometric icons (luxury watchmaker / editorial aesthetic).
 */
export function RazorIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 19 14.5 8.5" />
      <path d="M13 7 19.5 4.5 21 6 14.5 12.5" />
      <circle cx="13.8" cy="10.2" r="0.8" fill="currentColor" stroke="none" />
      <path d="M6.5 20.5 3.5 17.5" />
    </svg>
  );
}

export function CrownMinimalIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m3 16.5 2.4-8.5 4.6 4.2L12 6l2 6.2 4.6-4.2L21 16.5" />
      <path d="M4.5 19.5h15" />
    </svg>
  );
}

export function DiamondAccent({ size = 12, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 1 13.5 8 8 15 2.5 8Z" />
    </svg>
  );
}

export function ShearsMinimalIcon({ size = 20, className = '' }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="6.2" cy="6.2" r="2.7" />
      <circle cx="6.2" cy="17.8" r="2.7" />
      <path d="M8.3 8.1 20 18.2" />
      <path d="M8.3 15.9 20 5.8" />
    </svg>
  );
}

export function LuxuryIconFrame({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D8B874]/25 bg-gradient-to-br from-[#D8B874]/14 to-transparent text-[#F4DDA6] shadow-[inset_0_1px_0_rgba(244,221,166,0.16)] ${className}`}
    >
      {children}
    </span>
  );
}
