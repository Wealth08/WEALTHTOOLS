import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AIRLINE_BRANDS,
  applyBulkZeroServicePrice,
  applyTieredPriceMarkup,
  calculateForeignNumberPrice,
  canAccessAdminModule,
  canAccessAdminPortal,
  canCheckForeignNumberSms,
  createDefaultPricingConfig,
  createDefaultSiteContent,
  createDefaultTutorials,
  extractYouTubeEmbedUrl,
  filterForeignCountries,
  filterForeignServices,
  filterSocialCategories,
  filterSocialProducts,
  FOREIGN_CATALOG_VERSION,
  FOREIGN_NUMBER_CODE_TTL_MS,
  FOREIGN_NUMBER_COUNTRIES,
  FOREIGN_NUMBER_SERVICES,
  formatCountdownMs,
  formatForeignPhoneNumber,
  formatNGN,
  getAirlineLogoUrl,
  getForeignNumberExpiresAtMs,
  getReceiptFieldsForType,
  getSupportTierPrice,
  getWebAgencyPrice,
  isForeignNumberExpired,
  isWaybillExpired,
  popNavigationHistory,
  pushNavigationHistory,
  scaleForeignCountryPrices,
  scaleForeignServiceSurcharges,
  SERVICE_PRICES,
  SOCIAL_LOG_CATEGORIES,
  sortSocialProducts,
  SUPPORT_BOOKING_TIERS,
  validateWalletBalance,
} from './domain';
import {
  getAllCountries,
  getStatesForCountry,
  resolveGlobalLocation,
} from './geography';
import type { UserProfile } from '../types/wealthtools';

test('validateWalletBalance blocks execution when balance is insufficient', () => {
  const res = validateWalletBalance(2500, SERVICE_PRICES.receipt);
  assert.equal(res.ok, false);
  assert.equal(res.shortfall, 2500);
  assert.match(res.error ?? '', /Insufficient Funds/);
});

test('validateWalletBalance allows execution when balance equals or exceeds cost', () => {
  const exact = validateWalletBalance(5000, SERVICE_PRICES.receipt);
  assert.equal(exact.ok, true);
  assert.equal(exact.shortfall, 0);

  const surplus = validateWalletBalance(50000, SERVICE_PRICES.ai_video);
  assert.equal(surplus.ok, true);
});

test('RBAC permissions restrict sub-admin to assigned modules and grant super_admin full access', () => {
  const regularUser: UserProfile = {
    id: 'u1',
    email: 'user@example.com',
    fullName: 'User',
    role: 'user',
    permissions: [],
    walletBalance: 0,
    emailVerified: true,
    createdAt: '',
  };
  const subAdmin: UserProfile = {
    ...regularUser,
    id: 'u2',
    role: 'sub_admin',
    permissions: ['cargo', 'receipts'],
  };
  const superAdmin: UserProfile = {
    ...regularUser,
    id: 'u3',
    role: 'super_admin',
    permissions: [],
  };

  assert.equal(canAccessAdminPortal(regularUser), false);
  assert.equal(canAccessAdminPortal(subAdmin), true);
  assert.equal(canAccessAdminModule(subAdmin, 'cargo'), true);
  assert.equal(canAccessAdminModule(subAdmin, 'funding'), false);
  assert.equal(canAccessAdminModule(superAdmin, 'funding'), true);
  assert.equal(canAccessAdminModule(superAdmin, 'ai_video'), true);
  assert.equal(canAccessAdminModule(superAdmin, 'support'), true);
});

test('isWaybillExpired expires single_use shipments once delivered', () => {
  assert.equal(
    isWaybillExpired({ planType: 'single_use', status: 'in_transit', linkExpired: false }),
    false
  );
  assert.equal(
    isWaybillExpired({ planType: 'single_use', status: 'delivered', linkExpired: false }),
    true
  );
  assert.equal(
    isWaybillExpired({ planType: 'custom_build', status: 'delivered', linkExpired: false }),
    false
  );
});

