const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function load(request, ...args) {
  return request === 'homey' ? { Driver: class {} } : originalLoad.call(this, request, ...args);
};
const TWCDriver = require('../drivers/twc/driver');
Module._load = originalLoad;

const { Capability, ChargeStatus, ErrorMsg, Flow, Pairing } = require('../lib/constants');

function connectedCondition() {
  const listeners = new Map();
  const driver = new TWCDriver();
  driver.log = () => {};
  driver.homey = {
    flow: {
      getConditionCard(id) {
        return { registerRunListener(listener) { listeners.set(id, listener); } };
      },
    },
  };
  driver.registerFlows();
  return listeners.get(Flow.IS_CONNECTED);
}

function device(status, available = true) {
  return {
    getAvailable: () => available,
    getCapabilityValue(capability) {
      assert.equal(capability, Capability.ALARM_TWC_STATE_EVSE);
      return status;
    },
  };
}

test('connection condition recognizes plugged-in and disconnected states', async () => {
  const condition = connectedCondition();
  for (const status of [ChargeStatus.CONNECTED, ChargeStatus.CHARGING, ChargeStatus.FINISHED]) {
    assert.equal(await condition({ device: device(status) }), true, status);
  }
  assert.equal(await condition({ device: device(ChargeStatus.DISCONNECTED) }), false);
});

test('connection condition rejects unknown or unavailable readings', async () => {
  const condition = connectedCondition();
  for (const [status, available] of [
    [ChargeStatus.CONNECTED, false],
    [ChargeStatus.DISCONNECTED, false],
    [ChargeStatus.UNKNOWN, true],
    [ChargeStatus.ERROR, true],
    [null, true],
    ['unexpected', true],
  ]) {
    await assert.rejects(
      condition({ device: device(status, available) }),
      { message: ErrorMsg.CONNECTION_STATUS_UNAVAILABLE },
    );
  }
});

test('missing discovery strategy is reported during initialization and pairing', async () => {
  const driver = new TWCDriver();
  driver.log = () => {};
  driver.getDiscoveryStrategy = () => undefined;
  await assert.rejects(driver.onInit(), { message: ErrorMsg.DISCOVERY_UNAVAILABLE });

  const handlers = new Map();
  await driver.onPair({ setHandler(name, handler) { handlers.set(name, handler); } });
  await assert.rejects(handlers.get(Pairing.LIST_DEVICES)(), { message: ErrorMsg.DISCOVERY_UNAVAILABLE });
});
