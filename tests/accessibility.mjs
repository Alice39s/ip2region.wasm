import { deepStrictEqual } from 'node:assert/strict'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { AxeBuilder } from '@axe-core/playwright'
import { chromium } from 'playwright'
import { database } from './data.mjs'
import { inBrowsers } from './server.mjs'

const topics = readdirSync('website/content/docs')
  .filter((name) => name.endsWith('.en.mdx'))
  .map((name) => (name === 'index.en.mdx' ? '' : name.slice(0, -7) + '/'))
const routes = [
  '/',
  ...['zh', 'en'].flatMap((lang) => topics.map((topic) => '/' + lang + '/' + topic)),
]
const states = [
  { width: 1440, height: 900, colorScheme: 'light' },
  { width: 390, height: 844, colorScheme: 'dark' },
]
const issues = []
const manual = []
let scans = 0

async function audit(page, title) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === 'running' &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
        ),
  )
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  for (const problem of result.violations) issues.push({ title, problem })
  for (const problem of result.incomplete) manual.push({ title, problem })
  scans++
}

await inBrowsers(
  'website/out',
  async (page, origin) => {
    for (const { width, height, colorScheme } of states) {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      for (const path of routes) {
        const title = colorScheme + ' ' + path
        await page.goto(origin + path, { waitUntil: 'networkidle' })
        await audit(page, title)
        if (path.endsWith('/playground/')) {
          await page.locator('input[type=file]').setInputFiles(database(6, true))
          await page.locator('form div[role=status]').filter({ hasText: 'IPv6' }).waitFor()
          await page.locator('form button[type=submit]').click()
          await page.locator('output').filter({ hasText: 'WIDE Project' }).waitFor()
          await audit(page, title + ' result')
        }
        if (path === '/zh/' || path === '/en/') {
          await page.keyboard.press('Control+k')
          const dialog = page.getByRole('dialog')
          await dialog.locator('input').fill('openFile')
          await dialog.locator('a, [role="option"]').first().waitFor()
          for (let key = 0; key < 8; key++) {
            await page.keyboard.press(key < 4 ? 'Tab' : 'Shift+Tab')
            const trapped = await dialog.evaluate((element) =>
              element.contains(document.activeElement),
            )
            if (!trapped) throw new Error(title + ' search dialog lost keyboard focus')
          }
          await audit(page, title + ' search')
          await page.keyboard.press('Escape')
        }
      }
    }
  },
  [chromium],
)

mkdirSync('.scratch', { recursive: true })
writeFileSync('.scratch/accessibility.json', JSON.stringify({ scans, issues, manual }, null, 2))
console.log(scans, 'scans,', issues.length, 'violations,', manual.length, 'manual checks')
deepStrictEqual(
  issues.map(({ title, problem }) => [title, problem.id, problem.nodes.length]),
  [],
)
