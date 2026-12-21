const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function load(request, ...args) {
  return request === 'homey' ? { Device: class {} } : originalLoad.call(this, request, ...args);
};
const TWCDevice = require('../drivers/twc/device');
Module._load = originalLoad;

const { TWCVersion } = require('../lib/version');
const { ErrorMsg, Log, Settings } = require('../lib/constants');

function makeDevice() {
  const device = new TWCDevice();
  const events = [];
  Object.assign(device, {
    log() {},
    error() {},
    getData() { return { id: 'serial-1' }; },
    getSettings() { return { polling_interval: 60 }; },
    async setSettings() {},
    async setStoreValue() {},
    async setAvailable() { events.push('available'); },
    async setUnavailable(message) { events.push(`unavailable: ${message}`); },
  });
  return { device, events };
}

test('a failed version request is attempted once and the next poll can recover', async () => {
  const { device, events } = makeDevice();
  let versionCalls = 0;
  let telemetryCalls = 0;
  device.api = {
    address: '192.0.2.1',
    async getVersion() {
      versionCalls++;
      return versionCalls === 1 ? null : new TWCVersion({ serial_number: 'serial-1' });
    },
    getLastError() { return 'version failed'; },
    async getWifiStatus() { telemetryCalls++; return null; },
    async getLifetime() { telemetryCalls++; return null; },
    async getVitals() { telemetryCalls++; return null; },
  };
  try {
    await device.getChargerState();
    assert.equal(versionCalls, 1);
    assert.equal(telemetryCalls, 0);
    assert.deepEqual(events, ['unavailable: version failed']);

    await device.getChargerState();
    assert.equal(versionCalls, 2);
    assert.equal(telemetryCalls, 3);
    assert.deepEqual(events, ['unavailable: version failed', 'available']);
  } finally {
    device.cleanupPolling();
  }
});

test('stores IEEE 1547 CRC metadata in device settings', async () => {
  const { device } = makeDevice();
  const appliedSettings = [];
  device.setSettings = async (settings) => { appliedSettings.push(settings); };
  device.api = {
    address: '192.0.2.1',
    async getVersion() {
      return new TWCVersion({
        serial_number: 'serial-1',
        IEEE1547VfTripsCrc: 'BB5EABC5',
        IEEE1547RideThruMomentaryCessationCrc: '753C17D3',
        IEEE1547CombinedComplianceCrc: '81DD267F',
      });
    },
    getLastError() { return null; },
    async getWifiStatus() { return null; },
    async getLifetime() { return null; },
    async getVitals() { return null; },
  };

  try {
    await device.getChargerState();
    assert.equal(appliedSettings[0][Settings.IEEE1547_VF_TRIPS_CRC], 'BB5EABC5');
    assert.equal(appliedSettings[0][Settings.IEEE1547_RIDE_THRU_MOMENTARY_CESSATION_CRC], '753C17D3');
    assert.equal(appliedSettings[0][Settings.IEEE1547_COMBINED_COMPLIANCE_CRC], '81DD267F');
  } finally {
    device.cleanupPolling();
  }
});

test('IP discovery queues a fresh poll and discards an old in-flight poll', { timeout: 3000 }, async () => {
  const { device, events } = makeDevice();
  const originalFetch = globalThis.fetch;
  let finishOld;
  let stored;
  const storedPromise = new Promise((resolve) => { stored = resolve; });
  let available;
  const availablePromise = new Promise((resolve) => { available = resolve; });
  device.api = {
    address: '192.0.2.1',
    getVersion: () => new Promise((resolve) => { finishOld = resolve; }),
  };
  device.setStoreValue = async () => { stored(); };
  device.setAvailable = async () => { events.push('available'); available(); };
  globalThis.fetch = async (url) => String(url).endsWith('/version')
    ? new Response('{"serial_number":"serial-1"}')
    : new Response('', { status: 503 });

  try {
    const oldPoll = device.getChargerState();
    device.onDiscoveryResult({ address: '192.0.2.2' });
    await storedPromise;
    finishOld(null);
    await oldPoll;
    await availablePromise;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(device.api.address, '192.0.2.2');
    assert.deepEqual(events, ['available']);
  } finally {
    globalThis.fetch = originalFetch;
    if (finishOld) finishOld(null);
    device.cleanupPolling();
  }
});

test('serial mismatch does not fetch telemetry or mark the device available', async () => {
  const { device, events } = makeDevice();
  let telemetryCalls = 0;
  device.api = {
    address: '192.0.2.1',
    async getVersion() { return new TWCVersion({ serial_number: 'other' }); },
    async getWifiStatus() { telemetryCalls++; return null; },
    async getLifetime() { telemetryCalls++; return null; },
    async getVitals() { telemetryCalls++; return null; },
  };
  try {
    await device.getChargerState();
    assert.equal(telemetryCalls, 0);
    assert.ok(events.every((event) => event.startsWith('unavailable:')));
    assert.ok(events.length > 0);
  } finally {
    device.cleanupPolling();
  }
});

test('startup discovery accepts only the matching serial and persists its IP', async () => {
  const { device } = makeDevice();
  const originalFetch = globalThis.fetch;
  const stored = [];
  let polls = 0;
  device.api = { address: '192.0.2.1' };
  device.driver = {
    getDiscoveryStrategy: () => ({
      getDiscoveryResults: () => ({
        other: { address: '192.0.2.2' },
        match: { address: '192.0.2.3' },
      }),
    }),
  };
  device.setStoreValue = async (key, value) => { stored.push([key, value]); };
  device.getChargerState = async () => { polls++; };
  globalThis.fetch = async (url) => new Response(JSON.stringify({
    serial_number: String(url).includes('192.0.2.3') ? 'serial-1' : 'other',
  }));
  try {
    await device.reconcileDiscoveryAddress();
    assert.equal(device.api.address, '192.0.2.3');
    assert.deepEqual(stored, [['ip', '192.0.2.3']]);
    assert.equal(polls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('startup discovery logs a missing discovery strategy', async () => {
  const { device } = makeDevice();
  const errors = [];
  device.driver = { getDiscoveryStrategy: () => undefined };
  device.error = (...args) => errors.push(args);

  await device.reconcileDiscoveryAddress();
  assert.equal(errors.length, 1);
  assert.equal(errors[0][0], `${Log.IP_RECONCILE_FAILED}${ErrorMsg.DISCOVERY_UNAVAILABLE}`);
});

test('deleting a device during a poll prevents updates and rescheduling', async () => {
  const { device, events } = makeDevice();
  let finishVersion;
  device.api = {
    address: '192.0.2.1',
    getVersion: () => new Promise((resolve) => { finishVersion = resolve; }),
  };
  const poll = device.getChargerState();
  await device.onDeleted();
  finishVersion(null);
  await poll;
  assert.deepEqual(events, []);
  assert.equal(device.pollIntervals.length, 0);
});
