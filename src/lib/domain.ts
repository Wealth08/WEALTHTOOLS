import { Country } from 'country-state-city';
import foreignNumbersCatalog from '../data/foreign-numbers-catalog.json';
import type {
  AdminPermission,
  CargoShipment,
  ForeignNumberCountry,
  ForeignNumberService,
  PlatformPricingConfig,
  ReceiptTemplateType,
  ServicePricesConfig,
  SiteContentConfig,
  SocialLogCategory,
  SocialLogProduct,
  TutorialVideo,
  UserProfile,
} from '../types/wealthtools';

export type {
  ForeignNumberCountry,
  ForeignNumberService,
  PlatformPricingConfig,
  ServicePricesConfig,
  SiteContentConfig,
  SocialLogCategory,
  SocialLogProduct,
  TutorialVideo,
};

export const STATIC_KUDA_BANK = {
  bankName: 'Kuda Bank',
  accountNumber: '2040850986',
  accountName: 'Wealthtools Corporate Account',
} as const;

export const ADMIN_ALERT_EMAIL = 'support@wealthtool.online';

export const SERVICE_PRICES = {
  receipt: 5000,
  flight_ticket: 6000,
  ai_video: 10000,
  consignment_video: 80000,
  cargo_single_use: 10000,
  cargo_custom_build: 150000,
  picture_edit: 4000,
  esimRatePercent: 100,
  boostRatePercent: 100,
  boostCategoryMultipliers: {} as Record<string, number>,
  boostServiceOverrides: {} as Record<string, number>,
  social_logs_from: 6500,
  foreign_number_from: 4500,
  web_agency: {
    ecommerce: 250000,
    corporate: 190000,
    logistics: 150000,
    custom: 200000,
  },
  support: {
    standard_call: 100000,
    face_install: 200000,
    full_body_install: 250000,
  },
} as const;

export const AIRLINE_BRANDS: Array<{
  id: 'emirates' | 'british_airways' | 'qatar' | 'delta' | 'lufthansa' | 'virgin_atlantic';
  name: string;
  iata: string;
  brandColor: string;
  sampleFlight: string;
  logoUrl: string;
}> = [
  { id: 'emirates', name: 'Emirates', iata: 'EK', brandColor: '#D71921', sampleFlight: 'EK004', logoUrl: '/assets/airlines/emirates.png' },
  { id: 'british_airways', name: 'British Airways', iata: 'BA', brandColor: '#075AAA', sampleFlight: 'BA075', logoUrl: '/assets/airlines/british_airways.png' },
  { id: 'qatar', name: 'Qatar Airways', iata: 'QR', brandColor: '#5C0632', sampleFlight: 'QR1408', logoUrl: '/assets/airlines/qatar.png' },
  { id: 'delta', name: 'Delta Air Lines', iata: 'DL', brandColor: '#E01933', sampleFlight: 'DL055', logoUrl: '/assets/airlines/delta.png' },
  { id: 'lufthansa', name: 'Lufthansa', iata: 'LH', brandColor: '#05164D', sampleFlight: 'LH569', logoUrl: '/assets/airlines/lufthansa.png' },
  { id: 'virgin_atlantic', name: 'Virgin Atlantic', iata: 'VS', brandColor: '#E10A0A', sampleFlight: 'VS412', logoUrl: '/assets/airlines/virgin_atlantic.png' },
];

export function getAirlineLogoUrl(id: (typeof AIRLINE_BRANDS)[number]['id']): string {
  return AIRLINE_BRANDS.find((a) => a.id === id)?.logoUrl ?? AIRLINE_BRANDS[0].logoUrl;
}

export type WebAgencyTier = keyof typeof SERVICE_PRICES.web_agency;
export type SupportBookingTier = keyof typeof SERVICE_PRICES.support;

export const SUPPORT_BOOKING_TIERS: Array<{
  tier: SupportBookingTier;
  title: string;
  category: 'video_call' | 'software_install';
  price: number;
  summary: string;
  deliverables: string;
}> = [
  {
    tier: 'standard_call',
    title: 'Standard Video Call Session',
    category: 'video_call',
    price: SERVICE_PRICES.support.standard_call,
    summary: 'Live 1-on-1 screen-share and video strategy session with our technical admin specialist.',
    deliverables: 'Direct Booking · Screen Share · Technical Walkthrough',
  },
  {
    tier: 'face_install',
    title: 'Face Video Call Software Installation',
    category: 'software_install',
    price: SERVICE_PRICES.support.face_install,
    summary: 'Complete remote installation, calibration, and virtual cam routing for face-swap & studio video calls.',
    deliverables: 'Full Setup · Virtual Camera Driver · Live Verification',
  },
  {
    tier: 'full_body_install',
    title: 'Full-Body Video Call Software Installation',
    category: 'software_install',
    price: SERVICE_PRICES.support.full_body_install,
    summary: 'Enterprise workstation installation supporting full-body tracking, GPU pipeline optimization & live testing.',
    deliverables: 'Full-Body Suite · GPU Configuration · Priority Handover',
  },
];

export function getSupportTierPrice(
  tier: SupportBookingTier,
  servicePrices?: ServicePricesConfig
): number {
  return servicePrices ? servicePrices.support[tier] : SERVICE_PRICES.support[tier];
}

export interface WalletValidationResult {
  ok: boolean;
  required: number;
  available: number;
  shortfall: number;
  error?: string;
}

export function validateWalletBalance(
  walletBalance: number,
  serviceCost: number
): WalletValidationResult {
  const safeBalance = Number.isFinite(walletBalance) ? walletBalance : 0;
  const safeCost = Number.isFinite(serviceCost) && serviceCost >= 0 ? serviceCost : 0;

  if (safeBalance < safeCost) {
    const shortfall = Math.max(0, safeCost - safeBalance);
    return {
      ok: false,
      required: safeCost,
      available: safeBalance,
      shortfall,
      error: `Insufficient Funds: This action requires ${formatNGN(safeCost)}, but your wallet balance is ${formatNGN(safeBalance)}. Please fund your wallet with at least ${formatNGN(shortfall)}.`,
    };
  }

  return {
    ok: true,
    required: safeCost,
    available: safeBalance,
    shortfall: 0,
  };
}

