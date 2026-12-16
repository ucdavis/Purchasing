import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const port = process.env.SANDBOX_PORT || '5285';
assert.match(port, /^\d+$/);
const baseURL = 'http://127.0.0.1:' + port;
const runAxe = process.argv.includes('--axe');
const reports = [];
const failures = [];
const browser = await chromium.launch();
const page = await browser.newPage({ baseURL });
page.setDefaultTimeout(15_000);

await page.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.origin === baseURL) return route.continue();
  failures.push('Off-site request to ' + url.origin);
  return route.abort();
});
page.on('pageerror', error => failures.push(error.message));
page.on('response', response => {
  if (response.status() >= 400) failures.push(response.status() + ' ' + response.url());
});

async function inspect(state) {
  console.log('Reached ' + state);
  if (!runAxe) return;
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'] },
    });
    return results.violations;
  });
  reports.push({ state, url: page.url(), violations });
  for (const rule of violations) console.log('  ' + rule.id + ' (' + rule.nodes.length + ' elements)');
}

async function signIn(id) {
  await page.goto('/LogOn');
  await page.getByRole('heading', { name: 'Local sandbox' }).waitFor();
  if (id === 'requester') await inspect('Local sign-in');
  await page.keyboard.press('Tab');
  assert.equal(await page.getByLabel('Login ID').evaluate(el => el === document.activeElement), true);
  await page.keyboard.type(id);
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('button', { name: 'Sign in as user' }).evaluate(el => el === document.activeElement), true);
  await Promise.all([
    ...['RecentActivity', 'RecentlyCompleted', 'RecentComments'].map(action =>
      page.waitForResponse('**/HistoryAjax/' + action)),
    page.keyboard.press('Enter'),
  ]);
  await page.waitForURL('**/Home/Landing');
  assert.equal(await page.locator('#userid').innerText(), id);
  await page.locator('#main-orders-body').getByRole('link', { name: 'DEMO-1001' }).waitFor();
}

async function review() {
  await page.locator('#main-orders-body').getByRole('link', { name: 'DEMO-1001' }).click();
  await page.getByRole('cell', { name: 'Waterproof notebooks' }).waitFor();
}

async function submitRequest() {
  await page.getByPlaceholder('Enter your justification for this order').fill('Restock sample trays');
  await page.getByRole('link', { name: 'Unspecified' }).click();
  await page.locator('li.active-result').filter({ hasText: 'Example Supplies' }).click();
  await page.getByPlaceholder('Delivery Name').fill('Riley Requester');
  await page.getByRole('link', { name: '-- Select an address --' }).click();
  await page.locator('li.active-result').filter({ hasText: 'Lab receiving' }).click();
  await page.getByPlaceholder('Qty.').first().fill('2');
  await page.getByPlaceholder('Description').first().fill('Sample trays');
  await page.getByPlaceholder('Price', { exact: true }).first().fill('12');
  await page.getByRole('radio', { name: 'Approver & Account Manager' }).check();
  await page.locator('#approvers').selectOption('approver');
  await page.locator('#accountmanagers').selectOption('manager');
  const needed = new Date();
  needed.setDate(needed.getDate() + 14);
  await page.locator('[name=dateNeeded]').fill(needed.toLocaleDateString('en-US'));
  await page.keyboard.press('Tab');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByText('New Order Created Successfully').waitFor();
  await page.getByRole('cell', { name: 'Sample trays' }).waitFor();
  console.log('Created ' + page.url());
  return new URL(page.url()).pathname;
}

try {
  await signIn('requester');
  await inspect('Requester dashboard');
  await review();
  assert.equal(await page.locator('#approve-order').count(), 0);
  await inspect('Requester review');

  await page.getByRole('searchbox', { name: 'Search Your Orders' }).fill('notebooks');
  await page.getByRole('searchbox', { name: 'Search Your Orders' }).press('Enter');
  await page.getByRole('link', { name: 'DEMO-1001' }).first().waitFor();
  await inspect('Search results');

  // Bypass the rolling 90-day filter so fixed fixtures stay testable.
  await page.goto('/History?selectedOrderStatus=All');
  await page.getByRole('searchbox', { name: /Filter Within These Results/ }).waitFor();
  await page.getByRole('link', { name: 'DEMO-1002' }).waitFor();
  await inspect('Order history');

  await page.goto('/Home/Landing');
  await page.getByRole('link', { name: 'Request a new order' }).click();
  await page.getByRole('link', { name: '-- Select an address --' }).waitFor();
  await page.getByRole('button', { name: 'Create', exact: true }).waitFor();
  await inspect('New request');
  const created = process.argv.includes('--create') && await submitRequest();

  await page.getByRole('link', { name: 'Logout' }).click();
  await signIn('approver');
  await page.getByRole('link', { name: /Pending your action [1-9]/ }).click();
  if (created) await page.locator(`#main-orders-body a[href="${created}"]`).waitFor();
  await review();
  await page.getByRole('button', { name: 'Approve', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Deny', exact: true }).waitFor();
  await inspect('Pending approval');
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  if (runAxe) {
    await writeFile('axe-results.json', JSON.stringify(reports, null, 2));
    console.log('Saved axe-results.json');
  }
}
