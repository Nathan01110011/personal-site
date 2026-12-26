const path = require('node:path');

// Serve built files from the project without file:// access or external requests.
module.exports = async function serveSite(page) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://portfolio.test') return route.abort();
    return route.fulfill({path: path.join(__dirname, '..', url.pathname)});
  });
  return 'https://portfolio.test/index.html';
};
