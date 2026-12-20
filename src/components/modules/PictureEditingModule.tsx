import React, { useEffect, useState } from 'react';
import { Download, ImageIcon, Lock, Upload } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { formatNGN, SERVICE_PRICES, validateWalletBalance } from '../../lib/domain';
import { isOrderDeliverableUnlocked, WATERMARK_TEXT } from '../../lib/watermark';
import type { ServiceOrder, ServicePricesConfig, SiteContentConfig } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface PictureEditingModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  siteContent?: SiteContentConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

export const PictureEditingModule: React.FC<PictureEditingModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  siteContent,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const [instructions, setInstructions] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileDataUrl, setFileDataUrl] = useState<string | undefined>(undefined);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadOrders = async () => {
    try {
      const res = await api.orders.list();
      setOrders(res.orders.filter((o) => o.module === 'picture_edit'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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

    if (!fileName) {
      setError('Please upload an image file first.');
      return;
    }
    if (!instructions.trim()) {
      setError('Please enter your editing instructions.');
      return;
    }

    const check = validateWalletBalance(walletBalance, servicePrices.picture_edit);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createPictureEdit({
        instructions,
        fileName,
        fileDataUrl,
      });
      onBalanceChange(res.walletBalance);
      setInstructions('');
      setFileName('');
      setFileDataUrl(undefined);
      setSuccessMsg(
        `Editing order ${res.order.id} submitted. Your finished image will appear in the deliverables queue.`
      );
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to submit editing order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            Custom Picture Editing
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Upload your photo and describe your retouching, background removal, or document edit.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">Fixed Price</span>
          <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(servicePrices.picture_edit)} / image
          </span>
        </div>
      </div>

      {insufficientFunds && (
        <InsufficientFundsBanner
          requiredAmount={servicePrices.picture_edit}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 border border-[#E5E7EB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5"
        >
          <div className="space-y-1.5">
            <label htmlFor="pic-edit-file" className="block text-xs font-medium text-[#0A0A0A]">
              Source Image Dropzone
            </label>
            <label
              htmlFor="pic-edit-file"
              className="border border-dashed border-[#C7D2FE] hover:border-[#5B46F6] bg-[#F8F7FF] rounded-xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors"
            >
              {fileDataUrl ? (
                <img
                  src={fileDataUrl}
                  alt="Uploaded preview"
                  className="max-h-36 rounded border border-[#E5E7EB] object-contain"
                />
              ) : (
                <Upload className="w-5 h-5 text-[#5B46F6]" />
              )}
              <span className="text-xs font-medium text-[#0A0A0A]">
                {fileName || 'Click to upload PNG, JPG, or WEBP'}
              </span>
              <input
                id="pic-edit-file"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pic-edit-prompt" className="block text-xs font-medium text-[#0A0A0A]">
              Editing Instructions
            </label>
            <textarea
              id="pic-edit-prompt"
              rows={4}
              required
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Specify color grading, object removal, sharpness, or text adjustments..."
              className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing Wallet Payment...'
              : `Pay ${formatNGN(servicePrices.picture_edit)} & Submit Image`}
          </button>
        </form>

        <div className="lg:col-span-6 space-y-4">
          <div
            data-testid="picture-showcase-card"
            data-watermarked={
              !siteContent?.pictureShowcaseAfterUrl && !siteContent?.pictureShowcaseBeforeUrl
                ? 'true'
                : 'false'
            }
            className="relative overflow-hidden border border-[#DDD6FE] bg-white rounded-2xl p-4 sm:p-5 space-y-3"
          >
            {siteContent?.pictureShowcaseTitle && (
              <p className="text-xs font-semibold text-[#0A0A0A]">
                {siteContent.pictureShowcaseTitle}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 relative">
              {!siteContent?.pictureShowcaseBeforeUrl && !siteContent?.pictureShowcaseAfterUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
                >
                  <span className="font-display text-3xl sm:text-4xl font-black tracking-widest text-[#2563EB]/25 -rotate-12 whitespace-nowrap drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)]">
                    {WATERMARK_TEXT}
                  </span>
                </div>
              )}
              <div className="aspect-[4/3] rounded-xl bg-[#FAFAFC] border border-[#E5E7EB] overflow-hidden relative flex flex-col items-center justify-center text-center">
                {siteContent?.pictureShowcaseBeforeUrl ? (
                  <>
                    <img
                      src={siteContent.pictureShowcaseBeforeUrl}
                      alt="Before retouching sample"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 text-[10px] font-semibold text-white">
                      Before
                    </span>
                  </>
                ) : (
                  <div className="p-3 flex flex-col items-center justify-center">
                    <ImageIcon className="w-5 h-5 text-[#737373] mb-1.5" />
                    <span className="text-[11px] font-semibold text-[#525252]">Before (Original Slot)</span>
                    <span className="text-[10px] text-[#737373]">Upload from Admin</span>
                  </div>
                )}
              </div>
              <div className="aspect-[4/3] rounded-xl bg-gradient-to-br from-[#FFF1F2] to-[#EEF2FF] border border-[#DDD6FE] overflow-hidden relative flex flex-col items-center justify-center text-center">
                {siteContent?.pictureShowcaseAfterUrl ? (
                  <>
                    <img
                      src={siteContent.pictureShowcaseAfterUrl}
                      alt="After retouching sample"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-[#5B46F6]/90 text-[10px] font-semibold text-white">
                      After (Retouched)
                    </span>
                  </>
                ) : (
                  <div className="p-3 flex flex-col items-center justify-center">
                    <ImageIcon className="w-5 h-5 text-[#E11D48] mb-1.5" />
                    <span className="text-[11px] font-semibold text-[#0A0A0A]">After (Retouched Slot)</span>
                    <span className="text-[10px] text-[#2563EB] font-semibold">Clean file unlocks after payment</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="border border-[#E5E7EB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Editing Queue &amp; Finished Images</h2>
            <span className="text-xs font-mono text-[#5B46F6] font-semibold tabular-nums">{orders.length}</span>
          </div>
          {orders.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <ImageIcon className="w-6 h-6 text-[#5B46F6] mx-auto" />
              <p className="text-xs text-[#525252]">No picture editing orders submitted yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {orders.map((ord) => (
                <div key={ord.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0A0A0A]">
                        {ord.userUploadName || 'Source Image'}
                      </p>
                      <p className="text-xs text-[#525252] mt-1">
                        {String(ord.inputPayload.instructions || '')}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] uppercase px-2.5 py-0.5 rounded-full font-semibold shrink-0 ${
                        ord.status === 'completed'
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : 'bg-[#F5F3FF] text-[#5B46F6]'
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                  {isOrderDeliverableUnlocked(ord) && (
                    <div className="rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#FAFAFC] p-2">
                      <img
                        src={ord.adminDeliverableDataUrl}
                        alt={ord.adminDeliverableName || 'Edited image deliverable'}
                        className="max-h-48 mx-auto rounded-lg object-contain"
                      />
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] text-xs text-[#737373]">
                    <span className="font-mono text-[#0A0A0A] font-medium">{formatNGN(ord.amountPaid)}</span>
                    {isOrderDeliverableUnlocked(ord) ? (
                      <a
                        href={ord.adminDeliverableDataUrl}
                        download={ord.adminDeliverableName || `edited-${ord.id}.png`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5B46F6] text-white text-xs font-medium rounded-lg hover:bg-[#4A35E2]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Edited Image
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#737373]">
                        <Lock className="w-3 h-3" />
                        <span>
                          {ord.adminDeliverableDataUrl
                            ? 'Payment verification required to unlock'
                            : 'Awaiting Admin Edit'}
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
