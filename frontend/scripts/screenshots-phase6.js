const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = 'http://localhost:3000';
const api = 'http://localhost:4000';
const outDir = path.join(__dirname, '..', '..', 'docs', 'screenshots', 'phase6');

async function shot(page, name, viewport) {
  await page.setViewportSize(viewport);
  await page.waitForTimeout(600);
  const file = path.join(outDir, `${name}-${viewport.width === 375 ? 'mobile' : 'desktop'}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log('saved', file);
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Login as candidate
  const loginRes = await page.request.post(api + '/api/auth/login', {
    data: { email: 'candidate.p6@hireflow.test', password: 'Password123!' }
  });
  if (!loginRes.ok()) throw new Error('Login failed: ' + loginRes.status());

  // Profile page
  await page.goto(base + '/dashboard/profile', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await shot(page, 'candidate-profile', { width: 1440, height: 900 });
  await shot(page, 'candidate-profile', { width: 375, height: 812 });

  // Profile with CV preview (click preview button)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + '/dashboard/profile', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  // click the preview (eye) button - first ghost button in CV list
  const previewBtn = page.locator('button[title="Preview"]').first();
  if (await previewBtn.count() > 0) {
    await previewBtn.click();
    await page.waitForTimeout(1500);
  }
  await shot(page, 'candidate-profile-cv-preview', { width: 1440, height: 900 });
  await shot(page, 'candidate-profile-cv-preview', { width: 375, height: 812 });

  // Jobs discovery
  await page.goto(base + '/jobs', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'jobs-discovery', { width: 1440, height: 900 });
  await shot(page, 'jobs-discovery', { width: 375, height: 812 });

  // Mobile filter drawer open
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(base + '/jobs', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const filtersBtn = page.locator('button:has-text("Filters")').first();
  if (await filtersBtn.count() > 0) {
    await filtersBtn.click();
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: path.join(outDir, 'jobs-filters-mobile.png'), fullPage: true });
  console.log('saved jobs-filters-mobile');

  // Job details - get a job id
  const jobsRes = await page.request.get(api + '/api/jobs');
  const jobsData = await jobsRes.json();
  const jobId = jobsData.jobs[0].id;
  await page.goto(base + `/jobs/${jobId}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'job-detail', { width: 1440, height: 900 });
  await shot(page, 'job-detail', { width: 375, height: 812 });

  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
