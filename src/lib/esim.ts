import type { EsimActivationDetails, EsimPlan } from '../types/wealthtools';
import type { GlobalCountryOption } from './geography';

export const COUNTRY_CARRIERS: Record<string, string> = {
  US: 'Verizon, AT&T',
  GB: 'EE, Vodafone, O2',
  CA: 'Rogers, Bell, Telus',
  NG: 'MTN, Airtel, 9mobile',
  GH: 'MTN, Telecel Ghana',
  KE: 'Safaricom, Airtel Kenya',
  ZA: 'Vodacom, MTN',
  EG: 'Vodafone, Orange, Etisalat',
  MA: 'Maroc Telecom, Orange',
  DZ: 'Mobilis, Djezzy, Ooredoo',
  TN: 'Ooredoo, Orange, Tunisie Telecom',
  ET: 'Ethio Telecom, Safaricom',
  SN: 'Orange, Free Senegal',
  CI: 'Orange, MTN, Moov',
  CM: 'MTN, Orange Cameroon',
  TZ: 'Vodacom, Airtel, Tigo',
  UG: 'MTN, Airtel Uganda',
  RW: 'MTN, Airtel Rwanda',
  DE: 'Telekom, Vodafone, O2',
  FR: 'Orange, SFR, Bouygues',
  ES: 'Movistar, Orange, Vodafone',
  IT: 'TIM, Vodafone, WindTre',
  NL: 'KPN, Vodafone, Odido',
  BE: 'Proximus, Orange, Base',
  CH: 'Swisscom, Sunrise, Salt',
  AT: 'A1, Magenta, Drei',
  PT: 'MEO, Vodafone, NOS',
  IE: 'Vodafone, Three, Eir',
  SE: 'Telia, Tele2, Tre',
  NO: 'Telenor, Telia',
  DK: 'TDC, Telenor, Telia',
  FI: 'Elisa, Telia, DNA',
  PL: 'Orange, Play, Plus, T-Mobile',
  CZ: 'T-Mobile, O2, Vodafone',
  GR: 'Cosmote, Vodafone, Nova',
  TR: 'Turkcell, Vodafone, Türk Telekom',
  RU: 'MTS, MegaFon, Beeline',
  UA: 'Kyivstar, Vodafone, lifecell',
  RO: 'Orange, Vodafone, Digi',
  HU: 'Telekom, Yettel, Vodafone',
  HR: 'Hrvatski Telekom, A1',
  BG: 'A1, Yettel, Vivacom',
  IS: 'Síminn, Vodafone, Nova',
  AE: 'Etisalat (e&), du',
  SA: 'STC, Mobily, Zain',
  QA: 'Ooredoo, Vodafone Qatar',
  KW: 'Zain, Ooredoo, stc',
  BH: 'Batelco, Zain, stc',
  OM: 'Omantel, Ooredoo',
  JO: 'Zain, Orange, Umniah',
  IL: 'Pelephone, Cellcom, Partner',
  LB: 'Alfa, touch',
  JP: 'NTT Docomo, SoftBank, KDDI',
  KR: 'SK Telecom, KT, LG U+',
  CN: 'China Mobile, China Unicom',
  HK: 'CSL, SmarTone, 3HK',
  TW: 'Chunghwa Telecom, Taiwan Mobile',
  SG: 'Singtel, StarHub, M1',
  MY: 'Maxis, CelcomDigi, U Mobile',
  TH: 'AIS, TrueMove H, dtac',
  VN: 'Viettel, Vinaphone, MobiFone',
  PH: 'Globe, Smart, DITO',
  ID: 'Telkomsel, Indosat, XL Axiata',
  IN: 'Jio, Airtel, Vi',
  PK: 'Jazz, Telenor, Zong',
  BD: 'Grameenphone, Robi, Banglalink',
  LK: 'Dialog, Mobitel',
  AU: 'Telstra, Optus, Vodafone',
  NZ: 'Spark, One NZ, 2degrees',
  BR: 'Vivo, Claro, TIM',
  MX: 'Telcel, AT&T Mexico',
  AR: 'Claro, Movistar, Personal',
  CO: 'Claro, Movistar, Tigo',
  CL: 'Entel, Movistar, Claro',
  PE: 'Claro, Movistar, Entel',
  EC: 'Claro, Movistar',
  CR: 'Kolbi, Claro, Liberty',
  PA: 'Más Móvil, Tigo',
  DO: 'Claro, Altice',
  JM: 'Digicel, Flow',
  PR: 'Liberty, T-Mobile, Claro',
  TT: 'bmobile, Digicel',
  BS: 'BTC, Aliv',
  BB: 'Flow, Digicel',
  KZ: 'Kcell, Beeline, Tele2',
  UZ: 'Ucell, Beeline, Mobiuz',
  GE: 'MagtiCom, Silknet',
  AZ: 'Azercell, Bakcell, Nar',
  AM: 'Viva-MTS, Team, Ucom',
  LU: 'POST, Tango, Orange',
  MT: 'Epic, GO, Melita',
  CY: 'Cytamobile-Vodafone, Epic',
  EE: 'Telia, Elisa, Tele2',
  LV: 'LMT, Tele2, Bite',
  LT: 'Telia, Bite, Tele2',
  SK: 'Orange, Telekom, O2',
  SI: 'Telekom Slovenije, A1, Telemach',
  RS: 'mts, Yettel, A1',
  AL: 'Vodafone, One Albania',
  MK: 'Makedonski Telekom, A1',
  BA: 'BH Telecom, m:tel',
  ME: 'Crnogorski Telekom, One',
};

