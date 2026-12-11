#!/usr/bin/env node
/**
 * Renders a local HTML file to PDF with the same Chromium settings the offer
 * service uses. Kept outside Jest so the ESM puppeteer build loads in plain
 * Node; the parity spec spawns it and inspects the produced PDF.
 *
 * Usage: node scripts/html-to-pdf.cjs input.html output.pdf
 */
const fs = require('fs');
const puppeteer = require('puppeteer');

(async () => {
  const [, , input, output] = process.argv;
  if (!input || !output) {
    console.error('usage: html-to-pdf.cjs <input.html> <output.pdf>');
    process.exit(2);
  }
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(fs.readFileSync(input, 'utf8'), { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      // The offer document is issued in landscape, like the API renders it.
      landscape: true,
      printBackground: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });
    fs.writeFileSync(output, pdf);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error && error.message ? error.message : error);
  process.exit(1);
});
