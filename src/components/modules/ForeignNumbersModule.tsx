import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  calculateForeignNumberPrice,
  canCheckForeignNumberSms,
  filterForeignCountries,
  filterForeignServices,
  FOREIGN_NUMBER_COUNTRIES,
  FOREIGN_NUMBER_SERVICES,
  formatCountdownMs,
  formatNGN,
  getForeignNumberExpiresAtMs,
  isForeignNumberExpired,
  validateWalletBalance,
} from '../../lib/domain';
import type { ForeignNumberCountry, ForeignNumberService, ServiceOrder } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface ForeignNumbersModuleProps {
  walletBalance: number;
  countries?: ForeignNumberCountry[];
  services?: ForeignNumberService[];
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

export const ForeignNumbersModule: React.FC<ForeignNumbersModuleProps> = ({
  walletBalance,
  countries,
  services,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const countryList = countries?.length ? countries : FOREIGN_NUMBER_COUNTRIES;
  const serviceList = services?.length ? services : FOREIGN_NUMBER_SERVICES;

  const defaultServiceId = useMemo(
    () =>
      serviceList.find((s) => s.id === '1012')?.id ||
      serviceList.find((s) => s.name.toLowerCase().includes('whatsapp'))?.id ||
      serviceList[0]?.id ||
      '1012',
    [serviceList]
  );

  const [countryCode, setCountryCode] = useState<string>('US');
  const [countrySearch, setCountrySearch] = useState<string>('');
  const [serviceId, setServiceId] = useState<string>(() => defaultServiceId);
  const [serviceSearch, setServiceSearch] = useState<string>('');
  const [serviceFilterMode, setServiceFilterMode] = useState<'all' | 'priced'>('all');
  const [visibleServiceLimit, setVisibleServiceLimit] = useState<number>(120);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [latestPurchasedId, setLatestPurchasedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (countryList.length > 0 && !countryList.some((c) => c.code === countryCode)) {
      setCountryCode(countryList[0].code);
    }
  }, [countryList, countryCode]);

  useEffect(() => {
    if (serviceList.length > 0 && !serviceList.some((s) => s.id === serviceId)) {
      setServiceId(defaultServiceId);
    }
  }, [serviceList, serviceId, defaultServiceId]);

  const filteredCountries = useMemo(
    () => filterForeignCountries(countrySearch, countryList),
    [countrySearch, countryList]
  );

  const pricedServicesCount = useMemo(
    () => serviceList.filter((s) => s.surcharge > 0).length,
    [serviceList]
  );

  const filteredServices = useMemo(() => {
    const base =
      serviceFilterMode === 'priced'
        ? serviceList.filter((s) => s.surcharge > 0)
        : serviceList;
    return filterForeignServices(serviceSearch, base);
  }, [serviceSearch, serviceList, serviceFilterMode]);

  const visibleServices = useMemo(
    () =>
      serviceSearch.trim()
        ? filteredServices.slice(0, 200)
        : filteredServices.slice(0, visibleServiceLimit),
    [filteredServices, serviceSearch, visibleServiceLimit]
  );

  const selectedCountry =
    countryList.find((c) => c.code === countryCode) || countryList[0];
  const selectedService =
    serviceList.find((s) => s.id === serviceId) || serviceList[0];

  const calculatedPrice = calculateForeignNumberPrice(
    selectedCountry.code,
    selectedService.id,
    countryList,
    serviceList
  );

  const loadOrders = async () => {
    try {
      const res = await api.orders.list();
      setOrders(res.orders.filter((o) => o.module === 'foreign_numbers'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  // Tick every second while any unconsumed number has not expired yet
  useEffect(() => {
    const hasPendingActive = orders.some((ord) => {
      const payload = (ord.inputPayload || {}) as Record<string, unknown>;
      return canCheckForeignNumberSms(
        {
          createdAt: ord.createdAt,
          expiresAt: typeof payload.expiresAt === 'string' ? payload.expiresAt : null,
          smsCode: typeof payload.smsCode === 'string' ? payload.smsCode : null,
          codeConsumed: Boolean(payload.codeConsumed),
        },
        Date.now()
      );
    });
    if (!hasPendingActive) return;

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [orders]);

  const handlePurchaseNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    const check = validateWalletBalance(walletBalance, calculatedPrice);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createForeignNumber({
        countryCode: selectedCountry.code,
        serviceId: selectedService.id,
        mode: 'one_time',
      });
      onBalanceChange(res.walletBalance);
      setLatestPurchasedId(res.order.id);
      setOrders((prev) => [res.order, ...prev.filter((o) => o.id !== res.order.id)]);
      setNowMs(Date.now());
      const assignedPhone = String(res.order.inputPayload?.phoneNumber || '');
      setSuccessMsg(
        `Number ${assignedPhone} is ready for ${selectedCountry.name} (${selectedService.name}). Verification code expires in 5 minutes and only 1 code can be issued.`
      );
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to allocate foreign number.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckSms = async (orderId: string) => {
    setCheckingId(orderId);
    setError(null);
    try {
      await api.orders.checkForeignNumberSms(orderId);
      await loadOrders();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to check SMS inbox.');
    } finally {
      setCheckingId(null);
    }
  };

  const handleCopyNumber = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const spotlightOrder = useMemo(
    () => orders.find((o) => o.id === latestPurchasedId) || null,
    [orders, latestPurchasedId]
  );

  const getOrderTimerInfo = (ord: ServiceOrder) => {
    const payload = (ord.inputPayload || {}) as Record<string, unknown>;
    const smsCode = typeof payload.smsCode === 'string' && payload.smsCode ? payload.smsCode : null;
    const smsMsg = typeof payload.smsMessage === 'string' ? payload.smsMessage : null;
    const expiresAt = typeof payload.expiresAt === 'string' ? payload.expiresAt : null;
    const codeConsumed = Boolean(payload.codeConsumed);
    const expiresAtMs = getForeignNumberExpiresAtMs(ord.createdAt, expiresAt);
    const remainingMs = Math.max(0, expiresAtMs - nowMs);
    const expired = isForeignNumberExpired(ord.createdAt, expiresAt, nowMs);
    const canCheck = canCheckForeignNumberSms(
      { createdAt: ord.createdAt, expiresAt, smsCode, codeConsumed },
      nowMs
    );
    return {
      payload,
      phone: String(payload.phoneNumber || 'Provisioning...'),
      smsCode,
      smsMsg,
      remainingLabel: formatCountdownMs(remainingMs),
      expired,
      canCheck,
      codeConsumed: codeConsumed || Boolean(smsCode),
    };
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#5B46F6]">Virtual Numbers &amp; SMS Verification</p>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A] mt-0.5">
            Foreign Numbers
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Buy instant international phone numbers for SMS/OTP verification across {countryList.length} countries and {serviceList.length} service providers.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#EEF2FF] text-[#5B46F6] rounded-xl text-xs font-semibold shrink-0">
          <Globe className="w-3.5 h-3.5" />
          <span>{countryList.length} Countries · {serviceList.length} Providers</span>
        </div>
      </div>

      {insufficientFunds && (
        <InsufficientFundsBanner
          requiredAmount={calculatedPrice}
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

      {/* Immediate Active Purchased Number Spotlight */}
      {spotlightOrder && (() => {
        const info = getOrderTimerInfo(spotlightOrder);
        return (
          <section
            data-testid="active-number-spotlight"
            aria-label="Purchased foreign number details"
            className="border-2 border-[#5B46F6] bg-gradient-to-br from-white via-[#FAFAFF] to-[#F5F3FF] rounded-2xl shadow-[0_12px_32px_rgba(91,70,246,0.12)] p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5B46F6]">
                  <Phone className="w-3.5 h-3.5" />
                  <span>Active Purchased Number · {spotlightOrder.serviceName}</span>
                </span>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <span
                    data-testid="spotlight-phone-number"
                    className="font-mono text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight break-all"
                  >
                    {info.phone}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyNumber(`spot-${spotlightOrder.id}`, info.phone)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#DDD6FE] bg-white hover:border-[#5B46F6] rounded-xl text-xs font-semibold text-[#5B46F6] cursor-pointer"
                  >
                    {copiedId === `spot-${spotlightOrder.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#059669]" />
                        <span>Copied Number</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Number</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div
                  data-testid="spotlight-countdown"
                  className={`px-3.5 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-2 ${
                    info.smsCode
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
                      : info.expired
                        ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626]'
                        : 'bg-[#FFFBEB] border-[#FCD34D] text-[#B45309]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {info.smsCode
                      ? 'Code Issued (Locked)'
                      : info.expired
                        ? 'Expired (00:00)'
                        : `Expires in ${info.remainingLabel}`}
                  </span>
                </div>

                {info.canCheck ? (
                  <button
                    type="button"
                    disabled={checkingId === spotlightOrder.id}
                    onClick={() => handleCheckSms(spotlightOrder.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl shadow-[0_6px_16px_rgba(91,70,246,0.25)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingId === spotlightOrder.id ? 'animate-spin' : ''}`} />
                    <span>{checkingId === spotlightOrder.id ? 'Checking SMS...' : 'Check SMS Code'}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F3F4F6] text-[#6B7280] text-xs font-semibold rounded-xl">
                    <Lock className="w-3.5 h-3.5" />
                    <span>No Another Code Allowed</span>
                  </span>
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] flex items-start gap-2.5 text-xs text-[#92400E]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <p className="leading-relaxed">
                <strong>Important Verification Rule:</strong> Enter this number if verification is needed.{' '}
                <strong>The verification code expires in 5 minutes</strong> and{' '}
                <strong>you cannot get another code</strong> once an OTP has been received or after 5 minutes elapse.
              </p>
            </div>

            {info.smsCode && (
              <div className="p-4 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl flex items-start gap-3 text-xs text-[#065F46]">
                <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                <div className="space-y-1">
                  <p className="font-mono font-bold text-base text-[#047857]">
                    Verification OTP Code: {info.smsCode}
                  </p>
                  {info.smsMsg && <p>{info.smsMsg}</p>}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: All World Countries Selection */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">1. Select Country</h2>
            <span className="text-xs text-[#6B7280] font-mono tabular-nums">
              Showing {filteredCountries.length} of {countryList.length} countries
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search country"
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              placeholder="Search country by name, code, or dial code (e.g. United States, +44, NG)..."
              className="w-full h-11 pl-10 pr-4 border border-[#E5E7EB] bg-white rounded-xl text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          {filteredCountries.length === 0 ? (
            <div className="p-6 border border-[#EBEBEB] bg-white rounded-2xl text-xs text-[#6B7280]">
              No matching countries found for &ldquo;{countrySearch}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredCountries.map((country) => {
                const active = countryCode === country.code;
                return (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => setCountryCode(country.code)}
                    className={`p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#5B46F6] bg-[#5B46F6] text-white shadow-[0_8px_20px_rgba(91,70,246,0.2)]'
                        : 'border-[#EBEBEB] bg-white hover:border-[#5B46F6] text-[#0A0A0A]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl text-sm font-bold flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-[#EEF2FF] text-[#5B46F6]'
                        }`}
                      >
                        {country.flag ? (
                          <span aria-hidden="true" className="text-lg leading-none">
                            {country.flag}
                          </span>
                        ) : (
                          <span className="font-mono text-xs">{country.code}</span>
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{country.name}</p>
                        <p
                          className={`text-[11px] font-mono truncate ${
                            active ? 'text-white/80' : 'text-[#6B7280]'
                          }`}
                        >
                          {country.code} · {country.dialCode} · {country.availableCount} avail
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold shrink-0 whitespace-nowrap ${
                        active ? 'text-white' : 'text-[#5B46F6]'
                      }`}
                    >
                      {formatNGN(country.oneTimePrice)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Service Provider Selection & Purchase Form */}
        <form
          onSubmit={handlePurchaseNumber}
          className="lg:col-span-5 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[#0A0A0A]">
              2. Service Provider &amp; Activation
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Instant carrier routing for {selectedCountry.name} ({selectedCountry.dialCode})
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="fn-service-search" className="block text-xs font-medium text-[#0A0A0A]">
                Select Service Provider ({serviceList.length.toLocaleString()})
              </label>
              <span className="text-[11px] font-mono text-[#5B46F6] font-semibold truncate max-w-[180px]">
                {selectedService.name}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setServiceFilterMode('all');
                  setVisibleServiceLimit(120);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  serviceFilterMode === 'all'
                    ? 'bg-[#5B46F6] text-white'
                    : 'bg-[#F3F4F6] text-[#525252] hover:bg-[#E5E7EB]'
                }`}
              >
                All ({serviceList.length.toLocaleString()})
              </button>
              <button
                type="button"
                onClick={() => {
                  setServiceFilterMode('priced');
                  setVisibleServiceLimit(120);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  serviceFilterMode === 'priced'
                    ? 'bg-[#5B46F6] text-white'
                    : 'bg-[#F3F4F6] text-[#525252] hover:bg-[#E5E7EB]'
                }`}
              >
                Priced ({pricedServicesCount})
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="fn-service-search"
                type="text"
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                placeholder="Search service provider or #ID (e.g. WhatsApp, Bet365, 101Sweets)..."
                className="w-full h-10 pl-9 pr-3 border border-[#E5E7EB] rounded-xl text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
              />
            </div>

            <div
              role="listbox"
              aria-label="Service providers"
              className="border border-[#E5E7EB] rounded-xl max-h-60 overflow-y-auto divide-y divide-[#F4F4F6] bg-[#FAFAFB]"
            >
              {visibleServices.length === 0 ? (
                <div className="p-3 text-xs text-[#6B7280]">
                  No service provider matches &ldquo;{serviceSearch}&rdquo;.
                </div>
              ) : (
                <>
                  {visibleServices.map((svc) => {
                    const isSelected = svc.id === selectedService.id;
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => setServiceId(svc.id)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#EEF2FF] text-[#5B46F6] font-semibold'
                            : 'bg-white text-[#0A0A0A] hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <span className="truncate min-w-0">
                          {svc.name}
                          <span className="ml-1.5 text-[10px] font-mono text-[#9CA3AF]">#{svc.id}</span>
                        </span>
                        <span className="font-mono text-[11px] shrink-0 text-[#6B7280] whitespace-nowrap">
                          {svc.surcharge > 0 ? `+${formatNGN(svc.surcharge)}` : 'Base Rate'}
                        </span>
                      </button>
                    );
                  })}
                  {!serviceSearch.trim() && visibleServices.length < filteredServices.length && (
                    <button
                      type="button"
                      onClick={() => setVisibleServiceLimit((prev) => prev + 150)}
                      className="w-full py-2.5 text-center text-xs font-semibold text-[#5B46F6] bg-[#FAFAFF] hover:bg-[#EEF2FF] cursor-pointer"
                    >
                      Show More Providers ({filteredServices.length - visibleServices.length} remaining)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="p-4 bg-[#FAFAFB] border border-[#F0F0F2] rounded-xl space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B7280] shrink-0">Country Line</span>
              <span className="font-semibold text-[#0A0A0A] text-right truncate">
                {selectedCountry.name} ({selectedCountry.dialCode})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B7280] shrink-0">Service Provider</span>
              <span className="font-semibold text-[#0A0A0A] text-right truncate">
                {selectedService.name}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#6B7280] shrink-0">Code Validity</span>
              <span className="font-mono font-semibold text-[#B45309]">
                5 min · 1 Code Max
              </span>
            </div>
            <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between gap-2">
              <span className="font-semibold text-[#0A0A0A] shrink-0">Total Cost</span>
              <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums break-all text-right">
                {formatNGN(calculatedPrice)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'Provisioning Line...'
                : `Pay ${formatNGN(calculatedPrice)} & Get Number`}
            </span>
          </button>
        </form>
      </div>

      {/* Active Foreign Numbers & SMS Code Inbox */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAFAFB] border-b border-[#F0F0F2] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 text-[#5B46F6]" />
            <h2 className="text-sm font-semibold text-[#0A0A0A]">My Foreign Numbers &amp; SMS Inbox</h2>
          </div>
          <span className="font-mono text-xs text-[#6B7280] tabular-nums">{orders.length} orders</span>
        </div>

        {orders.length === 0 ? (
          <div className="p-6 text-xs text-[#6B7280]">
            No foreign numbers allocated yet. Pick a country and service provider above to get a live number.
          </div>
        ) : (
          <div className="divide-y divide-[#F0F0F2]">
            {orders.map((ord) => {
              const info = getOrderTimerInfo(ord);

              return (
                <div key={ord.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-base font-bold text-[#0A0A0A] break-all">
                          {info.phone}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyNumber(ord.id, info.phone)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#E5E7EB] hover:border-[#5B46F6] rounded-md text-[11px] font-medium text-[#525252] cursor-pointer"
                        >
                          {copiedId === ord.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#059669]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        <span
                          className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-full font-semibold ${
                            info.smsCode
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : info.expired
                                ? 'bg-[#FEF2F2] text-[#DC2626]'
                                : 'bg-[#FFFBEB] text-[#B45309]'
                          }`}
                        >
                          {info.smsCode
                            ? 'OTP Issued (Single-Use Complete)'
                            : info.expired
                              ? 'Expired (5-Min Limit)'
                              : `Waiting SMS · ${info.remainingLabel}`}
                        </span>
                      </div>
                      <p className="text-xs text-[#6B7280] break-words">
                        {ord.serviceName} · {formatNGN(ord.amountPaid)} · {new Date(ord.createdAt).toLocaleString()}
                      </p>
                    </div>

                    {info.canCheck ? (
                      <button
                        type="button"
                        disabled={checkingId === ord.id}
                        onClick={() => handleCheckSms(ord.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#5B46F6] bg-[#F5F3FF] hover:bg-[#5B46F6] hover:text-white text-xs font-semibold text-[#5B46F6] rounded-xl transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingId === ord.id ? 'animate-spin' : ''}`} />
                        <span>{checkingId === ord.id ? 'Checking SMS...' : 'Check SMS Code'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-semibold text-[#9CA3AF] rounded-xl shrink-0 cursor-not-allowed"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{info.smsCode ? 'Code Issued (No Re-Request)' : 'Expired'}</span>
                      </button>
                    )}
                  </div>

                  {info.smsCode ? (
                    <div className="p-3.5 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl flex items-start gap-2.5 text-xs text-[#065F46]">
                      <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                      <div className="space-y-0.5">
                        <p className="font-mono font-bold text-sm text-[#047857]">OTP Code: {info.smsCode}</p>
                        {info.smsMsg && <p>{info.smsMsg}</p>}
                        <p className="text-[11px] font-semibold text-[#065F46]">
                          Single verification code delivered. You cannot request another code for this number.
                        </p>
                      </div>
                    </div>
                  ) : info.expired ? (
                    <div className="p-3 bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl flex items-center gap-2 text-xs text-[#991B1B]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#DC2626]" />
                      <span>
                        5-minute verification window expired. You cannot get another code for this number.
                      </span>
                    </div>
                  ) : (
                    <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl flex items-center gap-2 text-xs text-[#92400E]">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                      <span>
                        Enter this number on {String(info.payload.serviceName || 'your app')}, then click Check SMS Code. Code expires in{' '}
                        <strong className="font-mono">{info.remainingLabel}</strong> and you cannot get another code.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
