import assert from 'node:assert/strict';
import test from 'node:test';
import { TWCVersion } from '../lib/version';

test('reads IEEE 1547 CRC metadata from the version API', () => {
  const version = new TWCVersion({
    IEEE1547VfTripsCrc: 'BB5EABC5',
    IEEE1547RideThruMomentaryCessationCrc: '753C17D3',
    IEEE1547CombinedComplianceCrc: '81DD267F',
  });

  assert.equal(version.getIEEE1547VfTripsCrc(), 'BB5EABC5');
  assert.equal(version.getIEEE1547RideThruMomentaryCessationCrc(), '753C17D3');
  assert.equal(version.getIEEE1547CombinedComplianceCrc(), '81DD267F');
});

test('returns empty strings when the version API omits CRC metadata', () => {
  const version = new TWCVersion({});

  assert.equal(version.getIEEE1547VfTripsCrc(), '');
  assert.equal(version.getIEEE1547RideThruMomentaryCessationCrc(), '');
  assert.equal(version.getIEEE1547CombinedComplianceCrc(), '');
});
