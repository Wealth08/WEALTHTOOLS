import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrackingShareUrl,
  calculateBearingDegrees,
  calculateDistanceKm,
  computeShipmentTelemetry,
  extractTrackingCode,
  generateRandomShareToken,
  generateStandaloneTrackerHtml,
} from './cargo.ts';
import type { CargoShipment } from '../types/wealthtools.ts';

function makeSampleShipment(overrides: Partial<CargoShipment> = {}): CargoShipment {
  return {
    id: 'crg-test-1',
    userId: 'usr-1',
    trackingCode: 'WT-849201',
    shareToken: 'k8m2p9x4v7q3n1',
    planType: 'single_use',
    companyName: 'Wealthtools Express Freight',
    senderName: 'Lagos Export Hub',
    receiverName: 'London Tech Imports Ltd',
    cargoDescription: 'Precision Electronics (4 Pallets)',
    originLabel: 'Lagos, Nigeria',
    originCoords: { lat: 6.5244, lng: 3.3792 },
    destinationLabel: 'London, United Kingdom',
    destinationCoords: { lat: 51.5074, lng: -0.1278 },
    currentCoords: { lat: 33.5731, lng: -7.5898 },
    status: 'at_checkpoint',
    linkExpired: false,
    waypoints: [
      {
        id: 'wp-1',
        locationName: 'Lagos Terminal',
        lat: 6.5244,
        lng: 3.3792,
        statusText: 'Waybill created',
        recordedAt: '2026-12-01T10:00:00.000Z',
        recordedBy: 'System',
      },
      {
        id: 'wp-2',
        locationName: 'Casablanca Hub',
        lat: 33.5731,
        lng: -7.5898,
        statusText: 'Transit scan completed',
        recordedAt: '2026-12-02T14:00:00.000Z',
        recordedBy: 'Admin',
      },
    ],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T14:00:00.000Z',
    ...overrides,
  };
}

describe('Cargo telemetry & opaque shareable link helpers', () => {
  it('generates opaque random share tokens and builds /s/:token URLs', () => {
    const token = generateRandomShareToken();
    assert.match(token, /^[a-z0-9]{14}$/);
    assert.equal(
      buildTrackingShareUrl(token, 'https://parcelverify.example/'),
      `https://parcelverify.example/s/${token}`
    );
    assert.equal(
      buildTrackingShareUrl('abc123def456', 'track.carrier.example'),
      'https://track.carrier.example/s/abc123def456'
    );
    assert.equal(buildTrackingShareUrl('abc123def456', ''), '/s/abc123def456');
  });

  it('extracts tracking codes or opaque tokens from /s/, /track/, and query strings', () => {
    assert.equal(extractTrackingCode('https://track.example.com/s/k8m2p9x4v7q3n1'), 'k8m2p9x4v7q3n1');
    assert.equal(extractTrackingCode('https://track.example.com/track/WT-849201?foo=1'), 'WT-849201');
    assert.equal(extractTrackingCode('https://example.com/?track=wt-554433'), 'WT-554433');
    assert.equal(extractTrackingCode('WT-849201'), 'WT-849201');
    assert.equal(extractTrackingCode('   '), '');
  });

  it('computes Haversine distance and compass bearing accurately', () => {
    const dist = calculateDistanceKm(
      { lat: 6.5244, lng: 3.3792 },
      { lat: 51.5074, lng: -0.1278 }
    );
    assert.ok(dist > 4900 && dist < 5150, `Expected ~5010 km, got ${dist}`);

    const bearing = calculateBearingDegrees(
      { lat: 6.5244, lng: 3.3792 },
      { lat: 51.5074, lng: -0.1278 }
    );
    assert.ok(bearing.degrees >= 340 || bearing.degrees <= 15);
    assert.match(bearing.label, /°$/);
  });

  it('computes milestone stages, progress, and standalone HTML without backlinks', () => {
    const sample = makeSampleShipment();
    const active = computeShipmentTelemetry(sample);
    assert.equal(active.milestoneIndex, 2);
    assert.equal(active.milestones.length, 5);
    assert.equal(active.milestones[2].current, true);
    assert.equal(active.milestones[0].completed, true);
    assert.ok(active.progressPercent >= 58 && active.progressPercent < 100);
    assert.equal(active.customsChecks.length, 4);
    assert.equal(active.securitySealCode, 'WT-SEAL-849201');

    const html = generateStandaloneTrackerHtml(sample, active);
    assert.ok(html.includes('WT-849201'));
    assert.ok(html.includes('Casablanca Hub'));
    assert.ok(html.includes('<div id="map"></div>'));
    assert.ok(!html.includes('aistudio.google.com'));
    assert.ok(!html.includes('Return'));
  });
});