test('getReceiptFieldsForType adapts dynamically across all 10 receipt platforms', () => {
  const binanceFields = getReceiptFieldsForType('binance');
  const okxFields = getReceiptFieldsForType('okx');
  const cashappFields = getReceiptFieldsForType('cashapp');
  const trustFields = getReceiptFieldsForType('trustwallet');
  const coinbaseFields = getReceiptFieldsForType('coinbase');
  const paypalFields = getReceiptFieldsForType('paypal');
  const venmoFields = getReceiptFieldsForType('venmo');
  const zelleFields = getReceiptFieldsForType('zelle');
  const gcashFields = getReceiptFieldsForType('gcash');
  const bankFields = getReceiptFieldsForType('bank_transfer');
  assert.ok(binanceFields.some((f) => f.key === 'orderId'));
  assert.ok(okxFields.some((f) => f.key === 'tokenPrice'));
  assert.ok(cashappFields.some((f) => f.key === 'cashtag'));
  assert.ok(trustFields.some((f) => f.key === 'recipientAddress'));
  assert.ok(coinbaseFields.some((f) => f.key === 'confirmations'));
  assert.ok(paypalFields.some((f) => f.key === 'recipientHandle'));
  assert.ok(venmoFields.some((f) => f.key === 'amountCents'));
  assert.ok(zelleFields.some((f) => f.key === 'confirmationNumber'));
  assert.ok(zelleFields.some((f) => f.key === 'paymentId'));
  assert.ok(gcashFields.some((f) => f.key === 'referenceNo'));
  assert.ok(gcashFields.some((f) => f.key === 'ecoGrams'));
  assert.ok(bankFields.some((f) => f.key === 'recipientBank'));
});

test('navigation history tracks and pops previous views cleanly', () => {
  let history: string[] = [];
  history = pushNavigationHistory(history, 'overview', 'receipts');
  history = pushNavigationHistory(history, 'receipts', 'cargo');
  // Navigating to same screen does not push duplicate
  history = pushNavigationHistory(history, 'cargo', 'cargo');
  assert.deepEqual(history, ['overview', 'receipts']);

  const firstPop = popNavigationHistory(history, 'overview');
  assert.equal(firstPop.previous, 'receipts');
  assert.deepEqual(firstPop.remaining, ['overview']);

  const secondPop = popNavigationHistory(firstPop.remaining, 'overview');
  assert.equal(secondPop.previous, 'overview');
  assert.deepEqual(secondPop.remaining, []);

  const emptyPop = popNavigationHistory([], 'overview');
  assert.equal(emptyPop.previous, 'overview');
});

test('pricing constants, support booking tiers, and formatter match specification', () => {
  assert.equal(SERVICE_PRICES.receipt, 5000);
  assert.equal(SERVICE_PRICES.flight_ticket, 6000);
  assert.equal(SERVICE_PRICES.consignment_video, 80000);
  assert.equal(getWebAgencyPrice('ecommerce'), 250000);
  assert.equal(getWebAgencyPrice('corporate'), 190000);
  assert.equal(getWebAgencyPrice('logistics'), 150000);
  assert.equal(getWebAgencyPrice('custom'), 200000);
  assert.equal(getSupportTierPrice('standard_call'), 100000);
  assert.equal(getSupportTierPrice('face_install'), 200000);
  assert.equal(getSupportTierPrice('full_body_install'), 250000);
  assert.equal(SUPPORT_BOOKING_TIERS.length, 3);
  assert.ok(AIRLINE_BRANDS.some((b) => b.id === 'emirates' && b.brandColor === '#D71921'));
  assert.equal(formatNGN(10000), '₦10,000');

  const flightBlock = validateWalletBalance(2500, SERVICE_PRICES.flight_ticket);
  assert.equal(flightBlock.ok, false);
  assert.equal(flightBlock.shortfall, 3500);

  const videoBlock = validateWalletBalance(50000, SERVICE_PRICES.consignment_video);
  assert.equal(videoBlock.ok, false);
  assert.equal(videoBlock.shortfall, 30000);
});

test('global geography database resolves countries, states, and coordinates worldwide', () => {
  const countries = getAllCountries();
  assert.ok(countries.length >= 240);
  const usStates = getStatesForCountry('US');
  assert.ok(usStates.length >= 50);
  const ngStates = getStatesForCountry('NG');
  assert.ok(ngStates.length >= 36);
  const loc = resolveGlobalLocation('US', 'CA');
  assert.equal(loc.label, 'California, United States');
  assert.ok(Math.abs(loc.lat - 36.7) < 3);
});

