import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Film,
  Gamepad2,
  Globe,
  Heart,
  HelpCircle,
  Instagram,
  KeyRound,
  Mail,
  MessageCircle,
  Minus,
  PhoneCall,
  Pin,
  Plus,
  Radio,
  Search,
  Send,
  Lock,
  Share2,
  ShoppingCart,
  Smartphone,
  Tv,
  Users,
  Video,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  filterSocialCategories,
  filterSocialProducts,
  formatNGN,
  SOCIAL_LOG_CATEGORIES,
  sortSocialProducts,
  validateWalletBalance,
  type SocialLogCategory,
  type SocialLogProduct,
  type SocialProductSort,
} from '../../lib/domain';
import type { ServiceOrder } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface SocialLogsModuleProps {
  walletBalance: number;
  categories?: SocialLogCategory[];
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
  onOrderCompleted?: () => void;
}

function getCategoryIcon(categoryId: string): React.ReactNode {
  switch (categoryId) {
    case 'facebook':
      return <Users className="w-5 h-5" />;
    case 'instagram':
      return <Instagram className="w-5 h-5" />;
    case 'threads':
      return <AtSign className="w-5 h-5" />;
    case 'gmail':
      return <Mail className="w-5 h-5" />;
    case 'mobile_proxies':
      return <Smartphone className="w-5 h-5" />;
    case 'youtube':
      return <Video className="w-5 h-5" />;
    case 'google_voice':
      return <PhoneCall className="w-5 h-5" />;
    case 'talkatone':
      return <PhoneCall className="w-5 h-5" />;
    case 'textplus':
      return <MessageCircle className="w-5 h-5" />;
    case 'whatsapp':
      return <MessageCircle className="w-5 h-5" />;
    case 'telegram':
      return <Send className="w-5 h-5" />;
    case 'tiktok':
      return <Film className="w-5 h-5" />;
    case 'twitter_x':
      return <Share2 className="w-5 h-5" />;
    case 'reddit':
      return <MessageCircle className="w-5 h-5" />;
    case 'discord':
      return <Gamepad2 className="w-5 h-5" />;
    case 'linkedin':
      return <Briefcase className="w-5 h-5" />;
    case 'snapchat':
      return <Radio className="w-5 h-5" />;
    case 'pinterest':
      return <Pin className="w-5 h-5" />;
    case 'dating_apps':
      return <Heart className="w-5 h-5" />;
    case 'indeed':
      return <Briefcase className="w-5 h-5" />;
    case 'quora':
      return <HelpCircle className="w-5 h-5" />;
    case 'vpn_premium':
      return <Lock className="w-5 h-5" />;
    case 'netflix':
      return <Tv className="w-5 h-5" />;
    case 'twitch':
      return <Tv className="w-5 h-5" />;
    default:
      return <Globe className="w-5 h-5" />;
  }
}