export function formatNGN(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₦${safe.toLocaleString('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function canAccessAdminPortal(user: UserProfile | null): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || user.role === 'sub_admin';
}

export function canAccessAdminModule(
  user: UserProfile | null,
  permission: AdminPermission
): boolean {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role === 'sub_admin') {
    return user.permissions.includes(permission);
  }
  return false;
}

export function isWaybillExpired(shipment: Pick<CargoShipment, 'planType' | 'status' | 'linkExpired'>): boolean {
  if (shipment.linkExpired) return true;
  return shipment.planType === 'single_use' && shipment.status === 'delivered';
}

export interface ReceiptFieldDefinition {
  key: string;
  label: string;
  placeholder: string;
  type?: 'text' | 'number' | 'select';
  options?: string[];
  defaultValue: string;
}

export interface ReceiptPlatformMeta {
  id: ReceiptTemplateType;
  name: string;
  subtitle: string;
  category: 'crypto' | 'fiat';
  brandColor: string;
  surfaceTint: string;
  badgeText?: string;
}

export const RECEIPT_PLATFORMS: ReceiptPlatformMeta[] = [
  {
    id: 'binance',
    name: 'Binance',
    subtitle: 'Crypto Pay & Withdrawal',
    category: 'crypto',
    brandColor: '#F0B90B',
    surfaceTint: '#FEF9E7',
    badgeText: 'Popular',
  },
  {
    id: 'okx',
    name: 'OKX Wallet',
    subtitle: 'Crypto Buy & Order Slip',
    category: 'crypto',
    brandColor: '#111827',
    surfaceTint: '#F4F4F5',
    badgeText: 'New',
  },
  {
    id: 'cashapp',
    name: 'CashApp',
    subtitle: 'Instant P2P Transfer',
    category: 'fiat',
    brandColor: '#00D632',
    surfaceTint: '#ECFDF3',
    badgeText: 'Popular',
  },
  {
    id: 'trustwallet',
    name: 'Trust Wallet',
    subtitle: 'On-Chain Delivery',
    category: 'crypto',
    brandColor: '#0500FF',
    surfaceTint: '#EEF2FF',
  },
  {
    id: 'coinbase',
    name: 'Coinbase',
    subtitle: 'Bitcoin & Asset Credit',
    category: 'crypto',
    brandColor: '#0052FF',
    surfaceTint: '#EFF6FF',
    badgeText: 'Popular',
  },
  {
    id: 'paypal',
    name: 'PayPal',
    subtitle: 'Web Payment Receipt',
    category: 'fiat',
    brandColor: '#003087',
    surfaceTint: '#EEF2FF',
  },
  {
    id: 'venmo',
    name: 'Venmo',
    subtitle: 'Peer Payment Credit',
    category: 'fiat',
    brandColor: '#008CFF',
    surfaceTint: '#ECFEFF',
  },
  {
    id: 'zelle',
    name: 'Zelle',
    subtitle: 'Bank-to-Bank USD Transfer',
    category: 'fiat',
    brandColor: '#6D1ED4',
    surfaceTint: '#F5F3FF',
    badgeText: 'New',
  },
  {
    id: 'gcash',
    name: 'GCash',
    subtitle: 'Express Mobile Wallet PHP',
    category: 'fiat',
    brandColor: '#007DFE',
    surfaceTint: '#EFF6FF',
    badgeText: 'New',
  },
  {
    id: 'bank_transfer',
    name: 'Bank Transfer',
    subtitle: 'Corporate & NIP Receipt',
    category: 'fiat',
    brandColor: '#059669',
    surfaceTint: '#ECFDF5',
  },
];

export function getReceiptFieldsForType(templateType: ReceiptTemplateType): ReceiptFieldDefinition[] {
  switch (templateType) {
    case 'binance':
      return [
        { key: 'asset', label: 'Cryptocurrency', placeholder: 'USDT', type: 'select', options: ['USDT', 'BTC', 'ETH', 'USDC', 'SOL', 'BNB'], defaultValue: 'USDT' },
        { key: 'amount', label: 'Amount', placeholder: '2000', defaultValue: '2000' },
        { key: 'recipientName', label: 'Recipient / Store Name', placeholder: 'royal urban store', defaultValue: 'royal urban store' },
        { key: 'recipientId', label: 'Recipient Binance ID / Address', placeholder: '993891536', defaultValue: '993891536' },
        { key: 'orderId', label: 'Order ID', placeholder: '319843815840526489', defaultValue: '319843815840526489' },
        { key: 'paymentMethod', label: 'Payment Method', placeholder: 'Funding Account', type: 'select', options: ['Funding Account', 'Spot Wallet', 'Earn Wallet'], defaultValue: 'Funding Account' },
        { key: 'networkFee', label: 'Network Fee', placeholder: '0.000015 BTC', defaultValue: '0.80 USDT' },
        { key: 'timestamp', label: 'Date & Time', placeholder: '2026-11-13 14:22:08', defaultValue: '2026-11-13 14:22:08' },
      ];
    case 'okx':
      return [
        { key: 'action', label: 'Order Action', placeholder: 'Buy', type: 'select', options: ['Buy', 'Sell', 'Send', 'Receive'], defaultValue: 'Buy' },
        { key: 'asset', label: 'Cryptocurrency', placeholder: 'USDC', type: 'select', options: ['USDC', 'USDT', 'BTC', 'ETH', 'SOL'], defaultValue: 'USDC' },
        { key: 'amountUsd', label: 'USD Value ($)', placeholder: '10', defaultValue: '10' },
        { key: 'tokenAmount', label: 'Crypto Quantity', placeholder: '10', defaultValue: '10' },
        { key: 'tokenPrice', label: 'Asset Price', placeholder: '$1', defaultValue: '$1' },
        { key: 'paymentMethod', label: 'Payment Method', placeholder: 'USD balance', type: 'select', options: ['USD balance', 'Apple Pay', 'Debit Card', 'USDT balance'], defaultValue: 'USD balance' },
        { key: 'status', label: 'Status', placeholder: 'Completed', type: 'select', options: ['Completed', 'Processing'], defaultValue: 'Completed' },
        { key: 'orderId', label: 'Order ID', placeholder: '226111313491810160212', defaultValue: '226111313491810160212' },
        { key: 'networkFee', label: 'Fee', placeholder: '$0', defaultValue: '$0' },
        { key: 'timestamp', label: 'Submitted', placeholder: '11/13/2026, 06:49:19', defaultValue: '11/13/2026, 06:49:19' },
      ];
    case 'cashapp':
      return [
        { key: 'recipientName', label: 'Recipient Full Name', placeholder: 'Gabriel Jordan', defaultValue: 'Gabriel Jordan' },
        { key: 'cashtag', label: 'Recipient $Cashtag', placeholder: '$gabriel', defaultValue: '$gabriel' },
        { key: 'amount', label: 'Amount (USD)', placeholder: '100,000.00', defaultValue: '100,000.00' },
        { key: 'timestamp', label: 'Date & Time Label', placeholder: 'Today at 9:24 PM', defaultValue: 'Today at 9:24 PM' },
        { key: 'source', label: 'Funding Source', placeholder: 'Cash', type: 'select', options: ['Cash', 'Debit Card', 'Bank Balance'], defaultValue: 'Cash' },
        { key: 'identifier', label: 'Transaction Identifier', placeholder: '#RdRyJH8', defaultValue: '#RdRyJH8' },
        { key: 'senderName', label: 'From (Sender)', placeholder: 'Smartbit Operations', defaultValue: 'Smartbit Operations' },
      ];
    case 'trustwallet':
      return [
        { key: 'asset', label: 'Asset Ticker', placeholder: 'BTC', type: 'select', options: ['BTC', 'ETH', 'USDT', 'BNB', 'SOL'], defaultValue: 'BTC' },
        { key: 'recipientAddress', label: 'Sending To Wallet Address', placeholder: 'bc1qg5shlrn7s8x757v6dqvsxv2ql3es63z0xtl6h5', defaultValue: 'bc1qg5shlrn7s8x757v6dqvsxv2ql3es63z0xtl6h5' },
        { key: 'amount', label: 'Fiat Equivalent (USD)', placeholder: '200,000.00', defaultValue: '200,000.00' },
        { key: 'networkFee', label: 'Base / Network Cost', placeholder: '$12.40', defaultValue: '$12.40' },
        { key: 'timestamp', label: 'Date & Time', placeholder: '13 Nov 2026, 14:22', defaultValue: '13 Nov 2026, 14:22' },
      ];
    case 'coinbase':
      return [
        { key: 'asset', label: 'Crypto Asset', placeholder: 'Bitcoin', type: 'select', options: ['Bitcoin', 'Ethereum', 'USDC', 'Solana'], defaultValue: 'Bitcoin' },
        { key: 'amount', label: 'Amount (USD)', placeholder: '35,000.00', defaultValue: '35,000.00' },
        { key: 'confirmations', label: 'Required Confirmations', placeholder: '3', defaultValue: '3' },
        { key: 'sourceLabel', label: 'Source Account Description', placeholder: 'external Bitcoin account', defaultValue: 'external Bitcoin account' },
        { key: 'timestamp', label: 'Date & Time', placeholder: '2026-11-13 14:22 UTC', defaultValue: '2026-11-13 14:22 UTC' },
      ];
    case 'paypal':
      return [
        { key: 'recipientName', label: 'Recipient Name', placeholder: 'Brandon Lewis', defaultValue: 'Brandon Lewis' },
        { key: 'recipientHandle', label: 'Payment To Handle', placeholder: '$BLew1926', defaultValue: '$BLew1926' },
        { key: 'amount', label: 'Amount (USD)', placeholder: '5,000.00', defaultValue: '5,000.00' },
        { key: 'status', label: 'Status', placeholder: 'Completed', type: 'select', options: ['Completed', 'Pending'], defaultValue: 'Completed' },
        { key: 'timestamp', label: 'Date & Time Label', placeholder: 'Today at 6:58 PM', defaultValue: 'Today at 6:58 PM' },
      ];
    case 'venmo':
      return [
        { key: 'senderName', label: 'Payer Full Name', placeholder: 'Frankie Myers', defaultValue: 'Frankie Myers' },
        { key: 'amountWhole', label: 'Dollar Amount', placeholder: '2555', defaultValue: '2555' },
        { key: 'amountCents', label: 'Cents', placeholder: '55', defaultValue: '55' },
        { key: 'note', label: 'Payment Note', placeholder: 'Couch', defaultValue: 'Couch' },
        { key: 'timestamp', label: 'Email Timestamp', placeholder: '12:40 PM', defaultValue: '12:40 PM' },
      ];
    case 'zelle':
      return [
        { key: 'amount', label: 'Amount (USD)', placeholder: '5,000', defaultValue: '5,000' },
        { key: 'recipientName', label: 'To (Recipient)', placeholder: 'Francisco Casanova', defaultValue: 'Francisco Casanova' },
        { key: 'recipientInitials', label: 'Avatar Initials', placeholder: 'FC', defaultValue: 'FC' },
        { key: 'confirmationNumber', label: 'Confirmation #', placeholder: '2551288280', defaultValue: '2551288280' },
        { key: 'fromAccount', label: 'From Account', placeholder: 'Texas Bay Credit Union, Simply Checking, #####8639', defaultValue: 'Texas Bay Credit Union, Simply Checking, #####8639' },
        { key: 'sentDate', label: 'Sent', placeholder: 'Today', defaultValue: 'Today' },
        { key: 'depositedDate', label: 'Deposited', placeholder: 'Today', defaultValue: 'Today' },
        { key: 'speed', label: 'Speed', placeholder: 'Within Minutes', type: 'select', options: ['Within Minutes', 'Instant', '1–3 Business Days'], defaultValue: 'Within Minutes' },
        { key: 'paymentId', label: 'Payment ID', placeholder: '20M0HZKBHB10', defaultValue: '20M0HZKBHB10' },
        { key: 'institutionHeader', label: 'Top Header Label', placeholder: 'CREDIT UNION', defaultValue: 'CREDIT UNION' },
      ];
    case 'gcash':
      return [
        { key: 'recipientMaskedName', label: 'Recipient Name', placeholder: 'J....R C.', defaultValue: 'J....R C.' },
        { key: 'recipientPhone', label: 'Mobile Number', placeholder: '+63 997 101 8465', defaultValue: '+63 997 101 8465' },
        { key: 'amount', label: 'Amount (PHP)', placeholder: '2,100.00', defaultValue: '2,100.00' },
        { key: 'referenceNo', label: 'Ref No.', placeholder: '7032 840 673772', defaultValue: '7032 840 673772' },
        { key: 'ecoGrams', label: 'Carbon Saved', placeholder: '279g', defaultValue: '279g' },
        { key: 'timestamp', label: 'Date & Time', placeholder: 'Nov 5, 2025 5:56 PM', defaultValue: 'Nov 5, 2025 5:56 PM' },
      ];
    case 'bank_transfer':
    default:
      return [
        { key: 'senderBankName', label: 'Issuing / Your Bank Name', placeholder: 'Kuda Bank', defaultValue: 'Kuda Bank' },
        { key: 'receiptTitle', label: 'Receipt Header Title', placeholder: 'NIP Electronic Transfer Receipt', defaultValue: 'NIP Electronic Transfer Receipt' },
        { key: 'currency', label: 'Currency', placeholder: 'NGN', type: 'select', options: ['NGN', 'USD', 'GBP', 'EUR'], defaultValue: 'NGN' },
        { key: 'amount', label: 'Transfer Amount', placeholder: '250,000.00', defaultValue: '250,000.00' },
        { key: 'status', label: 'Transaction Status', placeholder: 'Successful', type: 'select', options: ['Successful', 'Pending', 'Completed'], defaultValue: 'Successful' },
        { key: 'recipientName', label: 'Recipient Account Name', placeholder: 'CHUKWUMA ADEYEMI', defaultValue: 'CHUKWUMA ADEYEMI' },
        { key: 'recipientBank', label: 'Destination Bank', placeholder: 'GTBank', defaultValue: 'GTBank' },
        { key: 'recipientAccount', label: 'Recipient Account Number', placeholder: '2040850986', defaultValue: '2040850986' },
        { key: 'senderName', label: 'Sender Name', placeholder: 'WEALTHTOOLS OPERATIONS LTD', defaultValue: 'WEALTHTOOLS OPERATIONS LTD' },
        { key: 'senderAccount', label: 'Sender Account (Optional)', placeholder: '****4821', defaultValue: '****4821' },
        { key: 'narration', label: 'Narration / Remark', placeholder: 'Digital Infrastructure Retainer', defaultValue: 'Digital Infrastructure Retainer' },
        { key: 'referenceId', label: 'Session / Reference ID', placeholder: 'NIP-009283746152', defaultValue: 'NIP-009283746152' },
        { key: 'timestamp', label: 'Transaction Date', placeholder: '13 Nov 2026, 14:22 WAT', defaultValue: '13 Nov 2026, 14:22 WAT' },
        { key: 'footerNote', label: 'Footer Verification Note', placeholder: 'Electronic receipt generated via internet banking', defaultValue: 'Electronic receipt generated via internet banking' },
      ];
  }
}

export const BANK_RECEIPT_PRESETS: Array<{
  id: string;
  bankName: string;
  shortCode: string;
  accentColor: string;
  receiptTitle: string;
}> = [
  { id: 'kuda', bankName: 'Kuda Bank', shortCode: 'K', accentColor: '#40196D', receiptTitle: 'Transfer Receipt' },
  { id: 'gtbank', bankName: 'Guaranty Trust Bank (GTBank)', shortCode: 'GT', accentColor: '#DD4F05', receiptTitle: 'GTBank Transaction Receipt' },
  { id: 'opay', bankName: 'OPay Digital Bank', shortCode: 'OP', accentColor: '#1DCF9F', receiptTitle: 'OPay Transfer Receipt' },
  { id: 'access', bankName: 'Access Bank', shortCode: 'AB', accentColor: '#003883', receiptTitle: 'AccessMore Transfer Receipt' },
  { id: 'zenith', bankName: 'Zenith Bank', shortCode: 'ZB', accentColor: '#D91E18', receiptTitle: 'Zenith Electronic Receipt' },
  { id: 'moniepoint', bankName: 'Moniepoint MFB', shortCode: 'MP', accentColor: '#0357EE', receiptTitle: 'Moniepoint Payment Receipt' },
  { id: 'uba', bankName: 'United Bank for Africa (UBA)', shortCode: 'UBA', accentColor: '#D61A1F', receiptTitle: 'UBA Instant Transfer Receipt' },
  { id: 'firstbank', bankName: 'First Bank of Nigeria', shortCode: 'FB', accentColor: '#003B6F', receiptTitle: 'FirstMobile Transfer Receipt' },
];

export function getWebAgencyPrice(
  tier: WebAgencyTier,
  servicePrices?: ServicePricesConfig
): number {
  return servicePrices ? servicePrices.web_agency[tier] : SERVICE_PRICES.web_agency[tier];
}

export function pushNavigationHistory<T>(history: T[], current: T, next: T): T[] {
  if (current === next) return history;
  return [...history.slice(-19), current];
}

export function popNavigationHistory<T>(
  history: T[],
  fallback: T
): { previous: T; remaining: T[] } {
  if (history.length === 0) {
    return { previous: fallback, remaining: [] };
  }
  const previous = history[history.length - 1];
  return { previous, remaining: history.slice(0, -1) };
}

export const SOCIAL_LOG_CATEGORIES: SocialLogCategory[] = [
  {
    id: 'facebook',
    name: 'Facebook Accounts',
    tagline: 'Aged USA & UK Profiles · 2FA & Marketplace Ready',
    accentColor: '#1877F2',
    surfaceTint: '#EFF6FF',
    products: [
      { id: 'fb-usa-aged', title: 'Facebook Accounts | Created in Verified | Female | Active Market | Ready to Use', subLabel: 'Facebook Mix Countries', specs: 'Email + Cookie + 2FA Key · High Trust Score', price: 7920, deliveryType: 'instant', stock: 128, minimumOrder: 1 },
      { id: 'fb-bm-ready', title: 'Facebook Marketplace & Ads Ready Profile | USA IP | 2FA Enabled | Full Access', subLabel: 'Marketplace Ready', specs: 'USA/UK IP Warmed · Clean History · Ads & BM Compatible', price: 15840, deliveryType: 'instant', stock: 64, minimumOrder: 1 },
      { id: 'fb-2016-aged', title: 'Facebook Accounts | Aged 2016–2019 | Verified by Email | High Trust Profile', subLabel: 'Aged Accounts', specs: 'Real Friends Activity · Full Recovery Mail Included', price: 24500, deliveryType: 'instant', stock: 34, minimumOrder: 1 },
      { id: 'fb-page-ready', title: 'Facebook Accounts with Fan Page & Business Manager | 2FA + Cookies Included', subLabel: 'Page & BM Profiles', specs: 'Cookies + Auth Token + Backup Codes Included', price: 32400, deliveryType: 'instant', stock: 19, minimumOrder: 1 },
      { id: 'fb-uk-aged', title: 'United Kingdom (UK) Facebook Accounts | 1–3 Years Aged | Verified Email', subLabel: 'UK Profiles', specs: 'Clean UK Residential Registration · Instant Login', price: 14500, deliveryType: 'instant', stock: 41, minimumOrder: 1 },
    ],
  },
  {
    id: 'instagram',
    name: 'Instagram Accounts',
    tagline: 'Aged & Follower-Backed Profiles · Email Included',
    accentColor: '#E1306C',
    surfaceTint: '#FDF2F8',
    products: [
      { id: 'ig-fresh-2fa', title: 'Instagram Accounts | Fresh & Clean | 2FA Enabled + Cookies Included | Blank Profiles | Mixed Country IP', subLabel: 'Instagram Mix Countries', specs: '2FA Key + Raw64 Cookies + Email Access', price: 900, deliveryType: 'instant', stock: 340, minimumOrder: 1 },
      { id: 'ig-1-3m-2fa', title: '1–3 Month Old Instagram with 2FA Key | Verified & Ready to Use', subLabel: 'Aged & Followers', specs: 'Aged 30–90 Days · Clean Bio · 2FA Secret Included', price: 2120, deliveryType: 'instant', stock: 239, minimumOrder: 1 },
      { id: 'ig-threads-combo', title: '1–3 Month Old Instagram + Threads with 2FA Key Verified Profile Picture', subLabel: 'Threads Mix Countries', specs: 'Paired Threads + Instagram Login + Email Included', price: 2590, deliveryType: 'instant', stock: 185, minimumOrder: 1 },
      { id: 'ig-usa-1-3m', title: '1–3 Month Old USA Instagram Accounts with 2FA Key Verified', subLabel: 'Aged & Followers', specs: 'USA Registered IP · Email Included', price: 4230, deliveryType: 'instant', stock: 109, minimumOrder: 1 },
      { id: 'ig-1yr-2fa', title: '1 Year Old Instagram Account with 2FA Key & Profile Picture | High Quality', subLabel: 'Aged Accounts', specs: 'Original Email Included · High Trust Score', price: 18580, deliveryType: 'instant', stock: 48, minimumOrder: 1 },
      { id: 'ig-5k-followers', title: 'Instagram 5K+ Real Followers Profile | Niche Audience | Full Email Access', subLabel: 'Followers', specs: 'Active Niche Audience · Instant Handover', price: 38000, deliveryType: 'instant', stock: 12, minimumOrder: 1 },
    ],
  },
  {
    id: 'threads',
    name: 'Threads',
    tagline: 'Meta Threads Verified Social Profiles',
    accentColor: '#111827',
    surfaceTint: '#F4F4F5',
    products: [
      { id: 'th-usa-active', title: 'Threads Accounts | Email Verified & Included | 2FA Enabled | Partially Filled | Mixed IPs', subLabel: 'Threads Mix Countries', specs: 'Paired Instagram + Full Recovery Access', price: 1590, deliveryType: 'instant', stock: 192, minimumOrder: 1 },
      { id: 'th-outlook-2fa', title: 'Threads Accounts | Email Verified (outlook.com/hotmail.com) | 2FA Included', subLabel: 'Accounts', specs: 'Full Email Access + 2FA Key Included', price: 1850, deliveryType: 'instant', stock: 102, minimumOrder: 1 },
      { id: 'th-usa-sms', title: 'Threads Accounts | Verified by SMS | 2FA Enabled | Registered from USA IPs', subLabel: 'Accounts', specs: 'USA Carrier Verified · Clean History', price: 3700, deliveryType: 'instant', stock: 68, minimumOrder: 1 },
      { id: 'th-taiwan-3m', title: '3 Months Old Threads Taiwan Account | SMS Verified | High Traffic Recommended', subLabel: 'Aged Accounts', specs: '90+ Days Aged · Taiwan Region Profile', price: 4760, deliveryType: 'instant', stock: 98, minimumOrder: 1 },
      { id: 'th-1-2yr-linked', title: '1–2 Years Old Threads Linked with Instagram Accounts | 2FA Key Enabled', subLabel: 'Threads Mix Countries', specs: 'Established Engagement History · Full Control', price: 21120, deliveryType: 'instant', stock: 14, minimumOrder: 1 },
    ],
  },
  {
    id: 'gmail',
    name: 'Gmail Accounts',
    tagline: 'Phone-Verified Aged Google Workspaces',
    accentColor: '#EA4335',
    surfaceTint: '#FEF2F2',
    products: [
      { id: 'gm-pva-usa', title: 'Gmail Accounts | SMS Verified | 2FA Included | Long Life | Mixed Country', subLabel: 'Aged Gmail', specs: 'Recovery Mail + 2021+ Creation Year', price: 1850, deliveryType: 'instant', stock: 295, minimumOrder: 1 },
      { id: 'gm-fresh-pva', title: 'Fresh USA Gmail Accounts | Phone Number & Recovery Included | OTP Live 90 Days', subLabel: 'New Gmail', specs: 'USA IP Created · Clean Device Profile', price: 3700, deliveryType: 'instant', stock: 140, minimumOrder: 1 },
      { id: 'gm-aged-2016', title: 'Buy Aged Gmail Accounts (2016) | SMS Verified & 2FA Enabled | USA IP | Backup Email', subLabel: 'Aged Gmail (9+ Years)', specs: 'Clean Inbox · YouTube & Ads Compatible', price: 12230, deliveryType: 'instant', stock: 45, minimumOrder: 1 },
      { id: 'gm-aged-2013', title: 'Buy Aged Gmail Accounts (2013) | SMS Verified | No Phone Attached | 2FA Enabled', subLabel: 'Aged Gmail', specs: '10+ Years Aged · High Deliverability', price: 15840, deliveryType: 'instant', stock: 24, minimumOrder: 1 },
      { id: 'gm-aged-bundle', title: 'Gmail Aged 5-Pack Bundle | Clean USA/UK Inboxes with Recovery Email', subLabel: 'Bulk Bundle', specs: '5x Mixed USA/UK Clean Inboxes', price: 28000, deliveryType: 'instant', stock: 18, minimumOrder: 1 },
    ],
  },
  {
    id: 'mobile_proxies',
    name: 'Mobile Proxies',
    tagline: 'Dedicated 4G/5G Rotating Carrier IPs',
    accentColor: '#0EA5E9',
    surfaceTint: '#F0F9FF',
    products: [
      { id: 'px-usa-verizon-7d', title: 'USA Mobile Proxy - Verizon 5G | 7 Days', subLabel: 'US Mobile Proxy', specs: 'Unlimited Bandwidth · SOCKS5 / HTTP · Instant Rotation', price: 132000, deliveryType: 'instant', stock: 29, minimumOrder: 1 },
      { id: 'px-usa-7d', title: 'USA 4G/5G Rotating Mobile Proxy (3 Days Trial) | Private Carrier IP', subLabel: 'US Mobile Proxy', specs: 'T-Mobile / AT&T Carrier · Clean ASN', price: 48500, deliveryType: 'instant', stock: 40, minimumOrder: 1 },
      { id: 'px-uk-30d', title: 'UK 4G/5G Dedicated Proxy (30 Days) | EE / Vodafone Carrier', subLabel: 'UK Mobile Proxy', specs: 'Unlimited Data · API IP Rotation Link', price: 185000, deliveryType: 'manual', stock: 15, minimumOrder: 1 },
    ],
  },
  {
    id: 'youtube',
    name: 'YouTube Accounts & Channels',
    tagline: 'Aged & Monetization-Ready Creator Channels',
    accentColor: '#FF0000',
    surfaceTint: '#FEF2F2',
    products: [
      { id: 'yt-sms-blank', title: 'YouTube™ Accounts | SMS Verified | Blank Channel | Random Country', subLabel: 'Channels', specs: 'Clean Standing · Ready for Brand Uploads', price: 15840, deliveryType: 'instant', stock: 201, minimumOrder: 1 },
      { id: 'yt-2fa-mix', title: 'YouTube Accounts | Premium Quality | SMS & 2FA Verified | Blank Channel | Mixed Country', subLabel: 'Channels', specs: '2FA Secret + Recovery Email Included', price: 13200, deliveryType: 'instant', stock: 38, minimumOrder: 1 },
      { id: 'yt-strong-new', title: 'YouTube Accounts | Strong Quality | SMS Verified | Additional Email Included', subLabel: 'Channels', specs: 'New Channel · MIX Country · Instant Access', price: 20600, deliveryType: 'instant', stock: 12, minimumOrder: 1 },
      { id: 'yt-1k-subs', title: 'YouTube Channel | SMS Verified | Real 1000+ Subscribers | No Warnings or Strikes', subLabel: 'YouTube With Views and Videos', specs: 'Few Uploads · Running Channel · Full Transfer', price: 92400, deliveryType: 'manual', stock: 7, minimumOrder: 1 },
      { id: 'yt-2k-subs', title: 'YouTube Channel | SMS Verified | Real 2000+ Subscribers | Clean Channel', subLabel: 'YouTube With Views and Videos', specs: 'Organic Growth · Monetization Eligible', price: 116160, deliveryType: 'manual', stock: 3, minimumOrder: 1 },
    ],
  },
  {
    id: 'google_voice',
    name: 'Google Voice Accounts',
    tagline: 'Active USA Numbers on Clean Gmail',
    accentColor: '#10B981',
    surfaceTint: '#ECFDF5',
    products: [
      { id: 'gv-usa-fresh', title: 'Google Voice (GV) Account | 3 Month to 1 Year | Fully Activated | USA Number | 2FA Included | Fresh Account', subLabel: 'PVA', specs: 'Ready for Calls, SMS & Verification · 2FA Included', price: 15840, deliveryType: 'instant', stock: 19, minimumOrder: 1 },
      { id: 'gv-2006-2021', title: 'Google Voice (GV) Accounts | 2006–2021 Creation | Fully Activated | USA IP | Recovery Email & 2FA Included', subLabel: 'PVA', specs: 'Male/Female Profiles · State-Specific Area Code', price: 34320, deliveryType: 'instant', stock: 7, minimumOrder: 1 },
      { id: 'gv-2017-2025', title: 'Google Voice (GV) Accounts | 2017–2025 Creation | Fully Activated | USA IP | Recovery Email & 2FA Added', subLabel: 'PVA', specs: 'Full Gmail + GV Number Control', price: 26400, deliveryType: 'instant', stock: 5, minimumOrder: 1 },
      { id: 'gv-premium-stable', title: 'Premium Old & Fresh Google Voice (GV) Accounts | US Number | Strong & Stable Quality', subLabel: 'PVA', specs: 'High-Retention Carrier Allocation', price: 31680, deliveryType: 'instant', stock: 4, minimumOrder: 1 },
    ],
  },
  {
    id: 'talkatone',
    name: 'Talkatone Accounts',
    tagline: 'US/Canada VoIP Number Profiles',
    accentColor: '#2563EB',
    surfaceTint: '#EFF6FF',
    products: [
      { id: 'tk-usa-ready', title: 'Talkatone USA Account | US-Based Profile | Login & Password Details Included', subLabel: 'New Accounts', specs: 'Login Credentials + Recovery Email', price: 8450, deliveryType: 'instant', stock: 18, minimumOrder: 1 },
      { id: 'tk-usa-aged', title: 'Talkatone USA Accounts | Aged & Active | Ready for Access | US Registered', subLabel: 'New Accounts', specs: 'Warm US VoIP Line · Ready for SMS/Calls', price: 8980, deliveryType: 'instant', stock: 9, minimumOrder: 1 },
    ],
  },
  {
    id: 'textplus',
    name: 'TextPlus Accounts',
    tagline: 'US SMS & Calling VoIP Accounts',
    accentColor: '#059669',
    surfaceTint: '#ECFDF5',
    products: [
      { id: 'tp-usa-ready', title: 'TextPlus Accounts | Long-Term Access | Premium High Quality | Ready to Use | USA', subLabel: 'New Accounts', specs: 'Full Access · Clean Device Fingerprint', price: 4760, deliveryType: 'instant', stock: 19, minimumOrder: 1 },
    ],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Accounts',
    tagline: 'Aged Personal & Business Session Accounts',
    accentColor: '#25D366',
    surfaceTint: '#ECFDF5',
    products: [
      { id: 'wa-mixed-no2fa', title: 'WhatsApp Accounts | Mixed Countries | No 2FA Enabled | Email Included | Login via Email Verification Code', subLabel: 'Accounts', specs: 'Ready to Use · Instant Delivery', price: 6870, deliveryType: 'instant', stock: 27, minimumOrder: 1 },
      { id: 'wa-usa-session', title: 'US USA Number For WhatsApp Accounts | Premium Quality | Email Included | No 2FA', subLabel: 'Accounts', specs: 'Email Verification Code Login · Ready to Use', price: 7660, deliveryType: 'instant', stock: 16, minimumOrder: 1 },
      { id: 'wa-ca-plus1', title: 'CA Canada [+1] WhatsApp Accounts | Email Included | No 2FA | Instant Delivery', subLabel: 'Accounts', specs: 'Email Link Login · Clean Canadian Line', price: 7130, deliveryType: 'instant', stock: 8, minimumOrder: 1 },
      { id: 'wa-de-plus49', title: 'DE Germany [+49] Number For WhatsApp Accounts | Premium Quality | Email Included', subLabel: 'Accounts', specs: 'Email Verification Code Login · EU Carrier', price: 13200, deliveryType: 'instant', stock: 9, minimumOrder: 1 },
      { id: 'wa-uk-physical-60d', title: '60 Long Life GB UK (+44) Real Physical SIM WhatsApp Accounts | Email Link TAC Login', subLabel: 'Accounts', specs: 'Pre-Registered · 60-Day Long Life Number', price: 31680, deliveryType: 'manual', stock: 9, minimumOrder: 1 },
    ],
  },
  {
    id: 'telegram',
    name: 'Telegram Accounts',
    tagline: 'USA, UK & EU Session / TData Accounts',
    accentColor: '#0088CC',
    surfaceTint: '#F0F9FF',
    products: [
      { id: 'tg-mix-portable', title: 'Telegram Accounts | Male or Female | Portable Version | Registered by Mixed Countries', subLabel: 'Account', specs: 'Partially Filled Profiles · TData Format', price: 5280, deliveryType: 'instant', stock: 201, minimumOrder: 1 },
      { id: 'tg-usa-2024-aged', title: 'Telegram Accounts | Aged Since 2024 | USA Phone Verified | Portable Version | US', subLabel: 'Aged', specs: '2FA Enabled · Instant Login Code', price: 15320, deliveryType: 'instant', stock: 173, minimumOrder: 1 },
      { id: 'tg-usa-portable', title: 'Telegram Accounts | United States Phone Verified | Portable Version | USA', subLabel: 'Account', specs: 'Male & Female · Session + TData', price: 2510, deliveryType: 'instant', stock: 152, minimumOrder: 1 },
      { id: 'tg-uk-portable', title: 'Telegram Accounts | United Kingdom Phone Verified | Portable Version | UK', subLabel: 'Account', specs: '2FA Included · High Trust UK SIM', price: 6340, deliveryType: 'instant', stock: 118, minimumOrder: 1 },
      { id: 'tg-usa-1yr-nospam', title: 'Telegram Accounts | USA +1 Phone Verified | 1+ Year Aged | No Spam Block | 2FA Enabled', subLabel: 'Account', specs: 'TDATA + SESSION Format Included', price: 2640, deliveryType: 'instant', stock: 56, minimumOrder: 1 },
      { id: 'tg-aged-2019-usa', title: 'Telegram Accounts | Aged Since 2019 | USA Phone Verified | 2FA Enabled | Portable Version', subLabel: 'Aged', specs: 'High Spam-Score Tolerance · Full Handover', price: 87120, deliveryType: 'instant', stock: 15, minimumOrder: 1 },
    ],
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    tagline: 'Creator Fund & TikTok Shop Eligible Accounts',
    accentColor: '#0A0A0A',
    surfaceTint: '#F4F4F5',
    products: [
      { id: 'tt-mix-email', title: 'TikTok Accounts | Verified by Email | Email Included in Package | Partially Filled | MIX IP', subLabel: 'Accounts', specs: 'Male or Female · Ready to Use', price: 8240, deliveryType: 'instant', stock: 273, minimumOrder: 1 },
      { id: 'tt-autoreg-asia', title: 'TikTok Accounts | Auto-Reg | Asia IP | Email Verified & Included | MIX Gender | Token', subLabel: 'Accounts', specs: 'Instant Token + Email Credentials', price: 960, deliveryType: 'instant', stock: 238, minimumOrder: 1 },
      { id: 'tt-usa-female', title: 'USA TikTok Accounts | Female | Email Verified & Included | USA IP Registered | Ready to Use', subLabel: 'Accounts', specs: 'USA Registered · Email Included', price: 2170, deliveryType: 'instant', stock: 71, minimumOrder: 1 },
      { id: 'tt-6m-2fa', title: '6 Months Old TikTok Accounts with 2FA Key | Warmed Profile', subLabel: 'Accounts', specs: '2FA Secret + Original Mail Included', price: 7920, deliveryType: 'instant', stock: 28, minimumOrder: 1 },
      { id: 'tt-bm-usa', title: 'TikTok Business Manager | USA | 3 Ads Managers + 1 Personal | USD | 0% VAT | Postpay', subLabel: 'Advertiser', specs: 'Verified Agency BM · Full Billing Control', price: 48320, deliveryType: 'manual', stock: 10, minimumOrder: 1 },
    ],
  },
  {
    id: 'twitter_x',
    name: 'Twitter/X Accounts',
    tagline: 'Aged X Profiles with Auth Token & 2FA',
    accentColor: '#111827',
    surfaceTint: '#F4F4F5',
    products: [
      { id: 'tw-softreg-2fa', title: 'Twitter Accounts | Token Enabled | 2FA Included | Email Included | Mixed IP | Fresh 2026', subLabel: 'Softreg', specs: 'Auth Token + 2FA Key + Mail Access', price: 430, deliveryType: 'instant', stock: 566, minimumOrder: 1 },
      { id: 'tw-outlook-cookies', title: 'Twitter Accounts | Email Verified Outlook Email | 2FA + (Base64) Cookies Included | MIX IP', subLabel: 'Softreg', specs: 'Empty Profile · Instant Token Login', price: 1060, deliveryType: 'instant', stock: 482, minimumOrder: 1 },
      { id: 'tw-aged-2021', title: 'Twitter Accounts | Registered in 2021 | Verified by Outlook/Hotmail | Email Included', subLabel: 'Aged', specs: 'Warm History · Clean Shadowban Check', price: 13200, deliveryType: 'instant', stock: 92, minimumOrder: 1 },
      { id: 'tw-aged-2017', title: 'Premium Twitter/X Accounts - Aged & Established High-Quality Profiles | Global Access', subLabel: 'Aged', specs: 'Auth Token + Email + 2FA Included', price: 5280, deliveryType: 'instant', stock: 70, minimumOrder: 1 },
      { id: 'tw-aged-2013', title: 'Twitter Accounts | Registered in 2013 | Verified by Email | Hotmail Included', subLabel: 'Aged', specs: '12+ Years Aged · Rare Vintage Handle', price: 10560, deliveryType: 'instant', stock: 55, minimumOrder: 1 },
    ],
  },
  {
    id: 'reddit',
    name: 'Reddit Accounts',
    tagline: 'High-Karma & Aged Community Accounts',
    accentColor: '#FF4500',
    surfaceTint: '#FFF7ED',
    products: [
      { id: 'rd-2024-usa', title: 'Reddit Accounts | Registered in 2024 | Verified by Email (Email Included) | USA IP', subLabel: 'Aged', specs: 'Clean Post History · Original Email', price: 13180, deliveryType: 'instant', stock: 943, minimumOrder: 1 },
      { id: 'rd-2025-fresh', title: 'Reddit Accounts | Registered in 2025–2026 | Verified Emails | Registered from USA IP', subLabel: 'Aged', specs: 'Ready for Subreddit Posting', price: 270, deliveryType: 'instant', stock: 457, minimumOrder: 1 },
      { id: 'rd-karma-250', title: 'Reddit Accounts | Verified by Email (Email Included) | Post Karma 250+ | USA IP', subLabel: 'Karma', specs: 'Organic Comment & Post Karma', price: 31680, deliveryType: 'instant', stock: 43, minimumOrder: 1 },
      { id: 'rd-karma-500-eu', title: 'Reddit Accounts | Post Karma 500–700 | Registered from EU IP', subLabel: 'Karma', specs: 'Verified Email + High CQS Score', price: 60720, deliveryType: 'instant', stock: 17, minimumOrder: 1 },
      { id: 'rd-karma-1k', title: 'Reddit Accounts | 1000+ Post Karma | Aged 2021–2023 | Verified Email | USA IP', subLabel: 'Karma', specs: 'Clean Post History · Verified Email', price: 79200, deliveryType: 'instant', stock: 6, minimumOrder: 1 },
    ],
  },
  {
    id: 'discord',
    name: 'Discord Accounts',
    tagline: 'Phone & Email Verified Aged Nitro Accounts',
    accentColor: '#5865F2',
    surfaceTint: '#EEF2FF',
    products: [
      { id: 'dc-2022-sms', title: 'Discord Accounts | 2022 Registered | SMS Verified | Original Email & Token Included', subLabel: 'Account', specs: 'Partially Filled Profiles · Full Access', price: 13200, deliveryType: 'instant', stock: 103, minimumOrder: 1 },
      { id: 'dc-2018-2025', title: 'Discord Accounts | 2018–2025 Registered | SMS & Email Verified | 2FA Included', subLabel: 'Account', specs: 'With Included Email · Instant Token', price: 15840, deliveryType: 'instant', stock: 58, minimumOrder: 1 },
      { id: 'dc-aged-token', title: 'Discord Accounts | USA IP | Registered 2024 | SMS & Email Verified | Token Included', subLabel: 'Account', specs: 'Mail + SMS Verified · Instant Token', price: 4700, deliveryType: 'instant', stock: 43, minimumOrder: 1 },
      { id: 'dc-nitro-3m', title: 'Discord Nitro - 3 Month TRIAL + 2 BOOST Key GLOBAL', subLabel: 'Discord Nitro', specs: 'Instant Digital Redemption Key', price: 26350, deliveryType: 'instant', stock: 14, minimumOrder: 1 },
    ],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn Accounts',
    tagline: 'USA/EU Professional Profiles with Connections',
    accentColor: '#0A66C2',
    surfaceTint: '#EFF6FF',
    products: [
      { id: 'li-2-3m-2fa', title: 'LinkedIn Account | 2–3 Month Old | Verified with Outlook/Hotmail | 2FA Added', subLabel: 'Aged LinkedIn', specs: 'Partial Profile Added · Mixed Geo', price: 6340, deliveryType: 'instant', stock: 229, minimumOrder: 1 },
      { id: 'li-female-usa', title: 'LinkedIn Accounts | Email Verified | Female | Empty Profile | 2FA Included | USA IP', subLabel: 'New Accounts', specs: 'Ready to Use · Original Email Included', price: 3960, deliveryType: 'instant', stock: 143, minimumOrder: 1 },
      { id: 'li-4m-10conn', title: 'About 4 Months+ Old LinkedIn Account | 10+ Connections | Email Verified | 2FA', subLabel: 'LinkedIn With Connections', specs: 'Warm Activity · Instant Login', price: 18480, deliveryType: 'instant', stock: 19, minimumOrder: 1 },
      { id: 'li-usa-500', title: 'LinkedIn USA 500+ Connections | Aged Profile + Linked Gmail + Cookies', subLabel: 'LinkedIn With Connections', specs: 'Cookies + Linked Gmail + Clean Bio', price: 42240, deliveryType: 'manual', stock: 11, minimumOrder: 1 },
    ],
  },
  {
    id: 'snapchat',
    name: 'Snapchat Accounts',
    tagline: 'High Snapscore & Aged USA Accounts',
    accentColor: '#CA8A04',
    surfaceTint: '#FEFCE8',
    products: [
      { id: 'sc-new-email', title: 'Snapchat.com Accounts | Verified by Email (Email Included) | New Accounts', subLabel: 'Account', specs: 'Male & Female · Instant Login', price: 3960, deliveryType: 'instant', stock: 50, minimumOrder: 1 },
      { id: 'sc-outlook', title: 'Snapchat Accounts | Outlook Mail Recovery Verified | Clean Device History', subLabel: 'Account', specs: 'Ready for Immediate Login', price: 2640, deliveryType: 'instant', stock: 27, minimumOrder: 1 },
      { id: 'sc-10k-score', title: 'Snapchat Accounts | 10K Snapscore | Email Verified | Email Included', subLabel: 'Account', specs: 'Verified Recovery · High Trust', price: 31680, deliveryType: 'instant', stock: 12, minimumOrder: 1 },
      { id: 'sc-1k-followers', title: 'Snapchat Accounts | 1000+ Followers | Email Verified | Mixed Country IP', subLabel: 'Account', specs: 'Profile Photo Added · Full Access', price: 42240, deliveryType: 'instant', stock: 8, minimumOrder: 1 },
      { id: 'sc-2yr-usa', title: 'Snapchat Account - 2 Years Old | USA Female Name | Photo Uploaded | Mail Verified', subLabel: 'Account', specs: 'Aged US Identity · Full Control', price: 52800, deliveryType: 'instant', stock: 6, minimumOrder: 1 },
    ],
  },
  {
    id: 'pinterest',
    name: 'Pinterest Accounts',
    tagline: 'Aged Business & Creator Pin Accounts',
    accentColor: '#E60023',
    surfaceTint: '#FEF2F2',
    products: [
      { id: 'pi-ready-mix', title: 'Pinterest Accounts | Ready to Use | Email Verified (Working & Included) | MIX IP Registered', subLabel: 'Accounts', specs: 'Empty Profile · Clean Standing', price: 1850, deliveryType: 'instant', stock: 99, minimumOrder: 1 },
      { id: 'pi-biz-aged', title: 'PINTEREST | Account Registration Date 2020–2023 | Mail Included (Rambler.ru Access)', subLabel: 'Accounts', specs: 'Aged 2–5 Years · SEO Ready', price: 2590, deliveryType: 'instant', stock: 69, minimumOrder: 1 },
    ],
  },
  {
    id: 'dating_apps',
    name: 'Dating App Accounts',
    tagline: 'Verified Hinge, Bumble, Grindr & Topface Profiles',
    accentColor: '#EC4899',
    surfaceTint: '#FDF2F8',
    products: [
      { id: 'da-topface-male', title: 'Topface | Accounts | Gender: Male | Dating Site Topface.com | Ready to Use', subLabel: 'Accounts', specs: 'Login & Password Included', price: 1320, deliveryType: 'instant', stock: 182, minimumOrder: 1 },
      { id: 'da-dating-com', title: 'Dating.com Accounts | Verified by Email | Email Included in Package', subLabel: 'Accounts', specs: 'Full Email Access · Instant Delivery', price: 7920, deliveryType: 'instant', stock: 66, minimumOrder: 1 },
      { id: 'da-grindr-uk', title: 'Fresh Grindr Accounts | Direct Login | UK Verified | Instant Access', subLabel: 'Apps', specs: 'Phone Verified · Clean Session', price: 2120, deliveryType: 'instant', stock: 41, minimumOrder: 1 },
      { id: 'da-grindr-us-uk', title: 'Direct Login Grindr Accounts | USA & UK Phone Verified | No Email Required', subLabel: 'Apps', specs: 'Instant App Access', price: 3700, deliveryType: 'instant', stock: 31, minimumOrder: 1 },
      { id: 'da-eharmony', title: 'eHarmony Dating Accounts | Ready-to-Login Profiles | Verified Access | Details Included', subLabel: 'Accounts', specs: 'High-Trust US/EU Profiles', price: 79200, deliveryType: 'manual', stock: 4, minimumOrder: 1 },
    ],
  },
  {
    id: 'indeed',
    name: 'Indeed Accounts',
    tagline: 'Employer & Recruiter Verified Profiles',
    accentColor: '#2557A7',
    surfaceTint: '#EFF6FF',
    products: [
      { id: 'in-mix-fresh', title: 'Professional Indeed Account | Email Included (@outlook.com/hotmail.com) | Mix IP Registered', subLabel: 'New Accounts', specs: 'Clean Candidate / Recruiter Ready', price: 2640, deliveryType: 'instant', stock: 162, minimumOrder: 1 },
      { id: 'in-2019-us', title: 'Professional Indeed Account Setup for Employers & Recruiters | Aged 2019 | US IP', subLabel: 'New Accounts', specs: 'Email Included @outlook/hotmail', price: 11620, deliveryType: 'instant', stock: 135, minimumOrder: 1 },
      { id: 'in-2020-us', title: 'Professional Indeed Account Setup for Employers & Recruiters | Aged 2020 | US IP', subLabel: 'New Accounts', specs: 'Clean US Company Setup + Mail', price: 10830, deliveryType: 'instant', stock: 123, minimumOrder: 1 },
      { id: 'in-2021-us', title: 'Professional Indeed Account Setup for Employers & Recruiters | Aged 2021 | US IP', subLabel: 'New Accounts', specs: 'Full Email Access Included', price: 9770, deliveryType: 'instant', stock: 107, minimumOrder: 1 },
      { id: 'in-employer-usa', title: 'Professional Indeed Account Setup for Employers & Recruiters | Aged 2018 | US IP', subLabel: 'New Accounts', specs: 'High-Trust Employer History', price: 12410, deliveryType: 'instant', stock: 93, minimumOrder: 1 },
    ],
  },
  {
    id: 'quora',
    name: 'Quora Accounts',
    tagline: 'Aged Contributor & Traffic Accounts',
    accentColor: '#B92B27',
    surfaceTint: '#FEF2F2',
    products: [
      { id: 'qu-2026-verified', title: 'Quora Accounts – Verified | 2026 Created | Secure Email Access | Ready Access', subLabel: 'Account', specs: 'Clean Profile · Instant Credentials', price: 24030, deliveryType: 'instant', stock: 25, minimumOrder: 1 },
      { id: 'qu-aged-2019', title: 'Quora Accounts | Premium Quality | Email Verified | Full Email Access | Random Country', subLabel: 'Account', specs: 'America / Europe / Australia IPs', price: 7920, deliveryType: 'instant', stock: 8, minimumOrder: 1 },
    ],
  },
  {
    id: 'vpn_premium',
    name: 'VPN Premium',
    tagline: 'IPVanish, Swiss VPN & Surfshark Licenses',
    accentColor: '#6D28D9',
    surfaceTint: '#F5F3FF',
    products: [
      { id: 'vpn-ipvanish-2yr', title: 'IPVanish VPN | Premium Subscription 2025–2027', subLabel: 'Accounts', specs: 'Multi-Device License · Instant Access', price: 52800, deliveryType: 'instant', stock: 300, minimumOrder: 1 },
      { id: 'vpn-ipvanish-1m', title: 'Get IPVanish VPN Premium Subscription | 1-Month Plan | Instant Delivery', subLabel: 'Accounts', specs: 'Private Credentials · Unlimited Devices', price: 7920, deliveryType: 'instant', stock: 267, minimumOrder: 1 },
      { id: 'vpn-swiss-12m', title: 'Swiss VPN Premium Plan | 12-Month Access | Fast, Private & Secure', subLabel: 'Accounts', specs: 'No-Log Encryption · Global Servers', price: 39600, deliveryType: 'instant', stock: 21, minimumOrder: 1 },
      { id: 'vpn-surfshark-2m', title: 'Surfshark VPN Premium – Unlimited Devices | 2-Month Trial Key | Global Access', subLabel: 'Accounts', specs: 'Private Activation Key', price: 18480, deliveryType: 'instant', stock: 6, minimumOrder: 1 },
    ],
  },
  {
    id: 'netflix',
    name: 'Netflix Accounts & Gift Cards',
    tagline: 'Private UHD 4K Profiles & USA Gift Cards',
    accentColor: '#E50914',
    surfaceTint: '#FEF2F2',
    products: [
      { id: 'nf-uhd-30d', title: 'Netflix Premium 1-Month Shared Account | Works in Any Country | Instant Delivery', subLabel: 'Account', specs: '4K UHD Streaming · Zero Geo-Lock', price: 15820, deliveryType: 'instant', stock: 6213, minimumOrder: 1 },
      { id: 'nf-giftcard-20', title: 'Netflix Gift Card USA | $20 USD Balance | Digital Code Only | Delivered Instantly', subLabel: 'Gift Card', specs: 'Usable on USA Region Accounts', price: 60700, deliveryType: 'instant', stock: 100, minimumOrder: 1 },
    ],
  },
  {
    id: 'twitch',
    name: 'Twitch',
    tagline: 'Affiliate-Ready & Aged Streamer Accounts',
    accentColor: '#9146FF',
    surfaceTint: '#F5F3FF',
    products: [
      { id: 'twc-premium-25-26', title: 'Premium Twitch.tv Accounts | Created 2025 - 2026 | Login & Password | Email Not Confirmed | USA Registered IP | Ready to Use', subLabel: 'Twitch Accounts', specs: 'USA Registered IP · Instant Login', price: 2380, deliveryType: 'instant', stock: 504, minimumOrder: 1 },
      { id: 'twc-2024-token', title: 'Twitch Accounts | Created 2024 | Login & Password | Token & ID Included | 2 Years Old | Ready to Use', subLabel: 'Twitch Accounts', specs: 'Token & ID Included · Clean Profile', price: 1060, deliveryType: 'instant', stock: 153, minimumOrder: 1 },
      { id: 'twc-2026-mixed', title: 'Twitch 2026 Accounts | Email Not Confirmed | Mixed IP', subLabel: 'Twitch Accounts', specs: 'Fresh Verified Login · Ready to Stream', price: 1060, deliveryType: 'instant', stock: 98, minimumOrder: 1 },
    ],
  },
];

export type SocialProductSort = 'stock_desc' | 'price_asc' | 'price_desc';

export function filterSocialCategories(
  query: string,
  categories: SocialLogCategory[] = SOCIAL_LOG_CATEGORIES
): SocialLogCategory[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return categories;
  return categories.filter(
    (cat) =>
      cat.name.toLowerCase().includes(clean) ||
      cat.tagline.toLowerCase().includes(clean) ||
      cat.products.some(
        (p) => p.title.toLowerCase().includes(clean) || p.subLabel.toLowerCase().includes(clean)
      )
  );
}

export function filterSocialProducts(
  products: SocialLogProduct[],
  query: string
): SocialLogProduct[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return products;
  return products.filter(
    (p) =>
      p.title.toLowerCase().includes(clean) ||
      p.subLabel.toLowerCase().includes(clean) ||
      p.specs.toLowerCase().includes(clean)
  );
}

export function sortSocialProducts(
  products: SocialLogProduct[],
  sortBy: SocialProductSort
): SocialLogProduct[] {
  const copy = [...products];
  if (sortBy === 'price_asc') {
    return copy.sort((a, b) => a.price - b.price);
  }
  if (sortBy === 'price_desc') {
    return copy.sort((a, b) => b.price - a.price);
  }
  return copy.sort((a, b) => b.stock - a.stock);
}

export const FOREIGN_CATALOG_VERSION = 3;

export function applyTieredPriceMarkup(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return amount <= 5000 ? Math.round(amount * 1.5) : Math.round(amount * 1.3);
}

const CURATED_FOREIGN_COUNTRIES: Record<
  string,
  { areaCodes: string[]; oneTimePrice: number; availableCount: number; priority: number }
> = {
  US: { areaCodes: ['415', '212', '305', '646', '310'], oneTimePrice: 4500, availableCount: 1420, priority: 1 },
  US_V: { areaCodes: ['415', '646', '305', '213'], oneTimePrice: 3500, availableCount: 1650, priority: 2 },
  GB: { areaCodes: ['7700', '7911', '7458'], oneTimePrice: 5500, availableCount: 890, priority: 3 },
  NG: { areaCodes: ['803', '809', '812'], oneTimePrice: 3500, availableCount: 980, priority: 4 },
  AU_V: { areaCodes: ['412', '488', '421'], oneTimePrice: 5200, availableCount: 410, priority: 5 },
  FR: { areaCodes: ['612', '645', '782'], oneTimePrice: 6200, availableCount: 380, priority: 6 },
  DE: { areaCodes: ['151', '176', '160'], oneTimePrice: 6000, availableCount: 415, priority: 7 },
  NL: { areaCodes: ['612', '648', '684'], oneTimePrice: 6500, availableCount: 295, priority: 8 },
  JP: { areaCodes: ['90', '80', '70'], oneTimePrice: 6400, availableCount: 360, priority: 9 },
  IN: { areaCodes: ['981', '982', '991'], oneTimePrice: 3800, availableCount: 1120, priority: 10 },
  BR: { areaCodes: ['119', '219', '319'], oneTimePrice: 4600, availableCount: 530, priority: 11 },
  PH: { areaCodes: ['917', '997', '905'], oneTimePrice: 4500, availableCount: 740, priority: 12 },
  GH: { areaCodes: ['244', '553', '208'], oneTimePrice: 4200, availableCount: 410, priority: 13 },
  KE: { areaCodes: ['712', '722', '733'], oneTimePrice: 4200, availableCount: 390, priority: 14 },
  ZA: { areaCodes: ['823', '724', '619'], oneTimePrice: 4800, availableCount: 450, priority: 15 },
  MX: { areaCodes: ['551', '331', '811'], oneTimePrice: 4900, availableCount: 480, priority: 16 },
  ES: { areaCodes: ['612', '644', '699'], oneTimePrice: 5800, availableCount: 340, priority: 17 },
  IT: { areaCodes: ['320', '347', '338'], oneTimePrice: 5900, availableCount: 355, priority: 18 },
};

const DIAL_CODE_FALLBACKS: Record<string, string> = {
  AX: '+358',
  AU_V: '+61',
  US_V: '+1',
  BA: '+387',
  HK: '+852',
  MO: '+853',
  TW: '+886',
  SZ: '+268',
};

function normalizeDialCode(rawPhoneCode: string | undefined, code: string): string {
  if (DIAL_CODE_FALLBACKS[code] && !rawPhoneCode) {
    return DIAL_CODE_FALLBACKS[code];
  }
  const firstToken = (rawPhoneCode || '').split(',')[0]?.trim() || '';
  if (!firstToken) return DIAL_CODE_FALLBACKS[code] || '+1';
  const cleaned = firstToken.replace(/\s+/g, '');
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

function deterministicCountryHash(iso: string): number {
  let h = 0;
  for (let i = 0; i < iso.length; i += 1) {
    h = (h * 31 + iso.charCodeAt(i)) % 100000;
  }
  return h;
}

const RAW_COUNTRIES_BY_ISO = new Map(
  Country.getAllCountries().map((c) => [c.isoCode.toUpperCase(), c])
);

interface RawForeignCatalogJson {
  countries: Array<{ id: number; name: string; code: string; flag: string }>;
  services: Array<{ id: number; name: string; price: number }>;
}

const PARSED_FOREIGN_CATALOG = foreignNumbersCatalog as RawForeignCatalogJson;

export const FOREIGN_NUMBER_COUNTRIES: ForeignNumberCountry[] = PARSED_FOREIGN_CATALOG.countries
  .map((entry) => {
    const cleanCode = entry.code.trim().toUpperCase();
    const baseIso = cleanCode.replace(/_V$/, '');
    const meta = RAW_COUNTRIES_BY_ISO.get(baseIso);
    const curated = CURATED_FOREIGN_COUNTRIES[cleanCode];
    const hash = deterministicCountryHash(cleanCode);
    const fallbackArea = String(200 + (hash % 750));
    const baseOtpPrice = curated ? curated.oneTimePrice : 4000 + (hash % 7) * 500;
    return {
      id: entry.id,
      code: cleanCode,
      name: entry.name.trim(),
      flag: entry.flag,
      dialCode: normalizeDialCode(meta?.phonecode, cleanCode),
      areaCodes: curated ? [...curated.areaCodes] : [fallbackArea, String(300 + (hash % 600))],
      oneTimePrice: applyTieredPriceMarkup(baseOtpPrice),
      availableCount: curated ? curated.availableCount : 90 + (hash % 420),
    };
  })
  .sort((a, b) => {
    const pa = CURATED_FOREIGN_COUNTRIES[a.code]?.priority ?? 9999;
    const pb = CURATED_FOREIGN_COUNTRIES[b.code]?.priority ?? 9999;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });

export const FOREIGN_NUMBER_SERVICES: ForeignNumberService[] = PARSED_FOREIGN_CATALOG.services.map(
  (svc) => ({
    id: String(svc.id),
    apiId: svc.id,
    name: svc.name.trim(),
    surcharge: Math.max(0, Math.round(Number(svc.price) || 0)),
  })
);

export function filterForeignCountries(
  query: string,
  countries: ForeignNumberCountry[] = FOREIGN_NUMBER_COUNTRIES
): ForeignNumberCountry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return countries;
  const cleanNumeric = clean.replace(/^#/, '');
  return countries.filter(
    (c) =>
      c.name.toLowerCase().includes(clean) ||
      c.code.toLowerCase().includes(clean) ||
      c.dialCode.toLowerCase().includes(clean) ||
      (typeof c.id === 'number' && String(c.id).includes(cleanNumeric))
  );
}

export function filterForeignServices(
  query: string,
  services: ForeignNumberService[] = FOREIGN_NUMBER_SERVICES
): ForeignNumberService[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return services;
  const cleanNumeric = clean.replace(/^#/, '');
  return services.filter(
    (s) =>
      s.name.toLowerCase().includes(clean) ||
      s.id.toLowerCase().includes(clean) ||
      s.id.toLowerCase().includes(cleanNumeric) ||
      (typeof s.apiId === 'number' && String(s.apiId).includes(cleanNumeric))
  );
}

export function applyBulkZeroServicePrice(
  services: ForeignNumberService[],
  targetPrice: number
): ForeignNumberService[] {
  const safePrice = Math.max(0, Math.round(Number(targetPrice) || 0));
  return services.map((s) => (s.surcharge === 0 ? { ...s, surcharge: safePrice } : s));
}

export function scaleForeignServiceSurcharges(
  services: ForeignNumberService[],
  percent: number
): ForeignNumberService[] {
  const safePercent = Math.max(0, Number(percent) || 0);
  return services.map((s) => ({
    ...s,
    surcharge: Math.max(0, Math.round((s.surcharge * safePercent) / 100)),
  }));
}

export function scaleForeignCountryPrices(
  countries: ForeignNumberCountry[],
  percent: number
): ForeignNumberCountry[] {
  const safePercent = Math.max(0, Number(percent) || 0);
  return countries.map((c) => ({
    ...c,
    oneTimePrice: Math.max(0, Math.round((c.oneTimePrice * safePercent) / 100)),
  }));
}

export function calculateForeignNumberPrice(
  countryCode: string,
  serviceId: string,
  countries: ForeignNumberCountry[] = FOREIGN_NUMBER_COUNTRIES,
  services: ForeignNumberService[] = FOREIGN_NUMBER_SERVICES
): number {
  const listCountries = countries.length > 0 ? countries : FOREIGN_NUMBER_COUNTRIES;
  const listServices = services.length > 0 ? services : FOREIGN_NUMBER_SERVICES;
  const country = listCountries.find((c) => c.code === countryCode) || listCountries[0];
  const service =
    listServices.find((s) => s.id === serviceId || String(s.apiId || '') === serviceId) ||
    listServices[0];

  return country.oneTimePrice + service.surcharge;
}

export function formatForeignPhoneNumber(
  countryCode: string,
  seedSuffix?: number,
  countries: ForeignNumberCountry[] = FOREIGN_NUMBER_COUNTRIES
): string {
  const listCountries = countries.length > 0 ? countries : FOREIGN_NUMBER_COUNTRIES;
  const country = listCountries.find((c) => c.code === countryCode) || listCountries[0];
  const area = country.areaCodes[0] || '415';
  const rand =
    typeof seedSuffix === 'number'
      ? Math.abs(seedSuffix)
      : Math.floor(1000000 + Math.random() * 8999999);
  const digits = String(rand).padStart(7, '4').slice(0, 7);
  if (country.dialCode === '+1') {
    return `${country.dialCode} (${area}) ${digits.slice(0, 3)}-${digits.slice(3, 7)}`;
  }
  return `${country.dialCode} ${area} ${digits.slice(0, 3)} ${digits.slice(3, 7)}`;
}

export const FOREIGN_NUMBER_CODE_TTL_MS = 5 * 60 * 1000;

export function getForeignNumberExpiresAtMs(
  createdAt: string,
  expiresAt?: string | null
): number {
  if (expiresAt) {
    const parsed = Date.parse(expiresAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const createdMs = Date.parse(createdAt);
  return (Number.isFinite(createdMs) ? createdMs : Date.now()) + FOREIGN_NUMBER_CODE_TTL_MS;
}

export function isForeignNumberExpired(
  createdAt: string,
  expiresAt?: string | null,
  nowMs: number = Date.now()
): boolean {
  return nowMs >= getForeignNumberExpiresAtMs(createdAt, expiresAt);
}

export function canCheckForeignNumberSms(
  params: {
    createdAt: string;
    expiresAt?: string | null;
    smsCode?: string | null;
    codeConsumed?: boolean;
  },
  nowMs: number = Date.now()
): boolean {
  if (params.codeConsumed) return false;
  if (typeof params.smsCode === 'string' && params.smsCode.trim().length > 0) return false;
  return !isForeignNumberExpired(params.createdAt, params.expiresAt, nowMs);
}

export function formatCountdownMs(msRemaining: number): string {
  const clamped = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createDefaultSiteContent(): SiteContentConfig {
  return {
    siteName: 'Wealthtools',
    brandTagline: 'SaaS & Digital Agency Platform',
    supportEmail: ADMIN_ALERT_EMAIL,
    whatsappUrl: 'https://wa.me/2349036592361',
    telegramUrl: 'https://t.me/wealthtoolssupport',
    heroHeadline: 'Everything you need to create,',
    heroHighlight: 'in one place.',
    heroSubtitle:
      'Digital receipt engineering, flight boarding passes, consignment videos, global cargo tracking, and agency builds from one wallet-backed platform.',
    heroPrimaryCta: 'Get Started',
    sectionFeaturesTitle: 'What can you do?',
    sectionFeaturesSubtitle: 'Pick what you need and get started.',
    sectionTrustTitle: 'Simple. Secure. Reliable.',
    sectionTrustSubtitle:
      'We make it easy to access the services you need, with the security and support you can trust.',
    kudaBankName: STATIC_KUDA_BANK.bankName,
    kudaAccountNumber: STATIC_KUDA_BANK.accountNumber,
    kudaAccountName: STATIC_KUDA_BANK.accountName,
    footerAbout:
      'All-in-one digital services, SMS verification numbers, global eSIM connectivity, receipt templates, and bespoke agency production backed by instant NGN wallet execution.',
    footerCopyright: `© ${new Date().getFullYear()} Wealthtools. All rights reserved.`,
    footerSupportText: '24/7 Verified Support & Instant Wallet Fulfillment',
    announcementBanner: '',
    consignmentShowcaseVideoUrl: '',
    consignmentShowcaseTitle: 'Consignment Video Sample Showcase',
    pictureShowcaseBeforeUrl: '',
    pictureShowcaseAfterUrl: '',
    pictureShowcaseTitle: 'Studio Retouching Showcase',
    trackingBaseUrl: '',
  };
}

export function createDefaultTutorials(): TutorialVideo[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'tut-seed-wallet',
      title: 'HOW TO FUND YOUR WALLET ON WEALTHTOOLS',
      category: 'Wallet Funding',
      description: 'Step-by-step walkthrough of funding your wallet via Kuda Bank and verifying your deposit.',
      videoUrl: '',
      durationLabel: '01:15',
      createdAt: now,
    },
    {
      id: 'tut-seed-numbers',
      title: 'HOW TO BUY FOREIGN NUMBERS & CHECK OTP IN 5 MIN',
      category: 'Foreign Numbers',
      description: 'Choose any world country & service provider, get your number instantly, and retrieve your 5-minute OTP code.',
      videoUrl: '',
      durationLabel: '01:30',
      createdAt: now,
    },
    {
      id: 'tut-seed-receipts',
      title: 'HOW TO GENERATE RECEIPTS, FLIGHTS & ESIM PROFILES',
      category: 'Receipts & eSIM',
      description: 'Generate clean watermark-free receipts, flight passes, and instant global eSIM QR profiles.',
      videoUrl: '',
      durationLabel: '01:45',
      createdAt: now,
    },
  ];
}

export function extractYouTubeEmbedUrl(url: string): string | null {
  const clean = url.trim();
  if (!clean) return null;
  const match = clean.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/
  );
  return match?.[1] ? `https://www.youtube.com/embed/${match[1]}?rel=0` : null;
}

export function createDefaultPricingConfig(): PlatformPricingConfig {
  return {
    foreignCatalogVersion: FOREIGN_CATALOG_VERSION,
    servicePrices: {
      receipt: SERVICE_PRICES.receipt,
      flight_ticket: SERVICE_PRICES.flight_ticket,
      ai_video: SERVICE_PRICES.ai_video,
      consignment_video: SERVICE_PRICES.consignment_video,
      cargo_single_use: SERVICE_PRICES.cargo_single_use,
      cargo_custom_build: SERVICE_PRICES.cargo_custom_build,
      picture_edit: SERVICE_PRICES.picture_edit,
      esimRatePercent: 100,
      boostRatePercent: 100,
      boostCategoryMultipliers: {},
      boostServiceOverrides: {},
      web_agency: { ...SERVICE_PRICES.web_agency },
      support: { ...SERVICE_PRICES.support },
    },
    socialCategories: SOCIAL_LOG_CATEGORIES.map((cat) => ({
      ...cat,
      products: cat.products.map((p) => ({ ...p })),
    })),
    foreignCountries: FOREIGN_NUMBER_COUNTRIES.map((c) => ({
      ...c,
      areaCodes: [...c.areaCodes],
    })),
    foreignServices: FOREIGN_NUMBER_SERVICES.map((s) => ({ ...s })),
    siteContent: createDefaultSiteContent(),
    tutorials: createDefaultTutorials(),
  };
}
