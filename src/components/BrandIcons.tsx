import React from 'react';
import type { ReceiptTemplateType } from '../types/wealthtools';

interface IconProps {
  size?: number;
  className?: string;
}

export const BinanceBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <path d="M16 4L10.3 9.7L12.4 11.8L16 8.2L19.6 11.8L21.7 9.7L16 4Z" fill="#F0B90B" />
    <path d="M7.6 12.4L5.5 14.5L7.6 16.6L9.7 14.5L7.6 12.4Z" fill="#F0B90B" />
    <path d="M16 12.4L12.4 16L16 19.6L19.6 16L16 12.4Z" fill="#F0B90B" />
    <path d="M24.4 12.4L22.3 14.5L24.4 16.6L26.5 14.5L24.4 12.4Z" fill="#F0B90B" />
    <path d="M16 23.8L12.4 20.2L10.3 22.3L16 28L21.7 22.3L19.6 20.2L16 23.8Z" fill="#F0B90B" />
  </svg>
);

export const OkxBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.2" />
    {/* Pixelated O (3x3 hollow) */}
    <rect x="4.5" y="11.5" width="7.5" height="9" fill="#0A0A0A" />
    <rect x="7" y="14" width="2.5" height="4" fill="#FFFFFF" />
    {/* Pixelated K */}
    <rect x="13.2" y="11.5" width="2.4" height="9" fill="#0A0A0A" />
    <rect x="15.6" y="14.7" width="2.1" height="2.6" fill="#0A0A0A" />
    <rect x="17.7" y="11.5" width="2.2" height="3.2" fill="#0A0A0A" />
    <rect x="17.7" y="17.3" width="2.2" height="3.2" fill="#0A0A0A" />
    {/* Pixelated X */}
    <rect x="21.1" y="11.5" width="2.2" height="3.1" fill="#0A0A0A" />
    <rect x="25.5" y="11.5" width="2.2" height="3.1" fill="#0A0A0A" />
    <rect x="23.3" y="14.6" width="2.2" height="2.8" fill="#0A0A0A" />
    <rect x="21.1" y="17.4" width="2.2" height="3.1" fill="#0A0A0A" />
    <rect x="25.5" y="17.4" width="2.2" height="3.1" fill="#0A0A0A" />
  </svg>
);

export const CashAppBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#00D632" />
    <path
      d="M17.2 8.2L17.9 6.2H15.8L15.1 8.2C12.9 8.5 11.5 9.9 11.5 11.8C11.5 14.1 13.4 15.1 15.8 15.8C17.8 16.4 18.4 17 18.4 18.1C18.4 19.4 17.2 20.3 15.5 20.3C14 20.3 12.6 19.7 11.6 18.8L10.2 21.1C11.3 22 12.7 22.6 14.2 22.8L13.5 25H15.6L16.3 22.8C18.8 22.5 20.6 21 20.6 18.5C20.6 16 18.8 14.9 16.2 14.2C14.3 13.6 13.7 13.1 13.7 12.1C13.7 11 14.6 10.3 16 10.3C17.3 10.3 18.4 10.8 19.3 11.5L20.7 9.4C19.8 8.7 18.6 8.3 17.2 8.2Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const TrustWalletBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="twGrad" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0500FF" />
        <stop offset="100%" stopColor="#00C4FF" />
      </linearGradient>
    </defs>
    <path
      d="M16 4L26 8.2V15.4C26 21.6 21.7 26.8 16 28.5C10.3 26.8 6 21.6 6 15.4V8.2L16 4Z"
      fill="url(#twGrad)"
    />
    <path
      d="M16 8.4L22.2 11V15.3C22.2 19.5 19.6 23.1 16 24.4C12.4 23.1 9.8 19.5 9.8 15.3V11L16 8.4Z"
      stroke="#FFFFFF"
      strokeWidth="2.1"
      strokeLinejoin="round"
    />
  </svg>
);

export const CoinbaseBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#0052FF" />
    <path
      d="M16 7.5C11.3 7.5 7.5 11.3 7.5 16C7.5 20.7 11.3 24.5 16 24.5C19.8 24.5 23 22 24.1 18.5H19.4C18.6 19.8 17.4 20.6 16 20.6C13.5 20.6 11.6 18.5 11.6 16C11.6 13.5 13.5 11.4 16 11.4C17.4 11.4 18.6 12.2 19.4 13.5H24.1C23 10 19.8 7.5 16 7.5Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const PayPalBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <path
      d="M10.4 26L11.7 18.4H15.8C20.2 18.4 23.3 15.9 24 11.7C24.5 8.5 22.3 6.2 18.4 6.2H11.2C10.5 6.2 9.9 6.7 9.8 7.4L7 25.1C6.9 25.6 7.3 26 7.8 26H10.4Z"
      fill="#003087"
    />
    <path
      d="M13.5 27.6L14.5 21.4H18C21.8 21.4 24.7 19.1 25.3 15.2C25.7 12.7 24.4 10.8 22 10.3C21.6 13.9 18.7 16.5 14.8 16.5H11.8L10.3 26.8C10.2 27.2 10.5 27.6 11 27.6H13.5Z"
      fill="#0079C1"
    />
  </svg>
);

