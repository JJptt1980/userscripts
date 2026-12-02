'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('ruten-tweaks.user.js', 'utf8');
let observerCallback;
let confirmRuns = 0;

class FakeMutationObserver {
  constructor(callback) {
    observerCallback = callback;
  }
  observe() {}
}

const document = {
  cookie: 'adultchk=ok',
  documentElement: {},
  body: {},
  querySelectorAll() {
    confirmRuns++;
    return [];
  },
  addEventListener() {},
};

vm.runInNewContext(source, {
  document,
  window: { addEventListener() {} },
  MutationObserver: FakeMutationObserver,
  requestAnimationFrame(callback) { callback(); },
  setTimeout(callback) { callback(); },
  getComputedStyle() { return { visibility: 'visible', display: 'block' }; },
  console: { log() {} },
  Date,
});

assert.equal(typeof observerCallback, 'function', 'observer callback should be installed');

const products = Array.from({ length: 10000 }, (_, index) => ({
  nodeType: 1,
  textContent: `商品 ${index} 價格 $999`,
}));
observerCallback(products.map((node) => ({ addedNodes: [node] })));
assert.equal(confirmRuns, 0, 'ordinary product additions should not run tryConfirm');

observerCallback([{ addedNodes: [{ nodeType: 1, textContent: '已滿18歲，確認進入' }] }]);
assert.equal(confirmRuns, 1, 'an added age confirmation button should run tryConfirm');

console.log('ruten tests passed');
