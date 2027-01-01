// A whole ride in two browsers, the way two students would do it, and then the admin's side.
import { request as ask } from 'node:http';
import { type Browser, expect, type Page, test } from '@playwright/test';

const STYLE = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#fff' } }] };
const errors: string[] = [];

async function open(browser: Browser, options: object) {
  const page = await (await browser.newContext(options)).newPage();
  await page.route(/tiles\.openfreemap\.org/, (r) => r.fulfill({ json: STYLE })); // the tests don't lean on the free map service
  await page.route(/tile\.openstreetmap\.org/, (r) => r.abort());
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401|404|openstreetmap|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  return page;
}
async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('UIU email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL((u) => u.pathname !== '/login');
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0);
const shot = async (page: Page, name: string) => { await fits(page); if (process.env.SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${name}.png` }); } };
const said = (page: Page, text: string) => expect(page.getByText(text).first()).toBeVisible();

test('a ride from search to rating', async ({ browser, contextOptions }) => {
  errors.length = 0;
  const rider = await open(browser, contextOptions), driver = await open(browser, contextOptions);
  await rider.goto('/login'); await shot(rider, 'login');
  await logIn(rider, 'demo.rider@bscse.uiu.ac.bd', 'password123');
  await expect(rider.locator('a.ticket').first()).toBeVisible(); await shot(rider, 'find');

  // The driver offers a ride from Uttara.
  await logIn(driver, 'demo.driver@bscse.uiu.ac.bd', 'password123');
  await expect(driver).toHaveURL('/drive'); // drivers start on their own page
  await said(driver, 'Seat requests');
  await driver.getByRole('button', { name: 'Offer a ride' }).click();
  await driver.getByLabel('From: Choose a place').click();
  await driver.getByRole('button', { name: /^Uttara/ }).click();
  await expect(driver.getByText(/km, about .* Fair fare/)).toBeVisible();
  await driver.getByLabel('Note for riders').fill(`Blue helmet ${test.info().project.name}`);
  await shot(driver, 'offer');
  await driver.getByRole('button', { name: 'Post ride' }).click();
  await said(driver, 'Ride posted');

  // The rider searches by place and finds it on the way.
  await rider.getByLabel('From: Where are you?').click();
  await rider.getByLabel('Search for a place').fill('air'); await shot(rider, 'picker');
  await rider.getByRole('button', { name: /^Airport/ }).click();
  await rider.getByLabel('To: Where are you going?').click();
  await rider.getByRole('button', { name: /^UIU Campus/ }).click();
  await said(rider, '1 ride found'); await shot(rider, 'found');
  await rider.locator('a.ticket').click();
  await said(rider, 'Ask for a seat');
  await expect(rider.getByText('Pick me up at').locator('..')).toContainText('Airport');
  await rider.getByRole('button', { name: 'Change' }).click();
  await shot(rider, 'pin');
  await rider.getByRole('button', { name: 'Use this spot' }).click();
  await shot(rider, 'ride');
  await rider.getByRole('button', { name: 'Send request' }).click();
  await rider.waitForURL(/\/trip\//);

  // They talk and agree on a fare.
  await rider.getByLabel('Message', { exact: true }).fill('Can you wait two minutes?');
  await rider.getByRole('button', { name: 'Send', exact: true }).click();
  await said(rider, 'Can you wait two minutes?');
  await rider.getByRole('button', { name: 'Offer a different fare' }).click();
  await rider.getByRole('button', { name: /^Less/ }).click();
  await rider.getByRole('button', { name: 'Send offer' }).click();
  await said(rider, 'You offered');

  await expect(driver.getByText('1 student wants a seat')).toBeVisible({ timeout: 15_000 });
  await said(driver, 'Pick up at'); await shot(driver, 'dashboard');
  await driver.getByRole('button', { name: 'Accept' }).click();
  await said(driver, '1 rider confirmed');
  await driver.locator('a.ticket').first().click();
  await said(driver, 'Confirmed');
  await driver.getByRole('link', { name: 'Chat' }).click();
  await driver.getByRole('button', { name: 'Accept' }).click();
  await said(driver, 'Agreed'); await shot(driver, 'chat');

  // The ride starts, and the rider watches the bike come closer.
  await expect(rider.getByRole('link', { name: 'Call' })).toBeVisible({ timeout: 15_000 });
  await driver.context().setGeolocation({ latitude: 23.87, longitude: 90.402 });
  await driver.getByRole('button', { name: 'Start ride' }).click();
  await said(driver, 'Stop sharing location');
  await expect(rider.getByText(/The bike reaches your pickup in/)).toBeVisible({ timeout: 20_000 });
  await shot(rider, 'live');
  await driver.context().setGeolocation({ latitude: 23.8, longitude: 90.448 });
  await expect(rider.getByText(/minutes? to UIU Campus/)).toBeVisible({ timeout: 20_000 });
  await driver.reload();
  await said(driver, 'Stop sharing location'); // carries on after a refresh

  await rider.getByRole('button', { name: 'Rocket' }).click();
  await said(rider, 'You’re paying by Rocket'); await shot(rider, 'pay');
  await rider.getByRole('button', { name: 'Send SOS' }).click();
  await rider.getByRole('button', { name: 'Send SOS now' }).click();
  await said(rider, 'SOS sent');

  await driver.getByRole('button', { name: 'We’ve arrived' }).click();
  await said(driver, 'You’ve arrived.');
  await driver.getByRole('button', { name: 'I got the money' }).click();
  await said(driver, 'paid by Rocket');
  await expect(rider.getByText('has your payment')).toBeVisible({ timeout: 15_000 });
  await driver.goto('/drive/earnings');
  await said(driver, 'in the last 7 days'); await shot(driver, 'earnings');
  await driver.goto('/drive/rides'); await said(driver, 'Your rides'); await shot(driver, 'rides');
  await driver.goto('/profile'); await said(driver, 'Your bike'); await shot(driver, 'driver-profile');
  // Drivers need a lift sometimes too.
  await driver.getByRole('button', { name: 'Rider', exact: true }).click();
  const map = driver.locator('.faretag').first(); // leaving while the map is still loading makes it complain
  await said(driver, 'Where to'); await expect(map).toBeVisible();
  await driver.reload(); await said(driver, 'Where to'); await expect(map).toBeVisible(); await shot(driver, 'driver-riding');
  await driver.getByRole('button', { name: 'Driver', exact: true }).click();
  await expect(driver).toHaveURL('/drive');
  await rider.goto('/trips'); await shot(rider, 'trips');
  await rider.getByRole('link', { name: 'Rate driver' }).first().click();
  await rider.getByLabel('5 stars').click(); await shot(rider, 'rate');
  await rider.getByRole('button', { name: 'Send rating' }).click();
  await said(rider, 'Thanks for rating');

  await rider.goto('/profile');
  await rider.getByRole('button', { name: 'Add a class' }).click();
  await rider.getByRole('button', { name: 'Save class times' }).click();
  await said(rider, 'Class times saved'); await shot(rider, 'profile');
  await rider.getByRole('button', { name: 'Log out' }).click();
  await rider.waitForURL('/login');
  expect(errors).toEqual([]);
});

test('a new student waits for an admin, who lets them in', async ({ browser, contextOptions }) => {
  errors.length = 0;
  const student = await open(browser, contextOptions), admin = await open(browser, contextOptions), n = test.info().project.name;
  await student.goto('/register');
  for (const [label, value] of [['Full name', `Tania ${n}`], ['UIU email', `tania.${n}@bscse.uiu.ac.bd`], ['Student ID', '0112330199'], ['Phone', '01711111111'], ['Password', 'password123']]) await student.getByLabel(label as string).fill(value as string);
  await shot(student, 'register');
  await student.getByRole('button', { name: 'Create account' }).click();
  await said(student, 'Almost ready to ride'); await shot(student, 'waiting');
  await logIn(admin, 'admin@uiu.ac.bd', 'adminpass1');
  await admin.waitForURL('/admin');
  await said(admin, `Tania ${n}`); await shot(admin, 'admin');
  await admin.getByRole('button', { name: 'Approve' }).first().click();
  await said(admin, `Tania ${n} approved`);
  await student.getByRole('button', { name: 'Check again' }).click();
  await said(student, 'No rides posted right now'); // the demo's rides are not for real students
  expect(errors).toEqual([]);
});

test('visitors see what it is, and can look around', async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/openfreemap|tile\.openstreetmap/, (r) => r.abort());
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Share a bike to campus.');
  await expect(page).toHaveURL('/'); await fits(page);
  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page).toHaveURL('/login');
  await page.getByRole('link', { name: 'CampusCruise home' }).click();
  await page.getByRole('button', { name: 'Try the demo' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Where to');
  await page.goto('/welcome');
  await expect(page).toHaveURL('/');
  expect(errors).toEqual([]);
});

test('the front door is locked and guarded', async ({ page, request }) => {
  await page.goto('/drive');
  await expect(page).toHaveURL('/login');
  const res = await request.get('/login');
  expect(res.headers()['content-security-policy']).toMatch(/script-src 'self' 'nonce-/);
  expect((await request.get('/api/rides')).status()).toBe(401);
  expect((await request.get('/nothing-here')).status()).toBe(404);
  // Online, a request can arrive without saying how long it is. Logging out has to work then too.
  const status = await new Promise((done, failed) => { ask(new URL('/api/logout', test.info().project.use.baseURL), { method: 'POST', headers: { 'Transfer-Encoding': 'chunked' } }, (r) => { r.resume(); done(r.statusCode); }).on('error', failed).end(); });
  expect(status).toBe(200);
  await page.goto('/#/chat/12');
  await expect(page).toHaveURL('/login');
});
