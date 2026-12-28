import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ArrowRight, Code2, Film, Globe, ImageIcon, MapPin, PhoneCall, PlayCircle, ReceiptText, Rocket, SlidersHorizontal, Users, Video, Wifi } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { api, ApiError, type AuthConfigResponse, type AuthPortalScope, setStoredToken } from './lib/api';
import {
  canAccessAdminPortal,
  createDefaultPricingConfig,
  formatNGN,
  popNavigationHistory,
  pushNavigationHistory,
} from './lib/domain';
import type { PlatformPricingConfig, ServiceOrder, UserProfile } from './types/wealthtools';
import { AuthViews, type AuthScreenMode } from './components/AuthViews';
import { DashboardLayout, type DashboardSection } from './components/DashboardLayout';
import { WalletFundingView } from './components/WalletFundingView';
import { ReceiptGenerator } from './components/modules/ReceiptGenerator';
import { ConsignmentVideoModule } from './components/modules/ConsignmentVideoModule';
import { AiVideoModule } from './components/modules/AiVideoModule';
import { CargoModule } from './components/modules/CargoModule';
import { CargoTrackingPage } from './components/modules/CargoTrackingPage';
import { WebAgencyModule } from './components/modules/WebAgencyModule';
import { SupportBookingModule } from './components/modules/SupportBookingModule';
import { PictureEditingModule } from './components/modules/PictureEditingModule';
import { SocialLogsModule } from './components/modules/SocialLogsModule';
import { ForeignNumbersModule } from './components/modules/ForeignNumbersModule';
import { BuyEsimModule } from './components/modules/BuyEsimModule';
import { BoostAccountModule } from './components/modules/BoostAccountModule';
import { TutorialsModule } from './components/modules/TutorialsModule';
import { AdminPortal } from './components/admin/AdminPortal';

interface ParsedRoute {
  kind: 'auth' | 'auth_callback' | 'dashboard' | 'admin' | 'track';
  trackCode?: string;
  standalone?: boolean;
  section?: DashboardSection;
  portalScope?: AuthPortalScope;
  initialAuthMode?: AuthScreenMode;
  callbackPayload?: {
    code?: string;
    tokenHash?: string;
    type?: string;
    accessToken?: string;
    portal?: AuthPortalScope;
    errorDescription?: string;
  };
}

function parseRouteFromLocation(): ParsedRoute {
  const path = window.location.pathname;
  if (path.startsWith('/s/')) {
    const token = decodeURIComponent(path.replace('/s/', '').split('/')[0] || '');
    if (token) return { kind: 'track', trackCode: token, standalone: true };
  }
  if (path.startsWith('/track/')) {
    const code = decodeURIComponent(path.replace('/track/', '').split('/')[0] || '');
    if (code) return { kind: 'track', trackCode: code, standalone: true };
  }
  const params = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  const hashParams = new URLSearchParams(hashRaw);

  const trackParam = params.get('track');
  if (trackParam) {
    return { kind: 'track', trackCode: trackParam, standalone: true };
  }

  const code = params.get('code') || undefined;
  const tokenHash = params.get('token_hash') || undefined;
  const accessToken = hashParams.get('access_token') || undefined;
  const cbType = params.get('type') || hashParams.get('type') || undefined;
  const cbPortalRaw = params.get('portal');
  const cbPortal: AuthPortalScope =
    cbPortalRaw === 'admin' || cbPortalRaw === 'sub_admin' ? cbPortalRaw : 'user';
  const cbError =
    params.get('error_description') ||
    hashParams.get('error_description') ||
    params.get('error') ||
    hashParams.get('error') ||
    undefined;

  if (path.startsWith('/auth/callback') || code || tokenHash || accessToken) {
    return {
      kind: 'auth_callback',
      portalScope: cbPortal,
      callbackPayload: {
        code,
        tokenHash,
        type: cbType,
        accessToken,
        portal: cbPortal,
        errorDescription: cbError,
      },
    };
  }

  if (path.startsWith('/sub-admin-access') || path.startsWith('/sub-admin')) {
    return { kind: 'admin', section: 'admin', portalScope: 'sub_admin', initialAuthMode: 'login' };
  }
  if (path.startsWith('/admin-access') || path.startsWith('/admin')) {
    return { kind: 'admin', section: 'admin', portalScope: 'admin', initialAuthMode: 'login' };
  }
  if (path.startsWith('/login')) {
    return { kind: 'auth', initialAuthMode: 'login', portalScope: 'user' };
  }
  if (path.startsWith('/signup')) {
    return { kind: 'auth', initialAuthMode: 'signup', portalScope: 'user' };
  }
  if (path.startsWith('/dashboard')) {
    const view = params.get('view') as DashboardSection | null;
    return { kind: 'dashboard', section: view || 'overview', portalScope: 'user' };
  }
  return { kind: 'auth', initialAuthMode: 'landing', portalScope: 'user' };
}

