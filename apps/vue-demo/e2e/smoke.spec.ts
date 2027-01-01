import { expect, test } from '@playwright/test';

test('sorts and filters inventory, edits the visible record and replays its history', async ({
  page,
}) => {
  await page.goto('/');
  const first = page.locator('.zg-cell[data-row="0"][data-col="0"]');
  const stock = page.locator('.zg-cell[data-row="0"][data-col="3"]');
  const header = page.locator('.zg-header-cell', { hasText: 'Item #' });
  await expect(first).toHaveText('10001');
  await expect(page.locator('footer')).toContainText('100,000 rows');
  await header.click();
  await header.click();
  await expect(first).toHaveText('110000');
  await page.getByLabel('Filter stock').fill('Bottles');
  await expect(first).toHaveText('109997');
  const prior = await stock.innerText();
  await stock.dblclick();
  const input = page.getByLabel('Units in stock');
  await expect(input).toBeFocused();
  await input.fill('175');
  await input.press('Enter');
  await expect(stock).toHaveText('175');
  await expect(page.locator('footer')).toContainText('1 changed');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(stock).toHaveText(prior);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(stock).toHaveText('175');
  await page.getByLabel('Filter stock').clear();
  await expect(first).toHaveText('110000');
  await expect(page.locator('.zg-cell[data-row="3"][data-col="3"]')).toHaveText('175');
});

test('replaces a grid across data modes, recovers from a failed request and bounds the DOM', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const select = page.getByLabel('Data source');
  const status = page.locator('footer');
  await page.getByLabel('Monitor').check();
  await expect(status).toContainText('Monitor attached');
  await page.getByLabel('Monitor').uncheck();
  await expect(status).toContainText('Monitor detached');
  await select.selectOption('pages');
  await expect(status).toContainText('25 rows');
  await select.selectOption('remote');
  await expect(status).toContainText('Loaded from the local supplier');
  await page.getByRole('button', { name: 'Fail request' }).click();
  await expect(status).toContainText('Request failed');
  await page.locator('.actions').getByRole('button', { name: 'Retry' }).click();
  await expect(status).toContainText('Loaded from the local supplier');
  await select.selectOption('more');
  await expect(status).toContainText('80 rows');
  const bottom = () =>
    page.locator('.zg-scroll-container').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
  await bottom();
  await expect(status).toContainText('160 rows');
  await select.selectOption('1m');
  await expect(status).toContainText('1,000,000 rows');
  await expect(page.locator('.zg-viewport')).toHaveCount(1);
  await expect(page.locator('.zg-cell[data-row="0"][data-col="0"]')).toHaveText('10001');
  await bottom();
  const finalRow = page.locator('.zg-cell[data-row="999999"][data-col="0"]');
  await expect(finalRow).toBeInViewport();
  await expect(finalRow).toHaveText('1010000');
  expect(await page.locator('.zg-cell').count()).toBeLessThan(500);
  expect(errors).toEqual([]);
});
