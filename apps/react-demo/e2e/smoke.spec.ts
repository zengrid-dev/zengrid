import { test, expect } from '@playwright/test';

test.beforeAll(async ({ request }) => {
  // The preview server serves the production build; fail fast if it is stale.
  const response = await request.get('/');
  expect(response.ok()).toBeTruthy();
});

test('renders a 100K-row grid with sorting and editing', async ({ page }) => {
  await page.goto('/');

  // Grid mounts on the wrapper's container div.
  const host = page.locator('.zg-grid');
  await expect(host).toBeVisible();

  // 100K rows in the model.
  await expect(page.locator('#row-count')).toHaveText('100000');

  const firstIdCell = page.locator('.zg-cell[data-row="0"][data-col="0"]');
  await expect(firstIdCell).toHaveText('TASK-000001');

  // --- Sorting: click the ID header to toggle asc -> desc ---
  const idHeader = page.locator('.zg-header-cell', { hasText: 'ID' });
  await expect(idHeader).toBeVisible();

  await idHeader.click();
  await expect(page.locator('#sort-state')).toHaveText('id:asc');
  await expect(firstIdCell).toHaveText('TASK-000001');

  await idHeader.click();
  await expect(page.locator('#sort-state')).toHaveText('id:desc');
  await expect(firstIdCell).toHaveText('TASK-100000');

  // --- Editing: double-click the Task cell, type, commit with Enter ---
  const taskCell = page.locator('.zg-cell[data-row="0"][data-col="1"]');
  await expect(taskCell).toBeVisible();
  await taskCell.dblclick();

  const editor = page.locator('.zg-text-editor');
  await expect(editor).toBeVisible();
  await editor.fill('Updated task name');
  await editor.press('Enter');

  await expect(page.locator('#last-edit')).toContainText('Updated task name');
  await expect(taskCell).toHaveText('Updated task name');
});
