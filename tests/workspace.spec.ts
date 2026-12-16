import { expect, test, type Page } from '@playwright/test'
import { FakeGoogle, testPlan } from './google-fixture'

async function connect(page: Page, google = new FakeGoogle()) {
  await google.install(page)
  await page.clock.setFixedTime(new Date('2028-06-12T17:00:00Z'))
  await page.goto('./')
  await page.getByRole('button', { name: 'Connect Google' }).click()
  if (!google.created) await page.getByRole('button', { name: 'Create tracker' }).click()
  await expect(page.getByText('Google Sheets', { exact: true })).toBeVisible()
  return google
}
async function nav(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Open menu' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }).click()
}
async function importWeek(page: Page) {
  await nav(page, 'Weekly Planning')
  await page.getByLabel('Approved plan JSON').fill(JSON.stringify(testPlan))
  await page.getByRole('button', { name: 'Review plan' }).click()
  await expect(page.getByText('3 revisions · 80 planned minutes')).toBeVisible()
  await page.getByRole('button', { name: 'Approve and import' }).click()
  await expect(page.getByText('Approved week imported.')).toBeVisible()
}
async function enterRevision(page: Page) {
  await nav(page, 'Quick Revision')
  await page.getByRole('radio', { name: '5', exact: true }).check()
  await page.getByLabel('Minutes taken').fill('7')
  await page.getByLabel('Revision notes').fill('Recall trigger. Review missed items.')
}

test('creates a tracker, imports a plan, saves and shows 13 assessments and a confirmed zero', async ({ page }) => {
  const google = await connect(page)
  await importWeek(page)
  await enterRevision(page)
  const fields = page.getByRole('checkbox')
  await expect(fields).toHaveCount(13)
  for (const field of await fields.all()) { await field.check(); await field.uncheck() }
  await expect(page.locator('.check-option.missed')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save & next pending' }).click()
  await expect(page.getByRole('heading', { name: 'Valid Parentheses' })).toBeVisible()
  expect(google.appends).toBe(1)
  await nav(page, 'Revision History')
  await page.getByRole('button', { name: /Two Sum/ }).click()
  await expect(page.locator('.check-option.missed')).toHaveCount(13)
  await expect(page.getByText('Completed · On time')).toBeVisible()
  await expect(page.getByText('Prediction gap').getByText('5')).toBeVisible()
  await nav(page, 'Overview')
  await expect(page.getByText('7 min remaining this week')).toHaveCount(0)
  await expect(page.getByText('413 min remaining this week')).toBeVisible()
})

test('handles an ambiguous write, expires authorization and reconnects across devices', async ({ page, browser }) => {
  const google = await connect(page)
  await importWeek(page)
  await enterRevision(page)
  await page.getByRole('checkbox', { name: 'C1. Brute Force', exact: true }).check()
  google.lostAppendResponse = true
  await page.getByRole('button', { name: 'Save revision', exact: true }).click()
  await expect(page.getByText('Revision saved to your Google Sheet.')).toBeVisible()
  expect(google.appends).toBe(1)
  await expect(page.locator('.check-option.correct')).toHaveCount(1)
  google.expired = true
  await page.getByRole('button', { name: 'Sync Google Sheets' }).click()
  await expect(page.getByText('Google authorization expired. Reconnect to continue.')).toBeVisible()
  await page.getByRole('button', { name: 'Connect Google' }).click()
  await expect(page.getByText('Google Sheets', { exact: true })).toBeVisible()
  const other = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await connect(other, google)
  await nav(other, 'Revision History')
  await other.getByRole('button', { name: /Two Sum/ }).click()
  await expect(other.locator('.check-option.correct')).toHaveCount(1)
  await other.close()
})

test('preserves a dirty draft on quota errors and warns before leaving', async ({ page }) => {
  const google = await connect(page)
  await importWeek(page)
  await enterRevision(page)
  google.quota = true
  await page.getByRole('button', { name: 'Save revision', exact: true }).click()
  await expect(page.getByText(/Google is limiting requests/)).toBeVisible()
  await expect(page.getByLabel('Minutes taken')).toHaveValue('7')
  page.once('dialog', dialog => dialog.dismiss())
  await nav(page, 'Overview')
  await expect(page.getByRole('heading', { name: 'Quick revision' })).toBeVisible()
  await page.getByRole('button', { name: 'Save revision', exact: true }).click()
  await expect(page.getByText('Revision saved to your Google Sheet.')).toBeVisible()
  expect(google.appends).toBe(1)
})

test('uses catalog autocomplete by keyboard and prevents duplicate registrations', async ({ page }) => {
  const google = await connect(page)
  await importWeek(page)
  await nav(page, 'New Problems')
  const title = page.getByRole('combobox', { name: 'Problem name' })
  await title.fill('Two Sum')
  await title.press('ArrowDown')
  await title.press('Enter')
  await expect(page.getByText('This problem is already in your workspace.')).toBeVisible()
  await title.fill('Coin Change')
  await title.press('ArrowDown')
  await title.press('Enter')
  await expect(page.getByText('Problem #322 selected')).toBeVisible()
  await page.getByRole('button', { name: 'Register problem' }).click()
  await expect(page.getByText('Problem registered in your Google Sheet.')).toBeVisible()
  expect(google.appends).toBe(1)
})

test('rejects shared trackers before displaying their data', async ({ page }) => {
  const google = await connect(page)
  google.denyPrivacy = true
  await page.getByRole('button', { name: 'Sync Google Sheets' }).click()
  await expect(page.getByText(/Choose an owned, private Modern Slate tracker/)).toBeVisible()
})

test('respects each theme mode and OS changes at mobile, tablet and desktop widths', async ({ page }) => {
  await connect(page)
  await importWeek(page)
  await nav(page, 'Settings')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await page.getByRole('radio', { name: 'day', exact: true }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'day')
  await page.getByRole('radio', { name: 'night', exact: true }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await page.getByRole('radio', { name: 'system', exact: true }).check()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'day')
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 950 })
    await nav(page, 'Overview')
    expect(await page.locator('main').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await nav(page, 'Quick Revision')
    expect(await page.locator('main').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }
})