export default function App() {
  const initialRoute = parseRouteFromLocation();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeSection, setActiveSection] = useState<DashboardSection>(() =>
    initialRoute.kind === 'admin'
      ? 'admin'
      : initialRoute.kind === 'dashboard' && initialRoute.section
        ? initialRoute.section
        : 'overview'
  );
  const [portalScope, setPortalScope] = useState<AuthPortalScope>(initialRoute.portalScope || 'user');
  const [initialAuthMode, setInitialAuthMode] = useState<AuthScreenMode>(
    initialRoute.initialAuthMode || 'landing'
  );
  const [authCallbackError, setAuthCallbackError] = useState<string | null>(null);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse>({
    supabaseConfigured: false,
    magicLinkEnabled: false,
    resendConfigured: false,
    adminNeedsClaim: false,
  });
  const [sectionHistory, setSectionHistory] = useState<DashboardSection[]>([]);
  const [publicTrackCode, setPublicTrackCode] = useState<string | null>(() =>
    initialRoute.kind === 'track' ? initialRoute.trackCode || null : null
  );
  const [trackStandalone, setTrackStandalone] = useState<boolean>(() =>
    initialRoute.kind === 'track' ? Boolean(initialRoute.standalone) : false
  );
  const [recentOrders, setRecentOrders] = useState<ServiceOrder[]>([]);
  const [pricingConfig, setPricingConfig] = useState<PlatformPricingConfig>(() =>
    createDefaultPricingConfig()
  );
  const [routeNotice, setRouteNotice] = useState<string | null>(null);

  const syncUserAndOrders = async () => {
    try {
      const [catalog, cfg] = await Promise.all([api.catalog.get(), api.auth.config()]);
      setPricingConfig(catalog);
      setAuthConfig(cfg);
    } catch {
      // keep fallback catalog/config
    }

    try {
      const sess = await api.auth.session();
      if (sess.authenticated && sess.user) {
        setUser(sess.user);
        const ord = await api.orders.list();
        setRecentOrders(ord.orders);
      } else {
        setStoredToken(null);
        setUser(null);
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  };

  useEffect(() => {
    const boot = async () => {
      const route = parseRouteFromLocation();

      if (route.kind === 'auth_callback' && route.callbackPayload) {
        try {
          const [catalog, cfg] = await Promise.all([api.catalog.get(), api.auth.config()]);
          setPricingConfig(catalog);
          setAuthConfig(cfg);
        } catch {
          // ignore
        }

        const cb = route.callbackPayload;
        const targetPortal = cb.portal || 'user';
        setPortalScope(targetPortal);

        if (cb.errorDescription) {
          setAuthCallbackError(cb.errorDescription);
          setInitialAuthMode('login');
          window.history.replaceState(
            {},
            '',
            targetPortal === 'admin'
              ? '/admin-access'
              : targetPortal === 'sub_admin'
                ? '/sub-admin-access'
                : '/login'
          );
          setBooting(false);
          return;
        }

        if (cb.code || cb.tokenHash || cb.accessToken) {
          try {
            const res = await api.auth.supabaseCallback({
              code: cb.code,
              tokenHash: cb.tokenHash,
              type: cb.type,
              accessToken: cb.accessToken,
              portal: targetPortal,
            });
            setStoredToken(res.token);
            if (res.flowType === 'recovery') {
              setRecoveryPending(true);
              setInitialAuthMode('update_password');
              window.history.replaceState({}, '', '/login');
              setBooting(false);
              return;
            }
            setUser(res.user);
            const targetSection: DashboardSection =
              (targetPortal === 'admin' || targetPortal === 'sub_admin') &&
              canAccessAdminPortal(res.user)
                ? 'admin'
                : 'overview';
            setActiveSection(targetSection);
            window.history.replaceState(
              {},
              '',
              targetSection === 'admin' ? '/admin' : '/dashboard'
            );
            try {
              const ord = await api.orders.list();
              setRecentOrders(ord.orders);
            } catch {
              // ignore
            }
            setBooting(false);
            return;
          } catch (err) {
            setAuthCallbackError(
              err instanceof ApiError ? err.message : 'Verification link is invalid or expired.'
            );
            setInitialAuthMode('login');
            window.history.replaceState(
              {},
              '',
              targetPortal === 'admin'
                ? '/admin-access'
                : targetPortal === 'sub_admin'
                  ? '/sub-admin-access'
                  : '/login'
            );
            setBooting(false);
            return;
          }
        }
      }

      if (route.kind === 'admin') {
        setActiveSection('admin');
      } else if (route.kind === 'dashboard' && route.section) {
        setActiveSection(route.section);
      }
      await syncUserAndOrders();
    };

    boot();

    const onPopState = () => {
      const next = parseRouteFromLocation();
      if (next.kind === 'track' && next.trackCode) {
        setPublicTrackCode(next.trackCode);
        setTrackStandalone(Boolean(next.standalone));
      } else {
        setPublicTrackCode(null);
        setTrackStandalone(false);
        if (next.portalScope) setPortalScope(next.portalScope);
        if (next.initialAuthMode) setInitialAuthMode(next.initialAuthMode);
        if (next.section) setActiveSection(next.section);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleAuthenticated = async (token: string, profile: UserProfile) => {
    setStoredToken(token);
    setRecoveryPending(false);
    setAuthCallbackError(null);
    setUser(profile);
    setRouteNotice(null);
    const wantsAdmin =
      (activeSection === 'admin' || portalScope === 'admin' || portalScope === 'sub_admin') &&
      canAccessAdminPortal(profile);
    const targetSection: DashboardSection = wantsAdmin ? 'admin' : 'overview';
    setActiveSection(targetSection);
    window.history.pushState({}, '', targetSection === 'admin' ? '/admin' : '/dashboard');
    try {
      const ord = await api.orders.list();
      setRecentOrders(ord.orders);
    } catch {
      // ignore
    }
  };

  const handleCompleteRecovery = async () => {
    setRecoveryPending(false);
    setAuthCallbackError(null);
    try {
      const me = await api.auth.me();
      setUser(me.user);
      const ord = await api.orders.list();
      setRecentOrders(ord.orders);
      setActiveSection('overview');
      window.history.pushState({}, '', '/dashboard');
    } catch {
      setInitialAuthMode('login');
    }
  };

  const handleLogout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setRecentOrders([]);
    setSectionHistory([]);
    setPortalScope('user');
    setInitialAuthMode('landing');
    window.history.pushState({}, '', '/');
  };

  const handleSelectSection = (section: DashboardSection) => {
    if (section === 'admin' && !canAccessAdminPortal(user)) {
      setRouteNotice('Access denied: Only Super Admins and Sub-Admins can access /admin.');
      return;
    }
    setRouteNotice(null);
    setSectionHistory((prev) => pushNavigationHistory(prev, activeSection, section));
    setActiveSection(section);
    const nextUrl =
      section === 'admin'
        ? '/admin'
        : section === 'overview'
        ? '/dashboard'
        : `/dashboard?view=${encodeURIComponent(section)}`;
    window.history.pushState({ section }, '', nextUrl);
    if (section === 'overview') {
      api.orders
        .list()
        .then((r) => setRecentOrders(r.orders))
        .catch(() => {});
    }
  };

  const handleGoBack = () => {
    const { previous, remaining } = popNavigationHistory(sectionHistory, 'overview');
    setSectionHistory(remaining);
    setRouteNotice(null);
    setActiveSection(previous);
    const nextUrl =
      previous === 'admin'
        ? '/admin'
        : previous === 'overview'
        ? '/dashboard'
        : `/dashboard?view=${encodeURIComponent(previous)}`;
    window.history.pushState({ section: previous }, '', nextUrl);
  };

  const handleBalanceChange = (nextBalance: number) => {
    setUser((prev) => (prev ? { ...prev, walletBalance: nextBalance } : prev));
  };

  const openTrackingView = (code: string, standalone = false) => {
    setPublicTrackCode(code);
    setTrackStandalone(standalone);
    const nextPath = standalone
      ? `/s/${encodeURIComponent(code)}`
      : `/track/${encodeURIComponent(code)}`;
    window.history.pushState({}, '', nextPath);
  };

  const closeTrackingView = () => {
    setPublicTrackCode(null);
    setTrackStandalone(false);
    window.history.pushState({}, '', user ? '/dashboard' : '/');
  };

  if (publicTrackCode) {
    return (
      <MotionConfig reducedMotion="user">
        <CargoTrackingPage
          trackingCode={publicTrackCode}
          standalone={trackStandalone}
          trackingBaseUrl={pricingConfig.siteContent.trackingBaseUrl}
          onBack={trackStandalone ? undefined : closeTrackingView}
          onSelectTrackingCode={
            trackStandalone ? undefined : (code) => openTrackingView(code, false)
          }
        />
        <Analytics />
      </MotionConfig>
    );
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-xs font-mono text-[#525252]">
        Verifying session...
      </div>
    );
  }

  // Strict Route Protection for /dashboard, /admin, and /sub-admin
  if (!user || recoveryPending) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthViews
          initialMode={recoveryPending ? 'update_password' : initialAuthMode}
          portalMode={portalScope}
          authConfig={authConfig}
          initialError={authCallbackError}
          siteContent={pricingConfig.siteContent}
          onAuthenticated={handleAuthenticated}
          onCompleteRecovery={recoveryPending ? handleCompleteRecovery : undefined}
          onResetPortal={() => {
            setPortalScope('user');
            setAuthCallbackError(null);
            window.history.pushState({}, '', '/');
          }}
          onOpenPublicTracker={openTrackingView}
        />
        <Analytics />
      </MotionConfig>
    );
  }

  // Guard /admin if regular user attempts access
  const effectiveSection: DashboardSection =
    activeSection === 'admin' && !canAccessAdminPortal(user)
      ? 'overview'
      : activeSection;

  return (
    <MotionConfig reducedMotion="user">
      <DashboardLayout
        user={user}
        activeSection={effectiveSection}
        siteContent={pricingConfig.siteContent}
        canGoBack={sectionHistory.length > 0 || effectiveSection !== 'overview'}
        onGoBack={handleGoBack}
        onSelectSection={handleSelectSection}
        onLogout={handleLogout}
      >
        {routeNotice && (
          <div role="alert" className="mb-6 p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
            {routeNotice}
          </div>
        )}

        {effectiveSection === 'overview' && (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
                  Welcome back, {user.fullName}
                </h1>
                <p className="text-sm text-[#6B7280] mt-1">
                  All Wealthtools platform modules enforce live wallet balance validation before execution.
                </p>
              </div>
              {canAccessAdminPortal(user) && (
                <button
                  type="button"
                  onClick={() => handleSelectSection('admin')}
                  className="inline-flex items-center gap-2 px-4 py-2 border border-[#5B46F6] bg-[#F5F3FF] hover:bg-[#5B46F6] hover:text-white text-xs font-semibold text-[#5B46F6] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Open Admin Portal</span>
                </button>
              )}
            </div>

            {/* Summary Metrics Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-1 min-w-0 overflow-hidden">
                <span className="text-xs text-[#6B7280]">Available Wallet Balance</span>
                <p
                  data-testid="overview-wallet-balance"
                  className="font-mono text-xl sm:text-2xl font-bold text-[#5B46F6] tabular-nums break-all leading-tight"
                >
                  {formatNGN(user.walletBalance)}
                </p>
              </div>
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-1">
                <span className="text-xs text-[#6B7280]">Active Service Orders</span>
                <p className="font-mono text-2xl font-bold text-[#0A0A0A] tabular-nums">
                  {recentOrders.length}
                </p>
              </div>
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-1">
                <span className="text-xs text-[#6B7280]">Access Role</span>
                <p className="font-mono text-lg font-bold text-[#5B46F6] uppercase">
                  {user.role.replace('_', ' ')}
                </p>
              </div>
            </div>

            {/* Active Platform Modules */}
            <div className="space-y-4">
              <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                Active Platform Modules
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {(() => {
                  const sp = pricingConfig.servicePrices;
                  const socialPrices = pricingConfig.socialCategories.flatMap((c) =>
                    c.products.map((p) => p.price)
                  );
                  const minSocialPrice = socialPrices.length > 0 ? Math.min(...socialPrices) : 1060;
                  const foreignPrices = pricingConfig.foreignCountries.map((c) => c.oneTimePrice);
                  const minForeignPrice =
                    foreignPrices.length > 0 ? Math.min(...foreignPrices) : 4500;
                  const minWebPrice = Math.min(
                    sp.web_agency.ecommerce,
                    sp.web_agency.corporate,
                    sp.web_agency.logistics,
                    sp.web_agency.custom
                  );
                  const minSupportPrice = Math.min(
                    sp.support.standard_call,
                    sp.support.face_install,
                    sp.support.full_body_install
                  );

                  return [
                  {
                    id: 'receipts' as const,
                    title: 'Dynamic Receipt Generator',
                    desc: 'Binance, OKX, CashApp, Trust Wallet, Coinbase, PayPal, Venmo, Zelle, GCash & Bank.',
                    cta: 'Generate Receipt',
                    price: formatNGN(sp.receipt),
                    icon: <ReceiptText className="w-5 h-5" />,
                    iconBg: 'bg-[#EEF2FF]',
                    iconColor: 'text-[#5B46F6]',
                  },
                  {
                    id: 'boost_account' as const,
                    title: 'Boost Account',
                    desc: 'Automated followers, likes, views, comments & SEO boosting across 5,724+ services & 242 categories.',
                    cta: 'Boost Now',
                    price: '5,724 Services',
                    icon: <Rocket className="w-5 h-5" />,
                    iconBg: 'bg-[#EEF2FF]',
                    iconColor: 'text-[#5B46F6]',
                  },
                  {
                    id: 'social_logs' as const,
                    title: 'Social Media Accounts',
                    desc: 'Aged & phone-verified Facebook, Instagram, Gmail, Telegram, TikTok, X & Proxies.',
                    cta: 'Browse Accounts',
                    price: `From ${formatNGN(minSocialPrice)}`,
                    icon: <Users className="w-5 h-5" />,
                    iconBg: 'bg-[#E0F2FE]',
                    iconColor: 'text-[#0284C7]',
                  },
                  {
                    id: 'foreign_numbers' as const,
                    title: 'Foreign Numbers',
                    desc: `Buy instant international SMS/OTP verification numbers across ${pricingConfig.foreignCountries.length} countries & ${pricingConfig.foreignServices.length.toLocaleString()} providers.`,
                    cta: 'Get Number',
                    price: `From ${formatNGN(minForeignPrice)}`,
                    icon: <Globe className="w-5 h-5" />,
                    iconBg: 'bg-[#EEF2FF]',
                    iconColor: 'text-[#4F46E5]',
                  },
                  {
                    id: 'esim' as const,
                    title: 'Buy eSIM',
                    desc: 'Instant delivery of global eSIM profiles with local 3G/4G/5G carrier networks & QR codes.',
                    cta: 'Select Country',
                    price: `From ${formatNGN(Math.round((832 * (sp.esimRatePercent ?? 100)) / 100))}`,
                    icon: <Wifi className="w-5 h-5" />,
                    iconBg: 'bg-[#E0E7FF]',
                    iconColor: 'text-[#4338CA]',
                  },
                  {
                    id: 'consignment_video' as const,
                    title: 'Consignment Videos',
                    desc: 'Input target name & upload photo. Admin delivers finished video in 2–6 hours.',
                    cta: 'Create Video',
                    price: formatNGN(sp.consignment_video),
                    icon: <Video className="w-5 h-5" />,
                    iconBg: 'bg-[#DCFCE7]',
                    iconColor: 'text-[#16A34A]',
                  },
                  {
                    id: 'cargo' as const,
                    title: 'Tracking & Flight Tickets',
                    desc: 'Global waybill tracking maps plus realistic Flight Boarding Pass generator.',
                    cta: 'Open Tracking & Flights',
                    price: `${formatNGN(sp.flight_ticket)} / ${formatNGN(sp.cargo_single_use)}`,
                    icon: <MapPin className="w-5 h-5" />,
                    iconBg: 'bg-[#FEF3C7]',
                    iconColor: 'text-[#D97706]',
                  },
                  {
                    id: 'ai_video' as const,
                    title: 'AI Voice & Lip-Sync Video',
                    desc: 'Upload source video & script. Studio delivery in 1 hour.',
                    cta: 'Create AI Video',
                    price: formatNGN(sp.ai_video),
                    icon: <Film className="w-5 h-5" />,
                    iconBg: 'bg-[#F3E8FF]',
                    iconColor: 'text-[#7C3AED]',
                  },
                  {
                    id: 'web_agency' as const,
                    title: 'Web Development Agency',
                    desc: 'E-commerce, Corporate, Logistics & Custom application builds.',
                    cta: 'Build Website',
                    price: `From ${formatNGN(minWebPrice)}`,
                    icon: <Code2 className="w-5 h-5" />,
                    iconBg: 'bg-[#DBEAFE]',
                    iconColor: 'text-[#2563EB]',
                  },
                  {
                    id: 'support' as const,
                    title: 'Video Call & Software Install',
                    desc: 'Video call sessions plus Face & Full-Body software installation.',
                    cta: 'Book Session',
                    price: `From ${formatNGN(minSupportPrice)}`,
                    icon: <PhoneCall className="w-5 h-5" />,
                    iconBg: 'bg-[#EDE9FE]',
                    iconColor: 'text-[#6D28D9]',
                  },
                  {
                    id: 'picture_edit' as const,
                    title: 'Custom Picture Editing',
                    desc: 'Upload image & prompt for studio retouching and enhancement.',
                    cta: 'Upload Image',
                    price: formatNGN(sp.picture_edit),
                    icon: <ImageIcon className="w-5 h-5" />,
                    iconBg: 'bg-[#FFE4E6]',
                    iconColor: 'text-[#E11D48]',
                  },
                  {
                    id: 'tutorials' as const,
                    title: 'Platform Tutorials',
                    desc: 'Watch video guides & walkthroughs uploaded by Admin for all services.',
                    cta: 'Watch Guides',
                    price: `${pricingConfig.tutorials.length} Videos`,
                    icon: <PlayCircle className="w-5 h-5" />,
                    iconBg: 'bg-[#EEF2FF]',
                    iconColor: 'text-[#5B46F6]',
                  },
                ];
                })().map((mod) => (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => handleSelectSection(mod.id)}
                    className="p-6 border border-[#EBEBEB] hover:border-[#5B46F6] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] text-left flex flex-col justify-between gap-5 transition-all cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className={`w-10 h-10 rounded-xl ${mod.iconBg} ${mod.iconColor} flex items-center justify-center`}>
                        {mod.icon}
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="font-display text-base font-bold text-[#0A0A0A]">{mod.title}</h3>
                        <p className="text-xs text-[#6B7280] leading-relaxed">{mod.desc}</p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-[#F0F0F2] flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#5B46F6] inline-flex items-center gap-1 group-hover:underline">
                        <span>{mod.cta}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-mono text-[#6B7280]">{mod.price}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Orders Table */}
            <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="px-6 py-4 bg-[#FAFAFB] border-b border-[#F0F0F2] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">Recent Orders &amp; Deliverables</h2>
                <span className="font-mono text-xs text-[#6B7280] tabular-nums">
                  {recentOrders.length} orders
                </span>
              </div>
              {recentOrders.length === 0 ? (
                <div className="p-6 text-xs text-[#6B7280]">
                  No service orders yet. Choose any module above to begin.
                </div>
              ) : (
                <div className="divide-y divide-[#F0F0F2]">
                  {recentOrders.slice(0, 6).map((ord) => (
                    <div key={ord.id} className="px-6 py-4 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#0A0A0A] truncate">{ord.serviceName}</p>
                        <p className="font-mono text-[#6B7280] mt-0.5">
                          {ord.id} · {new Date(ord.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right min-w-0 max-w-[45%] shrink-0">
                        <p className="font-mono font-semibold text-[#0A0A0A] tabular-nums break-all">
                          {formatNGN(ord.amountPaid)}
                        </p>
                        <p
                          className={`font-mono text-[11px] uppercase ${
                            ord.status === 'completed'
                              ? 'text-[#059669]'
                              : ord.status === 'pending'
                                ? 'text-[#5B46F6]'
                                : 'text-[#D97706]'
                          }`}
                        >
                          {ord.status}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {effectiveSection === 'wallet' && (
          <WalletFundingView
            walletBalance={user.walletBalance}
            siteContent={pricingConfig.siteContent}
            onBalanceChange={handleBalanceChange}
          />
        )}

        {effectiveSection === 'receipts' && (
          <ReceiptGenerator
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'consignment_video' && (
          <ConsignmentVideoModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            siteContent={pricingConfig.siteContent}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'ai_video' && (
          <AiVideoModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'cargo' && (
          <CargoModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            trackingBaseUrl={pricingConfig.siteContent.trackingBaseUrl}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
            onOpenTrackingCode={(code) => openTrackingView(code, false)}
          />
        )}

        {effectiveSection === 'web_agency' && (
          <WebAgencyModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'support' && (
          <SupportBookingModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            siteContent={pricingConfig.siteContent}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'picture_edit' && (
          <PictureEditingModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            siteContent={pricingConfig.siteContent}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'social_logs' && (
          <SocialLogsModule
            walletBalance={user.walletBalance}
            categories={pricingConfig.socialCategories}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
            onOrderCompleted={syncUserAndOrders}
          />
        )}

        {effectiveSection === 'foreign_numbers' && (
          <ForeignNumbersModule
            walletBalance={user.walletBalance}
            countries={pricingConfig.foreignCountries}
            services={pricingConfig.foreignServices}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
          />
        )}

        {effectiveSection === 'esim' && (
          <BuyEsimModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
            onOrderCompleted={syncUserAndOrders}
          />
        )}

        {effectiveSection === 'boost_account' && (
          <BoostAccountModule
            walletBalance={user.walletBalance}
            servicePrices={pricingConfig.servicePrices}
            siteName={pricingConfig.siteContent.siteName}
            onBalanceChange={handleBalanceChange}
            onGoToFundWallet={() => handleSelectSection('wallet')}
            onOrderCompleted={syncUserAndOrders}
          />
        )}

        {effectiveSection === 'tutorials' && (
          <TutorialsModule
            tutorials={pricingConfig.tutorials}
            siteName={pricingConfig.siteContent.siteName}
          />
        )}

        {effectiveSection === 'admin' && canAccessAdminPortal(user) && (
          <AdminPortal
            currentUser={user}
            onUserBalanceMaybeChanged={syncUserAndOrders}
            onCatalogUpdated={syncUserAndOrders}
            onPreviewTrackingCode={(code) => openTrackingView(code, true)}
          />
        )}
      </DashboardLayout>
      <Analytics />
    </MotionConfig>
  );
}
