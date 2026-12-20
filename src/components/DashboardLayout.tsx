import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Code2,
  CreditCard,
  Film,
  Globe,
  ImageIcon,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  PhoneCall,
  PlayCircle,
  ReceiptText,
  Rocket,
  SlidersHorizontal,
  Users,
  Video,
  Wifi,
  X,
} from 'lucide-react';
import { canAccessAdminPortal, createDefaultSiteContent, formatNGN } from '../lib/domain';
import type { ModuleKey, SiteContentConfig, UserProfile } from '../types/wealthtools';
import { BrandLogo } from './BrandLogo';
import { SiteFooter } from './SiteFooter';

export type DashboardSection =
  | 'overview'
  | 'wallet'
  | 'admin'
  | ModuleKey;

interface DashboardLayoutProps {
  user: UserProfile;
  activeSection: DashboardSection;
  siteContent?: SiteContentConfig;
  canGoBack?: boolean;
  onGoBack?: () => void;
  onSelectSection: (section: DashboardSection) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const MODULE_NAV: Array<{
  id: DashboardSection;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'overview', label: 'Overview', icon: <LayoutGrid className="w-4 h-4" /> },
  { id: 'wallet', label: 'Fund Wallet', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'boost_account', label: 'Boost Account', icon: <Rocket className="w-4 h-4" /> },
  { id: 'receipts', label: 'Receipt Generator', icon: <ReceiptText className="w-4 h-4" /> },
  { id: 'social_logs', label: 'Social Media Accounts', icon: <Users className="w-4 h-4" /> },
  { id: 'tutorials', label: 'Tutorials', icon: <PlayCircle className="w-4 h-4" /> },
  { id: 'foreign_numbers', label: 'Foreign Numbers', icon: <Globe className="w-4 h-4" /> },
  { id: 'esim', label: 'Buy eSIM', icon: <Wifi className="w-4 h-4" /> },
  { id: 'consignment_video', label: 'Consignment Videos', icon: <Video className="w-4 h-4" /> },
  { id: 'ai_video', label: 'AI Voice & Video', icon: <Film className="w-4 h-4" /> },
  { id: 'cargo', label: 'Tracking & Flights', icon: <MapPin className="w-4 h-4" /> },
  { id: 'web_agency', label: 'Web Agency', icon: <Code2 className="w-4 h-4" /> },
  { id: 'support', label: 'Video Call & Install', icon: <PhoneCall className="w-4 h-4" /> },
  { id: 'picture_edit', label: 'Picture Editing', icon: <ImageIcon className="w-4 h-4" /> },
];

