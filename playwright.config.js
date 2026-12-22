const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    baseURL: 'http://127.0.0.1:3100',
    viewport: { width: 1280, height: 900 },
    actionTimeout: 20000,
    channel: 'chrome'
  },
  webServer: {
    command: 'node src/index.js',
    env: { PORT: '3100', NODE_ENV: 'test' },
    url: 'http://127.0.0.1:3100/api/status',
    timeout: 60000,
    reuseExistingServer: true
  },
  projects: [
    { name: 'chrome', use: { channel: 'chrome' } }
  ]
});
