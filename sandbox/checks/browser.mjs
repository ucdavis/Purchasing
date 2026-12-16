import assert from 'node:assert/strict';

export function sandboxURL({ SANDBOX_PORT = '5285', A11Y_BASE_URL } = {}) {
  const url = new URL(A11Y_BASE_URL || 'http://127.0.0.1:' + SANDBOX_PORT);
  if ((!A11Y_BASE_URL && !/^\d+$/.test(SANDBOX_PORT)) || url.protocol !== 'http:' ||
      !['localhost', '127.0.0.1'].includes(url.hostname) || !url.port || url.port === '0' ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use the loopback sandbox, for example http://127.0.0.1:5285');
  }
  url.hostname = '127.0.0.1';
  return url.origin;
}

export async function sandboxPage(browser, baseURL, onError, { readOnly = false, expectedError } = {}) {
  const page = await browser.newPage({ baseURL, serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(15_000);
  const blocked = new WeakSet();
  await page.context().route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL) {
      onError('Blocked off-site request to ' + url.origin);
    } else if (readOnly && !['GET', 'HEAD'].includes(request.method()) &&
               !(request.method() === 'POST' && url.pathname === '/LogOn/Local')) {
      onError('Blocked ' + request.method() + ' ' + url.pathname);
    } else {
      return route.continue();
    }
    blocked.add(request);
    return route.abort();
  });
  page.on('pageerror', error => onError(error.message));
  page.on('requestfailed', request => {
    const reason = request.failure()?.errorText;
    if (blocked.has(request) || (request.isNavigationRequest() && reason === 'net::ERR_ABORTED')) return;
    onError((reason || 'Request failed') + ' ' + request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400 && !expectedError?.(response)) {
      onError(response.status() + ' ' + response.url());
    }
  });
  return page;
}

export async function openLogin(page) {
  await page.goto('/LogOn');
  await page.getByRole('heading', { name: 'Local sandbox' }).waitFor();
}

export async function enterLogin(page, id) {
  await page.keyboard.press('Tab');
  assert.equal(await page.getByLabel('Login ID').evaluate(el => el === document.activeElement), true,
    'Tab should focus Login ID');
  await page.keyboard.type(id);
  await page.keyboard.press('Tab');
  const submit = page.getByRole('button', { name: 'Sign in as user' });
  assert.equal(await submit.evaluate(el => el === document.activeElement), true,
    'Tab should focus Sign in as user');
  await page.keyboard.press('Enter');
}

export async function signIn(page, id) {
  await openLogin(page);
  await Promise.all([
    ...['RecentActivity', 'RecentlyCompleted', 'RecentComments'].map(action =>
      page.waitForResponse('**/HistoryAjax/' + action)),
    enterLogin(page, id),
  ]);
  await page.waitForURL('**/Home/Landing');
  assert.equal(await page.locator('#userid').innerText(), id);
}

export function openOrder(page) {
  return page.locator('#main-orders-body').getByRole('link', { name: 'DEMO-1001' });
}

export async function review(page) {
  await openOrder(page).click();
  await page.getByRole('cell', { name: 'Waterproof notebooks' }).waitFor();
}

export async function newRequest(page) {
  await page.getByRole('link', { name: 'Request a new order' }).click();
  await page.getByRole('link', { name: '-- Select an address --' }).waitFor();
  await page.getByRole('button', { name: 'Create', exact: true }).waitFor();
}

export async function history(page) {
  // Fixed fixtures can be outside the default rolling 90-day window.
  await page.goto('/History?selectedOrderStatus=All');
  const filter = page.getByRole('searchbox', { name: /Filter Within These Results/ });
  await filter.waitFor();
  await page.getByRole('link', { name: 'DEMO-1002' }).waitFor();
  return filter;
}

export async function pending(page) {
  await page.getByRole('link', { name: /Pending your action [1-9]/ }).click();
  await openOrder(page).waitFor();
}
