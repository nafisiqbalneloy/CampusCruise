// The header and the menu stay where they are, on every page, whatever the phone does.
import { expect, type Page, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  test.skip(test.info().project.name === 'computer', 'phones only');
  await page.route(/openfreemap|tile\.openstreetmap/, (r) => r.abort());
  await page.goto('/login');
  await page.getByRole('button', { name: 'Try as driver' }).tap();
  await page.waitForURL('/');
  await expect(page.locator('a.ticket').first()).toBeVisible();
});

const bars = (page: Page) => page.evaluate(() => {
  const box = (q: string) => document.querySelector(q)?.getBoundingClientRect();
  return { top: Math.round(box('header')?.top ?? -1), bottom: Math.round(innerHeight - (box('nav.bar')?.bottom ?? -1)), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});
const still = { top: 0, bottom: 0, wide: 0 };

test('header and menu stay put while scrolling', async ({ page }) => {
  for (const path of ['/', '/trips', '/drive', '/profile', '/ride/1']) {
    await page.goto(path);
    await expect(page.locator('main h1, main h2, main .ticket').first()).toBeVisible();
    for (const part of [0.4, 1, 0]) {
      await page.evaluate((p) => scrollTo(0, document.documentElement.scrollHeight * p), part);
      expect(await bars(page), `${path} at ${part}`).toEqual(still);
    }
  }
});

test('the page behind an open sheet does not move', async ({ page }) => {
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByLabel('From: Where are you?').tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe('hidden');
  await page.getByRole('button', { name: 'Close' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await bars(page)).toEqual(still);
});

test('the header follows what is visible when the keyboard opens', async ({ page }) => {
  await page.goto('/profile');
  // Test browsers have no keyboard, so this reports one the way a phone does.
  await page.evaluate(() => {
    const seen = window.visualViewport as VisualViewport, half = innerHeight / 2;
    Object.defineProperty(seen, 'height', { configurable: true, get: () => half });
    Object.defineProperty(seen, 'offsetTop', { configurable: true, get: () => 120 });
    seen.dispatchEvent(new Event('resize'));
  });
  await expect.poll(async () => (await bars(page)).top).toBe(120);
  await expect(page.locator('nav.bar')).toBeHidden();
});
