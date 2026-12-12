// Sign-in in a real browser (SI01–SI04): login page → authenticator enrolment → Canvas → OTP approval with the
// authenticator code → sign out. With LEARNX_TEST_DATABASE_URL set, the server also restarts on PostgreSQL and the
// work is still there. Screenshots → e2e/screens/si-*.png
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServerFromEnv } from '../src/server.js';
import { totp } from '../src/auth.js';
import { createPool } from '../src/pg.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = new URL('./screens/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
const DB0 = process.env.LEARNX_TEST_DATABASE_URL; let dbUrl = null, admin = null; const dbName = `learnx_e2e_${process.pid}`;
let server, browser, page, base, secret, env; const errors = [];
const shot = async n => { await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + 'si-' + n + '.png', style: '.toast{display:none!important}' }); };
const idle = () => page.waitForFunction(() => !document.querySelector('.typing'));
async function start() { server = await createServerFromEnv(env); await new Promise(r => server.listen(port, '127.0.0.1', r)); }
let port;
before(async () => {
  if (DB0) { admin = createPool(DB0, { max: 1 }); await admin.simple(`CREATE DATABASE ${dbName}`); const u = new URL(DB0); u.pathname = '/' + dbName; dbUrl = u.toString(); }
  port = 18000 + (process.pid % 1000); base = `http://127.0.0.1:${port}`;
  env = { LEARNX_AUTH: 'on', LEARNX_STEP_UP: 'AUTHENTICATOR', LEARNX_SECRET_KEY: 'e2e-secret-key-0123456789', LEARNX_SEED_PASSWORD: 'demo-password-2026', LEARNX_PUBLIC_URL: base, LEARNX_COOKIE_SECURE: '0', ...(dbUrl ? { LEARNX_DATABASE_URL: dbUrl } : {}) };
  process.env.LEARNX_COOKIE_SECURE = '0';
  await start(); browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }); page.on('pageerror', e => errors.push(e.message));
});
after(async () => { await browser?.close(); server?.close(); await server?.pool?.end(); if (admin) { await admin.simple(`DROP DATABASE ${dbName} WITH (FORCE)`); await admin.end(); } });

test('SI01 Opening LearnX without a session goes to sign-in; a wrong password is refused', async () => {
  await page.goto(base + '/'); await page.waitForURL(/login\.html/); await page.waitForSelector('#l');
  await page.fill('#l', 'admin'); await page.fill('#p', 'wrong-password'); await page.click('button'); await page.waitForSelector('.err');
  assert.match(await page.textContent('.err'), /Wrong sign-in details/); await shot('01-login-error');
});

test('SI02 First sign-in enrols an authenticator app, then the Canvas opens as that person (no persona switcher)', async () => {
  await page.fill('#l', 'admin'); await page.fill('#p', 'demo-password-2026'); await page.click('button'); await page.waitForSelector('.secret');
  secret = (await page.textContent('.secret')).replace(/\s/g, ''); await shot('02-enrol');
  await page.waitForTimeout(1100); await page.fill('#c', totp(secret)); await page.click('button');
  await page.waitForURL(base + '/'); await page.waitForSelector('.conv .msg');
  assert.match(await page.textContent('.top'), /School Admin[\s\S]*Sign out/); assert.equal(await page.locator('#persona').count(), 0);
  assert.match(await page.textContent('.side .foot'), new RegExp(`signed in`)); await shot('03-signed-in');
});

test('SI03 An OTP approval takes the authenticator code; the demo code is refused', async () => {
  await page.selectOption('#campus', 'main'); await page.fill('#say', 'Change voucher 57 amount to 2600 reason revised bill'); await page.press('#say', 'Enter'); await idle();
  await page.locator('.msg [data-act="plan-ok"]').last().click(); await idle();
  assert.match(await page.textContent('.approve'), /authenticator app/);
  await page.fill('#otp', '482910'); await page.fill('#reason', 'revised bill'); await page.click('[data-act="approve"]'); await idle();
  assert.match(await page.textContent('.conv'), /code is not correct/);
  const step = Math.floor(Date.now() / 30000); await page.waitForFunction(s => Math.floor(Date.now() / 30000) > s, step, { timeout: 35000 });   // a fresh code (replay protection)
  await page.fill('#otp', totp(secret)); await page.fill('#reason', 'revised bill'); await page.click('[data-act="approve"]'); await idle();
  assert.match(await page.textContent('.result'), /Done · V\/2026-27\/000057 R2/); await shot('04-approved-with-authenticator');
});

test('SI04 Sign out ends the session; with PostgreSQL the work survives a server restart', async () => {
  await page.click('[data-act="logout"]'); await page.waitForURL(/login\.html/);
  const r = await page.request.get(base + '/api/v1/cc/me/capabilities'); assert.equal(r.status(), 401);
  if (dbUrl) {
    server.close(); await server.pool.end(); await start();
    await page.fill('#l', 'admin'); await page.fill('#p', 'demo-password-2026'); await page.click('button'); await page.waitForSelector('#c');
    const step = Math.floor(Date.now() / 30000); await page.waitForFunction(s => Math.floor(Date.now() / 30000) > s, step, { timeout: 35000 });
    await page.fill('#c', totp(secret)); await page.click('button'); await page.waitForSelector('.conv .msg');
    await page.click('.nav[data-v="history"]'); await page.waitForSelector('.page table');
    assert.match(await page.textContent('.page'), /update_transaction[\s\S]*SUCCEEDED/); await shot('05-history-after-restart');
  }
  assert.deepEqual(errors, []);
});
