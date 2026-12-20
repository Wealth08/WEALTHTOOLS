import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  Globe,
  KeyRound,
  Link2,
  Mail,
  MapPin,
  PlayCircle,
  Plus,
  ReceiptText,
  RefreshCw,
  Rocket,
  Sliders,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  getBoostCategories,
  getEffectiveBoostRate,
} from '../../lib/boost';
import {
  buildTrackingShareUrl,
  CHECKPOINT_TYPE_LABELS,
  copyTextToClipboard,
  CUSTOMS_STATUS_META,
} from '../../lib/cargo';
import {
  applyBulkZeroServicePrice,
  canAccessAdminModule,
  createDefaultPricingConfig,
  createDefaultSiteContent,
  formatNGN,
  scaleForeignCountryPrices,
  scaleForeignServiceSurcharges,
} from '../../lib/domain';
import {
  getAllCountries,
  getStatesForCountry,
  resolveGlobalLocation,
} from '../../lib/geography';
import type {
  AdminPermission,
  BoostServiceItem,
  CargoCheckpointType,
  CargoCustomsStatus,
  CargoShipment,
  EmailNotificationLog,
  ForeignNumberCountry,
  ForeignNumberService,
  ReceiptTemplate,
  ReceiptTemplateType,
  ServiceOrder,
  ServicePricesConfig,
  SiteContentConfig,
  SocialLogCategory,
  TutorialVideo,
  UserProfile,
  WalletFundingRequest,
} from '../../types/wealthtools';

interface AdminPortalProps {
  currentUser: UserProfile;
  onUserBalanceMaybeChanged: () => void;
  onCatalogUpdated?: () => void;
  onPreviewTrackingCode?: (code: string) => void;
}

type AdminTab =
  | 'funding'
  | 'orders'
  | 'cargo'
  | 'templates'
  | 'pricing'
  | 'tutorials'
  | 'cms'
  | 'rbac'
  | 'emails';

const ALL_PERMISSIONS: Array<{ key: AdminPermission; label: string }> = [
  { key: 'funding', label: 'Wallet Funding' },
  { key: 'receipts', label: 'Receipt Templates' },
  { key: 'ai_video', label: 'AI Voice & Video' },
  { key: 'consignment_video', label: 'Consignment Videos' },
  { key: 'cargo', label: 'Cargo Checkpoints' },
  { key: 'flight', label: 'Flight Tickets' },
  { key: 'web_agency', label: 'Web Agency' },
  { key: 'support', label: 'Video Call & Install' },
  { key: 'picture_edit', label: 'Picture Editing' },
  { key: 'social_logs', label: 'Social Media Accounts' },
  { key: 'foreign_numbers', label: 'Foreign Numbers' },
  { key: 'esim', label: 'Buy eSIM' },
  { key: 'boost_account', label: 'Boost Account' },
  { key: 'tutorials', label: 'Video Tutorials' },
  { key: 'site_settings', label: 'Site CMS & Settings' },
];

