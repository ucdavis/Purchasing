import assert from 'node:assert/strict';
import test from 'node:test';
import { sandboxURL } from './browser.mjs';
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

test('distinguish repeated occurrences from rules and manual reviews', () => {
  const review = { ...state, violations: [], incomplete: [rule] };
  const summary = summarize([state, state, review]);
  assert.deepEqual(summary, {
    affected: 2, occurrences: 2, review: 1, rules: [{ id: 'label', states: 2, count: 2 }],
  });
  assert.equal(exitStatus({ states: [review], errors: [] }, false), 0);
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
