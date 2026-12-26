import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/jrad/.nvm/versions/node/v26.7.0/lib/node_modules/playwright/index.js');

const BASE_URL = process.env.OXIDE_BASE_URL || 'http://127.0.0.1:18090';

const browser = await chromium.launch({
  executablePath: '/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const failures = [];
const assert = (cond, msg) => {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    failures.push(msg);
  } else {
    console.log(`PASS: ${msg}`);
  }
};

try {
  // 1. Unauthenticated /vip-portal must NOT leak prices
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/vip-portal`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const vipText = await page.evaluate(() => document.body.innerText);
  assert(
    !/\d[\d,]+\s*T\b/.test(vipText),
    'Unauthenticated /vip-portal must NOT leak public prices (found Toman price)'
  );

  // 2. Desktop /login must NOT have duplicate back links
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const backLinks = await page.locator('a:has-text("بازگشت به صفحه معرفی")').count();
  assert(backLinks <= 1, `/login must have at most 1 back link (found ${backLinks})`);

  // 3. Desktop / range slider must NOT use default browser appearance
  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const rangeAppearance = await page.evaluate(() => {
    const el = document.querySelector('input[type="range"]');
    return el ? getComputedStyle(el).webkitAppearance || getComputedStyle(el).appearance : 'missing';
  });
  assert(
    rangeAppearance === 'none',
    `Range slider must use custom appearance: none (got "${rangeAppearance}")`
  );
  await ctx.close();

  // 4. Mobile / hero CTAs must be full-width thumb targets
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mpage = await mctx.newPage();
  await mpage.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  await mpage.waitForTimeout(600);
  const ctaWidths = await mpage.evaluate(() => {
    return Array.from(document.querySelectorAll('.ox-hero-ctas a, .ox-hero-ctas button')).map(
      (el) => Math.round(el.getBoundingClientRect().width)
    );
  });
  assert(
    ctaWidths.length >= 2 && ctaWidths.every((w) => w >= 280),
    `Mobile hero CTAs must be full-width >=280px (got ${JSON.stringify(ctaWidths)})`
  );

  // 5. Mobile /login must show compact brand header
  await mpage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await mpage.waitForTimeout(600);
  const brandVisible = await mpage.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img[alt*="Logo"], img[alt*="Oxide"]'));
    return imgs.some((img) => {
      const r = img.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  });
  assert(brandVisible, 'Mobile /login must display a visible brand logo');
  await mctx.close();
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} GUI assertion(s) failed.`);
  process.exit(1);
}
console.log('\nAll brutal-review GUI assertions passed.');