export const AdminPortal: React.FC<AdminPortalProps> = ({
  currentUser,
  onUserBalanceMaybeChanged,
  onCatalogUpdated,
  onPreviewTrackingCode,
}) => {
  const isSuperAdmin = currentUser.role === 'super_admin';
  const defaultTab: AdminTab = isSuperAdmin || canAccessAdminModule(currentUser, 'funding')
    ? 'funding'
    : canAccessAdminModule(currentUser, 'cargo')
      ? 'cargo'
      : 'orders';

  const [tab, setTab] = useState<AdminTab>(defaultTab);
  const [fundingRequests, setFundingRequests] = useState<WalletFundingRequest[]>([]);
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [shipments, setShipments] = useState<CargoShipment[]>([]);
  const [templates, setTemplates] = useState<ReceiptTemplate[]>([]);
  const [subAdmins, setSubAdmins] = useState<UserProfile[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Cargo checkpoint form state
  const [selectedShipmentId, setSelectedShipmentId] = useState('');
  const [cpLocation, setCpLocation] = useState('');
  const [cpLat, setCpLat] = useState('48.8566');
  const [cpLng, setCpLng] = useState('2.3522');
  const [cpStatusText, setCpStatusText] = useState('');
  const [cpStatus, setCpStatus] = useState<CargoShipment['status']>('at_checkpoint');
  const [cpCheckpointType, setCpCheckpointType] = useState<CargoCheckpointType>('transit_hub');
  const [cpFacilityCode, setCpFacilityCode] = useState('');
  const [cpCustodyHandler, setCpCustodyHandler] = useState('');
  const [cpCustomsStatus, setCpCustomsStatus] = useState<'' | CargoCustomsStatus>('');
  const [cpEstimatedDelivery, setCpEstimatedDelivery] = useState('');
  const [cpHubCountry, setCpHubCountry] = useState('FR');
  const [cpHubState, setCpHubState] = useState('IDF');
  const [copiedCargoCode, setCopiedCargoCode] = useState<string | null>(null);

  // Sub-admin creation form
  const [subName, setSubName] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [subPerms, setSubPerms] = useState<AdminPermission[]>(['cargo']);

  // Receipt template upload form
  const [tplName, setTplName] = useState('');
  const [tplType, setTplType] = useState<ReceiptTemplateType>('binance');
  const [tplBgDataUrl, setTplBgDataUrl] = useState<string | undefined>(undefined);

  // Live Pricing & Inventory Config
  const [servicePricesDraft, setServicePricesDraft] = useState<ServicePricesConfig>(
    () => createDefaultPricingConfig().servicePrices
  );
  const [socialCategoriesDraft, setSocialCategoriesDraft] = useState<SocialLogCategory[]>(
    () => createDefaultPricingConfig().socialCategories
  );
  const [selectedSocialCatId, setSelectedSocialCatId] = useState<string>('google_voice');
  const [socialProductFilter, setSocialProductFilter] = useState<string>('');
  const [foreignCountriesDraft, setForeignCountriesDraft] = useState<ForeignNumberCountry[]>(
    () => createDefaultPricingConfig().foreignCountries
  );
  const [foreignServicesDraft, setForeignServicesDraft] = useState<ForeignNumberService[]>(
    () => createDefaultPricingConfig().foreignServices
  );
  const [foreignCountryFilter, setForeignCountryFilter] = useState<string>('');
  const [foreignCountryLimit, setForeignCountryLimit] = useState<number>(40);
  const [foreignServiceFilter, setForeignServiceFilter] = useState<string>('');
  const [foreignServiceMode, setForeignServiceMode] = useState<'all' | 'priced' | 'zero'>('all');
  const [foreignServiceLimit, setForeignServiceLimit] = useState<number>(60);
  const [bulkZeroPriceInput, setBulkZeroPriceInput] = useState<string>('500');
  const [bulkCountryPercentInput, setBulkCountryPercentInput] = useState<string>('110');
  const [bulkServicePercentInput, setBulkServicePercentInput] = useState<string>('110');
  const [showAddCountry, setShowAddCountry] = useState<boolean>(false);
  const [newCountryCode, setNewCountryCode] = useState<string>('');
  const [newCountryName, setNewCountryName] = useState<string>('');
  const [newCountryDial, setNewCountryDial] = useState<string>('+1');
  const [newCountryFlag, setNewCountryFlag] = useState<string>('🌐');
  const [newCountryPrice, setNewCountryPrice] = useState<string>('4500');
  const [newCountryAvail, setNewCountryAvail] = useState<string>('150');
  const [showAddService, setShowAddService] = useState<boolean>(false);
  const [newServiceId, setNewServiceId] = useState<string>('');
  const [newServiceName, setNewServiceName] = useState<string>('');
  const [newServicePrice, setNewServicePrice] = useState<string>('1000');
  const [savingPricing, setSavingPricing] = useState<string | null>(null);

  // Boost Account Pricing Editor & Acctwave API v2 state
  const [boostCatalog, setBoostCatalog] = useState<BoostServiceItem[]>([]);
  const [boostServiceFilter, setBoostServiceFilter] = useState<string>('');
  const [selectedBoostCategory, setSelectedBoostCategory] = useState<string>('');
  const [acctwaveStatus, setAcctwaveStatus] = useState<{
    configured: boolean;
    source: 'env' | 'admin' | 'none';
    maskedKey: string;
    lastSyncedAt: string | null;
    cachedServicesCount: number;
  } | null>(null);
  const [acctwaveKeyDraft, setAcctwaveKeyDraft] = useState('');
  const [acctwaveBalance, setAcctwaveBalance] = useState<{ balance: number; currency: string } | null>(null);
  const [savingAcctwave, setSavingAcctwave] = useState<string | null>(null);

  // Site CMS & Settings state
  const [siteContentDraft, setSiteContentDraft] = useState<SiteContentConfig>(
    () => createDefaultSiteContent()
  );
  const [savingSiteContent, setSavingSiteContent] = useState(false);
  const [uploadingMediaSlot, setUploadingMediaSlot] = useState<string | null>(null);

  // Tutorial Upload & Management state
  const [tutorialsList, setTutorialsList] = useState<TutorialVideo[]>(
    () => createDefaultPricingConfig().tutorials
  );
  const [tutTitle, setTutTitle] = useState('');
  const [tutCategory, setTutCategory] = useState('Wallet Funding');
  const [tutDuration, setTutDuration] = useState('');
  const [tutDescription, setTutDescription] = useState('');
  const [tutVideoUrl, setTutVideoUrl] = useState('');
  const [tutFileName, setTutFileName] = useState('');
  const [tutVideoDataUrl, setTutVideoDataUrl] = useState<string | undefined>(undefined);
  const [uploadingTut, setUploadingTut] = useState(false);

  // Sub-admin password reset draft
  const [resetPwBySubId, setResetPwBySubId] = useState<Record<string, string>>({});

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [res, catalog, boostRes, acctwaveRes] = await Promise.all([
        api.admin.overview(),
        api.catalog.get(),
        api.catalog.getBoostServices().catch(() => ({ services: [] as BoostServiceItem[] })),
        api.admin.getAcctwaveStatus().catch(() => null),
      ]);
      setFundingRequests(res.fundingRequests);
      setOrders(res.orders);
      setShipments(res.cargoShipments);
      setTemplates(res.receiptTemplates);
      setSubAdmins(res.subAdmins);
      setEmailLogs(res.emailLogs);
      setServicePricesDraft(catalog.servicePrices);
      setSocialCategoriesDraft(catalog.socialCategories);
      setForeignCountriesDraft(catalog.foreignCountries);
      setForeignServicesDraft(catalog.foreignServices);
      setSiteContentDraft(catalog.siteContent || createDefaultSiteContent());
      setTutorialsList(Array.isArray(catalog.tutorials) ? catalog.tutorials : []);
      if (acctwaveRes) {
        setAcctwaveStatus(acctwaveRes);
      }
      if (boostRes.services.length > 0) {
        setBoostCatalog(boostRes.services);
        if (!selectedBoostCategory) {
          setSelectedBoostCategory(boostRes.services[0].category);
        }
      }
      if (
        catalog.socialCategories.length > 0 &&
        !catalog.socialCategories.some((c) => c.id === selectedSocialCatId)
      ) {
        setSelectedSocialCatId(catalog.socialCategories[0].id);
      }
      if (res.cargoShipments.length > 0 && !selectedShipmentId) {
        setSelectedShipmentId(res.cargoShipments[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveAcctwaveKey = async (keyToSave: string) => {
    setError(null);
    setFeedback(null);
    setSavingAcctwave('key');
    try {
      const res = await api.admin.saveAcctwaveKey(keyToSave);
      setAcctwaveStatus({
        configured: res.configured,
        source: res.source,
        maskedKey: res.maskedKey,
        lastSyncedAt: res.lastSyncedAt,
        cachedServicesCount: res.cachedServicesCount,
      });
      if (typeof res.balance === 'number') {
        setAcctwaveBalance({ balance: res.balance, currency: res.currency || 'NGN' });
      }
      setAcctwaveKeyDraft('');
      const boostRes = await api.catalog.getBoostServices();
      if (boostRes.services.length > 0) {
        setBoostCatalog(boostRes.services);
      }
      setFeedback(
        res.configured
          ? `Acctwave API v2 connected (${res.cachedServicesCount.toLocaleString()} live services synced).`
          : 'Admin-saved Acctwave API key cleared.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify Acctwave API key.');
    } finally {
      setSavingAcctwave(null);
    }
  };

  const handleCheckAcctwaveBalance = async () => {
    setError(null);
    setFeedback(null);
    setSavingAcctwave('balance');
    try {
      const bal = await api.admin.getAcctwaveBalance();
      setAcctwaveBalance(bal);
      setFeedback(`Acctwave live balance verified: ${formatNGN(bal.balance)}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to fetch Acctwave balance.');
    } finally {
      setSavingAcctwave(null);
    }
  };

  const handleSyncAcctwaveServices = async () => {
    setError(null);
    setFeedback(null);
    setSavingAcctwave('sync');
    try {
      const res = await api.admin.syncAcctwaveServices();
      const boostRes = await api.catalog.getBoostServices();
      if (boostRes.services.length > 0) {
        setBoostCatalog(boostRes.services);
      }
      setAcctwaveStatus((prev) =>
        prev
          ? { ...prev, lastSyncedAt: res.lastSyncedAt, cachedServicesCount: res.syncedCount }
          : prev
      );
      setFeedback(
        `Synced ${res.syncedCount.toLocaleString()} live services from Acctwave API v2 with tiered pricing.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sync Acctwave catalog.');
    } finally {
      setSavingAcctwave(null);
    }
  };

  const handleApproveFunding = async (id: string) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await api.admin.approveFunding(id);
      setFeedback(
        `Approved funding request ${id}. User wallet credited to ${formatNGN(res.userBalance)}.`
      );
      await loadOverview();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to approve request.');
    }
  };

  const handleRejectFunding = async (id: string) => {
    setError(null);
    setFeedback(null);
    try {
      await api.admin.rejectFunding(id, 'Transfer not confirmed in Kuda statement.');
      setFeedback(`Rejected funding request ${id}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reject request.');
    }
  };

  const handleUploadDeliverable = async (orderId: string, file: File) => {
    setError(null);
    setFeedback(null);
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      try {
        await api.admin.deliverOrder(orderId, {
          deliverableName: file.name,
          deliverableDataUrl: reader.result,
          adminNotes: 'Fulfilled and uploaded by Wealthtools Admin.',
          status: 'completed',
        });
        setFeedback(`Deliverable "${file.name}" uploaded for order ${orderId}.`);
        await loadOverview();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Failed to upload deliverable.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleMarkOrderComplete = async (orderId: string) => {
    setError(null);
    setFeedback(null);
    try {
      await api.admin.deliverOrder(orderId, { status: 'completed' });
      setFeedback(`Order ${orderId} marked as completed.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update order.');
    }
  };

  const handleFillCheckpointFromHub = () => {
    const resolved = resolveGlobalLocation(cpHubCountry, cpHubState);
    setCpLocation(`${resolved.label} Freight Hub`);
    setCpLat(resolved.lat.toFixed(4));
    setCpLng(resolved.lng.toFixed(4));
  };

  const handleCopyCargoShareUrl = async (shipment: CargoShipment) => {
    const url = buildTrackingShareUrl(
      shipment.shareToken || shipment.trackingCode,
      siteContentDraft.trackingBaseUrl
    );
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedCargoCode(shipment.trackingCode);
      setTimeout(
        () => setCopiedCargoCode((prev) => (prev === shipment.trackingCode ? null : prev)),
        2200
      );
    } else {
      setError('Clipboard access was blocked by the browser. Click the URL box and press Ctrl+C / Cmd+C.');
    }
  };

  const handleAddCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!selectedShipmentId) return;
    try {
      const res = await api.admin.addCargoCheckpoint(selectedShipmentId, {
        locationName: cpLocation,
        lat: Number(cpLat),
        lng: Number(cpLng),
        statusText: cpStatusText,
        status: cpStatus,
        facilityCode: cpFacilityCode.trim() || undefined,
        checkpointType: cpCheckpointType,
        custodyHandler: cpCustodyHandler.trim() || undefined,
        customsStatus: cpCustomsStatus || undefined,
        estimatedDelivery: cpEstimatedDelivery.trim() || undefined,
      });
      setFeedback(
        `Checkpoint recorded for ${res.shipment.trackingCode}. ${
          res.shipment.linkExpired ? 'Single-use link is now expired.' : 'Live map updated.'
        }`
      );
      setCpLocation('');
      setCpStatusText('');
      setCpFacilityCode('');
      setCpCustodyHandler('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add cargo checkpoint.');
    }
  };

  const handleCreateSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await api.admin.createSubAdmin({
        fullName: subName,
        email: subEmail,
        password: subPassword,
        permissions: subPerms,
      });
      setFeedback(`Sub-Admin "${res.subAdmin.fullName}" created with ${subPerms.length} module permissions.`);
      setSubName('');
      setSubEmail('');
      setSubPassword('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create sub-admin.');
    }
  };

  const handleToggleSubAdminPerm = async (sub: UserProfile, perm: AdminPermission) => {
    const next = sub.permissions.includes(perm)
      ? sub.permissions.filter((p) => p !== perm)
      : [...sub.permissions, perm];
    try {
      await api.admin.updateSubAdmin(sub.id, next);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update permissions.');
    }
  };

  const handleResetSubAdminPassword = async (sub: UserProfile) => {
    const pw = (resetPwBySubId[sub.id] || '').trim();
    if (pw.length < 6) {
      setError('New Sub-Admin password must be at least 6 characters.');
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      await api.admin.updateSubAdmin(sub.id, sub.permissions, pw);
      setResetPwBySubId((prev) => ({ ...prev, [sub.id]: '' }));
      setFeedback(`Updated password for Sub-Admin "${sub.fullName}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset sub-admin password.');
    }
  };

  const handleDeleteSubAdmin = async (id: string, name: string) => {
    setError(null);
    setFeedback(null);
    try {
      await api.admin.deleteSubAdmin(id);
      setFeedback(`Sub-Admin "${name}" removed.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete sub-admin.');
    }
  };

  const handleSaveSiteContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingSiteContent(true);
    try {
      const res = await api.admin.updateSiteContent(siteContentDraft);
      setSiteContentDraft(res.pricingConfig.siteContent);
      setFeedback('Website copy, bank details, footer & branding updated globally.');
      onCatalogUpdated?.();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save site settings.');
    } finally {
      setSavingSiteContent(false);
    }
  };

  const handleUploadTutorial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!tutTitle.trim()) {
      setError('Please enter a tutorial title.');
      return;
    }
    if (!tutVideoDataUrl && !tutVideoUrl.trim()) {
      setError('Please upload a video file or paste a YouTube / MP4 URL.');
      return;
    }
    setUploadingTut(true);
    try {
      const res = await api.admin.uploadTutorial({
        title: tutTitle.trim(),
        category: tutCategory.trim() || 'General Guide',
        durationLabel: tutDuration.trim() || undefined,
        description: tutDescription.trim(),
        videoUrl: tutVideoUrl.trim() || undefined,
        videoDataUrl: tutVideoDataUrl,
        fileName: tutFileName || undefined,
      });
      setTutorialsList(res.pricingConfig.tutorials);
      setFeedback(`Tutorial "${res.tutorial.title}" published to the Tutorials screen.`);
      setTutTitle('');
      setTutDuration('');
      setTutDescription('');
      setTutVideoUrl('');
      setTutFileName('');
      setTutVideoDataUrl(undefined);
      onCatalogUpdated?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to publish tutorial video.');
    } finally {
      setUploadingTut(false);
    }
  };

  const handleDeleteTutorial = async (id: string, title: string) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await api.admin.deleteTutorial(id);
      setTutorialsList(res.pricingConfig.tutorials);
      setFeedback(`Removed tutorial "${title}".`);
      onCatalogUpdated?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete tutorial.');
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await api.admin.createTemplate({
        name: tplName,
        templateType: tplType,
        backgroundDataUrl: tplBgDataUrl,
      });
      setFeedback(`Template "${res.template.name}" saved to receipt-templates.`);
      setTplName('');
      setTplBgDataUrl(undefined);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save template.');
    }
  };

  const handleSaveServicePrices = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingPricing('services');
    try {
      const res = await api.admin.updateServicePrices(servicePricesDraft);
      setServicePricesDraft(res.pricingConfig.servicePrices);
      setFeedback('Platform service prices saved and published across all user modules.');
      onCatalogUpdated?.();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update service prices.');
    } finally {
      setSavingPricing(null);
    }
  };

  const handleSaveSocialCategory = async () => {
    const activeCat = socialCategoriesDraft.find((c) => c.id === selectedSocialCatId);
    if (!activeCat) return;
    setError(null);
    setFeedback(null);
    setSavingPricing('social');
    try {
      const res = await api.admin.updateSocialCatalog(activeCat.id, activeCat.products);
      setSocialCategoriesDraft(res.pricingConfig.socialCategories);
      setFeedback(`Updated prices & stock for "${activeCat.name}".`);
      onCatalogUpdated?.();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update social media catalog.');
    } finally {
      setSavingPricing(null);
    }
  };

  const handleSaveForeignPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingPricing('foreign');
    try {
      const res = await api.admin.updateForeignPricing({
        foreignCountries: foreignCountriesDraft,
        foreignServices: foreignServicesDraft,
      });
      setForeignCountriesDraft(res.pricingConfig.foreignCountries);
      setForeignServicesDraft(res.pricingConfig.foreignServices);
      setFeedback('Foreign number country prices & platform surcharges saved.');
      onCatalogUpdated?.();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update foreign number prices.');
    } finally {
      setSavingPricing(null);
    }
  };

  const handleSaveBoostPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingPricing('boost');
    try {
      const res = await api.admin.updateBoostPricing({
        boostRatePercent: servicePricesDraft.boostRatePercent ?? 100,
        boostCategoryMultipliers: servicePricesDraft.boostCategoryMultipliers || {},
        boostServiceOverrides: servicePricesDraft.boostServiceOverrides || {},
      });
      setServicePricesDraft(res.pricingConfig.servicePrices);
      setFeedback('Boost Account rates, category multipliers, and service overrides saved live.');
      onCatalogUpdated?.();
      onUserBalanceMaybeChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update Boost pricing.');
    } finally {
      setSavingPricing(null);
    }
  };

  const handleUploadShowcaseFile = (
    slot: 'consignment_video' | 'picture_before' | 'picture_after',
    file: File
  ) => {
    setError(null);
    setFeedback(null);
    if (file.size > 40 * 1024 * 1024) {
      setError('File exceeds 40MB upload limit.');
      return;
    }
    setUploadingMediaSlot(slot);
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') {
        setUploadingMediaSlot(null);
        return;
      }
      try {
        const res = await api.admin.uploadShowcaseMedia({
          slot,
          fileName: file.name,
          dataUrl: reader.result,
          title:
            slot === 'consignment_video'
              ? siteContentDraft.consignmentShowcaseTitle
              : siteContentDraft.pictureShowcaseTitle,
        });
        setSiteContentDraft(res.pricingConfig.siteContent);
        setFeedback(
          slot === 'consignment_video'
            ? `Uploaded Consignment Showcase Video "${file.name}". Placeholder replaced live.`
            : slot === 'picture_before'
              ? `Uploaded Picture Studio Before image "${file.name}".`
              : `Uploaded Picture Studio After image "${file.name}".`
        );
        onCatalogUpdated?.();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to upload media showcase file.');
      } finally {
        setUploadingMediaSlot(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const canManagePricing =
    isSuperAdmin ||
    canAccessAdminModule(currentUser, 'social_logs') ||
    canAccessAdminModule(currentUser, 'foreign_numbers') ||
    canAccessAdminModule(currentUser, 'boost_account') ||
    canAccessAdminModule(currentUser, 'esim') ||
    canAccessAdminModule(currentUser, 'receipts');

  const canManageTutorials = isSuperAdmin || canAccessAdminModule(currentUser, 'tutorials');
  const canManageSiteCms =
    isSuperAdmin ||
    canAccessAdminModule(currentUser, 'site_settings') ||
    canAccessAdminModule(currentUser, 'consignment_video') ||
    canAccessAdminModule(currentUser, 'picture_edit');

  const visibleTabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    ...(canAccessAdminModule(currentUser, 'funding')
      ? [{ id: 'funding' as const, label: 'Funding Approvals', icon: <Wallet className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'orders', label: 'Orders & Deliverables', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    ...(canAccessAdminModule(currentUser, 'cargo')
      ? [{ id: 'cargo' as const, label: 'Cargo Checkpoints', icon: <MapPin className="w-3.5 h-3.5" /> }]
      : []),
    ...(canAccessAdminModule(currentUser, 'receipts')
      ? [{ id: 'templates' as const, label: 'Receipt Templates', icon: <ReceiptText className="w-3.5 h-3.5" /> }]
      : []),
    ...(canManagePricing
      ? [{ id: 'pricing' as const, label: 'Pricing & Inventory', icon: <Tag className="w-3.5 h-3.5" /> }]
      : []),
    ...(canManageTutorials
      ? [{ id: 'tutorials' as const, label: 'Tutorials', icon: <PlayCircle className="w-3.5 h-3.5" /> }]
      : []),
    ...(canManageSiteCms
      ? [{ id: 'cms' as const, label: 'Site CMS & Settings', icon: <Sliders className="w-3.5 h-3.5" /> }]
      : []),
    ...(isSuperAdmin
      ? [
          { id: 'rbac' as const, label: 'Sub-Admin RBAC', icon: <Users className="w-3.5 h-3.5" /> },
          { id: 'emails' as const, label: 'Email Alerts', icon: <Mail className="w-3.5 h-3.5" /> },
        ]
      : []),
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="text-xs font-mono text-[#5B46F6] font-semibold">
            Protected Admin Portal · Role: {currentUser.role.replace('_', ' ').toUpperCase()}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A] mt-1">
            Operations &amp; RBAC Console
          </h1>
        </div>
        <div className="inline-flex flex-wrap gap-1 p-1 bg-[#F4F5F7] rounded-xl">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-[#5B46F6] shadow-xs font-semibold'
                  : 'text-[#525252] hover:text-[#0A0A0A]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46]">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="p-8 border border-[#E5E5E5] rounded-lg text-xs text-[#737373]">
          Loading protected admin data...
        </div>
      ) : (
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.14 }}
        >
          {/* TAB 1: WALLET FUNDING APPROVALS */}
          {tab === 'funding' && (
            <div className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">
                  Kuda Bank Funding Verification Queue
                </h2>
                <span className="font-mono text-xs font-semibold text-[#5B46F6] tabular-nums">
                  {fundingRequests.filter((f) => f.status === 'pending').length} pending
                </span>
              </div>
              {fundingRequests.length === 0 ? (
                <div className="p-8 text-xs text-[#737373]">No funding requests found.</div>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {fundingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
                          <span className="font-mono text-base font-bold text-[#0A0A0A] tabular-nums break-all min-w-0">
                            {formatNGN(req.amount)}
                          </span>
                          <span
                            className={`font-mono text-[11px] uppercase px-2 py-0.5 rounded-full font-semibold shrink-0 ${
                              req.status === 'approved'
                                ? 'bg-[#ECFDF5] text-[#059669]'
                                : req.status === 'rejected'
                                  ? 'bg-[#FEF2F2] text-[#DC2626]'
                                  : 'bg-[#F5F3FF] text-[#5B46F6]'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#0A0A0A] break-words">
                          {req.userName} · <span className="text-[#525252]">{req.userEmail}</span>
                        </p>
                        <p className="text-xs font-mono text-[#737373] break-all">
                          Ref: {req.senderReference} · {new Date(req.createdAt).toLocaleString()}
                        </p>
                      </div>

                      {req.status === 'pending' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleApproveFunding(req.id)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#059669] text-white text-xs font-semibold rounded-lg hover:bg-[#047857] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRejectFunding(req.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#FCA5A5] hover:bg-[#FEF2F2] text-xs font-semibold text-[#DC2626] rounded-lg cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ORDERS & DELIVERABLES */}
          {tab === 'orders' && (
            <div className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">
                  Module Orders &amp; Deliverables Fulfillment
                </h2>
                <span className="font-mono text-xs font-semibold text-[#5B46F6] tabular-nums">
                  {orders.length} accessible
                </span>
              </div>
              {orders.length === 0 ? (
                <div className="p-8 text-xs text-[#737373]">
                  No orders available for your assigned module permissions.
                </div>
              ) : (
                <div className="divide-y divide-[#E5E7EB]">
                  {orders.map((ord) => (
                    <div key={ord.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1 max-w-2xl min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                          <span className="font-mono font-bold text-[#0A0A0A]">{ord.id}</span>
                          <span className="text-[#525252]">·</span>
                          <span className="font-medium text-[#0A0A0A] break-words">{ord.serviceName}</span>
                          <span className="text-[#525252]">·</span>
                          <span className="font-mono text-[#5B46F6] font-semibold tabular-nums break-all">
                            {formatNGN(ord.amountPaid)}
                          </span>
                        </div>
                        <p className="text-xs text-[#525252]">
                          Client: {ord.userEmail} · Status:{' '}
                          <span
                            className={`font-mono uppercase font-semibold ${
                              ord.status === 'completed' ? 'text-[#059669]' : 'text-[#5B46F6]'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </p>
                        {ord.userUploadName && (
                          <div className="flex items-center gap-2.5 pt-1">
                            {ord.userUploadDataUrl && ord.userUploadDataUrl.startsWith('data:image/') && (
                              <img
                                src={ord.userUploadDataUrl}
                                alt={ord.userUploadName}
                                className="w-10 h-10 rounded border border-[#E5E7EB] object-cover shrink-0"
                              />
                            )}
                            <p className="text-xs font-mono text-[#737373]">
                              User Upload: {ord.userUploadName}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(ord.module === 'ai_video' ||
                          ord.module === 'consignment_video' ||
                          ord.module === 'picture_edit' ||
                          ord.module === 'social_logs') && (
                          <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#5B46F6] bg-white hover:bg-[#F5F3FF] text-xs font-semibold text-[#5B46F6] rounded-lg cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {ord.adminDeliverableName
                                ? `Uploaded: ${ord.adminDeliverableName}`
                                : ord.module === 'consignment_video' || ord.module === 'ai_video'
                                  ? 'Upload Finished Video'
                                  : ord.module === 'picture_edit'
                                    ? 'Upload Edited Image'
                                    : 'Upload Deliverable'}
                            </span>
                            <input
                              type="file"
                              accept={
                                ord.module === 'consignment_video' || ord.module === 'ai_video'
                                  ? 'video/mp4,video/webm,video/quicktime,video/*'
                                  : ord.module === 'picture_edit'
                                    ? 'image/*'
                                    : undefined
                              }
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadDeliverable(ord.id, f);
                              }}
                              className="sr-only"
                            />
                          </label>
                        )}
                        {ord.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleMarkOrderComplete(ord.id)}
                            className="px-3.5 py-2 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CARGO CHECKPOINTS */}
          {tab === 'cargo' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleAddCheckpoint}
                className="lg:col-span-6 border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                  Append Cargo Checkpoint
                </h2>

                <div className="space-y-1.5">
                  <label htmlFor="cp-ship" className="block text-xs font-medium text-[#0A0A0A]">
                    Select Waybill
                  </label>
                  <select
                    id="cp-ship"
                    value={selectedShipmentId}
                    onChange={(e) => setSelectedShipmentId(e.target.value)}
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white font-mono focus:outline-none focus:border-[#5B46F6]"
                  >
                    {shipments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.trackingCode} — {s.originLabel} → {s.destinationLabel} ({s.status})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Quick Global Hub Coordinate Filler */}
                <div className="p-3 border border-[#E5E7EB] bg-[#FAFAFC] rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0A0A0A]">Quick Hub Coordinate Lookup</span>
                    <button
                      type="button"
                      onClick={handleFillCheckpointFromHub}
                      className="px-2.5 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] text-[11px] font-semibold text-[#5B46F6] rounded-md cursor-pointer"
                    >
                      Fill Hub Coords
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      aria-label="Hub country"
                      value={cpHubCountry}
                      onChange={(e) => {
                        const iso = e.target.value;
                        setCpHubCountry(iso);
                        const sts = getStatesForCountry(iso);
                        setCpHubState(sts[0]?.isoCode || '');
                      }}
                      className="h-9 px-2.5 border border-[#E5E7EB] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
                    >
                      {getAllCountries().map((c) => (
                        <option key={c.isoCode} value={c.isoCode}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Hub state or region"
                      value={cpHubState}
                      onChange={(e) => setCpHubState(e.target.value)}
                      disabled={getStatesForCountry(cpHubCountry).length === 0}
                      className="h-9 px-2.5 border border-[#E5E7EB] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6] disabled:bg-[#F3F4F6]"
                    >
                      {getStatesForCountry(cpHubCountry).length === 0 ? (
                        <option value="">Capital / Main Hub</option>
                      ) : (
                        getStatesForCountry(cpHubCountry).map((st) => (
                          <option key={`${st.countryCode}-${st.isoCode}`} value={st.isoCode}>
                            {st.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cp-loc" className="block text-xs font-medium text-[#0A0A0A]">
                    Checkpoint Location Name
                  </label>
                  <input
                    id="cp-loc"
                    type="text"
                    required
                    value={cpLocation}
                    onChange={(e) => setCpLocation(e.target.value)}
                    placeholder="Paris Charles de Gaulle Freight Hub"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="cp-lat" className="block text-xs font-medium text-[#0A0A0A]">
                      Latitude
                    </label>
                    <input
                      id="cp-lat"
                      type="number"
                      step="any"
                      required
                      value={cpLat}
                      onChange={(e) => setCpLat(e.target.value)}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cp-lng" className="block text-xs font-medium text-[#0A0A0A]">
                      Longitude
                    </label>
                    <input
                      id="cp-lng"
                      type="number"
                      step="any"
                      required
                      value={cpLng}
                      onChange={(e) => setCpLng(e.target.value)}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="cp-type" className="block text-xs font-medium text-[#0A0A0A]">
                      Checkpoint Scan Type
                    </label>
                    <select
                      id="cp-type"
                      value={cpCheckpointType}
                      onChange={(e) => setCpCheckpointType(e.target.value as CargoCheckpointType)}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                    >
                      {(Object.keys(CHECKPOINT_TYPE_LABELS) as CargoCheckpointType[]).map((k) => (
                        <option key={k} value={k}>
                          {CHECKPOINT_TYPE_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cp-facility" className="block text-xs font-medium text-[#0A0A0A]">
                      Facility / Hub Code
                    </label>
                    <input
                      id="cp-facility"
                      type="text"
                      value={cpFacilityCode}
                      onChange={(e) => setCpFacilityCode(e.target.value)}
                      placeholder="CDG-HUB1"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="cp-status" className="block text-xs font-medium text-[#0A0A0A]">
                      Shipment Status
                    </label>
                    <select
                      id="cp-status"
                      value={cpStatus}
                      onChange={(e) => setCpStatus(e.target.value as CargoShipment['status'])}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                    >
                      <option value="in_transit">In Transit</option>
                      <option value="at_checkpoint">At Checkpoint</option>
                      <option value="out_for_delivery">Out for Delivery</option>
                      <option value="delivered">Delivered (Expires Single-Use Link)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cp-customs" className="block text-xs font-medium text-[#0A0A0A]">
                      Customs Clearance Status
                    </label>
                    <select
                      id="cp-customs"
                      value={cpCustomsStatus}
                      onChange={(e) => setCpCustomsStatus(e.target.value as '' | CargoCustomsStatus)}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                    >
                      <option value="">Keep current customs status</option>
                      {(Object.keys(CUSTOMS_STATUS_META) as CargoCustomsStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {CUSTOMS_STATUS_META[k].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="cp-handler" className="block text-xs font-medium text-[#0A0A0A]">
                      Custody Handler (Optional)
                    </label>
                    <input
                      id="cp-handler"
                      type="text"
                      value={cpCustodyHandler}
                      onChange={(e) => setCpCustodyHandler(e.target.value)}
                      placeholder="EuroCargo Handling Desk"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cp-eta" className="block text-xs font-medium text-[#0A0A0A]">
                      Estimated Delivery Window (Optional)
                    </label>
                    <input
                      id="cp-eta"
                      type="text"
                      value={cpEstimatedDelivery}
                      onChange={(e) => setCpEstimatedDelivery(e.target.value)}
                      placeholder="Dec 10, 2026 · 14:00 GMT"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cp-text" className="block text-xs font-medium text-[#0A0A0A]">
                    Status Update Message
                  </label>
                  <textarea
                    id="cp-text"
                    rows={3}
                    required
                    value={cpStatusText}
                    onChange={(e) => setCpStatusText(e.target.value)}
                    placeholder="Customs clearance completed. Dispatched to local courier."
                    className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full h-10 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] cursor-pointer"
                >
                  Publish Waypoint to Live Map
                </button>
              </form>

              <div className="lg:col-span-6 border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">Tracked Shipments</h2>
                  <span className="font-mono text-xs text-[#5B46F6] tabular-nums">{shipments.length}</span>
                </div>
                <div className="divide-y divide-[#E5E7EB]">
                  {shipments.map((s) => {
                    const shareUrl = buildTrackingShareUrl(
                      s.shareToken || s.trackingCode,
                      siteContentDraft.trackingBaseUrl
                    );
                    return (
                      <div key={s.id} className="p-4 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="font-mono font-bold text-[#0A0A0A]">{s.trackingCode}</p>
                            <p className="text-[#525252] mt-0.5">
                              {s.companyName} · {s.originLabel} → {s.destinationLabel}
                            </p>
                            <p className="text-[11px] text-[#737373] mt-0.5">
                              {s.waypoints.length} stops · {s.planType === 'single_use' ? 'Single-Use' : 'Persistent'}
                            </p>
                          </div>
                          <span
                            className={`font-mono uppercase font-semibold shrink-0 ${
                              s.linkExpired ? 'text-[#DC2626]' : 'text-[#5B46F6]'
                            }`}
                          >
                            {s.linkExpired ? 'EXPIRED' : s.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F0F2]">
                          <div className="inline-flex items-center gap-1.5 flex-1 min-w-[180px] max-w-[300px]">
                            <Link2 className="w-3 h-3 text-[#737373] shrink-0" />
                            <input
                              type="text"
                              readOnly
                              aria-label={`Shareable tracking URL for ${s.trackingCode}`}
                              value={shareUrl}
                              onClick={(e) => e.currentTarget.select()}
                              className="w-full bg-transparent font-mono text-[11px] text-[#525252] focus:outline-none select-all"
                            />
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyCargoShareUrl(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#0A0A0A] cursor-pointer"
                            >
                              {copiedCargoCode === s.trackingCode ? (
                                <>
                                  <Check className="w-3 h-3 text-[#059669]" />
                                  <span className="text-[#059669]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3 text-[#5B46F6]" />
                                  <span>Copy Link</span>
                                </>
                              )}
                            </button>
                            {(siteContentDraft.trackingBaseUrl || '').trim() || !onPreviewTrackingCode ? (
                              <a
                                href={shareUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F5F3FF] border border-[#DDD6FE] rounded text-[11px] font-semibold text-[#5B46F6] hover:bg-[#5B46F6] hover:text-white transition-colors"
                              >
                                <span>Preview</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewTrackingCode(s.shareToken || s.trackingCode)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F5F3FF] border border-[#DDD6FE] rounded text-[11px] font-semibold text-[#5B46F6] hover:bg-[#5B46F6] hover:text-white transition-colors cursor-pointer"
                              >
                                <span>Preview</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: RECEIPT TEMPLATES */}
          {tab === 'templates' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateTemplate}
                className="lg:col-span-5 border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                  Upload Blank Receipt Template
                </h2>
                <div className="space-y-1.5">
                  <label htmlFor="tpl-name" className="block text-xs font-medium text-[#0A0A0A]">
                    Template Name
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    required
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Binance VIP Withdrawal Sheet"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="tpl-type" className="block text-xs font-medium text-[#0A0A0A]">
                    Dynamic Form Schema
                  </label>
                  <select
                    id="tpl-type"
                    value={tplType}
                    onChange={(e) => setTplType(e.target.value as ReceiptTemplateType)}
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                  >
                    <option value="binance">Binance</option>
                    <option value="okx">OKX Wallet</option>
                    <option value="cashapp">CashApp</option>
                    <option value="trustwallet">Trust Wallet</option>
                    <option value="coinbase">Coinbase</option>
                    <option value="paypal">PayPal</option>
                    <option value="venmo">Venmo</option>
                    <option value="zelle">Zelle</option>
                    <option value="gcash">GCash</option>
                    <option value="bank_transfer">Bank Transfer Receipt</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="tpl-file" className="block text-xs font-medium text-[#0A0A0A]">
                    Blank Template Image (Optional)
                  </label>
                  <input
                    id="tpl-file"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => {
                        if (typeof r.result === 'string') setTplBgDataUrl(r.result);
                      };
                      r.readAsDataURL(f);
                    }}
                    className="block w-full text-xs text-[#525252]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full h-10 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] cursor-pointer"
                >
                  Save to receipt-templates
                </button>
              </form>

              <div className="lg:col-span-7 border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB]">
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">Active Receipt Templates</h2>
                </div>
                <div className="divide-y divide-[#E5E7EB]">
                  {templates.map((t) => (
                    <div key={t.id} className="p-4 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-[#0A0A0A]">{t.name}</p>
                        <p className="font-mono text-[#737373] mt-0.5">
                          {t.templateType} · {t.coordinateMap.length} mapped X/Y fields
                        </p>
                      </div>
                      <span className="font-mono text-[#5B46F6] font-semibold">
                        {t.canvasWidth}×{t.canvasHeight}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4.5: PRICING & INVENTORY */}
          {tab === 'pricing' && canManagePricing && (
            <div className="space-y-8">
              {/* 1. Platform Service Prices */}
              <form
                onSubmit={handleSaveServicePrices}
                className="border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F2] pb-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                      Platform Service Prices (NGN)
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Changes take effect immediately on Overview cards, module checkouts, and wallet debits.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPricing === 'services'}
                    className="px-4 py-2.5 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {savingPricing === 'services' ? 'Saving...' : 'Save Service Prices'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { key: 'receipt', label: 'Dynamic Receipt (₦)' },
                    { key: 'flight_ticket', label: 'Flight Ticket Pass (₦)' },
                    { key: 'consignment_video', label: 'Consignment Video (₦)' },
                    { key: 'ai_video', label: 'AI Voice & Lip-Sync (₦)' },
                    { key: 'cargo_single_use', label: 'Cargo Single-Use Waybill (₦)' },
                    { key: 'cargo_custom_build', label: 'Cargo Custom Portal (₦)' },
                    { key: 'picture_edit', label: 'Custom Picture Edit (₦)' },
                    { key: 'esimRatePercent', label: 'Global eSIM Plan Rate (%)' },
                  ].map((field) => (
                    <div key={field.key} className="space-y-1.5">
                      <label
                        htmlFor={`adm-svc-${field.key}`}
                        className="block text-xs font-medium text-[#0A0A0A]"
                      >
                        {field.label}
                      </label>
                      <input
                        id={`adm-svc-${field.key}`}
                        type="number"
                        min={10}
                        step={50}
                        value={Number(
                          servicePricesDraft[
                            field.key as
                              | 'receipt'
                              | 'flight_ticket'
                              | 'ai_video'
                              | 'consignment_video'
                              | 'cargo_single_use'
                              | 'cargo_custom_build'
                              | 'picture_edit'
                              | 'esimRatePercent'
                          ] ?? 0
                        )}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setServicePricesDraft((prev) => ({ ...prev, [field.key]: val }));
                        }}
                        className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#F0F0F2] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {(
                    [
                      { key: 'ecommerce', label: 'Web Agency · E-commerce (₦)' },
                      { key: 'corporate', label: 'Web Agency · Corporate (₦)' },
                      { key: 'logistics', label: 'Web Agency · Logistics (₦)' },
                      { key: 'custom', label: 'Web Agency · Custom App (₦)' },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="space-y-1.5">
                      <label
                        htmlFor={`adm-web-${item.key}`}
                        className="block text-xs font-medium text-[#0A0A0A]"
                      >
                        {item.label}
                      </label>
                      <input
                        id={`adm-web-${item.key}`}
                        type="number"
                        min={1000}
                        step={500}
                        value={servicePricesDraft.web_agency[item.key]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setServicePricesDraft((prev) => ({
                            ...prev,
                            web_agency: { ...prev.web_agency, [item.key]: val },
                          }));
                        }}
                        className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-[#F0F0F2] grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(
                    [
                      { key: 'standard_call', label: 'Support · Standard Video Call (₦)' },
                      { key: 'face_install', label: 'Support · Face Software Install (₦)' },
                      { key: 'full_body_install', label: 'Support · Full-Body Software Install (₦)' },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="space-y-1.5">
                      <label
                        htmlFor={`adm-sup-${item.key}`}
                        className="block text-xs font-medium text-[#0A0A0A]"
                      >
                        {item.label}
                      </label>
                      <input
                        id={`adm-sup-${item.key}`}
                        type="number"
                        min={1000}
                        step={500}
                        value={servicePricesDraft.support[item.key]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setServicePricesDraft((prev) => ({
                            ...prev,
                            support: { ...prev.support, [item.key]: val },
                          }));
                        }}
                        className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                    </div>
                  ))}
                </div>
              </form>

              {/* 2. Social Media Accounts Pricing & Stock */}
              {(() => {
                const selectedCat =
                  socialCategoriesDraft.find((c) => c.id === selectedSocialCatId) ||
                  socialCategoriesDraft[0];
                const filteredProducts = selectedCat
                  ? selectedCat.products.filter((p) => {
                      const q = socialProductFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        p.title.toLowerCase().includes(q) ||
                        p.subLabel.toLowerCase().includes(q)
                      );
                    })
                  : [];

                return (
                  <div className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
                    <div className="p-6 border-b border-[#F0F0F2] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                          Social Media Accounts Catalog (Price &amp; Stock)
                        </h2>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          Select any of the {socialCategoriesDraft.length} account categories to edit per-unit NGN prices and available stock.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          aria-label="Select social media category"
                          value={selectedCat?.id || ''}
                          onChange={(e) => setSelectedSocialCatId(e.target.value)}
                          className="h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs font-semibold bg-white focus:outline-none focus:border-[#5B46F6]"
                        >
                          {socialCategoriesDraft.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name} ({cat.products.length})
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={socialProductFilter}
                          onChange={(e) => setSocialProductFilter(e.target.value)}
                          placeholder="Filter listings..."
                          className="h-10 px-3 border border-[#E5E7EB] rounded-xl text-xs focus:outline-none focus:border-[#5B46F6]"
                        />
                        <button
                          type="button"
                          disabled={savingPricing === 'social'}
                          onClick={handleSaveSocialCategory}
                          className="px-4 h-10 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {savingPricing === 'social' ? 'Saving...' : 'Save Category Prices & Stock'}
                        </button>
                      </div>
                    </div>

                    {selectedCat && (
                      <div className="divide-y divide-[#F0F0F2]">
                        {filteredProducts.map((prod) => (
                          <div
                            key={prod.id}
                            className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="min-w-0 max-w-2xl">
                              <p className="text-sm font-semibold text-[#0A0A0A] leading-snug">
                                {prod.title}
                              </p>
                              <p className="text-xs text-[#6B7280] mt-1">
                                <span className="font-mono text-[#5B46F6] font-medium">{prod.subLabel}</span>
                                {' · '}
                                {prod.specs}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <div className="space-y-1">
                                <label
                                  htmlFor={`adm-prod-price-${prod.id}`}
                                  className="block text-[11px] font-medium text-[#6B7280]"
                                >
                                  Price (₦)
                                </label>
                                <input
                                  id={`adm-prod-price-${prod.id}`}
                                  type="number"
                                  min={100}
                                  step={10}
                                  value={prod.price}
                                  onChange={(e) => {
                                    const nextPrice = Math.max(0, Number(e.target.value) || 0);
                                    setSocialCategoriesDraft((prev) =>
                                      prev.map((c) =>
                                        c.id !== selectedCat.id
                                          ? c
                                          : {
                                              ...c,
                                              products: c.products.map((item) =>
                                                item.id === prod.id
                                                  ? { ...item, price: nextPrice }
                                                  : item
                                              ),
                                            }
                                      )
                                    );
                                  }}
                                  className="w-32 h-9 px-2.5 border border-[#E5E7EB] rounded-lg text-xs font-mono font-semibold focus:outline-none focus:border-[#5B46F6]"
                                />
                              </div>
                              <div className="space-y-1">
                                <label
                                  htmlFor={`adm-prod-stock-${prod.id}`}
                                  className="block text-[11px] font-medium text-[#6B7280]"
                                >
                                  Stock Qty
                                </label>
                                <input
                                  id={`adm-prod-stock-${prod.id}`}
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={prod.stock}
                                  onChange={(e) => {
                                    const nextStock = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                    setSocialCategoriesDraft((prev) =>
                                      prev.map((c) =>
                                        c.id !== selectedCat.id
                                          ? c
                                          : {
                                              ...c,
                                              products: c.products.map((item) =>
                                                item.id === prod.id
                                                  ? { ...item, stock: nextStock }
                                                  : item
                                              ),
                                            }
                                      )
                                    );
                                  }}
                                  className="w-24 h-9 px-2.5 border border-[#E5E7EB] rounded-lg text-xs font-mono font-semibold focus:outline-none focus:border-[#5B46F6]"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3. Foreign Numbers & Service Provider Surcharges */}
              <form
                noValidate
                onSubmit={handleSaveForeignPricing}
                className="border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F2] pb-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#5B46F6]" />
                      <span>Foreign Numbers &amp; Service Provider Surcharges</span>
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Edit country names, dial codes, OTP base prices, stock ({foreignCountriesDraft.length} countries), and all service provider names &amp; surcharges ({foreignServicesDraft.length.toLocaleString()} providers).
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPricing === 'foreign'}
                    className="px-4 py-2.5 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {savingPricing === 'foreign' ? 'Saving...' : 'Save Foreign Number Prices'}
                  </button>
                </div>

                {/* Bulk Admin Pricing Tools */}
                <div className="p-4 border border-[#E5E7EB] bg-[#FAFAFF] rounded-xl grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="adm-fn-bulk-zero" className="block text-[11px] font-semibold text-[#0A0A0A]">
                      Set All ₦0 Providers To (₦)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="adm-fn-bulk-zero"
                        type="number"
                        min={0}
                        step={1}
                        value={bulkZeroPriceInput}
                        onChange={(e) => setBulkZeroPriceInput(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const target = Math.max(0, Number(bulkZeroPriceInput) || 0);
                          setForeignServicesDraft((prev) => applyBulkZeroServicePrice(prev, target));
                          setFeedback(`Updated zero-priced providers to ${formatNGN(target)} in draft. Click "Save Foreign Number Prices" to publish.`);
                        }}
                        className="px-3 h-9 border border-[#5B46F6] text-[#5B46F6] hover:bg-[#EEF2FF] text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="adm-fn-scale-country" className="block text-[11px] font-semibold text-[#0A0A0A]">
                      Scale Country Prices (%)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="adm-fn-scale-country"
                        type="number"
                        min={10}
                        step={5}
                        value={bulkCountryPercentInput}
                        onChange={(e) => setBulkCountryPercentInput(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const pct = Math.max(1, Number(bulkCountryPercentInput) || 100);
                          setForeignCountriesDraft((prev) => scaleForeignCountryPrices(prev, pct));
                          setFeedback(`Scaled all country base prices by ${pct}% in draft. Click "Save Foreign Number Prices" to publish.`);
                        }}
                        className="px-3 h-9 border border-[#5B46F6] text-[#5B46F6] hover:bg-[#EEF2FF] text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                      >
                        Scale %
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="adm-fn-scale-svc" className="block text-[11px] font-semibold text-[#0A0A0A]">
                      Scale Provider Surcharges (%)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="adm-fn-scale-svc"
                        type="number"
                        min={10}
                        step={5}
                        value={bulkServicePercentInput}
                        onChange={(e) => setBulkServicePercentInput(e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const pct = Math.max(1, Number(bulkServicePercentInput) || 100);
                          setForeignServicesDraft((prev) => scaleForeignServiceSurcharges(prev, pct));
                          setFeedback(`Scaled all provider surcharges by ${pct}% in draft. Click "Save Foreign Number Prices" to publish.`);
                        }}
                        className="px-3 h-9 border border-[#5B46F6] text-[#5B46F6] hover:bg-[#EEF2FF] text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                      >
                        Scale %
                      </button>
                    </div>
                  </div>
                </div>

                {/* Countries Section */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-xs font-bold text-[#0A0A0A]">
                        Country OTP Pricing ({foreignCountriesDraft.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAddCountry((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#EEF2FF] text-[#5B46F6] rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Country</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={foreignCountryFilter}
                      onChange={(e) => setForeignCountryFilter(e.target.value)}
                      placeholder="Filter countries (e.g. United States, US_V, +44)..."
                      className="h-9 px-3 border border-[#E5E7EB] rounded-lg text-xs w-full sm:w-72 focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>

                  {showAddCountry && (
                    <div className="p-4 border border-[#DDD6FE] bg-[#FAFAFF] rounded-xl grid grid-cols-2 sm:grid-cols-8 gap-2.5 items-end">
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">Flag</label>
                        <input
                          type="text"
                          value={newCountryFlag}
                          onChange={(e) => setNewCountryFlag(e.target.value)}
                          placeholder="🇨🇦"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs text-center"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">Code</label>
                        <input
                          type="text"
                          value={newCountryCode}
                          onChange={(e) => setNewCountryCode(e.target.value.toUpperCase())}
                          placeholder="CA_V"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] text-[#525252]">Country Name</label>
                        <input
                          type="text"
                          value={newCountryName}
                          onChange={(e) => setNewCountryName(e.target.value)}
                          placeholder="Canada (Virtual)"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">Dial Code</label>
                        <input
                          type="text"
                          value={newCountryDial}
                          onChange={(e) => setNewCountryDial(e.target.value)}
                          placeholder="+1"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">OTP Price (₦)</label>
                        <input
                          type="number"
                          min={0}
                          value={newCountryPrice}
                          onChange={(e) => setNewCountryPrice(e.target.value)}
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">Available</label>
                        <input
                          type="number"
                          min={0}
                          value={newCountryAvail}
                          onChange={(e) => setNewCountryAvail(e.target.value)}
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const code = newCountryCode.trim().toUpperCase();
                            const name = newCountryName.trim();
                            if (!code || !name) {
                              setError('Country code and name are required.');
                              return;
                            }
                            if (foreignCountriesDraft.some((c) => c.code === code)) {
                              setError(`Country code "${code}" already exists.`);
                              return;
                            }
                            const dial = newCountryDial.trim().startsWith('+')
                              ? newCountryDial.trim()
                              : `+${newCountryDial.trim() || '1'}`;
                            setForeignCountriesDraft((prev) => [
                              {
                                id: Math.max(0, ...prev.map((c) => c.id || 0)) + 1,
                                code,
                                name,
                                flag: newCountryFlag.trim() || '🌐',
                                dialCode: dial,
                                areaCodes: ['415', '212'],
                                oneTimePrice: Math.max(0, Math.round(Number(newCountryPrice) || 4500)),
                                availableCount: Math.max(0, Math.round(Number(newCountryAvail) || 100)),
                              },
                              ...prev,
                            ]);
                            setError(null);
                            setNewCountryCode('');
                            setNewCountryName('');
                            setShowAddCountry(false);
                            setFeedback(`Added "${name}" (${code}) to draft. Click "Save Foreign Number Prices" to publish.`);
                          }}
                          className="w-full h-9 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {(() => {
                    const filteredCountries = foreignCountriesDraft.filter((c) => {
                      const q = foreignCountryFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.name.toLowerCase().includes(q) ||
                        c.code.toLowerCase().includes(q) ||
                        c.dialCode.toLowerCase().includes(q)
                      );
                    });
                    const visibleCountries = foreignCountryFilter.trim()
                      ? filteredCountries
                      : filteredCountries.slice(0, foreignCountryLimit);

                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[420px] overflow-y-auto pr-1">
                          {visibleCountries.map((country) => (
                            <div
                              key={country.code}
                              className="p-4 border border-[#E5E7EB] rounded-xl bg-[#FAFAFB] space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#0A0A0A] truncate">
                                  {country.flag ? `${country.flag} ` : ''}
                                  {country.name} ({country.code})
                                </span>
                                {foreignCountriesDraft.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setForeignCountriesDraft((prev) =>
                                        prev.filter((c) => c.code !== country.code)
                                      );
                                    }}
                                    title={`Remove ${country.name}`}
                                    className="text-[#9CA3AF] hover:text-[#DC2626] p-1 rounded cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div className="space-y-1 sm:col-span-2">
                                  <label
                                    htmlFor={`adm-fn-name-${country.code}`}
                                    className="block text-[11px] text-[#6B7280]"
                                  >
                                    Display Name
                                  </label>
                                  <input
                                    id={`adm-fn-name-${country.code}`}
                                    type="text"
                                    value={country.name}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setForeignCountriesDraft((prev) =>
                                        prev.map((c) =>
                                          c.code === country.code ? { ...c, name: val } : c
                                        )
                                      );
                                    }}
                                    className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label
                                    htmlFor={`adm-fn-dial-${country.code}`}
                                    className="block text-[11px] text-[#6B7280]"
                                  >
                                    Dial Code
                                  </label>
                                  <input
                                    id={`adm-fn-dial-${country.code}`}
                                    type="text"
                                    value={country.dialCode}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setForeignCountriesDraft((prev) =>
                                        prev.map((c) =>
                                          c.code === country.code ? { ...c, dialCode: val } : c
                                        )
                                      );
                                    }}
                                    className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label
                                    htmlFor={`adm-fn-cnt-${country.code}`}
                                    className="block text-[11px] text-[#6B7280]"
                                  >
                                    Available
                                  </label>
                                  <input
                                    id={`adm-fn-cnt-${country.code}`}
                                    type="number"
                                    min={0}
                                    step={1}
                                    value={country.availableCount}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                      setForeignCountriesDraft((prev) =>
                                        prev.map((c) =>
                                          c.code === country.code ? { ...c, availableCount: val } : c
                                        )
                                      );
                                    }}
                                    className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1">
                                <label
                                  htmlFor={`adm-fn-otp-${country.code}`}
                                  className="block text-[11px] text-[#6B7280]"
                                >
                                  OTP Base Price (₦)
                                </label>
                                <input
                                  id={`adm-fn-otp-${country.code}`}
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={country.oneTimePrice}
                                  onChange={(e) => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setForeignCountriesDraft((prev) =>
                                      prev.map((c) =>
                                        c.code === country.code ? { ...c, oneTimePrice: val } : c
                                      )
                                    );
                                  }}
                                  className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        {!foreignCountryFilter.trim() && visibleCountries.length < filteredCountries.length && (
                          <button
                            type="button"
                            onClick={() => setForeignCountryLimit((n) => n + 60)}
                            className="px-3 py-1.5 border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] rounded-lg text-xs font-semibold text-[#5B46F6] cursor-pointer"
                          >
                            Show More Countries ({filteredCountries.length - visibleCountries.length} remaining)
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Service Providers Section */}
                <div className="pt-3 border-t border-[#F0F0F2] space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-xs font-bold text-[#0A0A0A]">
                        Service Provider Surcharges ({foreignServicesDraft.length.toLocaleString()})
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAddService((v) => !v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#EEF2FF] text-[#5B46F6] rounded-lg text-[11px] font-semibold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Service</span>
                      </button>
                      <div className="inline-flex items-center gap-1 bg-[#F3F4F6] p-0.5 rounded-lg">
                        {(
                          [
                            { id: 'all', label: `All (${foreignServicesDraft.length})` },
                            {
                              id: 'priced',
                              label: `Priced (${foreignServicesDraft.filter((s) => s.surcharge > 0).length})`,
                            },
                            {
                              id: 'zero',
                              label: `₦0 (${foreignServicesDraft.filter((s) => s.surcharge === 0).length})`,
                            },
                          ] as const
                        ).map((modeBtn) => (
                          <button
                            key={modeBtn.id}
                            type="button"
                            onClick={() => {
                              setForeignServiceMode(modeBtn.id);
                              setForeignServiceLimit(60);
                            }}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                              foreignServiceMode === modeBtn.id
                                ? 'bg-white text-[#5B46F6] shadow-xs'
                                : 'text-[#525252]'
                            }`}
                          >
                            {modeBtn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={foreignServiceFilter}
                      onChange={(e) => {
                        setForeignServiceFilter(e.target.value);
                        setForeignServiceLimit(60);
                      }}
                      placeholder="Filter service providers or #ID (e.g. WhatsApp, #1012, Bet365)..."
                      className="h-9 px-3 border border-[#E5E7EB] rounded-lg text-xs w-full lg:w-80 focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>

                  {showAddService && (
                    <div className="p-4 border border-[#DDD6FE] bg-[#FAFAFF] rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#525252]">Service ID (Optional)</label>
                        <input
                          type="text"
                          value={newServiceId}
                          onChange={(e) => setNewServiceId(e.target.value)}
                          placeholder="Auto (e.g. 2001)"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="block text-[11px] text-[#525252]">Provider Name</label>
                        <input
                          type="text"
                          value={newServiceName}
                          onChange={(e) => setNewServiceName(e.target.value)}
                          placeholder="Custom App OTP"
                          className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs"
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <div className="space-y-1 flex-1">
                          <label className="block text-[11px] text-[#525252]">Price (₦)</label>
                          <input
                            type="number"
                            min={0}
                            value={newServicePrice}
                            onChange={(e) => setNewServicePrice(e.target.value)}
                            className="w-full h-9 px-2.5 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const name = newServiceName.trim();
                            if (!name) {
                              setError('Provider name is required.');
                              return;
                            }
                            const nextMaxId =
                              Math.max(
                                2000,
                                ...foreignServicesDraft.map((s) => Number(s.id) || s.apiId || 0)
                              ) + 1;
                            const id = newServiceId.trim() || String(nextMaxId);
                            if (foreignServicesDraft.some((s) => s.id === id)) {
                              setError(`Service ID "${id}" already exists.`);
                              return;
                            }
                            const numeric = Number(id);
                            setForeignServicesDraft((prev) => [
                              {
                                id,
                                apiId: Number.isFinite(numeric) && numeric > 0 ? numeric : undefined,
                                name,
                                surcharge: Math.max(0, Math.round(Number(newServicePrice) || 0)),
                              },
                              ...prev,
                            ]);
                            setError(null);
                            setNewServiceId('');
                            setNewServiceName('');
                            setShowAddService(false);
                            setFeedback(`Added provider "${name}" (#${id}) to draft. Click "Save Foreign Number Prices" to publish.`);
                          }}
                          className="px-3.5 h-9 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {(() => {
                    const q = foreignServiceFilter.trim().toLowerCase();
                    const qNum = q.replace(/^#/, '');
                    const filteredServices = foreignServicesDraft.filter((s) => {
                      if (foreignServiceMode === 'priced' && s.surcharge <= 0) return false;
                      if (foreignServiceMode === 'zero' && s.surcharge !== 0) return false;
                      if (!q) return true;
                      return (
                        s.name.toLowerCase().includes(q) ||
                        s.id.toLowerCase().includes(qNum) ||
                        (typeof s.apiId === 'number' && String(s.apiId).includes(qNum))
                      );
                    });
                    const visibleServices = filteredServices.slice(0, foreignServiceLimit);

                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto pr-1">
                          {visibleServices.map((svc) => (
                            <div
                              key={svc.id}
                              className="p-3 border border-[#E5E7EB] bg-[#FAFAFB] rounded-xl space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-semibold text-[#5B46F6]">
                                  #{svc.id}
                                </span>
                                {foreignServicesDraft.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setForeignServicesDraft((prev) =>
                                        prev.filter((s) => s.id !== svc.id)
                                      );
                                    }}
                                    title={`Remove ${svc.name}`}
                                    className="text-[#9CA3AF] hover:text-[#DC2626] p-0.5 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <input
                                  aria-label={`Service name #${svc.id}`}
                                  type="text"
                                  value={svc.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setForeignServicesDraft((prev) =>
                                      prev.map((s) => (s.id === svc.id ? { ...s, name: val } : s))
                                    );
                                  }}
                                  className="col-span-2 h-8 px-2 border border-[#E5E7EB] bg-white rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                                />
                                <input
                                  id={`adm-fnsvc-${svc.id}`}
                                  aria-label={`Price for ${svc.name}`}
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={svc.surcharge}
                                  onChange={(e) => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    setForeignServicesDraft((prev) =>
                                      prev.map((s) => (s.id === svc.id ? { ...s, surcharge: val } : s))
                                    );
                                  }}
                                  className="h-8 px-2 border border-[#E5E7EB] bg-white rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-mono text-[#6B7280]">
                            Showing {visibleServices.length} of {filteredServices.length} matching providers
                          </span>
                          <div className="flex items-center gap-2">
                            {visibleServices.length < filteredServices.length && (
                              <button
                                type="button"
                                onClick={() => setForeignServiceLimit((n) => n + 60)}
                                className="px-3 py-1.5 border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] rounded-lg text-xs font-semibold text-[#5B46F6] cursor-pointer"
                              >
                                Show More (+60)
                              </button>
                            )}
                            <button
                              type="submit"
                              disabled={savingPricing === 'foreign'}
                              className="px-4 py-2 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {savingPricing === 'foreign' ? 'Saving...' : 'Save Foreign Number Prices'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </form>

              {/* 3.5 Acctwave API v2 Supplier Integration (Boost Account SMM) */}
              <div className="border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F2] pb-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#5B46F6]" />
                      <span>Acctwave API v2 Integration (Live Boost Account Fulfillment)</span>
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Connects Boost Account to <span className="font-mono">acctwave.com/api/v2</span> for live SMM service sync, order placement, status tracking, and wallet balance checks. Foreign Numbers, eSIM &amp; Social Accounts are not exposed by Acctwave API v2 and use built-in platform fulfillment.
                    </p>
                  </div>
                  <span
                    className={`font-mono text-[11px] uppercase px-2.5 py-1 rounded border shrink-0 ${
                      acctwaveStatus?.configured
                        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                        : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                    }`}
                  >
                    {acctwaveStatus?.configured
                      ? `Connected (${acctwaveStatus.source === 'env' ? 'Env Secret' : 'Admin Key'})`
                      : 'Not Configured'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 border border-[#E5E7EB] bg-[#FAFAFC] rounded-xl space-y-1">
                    <span className="text-[11px] text-[#737373]">Active Server Key</span>
                    <p className="font-mono font-semibold text-[#0A0A0A]">
                      {acctwaveStatus?.configured ? acctwaveStatus.maskedKey : 'None saved'}
                    </p>
                  </div>
                  <div className="p-3.5 border border-[#E5E7EB] bg-[#FAFAFC] rounded-xl space-y-1">
                    <span className="text-[11px] text-[#737373]">Acctwave Supplier Wallet</span>
                    <p className="font-mono font-semibold text-[#5B46F6]">
                      {acctwaveBalance ? formatNGN(acctwaveBalance.balance) : 'Click Check Balance'}
                    </p>
                  </div>
                  <div className="p-3.5 border border-[#E5E7EB] bg-[#FAFAFC] rounded-xl space-y-1">
                    <span className="text-[11px] text-[#737373]">Cached SMM Services</span>
                    <p className="font-mono font-semibold text-[#0A0A0A]">
                      {(acctwaveStatus?.cachedServicesCount ?? boostCatalog.length).toLocaleString()} services
                    </p>
                  </div>
                </div>

                {isSuperAdmin && (
                  <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
                    <div className="flex-1 space-y-1">
                      <label htmlFor="adm-acctwave-key" className="block text-xs font-medium text-[#0A0A0A]">
                        Set / Rotate Acctwave API Key (Stored Server-Side Only)
                      </label>
                      <input
                        id="adm-acctwave-key"
                        type="password"
                        value={acctwaveKeyDraft}
                        onChange={(e) => setAcctwaveKeyDraft(e.target.value)}
                        placeholder="Enter Acctwave API key"
                        className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingAcctwave !== null || !acctwaveKeyDraft.trim()}
                      onClick={() => handleSaveAcctwaveKey(acctwaveKeyDraft)}
                      className="h-10 px-4 bg-[#0A0A0A] hover:bg-[#5B46F6] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingAcctwave === 'key' ? 'Verifying...' : 'Save & Sync Key'}
                    </button>
                    {acctwaveStatus?.source === 'admin' && (
                      <button
                        type="button"
                        disabled={savingAcctwave !== null}
                        onClick={() => handleSaveAcctwaveKey('')}
                        className="h-10 px-3 border border-[#FCA5A5] text-[#DC2626] hover:bg-[#FEF2F2] text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Clear Key
                      </button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!acctwaveStatus?.configured || savingAcctwave !== null}
                    onClick={handleCheckAcctwaveBalance}
                    className="px-3.5 py-2 border border-[#E5E7EB] hover:border-[#5B46F6] rounded-lg text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Wallet className="w-3.5 h-3.5 text-[#5B46F6]" />
                    <span>{savingAcctwave === 'balance' ? 'Checking...' : 'Check Acctwave Balance'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!acctwaveStatus?.configured || savingAcctwave !== null}
                    onClick={handleSyncAcctwaveServices}
                    className="px-3.5 py-2 bg-[#F5F3FF] border border-[#DDD6FE] hover:border-[#5B46F6] rounded-lg text-xs font-semibold text-[#5B46F6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${savingAcctwave === 'sync' ? 'animate-spin' : ''}`} />
                    <span>{savingAcctwave === 'sync' ? 'Syncing Catalog...' : 'Sync Live Acctwave Services'}</span>
                  </button>
                  {acctwaveStatus?.lastSyncedAt && (
                    <span className="text-[11px] font-mono text-[#737373]">
                      Last synced: {new Date(acctwaveStatus.lastSyncedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* 4. Boost Account Pricing (5,724+ Services & Categories) */}
              <form
                onSubmit={handleSaveBoostPricing}
                className="border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F2] pb-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0A0A0A] flex items-center gap-2">
                      <Rocket className="w-4 h-4 text-[#5B46F6]" />
                      <span>Boost Account Pricing ({boostCatalog.length.toLocaleString()} Services)</span>
                    </h2>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Adjust global % rate across all Boost services, set category % multipliers, or override individual service prices (₦).
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPricing === 'boost'}
                    className="px-4 py-2.5 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {savingPricing === 'boost' ? 'Saving...' : 'Save Boost Prices'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="adm-boost-global" className="block text-xs font-medium text-[#0A0A0A]">
                      Global Boost Rate Multiplier (%) — 100 = Base Rate
                    </label>
                    <input
                      id="adm-boost-global"
                      type="number"
                      min={10}
                      step={5}
                      value={servicePricesDraft.boostRatePercent ?? 100}
                      onChange={(e) => {
                        const val = Math.max(10, Number(e.target.value) || 100);
                        setServicePricesDraft((prev) => ({ ...prev, boostRatePercent: val }));
                      }}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>

                  {(() => {
                    const boostCategories = getBoostCategories(boostCatalog);
                    const activeCat =
                      selectedBoostCategory && boostCategories.includes(selectedBoostCategory)
                        ? selectedBoostCategory
                        : boostCategories[0] || '';
                    const catMult =
                      servicePricesDraft.boostCategoryMultipliers?.[activeCat] ??
                      servicePricesDraft.boostRatePercent ??
                      100;
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1.5">
                          <label htmlFor="adm-boost-cat" className="block text-xs font-medium text-[#0A0A0A]">
                            Category ({boostCategories.length})
                          </label>
                          <select
                            id="adm-boost-cat"
                            value={activeCat}
                            onChange={(e) => setSelectedBoostCategory(e.target.value)}
                            className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
                          >
                            {boostCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="adm-boost-cat-mult" className="block text-xs font-medium text-[#0A0A0A]">
                            Category Rate (%)
                          </label>
                          <input
                            id="adm-boost-cat-mult"
                            type="number"
                            min={10}
                            step={5}
                            value={catMult}
                            onChange={(e) => {
                              const val = Math.max(10, Number(e.target.value) || 100);
                              setServicePricesDraft((prev) => ({
                                ...prev,
                                boostCategoryMultipliers: {
                                  ...(prev.boostCategoryMultipliers || {}),
                                  [activeCat]: val,
                                },
                              }));
                            }}
                            className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Search & edit individual Boost service NGN prices */}
                <div className="pt-2 border-t border-[#F0F0F2] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#0A0A0A]">
                      Individual Boost Service Rates (₦ per 1,000 or Package)
                    </h3>
                    <input
                      type="text"
                      aria-label="Filter boost services"
                      value={boostServiceFilter}
                      onChange={(e) => setBoostServiceFilter(e.target.value)}
                      placeholder="Search by service ID, name, or category..."
                      className="h-9 px-3 border border-[#E5E7EB] rounded-lg text-xs w-full sm:w-80 focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="divide-y divide-[#F0F0F2] border border-[#E5E7EB] rounded-xl max-h-96 overflow-y-auto">
                    {boostCatalog
                      .filter((s) => {
                        const q = boostServiceFilter.trim().toLowerCase();
                        if (!q) {
                          return selectedBoostCategory ? s.category === selectedBoostCategory : true;
                        }
                        return (
                          s.name.toLowerCase().includes(q) ||
                          s.category.toLowerCase().includes(q) ||
                          String(s.service).toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 40)
                      .map((svc) => {
                        const effRate = getEffectiveBoostRate(svc, servicePricesDraft);
                        const hasOverride =
                          typeof servicePricesDraft.boostServiceOverrides?.[String(svc.service)] ===
                          'number';
                        return (
                          <div
                            key={String(svc.service)}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#0A0A0A] break-words">
                                #{svc.service} — {svc.name}
                              </p>
                              <p className="text-[11px] text-[#6B7280] mt-0.5">
                                {svc.category} · Base Rate: {formatNGN(svc.rate)} ·{' '}
                                {svc.max <= 1 ? 'Package' : 'Per 1,000'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <label htmlFor={`adm-boost-svc-${svc.service}`} className="sr-only">
                                Custom rate for #{svc.service}
                              </label>
                              <input
                                id={`adm-boost-svc-${svc.service}`}
                                type="number"
                                min={0}
                                step={10}
                                value={effRate}
                                onChange={(e) => {
                                  const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  setServicePricesDraft((prev) => ({
                                    ...prev,
                                    boostServiceOverrides: {
                                      ...(prev.boostServiceOverrides || {}),
                                      [String(svc.service)]: val,
                                    },
                                  }));
                                }}
                                className="w-32 h-9 px-2.5 border border-[#E5E7EB] rounded-lg text-xs font-mono font-semibold focus:outline-none focus:border-[#5B46F6]"
                              />
                              {hasOverride && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setServicePricesDraft((prev) => {
                                      const next = { ...(prev.boostServiceOverrides || {}) };
                                      delete next[String(svc.service)];
                                      return { ...prev, boostServiceOverrides: next };
                                    })
                                  }
                                  className="px-2 py-1 text-[11px] text-[#6B7280] hover:text-[#DC2626] border border-[#E5E7EB] rounded-lg cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* TAB 4.6: VIDEO TUTORIALS UPLOAD & MANAGEMENT */}
          {tab === 'tutorials' && canManageTutorials && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleUploadTutorial}
                className="lg:col-span-5 border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-[#5B46F6]" />
                  <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                    Upload Tutorial Video
                  </h2>
                </div>
                <p className="text-xs text-[#6B7280]">
                  Upload MP4/WebM/MOV files directly or paste a YouTube / Shorts link. Published guides appear immediately on the Tutorials screen.
                </p>

                <div className="space-y-1.5">
                  <label htmlFor="adm-tut-title" className="block text-xs font-medium text-[#0A0A0A]">
                    Tutorial Title
                  </label>
                  <input
                    id="adm-tut-title"
                    type="text"
                    required
                    value={tutTitle}
                    onChange={(e) => setTutTitle(e.target.value)}
                    placeholder="HOW TO FUND YOUR WALLET ON WEALTHTOOLS"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="adm-tut-cat" className="block text-xs font-medium text-[#0A0A0A]">
                      Category
                    </label>
                    <input
                      id="adm-tut-cat"
                      type="text"
                      value={tutCategory}
                      onChange={(e) => setTutCategory(e.target.value)}
                      placeholder="Foreign Numbers"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="adm-tut-dur" className="block text-xs font-medium text-[#0A0A0A]">
                      Duration (Optional)
                    </label>
                    <input
                      id="adm-tut-dur"
                      type="text"
                      value={tutDuration}
                      onChange={(e) => setTutDuration(e.target.value)}
                      placeholder="01:45"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="adm-tut-desc" className="block text-xs font-medium text-[#0A0A0A]">
                    Description / Steps
                  </label>
                  <textarea
                    id="adm-tut-desc"
                    rows={2}
                    value={tutDescription}
                    onChange={(e) => setTutDescription(e.target.value)}
                    placeholder="Explain what users learn in this tutorial..."
                    className="w-full p-3 border border-[#E5E7EB] rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="adm-tut-file" className="block text-xs font-medium text-[#0A0A0A]">
                    Upload Video File (.mp4, .webm, .mov — up to 40MB)
                  </label>
                  <input
                    id="adm-tut-file"
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 40 * 1024 * 1024) {
                        setError('Video file exceeds 40MB upload limit. Compress or paste a video link.');
                        return;
                      }
                      setTutFileName(file.name);
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setTutVideoDataUrl(reader.result);
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="block w-full text-xs text-[#525252]"
                  />
                  {tutFileName && (
                    <p className="text-[11px] font-mono text-[#059669]">
                      Selected file: {tutFileName}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="adm-tut-url" className="block text-xs font-medium text-[#0A0A0A]">
                    Or Paste Video / YouTube Shorts URL
                  </label>
                  <input
                    id="adm-tut-url"
                    type="url"
                    value={tutVideoUrl}
                    onChange={(e) => setTutVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/shorts/... or https://.../video.mp4"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={uploadingTut}
                  className="w-full h-10 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingTut ? 'Uploading Tutorial...' : 'Publish Tutorial Video'}</span>
                </button>
              </form>

              <div className="lg:col-span-7 border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">Published Tutorials</h2>
                  <span className="font-mono text-xs text-[#5B46F6] font-semibold">
                    {tutorialsList.length} videos
                  </span>
                </div>
                {tutorialsList.length === 0 ? (
                  <div className="p-6 text-xs text-[#6B7280]">No tutorials published yet.</div>
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {tutorialsList.map((tut) => (
                      <div key={tut.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                        <div className="min-w-0 space-y-1">
                          <p className="font-bold text-[#0A0A0A] break-words">{tut.title}</p>
                          <p className="text-[#6B7280]">
                            <span className="font-semibold text-[#5B46F6]">{tut.category}</span>
                            {tut.durationLabel ? ` · ${tut.durationLabel}` : ''}
                            {' · '}
                            {tut.videoUrl
                              ? tut.videoUrl.startsWith('/uploads/tutorials/')
                                ? 'Uploaded MP4/Video'
                                : tut.videoUrl
                              : 'Built-in Quick Guide'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteTutorial(tut.id, tut.title)}
                          aria-label={`Delete tutorial ${tut.title}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#FCA5A5] hover:bg-[#FEF2F2] text-[#DC2626] font-semibold rounded-lg shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4.7: SITE CMS & SETTINGS (CHANGE EVERYTHING ON THE SITE) */}
          {tab === 'cms' && canManageSiteCms && (
            <form
              onSubmit={handleSaveSiteContent}
              className="border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F2] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-[#5B46F6]" />
                    <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                      Site CMS &amp; Global Settings
                    </h2>
                  </div>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Edit site branding, hero headlines, bank deposit details, support channels, and footer copy live across the entire site.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSiteContent}
                  className="px-4 py-2.5 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {savingSiteContent ? 'Publishing Changes...' : 'Save & Publish Site Changes'}
                </button>
              </div>

              {/* Branding & Announcement */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="cms-siteName" className="block text-xs font-medium text-[#0A0A0A]">
                    Platform Name
                  </label>
                  <input
                    id="cms-siteName"
                    type="text"
                    value={siteContentDraft.siteName}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, siteName: e.target.value }))
                    }
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cms-tagline" className="block text-xs font-medium text-[#0A0A0A]">
                    Brand Tagline
                  </label>
                  <input
                    id="cms-tagline"
                    type="text"
                    value={siteContentDraft.brandTagline}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, brandTagline: e.target.value }))
                    }
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cms-banner" className="block text-xs font-medium text-[#0A0A0A]">
                    Top Announcement Banner (Optional)
                  </label>
                  <input
                    id="cms-banner"
                    type="text"
                    value={siteContentDraft.announcementBanner}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, announcementBanner: e.target.value }))
                    }
                    placeholder="Leave empty to hide banner"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
              </div>

              {/* Landing Page Hero & Sections */}
              <div className="pt-4 border-t border-[#F0F0F2] space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B46F6]">
                  Landing Page Copy
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="cms-heroHeadline" className="block text-xs font-medium text-[#0A0A0A]">
                      Hero Headline
                    </label>
                    <input
                      id="cms-heroHeadline"
                      type="text"
                      value={siteContentDraft.heroHeadline}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, heroHeadline: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-heroHighlight" className="block text-xs font-medium text-[#0A0A0A]">
                      Hero Highlight Phrase
                    </label>
                    <input
                      id="cms-heroHighlight"
                      type="text"
                      value={siteContentDraft.heroHighlight}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, heroHighlight: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-heroCta" className="block text-xs font-medium text-[#0A0A0A]">
                      Primary CTA Label
                    </label>
                    <input
                      id="cms-heroCta"
                      type="text"
                      value={siteContentDraft.heroPrimaryCta}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, heroPrimaryCta: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cms-heroSubtitle" className="block text-xs font-medium text-[#0A0A0A]">
                    Hero Subtitle
                  </label>
                  <textarea
                    id="cms-heroSubtitle"
                    rows={2}
                    value={siteContentDraft.heroSubtitle}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, heroSubtitle: e.target.value }))
                    }
                    className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="cms-featTitle" className="block text-xs font-medium text-[#0A0A0A]">
                      Features Section Title
                    </label>
                    <input
                      id="cms-featTitle"
                      type="text"
                      value={siteContentDraft.sectionFeaturesTitle}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, sectionFeaturesTitle: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-featSub" className="block text-xs font-medium text-[#0A0A0A]">
                      Features Section Subtitle
                    </label>
                    <input
                      id="cms-featSub"
                      type="text"
                      value={siteContentDraft.sectionFeaturesSubtitle}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({
                          ...p,
                          sectionFeaturesSubtitle: e.target.value,
                        }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-trustTitle" className="block text-xs font-medium text-[#0A0A0A]">
                      Trust Section Title
                    </label>
                    <input
                      id="cms-trustTitle"
                      type="text"
                      value={siteContentDraft.sectionTrustTitle}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, sectionTrustTitle: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-trustSub" className="block text-xs font-medium text-[#0A0A0A]">
                      Trust Section Subtitle
                    </label>
                    <input
                      id="cms-trustSub"
                      type="text"
                      value={siteContentDraft.sectionTrustSubtitle}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({
                          ...p,
                          sectionTrustSubtitle: e.target.value,
                        }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>
              </div>

              {/* Kuda Bank & Support Channels */}
              <div className="pt-4 border-t border-[#F0F0F2] space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B46F6]">
                  Deposit Bank Details &amp; Support Contacts
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="cms-bankName" className="block text-xs font-medium text-[#0A0A0A]">
                      Bank Name
                    </label>
                    <input
                      id="cms-bankName"
                      type="text"
                      value={siteContentDraft.kudaBankName}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, kudaBankName: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-acctNo" className="block text-xs font-medium text-[#0A0A0A]">
                      Account Number
                    </label>
                    <input
                      id="cms-acctNo"
                      type="text"
                      value={siteContentDraft.kudaAccountNumber}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, kudaAccountNumber: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-acctName" className="block text-xs font-medium text-[#0A0A0A]">
                      Account Name
                    </label>
                    <input
                      id="cms-acctName"
                      type="text"
                      value={siteContentDraft.kudaAccountName}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, kudaAccountName: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-email" className="block text-xs font-medium text-[#0A0A0A]">
                      Support &amp; Alert Email
                    </label>
                    <input
                      id="cms-email"
                      type="email"
                      value={siteContentDraft.supportEmail}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, supportEmail: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-whatsapp" className="block text-xs font-medium text-[#0A0A0A]">
                      WhatsApp Support URL
                    </label>
                    <input
                      id="cms-whatsapp"
                      type="url"
                      value={siteContentDraft.whatsappUrl}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, whatsappUrl: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-telegram" className="block text-xs font-medium text-[#0A0A0A]">
                      Telegram Support URL
                    </label>
                    <input
                      id="cms-telegram"
                      type="url"
                      value={siteContentDraft.telegramUrl}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, telegramUrl: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5 md:col-span-3">
                    <label htmlFor="cms-trackingBase" className="block text-xs font-medium text-[#0A0A0A]">
                      White-Label Shipment Tracking Domain (Optional)
                    </label>
                    <input
                      id="cms-trackingBase"
                      type="url"
                      value={siteContentDraft.trackingBaseUrl || ''}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, trackingBaseUrl: e.target.value }))
                      }
                      placeholder="https://track.yourdomain.com (leave empty to use current host /s/...)"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>
              </div>

              {/* Footer Settings */}
              <div className="pt-4 border-t border-[#F0F0F2] space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B46F6]">
                  Footer Content
                </h3>
                <div className="space-y-1.5">
                  <label htmlFor="cms-footerAbout" className="block text-xs font-medium text-[#0A0A0A]">
                    Footer About Bio
                  </label>
                  <textarea
                    id="cms-footerAbout"
                    rows={2}
                    value={siteContentDraft.footerAbout}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, footerAbout: e.target.value }))
                    }
                    className="w-full p-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="cms-footerBadge" className="block text-xs font-medium text-[#0A0A0A]">
                      Footer Support Notice
                    </label>
                    <input
                      id="cms-footerBadge"
                      type="text"
                      value={siteContentDraft.footerSupportText}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, footerSupportText: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="cms-footerCopy" className="block text-xs font-medium text-[#0A0A0A]">
                      Footer Copyright Line
                    </label>
                    <input
                      id="cms-footerCopy"
                      type="text"
                      value={siteContentDraft.footerCopyright}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, footerCopyright: e.target.value }))
                      }
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                    />
                  </div>
                </div>
              </div>

              {/* Consignment Video & Picture Editing Showcase Media (Replaces Mockups) */}
              <div className="pt-4 border-t border-[#F0F0F2] space-y-5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B46F6]">
                    Module Showcase Media (Replaces Placeholder Mockups)
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Upload a real showcase video for the Consignment Videos hero preview and real Before/After images for the Picture Editing showcase.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Consignment Showcase Video */}
                  <div className="p-4 border border-[#E5E7EB] rounded-xl bg-[#FAFAFC] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0A0A0A]">
                        Consignment Video Showcase
                      </span>
                      {siteContentDraft.consignmentShowcaseVideoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setSiteContentDraft((p) => ({ ...p, consignmentShowcaseVideoUrl: '' }))
                          }
                          className="text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
                        >
                          Remove Video
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label="Consignment showcase video title"
                      value={siteContentDraft.consignmentShowcaseTitle || ''}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, consignmentShowcaseTitle: e.target.value }))
                      }
                      placeholder="Showcase Title"
                      className="w-full h-9 px-3 border border-[#E5E7EB] bg-white rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                    />
                    {siteContentDraft.consignmentShowcaseVideoUrl && (
                      <video
                        src={siteContentDraft.consignmentShowcaseVideoUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full aspect-video rounded-lg bg-[#0F172A] object-cover border border-[#E5E7EB]"
                      />
                    )}
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#5B46F6] bg-white hover:bg-[#F5F3FF] text-xs font-semibold text-[#5B46F6] rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingMediaSlot === 'consignment_video'
                          ? 'Uploading Video...'
                          : 'Upload Consignment Showcase Video (.mp4/.webm)'}
                      </span>
                      <input
                        id="adm-consignment-showcase-video"
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadShowcaseFile('consignment_video', f);
                        }}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {/* Picture Editing Showcase Images */}
                  <div className="p-4 border border-[#E5E7EB] rounded-xl bg-[#FAFAFC] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0A0A0A]">
                        Picture Editing Showcase Images (Before &amp; After)
                      </span>
                      {(siteContentDraft.pictureShowcaseBeforeUrl || siteContentDraft.pictureShowcaseAfterUrl) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSiteContentDraft((p) => ({
                              ...p,
                              pictureShowcaseBeforeUrl: '',
                              pictureShowcaseAfterUrl: '',
                            }))
                          }
                          className="text-[11px] font-semibold text-[#DC2626] hover:underline cursor-pointer"
                        >
                          Remove Images
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label="Picture showcase title"
                      value={siteContentDraft.pictureShowcaseTitle || ''}
                      onChange={(e) =>
                        setSiteContentDraft((p) => ({ ...p, pictureShowcaseTitle: e.target.value }))
                      }
                      placeholder="Studio Retouching Showcase"
                      className="w-full h-9 px-3 border border-[#E5E7EB] bg-white rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-2">
                        {siteContentDraft.pictureShowcaseBeforeUrl && (
                          <img
                            src={siteContentDraft.pictureShowcaseBeforeUrl}
                            alt="Before showcase preview"
                            className="w-full aspect-[4/3] object-cover rounded-lg border border-[#E5E7EB]"
                          />
                        )}
                        <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 border border-[#E5E7EB] hover:border-[#5B46F6] bg-white text-[11px] font-semibold text-[#0A0A0A] hover:text-[#5B46F6] rounded-lg cursor-pointer text-center">
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {uploadingMediaSlot === 'picture_before'
                              ? 'Uploading...'
                              : 'Upload Before Image'}
                          </span>
                          <input
                            id="adm-picture-showcase-before"
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadShowcaseFile('picture_before', f);
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                      <div className="space-y-2">
                        {siteContentDraft.pictureShowcaseAfterUrl && (
                          <img
                            src={siteContentDraft.pictureShowcaseAfterUrl}
                            alt="After showcase preview"
                            className="w-full aspect-[4/3] object-cover rounded-lg border border-[#E5E7EB]"
                          />
                        )}
                        <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 border border-[#5B46F6] bg-white hover:bg-[#F5F3FF] text-[11px] font-semibold text-[#5B46F6] rounded-lg cursor-pointer text-center">
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {uploadingMediaSlot === 'picture_after'
                              ? 'Uploading...'
                              : 'Upload After Image'}
                          </span>
                          <input
                            id="adm-picture-showcase-after"
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadShowcaseFile('picture_after', f);
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* TAB 5: SUPER ADMIN SUB-ADMIN RBAC */}
          {tab === 'rbac' && isSuperAdmin && (
            <div className="space-y-6">
              {/* Private Portal Access URLs (Not Linked on Public Landing Page) */}
              <div className="border border-[#DDD6FE] bg-[#F5F3FF]/60 rounded-2xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Link2 className="w-4 h-4 text-[#5B46F6]" />
                      <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                        Private Admin &amp; Sub-Admin Access Links
                      </h2>
                    </div>
                    <p className="text-xs text-[#525252] leading-relaxed">
                      Public demo/admin buttons are disabled on the homepage. Share only the private URL below with your authorized Sub-Admin staff or bookmark the Super Admin URL for yourself.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    {
                      id: 'admin-access-url',
                      label: 'Super Admin Portal URL',
                      desc: 'Full platform control (Pricing, Funding Approvals, RBAC & CMS)',
                      url: `${typeof window !== 'undefined' ? window.location.origin : ''}/admin-access`,
                    },
                    {
                      id: 'subadmin-access-url',
                      label: 'Sub-Admin Operations URL',
                      desc: 'Restricted to modules assigned below for each Sub-Admin account',
                      url: `${typeof window !== 'undefined' ? window.location.origin : ''}/sub-admin-access`,
                    },
                  ].map((item) => (
                    <div
                      key={item.id}
                      className="p-4 bg-white border border-[#E5E7EB] rounded-xl space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0A0A0A]">{item.label}</span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[#EEF2FF] text-[#5B46F6] font-semibold">
                          Private Route
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B7280]">{item.desc}</p>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          readOnly
                          aria-label={item.label}
                          value={item.url}
                          className="flex-1 h-9 px-2.5 border border-[#E5E7EB] bg-[#FAFAFC] rounded-lg text-xs font-mono text-[#0A0A0A] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyTextToClipboard(item.url);
                            if (ok) {
                              setFeedback(`Copied ${item.label}: ${item.url}`);
                            }
                          }}
                          className="h-9 px-3 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateSubAdmin}
                className="lg:col-span-5 border border-[#E5E7EB] bg-white rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#5B46F6]" />
                  <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                    Create Sub-Admin Account
                  </h2>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sub-name" className="block text-xs font-medium text-[#0A0A0A]">
                    Full Name
                  </label>
                  <input
                    id="sub-name"
                    type="text"
                    required
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    placeholder="Operations Specialist"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sub-email" className="block text-xs font-medium text-[#0A0A0A]">
                    Email Address
                  </label>
                  <input
                    id="sub-email"
                    type="email"
                    required
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    placeholder="specialist@wealthtools.io"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="sub-pw" className="block text-xs font-medium text-[#0A0A0A]">
                    Temporary Password
                  </label>
                  <input
                    id="sub-pw"
                    type="password"
                    required
                    minLength={6}
                    value={subPassword}
                    onChange={(e) => setSubPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-medium text-[#0A0A0A]">
                      Assigned Module Permissions
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSubPerms((prev) =>
                          prev.length === ALL_PERMISSIONS.length
                            ? []
                            : ALL_PERMISSIONS.map((p) => p.key)
                        )
                      }
                      className="text-[11px] font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                    >
                      {subPerms.length === ALL_PERMISSIONS.length ? 'Clear All' : 'Select All'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {ALL_PERMISSIONS.map((perm) => {
                      const checked = subPerms.includes(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className="flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSubPerms((prev) =>
                                checked ? prev.filter((p) => p !== perm.key) : [...prev, perm.key]
                              )
                            }
                            className="accent-[#5B46F6]"
                          />
                          <span>{perm.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full h-10 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Sub-Admin</span>
                </button>
              </form>

              <div className="lg:col-span-7 border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">
                    Sub-Admin Accounts &amp; Live Module Permissions
                  </h2>
                  <span className="font-mono text-xs text-[#5B46F6] font-semibold">
                    {subAdmins.length} accounts
                  </span>
                </div>
                <div className="divide-y divide-[#E5E7EB]">
                  {subAdmins.map((sub) => (
                    <div key={sub.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#0A0A0A]">{sub.fullName}</p>
                          <p className="text-xs font-mono text-[#737373]">{sub.email}</p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-[11px] uppercase font-semibold text-[#5B46F6]">
                            {sub.permissions.length} modules
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteSubAdmin(sub.id, sub.fullName)}
                            aria-label={`Delete sub-admin ${sub.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#FCA5A5] hover:bg-[#FEF2F2] text-[11px] font-semibold text-[#DC2626] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ALL_PERMISSIONS.map((perm) => {
                          const enabled = sub.permissions.includes(perm.key);
                          return (
                            <button
                              key={perm.key}
                              type="button"
                              onClick={() => handleToggleSubAdminPerm(sub, perm.key)}
                              className={`px-2.5 py-1 text-[11px] font-medium border rounded-lg transition-colors cursor-pointer ${
                                enabled
                                  ? 'border-[#5B46F6] bg-[#5B46F6] text-white'
                                  : 'border-[#E5E7EB] bg-white text-[#525252] hover:border-[#5B46F6]'
                              }`}
                            >
                              {perm.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="password"
                          aria-label={`New password for ${sub.fullName}`}
                          value={resetPwBySubId[sub.id] || ''}
                          onChange={(e) =>
                            setResetPwBySubId((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Reset password (min 6 chars)..."
                          className="flex-1 h-8 px-2.5 border border-[#E5E7EB] rounded-lg text-xs focus:outline-none focus:border-[#5B46F6]"
                        />
                        <button
                          type="button"
                          onClick={() => handleResetSubAdminPassword(sub)}
                          className="h-8 px-3 border border-[#E5E7EB] hover:border-[#5B46F6] hover:text-[#5B46F6] rounded-lg text-[11px] font-semibold text-[#525252] cursor-pointer"
                        >
                          Update Password
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              </div>
            </div>
          )}

          {/* TAB 6: EMAIL NOTIFICATION AUDIT LOG */}
          {tab === 'emails' && isSuperAdmin && (
            <div className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E5E7EB] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0A0A0A]">
                  Outbound Admin Email Alerts ({siteContentDraft.supportEmail || 'support@wealthtool.online'})
                </h2>
                <span className="font-mono text-xs font-semibold text-[#5B46F6] tabular-nums">
                  {emailLogs.length} dispatches
                </span>
              </div>
              <div className="divide-y divide-[#E5E7EB]">
                {emailLogs.map((log) => (
                  <div key={log.id} className="p-5 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0A0A0A]">{log.subject}</span>
                      <span className="font-mono text-[#737373]">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#525252] leading-relaxed">{log.body}</p>
                    <p className="font-mono text-[11px] text-[#737373]">
                      To: {log.to} · Channel: {log.deliveryMode}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
};
