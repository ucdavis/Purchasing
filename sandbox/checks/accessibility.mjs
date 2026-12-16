import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openLogin, sandboxPage, sandboxURL, signIn } from './browser.mjs';
import { expectedError, journeys } from './screens.mjs';
import { exitStatus, writeReport } from './report.mjs';

const require = createRequire(import.meta.url);
const output = fileURLToPath(new URL('../../output/playwright/accessibility/', import.meta.url));
const advisory = process.argv.includes('--report-only') || process.env.A11Y_REPORT_ONLY === 'true';
const extra = process.argv.includes('--wcag22');
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
if (extra) tags.push('wcag22a', 'wcag22aa');
const report = {
  startedAt: new Date().toISOString(), standard: extra ? 'WCAG 2.2 A and AA' : 'WCAG 2.1 A and AA',
  tags, axeVersion: require('axe-core/package.json').version, states: [], errors: [],
};
const images = [];

async function inspect(page, role, journey, state) {
  // Wait for the legacy dashboard panels, dialogs and text metrics before sampling.
  await page.waitForLoadState('load');
  await page.waitForFunction(() => !window.jQuery ||
    (window.jQuery.isReady && !window.jQuery.active && !window.jQuery(':animated').length));
  await page.evaluate(() => document.fonts.ready);
  if (!await page.evaluate(() => Boolean(window.axe))) {
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  }
  const result = await page.evaluate(async values => {
    const { violations, incomplete, passes, timestamp, url } = await window.axe.run(document, {
      runOnly: { type: 'tag', values },
    });
    return { timestamp, url, violations, incomplete, passedRules: passes.length };
  }, tags);
  const index = report.states.length;
  report.states.push({ role, journey, state, viewport: page.viewportSize(), ...result });
  const { violations, incomplete } = result;
  console.log('[' + role + '] ' + state + ' — ' + violations.length + ' violated rules, ' +
    incomplete.length + ' to review');
  for (const { id, nodes } of violations) {
    console.log('  ' + id + ' × ' + nodes.length + '   ' + nodes[0].target.join(' > '));
  }
  for (const rule of incomplete) {
    if (rule.error) {
      report.errors.push({ role, journey, state, message: rule.id + ' — ' + rule.error.message });
    }
  }
  images[index] = await page.screenshot({ type: 'jpeg', quality: 76, fullPage: true, animations: 'disabled' });
}

let browser;
try {
  report.baseURL = sandboxURL(process.env);
  browser = await chromium.launch();
  report.chromiumVersion = browser.version();
  console.log(report.standard + ' · ' + report.baseURL + (advisory ? ' · report only' : ' · strict'));
  // Avoid repeating a connection failure for every role.
  const login = await sandboxPage(browser, report.baseURL, message =>
    report.errors.push({ journey: 'Setup', message }), { readOnly: true });
  await openLogin(login);
  await login.close();

  for (const [journey, user, run] of journeys) {
    const role = user || 'public';
    let page;
    let currentState;
    const error = message => report.errors.push({ role, journey, state: currentState, url: page?.url(), message });
    try {
      page = await sandboxPage(browser, report.baseURL, error, { readOnly: true, expectedError });
      if (user) await signIn(page, user);
      const before = report.states.length;
      await run(page, async state => {
        currentState = state;
        await inspect(page, role, journey, state);
        currentState = undefined;
      });
      if (report.states.length === before) error('No states scanned');
    } catch (failure) {
      error(failure.message);
    } finally {
      await page?.close();
    }
  }
} catch (failure) {
  report.errors.push({ journey: 'Setup', message: failure.message });
} finally {
  await browser?.close();
}

if (!report.states.length) {
  report.errors.push({ journey: 'Setup', message: 'No screens scanned. Check the sandbox and Chromium installation.' });
}
for (const { journey, message } of report.errors) console.error(journey + ' — ' + message);
await writeReport(report, images, output);
process.exitCode = exitStatus(report, advisory);