import {
  computeDraftSignature,
  isDownloadUnlocked,
  isOrderDeliverableUnlocked,
  WATERMARK_TEXT,
} from './watermark';

test('watermark and payment gating unlock clean downloads strictly after payment', () => {
  assert.equal(WATERMARK_TEXT, 'WEALTH DATA');
  const draftA = computeDraftSignature({ platform: 'binance', amount: '2000', recipient: 'Alice' });
  const draftEdited = computeDraftSignature({ amount: '5000', platform: 'binance', recipient: 'Alice' });
  const draftReordered = computeDraftSignature({ recipient: 'Alice', amount: '2000', platform: 'binance' });

  assert.equal(draftA, draftReordered);
  assert.notEqual(draftA, draftEdited);

  // Unpaid preview stays locked (retains WEALTH DATA watermark)
  assert.equal(isDownloadUnlocked({ paidSignature: null, currentSignature: draftA }), false);
  // Paid draft unlocks clean file
  assert.equal(isDownloadUnlocked({ paidSignature: draftA, currentSignature: draftA }), true);
  // Editing the paid draft immediately re-locks clean export & restores watermark
  assert.equal(isDownloadUnlocked({ paidSignature: draftA, currentSignature: draftEdited }), false);

  // Digital product deliverables only unlock if paid and completed
  assert.equal(
    isOrderDeliverableUnlocked({
      amountPaid: 0,
      status: 'completed',
      adminDeliverableDataUrl: 'data:video/mp4;base64,AAA',
    }),
    false
  );
  assert.equal(
    isOrderDeliverableUnlocked({
      amountPaid: 80000,
      status: 'pending',
      adminDeliverableDataUrl: 'data:video/mp4;base64,AAA',
    }),
    false
  );
  assert.equal(
    isOrderDeliverableUnlocked({
      amountPaid: 80000,
      status: 'completed',
      adminDeliverableDataUrl: 'data:video/mp4;base64,AAA',
    }),
    true
  );
});

test('social media accounts catalog and foreign numbers pricing/formatting work deterministically', () => {
  assert.ok(SOCIAL_LOG_CATEGORIES.length >= 24);
  const all = filterSocialCategories('');
  assert.equal(all.length, SOCIAL_LOG_CATEGORIES.length);

  const filtered = filterSocialCategories('Instagram');
  assert.ok(filtered.some((c) => c.id === 'instagram'));
  assert.ok(!filtered.some((c) => c.id === 'twitch'));

  assert.equal(FOREIGN_NUMBER_COUNTRIES.length, 151);
  assert.ok(FOREIGN_NUMBER_COUNTRIES.some((c) => c.code === 'US' && c.dialCode === '+1' && c.flag === '🇺🇸'));
  assert.ok(FOREIGN_NUMBER_COUNTRIES.some((c) => c.code === 'US_V' && c.dialCode === '+1' && c.flag === '🇺🇸'));
  assert.ok(FOREIGN_NUMBER_COUNTRIES.some((c) => c.code === 'AU_V' && c.dialCode === '+61' && c.flag === '🇦🇺'));
  assert.ok(FOREIGN_NUMBER_COUNTRIES.some((c) => c.code === 'NG' && c.dialCode === '+234'));
  assert.ok(FOREIGN_NUMBER_COUNTRIES.some((c) => c.code === 'JP' && c.dialCode === '+81'));

  const matchingCountries = filterForeignCountries('Nigeria');
  assert.ok(matchingCountries.some((c) => c.code === 'NG'));
  assert.ok(filterForeignCountries('Virtual').some((c) => c.code === 'US_V'));

  assert.equal(FOREIGN_NUMBER_SERVICES.length, 1371);
  for (const requiredProvider of [
    'WhatsApp',
    'Telegram',
    'Google/Gmail',
    'OpenAI / ChatGPT',
    '101Sweets',
    '1688',
    'AccountPatrol / MoneyPatrol',
    'Airbnb',
    'Amazon / Amazon Web Services',
    'Apple',
    'Battle.net / Blizzard',
    'Bet365',
    'Bet9ja',
    'BigToken',
    'StockX',
    'Suds Car Wash',
    'Zumper',
  ]) {
    assert.ok(
      FOREIGN_NUMBER_SERVICES.some((s) => s.name === requiredProvider),
      `Missing service provider: ${requiredProvider}`
    );
  }
  assert.ok(filterForeignServices('Bet365').some((s) => s.name === 'Bet365'));
  assert.ok(filterForeignServices('#1012').some((s) => s.id === '1012' && s.name === 'WhatsApp'));

  const usWhatsappOneTime = calculateForeignNumberPrice('US', '1012');
  assert.equal(usWhatsappOneTime, 6750 + 6786);

  const gbTelegramOneTime = calculateForeignNumberPrice('GB', '907');
  assert.equal(gbTelegramOneTime, 7150 + 5786);

  // Pure tiered markup boundary checks: 0..5000 (+50%), >5000 (+30%)
  assert.equal(applyTieredPriceMarkup(0), 0);
  assert.equal(applyTieredPriceMarkup(1000), 1500);
  assert.equal(applyTieredPriceMarkup(5000), 7500);
  assert.equal(applyTieredPriceMarkup(5001), 6501);
  assert.equal(applyTieredPriceMarkup(10000), 13000);

  const usPhone = formatForeignPhoneNumber('US', 8904312);
  assert.equal(usPhone, '+1 (415) 890-4312');
  const ukPhone = formatForeignPhoneNumber('GB', 7458123);
  assert.equal(ukPhone, '+44 7700 745 8123');
});

