import { test, expect } from '@playwright/test';

const LANE = '/lane/a0000000-0000-4000-8000-000000000003';

test.beforeEach(async ({ page }) => {
  // Skip the first-visit language chooser unless a test wants it.
  await page.addInitScript(() => {
    if (!window.sessionStorage.getItem('e2e.keepWelcome')) window.localStorage.setItem('parksmart.lang', 'en');
  });
});

test('guest sees demo lanes, legal status and the demo label', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Preview mode: showing demo data.')).toBeVisible();
  await expect(page.getByText('DEMO DATA').first()).toBeVisible();
  await expect(page.getByText('Variety Square Service Lane').first()).toBeVisible();
});

test('first visit shows the language chooser and switching to Hindi translates the UI', async ({ page, context }) => {
  await context.addInitScript(() => {
    window.sessionStorage.setItem('e2e.keepWelcome', '1');
    window.localStorage.removeItem('parksmart.lang');
  });
  await page.goto('/');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('radio', { name: 'हिन्दी' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(dialog.getByRole('heading', { name: 'नागपुर में वैध पार्किंग खोजें' })).toBeVisible();
  await dialog.getByRole('button', { name: 'शुरू करें' }).click();
  await expect(page.getByPlaceholder('लेन या क्षेत्र खोजें')).toBeVisible();
});

test('lane page shows trust disclaimer and legal hours in IST', async ({ page }) => {
  await page.goto(LANE);
  await expect(page.getByRole('heading', { level: 1, name: 'Variety Square Service Lane' })).toBeVisible();
  await expect(page.getByText('Reliability of information, not a guarantee of space.').first()).toBeVisible();
  await expect(page.getByText('Times are Nagpur time (IST).')).toBeVisible();
});

test('registration shows one-line inline errors and focuses the first invalid field', async ({ page }) => {
  await page.goto('/register');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').first()).toContainText('Please fix');
  await expect(page.getByText('Enter your full name.')).toBeVisible();
  await expect(page.getByLabel(/Full name/)).toBeFocused();
  await expect(page.getByLabel(/Full name/)).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel(/Full name/).fill('Asha Deshmukh');
  await expect(page.getByText('Enter your full name.')).toHaveCount(0);
});

test('protected admin area is not available to guests', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByText('ADMIN AREA')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Backend not configured' })).toBeVisible();
});

test('security headers / unsafe content: no inline scripts in the built page', async ({ page }) => {
  const response = await page.goto('/');
  const html = await response.text();
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>\s*\S/);
});

for (const width of [320, 360, 375, 430, 768, 1024, 1440]) {
  test(`no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', LANE, '/register', '/login', '/privacy', '/scan']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle').catch(() => {});
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}
