import { test, expect } from '@playwright/test'

test('navigation, primary actions and graphs fit on laptop, tablet and phone screens', async ({
  page,
}) => {
  test.setTimeout(45000)
  const pages = [
    'access',
    'clearance',
    'audit',
    'workflow',
    'ontology',
    'ontology-graph',
    'ontology-schema',
    'redaction',
    'training',
  ]
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/')
  for (const [width, height] of [
    [1536, 864],
    [1366, 768],
    [1280, 720],
    [1024, 768],
    [912, 640],
    [768, 1024],
    [390, 844],
    [360, 780],
  ]) {
    await page.setViewportSize({ width, height })
    for (const key of pages) {
      await page.goto('/#' + key)
      await expect(page.locator('a[aria-current=page]')).toHaveAttribute('href', '#' + key)
      const scope = page.locator('.view:visible')
      const control = scope.locator('.topbar-actions .btn.primary')
      await expect(control).toBeVisible()
      await expect(control).toBeInViewport()
      if (key === 'workflow') {
        await expect(scope.locator('.node-card')).toHaveCount(8)
        await expect
          .poll(() =>
            scope.evaluate((view) => {
              const box = view.querySelector('.minimap')!.getBoundingClientRect()
              const card = view.querySelector('[data-id=agent]')!.getBoundingClientRect()
              return !box.width || box.top > card.bottom
            }),
          )
          .toBe(true)
      }
      if (key === 'ontology-schema')
        await expect(scope.locator('.ontology-list tbody tr')).toHaveCount(7)
      if (key === 'ontology' || key === 'ontology-graph')
        await expect(scope.locator('.graph-entity')).toHaveCount(7)
      if (key === 'ontology') {
        expect(
          await scope.evaluate(
            (view) =>
              view.querySelector('.proposal .primary')!.getBoundingClientRect().bottom <=
              view.querySelector('.conversation')!.getBoundingClientRect().bottom + 1,
          ),
        ).toBe(true)
      }
      const clipped = await scope.evaluate((view) =>
        [
          ...view.querySelectorAll(
            'button,h1,h2,header,.field,.card,.topbar,.page-heading,.review-layout,.doc-footer,.train-tabs,.assistant-bottom,.dataset-row,.train-section,.proposal,.assistant-head,.graph-legend',
          ),
        ]
          .filter((el) => el.clientHeight > 0 && el.clientWidth + 3 < el.scrollWidth)
          .map((el) => el.className),
      )
      expect(clipped, key + ' at ' + width).toEqual([])
    }
  }
  expect(errors).toEqual([])
})
