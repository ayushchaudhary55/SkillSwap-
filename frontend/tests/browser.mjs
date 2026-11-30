import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = process.env.SKILLSWAP_TEST_URL || 'http://localhost:5173'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const errors = []
const context = async (options = {}) => {
  const value = await browser.newContext({
    permissions: ['camera', 'microphone'],
    ...options,
  })
  const page = await value.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  return page
}
const nav = (page, name) =>
  page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name, exact: false })
const check = async (description, callback) => {
  await callback()
  console.log('PASS ' + description)
}
const within = (locator) =>
  locator.first().waitFor({ state: 'visible', timeout: 15000 })
const openDemo = async (page, name) => {
  await page.goto(base + '/demo')
  await page.getByRole('button', { name: 'Explore as ' + name }).click()
  await within(
    page.getByRole('heading', { name: 'Welcome, ' + name + '.', exact: true }),
  )
}

try {
  const alex = await context()
  const priya = await context()
  await check(
    'authentication entry has exactly three provider buttons and blocks unauthenticated app content',
    async () => {
      await alex.goto(base)
      await within(alex.getByRole('heading', { name: 'Welcome to SkillSwap' }))
      assert.deepEqual(await alex.locator('.auth-option').allTextContents(), [
        ' Continue with Google',
        ' Continue with Apple',
        ' Continue with Phone Number',
      ])
      assert.equal(
        await alex.getByRole('navigation', { name: 'Workspace' }).count(),
        0,
      )
    },
  )
  await check(
    'phone UI defaults to India and a stubbed provider session onboards, saves and persists',
    async () => {
      const page = await context()
      let saved = null
      await page.route('**/api/health', (route) =>
        route.fulfill({
          json: { mode: 'live', google: false, apple: false, phone: true },
        }),
      )
      await page.route('**/api/auth/phone', (route) => {
        assert.equal(route.request().postDataJSON().phone, '+919876543210')
        return route.fulfill({ json: { ok: true } })
      })
      await page.route('**/api/auth/phone/verify', (route) => {
        assert.equal(route.request().postDataJSON().token, '123456')
        return route.fulfill({
          json: { access_token: 'browser-test-provider-session' },
        })
      })
      await page.route('**/api/me', (route) => {
        if (route.request().method() === 'PUT') {
          saved = { id: 'test', ...route.request().postDataJSON() }
          return route.fulfill({ json: { ok: true } })
        }
        return route.fulfill({ json: { id: 'test', profile: saved } })
      })
      await page.route('**/api/dashboard', (route) =>
        route.fulfill({
          json: {
            exchanges: [],
            wallet: { available: 60, reserved: 0 },
            ledger: [],
          },
        }),
      )
      await page.route('**/api/conversations', (route) =>
        route.fulfill({ json: [] }),
      )
      await page.route('**/api/notifications', (route) =>
        route.fulfill({ json: [] }),
      )
      await page.route('**/api/people?**', (route) =>
        route.fulfill({ json: [] }),
      )
      await page.goto(base)
      await page
        .getByRole('button', { name: 'Continue with Phone Number' })
        .click()
      assert.equal(
        await page.getByLabel('Country calling code').inputValue(),
        '+91',
      )
      await page.getByLabel('Phone number', { exact: true }).fill('9876543210')
      await page.getByRole('button', { name: 'Send verification code' }).click()
      await page.getByLabel('Verification code').fill('123456')
      await page.getByRole('button', { name: 'Verify and continue' }).click()
      await within(page.getByRole('heading', { name: 'Create your profile' }))
      await page.getByLabel('Full name').fill('Test Learner')
      await page.getByLabel('Current profession').fill('Photographer')
      await page
        .getByLabel('Professional headline')
        .fill('Portrait photographer')
      await page.getByLabel('Current status').selectOption('Freelancer')
      await page.getByLabel('Country', { exact: true }).fill('India')
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      await page.getByRole('button', { name: 'Save profile' }).click()
      await within(
        page.getByRole('heading', { name: 'Welcome, Test.', exact: true }),
      )
      await page.reload()
      await within(
        page.getByRole('heading', { name: 'Welcome, Test.', exact: true }),
      )
      assert.equal(saved.details.profession, 'Photographer')
      await page.context().close()
    },
  )
  await check('isolated demo sign-in and refresh persistence', async () => {
    await openDemo(alex, 'Alex')
    await openDemo(priya, 'Priya')
    await alex.reload()
    await within(
      alex.getByRole('heading', { name: 'Welcome, Alex.', exact: true }),
    )
    const live = await context()
    await live.goto(base)
    await within(live.getByRole('heading', { name: 'Welcome to SkillSwap' }))
  })
  await check(
    'discovery search and two-account request acceptance open the chat',
    async () => {
      await nav(alex, 'Discover people').click()
      await alex.getByRole('searchbox').fill('Photography')
      const priyaCard = alex
        .locator('.member-card')
        .filter({ hasText: 'Priya Patel' })
      await priyaCard.getByRole('button', { name: 'Send swap request' }).click()
      await alex
        .getByLabel('Introduce yourself')
        .fill('Could we work on portraits?')
      await alex
        .getByRole('button', { name: 'Send request', exact: true })
        .click()
      await nav(priya, 'Swap requests').click()
      const incoming = priya
        .locator('.request-list article')
        .filter({ hasText: 'Could we work on portraits?' })
      await incoming
        .getByRole('button', { name: 'Accept', exact: true })
        .click()
      await within(priya.locator('.chat-head').getByText('Alex Rivera'))
      await nav(alex, 'Notifications').click()
      await alex
        .locator('.notification')
        .filter({ hasText: 'Your swap request was accepted' })
        .filter({ hasText: 'Priya Patel' })
        .first()
        .getByRole('button', { name: 'Open chat' })
        .click()
      await within(alex.locator('.chat-head').getByText('Priya Patel'))
    },
  )
  await check(
    'real-time chat, replies, read receipts, and image and text sharing',
    async () => {
      await alex
        .getByRole('textbox', { name: 'Message', exact: true })
        .fill('Hello from browser QA 👋')
      await alex
        .getByRole('button', { name: 'Send message', exact: true })
        .click()
      await within(
        priya.locator('.bubble').getByText('Hello from browser QA 👋'),
      )
      await within(alex.locator('.bubble').getByText(/· Read/))
      await priya
        .getByRole('button', { name: 'Reply to message' })
        .last()
        .click()
      await priya
        .getByRole('textbox', { name: 'Message', exact: true })
        .fill('Reply received')
      await priya
        .getByRole('button', { name: 'Send message', exact: true })
        .click()
      await within(alex.locator('.bubble').getByText('Reply received'))
      const file = alex.locator('.composer input[type=file]')
      await file.setInputFiles({
        name: 'lesson.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Private lesson material'),
      })
      await within(
        priya
          .locator('.attachment')
          .getByRole('button', { name: /lesson.txt/ }),
      )
      const download = priya.waitForEvent('download')
      await priya
        .locator('.attachment')
        .getByRole('button', { name: /lesson.txt/ })
        .click()
      assert.equal((await download).suggestedFilename(), 'lesson.txt')
      await file.setInputFiles({
        name: 'pixel.png',
        mimeType: 'image/png',
        buffer: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a16sAAAAASUVORK5CYII=',
          'base64',
        ),
      })
      await within(priya.getByRole('img', { name: 'pixel.png' }))
    },
  )
  await check(
    'mobile authentication and workspace are responsive and logout closes private routes',
    async () => {
      const mobile = await context({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        deviceScaleFactor: 1,
      })
      await mobile.goto(base)
      await within(
        mobile.getByRole('button', { name: 'Continue with Phone Number' }),
      )
      assert.equal(
        await mobile.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      )
      await openDemo(mobile, 'Maya')
      await mobile.getByRole('button', { name: 'Open menu' }).click()
      await nav(mobile, 'Messages').click()
      await within(
        mobile.getByRole('heading', { name: 'Messages', exact: true }),
      )
      assert.equal(
        await mobile.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      )
      await mobile.getByRole('button', { name: 'Open menu' }).click()
      await mobile.getByRole('button', { name: 'Logout', exact: true }).click()
      await within(mobile.getByRole('heading', { name: 'Explore the demo' }))
    },
  )
  for (const kind of ['audio', 'video']) {
    await check(
      kind + ' WebRTC call connects and carries a remote track',
      async () => {
        await alex
          .getByRole('button', { name: 'Start ' + kind + ' call' })
          .click()
        await within(
          priya.getByText('Incoming ' + kind + ' call', { exact: true }),
        )
        await priya.getByRole('button', { name: 'Accept call' }).click()
        await within(alex.getByText(/^Connected ·/))
        await within(priya.getByText(/^Connected ·/))
        const selector =
          kind === 'audio'
            ? '.call-panel audio'
            : '.call-panel video[aria-label="Remote participant"]'
        await priya.waitForFunction(
          (selector) =>
            document.querySelector(selector)?.srcObject?.getTracks().length > 0,
          selector,
        )
        if (kind === 'video') {
          await alex.getByRole('button', { name: 'Turn camera off' }).click()
          await within(alex.getByRole('button', { name: 'Turn camera on' }))
        }
        await alex.getByRole('button', { name: 'Mute microphone' }).click()
        await within(alex.getByRole('button', { name: 'Unmute microphone' }))
        await alex.getByRole('button', { name: 'End call' }).click()
        await within(priya.getByText(new RegExp(kind + ' call · ended')))
      },
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
