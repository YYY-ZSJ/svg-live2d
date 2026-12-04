// Export the actual third-party notices compiled into the shipped browser.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright-core', { paths: [process.cwd()] }));

async function saveNotices() {
  const browser = await chromium.launch({ executablePath: path.resolve('runtime/chromium/chrome.exe') });
  try {
    const page = await browser.newPage();
    await page.goto('chrome://credits/');
    const notices = await page.locator('body').textContent();
    if (!notices.includes('Redistribution and use') || !notices.includes('Copyright')) {
      throw new Error('The Chromium credits page did not contain the expected license texts.');
    }
    fs.writeFileSync('licenses/Chromium-third-party.txt', notices);
  } finally {
    await browser.close();
  }
}

saveNotices().catch(error => { console.error(error); process.exitCode = 1; });
