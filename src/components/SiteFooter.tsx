import React from 'react';
import { CheckCircle2, ExternalLink, Mail, MessageCircle, Send } from 'lucide-react';
import type { SiteContentConfig } from '../types/wealthtools';
import { BrandLogo } from './BrandLogo';
import type { DashboardSection } from './DashboardLayout';

interface SiteFooterProps {
  siteContent: SiteContentConfig;
  variant?: 'landing' | 'dashboard';
  onOpenAuth?: (mode: 'login' | 'signup') => void;
  onTrackWaybill?: () => void;
  onNavigateSection?: (section: DashboardSection) => void;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({
  siteContent,
  variant = 'landing',
  onOpenAuth,
  onTrackWaybill,
  onNavigateSection,
}) => {
  if (variant === 'dashboard') {
    return (
      <footer
        data-testid="dashboard-footer"
        className="border-t border-[#EBEBEB] bg-white px-4 sm:px-8 py-4 mt-auto"
      >
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#6B7280]">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandLogo size={20} withWordmark={false} />
            <span className="font-semibold text-[#0A0A0A]">{siteContent.siteName}</span>
            <span>·</span>
            <span>{siteContent.footerCopyright}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {onNavigateSection && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateSection('tutorials')}
                  className="hover:text-[#5B46F6] font-medium transition-colors cursor-pointer"
                >
                  Tutorials
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('wallet')}
                  className="hover:text-[#5B46F6] font-medium transition-colors cursor-pointer"
                >
                  Fund Wallet
                </button>
              </>
            )}
            {siteContent.whatsappUrl && (
              <a
                href={siteContent.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#5B46F6] transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            {siteContent.telegramUrl && (
              <a
                href={siteContent.telegramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#5B46F6] transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Telegram</span>
              </a>
            )}
            <a
              href={`mailto:${siteContent.supportEmail}`}
              className="inline-flex items-center gap-1 hover:text-[#5B46F6] transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{siteContent.supportEmail}</span>
            </a>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer
      data-testid="landing-footer"
      className="bg-white border-t border-[#EBEBEB] text-[#0A0A0A] mt-auto"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12">
          {/* Brand Column */}
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <BrandLogo size={32} withWordmark={false} />
              <div>
                <p className="font-display text-lg font-bold tracking-tight text-[#0A0A0A] leading-none">
                  {siteContent.siteName}
                </p>
                <p className="text-[11px] font-medium text-[#5B46F6] mt-0.5">
                  {siteContent.brandTagline}
                </p>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-[#6B7280] leading-relaxed max-w-sm">
              {siteContent.footerAbout}
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#F5F3FF] border border-[#DDD6FE] rounded-xl text-[11px] font-semibold text-[#5B46F6]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{siteContent.footerSupportText}</span>
            </div>
          </div>

          {/* Core Services */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              Platform Services
            </h3>
            <ul className="space-y-2 text-xs sm:text-sm text-[#525252]">
              {[
                'Boost Social Accounts (5,700+ Services)',
                'Dynamic Receipts',
                'Foreign Numbers (151 Countries · 1,371+ Services)',
                'Global Buy eSIM',
                'Social Media Accounts',
                'Tracking & Flight Tickets',
                'Consignment & AI Videos',
              ].map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    onClick={() => onOpenAuth?.('signup')}
                    className="hover:text-[#5B46F6] transition-colors text-left cursor-pointer"
                  >
                    {item}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Account & Support */}
          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
              Account &amp; Support
            </h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#525252]">
              {onOpenAuth && (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('signup')}
                      className="hover:text-[#5B46F6] font-medium transition-colors cursor-pointer"
                    >
                      Create Free Account
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="hover:text-[#5B46F6] font-medium transition-colors cursor-pointer"
                    >
                      Sign In to Dashboard
                    </button>
                  </li>
                </>
              )}
              {onTrackWaybill && (
                <li>
                  <button
                    type="button"
                    onClick={onTrackWaybill}
                    className="hover:text-[#5B46F6] font-medium transition-colors cursor-pointer"
                  >
                    Track Shipment
                  </button>
                </li>
              )}
              <li>
                <a
                  href={`mailto:${siteContent.supportEmail}`}
                  className="inline-flex items-center gap-1.5 hover:text-[#5B46F6] transition-colors break-all"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0 text-[#5B46F6]" />
                  <span>{siteContent.supportEmail}</span>
                </a>
              </li>
              <li className="flex flex-wrap items-center gap-3 pt-1">
                {siteContent.whatsappUrl && (
                  <a
                    href={siteContent.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E7EB] hover:border-[#5B46F6] hover:text-[#5B46F6] rounded-lg text-xs font-medium transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>
                      WhatsApp
                      {siteContent.whatsappUrl.match(/wa\.me\/(\d+)/)?.[1]
                        ? ` (+${siteContent.whatsappUrl.match(/wa\.me\/(\d+)/)?.[1]})`
                        : ''}
                    </span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {siteContent.telegramUrl && (
                  <a
                    href={siteContent.telegramUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E7EB] hover:border-[#5B46F6] hover:text-[#5B46F6] rounded-lg text-xs font-medium transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegram</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-[#F0F0F2] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B7280]">
          <p>{siteContent.footerCopyright}</p>
          <p className="font-mono text-[11px]">
            Instant Digital Fulfillment &amp; NGN Wallet
          </p>
        </div>
      </div>
    </footer>
  );
};