test('social product filtering, sorting, and live pricing config overrides & bulk admin helpers behave deterministically', () => {
  const twitch = SOCIAL_LOG_CATEGORIES.find((c) => c.id === 'twitch');
  assert.ok(twitch && twitch.products.length >= 3);
  assert.ok(twitch.products.every((p) => Boolean(p.subLabel)));

  const sortedByStock = sortSocialProducts(twitch.products, 'stock_desc');
  assert.ok(sortedByStock[0].stock >= sortedByStock[1].stock);

  const sortedByPriceAsc = sortSocialProducts(twitch.products, 'price_asc');
  assert.ok(sortedByPriceAsc[0].price <= sortedByPriceAsc[sortedByPriceAsc.length - 1].price);

  const sortedByPriceDesc = sortSocialProducts(twitch.products, 'price_desc');
  assert.ok(sortedByPriceDesc[0].price >= sortedByPriceDesc[sortedByPriceDesc.length - 1].price);

  const filtered = filterSocialProducts(twitch.products, '2024');
  assert.equal(filtered.length, 1);
  assert.match(filtered[0].title, /2024/);

  const defaults = createDefaultPricingConfig();
  assert.equal(defaults.foreignCatalogVersion, FOREIGN_CATALOG_VERSION);
  defaults.servicePrices.web_agency.ecommerce = 310000;
  defaults.servicePrices.support.standard_call = 125000;
  assert.equal(getWebAgencyPrice('ecommerce', defaults.servicePrices), 310000);
  assert.equal(getSupportTierPrice('standard_call', defaults.servicePrices), 125000);

  const customCountries = FOREIGN_NUMBER_COUNTRIES.map((c) =>
    c.code === 'US' ? { ...c, oneTimePrice: 8000 } : c
  );
  const customServices = FOREIGN_NUMBER_SERVICES.map((s) =>
    s.id === '1012' ? { ...s, surcharge: 2000 } : s
  );
  assert.equal(
    calculateForeignNumberPrice('US', '1012', customCountries, customServices),
    10000
  );

  // Bulk Admin pricing helpers
  const bulkPriced = applyBulkZeroServicePrice(FOREIGN_NUMBER_SERVICES, 1200);
  assert.equal(bulkPriced.find((s) => s.id === '1012')?.surcharge, 6786); // already priced unchanged
  assert.equal(bulkPriced.find((s) => s.name === '101Sweets')?.surcharge, 1200); // zero price updated

  const scaledServices = scaleForeignServiceSurcharges(
    [{ id: '1012', name: 'WhatsApp', surcharge: 4000 }],
    150
  );
  assert.equal(scaledServices[0].surcharge, 6000);

  const scaledCountries = scaleForeignCountryPrices(
    [{ id: 1, code: 'US', name: 'United States', dialCode: '+1', areaCodes: ['415'], oneTimePrice: 4000, availableCount: 100 }],
    50
  );
  assert.equal(scaledCountries[0].oneTimePrice, 2000);
});

