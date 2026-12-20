import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ADMIN_ALERT_EMAIL,
  applyTieredPriceMarkup,
  calculateForeignNumberPrice,
  canAccessAdminModule,
  canAccessAdminPortal,
  canCheckForeignNumberSms,
  createDefaultPricingConfig,
  createDefaultSiteContent,
  createDefaultTutorials,
  FOREIGN_CATALOG_VERSION,
  FOREIGN_NUMBER_CODE_TTL_MS,
  formatForeignPhoneNumber,
  getSupportTierPrice,
  getWebAgencyPrice,
  isWaybillExpired,
  STATIC_KUDA_BANK,
  SUPPORT_BOOKING_TIERS,
  validateWalletBalance,
  type SupportBookingTier,
  type WebAgencyTier,
} from './src/lib/domain';
import {
  buildEsimActivationDetails,
  getPlansForCountry,
} from './src/lib/esim';
import {
  calculateBoostOrderCost,
  getBoostQuantityBounds,
} from './src/lib/boost';
import {
  AcctwaveApiError,
  buildAcctwaveOrderPayload,
  createAcctwaveClient,
  mapAcctwaveStatusToOrderStatus,
  maskApiKey,
  normalizeAcctwaveServices,
} from './src/lib/acctwave';
import {
  buildSupabaseRedirectUrl,
  createSupabaseAnonClient,
  createSupabaseServiceClient,
  getSupabaseEnvConfig,
  mapSupabaseAuthError,
  resolvePortalAccess,
  resolveUserDisplayName,
  type AuthPortalScope,
} from './src/lib/supabaseAuth';
import {
  hydrateDatabaseFromSupabase,
  splitStateForSupabase,
  syncDatabaseToSupabase,
  type PersistedDatabaseState,
} from './src/lib/supabaseDb';
import {
  attachResponseFlushGuard,
  createStateFlushController,
  isVercelEnvironment,
  resolveDataDir,
  shouldFlushAfterRequest,
  shouldHydrateBeforeRequest,
} from './src/lib/serverlessRuntime';
import { generateRandomShareToken } from './src/lib/cargo';
import {
  buildFlutterwaveTxRef,
  createFlutterwaveStandardPayment,
  FlutterwaveApiError,
  getFlutterwaveEnvConfig,
  validateFlutterwaveVerificationResult,
  verifyFlutterwaveTransaction,
  verifyFlutterwaveWebhookHash,
} from './src/lib/flutterwave';
import type {
  AdminPermission,
  BoostServiceItem,
  CargoCheckpointType,
  CargoCustomsStatus,
  CargoFreightMode,
  CargoShipment,
  EmailNotificationLog,
  FlutterwavePaymentIntent,
  ForeignNumberCountry,
  ForeignNumberService,
  ModuleKey,
  PlatformPricingConfig,
  ReceiptTemplate,
  ServiceOrder,
  ServicePricesConfig,
  SiteContentConfig,
  SocialLogCategory,
  TutorialVideo,
  UserProfile,
  WalletFundingRequest,
  WalletTransaction,
} from './src/types/wealthtools';

interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface ServerIntegrationsState {
  acctwaveApiKey?: string;
  acctwaveLastSyncedAt?: string;
  acctwaveCachedServices?: BoostServiceItem[];
}

interface DatabaseState {
  users: StoredUser[];
  sessions: Record<string, string>; // token -> userId
  pendingSignupNames?: Record<string, string>;
  walletZeroNormalizedV1?: boolean;
  fundingRequests: WalletFundingRequest[];
  flutterwavePayments?: FlutterwavePaymentIntent[];
  transactions: WalletTransaction[];
  orders: ServiceOrder[];
  receiptTemplates: ReceiptTemplate[];
  cargoShipments: CargoShipment[];
  emailLogs: EmailNotificationLog[];
  pricingConfig: PlatformPricingConfig;
  integrations?: ServerIntegrationsState;
}

const isVercelRuntime = isVercelEnvironment();
const DATA_DIR = resolveDataDir();
const DB_PATH = path.join(DATA_DIR, 'wealthtools-db.json');
const TUTORIALS_DIR = path.join(DATA_DIR, 'tutorials');
const MEDIA_DIR = path.join(DATA_DIR, 'media');
const BOOST_CATALOG_PATH = path.resolve(process.cwd(), 'public', 'data', 'boost-services.json');

const FALLBACK_BOOST_CATALOG: BoostServiceItem[] = (() => {
  try {
    if (fs.existsSync(BOOST_CATALOG_PATH)) {
      return JSON.parse(fs.readFileSync(BOOST_CATALOG_PATH, 'utf-8')) as BoostServiceItem[];
    }
  } catch {
    // ignore
  }
  return [];
})();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
}

function createSeedState(): DatabaseState {
  const now = new Date().toISOString();
  const demoUserId = 'usr-demo-001';
  const superAdminId = 'usr-super-001';
  const subAdminId = 'usr-sub-001';

  const demoUser: StoredUser = {
    id: demoUserId,
    email: 'alex@wealthtools.io',
    fullName: 'Alex Mercer',
    role: 'user',
    permissions: [],
    walletBalance: 0,
    emailVerified: true,
    createdAt: now,
    passwordHash: '',
  };

  const superAdmin: StoredUser = {
    id: superAdminId,
    email: 'fubarawealth06@gmail.com',
    fullName: 'Fubara Wealth',
    role: 'super_admin',
    permissions: [
      'funding',
      'receipts',
      'ai_video',
      'consignment_video',
      'cargo',
      'flight',
      'web_agency',
      'support',
      'picture_edit',
      'social_logs',
      'foreign_numbers',
      'esim',
      'boost_account',
      'tutorials',
      'site_settings',
    ],
    walletBalance: 0,
    emailVerified: true,
    createdAt: now,
    passwordHash: process.env.ADMIN_BOOT_PASSWORD ? hashPassword(process.env.ADMIN_BOOT_PASSWORD) : '',
  };

  const subAdmin: StoredUser = {
    id: subAdminId,
    email: 'ops@wealthtools.io',
    fullName: 'Logistics Sub-Admin',
    role: 'sub_admin',
    permissions: ['cargo', 'receipts'],
    walletBalance: 0,
    emailVerified: true,
    createdAt: now,
    passwordHash: '',
  };

  const defaultTemplates: ReceiptTemplate[] = [
    {
      id: 'tpl-binance-default',
      name: 'Binance Payment & Crypto Receipt',
      templateType: 'binance',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'amount', label: 'Amount', x: 380, y: 270, fontSize: 40, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'recipientName', label: 'To', x: 690, y: 410, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'recipientId', label: 'Recipient ID', x: 690, y: 440, fontSize: 13, fontWeight: '500', align: 'right', color: '#525252' },
        { key: 'orderId', label: 'Order ID', x: 690, y: 505, fontSize: 14, fontWeight: '500', align: 'right', color: '#0A0A0A' },
        { key: 'paymentMethod', label: 'Payment Method', x: 690, y: 570, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'networkFee', label: 'Network Fee', x: 690, y: 635, fontSize: 14, fontWeight: '500', align: 'right', color: '#0A0A0A' },
        { key: 'timestamp', label: 'Date & Time', x: 690, y: 700, fontSize: 14, fontWeight: '500', align: 'right', color: '#525252' },
      ],
    },
    {
      id: 'tpl-okx-default',
      name: 'OKX Wallet Crypto Order Receipt',
      templateType: 'okx',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'amountUsd', label: 'USD Value', x: 380, y: 214, fontSize: 40, fontWeight: '700', align: 'center', color: '#111827' },
        { key: 'tokenAmount', label: 'Quantity', x: 380, y: 256, fontSize: 22, fontWeight: '500', align: 'center', color: '#6B7280' },
        { key: 'orderId', label: 'Order ID', x: 676, y: 838, fontSize: 21, fontWeight: '500', align: 'right', color: '#4B5563' },
        { key: 'timestamp', label: 'Submitted', x: 704, y: 906, fontSize: 21, fontWeight: '500', align: 'right', color: '#4B5563' },
      ],
    },
    {
      id: 'tpl-cashapp-default',
      name: 'CashApp P2P Transfer Receipt',
      templateType: 'cashapp',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'recipientName', label: 'Recipient', x: 380, y: 205, fontSize: 22, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'cashtag', label: 'Cashtag', x: 380, y: 235, fontSize: 15, fontWeight: '500', align: 'center', color: '#525252' },
        { key: 'amount', label: 'Amount', x: 380, y: 318, fontSize: 48, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'timestamp', label: 'Timestamp', x: 380, y: 356, fontSize: 15, fontWeight: '500', align: 'center', color: '#525252' },
        { key: 'source', label: 'Source', x: 690, y: 580, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'identifier', label: 'Identifier', x: 690, y: 645, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'senderName', label: 'From', x: 690, y: 710, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
      ],
    },
    {
      id: 'tpl-trustwallet-default',
      name: 'Trust Wallet On-Chain Receipt',
      templateType: 'trustwallet',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'recipientAddress', label: 'Sending to', x: 56, y: 220, fontSize: 14, fontWeight: '600', align: 'left', color: '#0A0A0A' },
        { key: 'amount', label: 'You got', x: 690, y: 330, fontSize: 18, fontWeight: '700', align: 'right', color: '#0A0A0A' },
        { key: 'networkFee', label: 'Base cost', x: 690, y: 380, fontSize: 15, fontWeight: '500', align: 'right', color: '#525252' },
        { key: 'timestamp', label: 'Date', x: 690, y: 430, fontSize: 14, fontWeight: '500', align: 'right', color: '#525252' },
      ],
    },
    {
      id: 'tpl-coinbase-default',
      name: 'Coinbase Confirmation Receipt',
      templateType: 'coinbase',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'amount', label: 'Amount', x: 380, y: 340, fontSize: 28, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'timestamp', label: 'Date & Time', x: 380, y: 610, fontSize: 14, fontWeight: '500', align: 'center', color: '#525252' },
      ],
    },
    {
      id: 'tpl-paypal-default',
      name: 'PayPal Web Receipt',
      templateType: 'paypal',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'recipientName', label: 'Recipient', x: 380, y: 215, fontSize: 24, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'recipientHandle', label: 'Handle', x: 380, y: 248, fontSize: 16, fontWeight: '500', align: 'center', color: '#525252' },
        { key: 'amount', label: 'Amount', x: 380, y: 370, fontSize: 48, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'timestamp', label: 'Date & Time', x: 380, y: 416, fontSize: 15, fontWeight: '500', align: 'center', color: '#525252' },
      ],
    },
    {
      id: 'tpl-venmo-default',
      name: 'Venmo Email Transfer Receipt',
      templateType: 'venmo',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'senderName', label: 'Payer', x: 380, y: 340, fontSize: 20, fontWeight: '600', align: 'center', color: '#0A0A0A' },
        { key: 'amountWhole', label: 'Amount', x: 380, y: 420, fontSize: 48, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'note', label: 'Note', x: 380, y: 470, fontSize: 18, fontWeight: '500', align: 'center', color: '#525252' },
        { key: 'timestamp', label: 'Time', x: 690, y: 185, fontSize: 13, fontWeight: '500', align: 'right', color: '#525252' },
      ],
    },
    {
      id: 'tpl-zelle-default',
      name: 'Zelle Bank Transfer Receipt',
      templateType: 'zelle',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'amount', label: 'Amount', x: 380, y: 294, fontSize: 44, fontWeight: '700', align: 'center', color: '#1F2937' },
        { key: 'recipientName', label: 'To', x: 118, y: 556, fontSize: 22, fontWeight: '700', align: 'left', color: '#111827' },
        { key: 'confirmationNumber', label: 'Confirmation #', x: 380, y: 468, fontSize: 18, fontWeight: '600', align: 'center', color: '#1F2937' },
      ],
    },
    {
      id: 'tpl-gcash-default',
      name: 'GCash Express Wallet Receipt',
      templateType: 'gcash',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'recipientMaskedName', label: 'Recipient', x: 380, y: 174, fontSize: 28, fontWeight: '700', align: 'center', color: '#111B47' },
        { key: 'amount', label: 'Total Amount Sent', x: 686, y: 454, fontSize: 32, fontWeight: '700', align: 'right', color: '#111B47' },
        { key: 'referenceNo', label: 'Ref No.', x: 240, y: 634, fontSize: 18, fontWeight: '700', align: 'left', color: '#111B47' },
      ],
    },
    {
      id: 'tpl-bank-default',
      name: 'Nigerian Bank Transfer Receipt',
      templateType: 'bank_transfer',
      canvasWidth: 760,
      canvasHeight: 1020,
      isActive: true,
      createdAt: now,
      coordinateMap: [
        { key: 'amount', label: 'Amount', x: 380, y: 235, fontSize: 40, fontWeight: '700', align: 'center', color: '#0A0A0A' },
        { key: 'status', label: 'Status', x: 380, y: 278, fontSize: 15, fontWeight: '600', align: 'center', color: '#0A0A0A' },
        { key: 'recipientName', label: 'Recipient Name', x: 690, y: 390, fontSize: 15, fontWeight: '700', align: 'right', color: '#0A0A0A' },
        { key: 'recipientBank', label: 'Bank', x: 690, y: 455, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'recipientAccount', label: 'Account Number', x: 690, y: 520, fontSize: 15, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'senderName', label: 'Sender', x: 690, y: 585, fontSize: 14, fontWeight: '600', align: 'right', color: '#0A0A0A' },
        { key: 'narration', label: 'Narration', x: 690, y: 650, fontSize: 14, fontWeight: '500', align: 'right', color: '#0A0A0A' },
        { key: 'referenceId', label: 'Reference ID', x: 690, y: 715, fontSize: 13, fontWeight: '500', align: 'right', color: '#525252' },
        { key: 'timestamp', label: 'Transaction Date', x: 690, y: 780, fontSize: 14, fontWeight: '500', align: 'right', color: '#525252' },
      ],
    },
  ];

  const sampleShipment: CargoShipment = {
    id: 'crg-seed-001',
    userId: demoUserId,
    trackingCode: 'WT-849201',
    shareToken: 'k8m2p9x4v7q3n1',
    planType: 'single_use',
    companyName: 'Meridian Express Freight',
    senderName: 'Lagos Export Hub',
    receiverName: 'London Tech Imports Ltd',
    cargoDescription: 'Precision Electronics & Studio Equipment (4 Pallets)',
    originLabel: 'Lagos, Nigeria',
    originCoords: { lat: 6.5244, lng: 3.3792 },
    destinationLabel: 'London, United Kingdom',
    destinationCoords: { lat: 51.5074, lng: -0.1278 },
    currentCoords: { lat: 33.5731, lng: -7.5898 },
    status: 'at_checkpoint',
    linkExpired: false,
    freightMode: 'air_express',
    weightKg: 68.4,
    piecesCount: 4,
    dimensions: '120 × 80 × 95 cm (4 Pallets)',
    declaredValue: '$4,850 USD (Insured)',
    customsStatus: 'in_customs_review',
    securitySealCode: 'WT-SEAL-849201',
    receiverContact: '+44 20 7946 0821',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: now,
    waypoints: [
      {
        id: 'wp-1',
        locationName: 'Apapa Air Cargo Terminal, Lagos',
        lat: 6.5244,
        lng: 3.3792,
        statusText: 'Waybill issued and cargo cleared export customs inspection.',
        facilityCode: 'LOS-AP1',
        checkpointType: 'export_customs',
        custodyHandler: 'Lagos Air Cargo Desk',
        recordedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        recordedBy: 'System',
      },
      {
        id: 'wp-2',
        locationName: 'Casablanca Transit Hub, Morocco',
        lat: 33.5731,
        lng: -7.5898,
        statusText: 'Arrived at regional transit facility. Scheduled for next northbound air freight.',
        facilityCode: 'CMN-HUB2',
        checkpointType: 'transit_hub',
        custodyHandler: 'Maghreb Cargo Handling',
        recordedAt: new Date(Date.now() - 3600000 * 8).toISOString(),
        recordedBy: 'Fubara Wealth',
      },
    ],
  };

  const sampleFunding: WalletFundingRequest = {
    id: 'fnd-seed-001',
    userId: demoUserId,
    userEmail: demoUser.email,
    userName: demoUser.fullName,
    amount: 25000,
    bankName: STATIC_KUDA_BANK.bankName,
    accountNumber: STATIC_KUDA_BANK.accountNumber,
    senderReference: 'KUDA-NIP-772109',
    status: 'pending',
    createdAt: new Date(Date.now() - 1800000).toISOString(),
  };

  const sampleOrder: ServiceOrder = {
    id: 'ord-seed-001',
    userId: demoUserId,
    userEmail: demoUser.email,
    module: 'picture_edit',
    serviceName: 'Custom Picture Editing',
    amountPaid: 4000,
    status: 'pending',
    inputPayload: { instructions: 'Monochrome editorial retouching, remove background glare.' },
    userUploadName: 'product-shoot-raw.png',
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  };

  return {
    users: [demoUser, superAdmin, subAdmin],
    sessions: {},
    pendingSignupNames: {},
    walletZeroNormalizedV1: true,
    fundingRequests: [sampleFunding],
    flutterwavePayments: [],
    transactions: [],
    orders: [sampleOrder],
    receiptTemplates: defaultTemplates,
    cargoShipments: [sampleShipment],
    emailLogs: [
      {
        id: 'eml-seed-001',
        to: ADMIN_ALERT_EMAIL,
        subject: 'New Wallet Funding Request: ₦25,000',
        body: 'User alex@wealthtools.io submitted a Kuda Bank transfer (Ref: KUDA-NIP-772109) for ₦25,000.',
        deliveryMode: 'audit_queue',
        createdAt: new Date(Date.now() - 1800000).toISOString(),
      },
    ],
    pricingConfig: createDefaultPricingConfig(),
  };
}

