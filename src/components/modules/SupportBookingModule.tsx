import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, CheckCircle2, Cpu, MonitorPlay, Video } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  formatNGN,
  getSupportTierPrice,
  SERVICE_PRICES,
  SUPPORT_BOOKING_TIERS,
  validateWalletBalance,
  type SupportBookingTier,
} from '../../lib/domain';
import { WATERMARK_TEXT } from '../../lib/watermark';
import type { ServiceOrder, ServicePricesConfig, SiteContentConfig } from '../../types/wealthtools';
import { TelegramBrandIcon, WhatsAppBrandIcon } from '../BrandIcons';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface SupportBookingModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  siteContent?: SiteContentConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

export const SupportBookingModule: React.FC<SupportBookingModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  siteContent,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const [selectedTier, setSelectedTier] = useState<SupportBookingTier>('standard_call');
  const [preferredChannel, setPreferredChannel] = useState<'whatsapp' | 'telegram'>('whatsapp');
  const [topic, setTopic] = useState('Live Studio Setup & Technical Onboarding');
  const [deviceSpecs, setDeviceSpecs] = useState('');
  const [bookings, setBookings] = useState<ServiceOrder[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedTierInfo = SUPPORT_BOOKING_TIERS.find((t) => t.tier === selectedTier)!;
  const selectedCost = getSupportTierPrice(selectedTier, servicePrices);

  const baseWhatsapp = (siteContent?.whatsappUrl || 'https://wa.me/2349036592361').trim();
  const waSeparator = baseWhatsapp.includes('?') ? '&' : '?';
  const whatsappUrl = `${baseWhatsapp}${waSeparator}text=${encodeURIComponent(
    `Hello Wealthtools Support, I am booking "${selectedTierInfo.title}" (${formatNGN(selectedCost)}). Topic: ${topic}`
  )}`;
  const whatsappDisplayNumber = baseWhatsapp.match(/wa\.me\/(\d+)/)?.[1]
    ? `+${baseWhatsapp.match(/wa\.me\/(\d+)/)?.[1]}`
    : '+2349036592361';
  const telegramUrl = (siteContent?.telegramUrl || 'https://t.me/wealthtoolssupport').trim();
  const telegramHandle = telegramUrl.split('t.me/')[1]?.replace(/\/.*$/, '') || 'wealthtoolssupport';
  const supportEmail = siteContent?.supportEmail || 'support@wealthtool.online';

  const loadBookings = async () => {
    try {
      const res = await api.orders.list();
      setBookings(res.orders.filter((o) => o.module === 'support'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const handleBookSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    if (!topic.trim()) {
      setError('Please provide your booking topic or workstation details.');
      return;
    }

    const check = validateWalletBalance(walletBalance, selectedCost);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createSupport({
        tier: selectedTier,
        topic,
        preferredChannel,
        deviceSpecs,
      });
      onBalanceChange(res.walletBalance);
      setSuccessMsg(
        `Booking ${res.order.id} confirmed for ${selectedTierInfo.title}. Use the direct WhatsApp or Telegram buttons below to start your session.`
      );
      await loadBookings();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            Video Call &amp; Software Installation Booking
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Select a live video call session or custom software installation tier, pay via your wallet, and launch real-time WhatsApp or Telegram support.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">Selected Tier</span>
          <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(selectedCost)}
          </span>
        </div>
      </div>

      {insufficientFunds && (
        <InsufficientFundsBanner
          requiredAmount={selectedCost}
          currentBalance={walletBalance}
          onFundWallet={onGoToFundWallet}
        />
      )}

      {error && !insufficientFunds && (
        <div role="alert" className="p-3.5 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Exact 3 Pricing Tiers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {SUPPORT_BOOKING_TIERS.map((item) => {
          const active = selectedTier === item.tier;
          const itemPrice = getSupportTierPrice(item.tier, servicePrices);
          return (
            <motion.button
              key={item.tier}
              type="button"
              whileHover={{ y: -2 }}
              transition={{ duration: 0.14 }}
              onClick={() => setSelectedTier(item.tier)}
              className={`p-5 border rounded-2xl text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer ${
                active
                  ? 'border-[#5B46F6] bg-[#5B46F6] text-white shadow-[0_8px_20px_rgba(91,70,246,0.22)]'
                  : 'border-[#E5E7EB] bg-white text-[#0A0A0A] hover:border-[#5B46F6]'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      active ? 'bg-white/15 text-white' : 'bg-[#F5F3FF] text-[#5B46F6]'
                    }`}
                  >
                    {item.category === 'video_call' ? (
                      <Video className="w-4 h-4" />
                    ) : (
                      <Cpu className="w-4 h-4" />
                    )}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums">
                    {formatNGN(itemPrice)}
                  </span>
                </div>
                <h2 className="font-display text-base font-bold leading-snug">{item.title}</h2>
                <p className={`text-xs leading-relaxed ${active ? 'text-white/85' : 'text-[#525252]'}`}>
                  {item.summary}
                </p>
              </div>
              <p
                className={`text-[11px] pt-3 border-t ${
                  active ? 'border-white/20 text-white/80' : 'border-[#F0F0F2] text-[#737373]'
                }`}
              >
                {item.deliverables}
              </p>
            </motion.button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Wallet Booking Form */}
        <form
          onSubmit={handleBookSession}
          className="lg:col-span-6 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[#0A0A0A]">Confirm &amp; Pay Booking</h2>
            <p className="text-xs text-[#6B7280]">
              Wallet balance validation is enforced automatically prior to session scheduling.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="support-topic" className="block text-xs font-medium text-[#0A0A0A]">
              Session Topic / Software Goals
            </label>
            <input
              id="support-topic"
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="support-channel" className="block text-xs font-medium text-[#0A0A0A]">
                Preferred Support Channel
              </label>
              <select
                id="support-channel"
                value={preferredChannel}
                onChange={(e) => setPreferredChannel(e.target.value as 'whatsapp' | 'telegram')}
                className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
              >
                <option value="whatsapp">WhatsApp Video / Chat</option>
                <option value="telegram">Telegram Screen-Share</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="support-specs" className="block text-xs font-medium text-[#0A0A0A]">
                PC / Mac Specs (For Installations)
              </label>
              <input
                id="support-specs"
                type="text"
                value={deviceSpecs}
                onChange={(e) => setDeviceSpecs(e.target.value)}
                placeholder="Windows 11 / RTX 4060 / 16GB RAM"
                className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing Wallet Payment...'
              : `Pay ${formatNGN(selectedCost)} & Confirm Booking`}
          </button>
        </form>

        {/* Direct True-Color WhatsApp / Telegram Support Cards + Swappable Video Demo Placeholder */}
        <div className="lg:col-span-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <motion.a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ y: -2 }}
              className="border border-[#25D366]/40 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#065F46] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <WhatsAppBrandIcon size={36} />
                <ArrowUpRight className="w-4 h-4 text-[#059669]" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-[#064E3B]">WhatsApp Support</h3>
                <p className="text-xs font-mono font-semibold text-[#065F46]">{whatsappDisplayNumber}</p>
                <p className="text-xs text-[#047857] leading-relaxed">
                  Direct video scheduling &amp; instant Anydesk installation handover.
                </p>
              </div>
              <span className="inline-flex items-center justify-center px-3 py-2 bg-[#25D366] text-white text-xs font-semibold rounded-lg">
                Chat on WhatsApp
              </span>
            </motion.a>

            <motion.a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ y: -2 }}
              className="border border-[#229ED9]/40 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1E3A8A] rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <TelegramBrandIcon size={36} />
                <ArrowUpRight className="w-4 h-4 text-[#0284C7]" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-[#1E3A8A]">Telegram Support</h3>
                <p className="text-xs text-[#1D4ED8] leading-relaxed">
                  High-speed file transfers &amp; private live installation walkthroughs.
                </p>
              </div>
              <span className="inline-flex items-center justify-center px-3 py-2 bg-[#229ED9] text-white text-xs font-semibold rounded-lg">
                Message @{telegramHandle}
              </span>
            </motion.a>
          </div>
          <div className="border border-[#E5E7EB] bg-white rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#525252] font-medium">Direct Email Desk</span>
            <a
              href={`mailto:${supportEmail}`}
              className="font-mono font-semibold text-[#5B46F6] hover:underline"
            >
              {supportEmail}
            </a>
          </div>

          {/* Standard Swappable AI Demo Video Placeholder */}
          <div
            data-placeholder="true"
            data-watermarked="true"
            className="relative overflow-hidden border border-dashed border-[#DDD6FE] bg-[#F8F7FF] rounded-2xl p-5 flex items-center gap-4"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-end pr-6 overflow-hidden"
            >
              <span className="font-display text-2xl sm:text-3xl font-black tracking-widest text-[#2563EB]/20 -rotate-12 whitespace-nowrap">
                {WATERMARK_TEXT}
              </span>
            </div>
            <div className="relative z-10 w-16 h-12 rounded-xl bg-[#EEF2FF] text-[#5B46F6] flex items-center justify-center shrink-0">
              <MonitorPlay className="w-6 h-6" />
            </div>
            <div className="relative z-10 min-w-0">
              <p className="text-xs font-semibold text-[#0A0A0A]">
                Software Walkthrough Video Placeholder
              </p>
              <p className="text-[11px] text-[#6B7280] mt-0.5">
                Standard media container — full installation &amp; walkthrough assets unlock after wallet booking.
              </p>
            </div>
          </div>

          {bookings.length > 0 && (
            <div className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAFAFC] border-b border-[#E5E7EB] text-xs font-semibold text-[#0A0A0A]">
                Recent Support Bookings ({bookings.length})
              </div>
              <div className="divide-y divide-[#E5E7EB]">
                {bookings.slice(0, 3).map((b) => (
                  <div key={b.id} className="px-4 py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[#0A0A0A]">{b.serviceName}</p>
                      <p className="font-mono text-[11px] text-[#6B7280]">{b.id}</p>
                    </div>
                    <span className="font-mono font-bold text-[#5B46F6]">{formatNGN(b.amountPaid)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
