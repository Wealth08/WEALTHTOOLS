import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Code2,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  Home,
  ImageIcon,
  KeyRound,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  MapPin,
  PhoneCall,
  PlaySquare,
  ReceiptText,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  User,
  Users,
  Video,
} from 'lucide-react';
import { api, ApiError, type AuthConfigResponse, type AuthPortalScope } from '../lib/api';
import { extractTrackingCode } from '../lib/cargo';
import { createDefaultSiteContent } from '../lib/domain';
import type { SiteContentConfig, UserProfile } from '../types/wealthtools';
import { BrandLogo } from './BrandLogo';
import { SiteFooter } from './SiteFooter';

export type AuthScreenMode =
  | 'landing'
  | 'login'
  | 'signup'
  | 'forgot_password'
  | 'verify_pending'
  | 'verify_success'
  | 'update_password';

interface AuthViewsProps {
  initialMode?: AuthScreenMode;
  portalMode?: AuthPortalScope;
  authConfig?: AuthConfigResponse;
  initialError?: string | null;
  siteContent?: SiteContentConfig;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onCompleteRecovery?: () => void;
  onResetPortal?: () => void;
  onOpenPublicTracker: (code: string) => void;
}

const CAPABILITY_CARDS = [
  {
    title: 'Dynamic Receipts',
    desc: 'Generate authentic Crypto & Bank receipts with live PNG/PDF export (₦5,000).',
    icon: ReceiptText,
    iconBg: 'bg-[#EEF2FF]',
    iconColor: 'text-[#5B46F6]',
  },
  {
    title: 'Consignment Videos',
    desc: 'Submit target name & portrait for bespoke 2–6h asset showcase videos (₦80,000).',
    icon: Video,
    iconBg: 'bg-[#DCFCE7]',
    iconColor: 'text-[#16A34A]',
  },
  {
    title: 'Tracking & Flight Tickets',
    desc: 'Worldwide cargo waybills plus realistic downloadable boarding passes (₦6,000).',
    icon: MapPin,
    iconBg: 'bg-[#FEF3C7]',
    iconColor: 'text-[#D97706]',
  },
  {
    title: 'AI Voice & Video',
    desc: 'Clone voiceover audio and render realistic lip-synced studio videos.',
    icon: PlaySquare,
    iconBg: 'bg-[#F3E8FF]',
    iconColor: 'text-[#7C3AED]',
  },
  {
    title: 'Web Agency',
    desc: 'E-commerce, corporate, logistics & bespoke software application builds.',
    icon: Code2,
    iconBg: 'bg-[#DBEAFE]',
    iconColor: 'text-[#2563EB]',
  },
  {
    title: 'Video Call & Install',
    desc: 'Book 1-on-1 calls or remote Face & Full-Body software installation.',
    icon: PhoneCall,
    iconBg: 'bg-[#EDE9FE]',
    iconColor: 'text-[#6D28D9]',
  },
  {
    title: 'Social Media Accounts',
    desc: 'Buy aged & verified Facebook, Instagram, Gmail, Telegram, TikTok, Google Voice & Proxies.',
    icon: Users,
    iconBg: 'bg-[#E0F2FE]',
    iconColor: 'text-[#0284C7]',
  },
  {
    title: 'Foreign Numbers',
    desc: 'Instant international SMS/OTP verification numbers across 151 countries & 1,371+ platforms.',
    icon: Globe,
    iconBg: 'bg-[#EEF2FF]',
    iconColor: 'text-[#4F46E5]',
  },
  {
    title: 'Boost Account',
    desc: 'Automated social growth across 5,724+ services (IG, TikTok, FB, YouTube, X & more).',
    icon: Rocket,
    iconBg: 'bg-[#EEF2FF]',
    iconColor: 'text-[#5B46F6]',
  },
  {
    title: 'Picture Editing',
    desc: 'Custom photo retouching, enhancement & document image studio.',
    icon: ImageIcon,
    iconBg: 'bg-[#FFE4E6]',
    iconColor: 'text-[#E11D48]',
  },
];

