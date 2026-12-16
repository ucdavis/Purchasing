import assert from 'node:assert/strict';
import { enterLogin, history, newRequest, openLogin, openOrder, pending, review } from './browser.mjs';

// Each journey gets a fresh browser context. A broken screen should not hide other findings.
async function login(page, scan) {
  await openLogin(page);
  await scan('Local sign-in');
  await enterLogin(page, 'missing');
  await page.getByText('Enter the login ID of an existing, active user.').waitFor();
  await scan('Unknown login ID');
}

async function dialog(page, scan, trigger, content, title) {
  await page.locator(trigger).click();
  const panel = page.locator(content);
  await panel.waitFor();
  await scan(title);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
}

async function orders(page, scan) {
  await openOrder(page).waitFor();
  await scan('Requester dashboard');
  await review(page);
  assert.equal(await page.locator('#approve-order').count(), 0);
  await scan('Order review');
  await dialog(page, scan, '#toggle-fav', '#favs-dialog', 'Favorite order dialog');
}

async function request(page, scan) {
  await newRequest(page);
  await scan('New request');
  await page.getByRole('link', { name: 'Unspecified' }).click();
  const vendor = page.locator('li.active-result').filter({ hasText: 'Example Supplies' });
  await vendor.waitFor();
  await scan('Vendor choices');
  await vendor.click();
  await page.getByRole('radio', { name: 'Approver & Account Manager' }).check();
  await page.locator('#approvers').selectOption('approver');
  await page.locator('#accountmanagers').selectOption('manager');
  await scan('Approval routing');
  // Required fields stay empty. The scanner also blocks order writes at the network boundary.
  await page.getByRole('button', { name: 'Create', exact: true }).press('Enter');
  await page.getByText('Please specify a reason for this order').waitFor();
  await scan('Request validation errors');
}

async function requestDialogs(page, scan) {
  await newRequest(page);
  await dialog(page, scan, '#add-vendor', '#vendor-dialog', 'Add vendor dialog');
  await dialog(page, scan, '#add-address', '#address-dialog', 'Add shipping address dialog');
  await dialog(page, scan, '#save-btn', '#order-save-dialog', 'Save for later dialog');
}

const invalidQuery = '"unterminated';

// SearchController intentionally returns a 400 page for invalid syntax.
export function expectedError(response) {
  const url = new URL(response.url());
  return response.status() === 400 && response.request().isNavigationRequest() &&
    url.pathname === '/Search/Results' && url.searchParams.get('q') === invalidQuery;
}

async function search(page, scan) {
  const searchBox = page.getByRole('searchbox', { name: 'Search Your Orders' });
  await searchBox.fill('notebooks');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'DEMO-1001' }).first().waitFor();
  await scan('Order search results');
  const query = page.getByPlaceholder('Enter search term');
  await query.fill('zznosandboxmatches');
  await query.press('Enter');
  await page.getByText(/returned 0 results/).waitFor();
  await scan('No search results');
  await query.fill(invalidQuery);
  await query.press('Enter');
  await page.getByRole('alert').filter({ hasText: 'Invalid search syntax' }).waitFor();
  await scan('Search syntax error');
}

async function orderHistory(page, scan) {
  const filter = await history(page);
  await scan('Order history');
  await filter.fill('zznosandboxmatches');
  await page.getByText('No matching records found').waitFor();
  await scan('No matching history rows');
  await filter.press('ControlOrMeta+a');
  await filter.press('Backspace');
  await page.getByRole('link', { name: 'DEMO-1002' }).waitFor();
  const column = page.getByRole('columnheader', { name: /^Request #/ }).first();
  await column.press('Enter');
  await page.locator('th[aria-sort]').filter({ hasText: 'Request #' }).first().waitFor();
  await scan('History sorted by request number');
}

async function approvals(page, scan) {
  await pending(page);
  await scan('Pending orders');
  await review(page);
  await page.getByRole('button', { name: 'Approve', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Deny', exact: true }).waitFor();
  await scan('Pending approval');
}

async function completed(page, scan) {
  await page.goto('/Order/Review/2');
  await page.getByRole('cell', { name: 'Index cards', exact: true }).waitFor();
  await scan('Completed order');
}

const pages = [
  ['Favorites', '/Favorites', 'Favorite Orders'],
  ['Saved requests', '/Order/SavedOrderRequests', 'Saved Order Requests'],
  ['Profile', '/User/Profile', 'Profile for Riley Requester'],
  ['Column preferences', '/User/ColumnPreferences/requester', 'Column Preferences'],
  ['Edit email address', '/User/EditEmail', 'Edit Your Email'],
  ['Away status', '/User/AwayStatus', 'Away Status'],
  ['Help', '/Help', 'PrePurchasing Help'],
];

export const journeys = [
  ['Sign-in', null, login],
  ['My orders', 'requester', orders],
  ['Request form', 'requester', request],
  ['Request dialogs', 'requester', requestDialogs],
  ['Search', 'requester', search],
  ['History', 'requester', orderHistory],
  ...pages.map(([label, path, heading]) => [label, 'requester', async (page, scan) => {
    await page.goto(path);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    await scan(label);
  }]),
  ['Approvals', 'approver', approvals],
  ['Account manager', 'manager', async (page, scan) => {
    await page.getByRole('link', { name: /Pending your action/ }).waitFor();
    await scan('Account manager dashboard');
  }],
  ['Purchasing', 'purchaser', completed],
  ...['requester', 'approver', 'manager', 'purchaser'].map(role => [
    'Email preferences', role, async (page, scan) => {
      await page.goto('/User/EmailPreferences/' + role);
      await page.getByRole('button', { name: 'Save email preferences' }).waitFor();
      await scan('Email preferences');
    },
  ]),
];
