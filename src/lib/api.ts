import type {
  AdminPermission,
  BoostServiceItem,
  CargoCheckpointType,
  CargoCustomsStatus,
  CargoShipment,
  EmailNotificationLog,
  FlutterwavePaymentIntent,
  ForeignNumberCountry,
  ForeignNumberService,
  PlatformPricingConfig,
  ReceiptTemplate,
  ServiceOrder,
  ServicePricesConfig,
  SocialLogCategory,
  UserProfile,
  WalletFundingRequest,
  WalletTransaction,
} from '../types/wealthtools';

const LEGACY_TOKEN_STORAGE_KEY = 'wealthtools_session_token';
let inMemoryToken: string | null = null;

// Purge any legacy persisted token so auth relies on HttpOnly cookie + memory only
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  }
} catch {
  // Ignore storage restrictions
}

export function getStoredToken(): string | null {
  return inMemoryToken;
}

export function setStoredToken(token: string | null) {
  inMemoryToken = token || null;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  shortfall?: number;
  constructor(message: string, status: number, code?: string, shortfall?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.shortfall = shortfall;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed (${res.status})`,
      res.status,
      data.code,
      data.shortfall
    );
  }
  return data as T;
}

export type AuthPortalScope = 'user' | 'admin' | 'sub_admin';

export interface AuthConfigResponse {
  supabaseConfigured: boolean;
  magicLinkEnabled: boolean;
  resendConfigured: boolean;
  adminNeedsClaim: boolean;
}

export const api = {
  auth: {
    config: () => request<AuthConfigResponse>('/api/auth/config'),
    session: () => request<{ authenticated: boolean; user: UserProfile | null }>('/api/auth/session'),
    me: () => request<{ user: UserProfile }>('/api/auth/me'),
    adminClaim: (email: string, password: string) =>
      request<{ token: string; user: UserProfile }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    login: (email: string, password: string, portal: AuthPortalScope = 'user') =>
      request<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, portal }),
      }),
    signup: (fullName: string, email: string, password: string) =>
      request<{
        token?: string;
        user: UserProfile;
        requiresEmailConfirmation: boolean;
        message?: string;
      }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      }),
    magicLink: (payload: {
      email: string;
      fullName?: string;
      mode?: 'signup' | 'login';
      portal?: AuthPortalScope;
    }) =>
      request<{ ok: boolean; email: string; message: string }>('/api/auth/magic-link', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    resendVerification: (email: string) =>
      request<{ ok: boolean; message: string }>('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    supabaseCallback: (payload: {
      code?: string;
      tokenHash?: string;
      type?: string;
      accessToken?: string;
      portal?: AuthPortalScope;
      fullName?: string;
    }) =>
      request<{ token: string; user: UserProfile; flowType: string }>('/api/auth/supabase/callback', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    forgotPassword: (email: string) =>
      request<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    updatePassword: (newPassword: string) =>
      request<{ ok: boolean; message: string }>('/api/auth/update-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      }),
  },
  wallet: {
    get: () =>
      request<{
        walletBalance: number;
        bankDetails: { bankName: string; accountNumber: string; accountName: string };
        flutterwaveConfigured: boolean;
        flutterwavePayments: FlutterwavePaymentIntent[];
        fundingRequests: WalletFundingRequest[];
        transactions: WalletTransaction[];
      }>('/api/wallet'),
    fund: (amount: number, senderReference: string) =>
      request<{
        request: WalletFundingRequest;
        emailLog: EmailNotificationLog;
        notifiedEmail: string;
      }>('/api/wallet/fund', {
        method: 'POST',
        body: JSON.stringify({ amount, senderReference }),
      }),
    initFlutterwave: (amount: number) =>
      request<{
        intent: FlutterwavePaymentIntent;
        paymentLink: string;
      }>('/api/wallet/flutterwave/init', {
        method: 'POST',
        body: JSON.stringify({ amount }),
      }),
    verifyFlutterwave: (payload: { txRef: string; transactionId?: string }) =>
      request<{
        alreadyCredited: boolean;
        intent: FlutterwavePaymentIntent;
        walletBalance: number;
        transaction?: WalletTransaction;
      }>('/api/wallet/flutterwave/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
  orders: {
    list: () => request<{ orders: ServiceOrder[] }>('/api/orders'),
    templates: () => request<{ templates: ReceiptTemplate[] }>('/api/templates'),
    createSupport: (payload: {
      tier: 'standard_call' | 'face_install' | 'full_body_install';
      topic: string;
      preferredChannel: 'whatsapp' | 'telegram';
      deviceSpecs?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/support', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createReceipt: (payload: {
      templateId: string;
      templateName: string;
      formValues: Record<string, string>;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/receipt', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createAiVideo: (payload: {
      scriptPrompt: string;
      voiceNotes: string;
      fileName: string;
      fileDataUrl?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/ai-video', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createConsignmentVideo: (payload: {
      targetName: string;
      notes: string;
      fileName: string;
      fileDataUrl?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/consignment-video', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createFlightTicket: (payload: {
      airline: string;
      passengerName: string;
      flightNumber: string;
      originCode: string;
      originCity: string;
      destinationCode: string;
      destinationCity: string;
      date: string;
      boardingTime: string;
      gate: string;
      seat: string;
      cabinClass: string;
      group: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/flight', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createWebAgency: (payload: {
      tier: 'ecommerce' | 'corporate' | 'logistics' | 'custom';
      businessName: string;
      projectBrief: string;
      timeline: string;
      contactPhone: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/web-agency', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createPictureEdit: (payload: {
      instructions: string;
      fileName: string;
      fileDataUrl?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/picture-edit', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createSocialLog: (payload: {
      categoryId: string;
      productId: string;
      quantity: number;
      notes?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/social-logs', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createForeignNumber: (payload: {
      countryCode: string;
      serviceId: string;
      mode?: 'one_time';
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/foreign-number', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    checkForeignNumberSms: (orderId: string) =>
      request<{ order: ServiceOrder }>(`/api/orders/foreign-number/${encodeURIComponent(orderId)}/check-sms`, {
        method: 'POST',
      }),
    createEsim: (payload: {
      countryIso: string;
      countryName: string;
      planId: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/esim', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createBoost: (payload: {
      serviceId: string | number;
      link: string;
      quantity: number;
      comments?: string;
    }) =>
      request<{ order: ServiceOrder; walletBalance: number }>('/api/orders/boost', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    refreshBoostStatus: (orderId: string) =>
      request<{ order: ServiceOrder; walletBalance: number }>(
        `/api/orders/boost/${encodeURIComponent(orderId)}/refresh-status`,
        { method: 'POST' }
      ),
    cancelBoostOrder: (orderId: string) =>
      request<{ order: ServiceOrder }>(
        `/api/orders/boost/${encodeURIComponent(orderId)}/cancel`,
        { method: 'POST' }
      ),
  },
  cargo: {
    list: () => request<{ shipments: CargoShipment[] }>('/api/cargo'),
    create: (payload: Record<string, string | number | undefined>) =>
      request<{ shipment: CargoShipment; order: ServiceOrder; walletBalance: number }>('/api/cargo', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    regenerateLink: (id: string) =>
      request<{ shipment: CargoShipment }>(`/api/cargo/${encodeURIComponent(id)}/regenerate-link`, {
        method: 'POST',
      }),
    track: (code: string) =>
      request<{ shipment: CargoShipment; expired: boolean }>(`/api/cargo/track/${encodeURIComponent(code)}`),
  },
  catalog: {
    get: () => request<PlatformPricingConfig>('/api/catalog'),
    getBoostServices: () =>
      request<{ services: BoostServiceItem[]; syncedAt?: string | null; liveConfigured?: boolean }>(
        '/api/boost/catalog'
      ),
  },
  admin: {
    overview: () =>
      request<{
        fundingRequests: WalletFundingRequest[];
        orders: ServiceOrder[];
        cargoShipments: CargoShipment[];
        receiptTemplates: ReceiptTemplate[];
        subAdmins: UserProfile[];
        usersCount: number;
        emailLogs: EmailNotificationLog[];
      }>('/api/admin/overview'),
    approveFunding: (id: string) =>
      request<{ request: WalletFundingRequest; transaction: WalletTransaction; userBalance: number }>(
        `/api/admin/funding/${id}/approve`,
        { method: 'POST' }
      ),
    rejectFunding: (id: string, note: string) =>
      request<{ request: WalletFundingRequest }>(`/api/admin/funding/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    deliverOrder: (
      id: string,
      payload: {
        deliverableName?: string;
        deliverableDataUrl?: string;
        adminNotes?: string;
        status?: ServiceOrder['status'];
      }
    ) =>
      request<{ order: ServiceOrder }>(`/api/admin/orders/${id}/deliver`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    addCargoCheckpoint: (
      id: string,
      payload: {
        locationName: string;
        lat: number;
        lng: number;
        statusText: string;
        status: CargoShipment['status'];
        facilityCode?: string;
        checkpointType?: CargoCheckpointType;
        custodyHandler?: string;
        customsStatus?: CargoCustomsStatus;
        estimatedDelivery?: string;
      }
    ) =>
      request<{ shipment: CargoShipment }>(`/api/admin/cargo/${id}/checkpoint`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createTemplate: (payload: Partial<ReceiptTemplate>) =>
      request<{ template: ReceiptTemplate }>('/api/admin/templates', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    createSubAdmin: (payload: {
      fullName: string;
      email: string;
      password: string;
      permissions: AdminPermission[];
    }) =>
      request<{ subAdmin: UserProfile }>('/api/admin/subadmins', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    updateSubAdmin: (id: string, permissions: AdminPermission[], password?: string) =>
      request<{ subAdmin: UserProfile }>(`/api/admin/subadmins/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissions, ...(password ? { password } : {}) }),
      }),
    deleteSubAdmin: (id: string) =>
      request<{ ok: boolean }>(`/api/admin/subadmins/${id}`, {
        method: 'DELETE',
      }),
    updateServicePrices: (servicePrices: ServicePricesConfig) =>
      request<{ pricingConfig: PlatformPricingConfig }>('/api/admin/pricing/services', {
        method: 'PATCH',
        body: JSON.stringify({ servicePrices }),
      }),
    updateSocialCatalog: (categoryId: string, products: SocialLogCategory['products']) =>
      request<{ pricingConfig: PlatformPricingConfig }>('/api/admin/pricing/social', {
        method: 'PATCH',
        body: JSON.stringify({ categoryId, products }),
      }),
    updateForeignPricing: (payload: {
      foreignCountries: ForeignNumberCountry[];
      foreignServices: ForeignNumberService[];
    }) =>
      request<{ pricingConfig: PlatformPricingConfig }>('/api/admin/pricing/foreign', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    updateSiteContent: (siteContent: Partial<import('../types/wealthtools').SiteContentConfig>) =>
      request<{ pricingConfig: PlatformPricingConfig }>('/api/admin/site-content', {
        method: 'PATCH',
        body: JSON.stringify({ siteContent }),
      }),
    updateBoostPricing: (payload: {
      boostRatePercent?: number;
      boostCategoryMultipliers?: Record<string, number>;
      boostServiceOverrides?: Record<string, number>;
    }) =>
      request<{ pricingConfig: PlatformPricingConfig }>('/api/admin/pricing/boost', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    uploadShowcaseMedia: (payload: {
      slot: 'consignment_video' | 'picture_before' | 'picture_after';
      fileName: string;
      dataUrl: string;
      title?: string;
    }) =>
      request<{ url: string; pricingConfig: PlatformPricingConfig }>('/api/admin/media/upload', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    uploadTutorial: (payload: {
      title: string;
      category: string;
      description?: string;
      durationLabel?: string;
      videoUrl?: string;
      videoDataUrl?: string;
      fileName?: string;
    }) =>
      request<{ tutorial: import('../types/wealthtools').TutorialVideo; pricingConfig: PlatformPricingConfig }>(
        '/api/admin/tutorials',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),
    deleteTutorial: (id: string) =>
      request<{ pricingConfig: PlatformPricingConfig }>(`/api/admin/tutorials/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    getAcctwaveStatus: () =>
      request<{
        configured: boolean;
        source: 'env' | 'admin' | 'none';
        maskedKey: string;
        lastSyncedAt: string | null;
        cachedServicesCount: number;
      }>('/api/admin/integrations/acctwave'),
    saveAcctwaveKey: (apiKey: string) =>
      request<{
        configured: boolean;
        source: 'env' | 'admin' | 'none';
        maskedKey: string;
        balance?: number;
        currency?: string;
        lastSyncedAt: string | null;
        cachedServicesCount: number;
      }>('/api/admin/integrations/acctwave/key', {
        method: 'POST',
        body: JSON.stringify({ apiKey }),
      }),
    getAcctwaveBalance: () =>
      request<{ balance: number; currency: string }>('/api/admin/integrations/acctwave/balance'),
    syncAcctwaveServices: () =>
      request<{ syncedCount: number; lastSyncedAt: string }>('/api/admin/integrations/acctwave/sync', {
        method: 'POST',
      }),
  },
};
