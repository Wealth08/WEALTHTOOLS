import type {
  BoostPlatform,
  BoostServiceItem,
  BoostTier,
  ServicePricesConfig,
} from '../types/wealthtools';

export const BOOST_PLATFORMS: Array<{
  id: BoostPlatform;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'spotify', label: 'Spotify' },
  { id: 'youtube', label: 'Youtube' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'twitter', label: 'Twitter' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'more', label: 'More' },
];

export function getBoostPlatform(category: string, name: string = ''): Exclude<BoostPlatform, 'all'> {
  const haystack = `${category} ${name}`.toLowerCase();
  if (category.toLowerCase().includes('facebook') || haystack.startsWith('facebook')) {
    return 'facebook';
  }
  if (category.toLowerCase().includes('instagram') || haystack.includes('threads')) {
    return 'instagram';
  }
  if (category.toLowerCase().includes('whatsapp')) {
    return 'whatsapp';
  }
  if (category.toLowerCase().includes('tiktok')) {
    return 'tiktok';
  }
  if (category.toLowerCase().includes('spotify')) {
    return 'spotify';
  }
  if (category.toLowerCase().includes('youtube')) {
    return 'youtube';
  }
  if (category.toLowerCase().includes('telegram')) {
    return 'telegram';
  }
  if (category.toLowerCase().includes('twitter') || category.toLowerCase().startsWith('x -')) {
    return 'twitter';
  }
  if (category.toLowerCase().includes('linkedin')) {
    return 'linkedin';
  }
  return 'more';
}

export function getBoostTier(service: Pick<BoostServiceItem, 'name' | 'category' | 'refill' | 'rate'>): BoostTier {
  const text = `${service.category} ${service.name}`.toLowerCase();
  if (
    text.includes('lifetime') ||
    text.includes('verified') ||
    text.includes('exclusive') ||
    text.includes('no drop') ||
    text.includes('non drop') ||
    text.includes('no-drop') ||
    text.includes('targeted') ||
    text.includes('top services') ||
    text.includes('super services') ||
    text.includes('ai growth') ||
    text.includes('from ads') ||
    text.includes('365') ||
    text.includes('180 day') ||
    text.includes('90 day') ||
    text.includes('vip')
  ) {
    return 'elite';
  }
  if (
    service.refill ||
    text.includes('refill: yes') ||
    text.includes('30d') ||
    text.includes('30 day') ||
    text.includes('60 day') ||
    text.includes('high retention') ||
    text.includes('high quality') ||
    text.includes('guaranteed')
  ) {
    return 'medium';
  }
  return 'basic';
}

export function isFixedPackageBoostService(service: Pick<BoostServiceItem, 'max'>): boolean {
  return Number(service.max) <= 1;
}

export function getBoostQuantityBounds(service: Pick<BoostServiceItem, 'min' | 'max'>): {
  isPackage: boolean;
  min: number;
  max: number;
  defaultQuantity: number;
} {
  if (isFixedPackageBoostService(service)) {
    return {
      isPackage: true,
      min: 1,
      max: 1,
      defaultQuantity: 1,
    };
  }
  const min = Math.max(1, Math.round(Number(service.min) || 1));
  const max = Math.max(min, Math.round(Number(service.max) || min));
  const preferred = 1000;
  const defaultQuantity = Math.min(max, Math.max(min, preferred));
  return {
    isPackage: false,
    min,
    max,
    defaultQuantity,
  };
}

export function requiresCustomCommentsInput(service: Pick<BoostServiceItem, 'type' | 'name'>): boolean {
  const typeLower = (service.type || '').toLowerCase();
  return (
    typeLower.includes('custom comments') ||
    typeLower.includes('mentions custom list') ||
    typeLower.includes('poll')
  );
}

export function getEffectiveBoostRate(
  service: Pick<BoostServiceItem, 'service' | 'category' | 'rate'>,
  servicePrices?: Partial<ServicePricesConfig>
): number {
  const override = servicePrices?.boostServiceOverrides?.[String(service.service)];
  if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
    return Math.round(override);
  }
  const catMult = servicePrices?.boostCategoryMultipliers?.[service.category];
  const globalMult = servicePrices?.boostRatePercent;
  const effectivePercent =
    typeof catMult === 'number' && Number.isFinite(catMult) && catMult > 0
      ? catMult
      : typeof globalMult === 'number' && Number.isFinite(globalMult) && globalMult > 0
        ? globalMult
        : 100;
  return Math.max(1, Math.round((Number(service.rate) * effectivePercent) / 100));
}

export function calculateBoostOrderCost(
  service: Pick<BoostServiceItem, 'service' | 'category' | 'rate' | 'max'>,
  quantity: number,
  servicePrices?: Partial<ServicePricesConfig>
): number {
  const rate = getEffectiveBoostRate(service, servicePrices);
  const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
  if (isFixedPackageBoostService(service)) {
    return Math.max(1, Math.round(rate * 1));
  }
  return Math.max(1, Math.round((rate * safeQty) / 1000));
}

export function filterBoostServices(
  services: BoostServiceItem[],
  platform: BoostPlatform,
  query: string
): BoostServiceItem[] {
  const q = query.trim().toLowerCase();
  return services.filter((s) => {
    if (platform !== 'all' && getBoostPlatform(s.category, s.name) !== platform) {
      return false;
    }
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      String(s.service).toLowerCase().includes(q)
    );
  });
}

export function getBoostCategories(services: BoostServiceItem[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const s of services) {
    if (!seen.has(s.category)) {
      seen.add(s.category);
      ordered.push(s.category);
    }
  }
  return ordered;
}
