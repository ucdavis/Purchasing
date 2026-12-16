import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { history, newRequest, pending, review, sandboxPage, sandboxURL, signIn } from './browser.mjs';

const failures = [];
const baseURL = sandboxURL({ SANDBOX_PORT: process.env.SANDBOX_PORT });
const browser = await chromium.launch();
const page = await sandboxPage(browser, baseURL, message => failures.push(message));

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
  await signIn(page, 'requester');
  console.log('Reached Requester dashboard');
  await review(page);
  assert.equal(await page.locator('#approve-order').count(), 0);
  console.log('Reached Requester review');

  await page.getByRole('searchbox', { name: 'Search Your Orders' }).fill('notebooks');
  await page.getByRole('searchbox', { name: 'Search Your Orders' }).press('Enter');
  await page.getByRole('link', { name: 'DEMO-1001' }).first().waitFor();
  console.log('Reached Search results');

  await history(page);
  console.log('Reached Order history');

  await page.goto('/Home/Landing');
  await newRequest(page);
  console.log('Reached New request');
  const created = process.argv.includes('--create') && await submitRequest();

  await page.getByRole('link', { name: 'Logout' }).click();
  await signIn(page, 'approver');
  await pending(page);
  if (created) await page.locator(`#main-orders-body a[href="${created}"]`).waitFor();
  await review(page);
  await page.getByRole('button', { name: 'Approve', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Deny', exact: true }).waitFor();
  console.log('Reached Pending approval');
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