test('foreign numbers enforce 5-minute expiry and strict single-use OTP check', () => {
  assert.equal(FOREIGN_NUMBER_CODE_TTL_MS, 300_000);
  const createdMs = Date.UTC(2026, 10, 15, 12, 0, 0);
  const createdAt = new Date(createdMs).toISOString();
  const expiresAt = new Date(createdMs + FOREIGN_NUMBER_CODE_TTL_MS).toISOString();

  assert.equal(getForeignNumberExpiresAtMs(createdAt, expiresAt), createdMs + 300_000);
  assert.equal(getForeignNumberExpiresAtMs(createdAt, null), createdMs + 300_000);

  // Within 5 minutes and unconsumed -> allowed
  assert.equal(isForeignNumberExpired(createdAt, expiresAt, createdMs + 60_000), false);
  assert.equal(
    canCheckForeignNumberSms({ createdAt, expiresAt, smsCode: null, codeConsumed: false }, createdMs + 60_000),
    true
  );

  // At or after 5 minutes -> expired and blocked
  assert.equal(isForeignNumberExpired(createdAt, expiresAt, createdMs + 300_000), true);
  assert.equal(
    canCheckForeignNumberSms({ createdAt, expiresAt, smsCode: null, codeConsumed: false }, createdMs + 300_000),
    false
  );

  // Already issued / consumed -> permanently blocked even before 5 minutes
  assert.equal(
    canCheckForeignNumberSms({ createdAt, expiresAt, smsCode: '482910', codeConsumed: false }, createdMs + 10_000),
    false
  );
  assert.equal(
    canCheckForeignNumberSms({ createdAt, expiresAt, smsCode: null, codeConsumed: true }, createdMs + 10_000),
    false
  );

  assert.equal(formatCountdownMs(300_000), '05:00');
  assert.equal(formatCountdownMs(65_000), '01:05');
  assert.equal(formatCountdownMs(-500), '00:00');
});

test('site CMS defaults, tutorials defaults, YouTube embed parser, and new RBAC modules behave correctly', () => {
  const site = createDefaultSiteContent();
  assert.equal(site.siteName, 'Wealthtools');
  assert.equal(site.supportEmail, 'support@wealthtool.online');
  assert.equal(site.whatsappUrl, 'https://wa.me/2349036592361');
  assert.equal(site.telegramUrl, 'https://t.me/wealthtoolssupport');
  assert.ok(site.kudaAccountNumber.length >= 10);
  assert.ok(site.footerCopyright.includes('Wealthtools'));

  const tutorials = createDefaultTutorials();
  assert.ok(tutorials.length >= 3);
  assert.ok(tutorials.every((t) => t.id && t.title && t.category));

  assert.equal(
    extractYouTubeEmbedUrl('https://youtube.com/shorts/dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(
    extractYouTubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5s'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(
    extractYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(extractYouTubeEmbedUrl('/uploads/tutorials/demo.mp4'), null);

  const subAdminWithTutorials: UserProfile = {
    id: 'sub1',
    email: 'sub@wealthtools.io',
    fullName: 'Sub',
    role: 'sub_admin',
    permissions: ['tutorials', 'site_settings'],
    walletBalance: 0,
    emailVerified: true,
    createdAt: '',
  };
  assert.equal(canAccessAdminModule(subAdminWithTutorials, 'tutorials'), true);
  assert.equal(canAccessAdminModule(subAdminWithTutorials, 'site_settings'), true);
  assert.equal(canAccessAdminModule(subAdminWithTutorials, 'funding'), false);
});

test('every AIRLINE_BRANDS entry has a valid local PNG logo asset on disk', () => {
  assert.equal(AIRLINE_BRANDS.length, 6);
  for (const airline of AIRLINE_BRANDS) {
    const url = getAirlineLogoUrl(airline.id);
    assert.equal(url, airline.logoUrl);
    assert.ok(url.startsWith('/assets/airlines/') && url.endsWith('.png'));
    const diskPath = path.join(process.cwd(), 'public', url);
    assert.ok(fs.existsSync(diskPath), `Missing airline logo file: ${diskPath}`);
    const bytes = fs.readFileSync(diskPath);
    assert.ok(bytes.length > 1000, `Airline logo file too small: ${diskPath}`);
    assert.equal(bytes.slice(0, 4).toString('hex'), '89504e47', `Not a valid PNG header: ${diskPath}`);
  }
});

