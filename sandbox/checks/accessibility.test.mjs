import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { sandboxPage, sandboxURL } from './browser.mjs';
import { exitStatus, render, summarize } from './report.mjs';

const rule = {
  id: 'label', tags: ['wcag2a', 'wcag412'], impact: 'critical',
  help: 'Missing label', helpUrl: 'https://example.test/rule',
  nodes: [{ target: ['#uid'], html: '<input id="uid">', failureSummary: 'Add a label' }],
};
const state = {
  role: 'requester', state: 'Profile', viewport: { width: 1280, height: 720 },
  violations: [rule], incomplete: [],
};

test('only accept local sandbox origins and honor explicit port selection', () => {
  assert.equal(sandboxURL(), 'http://127.0.0.1:5285');
  assert.equal(sandboxURL({ SANDBOX_PORT: '5286' }), 'http://127.0.0.1:5286');
  assert.equal(sandboxURL({ A11Y_BASE_URL: 'http://localhost:5287/', SANDBOX_PORT: '5286' }), 'http://127.0.0.1:5287');
  for (const url of ['http://example.test:5285', 'http://localhost:5285/path', 'http://user@localhost:5285']) {
    assert.throws(() => sandboxURL({ A11Y_BASE_URL: url }));
  }
});

test('a failed stylesheet invalidates the scan without double-counting blocked requests or cancelled navigation', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const errors = [];
  const origin = sandboxURL({});
  const page = await sandboxPage(browser, origin, message => errors.push(message), { readOnly: true });
  await page.route('/profile', route => route.fulfill({
    contentType: 'text/html', body: '<link rel="stylesheet" href="/style.css"><h1>Profile</h1>',
  }));
  await page.route('/style.css', route => route.abort('connectionreset'));
  await page.goto('/profile');
  assert.equal(await page.getByRole('heading').textContent(), 'Profile');
  assert.deepEqual(errors, ['net::ERR_CONNECTION_RESET ' + origin + '/style.css']);
  assert.equal(exitStatus({ states: [state], errors }, true), 2);

  await page.evaluate(() => fetch('/blocked', { method: 'POST' }).catch(() => {}));
  await page.route('/cancelled', route => route.abort('aborted'));
  await assert.rejects(page.goto('/cancelled'), /ERR_ABORTED/);
  assert.deepEqual(errors.slice(1), ['Blocked POST /blocked']);
});

test('distinguish repeated occurrences from rules and manual reviews', () => {
  const review = { ...state, violations: [], incomplete: [rule] };
  const summary = summarize([state, state, review]);
  assert.deepEqual(summary, {
    affected: 2, occurrences: 2, review: 1, rules: [{ id: 'label', level: 'A', states: 2, count: 2 }],
  });
  assert.equal(exitStatus({ states: [review], errors: [] }, false), 0);
});

test('group violations by axe level tags across WCAG versions, independently of impact', () => {
  const violations = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'wcag2aaa']
    .map(tag => ({ ...rule, id: tag, tags: ['wcag143', tag] }));
  const { rules } = summarize([{ ...state, violations }]);
  assert.deepEqual(rules.map(r => r.level), ['A', 'AA', 'A', 'AA', 'A', 'AA', '']);
});

test('advisory mode tolerates violations and still fails for broken or empty scans', () => {
  const report = { states: [state], errors: [] };
  assert.equal(exitStatus(report, true), 0);
  assert.equal(exitStatus(report, false), 1);
  for (const advisory of [true, false]) {
    assert.equal(exitStatus({ ...report, states: [] }, advisory), 2);
    assert.equal(exitStatus({ ...report, errors: [{ message: 'Navigation failed' }] }, advisory), 2);
    assert.equal(exitStatus({ ...report, states: [{ ...state, incomplete: [{ error: {} }] }] }, advisory), 2);
  }
});

test('HTML report treats markup and failure messages as text', async () => {
  const report = await render({
    startedAt: '2026-01-01T00:00:00Z', states: [state],
    errors: [{ journey: 'Sign in', message: '</pre><script>unexpected()</script>' }],
  });
  assert.match(report, /Incomplete scan/);
  assert.match(report, /&lt;input id=&quot;uid&quot;&gt;/);
  assert.doesNotMatch(report, /<script>unexpected/);
  assert.match(report, /WCAG 4\.1\.2/);
});

test('level filters update the chart, screen evidence and manual reviews together', async t => {
  const aa = { ...rule, id: 'color-contrast', tags: ['wcag2aa', 'wcag143'] };
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent(await render({
    startedAt: '2026-01-01T00:00:00Z', errors: [],
    states: [{ ...state, violations: [rule, aa] }, { ...state, state: 'History', incomplete: [aa] }],
  }));
  const screens = page.locator('.screen:visible');
  await page.getByRole('radio', { name: 'All levels 3' }).press('ArrowRight');
  assert.equal(await page.locator('#occurrences').textContent(), '2');
  assert.equal(await page.locator('#review').textContent(), '0');
  assert.equal(await page.locator('.rules button:visible').count(), 1);
  await page.getByRole('button', { name: /^label / }).click();
  await page.getByRole('radio', { name: 'Level AA 1' }).check();
  assert.equal(await page.locator('.rules [aria-pressed=true]').count(), 0);
  assert.equal(await screens.count(), 1);
  await screens.locator('> summary').press('Enter');
  assert.deepEqual(await screens.locator('.finding:visible summary b').allTextContents(), ['color-contrast']);
  await page.getByLabel('Show').selectOption('review');
  assert.deepEqual(await screens.locator('.screen-name').allTextContents(), ['History']);
  assert.equal(await screens.locator('.flagged').textContent(), '0 flagged');
  await page.getByRole('button', { name: 'Reset filters' }).click();
  assert.equal(await screens.count(), 2);
  assert.equal(await page.locator('#occurrences').textContent(), '3');
});