function normalizeDatabaseState(parsed: Partial<DatabaseState>): {
  state: DatabaseState;
  changed: boolean;
} {
  const defaults = createDefaultPricingConfig();
  let changed = false;

  if (!parsed.pricingConfig) {
    parsed.pricingConfig = defaults;
    changed = true;
  } else {
    if (!parsed.pricingConfig.servicePrices) {
      parsed.pricingConfig.servicePrices = defaults.servicePrices;
      changed = true;
    } else {
      if (typeof parsed.pricingConfig.servicePrices.esimRatePercent !== 'number') {
        parsed.pricingConfig.servicePrices.esimRatePercent = 100;
        changed = true;
      }
      if (typeof parsed.pricingConfig.servicePrices.boostRatePercent !== 'number') {
        parsed.pricingConfig.servicePrices.boostRatePercent = 100;
        changed = true;
      }
      if (!parsed.pricingConfig.servicePrices.boostCategoryMultipliers) {
        parsed.pricingConfig.servicePrices.boostCategoryMultipliers = {};
        changed = true;
      }
      if (!parsed.pricingConfig.servicePrices.boostServiceOverrides) {
        parsed.pricingConfig.servicePrices.boostServiceOverrides = {};
        changed = true;
      }
    }
      if (
        !Array.isArray(parsed.pricingConfig.socialCategories) ||
        parsed.pricingConfig.socialCategories.length === 0 ||
        !parsed.pricingConfig.socialCategories[0]?.products?.[0]?.subLabel
      ) {
        parsed.pricingConfig.socialCategories = defaults.socialCategories;
        changed = true;
      }
      if (
        !parsed.pricingConfig.foreignCatalogVersion ||
        parsed.pricingConfig.foreignCatalogVersion < FOREIGN_CATALOG_VERSION ||
        !Array.isArray(parsed.pricingConfig.foreignCountries) ||
        parsed.pricingConfig.foreignCountries.length === 0 ||
        !Array.isArray(parsed.pricingConfig.foreignServices) ||
        parsed.pricingConfig.foreignServices.length === 0
      ) {
        const previousVersion = parsed.pricingConfig.foreignCatalogVersion ?? 0;
        if (
          previousVersion < 3 &&
          parsed.pricingConfig.servicePrices?.boostServiceOverrides &&
          typeof parsed.pricingConfig.servicePrices.boostServiceOverrides === 'object'
        ) {
          const nextOverrides: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed.pricingConfig.servicePrices.boostServiceOverrides)) {
            if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
              nextOverrides[k] = applyTieredPriceMarkup(v);
            }
          }
          parsed.pricingConfig.servicePrices.boostServiceOverrides = nextOverrides;
        }
        parsed.pricingConfig.foreignCatalogVersion = FOREIGN_CATALOG_VERSION;
        parsed.pricingConfig.foreignCountries = defaults.foreignCountries;
        parsed.pricingConfig.foreignServices = defaults.foreignServices;
        changed = true;
      }
      if (!parsed.pricingConfig.siteContent) {
        parsed.pricingConfig.siteContent = createDefaultSiteContent();
        changed = true;
      } else {
        const defaultSite = createDefaultSiteContent();
        const targetSite = parsed.pricingConfig.siteContent as unknown as Record<string, string | undefined>;
        for (const [key, fallbackVal] of Object.entries(defaultSite)) {
          if (typeof fallbackVal === 'string' && typeof targetSite[key] !== 'string') {
            targetSite[key] = fallbackVal;
            changed = true;
          }
        }
        if (parsed.pricingConfig.siteContent.supportEmail === 'fubarawealth06@gmail.com') {
          parsed.pricingConfig.siteContent.supportEmail = defaultSite.supportEmail;
          changed = true;
        }
        if (parsed.pricingConfig.siteContent.whatsappUrl === 'https://wa.me/2348000000000') {
          parsed.pricingConfig.siteContent.whatsappUrl = defaultSite.whatsappUrl;
          changed = true;
        }
        if (parsed.pricingConfig.siteContent.telegramUrl === 'https://t.me/wealthtoolsofficial') {
          parsed.pricingConfig.siteContent.telegramUrl = defaultSite.telegramUrl;
          changed = true;
        }
      }
      if (!Array.isArray(parsed.pricingConfig.tutorials)) {
        parsed.pricingConfig.tutorials = createDefaultTutorials();
        changed = true;
      }
    }

    if (Array.isArray(parsed.users)) {
      for (const u of parsed.users) {
        if (u.role === 'super_admin' && Array.isArray(u.permissions)) {
          for (const reqPerm of ['social_logs', 'foreign_numbers', 'esim', 'boost_account', 'tutorials', 'site_settings'] as AdminPermission[]) {
            if (!u.permissions.includes(reqPerm)) {
              u.permissions.push(reqPerm);
              changed = true;
            }
          }
        }
      }
    }

    if (Array.isArray(parsed.cargoShipments)) {
      for (const s of parsed.cargoShipments) {
        if (!s.shareToken) {
          s.shareToken = generateRandomShareToken();
          changed = true;
        }
        if (s.id === 'crg-seed-001' && s.companyName === 'Wealthtools Express Freight') {
          s.companyName = 'Meridian Express Freight';
          if (Array.isArray(s.waypoints)) {
            s.waypoints = s.waypoints.map((wp: any) =>
              wp.custodyHandler === 'Wealthtools Export Desk'
                ? { ...wp, custodyHandler: 'Lagos Air Cargo Desk' }
                : wp
            );
          }
          changed = true;
        }
      }
    }

    if (Array.isArray(parsed.users) && !parsed.walletZeroNormalizedV1) {
      for (const u of parsed.users) {
        u.walletBalance = 0;
      }
      parsed.transactions = [];
      parsed.walletZeroNormalizedV1 = true;
      changed = true;
    }

  const hydrated = parsed as DatabaseState;
  if (!Array.isArray(hydrated.users)) {
    hydrated.users = createSeedState().users;
    changed = true;
  }
  if (!hydrated.sessions || typeof hydrated.sessions !== 'object') {
    hydrated.sessions = {};
    changed = true;
  }
  if (!Array.isArray(hydrated.fundingRequests)) {
    hydrated.fundingRequests = [];
    changed = true;
  }
  if (!Array.isArray(hydrated.transactions)) {
    hydrated.transactions = [];
    changed = true;
  }
  if (!Array.isArray(hydrated.orders)) {
    hydrated.orders = [];
    changed = true;
  }
  if (!Array.isArray(hydrated.receiptTemplates)) {
    hydrated.receiptTemplates = createSeedState().receiptTemplates;
    changed = true;
  }
  if (!Array.isArray(hydrated.cargoShipments)) {
    hydrated.cargoShipments = [];
    changed = true;
  }
  if (!Array.isArray(hydrated.emailLogs)) {
    hydrated.emailLogs = [];
    changed = true;
  }
  if (!hydrated.pendingSignupNames) {
    hydrated.pendingSignupNames = {};
  }
  if (!Array.isArray(hydrated.flutterwavePayments)) {
    hydrated.flutterwavePayments = [];
  }
  return { state: hydrated, changed };
}

function safeWriteLocalDbCache(state: DatabaseState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2));
  } catch (err) {
    if (!isVercelRuntime) {
      throw err;
    }
    console.warn('Skipping local /tmp cache write:', err instanceof Error ? err.message : err);
  }
}

function loadDb(): DatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      const seed = createSeedState();
      safeWriteLocalDbCache(seed);
      return seed;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const { state, changed } = normalizeDatabaseState(parsed);
    if (changed) {
      safeWriteLocalDbCache(state);
    }
    return state;
  } catch {
    const seed = createSeedState();
    safeWriteLocalDbCache(seed);
    return seed;
  }
}

let db = loadDb();
let supabaseCatalogHash: string | undefined;
let supabaseLastSyncedAt: string | null = null;
let supabaseLastError: string | null = null;
let backgroundSyncTimer: NodeJS.Timeout | null = null;

async function persistCurrentDbToSupabase(): Promise<{ ok: boolean; error?: string }> {
  const sbEnv = getSupabaseEnvConfig();
  if (!sbEnv.hasServiceRole) {
    return { ok: true };
  }
  const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
  const snapshot = JSON.parse(JSON.stringify(db)) as PersistedDatabaseState;
  const result = await syncDatabaseToSupabase(sbAdmin, snapshot, supabaseCatalogHash);
  if (result.ok) {
    supabaseCatalogHash = result.catalogHash || supabaseCatalogHash;
    supabaseLastSyncedAt = new Date().toISOString();
    supabaseLastError = null;
    return { ok: true };
  }
  if (result.error) {
    supabaseLastError = result.error;
  }
  return { ok: false, error: result.error };
}

const supabaseFlushController = createStateFlushController(persistCurrentDbToSupabase);

function scheduleSupabaseSync() {
  const sbEnv = getSupabaseEnvConfig();
  if (!sbEnv.hasServiceRole) return;
  supabaseFlushController.markDirty();
  // On Vercel serverless, the response-flush middleware awaits flush() before responding.
  // Never rely on setTimeout after a response, because Vercel freezes the container immediately.
  if (isVercelRuntime) return;
  if (backgroundSyncTimer) return;
  backgroundSyncTimer = setTimeout(() => {
    backgroundSyncTimer = null;
    supabaseFlushController.flush().catch((err) => {
      supabaseLastError = err instanceof Error ? err.message : 'Supabase sync failed';
    });
  }, 50);
}

async function flushSupabaseSync() {
  const sbEnv = getSupabaseEnvConfig();
  if (!sbEnv.hasServiceRole) return { ok: true as const };
  return supabaseFlushController.flush();
}

async function refreshStateFromSupabase(options?: { seedIfEmpty?: boolean }): Promise<void> {
  const sbEnv = getSupabaseEnvConfig();
  if (!sbEnv.hasServiceRole) return;
  // Never overwrite pending local mutations with stale remote state
  if (supabaseFlushController.isDirty() || supabaseFlushController.isFlushing()) {
    await supabaseFlushController.flush();
  }
  try {
    const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
    const remote = await hydrateDatabaseFromSupabase(sbAdmin);
    if (remote.found && remote.rawState) {
      const { state } = normalizeDatabaseState(remote.rawState as Partial<DatabaseState>);
      db = state;
      const split = splitStateForSupabase(state as PersistedDatabaseState);
      if (split.acctwaveCatalog?.hash) {
        supabaseCatalogHash = split.acctwaveCatalog.hash;
      }
      safeWriteLocalDbCache(db);
      supabaseLastSyncedAt = remote.updatedAt || new Date().toISOString();
      supabaseLastError = null;
      return;
    }
    if (remote.error) {
      supabaseLastError = remote.error;
      if (options?.seedIfEmpty) {
        console.warn(`Supabase hydration skipped (run supabase/schema.sql if not yet applied): ${remote.error}`);
      }
      return;
    }
    if (options?.seedIfEmpty) {
      const seeded = await persistCurrentDbToSupabase();
      if (seeded.ok) {
        console.log('Seeded initial platform database state to Supabase PostgreSQL.');
      }
    }
  } catch (err) {
    supabaseLastError = err instanceof Error ? err.message : 'Supabase hydration error';
  }
}

async function hydrateDbFromSupabaseOnBoot() {
  await refreshStateFromSupabase({ seedIfEmpty: true });
  if (supabaseLastSyncedAt && !supabaseLastError) {
    console.log('Hydrated platform database state from Supabase PostgreSQL.');
  }
}

function saveDb() {
  safeWriteLocalDbCache(db);
  scheduleSupabaseSync();
}

function toPublicUser(u: StoredUser): UserProfile {
  const { passwordHash: _ph, ...pub } = u;
  return pub;
}

async function sendAdminEmailNotification(subject: string, body: string): Promise<EmailNotificationLog> {
  const targetEmail = db?.pricingConfig?.siteContent?.supportEmail || ADMIN_ALERT_EMAIL;
  let deliveryMode: EmailNotificationLog['deliveryMode'] = 'audit_queue';
  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Wealthtools Alerts <alerts@wealthtool.online>',
          to: [targetEmail],
          subject,
          text: body,
        }),
      });
      if (resp.ok) {
        deliveryMode = 'resend';
      }
    } catch {
      // Falls back cleanly to audit_queue
    }
  }
  const entry: EmailNotificationLog = {
    id: `eml-${crypto.randomUUID().slice(0, 8)}`,
    to: targetEmail,
    subject,
    body,
    deliveryMode,
    createdAt: new Date().toISOString(),
  };
  db.emailLogs.unshift(entry);
  saveDb();
  return entry;
}

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
}

function parseCookieValue(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function extractSessionToken(req: Request): { token: string; fromCookie: boolean } {
  const authHeader = req.header('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, fromCookie: false };
  }
  const legacyHeader = (req.header('x-wt-token') || '').trim();
  if (legacyHeader) return { token: legacyHeader, fromCookie: false };

  const cookieTok = parseCookieValue(req.header('cookie'), 'wt_session');
  if (cookieTok) return { token: cookieTok, fromCookie: true };
  return { token: '', fromCookie: false };
}

function issueSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || (req.header('x-forwarded-proto') || '').split(',')[0].trim() === 'https';
  const attrs = isHttps
    ? `wt_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=604800`
    : `wt_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`;
  res.setHeader('Set-Cookie', attrs);
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || (req.header('x-forwarded-proto') || '').split(',')[0].trim() === 'https';
  const attrs = isHttps
    ? 'wt_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
    : 'wt_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
  res.setHeader('Set-Cookie', attrs);
}

function authMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  const { token, fromCookie } = extractSessionToken(req);
  if (fromCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
    const reqWith = req.header('x-requested-with');
    const origin = req.header('origin');
    const expectedHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
    let originHostMatches = false;
    if (origin && expectedHost) {
      try {
        originHostMatches = new URL(origin).host === expectedHost;
      } catch {
        originHostMatches = false;
      }
    }
    if (!originHostMatches && reqWith !== 'XMLHttpRequest') {
      res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
      return;
    }
  }
  const userId = token ? db.sessions[token] : undefined;
  const user = userId ? db.users.find((u) => u.id === userId) : undefined;
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  req.currentUser = user;
  next();
}

