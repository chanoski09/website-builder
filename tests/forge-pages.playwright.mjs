import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.env.FORGE_BASE || 'http://127.0.0.1:8765/';
const out = process.env.FORGE_SHOTS || '/opt/cursor/artifacts';
fs.mkdirSync(out, { recursive: true });

function overlaps(a, b) {
  if (!a || !b) return false;
  return a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
}

async function boot(page, width, height) {
  const errors = [];
  const requests = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(String(error)));
  page.on('request', request => requests.push(request.url()));
  await page.setViewportSize({ width, height });
  const started = Date.now();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('#dataStatus').getByText('1,129').waitFor({ timeout: 20000 });
  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource').map(entry => ({ name: entry.name.split('/').slice(-2).join('/'), transfer: entry.transferSize, duration: Math.round(entry.duration) }));
    return { dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), resources };
  });
  const news = page.locator('#whatsNew');
  if (await news.evaluate(el => el.open || el.hasAttribute('open'))) await page.locator('#closeWhatsNew').click();
  return { errors, requests, timing, started: Date.now() - started };
}

const browser = await chromium.launch({ headless: true });
const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await desktop.newPage();
const desk = await boot(page, 1280, 900);
await page.locator('#search').fill('252.204-7012');
await page.locator('#searchResults').getByText('252.204-7012').first().waitFor();
await page.screenshot({ path: path.join(out, 'forge-search-clause.png') });
await page.locator('#askToggle').click();
await page.locator('#summarySupport').waitFor();
const support = await page.locator('#summarySupport').innerText();
const toggleDisabled = await page.locator('#summaryToggle').isDisabled();
const webgpu = await page.evaluate(async () => {
  if (!navigator.gpu) return false;
  try { return !!(await navigator.gpu.requestAdapter()); } catch { return false; }
});
await page.locator('.summary-toggle').screenshot({ path: path.join(out, 'forge-ai-toggle.png') });
await page.locator('#askInput').fill('What is the simplified acquisition threshold?');
await page.locator('#askForm').evaluate(form => form.requestSubmit());
await page.locator('#askResults').getByText('$350,000').waitFor({ timeout: 15000 });
await page.locator('#askResults').getByText('FAR 2.101').waitFor();
await page.locator('.passage').first().evaluate(el => el.scrollIntoView({ block: 'start' }));
const bad = desk.requests.filter(url => /workers\.dev|openai\.com|api\.openai|huggingface\.co|raw\.githubusercontent\.com/.test(url));
if (bad.length) throw new Error('Unexpected network calls with the summary off: ' + bad.join('\n'));
if (!toggleDisabled) throw new Error('Summary toggle was enabled. WebGPU=' + webgpu + ' support=' + support);
if (webgpu) throw new Error('WebGPU was available; this run expected to exercise the disabled fallback.');
await page.locator('#askPanel').screenshot({ path: path.join(out, 'forge-ask-extractive.png') });
const answerFocus = await page.evaluate(() => document.activeElement && document.activeElement.className);
if (!String(answerFocus).includes('assistant')) throw new Error('Answer did not receive focus: ' + answerFocus);

const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const phone = await phoneContext.newPage();
const mobile = await boot(phone, 390, 844);
await phone.locator('#askToggle').click();
await phone.locator('#askInput').fill('What is the simplified acquisition threshold?');
await phone.locator('#askForm').evaluate(form => form.requestSubmit());
await phone.locator('#askResults').getByText('$350,000').waitFor({ timeout: 15000 });
await phone.locator('.passage').first().evaluate(el => el.scrollIntoView({ block: 'start' }));
const phoneSupport = await phone.locator('#summarySupport').innerText();
if (!/phone/i.test(phoneSupport)) throw new Error('Phone fallback text missing: ' + phoneSupport);
if (!(await phone.locator('#summaryToggle').isDisabled())) throw new Error('Phone summary toggle was enabled');
const layout = await phone.evaluate(() => {
  const panel = document.querySelector('#askPanel').getBoundingClientRect();
  const header = document.querySelector('.chat-header').getBoundingClientRect();
  const body = document.querySelector('.chat-body').getBoundingClientRect();
  const footer = document.querySelector('.chat-footer').getBoundingClientRect();
  const box = el => ({ x: el.x, y: el.y, width: el.width, height: el.height, right: el.right, bottom: el.bottom });
  return { panel: box(panel), header: box(header), body: box(body), footer: box(footer), scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, innerHeight: window.innerHeight };
});
if (layout.panel.x < -1 || layout.panel.right > 391) throw new Error('Panel escapes the 390px viewport: ' + JSON.stringify(layout.panel));
if (layout.panel.bottom > layout.innerHeight + 1) throw new Error('Panel is taller than the phone viewport: ' + JSON.stringify(layout));
if (overlaps(layout.header, layout.body) || overlaps(layout.body, layout.footer) || overlaps(layout.header, layout.footer)) throw new Error('Ask FORGE regions overlap: ' + JSON.stringify(layout));
if (layout.scrollWidth > layout.clientWidth + 1) throw new Error('Page scrolls sideways: ' + layout.scrollWidth);
const phoneBad = mobile.requests.filter(url => /workers\.dev|openai\.com|huggingface\.co|raw\.githubusercontent\.com/.test(url));
if (phoneBad.length) throw new Error('Phone network calls: ' + phoneBad.join('\n'));
await phone.screenshot({ path: path.join(out, 'forge-phone-390.png') });
const errors = [...desk.errors, ...mobile.errors].filter(error => !/favicon/i.test(error));
if (errors.length) throw new Error('Console errors:\n' + errors.join('\n'));
console.log(JSON.stringify({
  desktopMs: desk.started,
  timing: desk.timing,
  webgpu,
  support,
  phoneSupport,
  layout,
  consoleErrors: errors.length
}, null, 2));
await browser.close();