export const SocialLogsModule: React.FC<SocialLogsModuleProps> = ({
  walletBalance,
  categories,
  onBalanceChange,
  onGoToFundWallet,
  onOrderCompleted,
}) => {
  const catalog = useMemo(
    () => (categories && categories.length > 0 ? categories : SOCIAL_LOG_CATEGORIES),
    [categories]
  );

  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productSort, setProductSort] = useState<SocialProductSort>('stock_desc');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);

  const [quantity, setQuantity] = useState<number>(1);
  const [notes, setNotes] = useState('');
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientCost, setInsufficientCost] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selectedCategory: SocialLogCategory | null = useMemo(
    () => (selectedCategoryId ? catalog.find((c) => c.id === selectedCategoryId) || null : null),
    [catalog, selectedCategoryId]
  );

  const detailProduct: SocialLogProduct | null = useMemo(() => {
    if (!selectedCategory || !detailProductId) return null;
    return selectedCategory.products.find((p) => p.id === detailProductId) || null;
  }, [selectedCategory, detailProductId]);

  const filteredCategories = useMemo(
    () => filterSocialCategories(categorySearchQuery, catalog),
    [categorySearchQuery, catalog]
  );

  const displayedProducts = useMemo(() => {
    if (!selectedCategory) return [];
    const filtered = filterSocialProducts(selectedCategory.products, productSearchQuery);
    return sortSocialProducts(filtered, productSort);
  }, [selectedCategory, productSearchQuery, productSort]);

  const maxOrderQty = detailProduct ? Math.max(1, Math.min(50, detailProduct.stock || 1)) : 1;
  const totalCost = detailProduct ? detailProduct.price * quantity : 0;

  const loadOrders = async () => {
    try {
      const res = await api.orders.list();
      setOrders(res.orders.filter((o) => o.module === 'social_logs'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleOpenCategory = (category: SocialLogCategory) => {
    setError(null);
    setSuccessMsg(null);
    setInsufficientCost(null);
    setSelectedCategoryId(category.id);
    setDetailProductId(null);
    setProductSearchQuery('');
    setProductSort('stock_desc');
  };

  const handleOpenProductDetail = (product: SocialLogProduct) => {
    setError(null);
    setSuccessMsg(null);
    setInsufficientCost(null);
    setDetailProductId(product.id);
    setQuantity(product.minimumOrder || 1);
    setNotes('');
  };

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCategory || !detailProduct) return;

    setError(null);
    setSuccessMsg(null);
    setInsufficientCost(null);

    if (detailProduct.stock < quantity) {
      setError(`Only ${detailProduct.stock} unit(s) available in stock.`);
      return;
    }

    const check = validateWalletBalance(walletBalance, totalCost);
    if (!check.ok) {
      setInsufficientCost(totalCost);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createSocialLog({
        categoryId: selectedCategory.id,
        productId: detailProduct.id,
        quantity,
        notes,
      });
      onBalanceChange(res.walletBalance);
      setSuccessMsg(
        res.order.status === 'completed'
          ? `Order ${res.order.id} confirmed! Account credentials are unlocked in your purchased logs below.`
          : `Order ${res.order.id} confirmed and queued for manual delivery.`
      );
      setNotes('');
      await loadOrders();
      onOrderCompleted?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientCost(totalCost);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to complete purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = async (orderId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(orderId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-8">
      {/* STEP 1: CHOOSE A SERVICE (24 CATEGORIES) */}
      {!selectedCategory && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
            <div>
              <p className="text-xs font-semibold text-[#5B46F6]">Buy Logs &amp; Social Accounts</p>
              <h1 className="font-display text-2xl font-bold text-[#0A0A0A] mt-0.5">
                Choose a service
              </h1>
              <p className="text-sm text-[#525252] mt-1">
                Select a category to view its available verified social accounts, proxies, and tools.
              </p>
            </div>
            <div className="relative w-full sm:w-72 shrink-0">
              <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3" />
              <input
                type="search"
                aria-label="Search services"
                value={categorySearchQuery}
                onChange={(e) => setCategorySearchQuery(e.target.value)}
                placeholder="Search services..."
                className="w-full h-10 pl-10 pr-3.5 bg-white border border-[#E5E7EB] rounded-xl text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
          </div>

          {filteredCategories.length === 0 ? (
            <div className="p-10 bg-white border border-[#EBEBEB] rounded-2xl text-center text-xs text-[#6B7280]">
              No social media account category matches &ldquo;{categorySearchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredCategories.map((cat) => (
                <motion.button
                  key={cat.id}
                  type="button"
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.14 }}
                  onClick={() => handleOpenCategory(cat)}
                  className="p-4 sm:px-5 sm:py-4 bg-white border border-[#EBEBEB] hover:border-[#5B46F6] rounded-2xl shadow-[0_2px_10px_rgba(0,0,0,0.02)] flex items-center justify-between gap-4 text-left cursor-pointer transition-colors group"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: cat.surfaceTint,
                        color: cat.accentColor,
                      }}
                    >
                      {getCategoryIcon(cat.id)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm sm:text-base font-bold text-[#0A0A0A] truncate">
                        {cat.name}
                      </h2>
                      <p className="text-[11px] text-[#6B7280] truncate mt-0.5">
                        From {formatNGN(Math.min(...cat.products.map((p) => p.price)))} · {cat.products.length}{' '}
                        {cat.products.length === 1 ? 'listing' : 'listings'}
                      </p>
                    </div>
                  </div>
                  <span className="w-8 h-8 rounded-full border border-[#F0F0F2] group-hover:border-[#5B46F6] group-hover:text-[#5B46F6] text-[#6B7280] flex items-center justify-center shrink-0 transition-colors">
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </motion.button>
              ))}
            </div>
          )}
        </>
      )}

      {/* STEP 2: CATEGORY PRODUCT TABLE (MATCHING SCREENSHOTS) */}
      {selectedCategory && !detailProduct && (
        <div className="space-y-6">
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId(null);
                setError(null);
                setInsufficientCost(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] hover:text-[#5B46F6] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Services</span>
            </button>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border border-[#EBEBEB]"
                  style={{
                    backgroundColor: selectedCategory.surfaceTint,
                    color: selectedCategory.accentColor,
                  }}
                >
                  {getCategoryIcon(selectedCategory.id)}
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#5B46F6]">Buy Logs</p>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0A0A0A]">
                    {selectedCategory.name}
                  </h1>
                </div>
              </div>

              <div className="relative w-full md:w-72 shrink-0">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3" />
                <input
                  type="search"
                  aria-label="Search this category"
                  value={productSearchQuery}
                  onChange={(e) => setProductSearchQuery(e.target.value)}
                  placeholder="Search this category"
                  className="w-full h-10 pl-10 pr-3.5 bg-white border border-[#E5E7EB] rounded-xl text-sm focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#EBEBEB] rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
            {/* Available Products Header */}
            <div className="px-6 py-4 border-b border-[#F0F0F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                  Available Products
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {displayedProducts.length}{' '}
                  {displayedProducts.length === 1 ? 'product' : 'products'} in this category
                </p>
              </div>
              <select
                aria-label="Sort products"
                value={productSort}
                onChange={(e) => setProductSort(e.target.value as SocialProductSort)}
                className="h-9 px-3 bg-white border border-[#E5E7EB] rounded-xl text-xs font-medium text-[#0A0A0A] focus:outline-none focus:border-[#5B46F6] cursor-pointer"
              >
                <option value="stock_desc">Highest Stock</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            {displayedProducts.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B7280]">
                No products match &ldquo;{productSearchQuery}&rdquo; in {selectedCategory.name}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-[#F0F0F2] text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      <th className="py-3 px-6">Product Name</th>
                      <th className="py-3 px-4 whitespace-nowrap">Price</th>
                      <th className="py-3 px-4 whitespace-nowrap">Stock</th>
                      <th className="py-3 px-6 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F2] text-sm">
                    {displayedProducts.map((product) => (
                      <tr
                        key={product.id}
                        className="hover:bg-[#FAFAFB] transition-colors"
                      >
                        <td className="py-4 px-6 max-w-xl">
                          <p className="font-semibold text-[#0A0A0A] leading-snug">
                            {product.title}
                          </p>
                          <p className="text-xs text-[#6B7280] mt-1">{product.subLabel}</p>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span className="font-mono text-sm font-bold text-[#5B46F6] tabular-nums">
                            {formatNGN(product.price)}
                          </span>
                        </td>
                        <td className="py-4 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold ${
                              product.stock > 0
                                ? 'bg-[#ECFDF5] text-[#059669]'
                                : 'bg-[#FEF2F2] text-[#DC2626]'
                            }`}
                          >
                            {product.stock > 0 ? `${product.stock} left` : 'Out of stock'}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenProductDetail(product)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B46F6] hover:text-[#4330D8] cursor-pointer"
                          >
                            <span>View Details</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: VIEW DETAILS & PURCHASE CONFIGURATION (MATCHING how_to_actual_buy_855ba28c.png) */}
      {selectedCategory && detailProduct && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => {
              setDetailProductId(null);
              setError(null);
              setInsufficientCost(null);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7280] hover:text-[#5B46F6] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {selectedCategory.name}</span>
          </button>

          {insufficientCost !== null && (
            <InsufficientFundsBanner
              requiredAmount={insufficientCost}
              currentBalance={walletBalance}
              onFundWallet={onGoToFundWallet}
            />
          )}

          {error && insufficientCost === null && (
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

          <div className="bg-white border border-[#EBEBEB] rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Details Column */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-3">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F4F5F7] text-[11px] font-semibold text-[#525252]">
                  {detailProduct.subLabel}
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0A0A0A] leading-tight">
                  {detailProduct.title}
                </h1>
                <p className="text-xs text-[#6B7280]">{detailProduct.specs}</p>
                <div className="flex items-center gap-3 pt-1">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase ${
                      detailProduct.stock > 0
                        ? 'bg-[#ECFDF5] text-[#059669]'
                        : 'bg-[#FEF2F2] text-[#DC2626]'
                    }`}
                  >
                    {detailProduct.stock > 0 ? 'IN STOCK' : 'OUT OF STOCK'}
                  </span>
                  <span className="text-xs text-[#6B7280] font-medium">
                    {detailProduct.stock} units available
                  </span>
                </div>
              </div>

              <div className="p-5 bg-[#FAFAFB] border border-[#F0F0F2] rounded-2xl space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-[#EBEBEB]">
                  <span className="text-xs text-[#6B7280]">Price per unit</span>
                  <span className="font-mono text-2xl font-bold text-[#5B46F6] tabular-nums">
                    {formatNGN(detailProduct.price)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#6B7280]">Minimum Order</span>
                  <span className="font-semibold text-[#0A0A0A]">
                    {detailProduct.minimumOrder || 1} Units
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#6B7280]">Delivery</span>
                  <span
                    className={`font-semibold ${
                      detailProduct.deliveryType === 'instant'
                        ? 'text-[#059669]'
                        : 'text-[#5B46F6]'
                    }`}
                  >
                    {detailProduct.deliveryType === 'instant' ? 'Instant' : 'Admin Handover'}
                  </span>
                </div>
              </div>

              <div className="p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-[#92400E]">Important Note:</p>
                  <p className="text-[#B45309] leading-relaxed">
                    Please ensure you read any specific instructions. Accounts are checked before delivery.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Purchase Configuration Column */}
            <form
              onSubmit={handlePurchase}
              className="lg:col-span-5 lg:border-l lg:border-[#F0F0F2] lg:pl-8 space-y-5"
            >
              <h2 className="font-display text-lg font-bold text-[#0A0A0A]">
                Purchase Configuration
              </h2>

              <div className="space-y-2">
                <label htmlFor="detail-qty" className="block text-xs font-medium text-[#6B7280]">
                  Select Quantity
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-11 h-11 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#5B46F6] text-[#0A0A0A] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="detail-qty"
                    type="number"
                    min={1}
                    max={maxOrderQty}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(Math.max(1, Math.min(maxOrderQty, Number(e.target.value) || 1)))
                    }
                    className="w-full h-11 px-3 border border-[#E5E7EB] rounded-xl text-center text-sm font-mono font-bold text-[#0A0A0A] focus:outline-none focus:border-[#5B46F6]"
                  />
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity((q) => Math.min(maxOrderQty, q + 1))}
                    className="w-11 h-11 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#5B46F6] text-[#0A0A0A] flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="detail-notes" className="block text-xs font-medium text-[#6B7280]">
                  Optional Delivery Note / Preference
                </label>
                <input
                  id="detail-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. USA IP, Outlook recovery preferred"
                  className="w-full h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs focus:outline-none focus:border-[#5B46F6]"
                />
              </div>

              <div className="p-4 bg-[#FAFAFB] border border-[#F0F0F2] rounded-2xl space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">Subtotal</span>
                  <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                    {formatNGN(totalCost)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">Service Fee</span>
                  <span className="font-mono font-semibold text-[#0A0A0A]">₦0.00</span>
                </div>
                <div className="pt-2.5 border-t border-[#E5E7EB] flex items-center justify-between">
                  <span className="font-bold text-[#0A0A0A] text-sm">Total</span>
                  <span className="font-mono text-xl font-bold text-[#5B46F6] tabular-nums">
                    {formatNGN(totalCost)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || detailProduct.stock < 1}
                className="w-full h-12 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-sm font-semibold rounded-xl shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{submitting ? 'Processing Purchase...' : 'Confirm Purchase'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PURCHASED SOCIAL ACCOUNT LOGS */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="px-6 py-4 bg-[#FAFAFB] border-b border-[#F0F0F2] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#5B46F6]" />
            <h2 className="text-sm font-semibold text-[#0A0A0A]">My Purchased Accounts &amp; Logs</h2>
          </div>
          <span className="font-mono text-xs text-[#6B7280] tabular-nums">{orders.length} orders</span>
        </div>
        {orders.length === 0 ? (
          <div className="p-6 text-xs text-[#6B7280]">
            No social account purchases yet. Select any category above to buy verified logs.
          </div>
        ) : (
          <div className="divide-y divide-[#F0F0F2]">
            {orders.map((ord) => {
              const creds =
                typeof ord.inputPayload?.credentials === 'string'
                  ? ord.inputPayload.credentials
                  : null;
              return (
                <div key={ord.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#0A0A0A]">{ord.serviceName}</p>
                      <p className="font-mono text-[#6B7280] mt-0.5">
                        {ord.id} · {formatNGN(ord.amountPaid)} · {new Date(ord.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] uppercase px-2.5 py-0.5 rounded-full font-semibold w-fit ${
                        ord.status === 'completed'
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : 'bg-[#EEF2FF] text-[#5B46F6]'
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                  {creds && (
                    <div className="p-3.5 bg-[#FAFAFB] border border-[#E5E7EB] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <pre className="font-mono text-[11px] text-[#0A0A0A] whitespace-pre-wrap break-all leading-relaxed">
                        {creds}
                      </pre>
                      <button
                        type="button"
                        onClick={() => handleCopyCredentials(ord.id, creds)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded-lg text-[11px] font-semibold text-[#0A0A0A] shrink-0 cursor-pointer"
                      >
                        {copiedId === ord.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#059669]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Access</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {ord.adminDeliverableDataUrl && ord.adminDeliverableName && (
                    <a
                      href={ord.adminDeliverableDataUrl}
                      download={ord.adminDeliverableName}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg"
                    >
                      Download Deliverable ({ord.adminDeliverableName})
                    </a>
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