const SECTION_TITLES: Record<DashboardSection, string> = {
  overview: 'Dashboard Overview',
  wallet: 'Fund Wallet & Ledger',
  admin: 'Admin Operations Portal',
  boost_account: 'Boost Social Media Account',
  receipts: 'Dynamic Receipt Generator',
  social_logs: 'Social Media Accounts & Logs',
  tutorials: 'Platform Tutorials',
  foreign_numbers: 'Foreign Numbers',
  esim: 'Buy eSIM · Global Profiles',
  consignment_video: 'Consignment Videos',
  ai_video: 'AI Voice Cloning & Lip-Sync',
  cargo: 'Tracking & Flight Tickets',
  flight: 'Flight Ticket Generator',
  web_agency: 'Web Development Agency',
  support: 'Video Call & Software Installation',
  picture_edit: 'Custom Picture Editing',
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  user,
  activeSection,
  siteContent,
  canGoBack = false,
  onGoBack,
  onSelectSection,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const showAdminLink = canAccessAdminPortal(user);
  const site = siteContent || createDefaultSiteContent();

  const handleNavClick = (section: DashboardSection) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  const initials = (user.fullName || 'W').trim().charAt(0).toUpperCase();

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#EBEBEB] w-[260px]">
      <div className="h-16 px-5 border-b border-[#F0F0F2] flex items-center justify-between bg-white">
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="cursor-pointer"
        >
          <BrandLogo size={28} withWordmark siteName={site.siteName} />
        </button>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#525252] hover:text-[#0A0A0A]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User Profile Card right beneath Brand Header matching DailyWebCheck */}
      <div className="px-4 py-3.5 border-b border-[#F0F0F2] flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-[#5B46F6] text-white flex items-center justify-center font-display text-xs font-bold shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#0A0A0A] truncate">{user.fullName}</p>
          <p className="text-[11px] text-[#737373] truncate">{user.email}</p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Workspace modules" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-[#9CA3AF] uppercase">
          Menu
        </p>
        {MODULE_NAV.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-all whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-[#0A0A0A] font-semibold border border-[#E5E7EB] shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
                  : 'text-[#525252] font-medium hover:text-[#0A0A0A] hover:bg-[#F9FAFB]'
              }`}
            >
              <span className={`shrink-0 ${active ? 'text-[#5B46F6]' : 'text-[#6B7280]'}`}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        {showAdminLink && (
          <div className="pt-4 mt-4 border-t border-[#F0F0F2]">
            <button
              type="button"
              onClick={() => handleNavClick('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeSection === 'admin'
                  ? 'bg-[#5B46F6] text-white shadow-[0_6px_16px_rgba(91,70,246,0.25)]'
                  : 'text-[#5B46F6] border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#5B46F6] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Admin Portal</span>
            </button>
          </div>
        )}
      </nav>

      {/* Sign Out Footer matching DailyWebCheck red-outlined button */}
      <div className="p-4 border-t border-[#F0F0F2] bg-white">
        <button
          type="button"
          onClick={onLogout}
          className="w-full h-10 px-3 border border-[#FCA5A5] hover:bg-[#FEF2F2] rounded-xl text-xs font-semibold text-[#DC2626] flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAFB] text-[#0A0A0A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/40"
            />
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 h-full"
            >
              {SidebarContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract matching DailyWebCheck */}
        <header className="h-16 px-3 sm:px-8 border-b border-[#EBEBEB] bg-white flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 sm:min-w-0 sm:flex-1">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 border border-[#E5E5E5] rounded-lg text-[#0A0A0A] shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            {canGoBack && onGoBack && (
              <button
                type="button"
                data-testid="dashboard-back-btn"
                onClick={onGoBack}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 border border-[#E5E7EB] hover:border-[#5B46F6] hover:text-[#5B46F6] bg-[#FAFAFB] text-xs font-semibold text-[#0A0A0A] rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#737373] min-w-0 truncate">
              <span>{site.siteName}</span>
              <span>/</span>
              <span className="font-semibold text-[#0A0A0A] truncate">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 sm:gap-3.5 min-w-0 flex-1 sm:flex-initial sm:max-w-[55%]">
            <span
              data-testid="header-wallet-balance"
              title={formatNGN(user.walletBalance)}
              className="font-mono text-xs sm:text-sm font-bold text-[#5B46F6] tabular-nums truncate min-w-0"
            >
              {formatNGN(user.walletBalance)}
            </span>
            <button
              type="button"
              onClick={() => handleNavClick('wallet')}
              className="px-3 py-1.5 sm:px-4 sm:py-2 bg-[#5B46F6] text-white text-[11px] sm:text-xs font-semibold rounded-full hover:bg-[#4A35E2] shadow-[0_6px_16px_rgba(91,70,246,0.24)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Add Funds
            </button>
          </div>
        </header>

        {site.announcementBanner && (
          <div className="bg-[#EEF2FF] border-b border-[#DDD6FE] px-4 sm:px-8 py-2 text-center text-xs font-medium text-[#4338CA]">
            {site.announcementBanner}
          </div>
        )}

        {/* Animated Module Viewport */}
        <main className="flex-1 p-4 sm:p-8 lg:p-10 max-w-[1200px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>

        <SiteFooter
          variant="dashboard"
          siteContent={site}
          onNavigateSection={handleNavClick}
        />
      </div>
    </div>
  );
};