export interface BaseEsimPlanDef {
  id: string;
  dataLabel: string;
  dataUnit: 'GB';
  validityDays: number;
  speed: string;
  basePriceNgn: number;
}

export const ESIM_BASE_PLANS: BaseEsimPlanDef[] = [
  { id: 'esim-01gb-7d', dataLabel: '0.1', dataUnit: 'GB', validityDays: 7, speed: '3G/4G/5G', basePriceNgn: 1248 },
  { id: 'esim-049gb-1d', dataLabel: '0.49', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 2184 },
  { id: 'esim-049gb-7d', dataLabel: '0.49', dataUnit: 'GB', validityDays: 7, speed: '3G/4G/5G', basePriceNgn: 2184 },
  { id: 'esim-1gb-1d-a', dataLabel: '1', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 3432 },
  { id: 'esim-1gb-1d-b', dataLabel: '1', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 3744 },
  { id: 'esim-1gb-7d', dataLabel: '1', dataUnit: 'GB', validityDays: 7, speed: '3G/4G/5G', basePriceNgn: 4056 },
  { id: 'esim-2gb-1d', dataLabel: '2', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 6552 },
  { id: 'esim-1500mb-1d', dataLabel: '1.5', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 6864 },
  { id: 'esim-2gb-7d', dataLabel: '2', dataUnit: 'GB', validityDays: 7, speed: '3G/4G/5G', basePriceNgn: 6864 },
  { id: 'esim-3gb-15d-a', dataLabel: '3', dataUnit: 'GB', validityDays: 15, speed: '3G/4G/5G', basePriceNgn: 8382 },
  { id: 'esim-3gb-15d-b', dataLabel: '3', dataUnit: 'GB', validityDays: 15, speed: '3G/4G/5G', basePriceNgn: 8653 },
  { id: 'esim-3gb-30d', dataLabel: '3', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 9464 },
  { id: 'esim-5gb-30d-a', dataLabel: '5', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 12438 },
  { id: 'esim-5gb-30d-b', dataLabel: '5', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 12979 },
  { id: 'esim-10gb-1d', dataLabel: '10', dataUnit: 'GB', validityDays: 1, speed: '3G/4G/5G', basePriceNgn: 18658 },
  { id: 'esim-10gb-7d', dataLabel: '10', dataUnit: 'GB', validityDays: 7, speed: '3G/4G/5G', basePriceNgn: 20821 },
  { id: 'esim-10gb-30d-a', dataLabel: '10', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 22984 },
  { id: 'esim-10gb-30d-b', dataLabel: '10', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 25147 },
  { id: 'esim-15gb-30d', dataLabel: '15', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 32178 },
  { id: 'esim-20gb-30d-a', dataLabel: '20', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 43805 },
  { id: 'esim-20gb-30d-b', dataLabel: '20', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 47050 },
  { id: 'esim-20gb-90d', dataLabel: '20', dataUnit: 'GB', validityDays: 90, speed: '3G/4G/5G', basePriceNgn: 54080 },
  { id: 'esim-50gb-30d', dataLabel: '50', dataUnit: 'GB', validityDays: 30, speed: '3G/4G/5G', basePriceNgn: 105997 },
  { id: 'esim-50gb-180d', dataLabel: '50', dataUnit: 'GB', validityDays: 180, speed: '3G/4G/5G', basePriceNgn: 132496 },
];

