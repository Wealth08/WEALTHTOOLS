import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  Globe,
  Info,
  Layers,
  Link2,
  MessageSquare,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Share2,
  TrendingUp,
  Video,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  BOOST_PLATFORMS,
  calculateBoostOrderCost,
  filterBoostServices,
  getBoostCategories,
  getBoostQuantityBounds,
  getBoostTier,
  getEffectiveBoostRate,
  requiresCustomCommentsInput,
} from '../../lib/boost';
import { formatNGN, SERVICE_PRICES, validateWalletBalance } from '../../lib/domain';
import type {
  BoostPlatform,
  BoostServiceItem,
  BoostTier,
  ServiceOrder,
  ServicePricesConfig,
} from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface BoostAccountModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  siteName?: string;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
  onOrderCompleted?: () => void;
}

const TIER_META: Record<
  BoostTier,
  { label: string; dotClass: string; badgeClass: string; summary: string }
> = {
  basic: {
    label: 'Basic',
    dotClass: 'bg-[#F59E0B]',
    badgeClass: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    summary:
      'Budget-friendly fast-start services. May have higher drop rates or no refill guarantee. Ideal for quick volume tests.',
  },
  medium: {
    label: 'Medium',
    dotClass: 'bg-[#10B981]',
    badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    summary:
      'Balanced quality & retention. Includes 30–60 day refill windows on supported lines with steady natural-looking delivery.',
  },
  elite: {
    label: 'Elite',
    dotClass: 'bg-[#2563EB]',
    badgeClass: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    summary:
      'Top-tier verified, targeted, and lifetime-refill services designed for flagship profiles and high-trust campaigns.',
  },
};

function renderPlatformIcon(id: BoostPlatform, active: boolean) {
  const cls = active ? 'text-white' : '';
  switch (id) {
    case 'all':
      return <Layers className={`w-4 h-4 ${cls || 'text-[#5B46F6]'}`} />;
    case 'facebook':
      return (
        <span className={`font-display text-sm font-black leading-none ${cls || 'text-[#1877F2]'}`}>
          f
        </span>
      );
    case 'instagram':
      return <Camera className={`w-4 h-4 ${cls || 'text-[#E1306C]'}`} />;
    case 'whatsapp':
      return <MessageSquare className={`w-4 h-4 ${cls || 'text-[#16A34A]'}`} />;
    case 'tiktok':
      return <TrendingUp className={`w-4 h-4 ${cls || 'text-[#0A0A0A]'}`} />;
    case 'spotify':
      return <Share2 className={`w-4 h-4 ${cls || 'text-[#1DB954]'}`} />;
    case 'youtube':
      return <Video className={`w-4 h-4 ${cls || 'text-[#DC2626]'}`} />;
    case 'telegram':
      return <Send className={`w-4 h-4 ${cls || 'text-[#0284C7]'}`} />;
    case 'twitter':
      return (
        <span className={`font-display text-sm font-black leading-none ${cls || 'text-[#0F172A]'}`}>
          𝕏
        </span>
      );
    case 'linkedin':
      return (
        <span className={`font-display text-xs font-black leading-none ${cls || 'text-[#0A66C2]'}`}>
          in
        </span>
      );
    default:
      return <ChevronDown className={`w-4 h-4 ${cls || 'text-[#6B7280]'}`} />;
  }
}

