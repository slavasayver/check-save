'use strict';

const fs = require('node:fs');
const { defineConfig } = require('@playwright/test');

const PORT = Number(process.env.E2E_PORT || 4173);
const BASE_URL = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;
const CHROME_CANDIDATES = [
  process.env.E2E_CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);
const localChrome = CHROME_CANDIDATES.find(p => fs.existsSync(p));

module.exports = defineConfig({
  testDir: './tests/e2e',
  testMatch: '*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 10000 },
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    headless: true,
    viewport: { width: 390, height: 844 },
    channel: process.env.E2E_CHANNEL || (localChrome ? 'chrome' : undefined),
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'node tests/e2e/static-server.cjs',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 20000,
    env: { E2E_PORT: String(PORT) }
  }
});
