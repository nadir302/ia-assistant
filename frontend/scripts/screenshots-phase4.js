const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = 'http://localhost:3000';
const outDir = path.join(__dirname, '..', 'docs', 'screenshots', 'phase4');

async function shot(page, name, viewport) {
  await page.setViewportSize(viewport);
  await page.waitForTimeout(500);
  const file = path.join(outDir, `${name}-${viewport.width === 375 ? 'mobile' : 'desktop'}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log('saved', file);
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Landing
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await shot(page, 'landing', { width: 1440, height: 900 });
  await shot(page, 'landing', { width: 375, height: 812 });

  // Login
  await page.goto(base + '/login', { waitUntil: 'networkidle' });
  await shot(page, 'login', { width: 1440, height: 900 });
  await shot(page, 'login', { width: 375, height: 812 });

  // Register
  await page.goto(base + '/register', { waitUntil: 'networkidle' });
  await shot(page, 'register', { width: 1440, height: 900 });
  await shot(page, 'register', { width: 375, height: 812 });

  // Register as recruiter (show company field)
  await page.goto(base + '/register?role=RECRUITER', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await shot(page, 'register-recruiter', { width: 1440, height: 900 });
  await shot(page, 'register-recruiter', { width: 375, height: 812 });

  // Components showcase
  await page.goto(base + '/components', { waitUntil: 'networkidle' });
  await shot(page, 'components', { width: 1440, height: 900 });
  await shot(page, 'components', { width: 375, height: 812 });

  // Login flow to get dashboard screenshot
  // First register a user via API
  await page.request.post('http://localhost:4000/api/auth/register', {
    data: { email: 'demo.recruiter@hireflow.test', password: 'Password123!', role: 'RECRUITER', name: 'Demo Recruiter', companyName: 'Acme Corp' }
  });

  await page.goto(base + '/login', { waitUntil: 'networkidle' });
  await page.fill('input#email', 'demo.recruiter@hireflow.test');
  await page.fill('input#password', 'Password123!');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard', { timeout: 15000 });
  await page.waitForTimeout(1000);
  await shot(page, 'dashboard', { width: 1440, height: 900 });
  await shot(page, 'dashboard', { width: 375, height: 812 });

  await browser.close();
  console.log('done');
})().catch((e) => { console.error(e); process.exit(1); });