export const BoostAccountModule: React.FC<BoostAccountModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  siteName = 'Wealthtools',
  onBalanceChange,
  onGoToFundWallet,
  onOrderCompleted,
}) => {
  const [catalog, setCatalog] = useState<BoostServiceItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [platform, setPlatform] = useState<BoostPlatform>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [link, setLink] = useState('');
  const [quantityInput, setQuantityInput] = useState('1000');
  const [comments, setComments] = useState('');
  const [showTierModal, setShowTierModal] = useState(false);

  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [catRes, ordRes] = await Promise.all([
        api.catalog.getBoostServices(),
        api.orders.list(),
      ]);
      setCatalog(catRes.services);
      setOrders(ordRes.orders.filter((o) => o.module === 'boost_account'));
    } catch {
      // Fallback static fetch if needed
      try {
        const resp = await fetch('/data/boost-services.json');
        if (resp.ok) {
          const data = (await resp.json()) as BoostServiceItem[];
          setCatalog(data);
        }
      } catch {
        // ignore
      }
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredServices = useMemo(
    () => filterBoostServices(catalog, platform, searchQuery),
    [catalog, platform, searchQuery]
  );

  const categories = useMemo(
    () => getBoostCategories(filteredServices),
    [filteredServices]
  );

  // Keep selected category in sync when platform or search changes
  useEffect(() => {
    if (categories.length === 0) {
      setSelectedCategory('');
      return;
    }
    if (!selectedCategory || !categories.includes(selectedCategory)) {
      const preferred =
        platform === 'all' && !searchQuery && categories.includes('Facebook Page Likes')
          ? 'Facebook Page Likes'
          : categories[0];
      setSelectedCategory(preferred);
    }
  }, [categories, selectedCategory, platform, searchQuery]);

  const categoryServices = useMemo(
    () => filteredServices.filter((s) => s.category === selectedCategory),
    [filteredServices, selectedCategory]
  );

  // Keep selected service synced cleanly within active category
  useEffect(() => {
    if (categoryServices.length === 0) {
      setSelectedServiceId('');
      return;
    }
    if (!categoryServices.some((s) => String(s.service) === selectedServiceId)) {
      const first = categoryServices[0];
      setSelectedServiceId(String(first.service));
      const bounds = getBoostQuantityBounds(first);
      setQuantityInput(String(bounds.defaultQuantity));
    }
  }, [categoryServices, selectedServiceId]);

  const selectedService = useMemo(
    () => categoryServices.find((s) => String(s.service) === selectedServiceId) || null,
    [categoryServices, selectedServiceId]
  );

  const bounds = useMemo(
    () =>
      selectedService
        ? getBoostQuantityBounds(selectedService)
        : { isPackage: false, min: 100, max: 10000, defaultQuantity: 1000 },
    [selectedService]
  );

  const parsedQty = useMemo(() => {
    const num = Math.floor(Number(quantityInput) || 0);
    return bounds.isPackage ? 1 : Math.max(0, num);
  }, [quantityInput, bounds.isPackage]);

  const effectiveRate = useMemo(
    () => (selectedService ? getEffectiveBoostRate(selectedService, servicePrices) : 0),
    [selectedService, servicePrices]
  );

  const totalCost = useMemo(() => {
    if (!selectedService || parsedQty <= 0) return 0;
    return calculateBoostOrderCost(selectedService, parsedQty, servicePrices);
  }, [selectedService, parsedQty, servicePrices]);

  const selectedTier: BoostTier | null = useMemo(
    () => (selectedService ? getBoostTier(selectedService) : null),
    [selectedService]
  );

  const handleServiceChange = (idStr: string) => {
    if (!idStr) {
      setSelectedServiceId('');
      return;
    }
    setSelectedServiceId(idStr);
    const svc = categoryServices.find((s) => String(s.service) === idStr);
    if (svc) {
      const nextBounds = getBoostQuantityBounds(svc);
      setQuantityInput(String(nextBounds.defaultQuantity));
    }
  };

  const handleRefreshOrderStatus = async (orderId: string) => {
    setSyncingOrderId(orderId);
    setError(null);
    try {
      const res = await api.orders.refreshBoostStatus(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      onBalanceChange(res.walletBalance);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to refresh order status.');
    } finally {
      setSyncingOrderId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setSyncingOrderId(orderId);
    setError(null);
    try {
      const res = await api.orders.cancelBoostOrder(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      setSuccessMsg(`Cancellation requested for boost order ${orderId}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to request cancellation.');
    } finally {
      setSyncingOrderId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(null);

    if (!selectedService) {
      setError('Please choose a boost service from the list.');
      return;
    }
    if (!link.trim()) {
      setError('Please paste the link to the social media profile, page, or post.');
      return;
    }
    if (parsedQty < bounds.min || parsedQty > bounds.max) {
      setError(
        `Quantity must be between ${bounds.min.toLocaleString()} and ${bounds.max.toLocaleString()}.`
      );
      return;
    }
    if (requiresCustomCommentsInput(selectedService) && !comments.trim()) {
      setError('This service requires custom comments or target usernames (one per line).');
      return;
    }

    const check = validateWalletBalance(walletBalance, totalCost);
    if (!check.ok) {
      setInsufficientFunds(totalCost);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createBoost({
        serviceId: selectedService.service,
        link: link.trim(),
        quantity: parsedQty,
        comments: comments.trim() || undefined,
      });
      onBalanceChange(res.walletBalance);
      setLink('');
      setComments('');
      setSuccessMsg(
        `Boost order ${res.order.id} submitted! ${formatNGN(res.order.amountPaid)} deducted for "${selectedService.name}".`
      );
      await loadData();
      onOrderCompleted?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(totalCost);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to submit boost order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A] flex items-center gap-2.5">
            <Rocket className="w-6 h-6 text-[#5B46F6]" />
            <span>Boost Account</span>
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Automated social media growth across Facebook, Instagram, TikTok, YouTube, X, Telegram, Spotify, WhatsApp &amp; {catalog.length.toLocaleString()} live services.
          </p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <span className="block text-xs text-[#737373]">Live Catalog</span>
          <span className="font-mono text-sm font-bold text-[#5B46F6] tabular-nums whitespace-nowrap">
            {catalog.length.toLocaleString()} Services · {getBoostCategories(catalog).length} Categories
          </span>
        </div>
      </div>

      {insufficientFunds !== null && (
        <InsufficientFundsBanner
          requiredAmount={insufficientFunds}
          currentBalance={walletBalance}
          onFundWallet={onGoToFundWallet}
        />
      )}

      {error && insufficientFunds === null && (
        <div role="alert" className="p-3.5 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46]">
          {successMsg}
        </div>
      )}

      {/* Two-column layout matching uploaded screenshots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* LEFT COLUMN: Boost Order Builder */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#0A0A0A] flex items-center gap-2">
              <Rocket className="w-4 h-4 text-[#5B46F6]" />
              <span>Boost Account</span>
            </h2>
            {selectedTier && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${TIER_META[selectedTier].badgeClass}`}
              >
                <span className={`w-2 h-2 rounded-full ${TIER_META[selectedTier].dotClass}`} />
                <span>{TIER_META[selectedTier].label} Tier</span>
              </span>
            )}
          </div>

          {/* 11-Platform Selector Grid */}
          <div
            role="group"
            aria-label="Social media platform filter"
            className="grid grid-cols-3 sm:grid-cols-6 gap-2"
          >
            {BOOST_PLATFORMS.map((p) => {
              const active = platform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatform(p.id)}
                  className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#5B46F6] border-[#5B46F6] text-white shadow-[0_6px_16px_rgba(91,70,246,0.28)]'
                      : 'bg-[#FAFAFC] border-[#E5E7EB] text-[#374151] hover:border-[#5B46F6] hover:text-[#5B46F6]'
                  }`}
                >
                  {renderPlatformIcon(p.id, active)}
                  <span className="truncate max-w-full">{p.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search Services Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
            <input
              type="text"
              aria-label="Search services"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search services..."
              className="w-full h-11 pl-10 pr-9 border border-[#E5E7EB] rounded-xl text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear service search"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-3 text-[#9CA3AF] hover:text-[#0A0A0A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Category Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="boost-category" className="block text-xs font-semibold text-[#0A0A0A]">
              Category ({categories.length})
            </label>
            <select
              id="boost-category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              disabled={loadingCatalog || categories.length === 0}
              className="w-full h-11 px-3 border border-[#E5E7EB] rounded-xl text-sm bg-white text-[#0A0A0A] focus:outline-none focus:border-[#5B46F6]"
            >
              {categories.length === 0 ? (
                <option value="">
                  {loadingCatalog ? 'Loading categories...' : 'No matching categories'}
                </option>
              ) : (
                categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Service Dropdown */}
          <div className="space-y-1.5">
            <label htmlFor="boost-service" className="block text-xs font-semibold text-[#0A0A0A]">
              Service ({categoryServices.length})
            </label>
            <select
              id="boost-service"
              value={selectedServiceId}
              onChange={(e) => handleServiceChange(e.target.value)}
              disabled={loadingCatalog || categoryServices.length === 0}
              className="w-full h-11 px-3 border border-[#E5E7EB] rounded-xl text-sm bg-white text-[#0A0A0A] focus:outline-none focus:border-[#5B46F6]"
            >
              {categoryServices.length === 0 ? (
                <option value="">Choose a service...</option>
              ) : (
                categoryServices.map((svc) => {
                  const rate = getEffectiveBoostRate(svc, servicePrices);
                  const unit = svc.max <= 1 ? 'pack' : '1k';
                  return (
                    <option key={String(svc.service)} value={String(svc.service)}>
                      #{svc.service} — {svc.name} ({formatNGN(rate)} / {unit})
                    </option>
                  );
                })
              )}
            </select>
          </div>

          {/* Service Color Categorization Strip */}
          <div className="border border-[#E5E7EB] bg-[#FAFAFC] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-[#525252]">
                {siteName} Service Color Categorization
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#0A0A0A]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" />
                  <span>Basic</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" />
                  <span>Medium</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                  <span>Elite</span>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTierModal((v) => !v)}
              className="text-xs font-bold text-[#5B46F6] hover:underline uppercase tracking-wide cursor-pointer"
            >
              {showTierModal ? 'Hide Details' : 'See Details'}
            </button>
          </div>

          {showTierModal && (
            <div className="border border-[#DDD6FE] bg-[#F8F7FF] rounded-xl p-4 space-y-2.5 text-xs">
              {(['basic', 'medium', 'elite'] as BoostTier[]).map((t) => (
                <div key={t} className="flex items-start gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${TIER_META[t].dotClass}`} />
                  <div>
                    <p className="font-bold text-[#0A0A0A]">{TIER_META[t].label}</p>
                    <p className="text-[#525252] leading-relaxed">{TIER_META[t].summary}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Specs Card: Min / Max / Rate */}
          {selectedService && (
            <div
              data-testid="boost-specs-card"
              className="border border-[#C7D2FE] bg-[#F5F3FF]/70 rounded-xl p-4 space-y-1.5 text-xs"
            >
              <p className="font-semibold text-[#0A0A0A] break-words pb-1 border-b border-[#E5E7EB]">
                {selectedService.name}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono">
                <p>
                  <span className="font-bold text-[#5B46F6]">Min:</span>{' '}
                  <span className="text-[#0A0A0A]">{bounds.min.toLocaleString()}</span>
                </p>
                <p>
                  <span className="font-bold text-[#5B46F6]">Max:</span>{' '}
                  <span className="text-[#0A0A0A]">{bounds.max.toLocaleString()}</span>
                </p>
                <p>
                  <span className="font-bold text-[#5B46F6]">Rate:</span>{' '}
                  <span className="text-[#0A0A0A]">
                    {formatNGN(effectiveRate)} {bounds.isPackage ? 'per package' : 'per 1000'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-[#525252]">
                <span>Type: {selectedService.type}</span>
                <span>·</span>
                <span>Refill: {selectedService.refill ? 'Supported' : 'No Refill'}</span>
                <span>·</span>
                <span>Cancel: {selectedService.cancel ? 'Available' : 'Locked Once Started'}</span>
              </div>
            </div>
          )}

          {/* Link Input */}
          <div className="space-y-1.5">
            <label htmlFor="boost-link" className="block text-xs font-semibold text-[#0A0A0A]">
              Link
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
              <input
                id="boost-link"
                type="text"
                required
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="Paste your link here"
                className="w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-xl text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
          </div>

          {/* Quantity Input */}
          <div className="space-y-1.5">
            <label htmlFor="boost-qty" className="block text-xs font-semibold text-[#0A0A0A]">
              Quantity {bounds.isPackage ? '(Fixed 1 Package)' : ''}
            </label>
            <div className="relative">
              <Calculator className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3.5" />
              <input
                id="boost-qty"
                type="number"
                min={bounds.min}
                max={bounds.max}
                readOnly={bounds.isPackage}
                required
                value={bounds.isPackage ? '1' : quantityInput}
                onChange={(e) => setQuantityInput(e.target.value)}
                className={`w-full h-11 pl-10 pr-3 border border-[#E5E7EB] rounded-xl text-sm font-mono focus:outline-none focus:border-[#5B46F6] ${
                  bounds.isPackage ? 'bg-[#F9FAFB] text-[#6B7280]' : 'bg-white'
                }`}
              />
            </div>
          </div>

          {/* Conditional Custom Comments / Usernames */}
          {selectedService && requiresCustomCommentsInput(selectedService) && (
            <div className="space-y-1.5">
              <label htmlFor="boost-comments" className="block text-xs font-semibold text-[#0A0A0A]">
                Custom Comments / List (1 per line)
              </label>
              <textarea
                id="boost-comments"
                rows={3}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Enter each custom comment or username on a new line..."
                className="w-full p-3 border border-[#E5E7EB] rounded-xl text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
          )}

          {/* Total Cost Strip */}
          <div className="flex items-center justify-between px-4 py-3.5 bg-[#FAFAFC] border border-[#E5E7EB] rounded-xl">
            <span className="text-sm font-medium text-[#525252]">Total Cost</span>
            <span
              data-testid="boost-total-cost"
              className="font-mono text-lg font-bold text-[#0A0A0A] tabular-nums"
            >
              {formatNGN(totalCost)}
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedService}
            className="w-full h-12 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-sm font-semibold rounded-xl shadow-[0_8px_20px_rgba(91,70,246,0.28)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Submitting Boost Order...' : 'Submit Order'}
          </button>
        </form>

        {/* RIGHT COLUMN: Info Guide + Important Notes + Order History */}
        <div className="lg:col-span-5 space-y-5">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
              Boost Your <span className="text-[#5B46F6]">Social Media</span>
            </h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Select a service, enter your link, and watch your account grow. Our automated system processes orders instantly.
            </p>
          </div>

          <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0A0A]">
              <Info className="w-4 h-4 text-[#5B46F6] shrink-0" />
              <span>Important Information</span>
            </div>
            <ul className="space-y-2.5 text-xs text-[#525252] leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5B46F6] mt-1.5 shrink-0" />
                <span>
                  Make sure your account is set to <strong className="text-[#0A0A0A]">Public</strong> before ordering.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5B46F6] mt-1.5 shrink-0" />
                <span>
                  Do not place two orders for the same link at the same time. Wait for the first one to complete.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5B46F6] mt-1.5 shrink-0" />
                <span>
                  If you enter a wrong link, we cannot refund or cancel the order. Please{' '}
                  <strong className="text-[#0A0A0A]">double check!</strong>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5B46F6] mt-1.5 shrink-0" />
                <span>
                  Please check the <strong className="text-[#0A0A0A]">Service Color Categorization</strong> section to understand the quality tier of your selected service before purchasing.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#5B46F6] mt-1.5 shrink-0" />
                <span>
                  For <strong className="text-[#0A0A0A]">Views</strong> boosting, please enter the{' '}
                  <strong className="text-[#0A0A0A]">Video Link</strong>, not your profile link.
                </span>
              </li>
            </ul>
          </div>

          <div className="border border-[#FDE68A] bg-[#FFFBEB] rounded-2xl p-4 flex items-start gap-2.5 text-xs text-[#92400E]">
            <AlertCircle className="w-4 h-4 text-[#D97706] mt-0.5 shrink-0" />
            <p className="leading-relaxed">
              <strong>Note:</strong> Drip-feed is currently disabled for maintenance. Standard delivery is working normally.
            </p>
          </div>

          {/* Boost Order History */}
          <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0A0A0A]">Recent Boost Orders</h3>
              <span className="font-mono text-xs text-[#5B46F6] font-semibold tabular-nums">
                {orders.length} orders
              </span>
            </div>
            {orders.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <Globe className="w-5 h-5 text-[#5B46F6] mx-auto" />
                <p className="text-xs text-[#6B7280]">No boost orders placed yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0F0F2]">
                {orders.slice(0, 6).map((ord) => {
                  const payload = (ord.inputPayload || {}) as Record<string, unknown>;
                  const providerOrderId = payload.providerOrderId ? String(payload.providerOrderId) : '';
                  const providerStatus = payload.providerStatus ? String(payload.providerStatus) : '';
                  const remains = payload.remains !== undefined ? String(payload.remains) : null;
                  const canCancel =
                    Boolean(providerOrderId) &&
                    Boolean(payload.cancelEligible) &&
                    (ord.status === 'pending' || ord.status === 'in_progress');
                  return (
                    <div key={ord.id} className="p-4 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-semibold text-[#0A0A0A] break-words">
                          {ord.serviceName}
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase shrink-0 ${
                            ord.status === 'cancelled'
                              ? 'bg-[#FEF2F2] text-[#DC2626]'
                              : ord.status === 'completed'
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : 'bg-[#F5F3FF] text-[#5B46F6]'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{providerStatus || ord.status}</span>
                        </span>
                      </div>
                      <p className="text-[#525252] truncate font-mono">
                        Link: {String(payload.link || '')}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6B7280] pt-1">
                        <span>
                          Qty: {Number(payload.quantity || 1).toLocaleString()}
                          {providerOrderId ? ` · Ref #${providerOrderId}` : ''}
                          {remains !== null ? ` · Remains: ${remains}` : ''}
                        </span>
                        <span className="font-mono font-semibold text-[#0A0A0A]">
                          {formatNGN(ord.amountPaid)}
                        </span>
                      </div>
                      {providerOrderId && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleRefreshOrderStatus(ord.id)}
                            disabled={syncingOrderId === ord.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E7EB] hover:border-[#5B46F6] rounded-lg text-[11px] font-semibold text-[#0A0A0A] hover:text-[#5B46F6] cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${syncingOrderId === ord.id ? 'animate-spin' : ''}`}
                            />
                            <span>Check Status</span>
                          </button>
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => handleCancelOrder(ord.id)}
                              disabled={syncingOrderId === ord.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#FCA5A5] hover:bg-[#FEF2F2] rounded-lg text-[11px] font-semibold text-[#DC2626] cursor-pointer disabled:opacity-50"
                            >
                              <span>Cancel</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