export const AuthViews: React.FC<AuthViewsProps> = ({
  initialMode = 'landing',
  portalMode = 'user',
  authConfig,
  initialError = null,
  siteContent,
  onAuthenticated,
  onCompleteRecovery,
  onResetPortal,
  onOpenPublicTracker,
}) => {
  const site = siteContent || createDefaultSiteContent();
  const isStaffPortal = portalMode === 'admin' || portalMode === 'sub_admin';
  const [mode, setMode] = useState<AuthScreenMode>(
    isStaffPortal && initialMode === 'landing' ? 'login' : initialMode
  );
  const [authMethod, setAuthMethod] = useState<'password' | 'magic_link'>('password');
  const [claimingAdmin, setClaimingAdmin] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwSignup, setConfirmPwSignup] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [trackingLookup, setTrackingLookup] = useState('WT-849201');
  const [showWaybillModal, setShowWaybillModal] = useState(false);

  const [pendingSession, setPendingSession] = useState<{ token: string; user: UserProfile } | null>(null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [pendingKind, setPendingKind] = useState<'signup_verify' | 'magic_link'>('signup_verify');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (isStaffPortal && mode === 'landing') {
      setMode('login');
    } else if (!isStaffPortal && initialMode !== mode && (initialMode === 'update_password' || initialMode === 'login' || initialMode === 'signup')) {
      setMode(initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalMode, initialMode]);

  const resetMessages = () => {
    setError(null);
    setInfoMessage(null);
    setUnconfirmedEmail(null);
  };

  const switchMode = (next: AuthScreenMode) => {
    resetMessages();
    setClaimingAdmin(false);
    setMode(next);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      if (authMethod === 'magic_link') {
        const res = await api.auth.magicLink({
          email,
          mode: 'login',
          portal: portalMode,
        });
        setPendingEmail(res.email);
        setPendingKind('magic_link');
        setInfoMessage(res.message);
        setMode('verify_pending');
        return;
      }

      const res = await api.auth.login(email, password, portalMode);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_CONFIRMED') {
        setUnconfirmedEmail(email.trim().toLowerCase());
      }
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (confirmPwSignup !== password) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.auth.adminClaim(email, password);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to claim Super Admin account.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!agreeTerms) {
      setError('Please accept the Terms of Service and Privacy Policy.');
      return;
    }

    setLoading(true);
    try {
      if (authMethod === 'magic_link') {
        const res = await api.auth.magicLink({
          email,
          fullName: fullName.trim(),
          mode: 'signup',
          portal: 'user',
        });
        setPendingEmail(res.email);
        setPendingKind('magic_link');
        setInfoMessage(res.message);
        setMode('verify_pending');
        return;
      }

      if (confirmPwSignup !== password) {
        setError('Passwords do not match.');
        setLoading(false);
        return;
      }

      const res = await api.auth.signup(fullName.trim(), email, password);
      if (res.requiresEmailConfirmation || !res.token) {
        setPendingEmail(res.user.email);
        setPendingKind('signup_verify');
        setInfoMessage(
          res.message ||
            `Verification link sent to ${res.user.email}. Click the link in your inbox to activate your account.`
        );
        setMode('verify_pending');
      } else {
        setPendingSession({ token: res.token, user: res.user });
        setMode('verify_success');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async (targetEmail: string) => {
    if (!targetEmail) return;
    setResending(true);
    setError(null);
    try {
      const res =
        pendingKind === 'magic_link' && mode === 'verify_pending'
          ? await api.auth.magicLink({
              email: targetEmail,
              fullName: fullName.trim() || undefined,
              mode: fullName.trim() ? 'signup' : 'login',
              portal: portalMode,
            })
          : await api.auth.resendVerification(targetEmail);
      setInfoMessage(res.message);
      setUnconfirmedEmail(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend email.');
    } finally {
      setResending(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      const res = await api.auth.forgotPassword(email);
      setInfoMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.auth.updatePassword(newPassword);
      if (onCompleteRecovery) {
        onCompleteRecovery();
      } else {
        setInfoMessage('Password updated successfully. Sign in with your new credentials.');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setLoading(false);
    }
  };

  // Dedicated Centered Auth Card View
  if (mode !== 'landing' || isStaffPortal) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#F8F7FF] via-[#FAFAFC] to-[#F3F1FF] text-[#0A0A0A] flex flex-col items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-[440px] bg-white rounded-2xl border border-[#EBEBEB] shadow-[0_8px_30px_rgba(91,70,246,0.06)] p-8"
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <BrandLogo size={28} withWordmark siteName={site.siteName} />
            {isStaffPortal && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] text-[10px] font-mono font-semibold uppercase text-[#5B46F6]">
                <ShieldCheck className="w-3 h-3" />
                {portalMode === 'admin' ? 'Super Admin' : 'Sub-Admin'}
              </span>
            )}
          </div>

          {error && (
            <div role="alert" className="mb-4 p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-lg text-xs text-[#991B1B] space-y-2">
              <p>{error}</p>
              {unconfirmedEmail && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => handleResendVerification(unconfirmedEmail)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#5B46F6] hover:underline cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${resending ? 'animate-spin' : ''}`} />
                  <span>{resending ? 'Sending link...' : 'Resend verification email'}</span>
                </button>
              )}
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 p-3 border border-[#DDD6FE] bg-[#F5F3FF] rounded-lg text-xs text-[#4338CA]">
              {infoMessage}
            </div>
          )}

          <AnimatePresence mode="wait">
            {mode === 'login' && claimingAdmin && portalMode === 'admin' && (
              <motion.form
                key="admin-claim"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleAdminClaim}
                className="space-y-4"
              >
                <div>
                  <h1 className="font-display text-xl font-bold text-[#0A0A0A]">
                    Claim Super Admin Access
                  </h1>
                  <p className="text-xs text-[#6B7280] mt-1">
                    One-time setup: enter your registered Super Admin email and set a private password.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="claim-email" className="block text-xs font-semibold text-[#0A0A0A]">
                    Super Admin Email
                  </label>
                  <input
                    id="claim-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@domain.com"
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="claim-pw" className="block text-xs font-semibold text-[#0A0A0A]">
                    Set Admin Password
                  </label>
                  <input
                    id="claim-pw"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="claim-pw2" className="block text-xs font-semibold text-[#0A0A0A]">
                    Confirm Password
                  </label>
                  <input
                    id="claim-pw2"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPwSignup}
                    onChange={(e) => setConfirmPwSignup(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <span>{loading ? 'Activating...' : 'Set Password & Enter Admin Portal'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setClaimingAdmin(false)}
                  className="w-full text-center text-xs text-[#6B7280] hover:text-[#5B46F6] cursor-pointer"
                >
                  Back to Admin Sign In
                </button>
              </motion.form>
            )}

            {mode === 'login' && !claimingAdmin && (
              <motion.form
                key="login"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleLogin}
                className="space-y-4"
              >
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
                    {portalMode === 'admin'
                      ? 'Super Admin Portal'
                      : portalMode === 'sub_admin'
                        ? 'Sub-Admin Portal'
                        : 'Welcome back'}
                  </h1>
                  <p className="text-sm text-[#6B7280] mt-1">
                    {portalMode === 'admin'
                      ? 'Authorized Super Admin sign-in only'
                      : portalMode === 'sub_admin'
                        ? 'Sign in with your assigned Sub-Admin account'
                        : 'Sign in with password or a one-click magic link'}
                  </p>
                </div>

                {/* Auth Method Toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F4F6] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setAuthMethod('password');
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      authMethod === 'password'
                        ? 'bg-white text-[#0A0A0A] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#0A0A0A]'
                    }`}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setAuthMethod('magic_link');
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center transition-all cursor-pointer ${
                      authMethod === 'magic_link'
                        ? 'bg-white text-[#5B46F6] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <span>Magic Link</span>
                  </button>
                </div>

                <div className="space-y-1.5 pt-1">
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[#0A0A0A]">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                {authMethod === 'password' ? (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label htmlFor="login-password" className="block text-xs font-semibold text-[#0A0A0A]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot_password')}
                          className="text-xs font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                        >
                          Forgot?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full h-11 pl-10 pr-10 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-3.5 text-[#9CA3AF] hover:text-[#5B46F6] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-[#6B7280] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="rounded border-[#D1D5DB] accent-[#5B46F6]"
                      />
                      <span>Remember me</span>
                    </label>
                  </>
                ) : (
                  <p className="text-xs text-[#6B7280] leading-relaxed bg-[#FAFAFC] border border-[#E5E7EB] rounded-lg p-3">
                    We&apos;ll email a verified Supabase one-click login link to your inbox. No password required.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <span>
                    {loading
                      ? authMethod === 'magic_link'
                        ? 'Sending magic link...'
                        : 'Signing in...'
                      : authMethod === 'magic_link'
                        ? 'Send Magic Link'
                        : portalMode === 'admin'
                          ? 'Enter Admin Portal'
                          : portalMode === 'sub_admin'
                            ? 'Enter Sub-Admin Portal'
                            : 'Sign In'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {portalMode === 'admin' && authConfig?.adminNeedsClaim && (
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setClaimingAdmin(true);
                    }}
                    className="w-full py-2 border border-[#DDD6FE] bg-[#F5F3FF] text-xs font-semibold text-[#5B46F6] rounded-lg hover:bg-[#EDE9FE] cursor-pointer"
                  >
                    First-time setup? Claim Super Admin password
                  </button>
                )}

                {!isStaffPortal && (
                  <p className="text-center text-xs text-[#6B7280] pt-1">
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                    >
                      Create one
                    </button>
                  </p>
                )}
              </motion.form>
            )}

            {mode === 'signup' && !isStaffPortal && (
              <motion.form
                key="signup"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleSignup}
                className="space-y-3.5"
              >
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">Create your account</h1>
                  <p className="text-sm text-[#6B7280] mt-1">
                    Accounts start at ₦0.00 balance. Fund your wallet anytime inside.
                  </p>
                </div>

                {/* Auth Method Toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F4F6] rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setAuthMethod('password');
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      authMethod === 'password'
                        ? 'bg-white text-[#0A0A0A] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#0A0A0A]'
                    }`}
                  >
                    Email &amp; Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setAuthMethod('magic_link');
                    }}
                    className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center transition-all cursor-pointer ${
                      authMethod === 'magic_link'
                        ? 'bg-white text-[#5B46F6] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#0A0A0A]'
                    }`}
                  >
                    <span>Magic Link</span>
                  </button>
                </div>

                <div className="space-y-1 pt-1">
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-[#0A0A0A]">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                    <input
                      id="signup-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="John Doe"
                      className="w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-[#0A0A0A]">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                    <input
                      id="signup-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                {authMethod === 'password' ? (
                  <>
                    <div className="space-y-1">
                      <label htmlFor="signup-password" className="block text-xs font-semibold text-[#0A0A0A]">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                        <input
                          id="signup-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Min. 6 characters"
                          className="w-full h-11 pl-10 pr-10 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="Toggle password visibility"
                          className="absolute right-3 top-3.5 text-[#9CA3AF] hover:text-[#5B46F6] cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="signup-confirm-pw" className="block text-xs font-semibold text-[#0A0A0A]">
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
                        <input
                          id="signup-confirm-pw"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={confirmPwSignup}
                          onChange={(e) => setConfirmPwSignup(e.target.value)}
                          placeholder="Repeat password"
                          className="w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#6B7280] leading-relaxed bg-[#FAFAFC] border border-[#E5E7EB] rounded-lg p-3">
                    We&apos;ll send a Supabase verification &amp; sign-up Magic Link to your email. Click the link in your inbox to verify and open your dashboard.
                  </p>
                )}

                <label className="flex items-center gap-2 text-xs text-[#6B7280] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={agreeTerms}
                    onChange={(e) => setAgreeTerms(e.target.checked)}
                    className="rounded border-[#D1D5DB] accent-[#5B46F6]"
                  />
                  <span>
                    I agree to the <span className="font-semibold text-[#5B46F6]">Terms of Service</span> and{' '}
                    <span className="font-semibold text-[#5B46F6]">Privacy Policy</span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <span>
                    {loading
                      ? authMethod === 'magic_link'
                        ? 'Sending Magic Link...'
                        : 'Creating account...'
                      : authMethod === 'magic_link'
                        ? 'Send Magic Link to Email'
                        : 'Create Account'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <p className="text-center text-xs text-[#6B7280] pt-1">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </p>
              </motion.form>
            )}

            {mode === 'forgot_password' && (
              <motion.form
                key="forgot"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleForgotPassword}
                className="space-y-4"
              >
                <div>
                  <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">Reset password</h1>
                  <p className="text-sm text-[#6B7280] mt-1">
                    Enter your registered email to receive a Supabase recovery link.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="forgot-email" className="block text-xs font-semibold text-[#0A0A0A]">
                    Account Email
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Sending Link...' : 'Send Recovery Link'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full h-9 text-xs text-[#6B7280] hover:text-[#5B46F6] cursor-pointer"
                >
                  Back to Sign In
                </button>
              </motion.form>
            )}

            {mode === 'update_password' && (
              <motion.form
                key="update"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleUpdatePassword}
                className="space-y-4"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-[#5B46F6]" />
                  <h1 className="font-display text-xl font-bold text-[#0A0A0A]">Set New Password</h1>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="new-pw" className="block text-xs font-semibold text-[#0A0A0A]">
                    New Password
                  </label>
                  <input
                    id="new-pw"
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="confirm-pw" className="block text-xs font-semibold text-[#0A0A0A]">
                    Confirm New Password
                  </label>
                  <input
                    id="confirm-pw"
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loading ? 'Updating Password...' : 'Save New Password'}
                </button>
              </motion.form>
            )}

            {mode === 'verify_pending' && (
              <motion.div
                key="verify-pending"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="py-4 space-y-5 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-[#EEF2FF] text-[#5B46F6] border border-[#DDD6FE] flex items-center justify-center mx-auto">
                  <Mail className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-xl font-bold text-[#0A0A0A]">
                    {pendingKind === 'magic_link' ? 'Magic Link Sent' : 'Verify Your Email'}
                  </h1>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    We sent a {pendingKind === 'magic_link' ? 'one-click sign-in' : 'confirmation'} link to{' '}
                    <span className="font-semibold text-[#0A0A0A]">{pendingEmail || email}</span>. Open your email inbox and click the button inside to activate your account with a ₦0.00 wallet.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={resending}
                    onClick={() => handleResendVerification(pendingEmail || email)}
                    className="w-full h-10 border border-[#5B46F6] text-[#5B46F6] hover:bg-[#F5F3FF] text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                    <span>{resending ? 'Resending Email...' : 'Resend Link to Email'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full h-10 bg-[#FAFAFC] border border-[#E5E7EB] text-xs font-semibold text-[#0A0A0A] hover:border-[#5B46F6] rounded-lg transition-colors cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              </motion.div>
            )}

            {mode === 'verify_success' && (
              <motion.div
                key="verify"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="py-4 space-y-5 text-center"
              >
                <div className="w-12 h-12 rounded-full bg-[#ECFDF5] text-[#10B981] border border-[#A7F3D0] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-xl font-bold text-[#0A0A0A]">
                    Account Ready, {pendingSession?.user.fullName}
                  </h1>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Your Wealthtools account ({pendingSession?.user.email}) has been created with a{' '}
                    <span className="font-mono font-semibold text-[#0A0A0A]">₦0.00</span> wallet balance. Fund your wallet inside to unlock services.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (pendingSession) {
                      onAuthenticated(pendingSession.token, pendingSession.user);
                    } else {
                      switchMode('login');
                    }
                  }}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-lg hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.25)] transition-colors cursor-pointer"
                >
                  Continue to Dashboard
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="mt-6 pt-4 border-t border-[#F0F0F2] text-center">
            <button
              type="button"
              onClick={() => {
                if (isStaffPortal && onResetPortal) {
                  onResetPortal();
                }
                switchMode('landing');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B7280] hover:text-[#5B46F6] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  // Landing Page (Strictly Gated — Zero Public Admin or Demo Shortcuts)
  return (
    <div id="top" className="min-h-screen bg-gradient-to-b from-[#F8F7FF] via-[#FAFAFC] to-[#F5F3FF] text-[#0A0A0A] flex flex-col">
      {site.announcementBanner && (
        <div className="w-full bg-[#5B46F6] text-white px-4 py-2 text-center text-xs font-medium">
          {site.announcementBanner}
        </div>
      )}
      <header className="w-full">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-2">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo size={30} withWordmark siteName={site.siteName} />
          </a>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setShowWaybillModal((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 text-xs font-medium text-[#525252] hover:text-[#5B46F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Track Shipment</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="px-4 sm:px-5 py-2 text-xs font-semibold bg-white border border-[#E5E7EB] text-[#0A0A0A] rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:border-[#5B46F6] hover:text-[#5B46F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-20 space-y-16 sm:space-y-24">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-2 sm:pt-4 lg:pt-8">
          <div className="lg:col-span-6 space-y-6 sm:space-y-7">
            <h1 className="font-display text-[38px] sm:text-5xl lg:text-[56px] font-extrabold tracking-tight text-[#0F172A] leading-[1.06]">
              {site.heroHeadline}{' '}
              <span className="text-[#5B46F6]">{site.heroHighlight}</span>
            </h1>

            <p className="text-base sm:text-lg text-[#525252] leading-relaxed max-w-md">
              {site.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="px-7 py-3.5 bg-[#5B46F6] text-white text-sm font-semibold rounded-full shadow-[0_10px_24px_rgba(91,70,246,0.28)] hover:bg-[#4A35E2] transition-all inline-flex items-center gap-2.5 cursor-pointer"
              >
                <span>{site.heroPrimaryCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <p className="text-sm text-[#6B7280]">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </p>
            </div>

            {showWaybillModal && (
              <div className="border border-[#DDD6FE] bg-white p-4 rounded-2xl shadow-sm space-y-2 max-w-md">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Track Shipment</span>
                  <span className="font-mono text-[#5B46F6]">WT-849201</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Enter tracking code or link"
                    value={trackingLookup}
                    onChange={(e) => setTrackingLookup(e.target.value)}
                    placeholder="WT-849201 or /track/WT-849201"
                    className="flex-1 h-9 px-3 border border-[#E5E5E5] rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPublicTracker(extractTrackingCode(trackingLookup) || 'WT-849201')
                    }
                    className="h-9 px-4 bg-[#5B46F6] text-white text-xs font-medium rounded-lg hover:bg-[#4A35E2] cursor-pointer"
                  >
                    Track
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Tilted 3D Workspace Preview Card */}
          <div className="lg:col-span-6 relative py-4 sm:py-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.1 }}
              className="flex items-center gap-2.5 sm:gap-3 bg-white border border-[#EBEBEB] rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-[0_12px_32px_rgba(91,70,246,0.08)] w-fit ml-auto relative z-10 -mb-3.5 sm:-mb-5 mr-1 sm:mr-2"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#EEF2FF] flex items-center justify-center text-[#5B46F6] shrink-0">
                <Box className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-bold text-[#0A0A0A] leading-tight">Get things done</p>
                <p className="text-[10px] sm:text-[11px] text-[#737373] leading-tight">Faster, easier, smarter.</p>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
              onClick={() => switchMode('signup')}
              className="bg-white border border-[#EBEBEB] rounded-2xl shadow-[0_24px_60px_rgba(91,70,246,0.10)] overflow-hidden transform rotate-[-1deg] lg:rotate-[-2deg] hover:rotate-0 transition-transform duration-300 cursor-pointer"
            >
              <div className="px-3 sm:px-4 py-2 sm:py-2.5 bg-[#FAFAFA] border-b border-[#F0F0F2] flex items-center gap-1.5 sm:gap-2">
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#FCA5A5] shrink-0" />
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#FCD34D] shrink-0" />
                <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#6EE7B7] shrink-0" />
                <div className="ml-2 sm:ml-3 h-3 sm:h-4 w-28 sm:w-44 rounded-full bg-[#EEF2FF]" />
              </div>

              <div className="flex min-h-[210px] sm:min-h-[250px]">
                <div className="w-[92px] sm:w-[33%] shrink-0 border-r border-[#F0F0F2] p-2 sm:p-4 space-y-1 sm:space-y-2 bg-[#FAFAFB]">
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 bg-[#F5F3FF] rounded-lg text-[10px] sm:text-xs font-semibold text-[#5B46F6]">
                    <Home className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="truncate">Home</span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 text-[10px] sm:text-xs text-[#6B7280]">
                    <LayoutGrid className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="truncate">Services</span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 text-[10px] sm:text-xs text-[#6B7280]">
                    <ReceiptText className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="truncate">Tools</span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 text-[10px] sm:text-xs text-[#6B7280]">
                    <Settings className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                    <span className="truncate">Settings</span>
                  </div>
                </div>

                <div className="flex-1 min-w-0 p-2.5 sm:p-5 space-y-2.5 sm:space-y-4">
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-[#0A0A0A]">Good to see you!</p>
                    <p className="text-[10px] sm:text-[11px] text-[#737373]">Create an account to get started.</p>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                    {CAPABILITY_CARDS.slice(0, 6).map((c) => {
                      const Icon = c.icon;
                      return (
                        <div
                          key={c.title}
                          className="border border-[#EBEBEB] bg-white rounded-lg sm:rounded-xl px-1 py-2 sm:p-3 flex flex-col items-center justify-center gap-1.5 sm:gap-2 text-center shadow-[0_2px_8px_rgba(0,0,0,0.02)] min-w-0 overflow-hidden"
                        >
                          <div className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg ${c.iconBg} ${c.iconColor} flex items-center justify-center shrink-0`}>
                            <Icon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </div>
                          <span className="text-[8px] sm:text-[10px] font-medium text-[#525252] leading-[1.15] w-full break-words">
                            {c.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.15 }}
              className="flex items-center gap-2.5 sm:gap-3 bg-white border border-[#EBEBEB] rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-[0_12px_32px_rgba(91,70,246,0.08)] w-fit ml-auto relative z-10 -mt-3.5 sm:-mt-5 mr-2 sm:mr-4"
            >
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#5B46F6] flex items-center justify-center text-white shrink-0">
                <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
              <div>
                <p className="text-[11px] sm:text-xs font-bold text-[#0A0A0A] leading-tight">One account.</p>
                <p className="text-[10px] sm:text-[11px] text-[#737373] leading-tight">All active services.</p>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Section 2: "What can you do?" */}
        <section className="space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
              {site.sectionFeaturesTitle}
            </h2>
            <p className="text-base text-[#6B7280]">{site.sectionFeaturesSubtitle}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {CAPABILITY_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <motion.button
                  key={card.title}
                  type="button"
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.15 }}
                  onClick={() => switchMode('signup')}
                  className="p-7 bg-white border border-[#E5E5E5] hover:border-[#5B46F6] rounded-2xl shadow-[0_4px_20px_rgba(0,0,0,0.03)] text-left transition-colors cursor-pointer group flex flex-col justify-between gap-8"
                >
                  <div className="flex items-start justify-between">
                    <div className={`w-11 h-11 rounded-xl ${card.iconBg} ${card.iconColor} flex items-center justify-center`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#5B46F6] transition-colors" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-lg font-bold text-[#0A0A0A]">{card.title}</h3>
                    <p className="text-sm text-[#6B7280] leading-relaxed">{card.desc}</p>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Section 3: "Simple. Secure. Reliable." */}
        <section aria-labelledby="simple-secure-heading" className="space-y-8">
          <div className="space-y-2.5 max-w-xl">
            <h2
              id="simple-secure-heading"
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]"
            >
              {site.sectionTrustTitle}
            </h2>
            <p className="text-base text-[#525252] leading-relaxed">
              {site.sectionTrustSubtitle}
            </p>
          </div>

          <div className="bg-white border border-[#EBEBEB] rounded-[28px] shadow-[0_12px_40px_rgba(91,70,246,0.06)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-6 p-8 sm:p-12 flex items-center">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-10 w-full">
                {[
                  {
                    title: 'Secure & Private',
                    desc: 'Your data, always protected.',
                    icon: Lock,
                  },
                  {
                    title: 'Fast & Convenient',
                    desc: 'Get things done, in less time.',
                    icon: Clock,
                  },
                  {
                    title: 'Works Everywhere',
                    desc: 'On any device, anywhere.',
                    icon: Smartphone,
                  },
                  {
                    title: 'Reliable Support',
                    desc: "We're here when you need us.",
                    icon: Headphones,
                  },
                ].map((item) => {
                  const FeatureIcon = item.icon;
                  return (
                    <div key={item.title} className="space-y-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-[#F1EEFE] text-[#5B46F6] flex items-center justify-center shadow-[0_2px_8px_rgba(91,70,246,0.08)]">
                        <FeatureIcon className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-bold text-[#0F172A]">
                          {item.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed">
                          {item.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 relative bg-gradient-to-br from-[#F4F0FE] via-[#EFEAFC] to-[#E9E3FD] border-t lg:border-t-0 lg:border-l border-[#ECE7FE] px-4 sm:px-10 py-14 sm:py-12 flex items-center justify-center overflow-hidden min-h-[420px]">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3 }}
                className="flex items-center gap-2 sm:gap-3 bg-white border border-[#EBEBEB] rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-[0_14px_30px_rgba(91,70,246,0.12)] absolute top-5 left-3 sm:top-14 sm:left-6 xl:left-10 z-20"
              >
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-[#F1EEFE] text-[#5B46F6] flex items-center justify-center shrink-0">
                  <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="leading-tight">
                  <p className="text-[11px] sm:text-xs font-bold text-[#0F172A]">Multiple</p>
                  <p className="text-[11px] sm:text-xs font-bold text-[#0F172A]">services</p>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 14, rotate: 6 }}
                whileInView={{ opacity: 1, y: 0, rotate: 6 }}
                viewport={{ once: true }}
                whileHover={{ rotate: 2, scale: 1.01 }}
                transition={{ duration: 0.35 }}
                onClick={() => switchMode('signup')}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    switchMode('signup');
                  }
                }}
                aria-label="Open Wealthtools mobile preview and get started"
                className="relative z-10 w-[216px] sm:w-[272px] bg-[#0B0F1A] rounded-[30px] sm:rounded-[38px] p-[7px] sm:p-[9px] shadow-[0_28px_60px_rgba(15,23,42,0.22)] cursor-pointer select-none"
              >
                <div className="bg-white rounded-[24px] sm:rounded-[30px] pt-2.5 sm:pt-3 pb-4 sm:pb-5 px-3 sm:px-4 space-y-2.5 sm:space-y-3.5">
                  <div className="w-16 sm:w-20 h-4 sm:h-5 bg-[#0B0F1A] rounded-full mx-auto" />

                  <div className="pt-0.5 sm:pt-1 space-y-0.5">
                    <p className="font-display text-xs sm:text-sm font-extrabold text-[#0F172A]">
                      Good morning
                    </p>
                    <p className="text-[9px] sm:text-[10px] text-[#6B7280]">
                      Explore what you can do today.
                    </p>
                  </div>

                  <div className="space-y-1.5 sm:space-y-2">
                    {CAPABILITY_CARDS.slice(0, 6).map((svc) => {
                      const SvcIcon = svc.icon;
                      return (
                        <div
                          key={svc.title}
                          className="flex items-center justify-between gap-2 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-[#F1F1F5] bg-[#FAFAFC] hover:border-[#DDD6FE] transition-colors"
                        >
                          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                            <div
                              className={`w-6 h-6 sm:w-7 sm:h-7 rounded-md sm:rounded-lg ${svc.iconBg} ${svc.iconColor} flex items-center justify-center shrink-0`}
                            >
                              <SvcIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </div>
                            <span className="text-[10px] sm:text-[11px] font-semibold text-[#1F2937] truncate">
                              {svc.title}
                            </span>
                          </div>
                          <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#9CA3AF] shrink-0" />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3, delay: 0.1 }}
                className="flex items-center gap-2 sm:gap-3 bg-white border border-[#EBEBEB] rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-[0_14px_30px_rgba(91,70,246,0.12)] absolute bottom-5 right-3 sm:bottom-10 sm:right-6 xl:right-10 z-20"
              >
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#5B46F6] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.75]" />
                </div>
                <div className="leading-tight">
                  <p className="text-[11px] sm:text-xs font-bold text-[#0F172A]">All in one</p>
                  <p className="text-[11px] sm:text-xs font-bold text-[#0F172A]">place</p>
                </div>
              </motion.div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        variant="landing"
        siteContent={site}
        onOpenAuth={(nextMode) => switchMode(nextMode)}
        onTrackWaybill={() => onOpenPublicTracker(trackingLookup.trim() || 'WT-849201')}
      />
    </div>
  );
};