function adminMiddleware(requiredPermission?: AdminPermission) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.currentUser;
    if (!user || !canAccessAdminPortal(toPublicUser(user))) {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }
    if (requiredPermission && !canAccessAdminModule(toPublicUser(user), requiredPermission)) {
      res.status(403).json({ error: `Forbidden: Missing '${requiredPermission}' module permission.` });
      return;
    }
    next();
  };
}

function debitUserWallet(user: StoredUser, cost: number, module: string, description: string, referenceId?: string) {
  const validation = validateWalletBalance(user.walletBalance, cost);
  if (!validation.ok) {
    return { ok: false as const, validation };
  }
  const before = user.walletBalance;
  const after = before - cost;
  user.walletBalance = after;

  const tx: WalletTransaction = {
    id: `tx-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    type: 'debit',
    amount: cost,
    balanceBefore: before,
    balanceAfter: after,
    module,
    referenceId,
    description,
    createdAt: new Date().toISOString(),
  };
  db.transactions.unshift(tx);
  saveDb();
  return { ok: true as const, transaction: tx, newBalance: after };
}

function creditUserWallet(
  user: StoredUser,
  amount: number,
  module: string,
  description: string,
  referenceId?: string
) {
  const safeAmount = Math.max(0, Math.round(amount));
  const before = user.walletBalance;
  const after = before + safeAmount;
  user.walletBalance = after;

  const tx: WalletTransaction = {
    id: `tx-${crypto.randomUUID().slice(0, 8)}`,
    userId: user.id,
    type: 'credit',
    amount: safeAmount,
    balanceBefore: before,
    balanceAfter: after,
    module,
    referenceId,
    description,
    createdAt: new Date().toISOString(),
  };
  db.transactions.unshift(tx);
  saveDb();
  return { transaction: tx, newBalance: after };
}

function getAcctwaveKeyInfo(): {
  key: string | null;
  source: 'env' | 'admin' | 'none';
  maskedKey: string;
} {
  const envKey = (process.env.ACCTWAVE_API_KEY || '').trim();
  if (envKey) {
    return { key: envKey, source: 'env', maskedKey: maskApiKey(envKey) };
  }
  const adminKey = (db.integrations?.acctwaveApiKey || '').trim();
  if (adminKey) {
    return { key: adminKey, source: 'admin', maskedKey: maskApiKey(adminKey) };
  }
  return { key: null, source: 'none', maskedKey: '' };
}

function getActiveBoostCatalog(): BoostServiceItem[] {
  const cached = db.integrations?.acctwaveCachedServices;
  if (Array.isArray(cached) && cached.length > 0) {
    return cached;
  }
  return FALLBACK_BOOST_CATALOG;
}

function findBoostService(serviceId: string | number): BoostServiceItem | undefined {
  const key = String(serviceId || '').trim();
  if (!key) return undefined;
  return getActiveBoostCatalog().find((s) => String(s.service) === key);
}

async function syncAcctwaveCatalog(explicitKey?: string): Promise<BoostServiceItem[]> {
  const apiKey = (explicitKey || getAcctwaveKeyInfo().key || '').trim();
  if (!apiKey) {
    throw new AcctwaveApiError('Acctwave API key is not configured.', 401, 'MISSING_API_KEY');
  }
  const client = createAcctwaveClient(apiKey);
  const rawServices = await client.getServices();
  const normalized = normalizeAcctwaveServices(rawServices);
  if (normalized.length === 0) {
    throw new AcctwaveApiError('Acctwave returned an empty services catalog.', 502, 'EMPTY_CATALOG');
  }
  db.integrations = {
    ...(db.integrations || {}),
    acctwaveCachedServices: normalized,
    acctwaveLastSyncedAt: new Date().toISOString(),
  };
  saveDb();
  return normalized;
}

export interface CreateAppOptions {
  mountFrontend?: boolean;
}

export async function createApp(options: CreateAppOptions = {}) {
  const mountFrontend = options.mountFrontend ?? !isVercelRuntime;
  try {
    if (!fs.existsSync(TUTORIALS_DIR)) {
      fs.mkdirSync(TUTORIALS_DIR, { recursive: true });
    }
    if (!fs.existsSync(MEDIA_DIR)) {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
    }
  } catch {
    // Vercel deployment root is read-only; /tmp directories are best-effort
  }

  await hydrateDbFromSupabaseOnBoot();

  const app = express();
  app.use(express.json({ limit: '60mb' }));
  app.use('/uploads/tutorials', express.static(TUTORIALS_DIR, { acceptRanges: true }));
  app.use('/uploads/media', express.static(MEDIA_DIR, { acceptRanges: true }));

  // On Vercel serverless runtimes, hydrate the latest authoritative Supabase state
  // before handling API/waybill requests and flush dirty state synchronously before responding.
  if (isVercelRuntime) {
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      const reqPath = req.path || req.originalUrl || '';
      if (shouldHydrateBeforeRequest(reqPath)) {
        await refreshStateFromSupabase();
      }
      if (shouldFlushAfterRequest(req.method, reqPath)) {
        attachResponseFlushGuard(
          res,
          () => flushSupabaseSync(),
          (err) => {
            console.error('Supabase serverless flush failed:', err);
          }
        );
      }
      next();
    });
  }

  // --- SUPABASE & SESSION AUTH ENDPOINTS ---
  const resolvePublicRequestOrigin = (req: Request): string => {
    const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (appUrl && /^https?:\/\//i.test(appUrl) && !appUrl.includes('MY_APP_URL')) {
      return appUrl;
    }
    const proto = (req.header('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    const host = (req.header('x-forwarded-host') || req.header('host') || 'localhost:3000').split(',')[0].trim();
    return `${proto}://${host}`;
  };

  const syncUserToSupabasePublicTable = async (user: StoredUser) => {
    const sbEnv = getSupabaseEnvConfig();
    if (!sbEnv.hasServiceRole || !user.supabaseUserId) return;
    try {
      const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
      await sbAdmin.from('users').upsert(
        {
          id: user.supabaseUserId,
          email: user.email,
          full_name: user.fullName,
          role: user.role,
          permissions: user.permissions,
          wallet_balance: user.walletBalance,
          email_verified: user.emailVerified,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Best-effort sync to Supabase public.users when schema is installed
    }
  };

  const upsertLocalUserFromSupabase = async (params: {
    email: string;
    supabaseUserId?: string;
    explicitName?: string;
    metadata?: Record<string, unknown> | null;
    emailVerified: boolean;
  }): Promise<StoredUser> => {
    const cleanEmail = params.email.trim().toLowerCase();
    const emailPrefix = cleanEmail.split('@')[0];
    const pendingName = db.pendingSignupNames?.[cleanEmail];
    const resolvedName = resolveUserDisplayName(
      params.explicitName || pendingName,
      params.metadata,
      cleanEmail
    );

    let user = db.users.find(
      (u) =>
        (params.supabaseUserId && u.supabaseUserId === params.supabaseUserId) ||
        u.email.toLowerCase() === cleanEmail
    );

    if (!user) {
      user = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        supabaseUserId: params.supabaseUserId,
        email: cleanEmail,
        fullName: resolvedName,
        role: 'user',
        permissions: [],
        walletBalance: 0, // Every new user always starts with 0.00 balance
        emailVerified: params.emailVerified,
        createdAt: new Date().toISOString(),
        passwordHash: '',
      };
      db.users.push(user);
    } else {
      if (params.supabaseUserId && !user.supabaseUserId) {
        user.supabaseUserId = params.supabaseUserId;
      }
      if (params.emailVerified) {
        user.emailVerified = true;
      }
      if (
        resolvedName &&
        resolvedName !== emailPrefix &&
        (!user.fullName || user.fullName === emailPrefix || Boolean(pendingName))
      ) {
        user.fullName = resolvedName;
      }
    }

    if (db.pendingSignupNames && db.pendingSignupNames[cleanEmail]) {
      delete db.pendingSignupNames[cleanEmail];
    }

    // If Supabase public.users exists and holds a higher verified balance or staff role, hydrate cleanly
    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.hasServiceRole && user.supabaseUserId) {
      try {
        const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
        const { data: remoteProfile } = await sbAdmin
          .from('users')
          .select('role, permissions, wallet_balance, full_name')
          .eq('id', user.supabaseUserId)
          .maybeSingle();
        if (remoteProfile) {
          if (
            remoteProfile.role === 'super_admin' ||
            remoteProfile.role === 'sub_admin' ||
            remoteProfile.role === 'user'
          ) {
            // Preserve local super_admin if email matches primary owner
            if (user.role === 'user') {
              user.role = remoteProfile.role;
            }
          }
          if (Array.isArray(remoteProfile.permissions) && remoteProfile.permissions.length > 0 && user.permissions.length === 0) {
            user.permissions = remoteProfile.permissions as AdminPermission[];
          }
          if (typeof remoteProfile.wallet_balance === 'number' && remoteProfile.wallet_balance > user.walletBalance) {
            user.walletBalance = remoteProfile.wallet_balance;
          }
          if (typeof remoteProfile.full_name === 'string' && remoteProfile.full_name.trim() && user.fullName === emailPrefix) {
            user.fullName = remoteProfile.full_name.trim();
          }
        }
      } catch {
        // ignore if table not deployed yet
      }
    }

    saveDb();
    await syncUserToSupabasePublicTable(user);
    return user;
  };

  app.get('/api/auth/config', (_req, res) => {
    const sbEnv = getSupabaseEnvConfig();
    const superAdmin = db.users.find((u) => u.role === 'super_admin');
    const adminNeedsClaim = Boolean(superAdmin && !superAdmin.passwordHash);
    res.json({
      supabaseConfigured: sbEnv.configured,
      supabaseDatabaseConfigured: sbEnv.hasServiceRole,
      supabaseDatabaseSynced: Boolean(supabaseLastSyncedAt),
      magicLinkEnabled: Boolean(sbEnv.configured || process.env.RESEND_API_KEY),
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      adminNeedsClaim,
    });
  });

  app.post('/api/auth/admin-claim', async (req, res) => {
    const superAdmin = db.users.find((u) => u.role === 'super_admin');
    if (!superAdmin) {
      res.status(404).json({ error: 'Super Admin profile not found.' });
      return;
    }
    if (superAdmin.passwordHash) {
      res.status(409).json({ error: 'Super Admin password has already been claimed. Sign in normally.' });
      return;
    }
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail !== superAdmin.email.toLowerCase()) {
      res.status(403).json({ error: 'Email does not match the registered Super Admin owner account.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.hasServiceRole) {
      try {
        const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
        const { data: created } = await sbAdmin.auth.admin.createUser({
          email: cleanEmail,
          password,
          email_confirm: true,
          user_metadata: { full_name: superAdmin.fullName },
        });
        if (created?.user?.id) {
          superAdmin.supabaseUserId = created.user.id;
        }
      } catch {
        // Proceed with local passwordHash if user already exists in Supabase Auth
      }
    }

    superAdmin.passwordHash = hashPassword(password);
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = superAdmin.id;
    saveDb();
    await syncUserToSupabasePublicTable(superAdmin);
    issueSessionCookie(req, res, token);
    res.json({ token, user: toPublicUser(superAdmin) });
  });

  app.post('/api/auth/signup', async (req, res) => {
    const { email, password, fullName } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (fullName || '').trim();
    if (!cleanEmail || !password || !cleanName) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.configured) {
      try {
        const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
        const redirectUrl = buildSupabaseRedirectUrl(resolvePublicRequestOrigin(req), 'user');
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: cleanName },
            emailRedirectTo: redirectUrl,
          },
        });
        if (error) {
          const mapped = mapSupabaseAuthError(error.message);
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
          return;
        }
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          res.status(409).json({ error: 'An account with this email already exists.' });
          return;
        }

        if (!db.pendingSignupNames) db.pendingSignupNames = {};
        db.pendingSignupNames[cleanEmail] = cleanName;

        const user = await upsertLocalUserFromSupabase({
          email: cleanEmail,
          supabaseUserId: data.user?.id,
          explicitName: cleanName,
          metadata: (data.user?.user_metadata as Record<string, unknown>) || { full_name: cleanName },
          emailVerified: Boolean(data.session),
        });

        if (!data.session) {
          res.json({
            user: toPublicUser(user),
            requiresEmailConfirmation: true,
            message: `Verification email sent to ${cleanEmail}. Click the confirmation link in your inbox to verify your account.`,
          });
          return;
        }

        const token = crypto.randomBytes(24).toString('hex');
        db.sessions[token] = user.id;
        saveDb();
        issueSessionCookie(req, res, token);
        res.json({
          token,
          user: toPublicUser(user),
          requiresEmailConfirmation: false,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to reach Supabase Auth endpoint.',
        });
        return;
      }
    }

    // Local preview mode (when SUPABASE_URL / SUPABASE_ANON_KEY are not yet configured)
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email: cleanEmail,
      fullName: cleanName,
      role: 'user',
      permissions: [],
      walletBalance: 0,
      emailVerified: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };
    db.users.push(newUser);
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = newUser.id;
    saveDb();
    issueSessionCookie(req, res, token);
    res.json({
      token,
      user: toPublicUser(newUser),
      requiresEmailConfirmation: false,
      message: `Account created for ${cleanName} with ₦0.00 wallet balance.`,
    });
  });

  app.post('/api/auth/magic-link', async (req, res) => {
    const { email, fullName, mode, portal } = req.body as {
      email?: string;
      fullName?: string;
      mode?: 'signup' | 'login';
      portal?: AuthPortalScope;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (fullName || '').trim();
    const targetPortal: AuthPortalScope =
      portal === 'admin' || portal === 'sub_admin' ? portal : 'user';
    const isSignup = mode === 'signup' && targetPortal === 'user';

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const existingUser = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (isSignup && !existingUser && !cleanName) {
      res.status(400).json({ error: 'Please enter your full name to sign up with a magic link.' });
      return;
    }

    if (targetPortal !== 'user') {
      if (!existingUser) {
        res.status(403).json({
          error:
            targetPortal === 'admin'
              ? 'No Super Admin account matches this email.'
              : 'No Sub-Admin or Admin account matches this email.',
        });
        return;
      }
      const portalCheck = resolvePortalAccess(existingUser.role, targetPortal);
      if (!portalCheck.ok) {
        res.status(403).json({ error: portalCheck.error });
        return;
      }
    }

    if (cleanName) {
      if (!db.pendingSignupNames) db.pendingSignupNames = {};
      db.pendingSignupNames[cleanEmail] = cleanName;
      saveDb();
    }

    const sbEnv = getSupabaseEnvConfig();
    if (!sbEnv.configured) {
      res.status(503).json({
        error:
          'Supabase Auth endpoint is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Settings -> Secrets to send Magic Link emails.',
      });
      return;
    }

    try {
      const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
      const redirectUrl = buildSupabaseRedirectUrl(resolvePublicRequestOrigin(req), targetPortal);
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: targetPortal === 'user',
          data: cleanName ? { full_name: cleanName } : undefined,
          emailRedirectTo: redirectUrl,
        },
      });
      if (error) {
        const mapped = mapSupabaseAuthError(error.message);
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        return;
      }
      res.json({
        ok: true,
        email: cleanEmail,
        message: `Magic link sent to ${cleanEmail}. Check your inbox and click the link to verify and sign in.`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to dispatch Supabase magic link.',
      });
    }
  });

  app.post('/api/auth/resend-verification', async (req, res) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      res.status(400).json({ error: 'Account email is required.' });
      return;
    }
    const sbEnv = getSupabaseEnvConfig();
    if (!sbEnv.configured) {
      res.status(503).json({
        error: 'Supabase Auth endpoint is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Settings -> Secrets.',
      });
      return;
    }
    try {
      const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
      const redirectUrl = buildSupabaseRedirectUrl(resolvePublicRequestOrigin(req), 'user');
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: { emailRedirectTo: redirectUrl },
      });
      if (error) {
        const mapped = mapSupabaseAuthError(error.message);
        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        return;
      }
      res.json({ ok: true, message: `Verification email resent to ${cleanEmail}.` });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to resend verification email.',
      });
    }
  });

  app.post('/api/auth/supabase/callback', async (req, res) => {
    const { code, tokenHash, type, accessToken, portal, fullName } = req.body as {
      code?: string;
      tokenHash?: string;
      type?: string;
      accessToken?: string;
      portal?: AuthPortalScope;
      fullName?: string;
    };
    const sbEnv = getSupabaseEnvConfig();
    if (!sbEnv.configured) {
      res.status(503).json({ error: 'Supabase Auth endpoint is not configured.' });
      return;
    }
    if (!code && !tokenHash && !accessToken) {
      res.status(400).json({ error: 'Missing Supabase verification code or token.' });
      return;
    }

    try {
      const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
      let sbUser: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null = null;

      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          const mapped = mapSupabaseAuthError(error.message);
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
          return;
        }
        sbUser = data.user ? { id: data.user.id, email: data.user.email, user_metadata: data.user.user_metadata } : null;
      } else if (tokenHash) {
        const otpType =
          type === 'magiclink' || type === 'signup' || type === 'recovery' || type === 'email_change'
            ? type
            : 'email';
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType,
        });
        if (error) {
          const mapped = mapSupabaseAuthError(error.message);
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
          return;
        }
        sbUser = data.user ? { id: data.user.id, email: data.user.email, user_metadata: data.user.user_metadata } : null;
      } else if (accessToken) {
        const { data, error } = await supabase.auth.getUser(accessToken);
        if (error) {
          const mapped = mapSupabaseAuthError(error.message);
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
          return;
        }
        sbUser = data.user ? { id: data.user.id, email: data.user.email, user_metadata: data.user.user_metadata } : null;
      }

      if (!sbUser?.email) {
        res.status(401).json({ error: 'Unable to verify Supabase user email from callback.' });
        return;
      }

      const user = await upsertLocalUserFromSupabase({
        email: sbUser.email,
        supabaseUserId: sbUser.id,
        explicitName: fullName,
        metadata: sbUser.user_metadata || null,
        emailVerified: true,
      });

      const targetPortal: AuthPortalScope =
        portal === 'admin' || portal === 'sub_admin' ? portal : 'user';
      const portalCheck = resolvePortalAccess(user.role, targetPortal);
      if (!portalCheck.ok) {
        res.status(403).json({ error: portalCheck.error });
        return;
      }

      const token = crypto.randomBytes(24).toString('hex');
      db.sessions[token] = user.id;
      saveDb();
      issueSessionCookie(req, res, token);
      res.json({
        token,
        user: toPublicUser(user),
        flowType: type || 'magiclink',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to complete Supabase verification.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password, portal } = req.body as {
      email?: string;
      password?: string;
      portal?: AuthPortalScope;
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    const targetPortal: AuthPortalScope =
      portal === 'admin' || portal === 'sub_admin' ? portal : 'user';

    if (!cleanEmail || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.configured) {
      try {
        const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (!error && data.user?.email) {
          const user = await upsertLocalUserFromSupabase({
            email: data.user.email,
            supabaseUserId: data.user.id,
            metadata: (data.user.user_metadata as Record<string, unknown>) || null,
            emailVerified: Boolean(data.user.email_confirmed_at || data.session),
          });
          const portalCheck = resolvePortalAccess(user.role, targetPortal);
          if (!portalCheck.ok) {
            res.status(403).json({ error: portalCheck.error });
            return;
          }
          const token = crypto.randomBytes(24).toString('hex');
          db.sessions[token] = user.id;
          saveDb();
          issueSessionCookie(req, res, token);
          res.json({ token, user: toPublicUser(user) });
          return;
        }

        const mapped = mapSupabaseAuthError(error?.message);
        if (mapped.code === 'EMAIL_NOT_CONFIRMED') {
          res.status(403).json({ error: mapped.message, code: mapped.code });
          return;
        }

        // Allow local staff accounts created in Admin Portal before Supabase sync when passwordHash matches
        const staffUser = db.users.find(
          (u) => u.email.toLowerCase() === cleanEmail && u.role !== 'user' && Boolean(u.passwordHash)
        );
        if (staffUser && verifyPassword(password, staffUser.passwordHash)) {
          const portalCheck = resolvePortalAccess(staffUser.role, targetPortal);
          if (!portalCheck.ok) {
            res.status(403).json({ error: portalCheck.error });
            return;
          }
          const token = crypto.randomBytes(24).toString('hex');
          db.sessions[token] = staffUser.id;
          saveDb();
          issueSessionCookie(req, res, token);
          res.json({ token, user: toPublicUser(staffUser) });
          return;
        }

        res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to reach Supabase Auth endpoint.',
        });
        return;
      }
    }

    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const portalCheck = resolvePortalAccess(user.role, targetPortal);
    if (!portalCheck.ok) {
      res.status(403).json({ error: portalCheck.error });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    db.sessions[token] = user.id;
    saveDb();
    issueSessionCookie(req, res, token);
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { token } = extractSessionToken(req);
    if (token && db.sessions[token]) {
      delete db.sessions[token];
      saveDb();
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      res.status(400).json({ error: 'Please enter your account email.' });
      return;
    }
    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.configured) {
      try {
        const supabase = createSupabaseAnonClient(sbEnv.url, sbEnv.anonKey);
        const redirectUrl = buildSupabaseRedirectUrl(resolvePublicRequestOrigin(req), 'user', 'recovery');
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: redirectUrl,
        });
        if (error) {
          const mapped = mapSupabaseAuthError(error.message);
          res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
          return;
        }
        res.json({
          ok: true,
          message: `Password recovery link sent to ${cleanEmail}. Open the email link to set a new password.`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to send password recovery email.',
        });
        return;
      }
    }
    res.status(503).json({
      error: 'Supabase Auth endpoint is required to send password recovery emails. Configure SUPABASE_URL and SUPABASE_ANON_KEY in Settings -> Secrets.',
    });
  });

  app.post('/api/auth/update-password', authMiddleware, async (req: AuthedRequest, res) => {
    const { newPassword } = req.body as { newPassword?: string };
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const user = req.currentUser!;
    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.hasServiceRole && user.supabaseUserId) {
      try {
        const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
        const { error } = await sbAdmin.auth.admin.updateUserById(user.supabaseUserId, {
          password: newPassword,
        });
        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to update Supabase user password.',
        });
        return;
      }
    }
    user.passwordHash = hashPassword(newPassword);
    saveDb();
    res.json({ ok: true, message: 'Password updated successfully.' });
  });

  app.get('/api/auth/me', authMiddleware, (req: AuthedRequest, res) => {
    res.json({ user: toPublicUser(req.currentUser!) });
  });

  app.get('/api/auth/session', (req, res) => {
    const { token } = extractSessionToken(req);
    const userId = token ? db.sessions[token] : undefined;
    const user = userId ? db.users.find((u) => u.id === userId) : undefined;
    if (!user) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: toPublicUser(user) });
  });

  // --- WALLET & FUNDING ---
  app.get('/api/wallet', authMiddleware, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const fundingRequests = db.fundingRequests.filter((f) => f.userId === uid);
    const flutterwavePayments = (db.flutterwavePayments || []).filter((p) => p.userId === uid);
    const transactions = db.transactions.filter((t) => t.userId === uid);
    const site = db.pricingConfig.siteContent;
    const flwEnv = getFlutterwaveEnvConfig();
    res.json({
      walletBalance: req.currentUser!.walletBalance,
      bankDetails: {
        bankName: site?.kudaBankName || STATIC_KUDA_BANK.bankName,
        accountNumber: site?.kudaAccountNumber || STATIC_KUDA_BANK.accountNumber,
        accountName: site?.kudaAccountName || STATIC_KUDA_BANK.accountName,
      },
      flutterwaveConfigured: flwEnv.configured,
      flutterwavePayments,
      fundingRequests,
      transactions,
    });
  });

  app.post('/api/wallet/fund', authMiddleware, async (req: AuthedRequest, res) => {
    const { amount, senderReference } = req.body as { amount?: number; senderReference?: string };
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 500) {
      res.status(400).json({ error: 'Minimum wallet transfer amount is ₦500.' });
      return;
    }
    const user = req.currentUser!;
    const site = db.pricingConfig.siteContent;
    const bankName = site?.kudaBankName || STATIC_KUDA_BANK.bankName;
    const accountNumber = site?.kudaAccountNumber || STATIC_KUDA_BANK.accountNumber;
    const supportEmail = site?.supportEmail || ADMIN_ALERT_EMAIL;
    const request: WalletFundingRequest = {
      id: `fnd-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      userEmail: user.email,
      userName: user.fullName,
      amount: numericAmount,
      bankName,
      accountNumber,
      senderReference: (senderReference || '').trim() || `WT-REF-${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.fundingRequests.unshift(request);
    saveDb();

    const emailLog = await sendAdminEmailNotification(
      `New Wallet Funding Request: ₦${numericAmount.toLocaleString()}`,
      `User ${user.fullName} (${user.email}) reported a manual ${bankName} transfer of ₦${numericAmount.toLocaleString()} to ${accountNumber}. Reference: ${request.senderReference}. Request ID: ${request.id}.`
    );

    res.json({ request, emailLog, notifiedEmail: supportEmail });
  });

  // Flutterwave v3 Instant Checkout Initialization
  app.post('/api/wallet/flutterwave/init', authMiddleware, async (req: AuthedRequest, res) => {
    const { amount } = req.body as { amount?: number };
    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount < 500 || numericAmount > 50_000_000) {
      res.status(400).json({
        error: 'Enter a valid Flutterwave deposit amount between ₦500 and ₦50,000,000.',
      });
      return;
    }
    const flwEnv = getFlutterwaveEnvConfig();
    if (!flwEnv.configured) {
      res.status(503).json({
        code: 'FLUTTERWAVE_NOT_CONFIGURED',
        error:
          'Flutterwave instant checkout is awaiting FLW_SECRET_KEY configuration in Settings -> Secrets. You can use Manual Bank Transfer in the meantime.',
      });
      return;
    }

    const user = req.currentUser!;
    const txRef = buildFlutterwaveTxRef(user.id);
    const redirectUrl = `${resolvePublicRequestOrigin(req)}/dashboard?view=wallet&flw_tx_ref=${encodeURIComponent(txRef)}`;

    try {
      const { paymentLink } = await createFlutterwaveStandardPayment({
        secretKey: flwEnv.secretKey,
        txRef,
        amount: numericAmount,
        currency: 'NGN',
        redirectUrl,
        customerEmail: user.email,
        customerName: user.fullName,
        siteName: db.pricingConfig.siteContent?.siteName || 'Wealthtools',
      });

      const intent: FlutterwavePaymentIntent = {
        id: `flw-${crypto.randomUUID().slice(0, 8)}`,
        txRef,
        userId: user.id,
        userEmail: user.email,
        userName: user.fullName,
        amount: numericAmount,
        currency: 'NGN',
        status: 'pending',
        paymentLink,
        createdAt: new Date().toISOString(),
      };
      if (!Array.isArray(db.flutterwavePayments)) {
        db.flutterwavePayments = [];
      }
      db.flutterwavePayments.unshift(intent);
      saveDb();

      res.json({ intent, paymentLink });
    } catch (err) {
      const status = err instanceof FlutterwaveApiError ? err.status : 502;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Unable to start Flutterwave checkout.',
      });
    }
  });

  // Flutterwave v3 Server-Side Verification (Idempotent + Owner Scoped)
  app.post('/api/wallet/flutterwave/verify', authMiddleware, async (req: AuthedRequest, res) => {
    const { txRef, transactionId } = req.body as { txRef?: string; transactionId?: string };
    const cleanRef = (txRef || '').trim();
    if (!cleanRef) {
      res.status(400).json({ error: 'Payment reference (txRef) is required.' });
      return;
    }

    const user = req.currentUser!;
    const intent = (db.flutterwavePayments || []).find((p) => p.txRef === cleanRef);
    if (!intent) {
      res.status(404).json({ error: 'Payment session not found.' });
      return;
    }
    if (intent.userId !== user.id) {
      res.status(403).json({ error: 'Forbidden: You do not own this payment reference.' });
      return;
    }

    if (intent.status === 'successful' && intent.creditedAt) {
      res.json({
        alreadyCredited: true,
        intent,
        walletBalance: user.walletBalance,
      });
      return;
    }

    const flwEnv = getFlutterwaveEnvConfig();
    if (!flwEnv.configured) {
      res.status(503).json({
        code: 'FLUTTERWAVE_NOT_CONFIGURED',
        error: 'FLW_SECRET_KEY is not configured on the server.',
      });
      return;
    }

    try {
      const flwData = await verifyFlutterwaveTransaction(flwEnv.secretKey, {
        transactionId: transactionId || intent.flwTransactionId,
        txRef: intent.txRef,
      });

      const check = validateFlutterwaveVerificationResult(
        flwData,
        intent.txRef,
        intent.amount,
        intent.currency || 'NGN'
      );
      if (!check.ok) {
        const upstreamStatus = String(flwData.status || '').toLowerCase();
        if (upstreamStatus === 'failed' || upstreamStatus === 'cancelled') {
          intent.status = 'failed';
          saveDb();
        }
        res.status(400).json({ error: check.error, intent });
        return;
      }

      // Re-hydrate fresh state from Supabase after external gateway verification
      // to guard against concurrent redirect + webhook double-credits across lambdas.
      if (isVercelRuntime) {
        await refreshStateFromSupabase();
      }
      const latestIntent = (db.flutterwavePayments || []).find((p) => p.txRef === cleanRef);
      const latestUser = db.users.find((u) => u.id === user.id);
      if (!latestIntent || !latestUser) {
        res.status(404).json({ error: 'Payment session or account no longer found.' });
        return;
      }
      if (latestIntent.status === 'successful' && latestIntent.creditedAt) {
        res.json({
          alreadyCredited: true,
          intent: latestIntent,
          walletBalance: latestUser.walletBalance,
        });
        return;
      }

      latestIntent.status = 'successful';
      latestIntent.flwTransactionId = check.transactionId || transactionId || latestIntent.flwTransactionId;
      latestIntent.creditedAt = new Date().toISOString();

      const credit = creditUserWallet(
        latestUser,
        check.amountPaid,
        'wallet_flutterwave',
        `Flutterwave Instant Deposit (${latestIntent.txRef})`,
        latestIntent.id
      );
      await syncUserToSupabasePublicTable(latestUser);
      await sendAdminEmailNotification(
        `Flutterwave Instant Deposit Credited: ₦${check.amountPaid.toLocaleString()}`,
        `User ${latestUser.fullName} (${latestUser.email}) completed Flutterwave payment ${latestIntent.txRef} (FLW ID: ${latestIntent.flwTransactionId || 'N/A'}) for ₦${check.amountPaid.toLocaleString()}. New balance: ₦${credit.newBalance.toLocaleString()}.`
      );

      res.json({
        alreadyCredited: false,
        intent: latestIntent,
        walletBalance: credit.newBalance,
        transaction: credit.transaction,
      });
    } catch (err) {
      const status = err instanceof FlutterwaveApiError ? err.status : 502;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Unable to verify Flutterwave transaction.',
      });
    }
  });

  // Flutterwave v3 Server Webhook (verifies verif-hash header + upstream tx check, idempotent)
  app.post('/api/webhooks/flutterwave', async (req, res) => {
    const flwEnv = getFlutterwaveEnvConfig();
    const headerHash = req.header('verif-hash');
    if (
      !flwEnv.webhookHashConfigured ||
      !verifyFlutterwaveWebhookHash(headerHash, flwEnv.secretHash)
    ) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const body = req.body as {
      event?: string;
      data?: {
        id?: number | string;
        tx_ref?: string;
        status?: string;
      };
    };

    const txRef = String(body?.data?.tx_ref || '').trim();
    const eventName = String(body?.event || '').toLowerCase();
    const eventStatus = String(body?.data?.status || '').toLowerCase();

    if (eventName !== 'charge.completed' || !txRef || eventStatus !== 'successful') {
      res.json({ received: true });
      return;
    }

    const intent = (db.flutterwavePayments || []).find((p) => p.txRef === txRef);
    if (!intent || (intent.status === 'successful' && intent.creditedAt)) {
      res.json({ received: true, idempotent: true });
      return;
    }

    if (!flwEnv.configured) {
      res.json({ received: true });
      return;
    }

    try {
      const flwTxId = body?.data?.id !== undefined ? String(body.data.id) : undefined;
      const flwData = await verifyFlutterwaveTransaction(flwEnv.secretKey, {
        transactionId: flwTxId,
        txRef: intent.txRef,
      });
      const check = validateFlutterwaveVerificationResult(
        flwData,
        intent.txRef,
        intent.amount,
        intent.currency || 'NGN'
      );
      if (!check.ok) {
        res.json({ received: true, verified: false });
        return;
      }

      // Re-hydrate fresh state from Supabase after external gateway verification
      // so a concurrent redirect verify cannot double-credit on another lambda.
      if (isVercelRuntime) {
        await refreshStateFromSupabase();
      }
      const latestIntent = (db.flutterwavePayments || []).find((p) => p.txRef === txRef);
      if (!latestIntent || (latestIntent.status === 'successful' && latestIntent.creditedAt)) {
        res.json({ received: true, idempotent: true });
        return;
      }

      const owner = db.users.find((u) => u.id === latestIntent.userId);
      if (!owner) {
        res.json({ received: true });
        return;
      }

      latestIntent.status = 'successful';
      latestIntent.flwTransactionId = check.transactionId || flwTxId;
      latestIntent.creditedAt = new Date().toISOString();

      const credit = creditUserWallet(
        owner,
        check.amountPaid,
        'wallet_flutterwave',
        `Flutterwave Instant Deposit (${latestIntent.txRef})`,
        latestIntent.id
      );
      await syncUserToSupabasePublicTable(owner);
      await sendAdminEmailNotification(
        `Flutterwave Webhook Deposit Credited: ₦${check.amountPaid.toLocaleString()}`,
        `Webhook confirmed payment ${latestIntent.txRef} for ${owner.fullName} (${owner.email}). Credited ₦${check.amountPaid.toLocaleString()}. New balance: ₦${credit.newBalance.toLocaleString()}.`
      );
      res.json({ received: true, credited: true });
    } catch {
      res.json({ received: true });
    }
  });

  // --- LIVE PRICING & CATALOG ---
  app.get('/api/catalog', (_req, res) => {
    res.json(db.pricingConfig);
  });

  // --- ACTIVE PLATFORM MODULES ---
  app.get('/api/orders', authMiddleware, (req: AuthedRequest, res) => {
    const orders = db.orders.filter((o) => o.userId === req.currentUser!.id);
    res.json({ orders });
  });

  app.get('/api/templates', authMiddleware, (_req, res) => {
    res.json({ templates: db.receiptTemplates.filter((t) => t.isActive) });
  });

  // Module 5: Video Call & Software Installation Booking
  app.post('/api/orders/support', authMiddleware, (req: AuthedRequest, res) => {
    const { tier, topic, preferredChannel, deviceSpecs } = req.body as {
      tier?: SupportBookingTier;
      topic?: string;
      preferredChannel?: 'whatsapp' | 'telegram';
      deviceSpecs?: string;
    };
    const validTiers: SupportBookingTier[] = ['standard_call', 'face_install', 'full_body_install'];
    if (!tier || !validTiers.includes(tier) || !topic?.trim()) {
      res.status(400).json({ error: 'Booking tier and session topic/requirements are required.' });
      return;
    }

    const tierInfo = SUPPORT_BOOKING_TIERS.find((t) => t.tier === tier)!;
    const cost = getSupportTierPrice(tier, db.pricingConfig.servicePrices);
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;

    const debit = debitUserWallet(
      user,
      cost,
      'support',
      `Booking: ${tierInfo.title}`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'support',
      serviceName: tierInfo.title,
      amountPaid: cost,
      status: 'pending',
      inputPayload: {
        tier,
        category: tierInfo.category,
        topic: topic.trim(),
        preferredChannel: preferredChannel === 'telegram' ? 'telegram' : 'whatsapp',
        deviceSpecs: (deviceSpecs || '').trim(),
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 2: Dynamic Receipt Generator
  app.post('/api/orders/receipt', authMiddleware, (req: AuthedRequest, res) => {
    const { templateId, templateName, formValues } = req.body as {
      templateId?: string;
      templateName?: string;
      formValues?: Record<string, string>;
    };
    if (!templateId || !formValues) {
      res.status(400).json({ error: 'Template and receipt form fields are required.' });
      return;
    }
    const cost = db.pricingConfig.servicePrices.receipt;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'receipts',
      `Receipt Export: ${templateName || templateId}`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'receipts',
      serviceName: `Dynamic Receipt (${templateName || templateId})`,
      amountPaid: cost,
      status: 'completed',
      inputPayload: { templateId, formValues },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 3: AI Voice Cloning & Lip-Syncing Video
  app.post('/api/orders/ai-video', authMiddleware, (req: AuthedRequest, res) => {
    const { scriptPrompt, voiceNotes, fileName, fileDataUrl } = req.body as {
      scriptPrompt?: string;
      voiceNotes?: string;
      fileName?: string;
      fileDataUrl?: string;
    };
    if (!scriptPrompt?.trim() || !fileName) {
      res.status(400).json({ error: 'Please upload a clear source video and enter your voice script.' });
      return;
    }
    const cost = db.pricingConfig.servicePrices.ai_video;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'ai_video',
      'AI Voice Cloning & Lip-Sync Video',
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'ai_video',
      serviceName: 'AI Voice Cloning & Lip-Sync Video',
      amountPaid: cost,
      status: 'pending',
      inputPayload: { scriptPrompt: scriptPrompt.trim(), voiceNotes: (voiceNotes || '').trim() },
      userUploadName: fileName,
      userUploadDataUrl: fileDataUrl,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Consignment Video Module -> Pending until Admin uploads video (2-6 hours)
  app.post('/api/orders/consignment-video', authMiddleware, (req: AuthedRequest, res) => {
    const { targetName, notes, fileName, fileDataUrl } = req.body as {
      targetName?: string;
      notes?: string;
      fileName?: string;
      fileDataUrl?: string;
    };
    if (!targetName?.trim() || !fileName) {
      res.status(400).json({ error: 'Please provide the target person name and upload their picture.' });
      return;
    }
    const cost = db.pricingConfig.servicePrices.consignment_video;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'consignment_video',
      `Consignment Video (${targetName.trim()})`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'consignment_video',
      serviceName: `Consignment Video: ${targetName.trim()}`,
      amountPaid: cost,
      status: 'pending',
      inputPayload: { targetName: targetName.trim(), notes: (notes || '').trim() },
      userUploadName: fileName,
      userUploadDataUrl: fileDataUrl,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Flight Ticket Generator Module
  app.post('/api/orders/flight', authMiddleware, (req: AuthedRequest, res) => {
    const payload = req.body as {
      airline?: string;
      passengerName?: string;
      flightNumber?: string;
      originCode?: string;
      originCity?: string;
      destinationCode?: string;
      destinationCity?: string;
      date?: string;
      boardingTime?: string;
      gate?: string;
      seat?: string;
      cabinClass?: string;
      group?: string;
    };
    if (!payload.passengerName?.trim() || !payload.flightNumber?.trim() || !payload.originCode?.trim() || !payload.destinationCode?.trim()) {
      res.status(400).json({ error: 'Passenger name, flight number, origin, and destination are required.' });
      return;
    }
    const cost = db.pricingConfig.servicePrices.flight_ticket;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'flight',
      `Flight Boarding Pass (${payload.flightNumber.trim().toUpperCase()})`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'flight',
      serviceName: `Flight Ticket: ${payload.flightNumber.trim().toUpperCase()} (${payload.originCode.trim().toUpperCase()} → ${payload.destinationCode.trim().toUpperCase()})`,
      amountPaid: cost,
      status: 'completed',
      inputPayload: { ...payload },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 4: Cargo & Logistics Tracking
  app.get('/api/cargo', authMiddleware, (req: AuthedRequest, res) => {
    const shipments = db.cargoShipments.filter((c) => c.userId === req.currentUser!.id);
    res.json({ shipments });
  });

  const handlePublicCargoTrack = (req: Request, res: Response) => {
    const raw = decodeURIComponent(req.params.code || '').trim();
    const upper = raw.toUpperCase();
    const lower = raw.toLowerCase();
    const shipment = db.cargoShipments.find(
      (c) =>
        c.trackingCode.toUpperCase() === upper ||
        (c.shareToken && c.shareToken.toLowerCase() === lower)
    );
    if (!shipment) {
      res.status(404).json({ error: 'Waybill tracking code not found.' });
      return;
    }
    res.json({ shipment, expired: isWaybillExpired(shipment) });
  };

  app.get('/api/cargo/track/:code', handlePublicCargoTrack);
  app.get('/api/cargo/s/:code', handlePublicCargoTrack);

  app.post('/api/cargo/:id/regenerate-link', authMiddleware, (req: AuthedRequest, res) => {
    const shipment = db.cargoShipments.find((c) => c.id === req.params.id);
    if (!shipment) {
      res.status(404).json({ error: 'Cargo shipment not found.' });
      return;
    }
    const isOwner = shipment.userId === req.currentUser!.id;
    const isCargoAdmin =
      req.currentUser!.role === 'super_admin' ||
      canAccessAdminModule(req.currentUser!, 'cargo');
    if (!isOwner && !isCargoAdmin) {
      res.status(403).json({ error: 'Not authorized to regenerate link for this shipment.' });
      return;
    }
    shipment.shareToken = generateRandomShareToken();
    shipment.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ shipment });
  });

  app.post('/api/cargo', authMiddleware, (req: AuthedRequest, res) => {
    const {
      planType,
      companyName,
      senderName,
      receiverName,
      cargoDescription,
      originLabel,
      originLat,
      originLng,
      destinationLabel,
      destinationLat,
      destinationLng,
      freightMode,
      weightKg,
      piecesCount,
      dimensions,
      declaredValue,
      estimatedDelivery,
      receiverContact,
    } = req.body as Record<string, string | number | undefined>;

    const plan = planType === 'custom_build' ? 'custom_build' : 'single_use';
    const cost =
      plan === 'custom_build'
        ? db.pricingConfig.servicePrices.cargo_custom_build
        : db.pricingConfig.servicePrices.cargo_single_use;

    if (!String(companyName || '').trim() || !String(senderName || '').trim() || !String(receiverName || '').trim()) {
      res.status(400).json({ error: 'Company Name, Sender, and Receiver are required.' });
      return;
    }

    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'cargo',
      plan === 'custom_build' ? 'Custom Logistics Website Build' : 'Single-Use Cargo Waybill',
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const validModes: CargoFreightMode[] = ['air_express', 'ocean_freight', 'road_courier', 'priority_diplomatic'];
    const normalizedMode: CargoFreightMode = validModes.includes(freightMode as CargoFreightMode)
      ? (freightMode as CargoFreightMode)
      : 'air_express';
    const parsedWeight = Number(weightKg);
    const parsedPieces = Number(piecesCount);

    const oLat = Number(originLat) || 6.5244;
    const oLng = Number(originLng) || 3.3792;
    const dLat = Number(destinationLat) || 51.5074;
    const dLng = Number(destinationLng) || -0.1278;
    const trackingCode = `WT-${Math.floor(100000 + Math.random() * 900000)}`;
    const shareToken = generateRandomShareToken();
    const now = new Date().toISOString();

    const shipment: CargoShipment = {
      id: `crg-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
      trackingCode,
      shareToken,
      planType: plan,
      companyName: String(companyName).trim(),
      senderName: String(senderName).trim(),
      receiverName: String(receiverName).trim(),
      cargoDescription: String(cargoDescription || 'Standard Commercial Freight').trim(),
      originLabel: String(originLabel || 'Origin Hub').trim(),
      originCoords: { lat: oLat, lng: oLng },
      destinationLabel: String(destinationLabel || 'Destination Hub').trim(),
      destinationCoords: { lat: dLat, lng: dLng },
      currentCoords: { lat: oLat, lng: oLng },
      status: 'created',
      linkExpired: false,
      freightMode: normalizedMode,
      weightKg: Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : undefined,
      piecesCount: Number.isFinite(parsedPieces) && parsedPieces > 0 ? Math.round(parsedPieces) : undefined,
      dimensions: String(dimensions || '').trim() || undefined,
      declaredValue: String(declaredValue || '').trim() || undefined,
      estimatedDelivery: String(estimatedDelivery || '').trim() || undefined,
      customsStatus: 'pre_cleared',
      securitySealCode: `WT-SEAL-${trackingCode.replace(/^WT-/i, '').replace(/[^A-Z0-9]/gi, '')}`,
      receiverContact: String(receiverContact || '').trim() || undefined,
      waypoints: [
        {
          id: `wp-${crypto.randomUUID().slice(0, 6)}`,
          locationName: String(originLabel || 'Origin Hub').trim(),
          lat: oLat,
          lng: oLng,
          statusText: `Waybill generated by ${String(companyName).trim()}. Package registered at origin.`,
          facilityCode: 'ORG-01',
          checkpointType: 'origin_pickup',
          custodyHandler: String(companyName).trim(),
          recordedAt: now,
          recordedBy: user.fullName,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'cargo',
      serviceName: plan === 'custom_build' ? 'Custom Logistics Tracking Website' : `Single-Use Waybill (${trackingCode})`,
      amountPaid: cost,
      status: plan === 'single_use' ? 'in_progress' : 'pending',
      inputPayload: { trackingCode, planType: plan, companyName, senderName, receiverName },
      createdAt: now,
      updatedAt: now,
    };

    db.cargoShipments.unshift(shipment);
    db.orders.unshift(order);
    saveDb();
    res.json({ shipment, order, walletBalance: user.walletBalance });
  });

  // Module 5: Web Development Agency Application
  app.post('/api/orders/web-agency', authMiddleware, (req: AuthedRequest, res) => {
    const { tier, businessName, projectBrief, timeline, contactPhone } = req.body as {
      tier?: WebAgencyTier;
      businessName?: string;
      projectBrief?: string;
      timeline?: string;
      contactPhone?: string;
    };
    const validTiers: WebAgencyTier[] = ['ecommerce', 'corporate', 'logistics', 'custom'];
    if (!tier || !validTiers.includes(tier) || !businessName?.trim() || !projectBrief?.trim()) {
      res.status(400).json({ error: 'Project category, business name, and brief are required.' });
      return;
    }

    const cost = getWebAgencyPrice(tier, db.pricingConfig.servicePrices);
    const tierLabels: Record<WebAgencyTier, string> = {
      ecommerce: 'E-commerce Platform',
      corporate: 'Business / Corporate Website',
      logistics: 'Logistics / Tracking Site',
      custom: 'Custom / Other Web Build',
    };

    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(user, cost, 'web_agency', `Web Agency: ${tierLabels[tier]}`, orderId);
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'web_agency',
      serviceName: `Web Build: ${tierLabels[tier]}`,
      amountPaid: cost,
      status: 'pending',
      inputPayload: {
        tier,
        businessName: businessName.trim(),
        projectBrief: projectBrief.trim(),
        timeline: timeline || '2-4 Weeks',
        contactPhone: contactPhone || '',
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 7: Custom Picture Editing
  app.post('/api/orders/picture-edit', authMiddleware, (req: AuthedRequest, res) => {
    const { instructions, fileName, fileDataUrl } = req.body as {
      instructions?: string;
      fileName?: string;
      fileDataUrl?: string;
    };
    if (!instructions?.trim() || !fileName) {
      res.status(400).json({ error: 'Please upload an image and describe your editing instructions.' });
      return;
    }
    const cost = db.pricingConfig.servicePrices.picture_edit;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      cost,
      'picture_edit',
      'Custom Picture Editing',
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'picture_edit',
      serviceName: 'Custom Picture Editing',
      amountPaid: cost,
      status: 'pending',
      inputPayload: { instructions: instructions.trim() },
      userUploadName: fileName,
      userUploadDataUrl: fileDataUrl,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 8: Social Media Accounts & Logs Marketplace
  app.post('/api/orders/social-logs', authMiddleware, (req: AuthedRequest, res) => {
    const { categoryId, productId, quantity, notes } = req.body as {
      categoryId?: string;
      productId?: string;
      quantity?: number;
      notes?: string;
    };
    const category = db.pricingConfig.socialCategories.find((c) => c.id === categoryId);
    const product = category?.products.find((p) => p.id === productId);
    const qty = Math.max(1, Math.min(50, Math.floor(Number(quantity) || 1)));

    if (!category || !product) {
      res.status(400).json({ error: 'Please select a valid social media account category and package.' });
      return;
    }
    if (product.stock < qty) {
      res.status(400).json({ error: `Only ${product.stock} unit(s) left in stock for this product.` });
      return;
    }

    const totalCost = product.price * qty;
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      totalCost,
      'social_logs',
      `Social Account: ${product.title} (x${qty})`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    product.stock = Math.max(0, product.stock - qty);

    const isInstant = product.deliveryType === 'instant';
    const randomTag = crypto.randomBytes(3).toString('hex').toUpperCase();
    const credentialBundle = isInstant
      ? Array.from({ length: qty }, (_, idx) => {
          const handle = `${category.id}_wt_${randomTag.toLowerCase()}_${idx + 1}`;
          return `Account #${idx + 1}: login=${handle}@mail-wt.net | pass=WT#${randomTag}${idx + 19}! | 2fa=${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        }).join('\n')
      : undefined;

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'social_logs',
      serviceName: `${category.name}: ${product.title} (×${qty})`,
      amountPaid: totalCost,
      status: isInstant ? 'completed' : 'pending',
      inputPayload: {
        categoryId: category.id,
        categoryName: category.name,
        productId: product.id,
        productTitle: product.title,
        specs: product.specs,
        quantity: qty,
        notes: (notes || '').trim(),
        credentials: credentialBundle || null,
      },
      adminNotes: isInstant
        ? 'Instant vault fulfillment completed. Credentials unlocked in your Social Accounts order log.'
        : 'Manual account provisioning queued. Credentials will be delivered by Admin shortly.',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 9: Foreign Numbers (Instant One-Time SMS/OTP Verification across all world countries & 100+ providers)
  app.post('/api/orders/foreign-number', authMiddleware, (req: AuthedRequest, res) => {
    const { countryCode, serviceId } = req.body as {
      countryCode?: string;
      serviceId?: string;
    };
    const countries = db.pricingConfig.foreignCountries;
    const services = db.pricingConfig.foreignServices;
    const country = countries.find((c) => c.code === countryCode);
    const service = services.find(
      (s) => s.id === serviceId || String(s.apiId || '') === String(serviceId || '')
    );

    if (!country || !service) {
      res.status(400).json({ error: 'Please select a valid country and service provider.' });
      return;
    }

    const totalCost = calculateForeignNumberPrice(
      country.code,
      service.id,
      countries,
      services
    );
    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      totalCost,
      'foreign_numbers',
      `Foreign Number (${country.name} · ${service.name} · OTP)`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const nowMs = Date.now();
    const createdAtIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + FOREIGN_NUMBER_CODE_TTL_MS).toISOString();
    const assignedNumber = formatForeignPhoneNumber(country.code, undefined, countries);
    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'foreign_numbers',
      serviceName: `Foreign Number: ${country.name} · ${service.name}`,
      amountPaid: totalCost,
      status: 'in_progress',
      inputPayload: {
        countryCode: country.code,
        countryName: country.name,
        dialCode: country.dialCode,
        serviceId: service.id,
        serviceName: service.name,
        mode: 'one_time',
        phoneNumber: assignedNumber,
        expiresAt: expiresAtIso,
        codeConsumed: false,
        smsCode: null,
        smsMessage: null,
        smsInbox: [],
      },
      createdAt: createdAtIso,
      updatedAt: createdAtIso,
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  app.post('/api/orders/foreign-number/:id/check-sms', authMiddleware, (req: AuthedRequest, res) => {
    const order = db.orders.find(
      (o) => o.id === req.params.id && o.module === 'foreign_numbers'
    );
    if (!order || (order.userId !== req.currentUser!.id && !canAccessAdminPortal(toPublicUser(req.currentUser!)))) {
      res.status(404).json({ error: 'Foreign number order not found.' });
      return;
    }

    const payload = order.inputPayload as Record<string, unknown>;
    const existingCode = typeof payload.smsCode === 'string' && payload.smsCode ? payload.smsCode : null;
    const expiresAt = typeof payload.expiresAt === 'string' ? payload.expiresAt : null;
    const codeConsumed = Boolean(payload.codeConsumed);
    const serviceLabel = String(payload.serviceName || 'Verification');

    if (
      !canCheckForeignNumberSms({
        createdAt: order.createdAt,
        expiresAt,
        smsCode: existingCode,
        codeConsumed,
      })
    ) {
      res.status(400).json({
        error:
          'Verification code expires in 5 minutes and only 1 code is issued per number. You cannot get another code for this line.',
      });
      return;
    }

    const otp = String(Math.floor(100000 + Math.random() * 899999));
    const msg = `Your ${serviceLabel} verification code is ${otp}. Code expires in 5 minutes — single-use only (no second code).`;
    const prevInbox = Array.isArray(payload.smsInbox) ? payload.smsInbox : [];
    payload.smsCode = otp;
    payload.codeConsumed = true;
    payload.smsMessage = msg;
    payload.smsInbox = [
      { code: otp, message: msg, receivedAt: new Date().toISOString() },
      ...prevInbox,
    ];
    order.status = 'completed';
    order.updatedAt = new Date().toISOString();
    saveDb();

    res.json({ order });
  });

  // Module 10: Global Buy eSIM (Instant Profile + Scannable QR Code)
  app.post('/api/orders/esim', authMiddleware, (req: AuthedRequest, res) => {
    const { countryIso, countryName, planId } = req.body as {
      countryIso?: string;
      countryName?: string;
      planId?: string;
    };
    const iso = (countryIso || '').trim().toUpperCase();
    const cleanCountryName = (countryName || '').trim();
    if (!iso || !cleanCountryName || !planId) {
      res.status(400).json({ error: 'Please select a destination country and eSIM data plan.' });
      return;
    }

    const ratePercent = db.pricingConfig.servicePrices.esimRatePercent ?? 100;
    const availablePlans = getPlansForCountry(iso, cleanCountryName, ratePercent);
    const plan = availablePlans.find((p) => p.id === planId);
    if (!plan) {
      res.status(400).json({ error: 'Selected eSIM data plan is unavailable.' });
      return;
    }

    const user = req.currentUser!;
    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    const debit = debitUserWallet(
      user,
      plan.price,
      'esim',
      `eSIM Purchase (${cleanCountryName} · ${plan.dataLabel} ${plan.dataUnit} / ${plan.validityDays}d)`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({ error: debit.validation.error, code: 'INSUFFICIENT_FUNDS', shortfall: debit.validation.shortfall });
      return;
    }

    const activation = buildEsimActivationDetails({
      orderId,
      countryIso: iso,
      countryName: cleanCountryName,
      plan,
      seedTag: crypto.randomBytes(3).toString('hex').toUpperCase(),
    });

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'esim',
      serviceName: `eSIM Purchase (${cleanCountryName} · ${plan.dataLabel} ${plan.dataUnit} / ${plan.validityDays} days)`,
      amountPaid: plan.price,
      status: 'completed',
      inputPayload: {
        ...activation,
        planId: plan.id,
      },
      adminNotes: `Instant eSIM provisioned on ${plan.networks}. Scan QR code in Cellular/SIM settings to activate.`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  // Module 11: Social Media Account Boosting (Live Acctwave API v2 + fallback catalog)
  app.get('/api/boost/catalog', authMiddleware, (_req, res) => {
    res.json({
      services: getActiveBoostCatalog(),
      syncedAt: db.integrations?.acctwaveLastSyncedAt || null,
      liveConfigured: Boolean(getAcctwaveKeyInfo().key),
    });
  });

  app.post('/api/orders/boost', authMiddleware, async (req: AuthedRequest, res) => {
    const { serviceId, link, quantity, comments } = req.body as {
      serviceId?: string | number;
      link?: string;
      quantity?: number;
      comments?: string;
    };
    const keyInfo = getAcctwaveKeyInfo();
    let svc = serviceId !== undefined && serviceId !== null ? findBoostService(serviceId) : undefined;
    if (!svc) {
      res.status(400).json({ error: 'Please select a valid boost service.' });
      return;
    }

    // If Acctwave is configured and local catalog is still using stale numeric IDs, auto-sync once and map by name
    if (keyInfo.key && !String(svc.service).startsWith('svc_')) {
      try {
        const synced = await syncAcctwaveCatalog(keyInfo.key);
        const matched = synced.find(
          (item) =>
            item.name.toLowerCase() === svc!.name.toLowerCase() &&
            item.category.toLowerCase() === svc!.category.toLowerCase()
        ) || synced.find((item) => item.name.toLowerCase() === svc!.name.toLowerCase());
        if (matched) {
          svc = matched;
        }
      } catch {
        // Proceed with existing catalog record; upstream call below will report any issue cleanly
      }
    }

    const cleanLink = (link || '').trim();
    if (!cleanLink) {
      res.status(400).json({ error: 'Please paste the target social account or post link.' });
      return;
    }

    const bounds = getBoostQuantityBounds(svc);
    const qty = Math.floor(Number(quantity) || bounds.defaultQuantity);
    if (qty < bounds.min || qty > bounds.max) {
      res.status(400).json({
        error: `Quantity must be between ${bounds.min.toLocaleString()} and ${bounds.max.toLocaleString()}.`,
      });
      return;
    }

    const totalCost = calculateBoostOrderCost(svc, qty, db.pricingConfig.servicePrices);
    const user = req.currentUser!;
    const balanceCheck = validateWalletBalance(user.walletBalance, totalCost);
    if (!balanceCheck.ok) {
      res.status(402).json({
        error: balanceCheck.error,
        code: 'INSUFFICIENT_FUNDS',
        shortfall: balanceCheck.shortfall,
      });
      return;
    }

    const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
    let provider: 'acctwave' | 'local' = 'local';
    let providerOrderId: string | undefined;
    let providerCharge: number | undefined;
    let providerStatus = 'Queued';
    let orderStatus: ServiceOrder['status'] = 'completed';
    let adminNotes = 'Boost order queued (configure Acctwave API key in Admin to dispatch live).';

    if (keyInfo.key) {
      try {
        const client = createAcctwaveClient(keyInfo.key);
        const payload = buildAcctwaveOrderPayload(svc, cleanLink, qty);
        const upstream = await client.placeOrder({
          ...payload,
          idempotencyKey: orderId,
        });
        provider = 'acctwave';
        providerOrderId = String(upstream.order);
        providerCharge = Number(upstream.charge);
        providerStatus = 'Pending';
        orderStatus = 'in_progress';
        adminNotes = `Dispatched live via Acctwave API v2 (Order #${providerOrderId}).`;
      } catch (err) {
        if (err instanceof AcctwaveApiError) {
          const httpStatus = err.status === 402 ? 402 : err.status >= 400 && err.status < 500 ? 400 : 502;
          const prefix =
            err.status === 402
              ? 'Supplier wallet balance on Acctwave is currently too low to dispatch this order. '
              : '';
          res.status(httpStatus).json({
            error: `${prefix}${err.message}`,
            code: err.code || 'ACCTWAVE_ORDER_ERROR',
          });
          return;
        }
        res.status(502).json({ error: 'Unable to dispatch order to Acctwave upstream.' });
        return;
      }
    }

    const debit = debitUserWallet(
      user,
      totalCost,
      'boost_account',
      `Boost Account: ${svc.name} (${bounds.isPackage ? '1 Package' : `${qty.toLocaleString()} qty`})`,
      orderId
    );
    if (!debit.ok) {
      res.status(402).json({
        error: debit.validation.error,
        code: 'INSUFFICIENT_FUNDS',
        shortfall: debit.validation.shortfall,
      });
      return;
    }

    const order: ServiceOrder = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      module: 'boost_account',
      serviceName: `Boost #${svc.service}: ${svc.name}`,
      amountPaid: totalCost,
      status: orderStatus,
      inputPayload: {
        serviceId: svc.service,
        serviceName: svc.name,
        category: svc.category,
        type: svc.type,
        link: cleanLink,
        quantity: qty,
        comments: (comments || '').trim() || null,
        cancelEligible: Boolean(svc.cancel),
        provider,
        providerOrderId: providerOrderId || null,
        providerCharge: providerCharge ?? null,
        providerStatus,
        refundedToWallet: false,
      },
      adminNotes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.unshift(order);
    saveDb();
    res.json({ order, walletBalance: user.walletBalance });
  });

  app.post('/api/orders/boost/:id/refresh-status', authMiddleware, async (req: AuthedRequest, res) => {
    const order = db.orders.find((o) => o.id === req.params.id && o.module === 'boost_account');
    if (
      !order ||
      (order.userId !== req.currentUser!.id && !canAccessAdminPortal(toPublicUser(req.currentUser!)))
    ) {
      res.status(404).json({ error: 'Boost order not found.' });
      return;
    }

    const payload = (order.inputPayload || {}) as Record<string, unknown>;
    const providerOrderId = payload.providerOrderId ? String(payload.providerOrderId) : '';
    const keyInfo = getAcctwaveKeyInfo();

    if (!providerOrderId || !keyInfo.key) {
      res.json({ order, walletBalance: req.currentUser!.walletBalance });
      return;
    }

    try {
      const client = createAcctwaveClient(keyInfo.key);
      const statusRes = await client.getOrderStatus(providerOrderId);
      const mapped = mapAcctwaveStatusToOrderStatus(statusRes.status);
      payload.providerStatus = statusRes.status;
      if (statusRes.start_count !== undefined) payload.startCount = statusRes.start_count;
      if (statusRes.remains !== undefined) payload.remains = statusRes.remains;
      order.status = mapped;
      order.updatedAt = new Date().toISOString();

      const owner = db.users.find((u) => u.id === order.userId);
      if (mapped === 'cancelled' && !payload.refundedToWallet && owner && order.amountPaid > 0) {
        creditUserWallet(
          owner,
          order.amountPaid,
          'boost_account',
          `Refund for cancelled Boost order ${order.id} (Acctwave #${providerOrderId})`,
          order.id
        );
        payload.refundedToWallet = true;
        order.adminNotes = `Cancelled by upstream (#${providerOrderId}); wallet refunded.`;
      }

      saveDb();
      const callerBalance =
        req.currentUser!.id === owner?.id ? owner.walletBalance : req.currentUser!.walletBalance;
      res.json({ order, walletBalance: callerBalance });
    } catch (err) {
      res.status(err instanceof AcctwaveApiError ? err.status : 502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch Acctwave order status.',
      });
    }
  });

  app.post('/api/orders/boost/:id/cancel', authMiddleware, async (req: AuthedRequest, res) => {
    const order = db.orders.find((o) => o.id === req.params.id && o.module === 'boost_account');
    if (
      !order ||
      (order.userId !== req.currentUser!.id && !canAccessAdminPortal(toPublicUser(req.currentUser!)))
    ) {
      res.status(404).json({ error: 'Boost order not found.' });
      return;
    }
    const payload = (order.inputPayload || {}) as Record<string, unknown>;
    const providerOrderId = payload.providerOrderId ? String(payload.providerOrderId) : '';
    const keyInfo = getAcctwaveKeyInfo();

    if (!providerOrderId || !keyInfo.key) {
      res.status(400).json({ error: 'Only live Acctwave orders with an upstream ID can request cancellation.' });
      return;
    }

    try {
      const client = createAcctwaveClient(keyInfo.key);
      const cancelRes = await client.cancelOrder(providerOrderId);
      payload.providerStatus = cancelRes.cancellation || 'Cancellation requested';
      order.adminNotes = `Cancellation requested via Acctwave API (#${providerOrderId}).`;
      order.updatedAt = new Date().toISOString();
      saveDb();
      res.json({ order });
    } catch (err) {
      res.status(err instanceof AcctwaveApiError ? err.status : 502).json({
        error: err instanceof Error ? err.message : 'Unable to request cancellation on Acctwave.',
      });
    }
  });

  // --- ADMIN PORTAL ROUTES (RBAC PROTECTED) ---
  app.get('/api/admin/overview', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    const can = (perm: AdminPermission) => canAccessAdminModule(admin, perm);

    res.json({
      fundingRequests: can('funding') ? db.fundingRequests : [],
      orders: db.orders.filter((o) => {
        if (admin.role === 'super_admin') return true;
        return admin.permissions.includes(o.module as AdminPermission);
      }),
      cargoShipments: can('cargo') ? db.cargoShipments : [],
      receiptTemplates: can('receipts') ? db.receiptTemplates : [],
      subAdmins:
        admin.role === 'super_admin'
          ? db.users.filter((u) => u.role === 'sub_admin').map(toPublicUser)
          : [],
      usersCount: db.users.length,
      emailLogs: can('funding') || admin.role === 'super_admin' ? db.emailLogs : [],
    });
  });

  app.post('/api/admin/funding/:id/approve', authMiddleware, adminMiddleware('funding'), (req: AuthedRequest, res) => {
    const reqItem = db.fundingRequests.find((f) => f.id === req.params.id);
    if (!reqItem || reqItem.status !== 'pending') {
      res.status(404).json({ error: 'Pending funding request not found.' });
      return;
    }
    const targetUser = db.users.find((u) => u.id === reqItem.userId);
    if (!targetUser) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const before = targetUser.walletBalance;
    const after = before + reqItem.amount;
    targetUser.walletBalance = after;

    reqItem.status = 'approved';
    reqItem.reviewedBy = req.currentUser!.fullName;
    reqItem.reviewedAt = new Date().toISOString();

    const tx: WalletTransaction = {
      id: `tx-${crypto.randomUUID().slice(0, 8)}`,
      userId: targetUser.id,
      type: 'credit',
      amount: reqItem.amount,
      balanceBefore: before,
      balanceAfter: after,
      module: 'wallet_funding',
      referenceId: reqItem.id,
      description: `Approved Kuda Bank Transfer (${reqItem.senderReference})`,
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(tx);
    saveDb();
    res.json({ request: reqItem, transaction: tx, userBalance: after });
  });

  app.post('/api/admin/funding/:id/reject', authMiddleware, adminMiddleware('funding'), (req: AuthedRequest, res) => {
    const reqItem = db.fundingRequests.find((f) => f.id === req.params.id);
    if (!reqItem || reqItem.status !== 'pending') {
      res.status(404).json({ error: 'Pending funding request not found.' });
      return;
    }
    reqItem.status = 'rejected';
    reqItem.adminNote = (req.body as { note?: string }).note || 'Payment not confirmed in Kuda Bank statement.';
    reqItem.reviewedBy = req.currentUser!.fullName;
    reqItem.reviewedAt = new Date().toISOString();
    saveDb();
    res.json({ request: reqItem });
  });

  app.post('/api/admin/orders/:id/deliver', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, order.module as AdminPermission)) {
      res.status(403).json({ error: 'You do not have permission to fulfill this module order.' });
      return;
    }

    const { deliverableName, deliverableDataUrl, adminNotes, status } = req.body as {
      deliverableName?: string;
      deliverableDataUrl?: string;
      adminNotes?: string;
      status?: ServiceOrder['status'];
    };

    order.status = status || 'completed';
    if (deliverableName) order.adminDeliverableName = deliverableName;
    if (deliverableDataUrl) {
      if (deliverableDataUrl.startsWith('data:')) {
        const match = deliverableDataUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const mime = match[1].toLowerCase();
          const base64Payload = match[2];
          const extFromFile = deliverableName?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
          const ext = mime.includes('webm')
            ? 'webm'
            : mime.includes('quicktime') || extFromFile === 'mov'
              ? 'mov'
              : mime.includes('mp4')
                ? 'mp4'
                : mime.includes('jpeg') || mime.includes('jpg')
                  ? 'jpg'
                  : mime.includes('webp')
                    ? 'webp'
                    : mime.includes('png')
                      ? 'png'
                      : extFromFile || 'bin';
          if (!fs.existsSync(MEDIA_DIR)) {
            fs.mkdirSync(MEDIA_DIR, { recursive: true });
          }
          const safeFilename = `deliverable-${order.id}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
          fs.writeFileSync(path.join(MEDIA_DIR, safeFilename), Buffer.from(base64Payload, 'base64'));
          order.adminDeliverableDataUrl = `/uploads/media/${safeFilename}`;
        } else {
          order.adminDeliverableDataUrl = deliverableDataUrl;
        }
      } else {
        order.adminDeliverableDataUrl = deliverableDataUrl;
      }
    }
    if (adminNotes) order.adminNotes = adminNotes;
    order.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ order });
  });

  app.post('/api/admin/cargo/:id/checkpoint', authMiddleware, adminMiddleware('cargo'), (req: AuthedRequest, res) => {
    const shipment = db.cargoShipments.find((c) => c.id === req.params.id);
    if (!shipment) {
      res.status(404).json({ error: 'Cargo shipment not found.' });
      return;
    }
    const {
      locationName,
      lat,
      lng,
      statusText,
      status,
      facilityCode,
      checkpointType,
      custodyHandler,
      customsStatus,
      estimatedDelivery,
    } = req.body as {
      locationName?: string;
      lat?: number;
      lng?: number;
      statusText?: string;
      status?: CargoShipment['status'];
      facilityCode?: string;
      checkpointType?: CargoCheckpointType;
      custodyHandler?: string;
      customsStatus?: CargoCustomsStatus;
      estimatedDelivery?: string;
    };
    if (!locationName?.trim() || !statusText?.trim()) {
      res.status(400).json({ error: 'Location name and status update text are required.' });
      return;
    }

    const numLat = Number(lat);
    const numLng = Number(lng);
    const nextLat = Number.isFinite(numLat) ? numLat : shipment.currentCoords.lat;
    const nextLng = Number.isFinite(numLng) ? numLng : shipment.currentCoords.lng;

    const now = new Date().toISOString();
    shipment.waypoints.push({
      id: `wp-${crypto.randomUUID().slice(0, 6)}`,
      locationName: locationName.trim(),
      lat: nextLat,
      lng: nextLng,
      statusText: statusText.trim(),
      facilityCode: facilityCode?.trim() || undefined,
      checkpointType: checkpointType || undefined,
      custodyHandler: custodyHandler?.trim() || shipment.companyName,
      recordedAt: now,
      recordedBy: req.currentUser!.fullName,
    });
    shipment.currentCoords = { lat: nextLat, lng: nextLng };
    shipment.status = status || 'at_checkpoint';
    if (customsStatus) shipment.customsStatus = customsStatus;
    if (estimatedDelivery?.trim()) shipment.estimatedDelivery = estimatedDelivery.trim();
    if (shipment.status === 'delivered' && shipment.planType === 'single_use') {
      shipment.linkExpired = true;
    }
    shipment.updatedAt = now;
    saveDb();
    res.json({ shipment });
  });

  app.post('/api/admin/templates', authMiddleware, adminMiddleware('receipts'), (req: AuthedRequest, res) => {
    const { name, templateType, backgroundDataUrl, coordinateMap } = req.body as Partial<ReceiptTemplate>;
    if (!name?.trim() || !templateType) {
      res.status(400).json({ error: 'Template name and type are required.' });
      return;
    }
    const baseTemplate = db.receiptTemplates.find((t) => t.templateType === templateType);
    const tpl: ReceiptTemplate = {
      id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      templateType,
      backgroundDataUrl,
      canvasWidth: 760,
      canvasHeight: 1020,
      coordinateMap: coordinateMap && coordinateMap.length > 0 ? coordinateMap : baseTemplate?.coordinateMap || [],
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.receiptTemplates.unshift(tpl);
    saveDb();
    res.json({ template: tpl });
  });

  // Super Admin only: Sub-Admin RBAC Management
  app.post('/api/admin/subadmins', authMiddleware, adminMiddleware(), async (req: AuthedRequest, res) => {
    if (req.currentUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admins can create Sub-Admin accounts.' });
      return;
    }
    const { fullName, email, password, permissions } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      permissions?: AdminPermission[];
    };
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!fullName?.trim() || !cleanEmail || !password || password.length < 6) {
      res.status(400).json({ error: 'Full name, valid email, and password (6+ chars) are required.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Email already registered.' });
      return;
    }
    let supabaseUserId: string | undefined;
    const sbEnv = getSupabaseEnvConfig();
    if (sbEnv.hasServiceRole) {
      try {
        const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
        const { data } = await sbAdmin.auth.admin.createUser({
          email: cleanEmail,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName.trim() },
        });
        if (data?.user?.id) {
          supabaseUserId = data.user.id;
        }
      } catch {
        // Proceed with local staff credential creation
      }
    }
    const sub: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      supabaseUserId,
      email: cleanEmail,
      fullName: fullName.trim(),
      role: 'sub_admin',
      permissions: Array.isArray(permissions) ? permissions : [],
      walletBalance: 0,
      emailVerified: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };
    db.users.push(sub);
    saveDb();
    await syncUserToSupabasePublicTable(sub);
    res.json({ subAdmin: toPublicUser(sub) });
  });

  app.patch('/api/admin/subadmins/:id', authMiddleware, adminMiddleware(), async (req: AuthedRequest, res) => {
    if (req.currentUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admins can update Sub-Admin permissions.' });
      return;
    }
    const sub = db.users.find((u) => u.id === req.params.id && u.role === 'sub_admin');
    if (!sub) {
      res.status(404).json({ error: 'Sub-Admin not found.' });
      return;
    }
    const { permissions, password } = req.body as {
      permissions?: AdminPermission[];
      password?: string;
    };
    if (Array.isArray(permissions)) {
      sub.permissions = permissions;
    }
    if (typeof password === 'string' && password.trim().length > 0) {
      if (password.trim().length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      sub.passwordHash = hashPassword(password.trim());
      const sbEnv = getSupabaseEnvConfig();
      if (sbEnv.hasServiceRole && sub.supabaseUserId) {
        try {
          const sbAdmin = createSupabaseServiceClient(sbEnv.url, sbEnv.serviceRoleKey);
          await sbAdmin.auth.admin.updateUserById(sub.supabaseUserId, { password: password.trim() });
        } catch {
          // ignore
        }
      }
    }
    saveDb();
    await syncUserToSupabasePublicTable(sub);
    res.json({ subAdmin: toPublicUser(sub) });
  });

  app.delete('/api/admin/subadmins/:id', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    if (req.currentUser!.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admins can delete Sub-Admin accounts.' });
      return;
    }
    const idx = db.users.findIndex((u) => u.id === req.params.id && u.role === 'sub_admin');
    if (idx === -1) {
      res.status(404).json({ error: 'Sub-Admin account not found.' });
      return;
    }
    const [removed] = db.users.splice(idx, 1);
    for (const [tok, uid] of Object.entries(db.sessions)) {
      if (uid === removed.id) {
        delete db.sessions[tok];
      }
    }
    saveDb();
    res.json({ ok: true });
  });

  // Admin Pricing & Inventory Management
  app.patch('/api/admin/pricing/services', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const { servicePrices } = req.body as { servicePrices?: ServicePricesConfig };
    if (!servicePrices || typeof servicePrices.receipt !== 'number') {
      res.status(400).json({ error: 'Valid servicePrices configuration is required.' });
      return;
    }
    const sanitize = (v: unknown, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };
    const cur = db.pricingConfig.servicePrices;
    db.pricingConfig.servicePrices = {
      receipt: sanitize(servicePrices.receipt, cur.receipt),
      flight_ticket: sanitize(servicePrices.flight_ticket, cur.flight_ticket),
      ai_video: sanitize(servicePrices.ai_video, cur.ai_video),
      consignment_video: sanitize(servicePrices.consignment_video, cur.consignment_video),
      cargo_single_use: sanitize(servicePrices.cargo_single_use, cur.cargo_single_use),
      cargo_custom_build: sanitize(servicePrices.cargo_custom_build, cur.cargo_custom_build),
      picture_edit: sanitize(servicePrices.picture_edit, cur.picture_edit),
      esimRatePercent: Math.max(10, sanitize(servicePrices.esimRatePercent, cur.esimRatePercent ?? 100)),
      boostRatePercent: Math.max(10, sanitize(servicePrices.boostRatePercent, cur.boostRatePercent ?? 100)),
      boostCategoryMultipliers: cur.boostCategoryMultipliers || {},
      boostServiceOverrides: cur.boostServiceOverrides || {},
      web_agency: {
        ecommerce: sanitize(servicePrices.web_agency?.ecommerce, cur.web_agency.ecommerce),
        corporate: sanitize(servicePrices.web_agency?.corporate, cur.web_agency.corporate),
        logistics: sanitize(servicePrices.web_agency?.logistics, cur.web_agency.logistics),
        custom: sanitize(servicePrices.web_agency?.custom, cur.web_agency.custom),
      },
      support: {
        standard_call: sanitize(servicePrices.support?.standard_call, cur.support.standard_call),
        face_install: sanitize(servicePrices.support?.face_install, cur.support.face_install),
        full_body_install: sanitize(servicePrices.support?.full_body_install, cur.support.full_body_install),
      },
    };
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  app.patch('/api/admin/pricing/boost', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'boost_account')) {
      res.status(403).json({ error: 'Missing boost_account permission to edit Boost pricing.' });
      return;
    }
    const { boostRatePercent, boostCategoryMultipliers, boostServiceOverrides } = req.body as {
      boostRatePercent?: number;
      boostCategoryMultipliers?: Record<string, number>;
      boostServiceOverrides?: Record<string, number>;
    };
    const cur = db.pricingConfig.servicePrices;
    if (typeof boostRatePercent === 'number' && Number.isFinite(boostRatePercent) && boostRatePercent >= 10) {
      cur.boostRatePercent = Math.round(boostRatePercent);
    }
    if (boostCategoryMultipliers && typeof boostCategoryMultipliers === 'object') {
      const nextCat: Record<string, number> = { ...(cur.boostCategoryMultipliers || {}) };
      for (const [cat, val] of Object.entries(boostCategoryMultipliers)) {
        const num = Number(val);
        if (val === null || num <= 0) {
          delete nextCat[cat];
        } else if (Number.isFinite(num) && num >= 10) {
          nextCat[cat] = Math.round(num);
        }
      }
      cur.boostCategoryMultipliers = nextCat;
    }
    if (boostServiceOverrides && typeof boostServiceOverrides === 'object') {
      const nextSvc: Record<string, number> = { ...(cur.boostServiceOverrides || {}) };
      for (const [svcId, val] of Object.entries(boostServiceOverrides)) {
        const num = Number(val);
        if (val === null || num < 0) {
          delete nextSvc[svcId];
        } else if (Number.isFinite(num) && num >= 0) {
          nextSvc[svcId] = Math.round(num);
        }
      }
      cur.boostServiceOverrides = nextSvc;
    }
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  // Acctwave API v2 Admin Integration Routes (Key stays strictly on server)
  app.get('/api/admin/integrations/acctwave', authMiddleware, adminMiddleware(), (_req: AuthedRequest, res) => {
    const info = getAcctwaveKeyInfo();
    res.json({
      configured: Boolean(info.key),
      source: info.source,
      maskedKey: info.maskedKey,
      lastSyncedAt: db.integrations?.acctwaveLastSyncedAt || null,
      cachedServicesCount: getActiveBoostCatalog().length,
    });
  });

  app.post('/api/admin/integrations/acctwave/key', authMiddleware, adminMiddleware(), async (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin') {
      res.status(403).json({ error: 'Only Super Admin can configure API integration keys.' });
      return;
    }
    const { apiKey } = req.body as { apiKey?: string };
    const clean = (apiKey || '').trim();
    if (!clean) {
      db.integrations = { ...(db.integrations || {}), acctwaveApiKey: undefined };
      saveDb();
      const info = getAcctwaveKeyInfo();
      res.json({
        configured: Boolean(info.key),
        source: info.source,
        maskedKey: info.maskedKey,
        lastSyncedAt: db.integrations?.acctwaveLastSyncedAt || null,
        cachedServicesCount: getActiveBoostCatalog().length,
      });
      return;
    }

    try {
      const client = createAcctwaveClient(clean);
      const balanceRes = await client.getBalance();
      db.integrations = {
        ...(db.integrations || {}),
        acctwaveApiKey: clean,
      };
      const synced = await syncAcctwaveCatalog(clean);
      const info = getAcctwaveKeyInfo();
      res.json({
        configured: Boolean(info.key),
        source: info.source,
        maskedKey: info.maskedKey,
        balance: balanceRes.balance,
        currency: balanceRes.currency,
        lastSyncedAt: db.integrations?.acctwaveLastSyncedAt || null,
        cachedServicesCount: synced.length,
      });
    } catch (err) {
      res.status(err instanceof AcctwaveApiError ? err.status : 502).json({
        error: err instanceof Error ? err.message : 'Unable to verify Acctwave API key.',
      });
    }
  });

  app.get('/api/admin/integrations/acctwave/balance', authMiddleware, adminMiddleware(), async (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'boost_account')) {
      res.status(403).json({ error: 'Missing permission to inspect Acctwave balance.' });
      return;
    }
    const info = getAcctwaveKeyInfo();
    if (!info.key) {
      res.status(400).json({ error: 'Acctwave API key is not configured.' });
      return;
    }
    try {
      const balanceRes = await createAcctwaveClient(info.key).getBalance();
      res.json(balanceRes);
    } catch (err) {
      res.status(err instanceof AcctwaveApiError ? err.status : 502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch Acctwave wallet balance.',
      });
    }
  });

  app.post('/api/admin/integrations/acctwave/sync', authMiddleware, adminMiddleware(), async (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'boost_account')) {
      res.status(403).json({ error: 'Missing boost_account permission to sync Acctwave catalog.' });
      return;
    }
    try {
      const synced = await syncAcctwaveCatalog();
      res.json({
        syncedCount: synced.length,
        lastSyncedAt: db.integrations?.acctwaveLastSyncedAt || new Date().toISOString(),
      });
    } catch (err) {
      res.status(err instanceof AcctwaveApiError ? err.status : 502).json({
        error: err instanceof Error ? err.message : 'Unable to sync Acctwave catalog.',
      });
    }
  });

  // Upload showcase media (Consignment showcase video & Picture studio before/after images)
  app.post('/api/admin/media/upload', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (
      admin.role !== 'super_admin' &&
      !canAccessAdminModule(admin, 'site_settings') &&
      !canAccessAdminModule(admin, 'consignment_video') &&
      !canAccessAdminModule(admin, 'picture_edit')
    ) {
      res.status(403).json({ error: 'Missing permission to upload showcase media.' });
      return;
    }
    const { slot, fileName, dataUrl, title } = req.body as {
      slot?: 'consignment_video' | 'picture_before' | 'picture_after';
      fileName?: string;
      dataUrl?: string;
      title?: string;
    };
    if (!slot || !['consignment_video', 'picture_before', 'picture_after'].includes(slot)) {
      res.status(400).json({ error: 'Invalid media showcase slot.' });
      return;
    }
    if (!dataUrl || !dataUrl.startsWith('data:')) {
      res.status(400).json({ error: 'Please select a valid video or image file.' });
      return;
    }
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Malformed base64 media payload.' });
      return;
    }
    const mime = match[1].toLowerCase();
    const base64Payload = match[2];
    const extFromFile = fileName?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
    const ext = mime.includes('webm')
      ? 'webm'
      : mime.includes('quicktime') || extFromFile === 'mov'
        ? 'mov'
        : mime.includes('mp4')
          ? 'mp4'
          : mime.includes('jpeg') || mime.includes('jpg')
            ? 'jpg'
            : mime.includes('webp')
              ? 'webp'
              : mime.includes('png')
                ? 'png'
                : extFromFile || 'bin';

    if (!fs.existsSync(MEDIA_DIR)) {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
    }
    const safeFilename = `${slot}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, safeFilename), Buffer.from(base64Payload, 'base64'));
    const publicUrl = `/uploads/media/${safeFilename}`;

    if (!db.pricingConfig.siteContent) {
      db.pricingConfig.siteContent = createDefaultSiteContent();
    }
    if (slot === 'consignment_video') {
      db.pricingConfig.siteContent.consignmentShowcaseVideoUrl = publicUrl;
      if (title?.trim()) db.pricingConfig.siteContent.consignmentShowcaseTitle = title.trim();
    } else if (slot === 'picture_before') {
      db.pricingConfig.siteContent.pictureShowcaseBeforeUrl = publicUrl;
      if (title?.trim()) db.pricingConfig.siteContent.pictureShowcaseTitle = title.trim();
    } else if (slot === 'picture_after') {
      db.pricingConfig.siteContent.pictureShowcaseAfterUrl = publicUrl;
      if (title?.trim()) db.pricingConfig.siteContent.pictureShowcaseTitle = title.trim();
    }
    saveDb();
    res.json({ url: publicUrl, pricingConfig: db.pricingConfig });
  });

  app.patch('/api/admin/pricing/social', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'social_logs')) {
      res.status(403).json({ error: 'Missing social_logs permission to edit social catalog prices.' });
      return;
    }
    const { categoryId, products } = req.body as {
      categoryId?: string;
      products?: SocialLogCategory['products'];
    };
    const targetCategory = db.pricingConfig.socialCategories.find((c) => c.id === categoryId);
    if (!targetCategory || !Array.isArray(products)) {
      res.status(400).json({ error: 'Valid categoryId and products array are required.' });
      return;
    }
    for (const incoming of products) {
      const existing = targetCategory.products.find((p) => p.id === incoming.id);
      if (existing) {
        const nextPrice = Number(incoming.price);
        const nextStock = Number(incoming.stock);
        if (Number.isFinite(nextPrice) && nextPrice >= 0) {
          existing.price = Math.round(nextPrice);
        }
        if (Number.isFinite(nextStock) && nextStock >= 0) {
          existing.stock = Math.round(nextStock);
        }
      }
    }
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  app.patch('/api/admin/pricing/foreign', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'foreign_numbers')) {
      res.status(403).json({ error: 'Missing foreign_numbers permission to edit number prices.' });
      return;
    }
    const { foreignCountries, foreignServices } = req.body as {
      foreignCountries?: ForeignNumberCountry[];
      foreignServices?: ForeignNumberService[];
    };
    if (Array.isArray(foreignCountries)) {
      const sanitizedCountries: ForeignNumberCountry[] = [];
      const seenCodes = new Set<string>();
      for (const incoming of foreignCountries) {
        const code = String(incoming.code || '').trim().toUpperCase();
        const name = String(incoming.name || '').trim();
        if (!code || !name || seenCodes.has(code)) continue;
        seenCodes.add(code);
        const existing = db.pricingConfig.foreignCountries.find((c) => c.code === code);
        const oneTime = Number(incoming.oneTimePrice);
        const avail = Number(incoming.availableCount);
        const rawDial = String(incoming.dialCode || existing?.dialCode || '+1').trim();
        const dialCode = rawDial.startsWith('+') ? rawDial : `+${rawDial}`;
        sanitizedCountries.push({
          id: typeof incoming.id === 'number' ? incoming.id : existing?.id,
          code,
          name,
          flag: typeof incoming.flag === 'string' && incoming.flag.trim() ? incoming.flag.trim() : existing?.flag,
          dialCode,
          areaCodes:
            Array.isArray(incoming.areaCodes) && incoming.areaCodes.length > 0
              ? incoming.areaCodes.map((a) => String(a).trim()).filter(Boolean)
              : existing?.areaCodes?.length
                ? existing.areaCodes
                : ['415', '212'],
          oneTimePrice:
            Number.isFinite(oneTime) && oneTime >= 0
              ? Math.round(oneTime)
              : (existing?.oneTimePrice ?? 4500),
          availableCount:
            Number.isFinite(avail) && avail >= 0
              ? Math.round(avail)
              : (existing?.availableCount ?? 100),
        });
      }
      if (sanitizedCountries.length === 0) {
        res.status(400).json({ error: 'At least one foreign country must remain configured.' });
        return;
      }
      db.pricingConfig.foreignCountries = sanitizedCountries;
    }
    if (Array.isArray(foreignServices)) {
      const sanitizedServices: ForeignNumberService[] = [];
      const seenIds = new Set<string>();
      for (const incoming of foreignServices) {
        const id = String(incoming.id || '').trim();
        const name = String(incoming.name || '').trim();
        if (!id || !name || seenIds.has(id)) continue;
        seenIds.add(id);
        const existing = db.pricingConfig.foreignServices.find((s) => s.id === id);
        const surcharge = Number(incoming.surcharge);
        const numericId = Number(incoming.apiId ?? id);
        sanitizedServices.push({
          id,
          apiId: Number.isFinite(numericId) && numericId > 0 ? numericId : existing?.apiId,
          name,
          surcharge:
            Number.isFinite(surcharge) && surcharge >= 0
              ? Math.round(surcharge)
              : (existing?.surcharge ?? 0),
        });
      }
      if (sanitizedServices.length === 0) {
        res.status(400).json({ error: 'At least one service provider must remain configured.' });
        return;
      }
      db.pricingConfig.foreignServices = sanitizedServices;
    }
    db.pricingConfig.foreignCatalogVersion = FOREIGN_CATALOG_VERSION;
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  // Admin Site CMS & Content Settings
  app.patch('/api/admin/site-content', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'site_settings')) {
      res.status(403).json({ error: 'Missing site_settings permission to update website content.' });
      return;
    }
    const { siteContent } = req.body as { siteContent?: Partial<SiteContentConfig> };
    if (!siteContent || typeof siteContent !== 'object') {
      res.status(400).json({ error: 'Valid siteContent payload is required.' });
      return;
    }
    const cur = db.pricingConfig.siteContent || createDefaultSiteContent();
    const next: SiteContentConfig = { ...cur };
    for (const key of Object.keys(cur) as Array<keyof SiteContentConfig>) {
      if (typeof siteContent[key] === 'string') {
        next[key] = siteContent[key]!.trim();
      }
    }
    db.pricingConfig.siteContent = next;
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  // Admin Video Tutorials Upload & Management
  app.post('/api/admin/tutorials', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'tutorials')) {
      res.status(403).json({ error: 'Missing tutorials permission to upload tutorial videos.' });
      return;
    }
    const { title, category, description, durationLabel, videoUrl, videoDataUrl, fileName } = req.body as {
      title?: string;
      category?: string;
      description?: string;
      durationLabel?: string;
      videoUrl?: string;
      videoDataUrl?: string;
      fileName?: string;
    };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Tutorial title is required.' });
      return;
    }

    const id = `tut-${crypto.randomUUID().slice(0, 8)}`;
    let resolvedUrl = (videoUrl || '').trim();

    if (videoDataUrl && videoDataUrl.startsWith('data:')) {
      const match = videoDataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({ error: 'Invalid encoded video data.' });
        return;
      }
      const mime = match[1].toLowerCase();
      const base64Payload = match[2];
      const extFromFile = fileName?.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
      const ext =
        mime.includes('webm')
          ? 'webm'
          : mime.includes('quicktime') || extFromFile === 'mov'
            ? 'mov'
            : 'mp4';
      const safeFilename = `${id}.${ext}`;
      if (!fs.existsSync(TUTORIALS_DIR)) {
        fs.mkdirSync(TUTORIALS_DIR, { recursive: true });
      }
      fs.writeFileSync(path.join(TUTORIALS_DIR, safeFilename), Buffer.from(base64Payload, 'base64'));
      resolvedUrl = `/uploads/tutorials/${safeFilename}`;
    }

    if (!resolvedUrl) {
      res.status(400).json({ error: 'Please upload a video file or provide a video/YouTube URL.' });
      return;
    }

    const tutorial: TutorialVideo = {
      id,
      title: title.trim(),
      category: (category || 'General Guide').trim() || 'General Guide',
      description: (description || '').trim(),
      videoUrl: resolvedUrl,
      durationLabel: (durationLabel || '').trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    if (!Array.isArray(db.pricingConfig.tutorials)) {
      db.pricingConfig.tutorials = [];
    }
    db.pricingConfig.tutorials.unshift(tutorial);
    saveDb();
    res.json({ tutorial, pricingConfig: db.pricingConfig });
  });

  app.delete('/api/admin/tutorials/:id', authMiddleware, adminMiddleware(), (req: AuthedRequest, res) => {
    const admin = toPublicUser(req.currentUser!);
    if (admin.role !== 'super_admin' && !canAccessAdminModule(admin, 'tutorials')) {
      res.status(403).json({ error: 'Missing tutorials permission to delete tutorial videos.' });
      return;
    }
    if (!Array.isArray(db.pricingConfig.tutorials)) {
      res.status(404).json({ error: 'Tutorial not found.' });
      return;
    }
    const idx = db.pricingConfig.tutorials.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Tutorial not found.' });
      return;
    }
    const [removed] = db.pricingConfig.tutorials.splice(idx, 1);
    if (removed.videoUrl.startsWith('/uploads/tutorials/')) {
      const localName = path.basename(removed.videoUrl);
      const localPath = path.join(TUTORIALS_DIR, localName);
      if (fs.existsSync(localPath)) {
        try {
          fs.unlinkSync(localPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    saveDb();
    res.json({ pricingConfig: db.pricingConfig });
  });

  const escapeHtmlAttr = (val: string) =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rewriteTrackingHead = (html: string, rawCode: string): string => {
    const clean = decodeURIComponent(rawCode || '').trim();
    const upper = clean.toUpperCase();
    const lower = clean.toLowerCase();
    const shipment = db.cargoShipments.find(
      (c) =>
        c.trackingCode.toUpperCase() === upper ||
        (c.shareToken && c.shareToken.toLowerCase() === lower)
    );
    const title = shipment
      ? `${shipment.companyName} — Waybill ${shipment.trackingCode}`
      : 'Live Shipment Telemetry';
    const desc = shipment
      ? `Live shipment status for waybill ${shipment.trackingCode}: ${shipment.originLabel} to ${shipment.destinationLabel}.`
      : 'Real-time parcel route telemetry and checkpoint history.';
    const safeTitle = escapeHtmlAttr(title);
    const safeDesc = escapeHtmlAttr(desc);
    return html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
        `<meta name="description" content="${safeDesc}" />`
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:title" content="${safeTitle}" />`
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
        `<meta property="og:description" content="${safeDesc}" />`
      );
  };

  // Vite integration in dev vs static dist in production vs serverless handler on Vercel
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!mountFrontend) {
    // Vercel serves static assets from dist/ directly via CDN; Express only handles /api/* and /s/:code
    app.get('/s/:code', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      try {
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const html = rewriteTrackingHead(rawHtml, req.params.code || '');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch {
        res.status(404).send('Tracking page unavailable.');
      }
    });
  } else if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get('/s/:code', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const html = rewriteTrackingHead(transformed, req.params.code || '');
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('/s/:code', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const html = rewriteTrackingHead(rawHtml, req.params.code || '');
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  const app = await createApp({ mountFrontend: true });
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Wealthtools server running at http://localhost:${port}`);
    if (getAcctwaveKeyInfo().key && !db.integrations?.acctwaveCachedServices?.length) {
      syncAcctwaveCatalog().catch(() => {
        // Non-blocking background sync fallback
      });
    }
  });
}

const isDirectExecution =
  !isVercelRuntime &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  startServer();
}

