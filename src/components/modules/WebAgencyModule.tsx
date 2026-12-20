import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Code2 } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  formatNGN,
  getWebAgencyPrice,
  SERVICE_PRICES,
  validateWalletBalance,
  type WebAgencyTier,
} from '../../lib/domain';
import type { ServicePricesConfig } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface WebAgencyModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

const PACKAGES: Array<{
  tier: WebAgencyTier;
  title: string;
  summary: string;
  deliverables: string;
}> = [
  {
    tier: 'ecommerce',
    title: 'E-commerce Storefront',
    summary: 'Full storefront, catalog management, cart & checkout architecture.',
    deliverables: 'Admin CMS · Order Ledger · Responsive Storefront',
  },
  {
    tier: 'corporate',
    title: 'Business / Corporate Site',
    summary: 'High-trust company presence with lead capture and service showcase.',
    deliverables: 'Brand Architecture · Lead Forms · SEO Setup',
  },
  {
    tier: 'logistics',
    title: 'Logistics / Tracking Site',
    summary: 'Dedicated freight & waybill portal with live map and checkpoints.',
    deliverables: 'Waybill Engine · Admin Checkpoints · Public Tracker',
  },
  {
    tier: 'custom',
    title: 'Custom / Other Web App',
    summary: 'Bespoke SaaS portal, internal operations dashboard, or API integration.',
    deliverables: 'Custom Architecture · Role Auth · Dedicated Support',
  },
];

export const WebAgencyModule: React.FC<WebAgencyModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const [selectedTier, setSelectedTier] = useState<WebAgencyTier>('ecommerce');
  const [businessName, setBusinessName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [timeline, setTimeline] = useState('2-3 Weeks');
  const [projectBrief, setProjectBrief] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedCost = getWebAgencyPrice(selectedTier, servicePrices);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    const check = validateWalletBalance(walletBalance, selectedCost);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createWebAgency({
        tier: selectedTier,
        businessName,
        projectBrief,
        timeline,
        contactPhone,
      });
      onBalanceChange(res.walletBalance);
      setBusinessName('');
      setContactPhone('');
      setProjectBrief('');
      setSuccessMsg(
        `Agency application ${res.order.id} booked. Our engineering lead will reach out with your kickoff schedule.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to submit agency booking.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            Web Development Agency Application
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Commission a production website or web platform directly from your Wealthtools wallet.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">Package Cost</span>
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
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46]">
          {successMsg}
        </div>
      )}

      {/* 4 Pricing Tiers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PACKAGES.map((pkg) => {
          const price = getWebAgencyPrice(pkg.tier, servicePrices);
          const active = selectedTier === pkg.tier;
          return (
            <motion.button
              key={pkg.tier}
              type="button"
              whileHover={{ y: -2 }}
              transition={{ duration: 0.15 }}
              onClick={() => setSelectedTier(pkg.tier)}
              className={`p-5 border rounded-2xl text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer ${
                active
                  ? 'border-[#5B46F6] bg-[#5B46F6] text-white shadow-[0_8px_20px_rgba(91,70,246,0.22)]'
                  : 'border-[#E5E7EB] bg-white text-[#0A0A0A] hover:border-[#5B46F6]'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Code2 className={`w-4 h-4 ${active ? 'text-white' : 'text-[#5B46F6]'}`} />
                  <span className="font-mono text-xs font-bold tabular-nums">
                    {formatNGN(price)}
                  </span>
                </div>
                <h2 className="font-display text-base font-bold">{pkg.title}</h2>
                <p className={`text-xs leading-relaxed ${active ? 'text-white/85' : 'text-[#525252]'}`}>
                  {pkg.summary}
                </p>
              </div>
              <p className={`text-[11px] pt-3 border-t ${active ? 'border-white/20 text-white/80' : 'border-[#F0F0F2] text-[#737373]'}`}>
                {pkg.deliverables}
              </p>
            </motion.button>
          );
        })}
      </div>

      {/* Lead Generation & Booking Form */}
      <form
        onSubmit={handleSubmit}
        className="border border-[#E5E7EB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5 max-w-3xl"
      >
        <h2 className="font-display text-lg font-bold text-[#0A0A0A]">Project Booking Brief</h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="agency-biz" className="block text-xs font-medium text-[#0A0A0A]">
              Business / Brand Name
            </label>
            <input
              id="agency-biz"
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Vanguard Logistics"
              className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="agency-phone" className="block text-xs font-medium text-[#0A0A0A]">
              WhatsApp / Contact Number
            </label>
            <input
              id="agency-phone"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+234 800 000 0000"
              className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="agency-timeline" className="block text-xs font-medium text-[#0A0A0A]">
              Target Launch Window
            </label>
            <select
              id="agency-timeline"
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
            >
              <option value="1-2 Weeks">1–2 Weeks (Express)</option>
              <option value="2-3 Weeks">2–3 Weeks (Standard)</option>
              <option value="1 Month+">1 Month+ (Enterprise)</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="agency-brief" className="block text-xs font-medium text-[#0A0A0A]">
            Scope, Reference Sites &amp; Required Integrations
          </label>
          <textarea
            id="agency-brief"
            rows={4}
            required
            value={projectBrief}
            onChange={(e) => setProjectBrief(e.target.value)}
            placeholder="Describe core pages, payment or tracking features, domain status, and design direction..."
            className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="px-6 h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
        >
          {submitting
            ? 'Confirming Wallet Payment...'
            : `Book Project (${formatNGN(selectedCost)})`}
        </button>
      </form>
    </div>
  );
};
