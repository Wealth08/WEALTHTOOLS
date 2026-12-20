import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Globe,
  QrCode,
  Search,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { formatNGN, validateWalletBalance } from '../../lib/domain';
import {
  filterEsimCountries,
  getCountryNetworks,
  getPlansForCountry,
} from '../../lib/esim';
import { getAllCountries, type GlobalCountryOption } from '../../lib/geography';
import type {
  EsimActivationDetails,
  EsimPlan,
  ServiceOrder,
  ServicePricesConfig,
} from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface BuyEsimModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
  onOrderCompleted?: () => void;
}

export const BuyEsimModule: React.FC<BuyEsimModuleProps> = ({
  walletBalance,
  servicePrices,
  onBalanceChange,
  onGoToFundWallet,
  onOrderCompleted,
}) => {
  const allCountries = useMemo(() => getAllCountries(), []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<GlobalCountryOption | null>(null);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [purchasingPlanId, setPurchasingPlanId] = useState<string | null>(null);
  const [shortfallPrice, setShortfallPrice] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<ServiceOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const esimRatePercent = servicePrices?.esimRatePercent ?? 100;

  const filteredCountries = useMemo(
    () => filterEsimCountries(allCountries, searchQuery),
    [allCountries, searchQuery]
  );

  const availablePlans = useMemo(() => {
    if (!selectedCountry) return [];
    return getPlansForCountry(selectedCountry.isoCode, selectedCountry.name, esimRatePercent);
  }, [selectedCountry, esimRatePercent]);

  const loadEsimOrders = async () => {
    try {
      const res = await api.orders.list();
      setOrders(res.orders.filter((o) => o.module === 'esim'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadEsimOrders();
  }, []);

  const activeDetails: EsimActivationDetails | null = useMemo(() => {
    if (!activeOrder) return null;
    const p = activeOrder.inputPayload || {};
    return {
      iccid: String(p.iccid || ''),
      smdpAddress: String(p.smdpAddress || 'smdp.global-esim.wealthtools.io'),
      activationCode: String(p.activationCode || ''),
      lpaString: String(p.lpaString || ''),
      apn: String(p.apn || 'globaldata'),
      pin: String(p.pin || '0000'),
      puk: String(p.puk || '00000000'),
      countryIso: String(p.countryIso || 'US'),
      countryName: String(p.countryName || 'Global'),
      networks: String(p.networks || ''),
      dataLabel: String(p.dataLabel || '1 GB'),
      validityDays: Number(p.validityDays || 7),
      speed: String(p.speed || '3G/4G/5G'),
    };
  }, [activeOrder]);

  useEffect(() => {
    if (!activeDetails?.lpaString) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(activeDetails.lpaString, {
      width: 280,
      margin: 2,
      color: { dark: '#0A0A0A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [activeDetails]);

  const handleSelectCountry = (country: GlobalCountryOption) => {
    setSelectedCountry(country);
    setError(null);
    setShortfallPrice(null);
  };

  const handleClearCountry = () => {
    setSelectedCountry(null);
    setError(null);
    setShortfallPrice(null);
  };

  const handlePurchasePlan = async (plan: EsimPlan) => {
    if (!selectedCountry) return;
    setError(null);
    setShortfallPrice(null);

    const check = validateWalletBalance(walletBalance, plan.price);
    if (!check.ok) {
      setShortfallPrice(plan.price);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setPurchasingPlanId(plan.id);
    try {
      const res = await api.orders.createEsim({
        countryIso: selectedCountry.isoCode,
        countryName: selectedCountry.name,
        planId: plan.id,
      });
      onBalanceChange(res.walletBalance);
      setActiveOrder(res.order);
      await loadEsimOrders();
      onOrderCompleted?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setShortfallPrice(plan.price);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to complete eSIM purchase.');
    } finally {
      setPurchasingPlanId(null);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !activeDetails) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `esim-${activeDetails.countryIso.toLowerCase()}-${activeDetails.iccid.slice(-6)}.png`;
    link.click();
  };

  return (
    <div className="space-y-8">
      {/* Header matching screenshot */}
      <div className="border-b border-[#E5E5E5] pb-5">
        <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">Buy eSIM</h1>
        <p className="text-sm text-[#525252] mt-1">
          Instant delivery of eSIM profiles for global connectivity.
        </p>
      </div>

      {shortfallPrice !== null && (
        <InsufficientFundsBanner
          requiredAmount={shortfallPrice}
          currentBalance={walletBalance}
          onFundWallet={onGoToFundWallet}
        />
      )}

      {error && shortfallPrice === null && (
        <div role="alert" className="p-3.5 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Select Destination Card */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="esim-destination-search" className="text-xs font-semibold text-[#0A0A0A]">
            Select Destination
          </label>
          <span className="font-mono text-[11px] text-[#6B7280] tabular-nums">
            {allCountries.length} countries worldwide
          </span>
        </div>

        {selectedCountry ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border border-[#5B46F6]/30 bg-[#F5F3FF]/60 rounded-xl">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-[#5B46F6] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                {selectedCountry.isoCode}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#0A0A0A] truncate">
                  {selectedCountry.name}
                </p>
                <p className="text-xs text-[#525252] truncate">
                  Local Carriers: {getCountryNetworks(selectedCountry.isoCode, selectedCountry.name)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearCountry}
              className="px-3.5 py-2 border border-[#E5E7EB] bg-white hover:border-[#5B46F6] hover:text-[#5B46F6] text-xs font-semibold text-[#0A0A0A] rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              Change Country
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative">
              <Globe className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="esim-destination-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search destination... (e.g. United States, United Kingdom, Nigeria, Verizon)"
                className="w-full h-11 pl-10 pr-10 border border-[#E5E7EB] rounded-xl text-sm bg-[#FAFAFB] focus:bg-white focus:outline-none focus:border-[#5B46F6] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#0A0A0A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {filteredCountries.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-[#E5E7EB] rounded-xl text-xs text-[#6B7280]">
                No destination country matched &ldquo;{searchQuery}&rdquo;. Try another country name or code.
              </div>
            ) : (
              <div
                data-testid="esim-country-list"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1"
              >
                {filteredCountries.map((country) => {
                  const networks = getCountryNetworks(country.isoCode, country.name);
                  return (
                    <button
                      key={country.isoCode}
                      type="button"
                      data-testid={`esim-country-${country.isoCode}`}
                      onClick={() => handleSelectCountry(country)}
                      className="p-3 border border-[#EBEBEB] hover:border-[#5B46F6] hover:bg-[#F5F3FF]/40 bg-white rounded-xl text-left flex items-center gap-3 transition-colors cursor-pointer group"
                    >
                      <span className="w-9 h-9 rounded-lg bg-[#EEF2FF] text-[#5B46F6] group-hover:bg-[#5B46F6] group-hover:text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 transition-colors">
                        {country.isoCode}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A0A0A] truncate">{country.name}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">{networks}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Available Plans Grid matching esim_f019900d.png */}
      {selectedCountry && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#5B46F6]" />
              <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                Available Plans
              </h2>
            </div>
            <span className="text-xs text-[#6B7280]">
              {availablePlans.length} data plans for{' '}
              <strong className="text-[#0A0A0A]">{selectedCountry.name}</strong>
            </span>
          </div>

          <div
            data-testid="esim-plans-grid"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {availablePlans.map((plan) => {
              const isBuying = purchasingPlanId === plan.id;
              return (
                <div
                  key={plan.id}
                  data-testid={`esim-plan-${plan.id}`}
                  className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 flex flex-col justify-between gap-4 hover:border-[#5B46F6]/60 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-2xl font-bold text-[#0A0A0A] tabular-nums">
                          {plan.dataLabel}{' '}
                          <span className="text-xs font-semibold text-[#6B7280]">{plan.dataUnit}</span>
                        </p>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          Valid for {plan.validityDays} days
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#5B46F6] font-mono text-[10px] font-bold">
                        {plan.speed}
                      </span>
                    </div>

                    <div className="pt-3 border-t border-[#F0F0F2] space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#6B7280]">Price</span>
                        <span className="font-mono text-sm font-bold text-[#0A0A0A] tabular-nums">
                          {formatNGN(plan.price)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#6B7280] shrink-0">Network</span>
                        <span className="font-medium text-[#0A0A0A] text-right truncate">
                          {plan.networks}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={purchasingPlanId !== null}
                    onClick={() => handlePurchasePlan(plan)}
                    className="w-full h-10 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl shadow-[0_6px_16px_rgba(91,70,246,0.2)] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{isBuying ? 'Provisioning eSIM...' : 'Purchase'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* Recent Purchases Section matching both screenshots */}
      <section className="space-y-3 pt-2 border-t border-[#E5E5E5]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#6B7280]" />
            <h2 className="font-display text-base font-bold text-[#0A0A0A]">Recent Purchases</h2>
          </div>
          <span className="font-mono text-xs text-[#6B7280] tabular-nums">
            {orders.length} {orders.length === 1 ? 'eSIM' : 'eSIMs'}
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="border border-[#EBEBEB] bg-white rounded-2xl p-6 text-xs text-[#6B7280] flex items-center gap-2.5">
            <Search className="w-4 h-4 text-[#9CA3AF] shrink-0" />
            <span>
              No eSIM profiles purchased yet. Select any destination country above to browse plans and receive an instant QR code.
            </span>
          </div>
        ) : (
          <div className="space-y-3" data-testid="esim-recent-purchases">
            {orders.map((ord) => {
              const p = ord.inputPayload || {};
              const countryName = String(p.countryName || 'Global');
              const dataLabel = String(p.dataLabel || 'eSIM');
              const networks = String(p.networks || 'Global 5G');
              return (
                <div
                  key={ord.id}
                  className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-[#0A0A0A] truncate">
                      eSIM Purchase ({countryName} · {dataLabel})
                    </p>
                    <p className="text-xs text-[#6B7280]">
                      Purchased on {new Date(ord.createdAt).toLocaleDateString()} · Network: {networks} ·{' '}
                      <span className="font-mono font-semibold text-[#5B46F6]">
                        {formatNGN(ord.amountPaid)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveOrder(ord)}
                    className="px-4 py-2 border border-[#E5E7EB] hover:border-[#5B46F6] hover:text-[#5B46F6] bg-[#FAFAFB] text-xs font-semibold text-[#0A0A0A] rounded-xl transition-colors shrink-0 cursor-pointer"
                  >
                    View Details
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* eSIM QR Code & Activation Details Modal */}
      {activeOrder && activeDetails && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="eSIM QR Code and Activation Details"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-[#EBEBEB] rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden my-auto">
            <div className="px-6 py-4 bg-[#FAFAFB] border-b border-[#F0F0F2] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-[#0A0A0A] truncate">
                    eSIM Profile Ready · {activeDetails.countryName}
                  </h3>
                  <p className="text-[11px] font-mono text-[#6B7280]">
                    {activeDetails.dataLabel} · Valid for {activeDetails.validityDays} days · {activeDetails.speed}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close eSIM details"
                onClick={() => setActiveOrder(null)}
                className="p-1.5 text-[#6B7280] hover:text-[#0A0A0A] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* QR Code Column */}
              <div className="md:col-span-5 flex flex-col items-center text-center space-y-3 p-4 bg-[#FAFAFB] border border-[#E5E7EB] rounded-2xl">
                {qrDataUrl ? (
                  <img
                    data-testid="esim-qr-image"
                    src={qrDataUrl}
                    alt={`eSIM QR Code for ${activeDetails.countryName}`}
                    className="w-48 h-48 rounded-xl border border-[#E5E7EB] bg-white p-2 object-contain"
                  />
                ) : (
                  <div className="w-48 h-48 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-center text-xs text-[#6B7280]">
                    Generating QR...
                  </div>
                )}
                <p className="text-[11px] text-[#525252] leading-relaxed">
                  Scan this QR code from your device Cellular / eSIM settings to install immediately.
                </p>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadQr}
                  className="w-full h-9 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR Code</span>
                </button>
              </div>

              {/* Activation Credentials & Manual Install Column */}
              <div className="md:col-span-7 space-y-3">
                {[
                  { key: 'iccid', label: 'ICCID', value: activeDetails.iccid },
                  { key: 'networks', label: 'Supported Carrier Networks', value: activeDetails.networks },
                  { key: 'smdp', label: 'SM-DP+ Address', value: activeDetails.smdpAddress },
                  { key: 'code', label: 'Activation Code', value: activeDetails.activationCode },
                  { key: 'lpa', label: 'LPA Activation String', value: activeDetails.lpaString },
                  { key: 'apn', label: 'APN & PIN / PUK', value: `APN: ${activeDetails.apn} · PIN: ${activeDetails.pin} · PUK: ${activeDetails.puk}` },
                ].map((row) => (
                  <div
                    key={row.key}
                    className="p-3 border border-[#E5E7EB] rounded-xl bg-white flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
                        {row.label}
                      </p>
                      <p className="font-mono text-xs font-semibold text-[#0A0A0A] break-all mt-0.5">
                        {row.value}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(row.key, row.value)}
                      className="px-2.5 py-1.5 border border-[#E5E7EB] hover:border-[#5B46F6] rounded-lg text-[11px] font-semibold text-[#525252] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedField === row.key ? (
                        <>
                          <Check className="w-3 h-3 text-[#059669]" />
                          <span className="text-[#059669]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}

                <div className="p-3.5 bg-[#EEF2FF] border border-[#DDD6FE] rounded-xl flex items-start gap-2.5 text-[11px] text-[#3730A3]">
                  <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[#5B46F6]" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">Quick Device Setup</p>
                    <p>
                      <strong>iPhone:</strong> Settings → Cellular → Add eSIM → Use QR Code.
                      <br />
                      <strong>Android:</strong> Settings → Network &amp; Internet → SIMs → Download a SIM instead.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
