import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';

const baseURL = process.env.MINIMARKET_BROWSER_URL || 'http://127.0.0.1:5173';
const widths = [1440, 768, 390];
const launch = () => chromium.launch({
  executablePath: process.env.MINIMARKET_CHROMIUM_PATH || undefined,
  ...(process.env.MINIMARKET_CHROMIUM_PATH ? {args: ['--disable-setuid-sandbox']} : {}),
});

test('language picker lets Tab leave, restores focus on Esc, and switches ES/EN', async (t) => {
  const browser = await launch();
  try {
    for (const width of widths) {
      await t.test(width + 'px', async () => {
        const page = await browser.newPage({ baseURL, viewport: { width, height: 900 } });
        try {
          await page.goto('/login');
          const trigger = page.locator('.artico-lang-trigger');
          const list = page.getByRole('listbox');
          const es = list.getByRole('option', { name: /Español/ });
          const en = list.getByRole('option', { name: /English/ });
          const focused = (locator) => locator.evaluate(el => el === el.ownerDocument.activeElement);
          const open = async (key) => {
            await trigger.focus();
            await page.keyboard.press(key);
            await list.waitFor();
            assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
          };

          await open('Enter');
          assert.equal(await focused(es), true);
          await page.keyboard.press('Tab');
          assert.equal(await trigger.getAttribute('aria-expanded'), 'false',
            'a single Tab from the selected option must close the dropdown');
          assert.equal(await list.count(), 0);
          assert.equal(await focused(page.locator('#login-username')), true);

          await open('ArrowDown');
          await page.keyboard.press('Shift+Tab');
          assert.equal(await list.count(), 0);
          assert.equal(await focused(trigger), true);

          await open('Space');
          await page.keyboard.press('End');
          assert.equal(await focused(en), true);
          await page.keyboard.press('Home');
          assert.equal(await focused(es), true);
          await page.keyboard.press('ArrowUp');
          assert.equal(await focused(en), true);
          await page.keyboard.press('Escape');
          assert.equal(await list.count(), 0);
          assert.equal(await focused(trigger), true);

          await open('Enter');
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('html').getAttribute('lang'), 'en');
          assert.equal(await list.count(), 0);
          assert.equal(await focused(trigger), true);
          await page.reload();
          await open('Enter');
          assert.equal(await en.getAttribute('aria-selected'), 'true');
          await es.click();
          assert.equal(await page.locator('html').getAttribute('lang'), 'es-PE');
          assert.equal(await list.count(), 0);

          await trigger.click();
          assert.equal(await list.count(), 1);
          const bounds = await list.boundingBox();
          assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
          await page.locator('h1').click();
          assert.equal(await list.count(), 0);
        } finally {
          await page.close();
        }
      });
    }
  } finally {
    await browser.close();
  }
});
