import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = 'http://127.0.0.1:4173';
const outDir = path.resolve('scripts/visual-out');
await mkdir(outDir, { recursive: true });

const widths = [320, 375, 480, 768, 1024, 1440, 1920];
const publicRoutes = ['/setup', '/login'];
const appRoutes = ['/', '/xroad', '/sign', '/certificates', '/downloads', '/audit'];

const json = (data) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(data),
});

async function mockApis(page, { initialized }) {
  await page.route('**/api/v1/setup/status', async (route) => {
    await route.fulfill(json(
      initialized
        ? {
            initialized: true,
            identity: {
              organization: 'Org Demo',
              ca_common_name: 'CN=Demo CA',
              ocsp_uri: 'http://localhost:2560',
              tsa_uri: 'http://localhost:9999',
            },
          }
        : { initialized: false, identity: null },
    ));
  });
  await page.route('**/health', async (route) => {
    await route.fulfill(json({ status: 'healthy' }));
  });
  await page.route('**/api/v1/stats', async (route) => {
    await route.fulfill(json({
      total_certificates: 0,
      valid_certificates: 0,
      revoked_certificates: 0,
      auth_certificates: 0,
      sign_certificates: 0,
    }));
  });
  await page.route('**/api/v1/certificates**', async (route) => {
    await route.fulfill(json({ certificates: [], total: 0 }));
  });
  await page.route('**/api/v1/audit-log**', async (route) => {
    await route.fulfill(json({ entries: [], total: 0 }));
  });
  await page.route('**/api/v1/audit**', async (route) => {
    await route.fulfill(json({ entries: [], total: 0 }));
  });
  await page.route('**/certs/**', async (route) => {
    await route.fulfill({ status: 200, body: '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n' });
  });
  await page.route('**/crl/**', async (route) => {
    await route.fulfill({ status: 200, body: '-----BEGIN X509 CRL-----\nMIIB\n-----END X509 CRL-----\n' });
  });
}

function isAppConsoleError(text) {
  if (text.includes('Failed to load resource')) return false;
  if (text.includes('net::ERR_')) return false;
  return true;
}

const browser = await chromium.launch();
const results = [];

for (const theme of ['light', 'dark']) {
  for (const width of widths) {
    // —— public: setup flow ——
    {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await page.addInitScript((t) => {
        try {
          localStorage.setItem('xroad-ca-theme', t);
          const root = document.documentElement;
          if (root) {
            if (t === 'dark') root.classList.add('dark');
            else root.classList.remove('dark');
          }
        } catch { /* ignore */ }
      }, theme);
      await mockApis(page, { initialized: false });
      const consoleErrors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error' && isAppConsoleError(msg.text())) consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => consoleErrors.push(String(err)));

      for (const route of publicRoutes) {
        const resp = await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 30000 });
        await page.waitForTimeout(350);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
        const file = `${theme}-${width}${route.replace(/\//g, '_')}.png`;
        await page.screenshot({ path: path.join(outDir, file), fullPage: true });
        results.push({ theme, width, route, status: resp?.status() ?? 0, overflow, consoleErrors: [...consoleErrors], screenshot: file });
        consoleErrors.length = 0;
      }
      await context.close();
    }

    // —— authenticated app ——
    {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await page.addInitScript((t) => {
        try {
          localStorage.setItem('xroad-ca-theme', t);
          sessionStorage.setItem('apiKey', 'visual-check-key');
          const root = document.documentElement;
          if (root) {
            if (t === 'dark') root.classList.add('dark');
            else root.classList.remove('dark');
          }
        } catch { /* ignore */ }
      }, theme);
      await mockApis(page, { initialized: true });
      const consoleErrors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error' && isAppConsoleError(msg.text())) consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => consoleErrors.push(String(err)));

      for (const route of appRoutes) {
        const resp = await page.goto(`${base}${route}`, { waitUntil: 'networkidle', timeout: 30000 });
        await page.waitForTimeout(450);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
        const file = `${theme}-${width}${route.replace(/\//g, '_') || '_home'}.png`;
        await page.screenshot({ path: path.join(outDir, file), fullPage: true });
        results.push({ theme, width, route, status: resp?.status() ?? 0, overflow, consoleErrors: [...consoleErrors], screenshot: file });
        consoleErrors.length = 0;
      }
      await context.close();
    }
  }
}

await browser.close();
const bad = results.filter((r) => r.overflow || r.status >= 400 || r.consoleErrors.length);
await writeFile(path.join(outDir, 'report.json'), JSON.stringify({ total: results.length, issues: bad.length, bad }, null, 2));
console.log(JSON.stringify({ total: results.length, issues: bad.length, bad: bad.slice(0, 10) }, null, 2));
if (bad.length) process.exitCode = 1;
