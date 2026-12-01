import '../testSupport/registerDom.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followLoaderProgress, loaderProgressAt } from './loaderProgress.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('the fill climbs with each stage and never tops out before the opening', () => {
  const levels = [0, 1, 2, 4, 8, 40].map(loaderProgressAt);
  for (let i = 1; i < levels.length; i += 1)
    assert.ok(levels[i] >= levels[i - 1]);
  assert.ok(levels[0] > 0 && levels[0] < 0.15);
  assert.ok(levels.at(-1) <= 0.94);
});

test('each new status text raises --loader-progress; the same text does not', async () => {
  const screen = document.createElement('div');
  const status = document.createElement('p');
  status.textContent = 'Initializing…';
  screen.append(status);
  const stop = followLoaderProgress(screen, status);
  const level = () => Number(screen.style.getPropertyValue('--loader-progress'));
  const start = level();
  status.textContent = 'Configuring viewer...';
  await flush();
  const one = level();
  assert.ok(one > start);
  status.textContent = 'Configuring viewer...';
  await flush();
  assert.equal(level(), one);
  stop();
  status.textContent = 'Initializing systems...';
  await flush();
  assert.equal(level(), one);
});

test('missing elements are a no-op', () => {
  assert.equal(typeof followLoaderProgress(null, null), 'function');
});
