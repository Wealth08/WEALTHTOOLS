import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEsimActivationDetails,
  filterEsimCountries,
  getCountryNetworks,
  getPlansForCountry,
} from './esim';
import { getAllCountries } from './geography';

test('getCountryNetworks returns authentic carriers for every world country', () => {
  const countries = getAllCountries();
  assert.ok(countries.length >= 240);

  assert.equal(getCountryNetworks('US', 'United States'), 'Verizon, AT&T');
  assert.equal(getCountryNetworks('GB', 'United Kingdom'), 'EE, Vodafone, O2');
  assert.equal(getCountryNetworks('NG', 'Nigeria'), 'MTN, Airtel, 9mobile');

  for (const country of countries) {
    const net = getCountryNetworks(country.isoCode, country.name);
    assert.ok(net.trim().length > 3, `Expected carrier string for ${country.name}`);
  }
});

test('filterEsimCountries matches by name, iso code, and local carrier', () => {
  const countries = getAllCountries();
  const us = filterEsimCountries(countries, 'United States');
  assert.ok(us.some((c) => c.isoCode === 'US'));

  const verizon = filterEsimCountries(countries, 'Verizon');
  assert.ok(verizon.some((c) => c.isoCode === 'US'));

  const ng = filterEsimCountries(countries, 'MTN');
  assert.ok(ng.some((c) => c.isoCode === 'NG'));
});

test('getPlansForCountry returns tiered plans with scaling esimRatePercent', () => {
  const basePlans = getPlansForCountry('US', 'United States', 100);
  assert.ok(basePlans.length >= 20);
  assert.equal(basePlans[0].dataLabel, '0.1');
  assert.equal(basePlans[0].price, 1248);
  assert.equal(basePlans[0].networks, 'Verizon, AT&T');

  const topPlan = basePlans[basePlans.length - 1];
  assert.equal(topPlan.dataLabel, '50');
  assert.equal(topPlan.validityDays, 180);
  assert.equal(topPlan.price, 132496);

  const scaledPlans = getPlansForCountry('US', 'United States', 150);
  assert.equal(scaledPlans[0].price, 1872);
});

test('buildEsimActivationDetails produces deterministic scannable LPA string and ICCID', () => {
  const plan = getPlansForCountry('GB', 'United Kingdom')[5];
  const details = buildEsimActivationDetails({
    orderId: 'ord-esim-001',
    countryIso: 'GB',
    countryName: 'United Kingdom',
    plan,
    seedTag: 'DEMO',
  });

  assert.match(details.lpaString, /^LPA:1\$smdp\.global-esim\.wealthtools\.io\$WT-GB-/);
  assert.equal(details.iccid.length, 20);
  assert.ok(details.iccid.startsWith('8901'));
  assert.equal(details.networks, 'EE, Vodafone, O2');
  assert.equal(details.apn, 'globaldata');
});