test('captures Desktop and mobile screens in both appearances', async ({ page }, testInfo) => {
  await connect(page)
  await importWeek(page)
  await page.evaluate(() => document.fonts.ready)
  await nav(page, 'Overview')
  const path = (name: string) => process.env.SCREENSHOT_DIRECTORY ? process.env.SCREENSHOT_DIRECTORY + '/' + name : testInfo.outputPath(name)
  for (const theme of ['day', 'night'] as const) {
    await page.emulateMedia({ colorScheme: theme === 'day' ? 'light' : 'dark' })
    await page.setViewportSize({ width: 1440, height: 1010 })
    await page.screenshot({ path: path('desktop-' + theme + '.png'), fullPage: true, animations: 'disabled' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: path('mobile-' + theme + '.png'), fullPage: true, animations: 'disabled' })
    await nav(page, 'Quick Revision')
    await page.screenshot({ path: path('mobile-recall-' + theme + '.png'), fullPage: true, animations: 'disabled' })
    await nav(page, 'Overview')
  }
})

test('production PWA serves its install manifest and offline shell without caching Google requests', async ({ page, context }) => {
  await page.goto('http://localhost:4173/leetcode-workspace/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  const manifest = await page.request.get('http://localhost:4173/leetcode-workspace/manifest.webmanifest').then(response => response.json())
  expect(manifest).toMatchObject({ scope: './', start_url: './', display: 'standalone' })
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512'])
  expect(await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
    (await (await caches.open(key)).keys()).every(req => req.url.startsWith(location.origin + '/leetcode-workspace/'))))).every(Boolean))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Weekly overview' })).toBeVisible()
  await expect(page.getByText(/Only data already loaded is visible/)).toBeVisible()
})

test('carries outstanding revisions and records the drill independently in an approved next week', async ({ page }) => {
  await connect(page)
  await importWeek(page)
  await enterRevision(page)
  await page.getByRole('button', { name: 'Save revision', exact: true }).click()
  await expect(page.getByText('Revision saved to your Google Sheet.')).toBeVisible()
  await nav(page, 'Weekly Planning')
  await page.getByLabel('Approved plan JSON').fill(JSON.stringify({
    start: '2028-06-19',
    revisions: [{ date: '2028-06-19', number: 20, carryId: '2028-06-12:20' }, { date: '2028-06-25', number: 1, mock: true }],
    drill: { date: '2028-06-19', checkpoint: 0 },
  }))
  await page.getByRole('button', { name: 'Review plan' }).click()
  await page.getByRole('button', { name: 'Approve and import' }).click()
  await expect(page.getByText('Approved week imported.')).toBeVisible()
  await nav(page, 'Revision History')
  await expect(page.getByText('Carried to Jun 19')).toBeVisible()
  await page.getByRole('button', { name: /Valid Parentheses/ }).click()
  await expect(page.getByText('Carried to Jun 19')).toBeVisible()
  await expect(page.getByText('Scheduled Jun 12, 2028')).toBeVisible()
  await page.clock.setFixedTime(new Date('2028-06-19T17:00:00Z'))
  await page.getByRole('button', { name: 'Sync Google Sheets' }).click()
  await page.getByRole('button', { name: 'Connect Google' }).click()
  await nav(page, 'Weekly Planning')
  await page.getByRole('button', { name: 'Mark complete' }).click()
  await expect(page.getByText('Checkpoint drill completed.')).toBeVisible()
  await nav(page, 'Overview')
  await expect(page.getByText('410 min remaining this week')).toBeVisible()
})

