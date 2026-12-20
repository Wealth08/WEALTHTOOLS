import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { BoostServiceItem } from '../types/wealthtools';
import {
  BOOST_PLATFORMS,
  calculateBoostOrderCost,
  filterBoostServices,
  getBoostCategories,
  getBoostPlatform,
  getBoostQuantityBounds,
  getBoostTier,
  getEffectiveBoostRate,
  isFixedPackageBoostService,
  requiresCustomCommentsInput,
} from './boost';

const catalogPath = path.resolve(process.cwd(), 'public/data/boost-services.json');
const catalog: BoostServiceItem[] = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));

test('normalized Boost catalog loads all 5,724 services & 242 categories without HTML entities', () => {
  assert.equal(catalog.length, 5724);
  const categories = getBoostCategories(catalog);
  assert.equal(categories.length, 242);
  assert.equal(BOOST_PLATFORMS.length, 11);
  assert.ok(catalog.every((s) => !s.name.includes('&amp;') && !s.category.includes('&amp;')));
  // Tiered markup check: <=5000 (+50%) and >5000 (+30%)
  assert.equal(catalog.find((s) => s.service === 8999)?.rate, 1430);
  assert.equal(catalog.find((s) => s.service === 9373)?.rate, 193375);
});

test('getBoostPlatform maps every social platform and remaining services to More', () => {
  assert.equal(getBoostPlatform('Facebook Page Likes'), 'facebook');
  assert.equal(getBoostPlatform('Instagram THREADS Likes'), 'instagram');
  assert.equal(getBoostPlatform('Whatsapp Channel'), 'whatsapp');
  assert.equal(getBoostPlatform('Tiktok Followers'), 'tiktok');
  assert.equal(getBoostPlatform('Spotify Plays [Device Targeted]'), 'spotify');
  assert.equal(getBoostPlatform('Youtube Views [High Retention]'), 'youtube');
  assert.equal(getBoostPlatform('Telegram Members'), 'telegram');
  assert.equal(getBoostPlatform('X - Twitter Followers'), 'twitter');
  assert.equal(getBoostPlatform('LinkedIn NO DROP'), 'linkedin');
  assert.equal(getBoostPlatform('Twitch Live Views'), 'more');
  assert.equal(getBoostPlatform('SEO'), 'more');
});

test('getBoostTier classifies Basic, Medium, and Elite tiers accurately', () => {
  assert.equal(
    getBoostTier({
      name: 'Facebook Followers [No Refill] [Cheap]',
      category: 'Facebook Followers',
      refill: false,
      rate: 900,
    }),
    'basic'
  );
  assert.equal(
    getBoostTier({
      name: 'Instagram Likes [30D Refill] [HQ]',
      category: 'Instagram Likes',
      refill: true,
      rate: 1800,
    }),
    'medium'
  );
  assert.equal(
    getBoostTier({
      name: 'Instagram Followers [Targeted USA] [Lifetime Guaranteed]',
      category: 'Instagram TOP Services [EXCLUSIVE]',
      refill: true,
      rate: 12000,
    }),
    'elite'
  );
});

test('quantity bounds and Boost order cost handle both per-1000 services and fixed max<=1 packages plus Admin price overrides', () => {
  const standardSvc: BoostServiceItem = {
    service: 1001,
    name: 'Facebook Page Likes [Real]',
    type: 'Default',
    rate: 38443,
    min: 100,
    max: 50000,
    dripfeed: false,
    refill: true,
    cancel: false,
    category: 'Facebook Page Likes',
  };

  assert.equal(isFixedPackageBoostService(standardSvc), false);
  assert.deepEqual(getBoostQuantityBounds(standardSvc), {
    isPackage: false,
    min: 100,
    max: 50000,
    defaultQuantity: 1000,
  });
  assert.equal(calculateBoostOrderCost(standardSvc, 1000), 38443);
  assert.equal(calculateBoostOrderCost(standardSvc, 500), 19222);

  // Global multiplier = 120% -> rate = 46132
  assert.equal(
    getEffectiveBoostRate(standardSvc, { boostRatePercent: 120 }),
    46132
  );
  // Category multiplier overrides global
  assert.equal(
    getEffectiveBoostRate(standardSvc, {
      boostRatePercent: 120,
      boostCategoryMultipliers: { 'Facebook Page Likes': 150 },
    }),
    57665
  );
  // Per-service override wins over everything
  assert.equal(
    getEffectiveBoostRate(standardSvc, {
      boostRatePercent: 120,
      boostCategoryMultipliers: { 'Facebook Page Likes': 150 },
      boostServiceOverrides: { '1001': 25000 },
    }),
    25000
  );
  assert.equal(
    calculateBoostOrderCost(standardSvc, 2000, {
      boostServiceOverrides: { '1001': 25000 },
    }),
    50000
  );

  // Fixed package (max <= 1) ignores raw upstream min:100 and charges flat package rate
  const packageSvc: BoostServiceItem = {
    service: 9373,
    name: 'SEO Starter Package',
    type: 'Package',
    rate: 148750,
    min: 100,
    max: 1,
    dripfeed: false,
    refill: false,
    cancel: false,
    category: 'SEO',
  };
  assert.equal(isFixedPackageBoostService(packageSvc), true);
  assert.deepEqual(getBoostQuantityBounds(packageSvc), {
    isPackage: true,
    min: 1,
    max: 1,
    defaultQuantity: 1,
  });
  assert.equal(calculateBoostOrderCost(packageSvc, 1), 148750);

  assert.equal(requiresCustomCommentsInput({ type: 'Custom Comments', name: 'IG Comments' }), true);
  assert.equal(requiresCustomCommentsInput({ type: 'Default', name: 'IG Likes' }), false);

  const igServices = filterBoostServices(catalog, 'instagram', 'threads');
  assert.ok(igServices.length > 0);
  assert.ok(igServices.every((s) => getBoostPlatform(s.category, s.name) === 'instagram'));
});
