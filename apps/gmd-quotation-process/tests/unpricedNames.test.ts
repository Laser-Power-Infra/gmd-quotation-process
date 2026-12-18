import test from 'node:test'
import assert from 'node:assert/strict'
import { unpricedNames } from '../lib/docketEmailSend'

test('unpriced lines are named once; CF sets are not named', () => {
  const all = [
    { id: '1', itemName: 'Sluice Valve', size: '100', itemType: 'SLUICE VALVE' },
    { id: '2', itemName: 'Butterfly Valve', size: '150', itemType: 'BUTTERFLY VALVE' },
    { id: '3', itemName: 'CF set for Butterfly Valve', size: '150', itemType: 'CF SET' },
    { id: '4', itemName: 'Butterfly Valve', size: '150', itemType: 'BUTTERFLY VALVE' },
  ]
  assert.deepEqual(unpricedNames(all, [{ id: '1' }]), ['Butterfly Valve 150'])
})