test('passes automated WCAG A and AA rules on the overview and recall views', async ({ page }) => {
  const { default: AxeBuilder } = await import('@axe-core/playwright')
  await connect(page)
  await importWeek(page)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const destination of ['Overview', 'Quick Revision']) {
      await nav(page, destination)
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      expect(audit.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }))).toEqual([])
    }
  }
})

test('keeps a new service worker waiting until the user accepts the update', async ({ page }) => {
  await page.goto('http://localhost:4173/leetcode-workspace/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js?fixture-update=1') })
  await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible()
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'))).toBe(true)
  const loaded = page.waitForEvent('domcontentloaded')
  await page.getByRole('button', { name: 'Reload to update' }).click()
  await loaded
  await expect(page.getByRole('heading', { name: 'Weekly overview' })).toBeVisible()
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL.includes('?fixture-update=1'))).toBe(true)
})

test('Overview previews an inclusive range and lists completed, pending, and newly solved problems', async ({ page }) => {
  await connect(page)
  await importWeek(page)
  await enterRevision(page)
  await page.getByRole('button', { name: 'Save revision', exact: true }).click()
  await expect(page.getByText('Revision saved to your Google Sheet.')).toBeVisible()
  await nav(page, 'New Problems')
  const title = page.getByRole('combobox', { name: 'Problem name' })
  await title.fill('Coin Change')
  await title.press('ArrowDown')
  await title.press('Enter')
  await page.getByRole('button', { name: 'Register problem' }).click()
  await expect(page.getByText('Problem registered in your Google Sheet.')).toBeVisible()
  await nav(page, 'Overview')

  await page.getByRole('button', { name: 'Date range', exact: true }).click()
  const calendar = page.getByRole('dialog', { name: 'Choose a date range' })
  await calendar.getByRole('button', { name: /June 12th, 2028/ }).click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(calendar.getByRole('button', { name: /June 14th, 2028/ })).toBeFocused()
  await expect(calendar.locator('.rdp-range_middle')).toHaveCount(1)
  await calendar.getByRole('button', { name: /June 19th, 2028/ }).hover()
  await expect(calendar.locator('.rdp-range_middle')).toHaveCount(6)
  const { default: AxeBuilder } = await import('@axe-core/playwright')
  const audit = await new AxeBuilder({ page }).include('.range-dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(audit.violations.map(item => item.id)).toEqual([])
  await calendar.getByRole('button', { name: /June 19th, 2028/ }).click()
  const review = page.getByRole('heading', { name: 'Date range review' })
  await expect(review).toBeVisible()
  await expect(page.getByText('June 12, 2028 – June 19, 2028')).toBeVisible()
  await expect(page.getByText('1 completed', { exact: true })).toBeVisible()
  await expect(page.getByText('2 pending', { exact: true })).toBeVisible()
  await expect(page.getByText('1 newly solved', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Two Sum.*Completed/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Valid Parentheses.*Pending/ })).toBeVisible()
  await expect(page.getByText('Coin Change', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: /Two Sum.*Completed/ }).click()
  await expect(page.getByRole('heading', { name: 'Quick revision' })).toBeVisible()
  await nav(page, 'Overview')
  await expect(review).toBeVisible()
  await page.getByRole('button', { name: 'Clear range' }).click()
  await expect(page.getByRole('heading', { name: 'Daily review' })).toBeVisible()
})

test('Overview date range works on touch screens and can be dismissed with Escape', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true })
  try {
    await connect(page)
    await page.getByRole('button', { name: 'Date range', exact: true }).tap()
    const calendar = page.getByRole('dialog')
    await calendar.getByRole('button', { name: /June 30th, 2028/ }).tap()
    await calendar.getByRole('button', { name: 'Go to the Next Month' }).tap()
    await calendar.getByRole('button', { name: /July 1st, 2028/ }).tap()
    await expect(page.getByText('June 30, 2028 – July 1, 2028')).toBeVisible()
    await expect(page.getByText('No problems in this range')).toBeVisible()
    await page.getByRole('button', { name: 'Change dates' }).tap()
    await expect(calendar).toBeVisible()
    const bounds = await calendar.boundingBox()
    expect(bounds?.width).toBeLessThan(360)
    await page.keyboard.press('Escape')
    await expect(calendar).not.toBeVisible()
    await expect(page.getByText('June 30, 2028 – July 1, 2028')).toBeVisible()
  } finally {
    await page.close()
  }
})
