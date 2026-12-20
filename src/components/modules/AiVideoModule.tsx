import React, { useEffect, useState } from 'react';
import { Download, Film, Lock, Upload } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { formatNGN, SERVICE_PRICES, validateWalletBalance } from '../../lib/domain';
import { isOrderDeliverableUnlocked, WATERMARK_TEXT } from '../../lib/watermark';
import type { ServiceOrder, ServicePricesConfig } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface AiVideoModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

export const AiVideoModule: React.FC<AiVideoModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const [scriptPrompt, setScriptPrompt] = useState('');
  const [voiceNotes, setVoiceNotes] = useState('');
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
      setOrders(res.orders.filter((o) => o.module === 'ai_video'));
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
      setError('Please upload a clear source video file before submitting.');
      return;
    }
    if (!scriptPrompt.trim()) {
      setError('Please enter the exact voice script or prompt.');
      return;
    }

    const check = validateWalletBalance(walletBalance, servicePrices.ai_video);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.orders.createAiVideo({
        scriptPrompt,
        voiceNotes,
        fileName,
        fileDataUrl,
      });
      onBalanceChange(res.walletBalance);
      setScriptPrompt('');
      setVoiceNotes('');
      setFileName('');
      setFileDataUrl(undefined);
      setSuccessMsg(
        'Order submitted and marked Pending. Our studio team will process and upload your lip-synced video within 1 hour.'
      );
      await loadOrders();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to submit AI video order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            AI Voice Cloning &amp; Lip-Syncing Video
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Upload a clear source video and voice script. Processed manually and delivered within 1 hour.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">Fixed Price</span>
          <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(servicePrices.ai_video)} / video
          </span>
        </div>
      </div>

      {insufficientFunds && (
        <InsufficientFundsBanner
          requiredAmount={servicePrices.ai_video}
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
            <label htmlFor="ai-video-file" className="block text-xs font-medium text-[#0A0A0A]">
              Source Video File (Clear Front-Facing Lighting)
            </label>
            <label
              htmlFor="ai-video-file"
              className="border border-dashed border-[#C7D2FE] hover:border-[#5B46F6] bg-[#F8F7FF] rounded-xl p-6 flex flex-col items-center justify-center text-center gap-2 cursor-pointer transition-colors"
            >
              <Upload className="w-5 h-5 text-[#5B46F6]" />
              <span className="text-xs font-medium text-[#0A0A0A]">
                {fileName || 'Click to select MP4, MOV, or WebM source video'}
              </span>
              <span className="text-[11px] text-[#737373]">
                Uploaded securely to user-uploads storage
              </span>
              <input
                id="ai-video-file"
                type="file"
                accept="video/*,.mp4,.mov,.webm"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ai-video-script" className="block text-xs font-medium text-[#0A0A0A]">
              Spoken Script / Text Prompt
            </label>
            <textarea
              id="ai-video-script"
              rows={4}
              required
              value={scriptPrompt}
              onChange={(e) => setScriptPrompt(e.target.value)}
              placeholder="Write the exact dialogue to be cloned and lip-synced..."
              className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ai-voice-notes" className="block text-xs font-medium text-[#0A0A0A]">
              Pacing &amp; Accent Direction (Optional)
            </label>
            <input
              id="ai-voice-notes"
              type="text"
              value={voiceNotes}
              onChange={(e) => setVoiceNotes(e.target.value)}
              placeholder="Calm executive tone, neutral cadence"
              className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Processing Wallet Payment...'
              : `Pay ${formatNGN(servicePrices.ai_video)} & Submit Video`}
          </button>
        </form>

        {/* Deliverables Queue + Swappable AI Video Sample Placeholder */}
        <div className="lg:col-span-6 space-y-4">
          <div
            data-placeholder="true"
            data-watermarked="true"
            className="border border-dashed border-[#DDD6FE] bg-white rounded-2xl p-5 space-y-3"
          >
            <div className="relative overflow-hidden aspect-video w-full rounded-xl bg-gradient-to-br from-[#EEF2FF] via-[#F8FAFC] to-[#FEF3C7] border border-[#E0E7FF] flex flex-col items-center justify-center text-center p-6 gap-2">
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
              <div className="relative z-10 w-12 h-12 rounded-full bg-[#5B46F6] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(91,70,246,0.28)]">
                <Film className="w-5 h-5" />
              </div>
              <p className="relative z-10 text-xs font-bold text-[#0A0A0A]">AI Lip-Sync Studio Preview Placeholder</p>
              <p className="relative z-10 text-[11px] text-[#6B7280] max-w-xs">
                Watermark-free studio MP4 downloads unlock strictly after wallet payment and completion.
              </p>
            </div>
          </div>

          <div className="border border-[#E5E7EB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Your Video Orders &amp; Deliverables</h2>
            <span className="text-xs font-mono text-[#5B46F6] font-semibold tabular-nums">{orders.length}</span>
          </div>
          {orders.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Film className="w-6 h-6 text-[#5B46F6] mx-auto" />
              <p className="text-xs text-[#525252]">
                No AI voice cloning orders yet. Completed videos will appear here for download.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {orders.map((ord) => (
                <div key={ord.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0A0A0A]">
                        {ord.userUploadName || 'Source Video'}
                      </p>
                      <p className="text-xs text-[#525252] mt-1 line-clamp-2">
                        {String(ord.inputPayload.scriptPrompt || '')}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-full font-semibold shrink-0 ${
                        ord.status === 'completed'
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : 'bg-[#F5F3FF] text-[#5B46F6]'
                      }`}
                    >
                      {ord.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#737373] pt-2 border-t border-[#E5E7EB]">
                    <span className="font-mono text-[#0A0A0A] font-medium">{formatNGN(ord.amountPaid)}</span>
                    {isOrderDeliverableUnlocked(ord) ? (
                      <a
                        href={ord.adminDeliverableDataUrl}
                        download={ord.adminDeliverableName || `wealthtools-video-${ord.id}.mp4`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#5B46F6] text-white text-xs font-medium rounded-lg hover:bg-[#4A35E2]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Final Video
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#737373]">
                        <Lock className="w-3 h-3" />
                        <span>
                          {ord.adminDeliverableDataUrl
                            ? 'Payment verification required to unlock'
                            : 'Turnaround: ~1 hour'}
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