export function getCountryNetworks(isoCode: string, countryName: string): string {
  const upper = (isoCode || '').trim().toUpperCase();
  if (COUNTRY_CARRIERS[upper]) {
    return COUNTRY_CARRIERS[upper];
  }
  const cleanName = (countryName || 'Global').split(',')[0].trim();
  return `${cleanName} Telecom, Global 5G Roaming`;
}

export function filterEsimCountries(
  countries: GlobalCountryOption[],
  query: string
): GlobalCountryOption[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return countries;
  return countries.filter((c) => {
    const carriers = getCountryNetworks(c.isoCode, c.name).toLowerCase();
    return (
      c.name.toLowerCase().includes(clean) ||
      c.isoCode.toLowerCase().includes(clean) ||
      carriers.includes(clean)
    );
  });
}

export function getPlansForCountry(
  countryIso: string,
  countryName: string,
  esimRatePercent = 100
): EsimPlan[] {
  const safePercent =
    Number.isFinite(esimRatePercent) && esimRatePercent > 0 ? esimRatePercent : 100;
  const networks = getCountryNetworks(countryIso, countryName);
  return ESIM_BASE_PLANS.map((plan) => ({
    id: plan.id,
    dataLabel: plan.dataLabel,
    dataUnit: plan.dataUnit,
    validityDays: plan.validityDays,
    speed: plan.speed,
    price: Math.max(100, Math.round((plan.basePriceNgn * safePercent) / 100)),
    networks,
  }));
}

function deterministicDigits(seed: string, length: number): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let out = '';
  let state = Math.abs(hash) || 1948271;
  while (out.length < length) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out += String(state);
  }
  return out.slice(0, length);
}

export function buildEsimActivationDetails(params: {
  orderId: string;
  countryIso: string;
  countryName: string;
  plan: EsimPlan;
  seedTag?: string;
}): EsimActivationDetails {
  const iso = (params.countryIso || 'US').toUpperCase();
  const seed = `${params.orderId}-${iso}-${params.plan.id}-${params.seedTag || 'WT'}`;
  const iccidBody = deterministicDigits(seed, 16);
  const iccid = `8901${iccidBody}`.slice(0, 20);
  const smdpAddress = 'smdp.global-esim.wealthtools.io';
  const codeA = deterministicDigits(`${seed}-a`, 6);
  const codeB = deterministicDigits(`${seed}-b`, 4);
  const codeC = deterministicDigits(`${seed}-c`, 6);
  const activationCode = `WT-${iso}-${codeA}-${codeB}-${codeC}`;
  const lpaString = `LPA:1$${smdpAddress}$${activationCode}`;
  const pin = deterministicDigits(`${seed}-pin`, 4);
  const puk = deterministicDigits(`${seed}-puk`, 8);

  return {
    iccid,
    smdpAddress,
    activationCode,
    lpaString,
    apn: 'globaldata',
    pin,
    puk,
    countryIso: iso,
    countryName: params.countryName,
    networks: params.plan.networks,
    dataLabel: `${params.plan.dataLabel} ${params.plan.dataUnit}`,
    validityDays: params.plan.validityDays,
    speed: params.plan.speed,
  };
}
