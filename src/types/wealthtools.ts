export type UserRole = 'user' | 'sub_admin' | 'super_admin';

export type ModuleKey =
  | 'receipts'
  | 'consignment_video'
  | 'ai_video'
  | 'cargo'
  | 'flight'
  | 'web_agency'
  | 'support'
  | 'picture_edit'
  | 'social_logs'
  | 'foreign_numbers'
  | 'esim'
  | 'boost_account'
  | 'tutorials';

export type AdminPermission =
  | 'funding'
  | 'receipts'
  | 'consignment_video'
  | 'ai_video'
  | 'cargo'
  | 'flight'
  | 'web_agency'
  | 'support'
  | 'picture_edit'
  | 'social_logs'
  | 'foreign_numbers'
  | 'esim'
  | 'boost_account'
  | 'tutorials'
  | 'site_settings';

export type AirlineBrand =
  | 'emirates'
  | 'british_airways'
  | 'qatar'
  | 'delta'
  | 'lufthansa'
  | 'virgin_atlantic';

export interface UserProfile {
  id: string;
  supabaseUserId?: string;
  email: string;
  fullName: string;
  role: UserRole;
  permissions: AdminPermission[];
  walletBalance: number;
  emailVerified: boolean;
  createdAt: string;
}

export interface WalletFundingRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  senderReference: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface FlutterwavePaymentIntent {
  id: string;
  txRef: string;
  userId: string;
  userEmail: string;
  userName: string;
  amount: number;
  currency: string;
  status: 'pending' | 'successful' | 'failed';
  flwTransactionId?: string;
  paymentLink?: string;
  creditedAt?: string;
  createdAt: string;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: 'credit' | 'debit';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  module: string;
  referenceId?: string;
  description: string;
  createdAt: string;
}

export type ReceiptTemplateType =
  | 'binance'
  | 'okx'
  | 'cashapp'
  | 'trustwallet'
  | 'coinbase'
  | 'paypal'
  | 'venmo'
  | 'zelle'
  | 'gcash'
  | 'bank_transfer';

export interface ReceiptCoordinateField {
  key: string;
  label: string;
  x: number;
  y: number;
  fontSize: number;
  fontWeight: '400' | '500' | '600' | '700';
  align: 'left' | 'right' | 'center';
  color: string;
}

export interface ReceiptTemplate {
  id: string;
  name: string;
  templateType: ReceiptTemplateType;
  backgroundDataUrl?: string;
  canvasWidth: number;
  canvasHeight: number;
  coordinateMap: ReceiptCoordinateField[];
  isActive: boolean;
  createdAt: string;
}

