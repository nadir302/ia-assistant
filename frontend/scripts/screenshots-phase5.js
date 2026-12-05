const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = 'http://localhost:3000';
const outDir = path.join(__dirname, '..', '..', 'docs', 'screenshots', 'phase5');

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

  // Login via API (more reliable than UI hydration in dev mode)
  const loginRes = await page.request.post('http://localhost:4000/api/auth/login', {
    data: { email: 'recruiter.p5@hireflow.test', password: 'Password123!' }
  });
  if (!loginRes.ok()) throw new Error('Login failed: ' + loginRes.status());
  // Cookies from the API response are set on the browser context for localhost
  await page.goto(base + '/dashboard', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Dashboard (real counts)
  await shot(page, 'dashboard-recruiter', { width: 1440, height: 900 });
  await shot(page, 'dashboard-recruiter', { width: 375, height: 812 });

  // Company profile
  await page.goto(base + '/dashboard/company', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot(page, 'company-profile', { width: 1440, height: 900 });
  await shot(page, 'company-profile', { width: 375, height: 812 });

  // Jobs list
  await page.goto(base + '/dashboard/jobs', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot(page, 'jobs-list', { width: 1440, height: 900 });
  await shot(page, 'jobs-list', { width: 375, height: 812 });

  // New job form
  await page.goto(base + '/dashboard/jobs/new', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await shot(page, 'job-create', { width: 1440, height: 900 });
  await shot(page, 'job-create', { width: 375, height: 812 });

  // Edit job form - get id via API
  const jobsRes = await page.request.get('http://localhost:4000/api/jobs/mine');
  const jobsData = await jobsRes.json();
  const firstJob = jobsData.jobs[0];
  if (!firstJob) throw new Error('No jobs found for edit screenshot');
  await page.goto(base + `/dashboard/jobs/${firstJob.id}/edit`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await shot(page, 'job-edit', { width: 1440, height: 900 });
  await shot(page, 'job-edit', { width: 375, height: 812 });

  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
