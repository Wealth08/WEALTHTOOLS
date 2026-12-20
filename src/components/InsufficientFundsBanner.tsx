import React from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { formatNGN } from '../lib/domain';

interface InsufficientFundsBannerProps {
  requiredAmount: number;
  currentBalance: number;
  onFundWallet: () => void;
  customMessage?: string;
}

export const InsufficientFundsBanner: React.FC<InsufficientFundsBannerProps> = ({
  requiredAmount,
  currentBalance,
  onFundWallet,
  customMessage,
}) => {
  const shortfall = Math.max(0, requiredAmount - currentBalance);

  return (
    <div
      role="alert"
      className="border border-[#F59E0B] bg-[#FFFBEB] p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[#92400E]">
            Insufficient Funds
          </p>
          <p className="text-xs text-[#78350F] leading-relaxed">
            {customMessage ||
              `This service requires ${formatNGN(requiredAmount)}, but your wallet balance is ${formatNGN(currentBalance)}. Top up at least ${formatNGN(shortfall)} via Kuda Bank to continue.`}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onFundWallet}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span>Fund Wallet</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
