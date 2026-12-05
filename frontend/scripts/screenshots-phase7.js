const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = 'http://localhost:3000';
const api = 'http://localhost:4000';
const outDir = path.join(__dirname, '..', '..', 'docs', 'screenshots', 'phase7');

const JOB_APPLY_ID = '5f48854e-5c39-4d06-a2bd-d48400df8ec9';
const JOB_APPLIED_ID = '83ca8079-bac5-480c-b388-a3966c470242';
const APP_ID = 'b295be85-8487-4dbd-8883-ce6450faa957';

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
    data: { email: 'candidate.p7@hireflow.test', password: 'Password123!' }
  });
  if (!loginRes.ok()) throw new Error('Login failed: ' + loginRes.status());

  // Dashboard (real counts)
  await page.goto(base + '/dashboard', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'dashboard-candidate', { width: 1440, height: 900 });
  await shot(page, 'dashboard-candidate', { width: 375, height: 812 });

  // Already applied state on job detail
  await page.goto(base + `/jobs/${JOB_APPLIED_ID}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'job-detail-already-applied', { width: 1440, height: 900 });
  await shot(page, 'job-detail-already-applied', { width: 375, height: 812 });

  // Jobs list showing applied badge
  await page.goto(base + '/jobs', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'jobs-list-applied-badge', { width: 1440, height: 900 });
  await shot(page, 'jobs-list-applied-badge', { width: 375, height: 812 });

  // Application history
  await page.goto(base + '/dashboard/applications', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'application-history', { width: 1440, height: 900 });
  await shot(page, 'application-history', { width: 375, height: 812 });

  // Application detail
  await page.goto(base + `/dashboard/applications/${APP_ID}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await shot(page, 'application-detail', { width: 1440, height: 900 });
  await shot(page, 'application-detail', { width: 375, height: 812 });

  // Apply flow - Step 1
  await page.goto(base + `/jobs/${JOB_APPLY_ID}/apply`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await shot(page, 'apply-step1-select-cv', { width: 1440, height: 900 });
  await shot(page, 'apply-step1-select-cv', { width: 375, height: 812 });

  // Step 2
  await page.click('button:has-text("Continue")');
  await page.waitForTimeout(400);
  await shot(page, 'apply-step2-message', { width: 1440, height: 900 });
  await shot(page, 'apply-step2-message', { width: 375, height: 812 });

  // fill message then go to review
  await page.fill('textarea', 'I am excited about this backend role. My Node.js and PostgreSQL experience aligns well with the requirements.');
  await page.waitForTimeout(200);
  await page.click('button:has-text("Continue to review")');
  await page.waitForTimeout(400);
  await shot(page, 'apply-step3-review', { width: 1440, height: 900 });
  await shot(page, 'apply-step3-review', { width: 375, height: 812 });

  // Submit -> confirmation
  await page.click('button:has-text("Submit application")');
  await page.waitForTimeout(2000);
  await shot(page, 'apply-confirmation', { width: 1440, height: 900 });
  await shot(page, 'apply-confirmation', { width: 375, height: 812 });

  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
