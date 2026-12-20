import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Download, Film, Info, Lock, Plus, Upload } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { formatNGN, SERVICE_PRICES, validateWalletBalance } from '../../lib/domain';
import { isOrderDeliverableUnlocked, WATERMARK_TEXT } from '../../lib/watermark';
import type { ServiceOrder, ServicePricesConfig, SiteContentConfig } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface ConsignmentVideoModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  siteContent?: SiteContentConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

export const ConsignmentVideoModule: React.FC<ConsignmentVideoModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  siteContent,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const formRef = useRef<HTMLFormElement | null>(null);

  const [targetName, setTargetName] = useState('');
  const [notes, setNotes] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileDataUrl, setFileDataUrl] = useState<string | undefined>(undefined);

  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [requestTab, setRequestTab] = useState<'active' | 'completed'>('active');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadOrders = async () => {
    try {
      const res = await api.orders.list();
      setOrders(res.orders.filter((o) => o.module === 'consignment_video'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handlePictureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFileDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    if (!targetName.trim()) {
      setError('Please enter the name of the person featured in the consignment video.');
      return;
    }
    if (!fileName) {
      setError('Please upload a clear portrait picture of the target person.');
      return;
    }

    const check = validateWalletBalance(walletBalance, servicePrices.consignment_video);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createConsignmentVideo({
        targetName,
        notes,
        fileName,
        fileDataUrl,
      });
      onBalanceChange(res.walletBalance);
      setTargetName('');
      setNotes('');
      setFileName('');
      setFileDataUrl(undefined);
      setSuccessMsg(
        `Consignment Video order ${res.order.id} submitted as Pending. Admin will process and upload your finished video within 2 to 6 hours.`
      );
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to submit consignment video request.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredOrders = orders.filter((o) =>
    requestTab === 'completed' ? o.status === 'completed' : o.status !== 'completed'
  );

  return (
    <div className="space-y-8">
      {/* Header matching DailyWebCheck */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            Consignment Videos
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Request custom asset &amp; presenter consignment videos in minutes. Processed by Admin within 2 to 6 hours.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">Fixed Price</span>
          <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(servicePrices.consignment_video)} / video
          </span>
        </div>
      </div>

      {/* Hero Promo Card + Sample Preview Slot matching image_4ef95ebb.png */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-sm sm:text-base text-[#0A0A0A] leading-relaxed font-medium">
            Need professional consignment &amp; asset display videos (luxury boxes, bullion, jewelry, or personalized verification clips) tailored to a specific person?
          </p>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#0A0A0A]">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>Clear and professional studio visuals</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>Custom photo-matched recording</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[#10B981] shrink-0" />
              <span>Video ready in 2–6 hours</span>
            </li>
          </ul>
          <button
            type="button"
            onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#5B46F6] text-white text-xs font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_6px_16px_rgba(91,70,246,0.24)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create Video</span>
          </button>
        </div>

        <div className="lg:col-span-6">
          {siteContent?.consignmentShowcaseVideoUrl ? (
            <div
              data-testid="consignment-showcase-video-card"
              className="relative overflow-hidden aspect-video w-full rounded-xl border border-[#DDD6FE] bg-[#0F172A] shadow-sm"
            >
              <video
                src={siteContent.consignmentShowcaseVideoUrl}
                controls
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-xs text-[10px] font-semibold text-white">
                <Film className="w-3 h-3 text-[#A5B4FC]" />
                <span>{siteContent.consignmentShowcaseTitle || 'Consignment Video Sample Showcase'}</span>
              </div>
            </div>
          ) : (
            <div
              data-placeholder="true"
              data-watermarked="true"
              className="relative overflow-hidden aspect-video w-full rounded-xl border border-dashed border-[#C7D2FE] bg-gradient-to-br from-[#F5F3FF] via-[#FAFAFC] to-[#EEF2FF] flex flex-col items-center justify-center text-center p-6 gap-2.5"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
              >
                <span className="font-display text-4xl sm:text-5xl font-black tracking-widest text-[#2563EB]/25 -rotate-12 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]">
                  {WATERMARK_TEXT}
                </span>
              </div>
              <span className="relative z-10 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                <Lock className="w-3 h-3" />
                Unpaid Preview · {WATERMARK_TEXT}
              </span>
              <div className="relative z-10 w-11 h-11 rounded-full bg-[#5B46F6] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(91,70,246,0.25)]">
                <Film className="w-5 h-5" />
              </div>
              <p className="relative z-10 text-xs font-semibold text-[#0A0A0A]">
                {siteContent?.consignmentShowcaseTitle || 'Consignment Video Showcase'}
              </p>
              <p className="relative z-10 text-[11px] text-[#6B7280] max-w-xs">
                Clean watermark-free MP4 downloads unlock strictly after wallet payment and production completion.
              </p>
            </div>
          )}
        </div>
      </div>

      {insufficientFunds && (
        <InsufficientFundsBanner
          requiredAmount={servicePrices.consignment_video}
          currentBalance={walletBalance}
          onFundWallet={onGoToFundWallet}
        />
      )}

      {error && !insufficientFunds && (
        <div role="alert" className="p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46]">
          {successMsg}
        </div>
      )}

      {/* Create Request Form + How It Works / My Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="lg:col-span-5 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5"
        >
          <div>
            <h2 className="font-display text-base font-bold text-[#0A0A0A]">
              New Consignment Video Request
            </h2>
            <p className="text-xs text-[#525252] mt-0.5">
              Enter the person&apos;s name and upload a clear photo of them.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="csg-target-name" className="block text-xs font-medium text-[#0A0A0A]">
              Target Person Full Name
            </label>
            <input
              id="csg-target-name"
              type="text"
              required
              value={targetName}
              onChange={(e) => setTargetName(e.target.value)}
              placeholder="e.g. Marcus Vance"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="csg-target-pic" className="block text-xs font-medium text-[#0A0A0A]">
              Upload Picture of Person
            </label>
            <label
              htmlFor="csg-target-pic"
              className="border border-dashed border-[#C7D2FE] hover:border-[#5B46F6] bg-[#F8F7FF] rounded-xl p-5 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors"
            >
              {fileDataUrl ? (
                <img
                  src={fileDataUrl}
                  alt="Target person preview"
                  className="max-h-36 rounded border border-[#E5E5E5] object-contain"
                />
              ) : (
                <Upload className="w-5 h-5 text-[#5B46F6]" />
              )}
              <span className="text-xs font-medium text-[#0A0A0A]">
                {fileName || 'Click to upload PNG, JPG, or WEBP portrait'}
              </span>
              <span className="text-[11px] text-[#737373]">
                Front-facing clear photo required for video compositing
              </span>
              <input
                id="csg-target-pic"
                type="file"
                accept="image/*"
                onChange={handlePictureChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="csg-notes" className="block text-xs font-medium text-[#0A0A0A]">
              Video Items &amp; Custom Notes (Optional)
            </label>
            <textarea
              id="csg-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Specify consignment box label, items shown, or greeting script..."
              className="w-full p-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing Wallet Payment...'
              : `Pay ${formatNGN(servicePrices.consignment_video)} & Submit Request`}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          {/* How it works card matching image_4ef95ebb.png */}
          <div className="border border-[#E9D5FF] bg-gradient-to-br from-[#F8F7FF] to-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-2">
            <h2 className="text-sm font-semibold text-[#0A0A0A] inline-flex items-center gap-2">
              <Info className="w-4 h-4 text-[#5B46F6]" />
              <span>How it works</span>
            </h2>
            <p className="text-xs text-[#525252] leading-relaxed">
              Submit the person&apos;s name and portrait photo. Your order immediately enters <strong className="text-[#5B46F6]">Pending</strong> status while our production team renders the consignment video and uploads the finished MP4 straight to your dashboard within <strong>2 to 6 hours</strong>.
            </p>
          </div>

          {/* My Requests Card matching image_4ef95ebb.png */}
          <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0A0A0A]">My Requests</h2>
              <span className="font-mono text-xs text-[#5B46F6] bg-[#F5F3FF] px-2.5 py-0.5 rounded-full tabular-nums">
                {orders.length} Total
              </span>
            </div>

            <div className="px-5 pt-3 border-b border-[#F0F0F2] flex gap-2">
              <button
                type="button"
                onClick={() => setRequestTab('active')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  requestTab === 'active'
                    ? 'border-[#5B46F6] text-[#5B46F6]'
                    : 'border-transparent text-[#737373] hover:text-[#0A0A0A]'
                }`}
              >
                Active ({orders.filter((o) => o.status !== 'completed').length})
              </button>
              <button
                type="button"
                onClick={() => setRequestTab('completed')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  requestTab === 'completed'
                    ? 'border-[#5B46F6] text-[#5B46F6]'
                    : 'border-transparent text-[#737373] hover:text-[#0A0A0A]'
                }`}
              >
                Completed ({orders.filter((o) => o.status === 'completed').length})
              </button>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <Film className="w-6 h-6 text-[#5B46F6] mx-auto" />
                <p className="text-xs text-[#525252]">
                  No {requestTab} consignment video requests yet.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E5E5]">
                {filteredOrders.map((ord) => (
                  <div key={ord.id} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {ord.userUploadDataUrl && (
                          <img
                            src={ord.userUploadDataUrl}
                            alt={String(ord.inputPayload.targetName || 'Target')}
                            className="w-11 h-11 rounded-md object-cover border border-[#E5E5E5] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0A0A0A] truncate">
                            {String(ord.inputPayload.targetName || ord.serviceName)}
                          </p>
                          <p className="text-xs text-[#525252] mt-0.5 truncate">
                            {ord.userUploadName || 'Reference Photo'} · {ord.id}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-mono text-[11px] uppercase px-2.5 py-0.5 rounded shrink-0 ${
                          ord.status === 'completed'
                            ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                            : 'bg-[#F5F3FF] text-[#5B46F6] border border-[#DDD6FE]'
                        }`}
                      >
                        {ord.status}
                      </span>
                    </div>

                    {String(ord.inputPayload.notes || '') && (
                      <p className="text-xs text-[#525252]">
                        {String(ord.inputPayload.notes)}
                      </p>
                    )}

                    {isOrderDeliverableUnlocked(ord) && (
                      <div className="rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#0F172A]">
                        <video
                          src={ord.adminDeliverableDataUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full max-h-56 object-contain"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-[#F0F0F2] text-xs text-[#737373]">
                      <span className="font-mono text-[#0A0A0A] font-semibold">
                        {formatNGN(ord.amountPaid)}
                      </span>
                      {isOrderDeliverableUnlocked(ord) ? (
                        <a
                          href={ord.adminDeliverableDataUrl}
                          download={ord.adminDeliverableName || `consignment-${ord.id}.mp4`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Finished Video</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#737373]">
                          <Lock className="w-3 h-3" />
                          <span>
                            {ord.adminDeliverableDataUrl
                              ? 'Payment verification required to unlock'
                              : 'Admin turnaround: 2–6 hours'}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