export const VenmoBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#008CFF" />
    <path
      d="M22.2 8.2C22.7 9.1 22.9 10 22.9 11.2C22.9 15 19.7 19.9 17.1 23.4H11.5L9.3 9.7L14.2 9.2L15.4 18.6C16.6 16.7 18 13.8 18 11.6C18 10.4 17.8 9.6 17.5 8.9L22.2 8.2Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const ZelleBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#6D1ED4" />
    {/* Signature Zelle dollar-Z bars + Z stroke */}
    <rect x="14.5" y="5.5" width="3" height="3.5" fill="#FFFFFF" />
    <rect x="14.5" y="23" width="3" height="3.5" fill="#FFFFFF" />
    <path
      d="M9.5 8.8H22.5V11.6L13.7 20.4H22.5V23.4H9.5V20.6L18.3 11.8H9.5V8.8Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const GcashBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.2" />
    {/* Outer GCash blue ring */}
    <path
      d="M20.2 10.5C18.6 8.9 16.4 8 14 8C9.6 8 6 11.6 6 16C6 20.4 9.6 24 14 24C16.4 24 18.6 23.1 20.2 21.5"
      stroke="#007DFE"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
    {/* Bold navy inner G */}
    <path
      d="M18.3 12.7C17.2 11.6 15.7 11 14 11C11.2 11 9 13.2 9 16C9 18.8 11.2 21 14 21C16.5 21 18.5 19.3 18.9 17H14.5V14.7H21.2C21.3 15.1 21.4 15.6 21.4 16C21.4 20.1 18.1 23.4 14 23.4"
      stroke="#0038A8"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Signature wireless signal arcs */}
    <path d="M22.2 12.6C23.2 13.6 23.7 14.8 23.7 16C23.7 17.2 23.2 18.4 22.2 19.4" stroke="#60A5FA" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M24.6 10.4C26.1 11.9 27 13.9 27 16C27 18.1 26.1 20.1 24.6 21.6" stroke="#60A5FA" strokeWidth="2.1" strokeLinecap="round" />
  </svg>
);

export const BankTransferBrandIcon: React.FC<IconProps> = ({ size = 28, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#059669" />
    <path d="M16 7L25 11.5V13.5H7V11.5L16 7Z" fill="#FFFFFF" />
    <rect x="9" y="15" width="2.8" height="7.5" fill="#FFFFFF" />
    <rect x="14.6" y="15" width="2.8" height="7.5" fill="#FFFFFF" />
    <rect x="20.2" y="15" width="2.8" height="7.5" fill="#FFFFFF" />
    <rect x="7" y="23.5" width="18" height="2" rx="1" fill="#FFFFFF" />
  </svg>
);

export const WhatsAppBrandIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#25D366" />
    <path
      d="M16.03 7.2C11.18 7.2 7.24 11.12 7.24 15.96C7.24 17.7 7.75 19.34 8.63 20.72L7.72 24.06L11.15 23.16C12.48 23.91 14.01 24.34 15.65 24.34H16.03C20.88 24.34 24.82 20.42 24.82 15.58C24.82 10.94 20.88 7.2 16.03 7.2ZM20.89 19.55C20.68 20.14 19.67 20.68 19.2 20.75C18.77 20.81 18.23 20.84 17.64 20.65C17.27 20.53 16.79 20.37 16.19 20.11C13.66 19.01 12.01 16.46 11.88 16.29C11.75 16.12 10.85 14.92 10.85 13.68C10.85 12.44 11.5 11.83 11.73 11.58C11.96 11.33 12.23 11.27 12.4 11.27C12.57 11.27 12.74 11.27 12.88 11.28C13.04 11.29 13.25 11.22 13.46 11.73C13.68 12.26 14.2 13.5 14.26 13.63C14.33 13.76 14.37 13.91 14.28 14.08C14.2 14.25 14.15 14.35 14.03 14.5C13.9 14.65 13.76 14.84 13.65 14.96C13.52 15.09 13.38 15.23 13.54 15.5C13.7 15.77 14.24 16.66 15.05 17.38C16.09 18.31 16.96 18.6 17.23 18.74C17.5 18.88 17.66 18.85 17.82 18.67C17.98 18.49 18.51 17.87 18.69 17.6C18.87 17.33 19.06 17.37 19.31 17.46C19.56 17.55 20.9 18.21 21.17 18.35C21.44 18.49 21.62 18.56 21.69 18.68C21.76 18.8 21.76 19.38 20.89 19.55Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const TelegramBrandIcon: React.FC<IconProps> = ({ size = 24, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#229ED9" />
    <path
      d="M23.6 9.4L20.8 22.6C20.6 23.5 20.1 23.7 19.3 23.3L15.1 20.2L13.1 22.1C12.9 22.3 12.7 22.5 12.2 22.5L12.5 18.2L20.3 11.2C20.6 10.9 20.2 10.7 19.8 11L10.2 17L6.1 15.7C5.2 15.4 5.2 14.8 6.3 14.4L22.3 8.2C23.1 7.9 23.8 8.4 23.6 9.4Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const ReceiptPlatformIcon: React.FC<{
  type: ReceiptTemplateType;
  size?: number;
}> = ({ type, size = 32 }) => {
  switch (type) {
    case 'binance':
      return <BinanceBrandIcon size={size} />;
    case 'okx':
      return <OkxBrandIcon size={size} />;
    case 'cashapp':
      return <CashAppBrandIcon size={size} />;
    case 'trustwallet':
      return <TrustWalletBrandIcon size={size} />;
    case 'coinbase':
      return <CoinbaseBrandIcon size={size} />;
    case 'paypal':
      return <PayPalBrandIcon size={size} />;
    case 'venmo':
      return <VenmoBrandIcon size={size} />;
    case 'zelle':
      return <ZelleBrandIcon size={size} />;
    case 'gcash':
      return <GcashBrandIcon size={size} />;
    case 'bank_transfer':
    default:
      return <BankTransferBrandIcon size={size} />;
  }
};