export interface ServiceOrder {
  id: string;
  userId: string;
  userEmail: string;
  module: ModuleKey;
  serviceName: string;
  amountPaid: number;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  inputPayload: Record<string, unknown>;
  userUploadName?: string;
  userUploadDataUrl?: string;
  adminDeliverableName?: string;
  adminDeliverableDataUrl?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GeoCoords {
  lat: number;
  lng: number;
}

export type CargoFreightMode =
  | 'air_express'
  | 'ocean_freight'
  | 'road_courier'
  | 'priority_diplomatic';

export type CargoCheckpointType =
  | 'origin_pickup'
  | 'export_customs'
  | 'transit_hub'
  | 'import_customs'
  | 'local_dispatch'
  | 'delivered'
  | 'exception_hold';

export type CargoCustomsStatus =
  | 'pre_cleared'
  | 'cleared_export'
  | 'in_customs_review'
  | 'cleared_import'
  | 'inspection_required';

export interface CargoWaypoint {
  id: string;
  locationName: string;
  lat: number;
  lng: number;
  statusText: string;
  recordedAt: string;
  recordedBy: string;
  facilityCode?: string;
  checkpointType?: CargoCheckpointType;
  custodyHandler?: string;
}

export interface CargoShipment {
  id: string;
  userId: string;
  trackingCode: string;
  shareToken?: string;
  planType: 'single_use' | 'custom_build';
  companyName: string;
  senderName: string;
  receiverName: string;
  cargoDescription: string;
  originLabel: string;
  originCoords: GeoCoords;
  destinationLabel: string;
  destinationCoords: GeoCoords;
  currentCoords: GeoCoords;
  status: 'created' | 'in_transit' | 'at_checkpoint' | 'out_for_delivery' | 'delivered';
  linkExpired: boolean;
  waypoints: CargoWaypoint[];
  freightMode?: CargoFreightMode;
  weightKg?: number;
  piecesCount?: number;
  dimensions?: string;
  declaredValue?: string;
  estimatedDelivery?: string;
  customsStatus?: CargoCustomsStatus;
  securitySealCode?: string;
  receiverContact?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailNotificationLog {
  id: string;
  to: string;
  subject: string;
  body: string;
  deliveryMode: 'smtp' | 'resend' | 'audit_queue';
  createdAt: string;
}

export interface SocialLogProduct {
  id: string;
  title: string;
  subLabel: string;
  specs: string;
  price: number;
  deliveryType: 'instant' | 'manual';
  stock: number;
  minimumOrder?: number;
}

export interface SocialLogCategory {
  id: string;
  name: string;
  tagline: string;
  accentColor: string;
  surfaceTint: string;
  products: SocialLogProduct[];
}

export interface ForeignNumberCountry {
  id?: number;
  code: string;
  name: string;
  flag?: string;
  dialCode: string;
  areaCodes: string[];
  oneTimePrice: number;
  dailyRentPrice?: number;
  availableCount: number;
}

export interface ForeignNumberService {
  id: string;
  apiId?: number;
  name: string;
  surcharge: number;
}

export interface EsimPlan {
  id: string;
  dataLabel: string;
  dataUnit: 'GB';
  validityDays: number;
  speed: string;
  price: number;
  networks: string;
}

export interface EsimActivationDetails {
  iccid: string;
  smdpAddress: string;
  activationCode: string;
  lpaString: string;
  apn: string;
  pin: string;
  puk: string;
  countryIso: string;
  countryName: string;
  networks: string;
  dataLabel: string;
  validityDays: number;
  speed: string;
}

export type BoostPlatform =
  | 'all'
  | 'facebook'
  | 'instagram'
  | 'whatsapp'
  | 'tiktok'
  | 'spotify'
  | 'youtube'
  | 'telegram'
  | 'twitter'
  | 'linkedin'
  | 'more';

export type BoostTier = 'basic' | 'medium' | 'elite';

export interface BoostServiceItem {
  service: string | number;
  name: string;
  type: string;
  rate: number;
  supplierRate?: number;
  min: number;
  max: number;
  dripfeed: boolean;
  refill: boolean;
  cancel: boolean;
  category: string;
}

export interface ServicePricesConfig {
  receipt: number;
  flight_ticket: number;
  ai_video: number;
  consignment_video: number;
  cargo_single_use: number;
  cargo_custom_build: number;
  picture_edit: number;
  esimRatePercent: number;
  boostRatePercent: number;
  boostCategoryMultipliers: Record<string, number>;
  boostServiceOverrides: Record<string, number>;
  web_agency: {
    ecommerce: number;
    corporate: number;
    logistics: number;
    custom: number;
  };
  support: {
    standard_call: number;
    face_install: number;
    full_body_install: number;
  };
}

export interface SiteContentConfig {
  siteName: string;
  brandTagline: string;
  supportEmail: string;
  whatsappUrl: string;
  telegramUrl: string;
  heroHeadline: string;
  heroHighlight: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  sectionFeaturesTitle: string;
  sectionFeaturesSubtitle: string;
  sectionTrustTitle: string;
  sectionTrustSubtitle: string;
  kudaBankName: string;
  kudaAccountNumber: string;
  kudaAccountName: string;
  footerAbout: string;
  footerCopyright: string;
  footerSupportText: string;
  announcementBanner: string;
  consignmentShowcaseVideoUrl: string;
  consignmentShowcaseTitle: string;
  pictureShowcaseBeforeUrl: string;
  pictureShowcaseAfterUrl: string;
  pictureShowcaseTitle: string;
  trackingBaseUrl?: string;
}

export interface TutorialVideo {
  id: string;
  title: string;
  category: string;
  description: string;
  videoUrl: string;
  durationLabel?: string;
  createdAt: string;
}

export interface PlatformPricingConfig {
  foreignCatalogVersion?: number;
  servicePrices: ServicePricesConfig;
  socialCategories: SocialLogCategory[];
  foreignCountries: ForeignNumberCountry[];
  foreignServices: ForeignNumberService[];
  siteContent: SiteContentConfig;
  tutorials: TutorialVideo[];
}

