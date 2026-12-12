import test from 'node:test';
import assert from 'node:assert/strict';
import { createWallet } from '../app/js/wallet.js';

test('wallet awards, persists, and never spends below zero', () => {
  const map = new Map();
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) };
  const w = createWallet(storage);
  assert.equal(w.get(), 0);
  assert.equal(w.spend(), false);
  assert.equal(w.add(2), 2);
  assert.equal(createWallet(storage).get(), 2);
  assert.equal(w.spend(), true);
  assert.equal(w.spend(), true);
  assert.equal(w.spend(), false);
  assert.throws(() => w.add(-1));
  assert.throws(() => w.add(1.5));
  for (const bad of ['no', '-4', '3.2']) {
    map.set('bears.footballs', bad);
    assert.equal(w.get(), 0);
  }
});
