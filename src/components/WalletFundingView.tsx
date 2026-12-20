import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { ADMIN_ALERT_EMAIL, formatNGN, STATIC_KUDA_BANK } from '../lib/domain';
import type {
  FlutterwavePaymentIntent,
  SiteContentConfig,
  WalletFundingRequest,
  WalletTransaction,
} from '../types/wealthtools';

interface WalletFundingViewProps {
  walletBalance: number;
  siteContent?: SiteContentConfig;
  onBalanceChange: (nextBalance: number) => void;
}

type FundingMethod = 'flutterwave' | 'manual';

const PRESET_AMOUNTS = [5000, 10000, 25000, 100000, 250000];

function isValidFlutterwaveHref(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'flutterwave.com' || host.endsWith('.flutterwave.com');
  } catch {
    return false;
  }
}

export const WalletFundingView: React.FC<WalletFundingViewProps> = ({
  walletBalance,
  siteContent,
  onBalanceChange,
}) => {
  const bankName = siteContent?.kudaBankName || STATIC_KUDA_BANK.bankName;
  const accountNumber = siteContent?.kudaAccountNumber || STATIC_KUDA_BANK.accountNumber;
  const accountName = siteContent?.kudaAccountName || STATIC_KUDA_BANK.accountName;
  const supportEmail = siteContent?.supportEmail || ADMIN_ALERT_EMAIL;

  const [fundingMethod, setFundingMethod] = useState<FundingMethod>('flutterwave');
  const [amount, setAmount] = useState('15000');
  const [senderRef, setSenderRef] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [flutterwaveConfigured, setFlutterwaveConfigured] = useState<boolean>(true);
  const [flutterwavePayments, setFlutterwavePayments] = useState<FlutterwavePaymentIntent[]>([]);
  const [activeFlwIntent, setActiveFlwIntent] = useState<FlutterwavePaymentIntent | null>(null);
  const [flwSuccessMsg, setFlwSuccessMsg] = useState<string | null>(null);
  const [verifyingRef, setVerifyingRef] = useState<string | null>(null);

  const [pendingState, setPendingState] = useState<WalletFundingRequest | null>(null);
  const [fundingRequests, setFundingRequests] = useState<WalletFundingRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWallet = async () => {
    setLoading(true);
    try {
      const res = await api.wallet.get();
      onBalanceChange(res.walletBalance);
      setFlutterwaveConfigured(Boolean(res.flutterwaveConfigured));
      setFlutterwavePayments(res.flutterwavePayments || []);
      setFundingRequests(res.fundingRequests);
      setTransactions(res.transactions);
    } catch {
      // handled silently
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const runBoot = async () => {
      await loadWallet();
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const flwTxRef = params.get('flw_tx_ref') || params.get('tx_ref');
      const flwTxId = params.get('transaction_id') || undefined;
      const flwStatus = (params.get('status') || '').toLowerCase();

      if (flwTxRef) {
        setFundingMethod('flutterwave');
        if (flwStatus === 'cancelled') {
          setError('Flutterwave checkout was cancelled. No charge was applied.');
        } else {
          setVerifyingRef(flwTxRef);
          try {
            const res = await api.wallet.verifyFlutterwave({
              txRef: flwTxRef,
              transactionId: flwTxId,
            });
            onBalanceChange(res.walletBalance);
            setActiveFlwIntent(null);
            setFlwSuccessMsg(
              res.alreadyCredited
                ? `Payment ${res.intent.txRef} was already credited to your wallet.`
                : `Instant deposit of ${formatNGN(res.intent.amount)} verified and credited to your wallet.`
            );
            await loadWallet();
          } catch (err) {
            setError(
              err instanceof ApiError
                ? err.message
                : 'Unable to verify returned Flutterwave payment automatically. Click Verify below to retry.'
            );
          } finally {
            setVerifyingRef(null);
          }
        }
        window.history.replaceState({}, '', '/dashboard?view=wallet');
      }
    };
    runBoot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const handleInitFlutterwave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFlwSuccessMsg(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 500) {
      setError('Enter a valid deposit amount of at least ₦500.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.wallet.initFlutterwave(num);
      setActiveFlwIntent(res.intent);
      await loadWallet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start Flutterwave payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyFlutterwave = async (txRef: string, transactionId?: string) => {
    setError(null);
    setFlwSuccessMsg(null);
    setVerifyingRef(txRef);
    try {
      const res = await api.wallet.verifyFlutterwave({ txRef, transactionId });
      onBalanceChange(res.walletBalance);
      if (activeFlwIntent?.txRef === txRef) {
        setActiveFlwIntent(null);
      }
      setFlwSuccessMsg(
        res.alreadyCredited
          ? `Payment ${res.intent.txRef} was already verified and credited.`
          : `Payment ${res.intent.txRef} verified! ${formatNGN(res.intent.amount)} added to your wallet.`
      );
      await loadWallet();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Payment verification failed. Complete payment on Flutterwave first, then retry.'
      );
    } finally {
      setVerifyingRef(null);
    }
  };

  const handleSubmitManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFlwSuccessMsg(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 500) {
      setError('Enter a valid transfer amount of at least ₦500.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.wallet.fund(num, senderRef);
      setPendingState(res.request);
      setSenderRef('');
      await loadWallet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit funding request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">Fund Wallet</h1>
          <p className="text-sm text-[#525252] mt-1">
            Pay instantly via Flutterwave (Card, Bank Transfer, USSD, OPay/PalmPay) or use manual Kuda transfer.
          </p>
        </div>
        <div className="text-left sm:text-right min-w-0 max-w-full sm:max-w-[55%]">
          <span className="block text-xs text-[#737373]">Available Balance</span>
          <span
            data-testid="wallet-page-balance"
            className="block font-mono text-xl sm:text-2xl font-bold text-[#5B46F6] tabular-nums break-all leading-tight"
          >
            {formatNGN(walletBalance)}
          </span>
        </div>
      </div>

      {/* Funding Method Selector */}
      <div
        role="tablist"
        aria-label="Wallet funding methods"
        className="inline-flex p-1 border border-[#E5E5E5] bg-[#FAFAFB] rounded-xl gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={fundingMethod === 'flutterwave'}
          onClick={() => {
            setFundingMethod('flutterwave');
            setError(null);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            fundingMethod === 'flutterwave'
              ? 'bg-[#5B46F6] text-white shadow-sm'
              : 'text-[#525252] hover:text-[#0A0A0A]'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Instant Pay (Flutterwave)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={fundingMethod === 'manual'}
          onClick={() => {
            setFundingMethod('manual');
            setError(null);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            fundingMethod === 'manual'
              ? 'bg-[#5B46F6] text-white shadow-sm'
              : 'text-[#525252] hover:text-[#0A0A0A]'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          <span>Manual Bank Transfer</span>
        </button>
      </div>

      {flwSuccessMsg && (
        <div
          role="status"
          className="p-4 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs text-[#065F46] flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
          <span className="font-medium leading-relaxed">{flwSuccessMsg}</span>
        </div>
      )}

      {fundingMethod === 'flutterwave' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left summary card */}
          <div className="lg:col-span-5 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EEF2FF] text-[#5B46F6] flex items-center justify-center">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0A0A0A]">Flutterwave Checkout</h2>
                <p className="text-xs text-[#525252]">Automated server-verified wallet credit</p>
              </div>
            </div>

            <div className="divide-y divide-[#E5E5E5] border-y border-[#E5E5E5] text-xs">
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#525252]">Supported Methods</span>
                <span className="font-medium text-[#0A0A0A]">Card, Transfer, USSD, Bank</span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#525252]">Minimum Deposit</span>
                <span className="font-mono font-semibold text-[#0A0A0A]">₦500</span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-[#525252]">Gateway Status</span>
                <span
                  className={`font-mono font-semibold ${
                    flutterwaveConfigured ? 'text-[#059669]' : 'text-[#D97706]'
                  }`}
                >
                  {flutterwaveConfigured ? 'Ready' : 'Awaiting API Key'}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 text-xs text-[#525252] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#5B46F6] shrink-0 mt-0.5" />
              <span>
                Every deposit is verified server-side against Flutterwave before crediting your NGN balance. Duplicate credits are blocked automatically.
              </span>
            </div>
          </div>

          {/* Right Flutterwave payment form or active checkout card */}
          <div className="lg:col-span-7 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6">
            {!flutterwaveConfigured && (
              <div
                role="status"
                className="mb-5 p-3.5 border border-[#FCD34D] bg-[#FFFBEB] rounded-xl text-xs text-[#92400E] leading-relaxed"
              >
                Flutterwave live/test checkout requires <span className="font-mono font-semibold">FLW_SECRET_KEY</span> and <span className="font-mono font-semibold">FLW_SECRET_HASH</span> in <strong>Settings → Secrets</strong>. Add your keys there or switch to <strong>Manual Bank Transfer</strong>.
              </div>
            )}

            {error && (
              <div role="alert" className="mb-5 p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-lg text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            {activeFlwIntent ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0A0A0A]">
                      Checkout Ready
                    </h2>
                    <p className="text-xs text-[#525252] mt-0.5">
                      Reference: <span className="font-mono text-[#5B46F6]">{activeFlwIntent.txRef}</span>
                    </p>
                  </div>
                  <span className="font-mono text-lg font-bold text-[#0A0A0A] tabular-nums">
                    {formatNGN(activeFlwIntent.amount)}
                  </span>
                </div>

                <div className="border border-[#DDD6FE] bg-[#F5F3FF] rounded-xl p-4 space-y-2 text-xs text-[#4C1D95]">
                  <p className="font-medium">
                    1. Open Flutterwave checkout using the secure button below and complete payment.
                  </p>
                  <p>
                    2. Once done, you will be redirected back here automatically—or click <strong>Verify &amp; Credit Wallet</strong> below anytime.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  {isValidFlutterwaveHref(activeFlwIntent.paymentLink) && (
                    <a
                      href={activeFlwIntent.paymentLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 h-11 px-4 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors inline-flex items-center justify-center gap-2"
                    >
                      <span>Proceed to Flutterwave Checkout</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={verifyingRef === activeFlwIntent.txRef}
                    onClick={() => handleVerifyFlutterwave(activeFlwIntent.txRef)}
                    className="h-11 px-4 border border-[#5B46F6] bg-white text-[#5B46F6] text-xs font-semibold rounded-xl hover:bg-[#F5F3FF] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${verifyingRef === activeFlwIntent.txRef ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {verifyingRef === activeFlwIntent.txRef
                        ? 'Verifying...'
                        : 'Verify & Credit Wallet'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveFlwIntent(null)}
                  className="text-xs text-[#525252] hover:text-[#0A0A0A] underline cursor-pointer"
                >
                  Change amount or start a new deposit
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleInitFlutterwave} noValidate className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A0A0A]">
                    Instant Deposit via Flutterwave
                  </h2>
                  <p className="text-xs text-[#525252] mt-0.5">
                    Select or enter an amount in NGN to generate a secure Flutterwave payment link.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="flw-amount" className="block text-xs font-medium text-[#0A0A0A]">
                    Deposit Amount (NGN)
                  </label>
                  <input
                    id="flw-amount"
                    type="number"
                    min={500}
                    step="100"
                    required
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (error) setError(null);
                    }}
                    className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {PRESET_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setAmount(String(preset));
                        if (error) setError(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-mono border rounded-lg transition-colors cursor-pointer ${
                        Number(amount) === preset
                          ? 'border-[#5B46F6] bg-[#5B46F6] text-white'
                          : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#5B46F6] hover:text-[#5B46F6]'
                      }`}
                    >
                      {formatNGN(preset)}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Creating Flutterwave Checkout...' : 'Pay Instantly via Flutterwave'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Static Kuda Bank Details */}
          <div className="lg:col-span-5 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#40196D] text-white flex items-center justify-center">
                <Landmark className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#0A0A0A]">Manual Bank Transfer</h2>
                <p className="text-xs text-[#525252]">Use exact account details below</p>
              </div>
            </div>

            <div className="divide-y divide-[#E5E5E5] border-y border-[#E5E5E5]">
              <div className="py-3 flex items-center justify-between">
                <span className="text-xs text-[#525252]">Bank Name</span>
                <span className="text-sm font-semibold text-[#40196D]">{bankName}</span>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-xs text-[#525252]">Account Number</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold text-[#0A0A0A] tabular-nums">
                    {accountNumber}
                  </span>
                  <button
                    type="button"
                    aria-label="Copy account number"
                    onClick={() => copyText('acct', accountNumber)}
                    className="p-1.5 border border-[#E5E5E5] bg-white rounded hover:border-[#5B46F6] transition-colors cursor-pointer"
                  >
                    {copiedField === 'acct' ? (
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#525252]" />
                    )}
                  </button>
                </div>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-xs text-[#525252]">Account Name</span>
                <span className="text-xs sm:text-sm font-medium text-[#0A0A0A]">
                  {accountName}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#525252] leading-relaxed">
              Once your transfer is sent, enter the exact amount and click <strong>I have paid</strong>. Our admin team ({supportEmail}) is notified immediately for approval.
            </p>
          </div>

          {/* Form or Pending Verification Screen */}
          <div className="lg:col-span-7 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6">
            {pendingState ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="py-6 space-y-5"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-[#EEF2FF] text-[#5B46F6] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#0A0A0A]">
                      Pending Verification
                    </h2>
                    <p className="text-xs text-[#525252]">
                      Request ID: <span className="font-mono text-[#5B46F6]">{pendingState.id}</span>
                    </p>
                  </div>
                </div>

                <div className="border border-[#DDD6FE] bg-[#F5F3FF] rounded-xl p-4 space-y-2 text-xs overflow-hidden">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[#525252] shrink-0">Amount Reported</span>
                    <span className="font-mono font-bold text-[#0A0A0A] tabular-nums break-all text-right min-w-0">
                      {formatNGN(pendingState.amount)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[#525252] shrink-0">Transfer Reference</span>
                    <span className="font-mono text-[#0A0A0A] break-all text-right min-w-0">
                      {pendingState.senderReference}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between items-center gap-2 pt-1 border-t border-[#DDD6FE]">
                    <span className="text-[#525252] flex items-center gap-1.5 shrink-0">
                      <MailCheck className="w-3.5 h-3.5 text-[#5B46F6]" />
                      Admin Email Dispatched
                    </span>
                    <span className="font-mono text-[#5B46F6] break-all text-right min-w-0">
                      {supportEmail}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-[#525252] leading-relaxed">
                  Your wallet balance will update automatically as soon as an Admin verifies the deposit in {bankName} and clicks Approve.
                </p>

                <button
                  type="button"
                  onClick={() => setPendingState(null)}
                  className="px-4 py-2 border border-[#5B46F6] text-xs font-medium text-[#5B46F6] rounded-lg hover:bg-[#5B46F6] hover:text-white transition-colors cursor-pointer"
                >
                  Submit Another Transfer
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmitManualPayment} noValidate className="space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0A0A0A]">Confirm Your Transfer</h2>
                  <p className="text-xs text-[#525252] mt-0.5">
                    Report your {bankName} transfer to trigger verification.
                  </p>
                </div>

                {error && (
                  <div role="alert" className="p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-lg text-xs text-[#991B1B]">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="fund-amount" className="block text-xs font-medium text-[#0A0A0A]">
                      Amount Transferred (NGN)
                    </label>
                    <input
                      id="fund-amount"
                      type="number"
                      min={500}
                      step="100"
                      required
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        if (error) setError(null);
                      }}
                      className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="fund-ref" className="block text-xs font-medium text-[#0A0A0A]">
                      Sender Name or Bank Ref (Optional)
                    </label>
                    <input
                      id="fund-ref"
                      type="text"
                      value={senderRef}
                      onChange={(e) => setSenderRef(e.target.value)}
                      placeholder="e.g. NIP-9920182"
                      className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {PRESET_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setAmount(String(preset));
                        if (error) setError(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-mono border rounded-lg transition-colors cursor-pointer ${
                        Number(amount) === preset
                          ? 'border-[#5B46F6] bg-[#5B46F6] text-white'
                          : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#5B46F6] hover:text-[#5B46F6]'
                      }`}
                    >
                      {formatNGN(preset)}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting Verification...' : 'I have paid'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Flutterwave Checkout History, Manual Funding Requests & Transaction Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#EBEBEB] bg-white rounded-2xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          <div className="px-5 py-3.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0A0A0A]">Funding History</h3>
            <span className="text-xs font-mono text-[#737373] tabular-nums">
              {flutterwavePayments.length + fundingRequests.length} records
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-xs text-[#737373]">Loading funding history...</div>
          ) : flutterwavePayments.length === 0 && fundingRequests.length === 0 ? (
            <div className="p-6 text-xs text-[#737373]">No funding attempts submitted yet.</div>
          ) : (
            <div className="divide-y divide-[#E5E5E5]">
              {flutterwavePayments.map((flw) => (
                <div key={flw.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold text-[#0A0A0A] tabular-nums break-all">
                      {formatNGN(flw.amount)}{' '}
                      <span className="font-sans font-normal text-[#525252]">· Flutterwave</span>
                    </p>
                    <p className="text-[#737373] mt-0.5 font-mono truncate">
                      {flw.txRef} · {new Date(flw.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {flw.status === 'pending' && (
                      <button
                        type="button"
                        disabled={verifyingRef === flw.txRef}
                        onClick={() => handleVerifyFlutterwave(flw.txRef, flw.flwTransactionId)}
                        className="px-2 py-1 border border-[#5B46F6] text-[11px] font-semibold text-[#5B46F6] rounded hover:bg-[#5B46F6] hover:text-white transition-colors cursor-pointer"
                      >
                        {verifyingRef === flw.txRef ? 'Checking...' : 'Verify'}
                      </button>
                    )}
                    <span
                      className={`font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 rounded ${
                        flw.status === 'successful'
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : flw.status === 'failed'
                            ? 'bg-[#FEF2F2] text-[#DC2626]'
                            : 'bg-[#F5F3FF] text-[#5B46F6]'
                      }`}
                    >
                      {flw.status}
                    </span>
                  </div>
                </div>
              ))}
              {fundingRequests.map((req) => (
                <div key={req.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold text-[#0A0A0A] tabular-nums break-all">
                      {formatNGN(req.amount)}{' '}
                      <span className="font-sans font-normal text-[#525252]">· Bank Transfer</span>
                    </p>
                    <p className="text-[#737373] mt-0.5 break-words">
                      {req.senderReference} · {new Date(req.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 rounded shrink-0 ${
                      req.status === 'approved'
                        ? 'bg-[#ECFDF5] text-[#059669]'
                        : req.status === 'rejected'
                          ? 'bg-[#FEF2F2] text-[#DC2626]'
                          : 'bg-[#F5F3FF] text-[#5B46F6]'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-[#EBEBEB] bg-white rounded-2xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
          <div className="px-5 py-3.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0A0A0A]">Transaction Ledger</h3>
            <span className="text-xs font-mono text-[#737373] tabular-nums">
              {transactions.length} entries
            </span>
          </div>
          {loading ? (
            <div className="p-6 text-xs text-[#737373]">Loading ledger...</div>
          ) : transactions.length === 0 ? (
            <div className="p-6 text-xs text-[#737373]">No wallet transactions recorded yet.</div>
          ) : (
            <div className="divide-y divide-[#E5E5E5]">
              {transactions.map((tx) => (
                <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#0A0A0A] truncate">{tx.description}</p>
                    <p className="text-[#737373] mt-0.5 font-mono">
                      {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums break-all text-right max-w-[45%] shrink-0 ${
                      tx.type === 'credit' ? 'text-[#059669]' : 'text-[#0A0A0A]'
                    }`}
                  >
                    {tx.type === 'credit' ? '+' : '-'}{formatNGN(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
