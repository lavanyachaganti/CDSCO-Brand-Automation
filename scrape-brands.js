const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outputDir = path.join(__dirname, 'output');
const csvPath = path.join(outputDir, 'CDSCO_Brands.csv');
const headers = ['Brand Name', 'Firm Name', 'Generic Name', 'License Number'];

function ensureOutputDir() {
  fs.mkdirSync(outputDir, { recursive: true });
}

function escapeCsvValue(value) {
  if (value === null || value === undefined) {
    return '';
  }

  const stringValue = String(value).replace(/\r?\n/g, ' ').trim();

  if (/[",]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }

  return stringValue;
}

function appendCsvRow(row) {
  const line = headers.map((header) => escapeCsvValue(row[header])).join(',');
  fs.appendFileSync(csvPath, `${line}\n`);
}

function ensureCsvFile() {
  if (!fs.existsSync(csvPath)) {
    fs.writeFileSync(csvPath, `${headers.join(',')}\n`);
  }
}

function loadProcessedBrands() {
  const processed = new Set();

  if (!fs.existsSync(csvPath)) {
    return processed;
  }

  const content = fs.readFileSync(csvPath, 'utf8');
  const rows = content.split(/\r?\n/).filter((row) => row.trim());

  if (rows.length === 0) {
    return processed;
  }

  const headerColumns = rows[0].split(',').map((column) => column.trim());
  let brandIndex = headerColumns.indexOf('Brand Name');
  let startRow = 1;

  if (brandIndex === -1) {
    brandIndex = 0;
    startRow = 0;
  }

  for (let i = startRow; i < rows.length; i += 1) {
    const row = rows[i];

    if (!row) {
      continue;
    }

    const columns = row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
    const brandValue = columns[brandIndex] || '';
    const brandName = brandValue
      .replace(/^"|"$/g, '')
      .replace(/""/g, '"')
      .trim();

    if (brandName) {
      processed.add(brandName);
    }
  }

  return processed;
}

async function waitForSelectorWithTimeout(page, selector, timeoutMs = 30000) {
  await page.waitForSelector(selector, {
    state: 'visible',
    timeout: timeoutMs
  });
}

async function dismissOverlay(page) {
  const overlay = page.locator('#cuOverlay');

  if (await overlay.count().catch(() => 0)) {
    const closeButton = page.locator('#cuCloseBtn').first();

    if (await closeButton.count().catch(() => 0)) {
      await closeButton.click({ timeout: 5000 }).catch(() => {});
      await page.waitForLoadState('networkidle', {
        timeout: 10000
      }).catch(() => {});
    }
  }
}

async function openBrandsPage(page) {
  try {
    await page.goto('https://cdscoonline.gov.in/CDSCO/homepage', {
      waitUntil: 'load',
      timeout: 120000
    });
  } catch {
    await new Promise(resolve => setTimeout(resolve, 5000));

    await page.goto('https://cdscoonline.gov.in/CDSCO/homepage', {
      waitUntil: 'load',
      timeout: 120000
    });
  }

  await dismissOverlay(page);

  await page.getByRole('link', {
    name: 'Brands'
  }).click();

  await waitForSelectorWithTimeout(
    page,
    'input[placeholder="Search with Brand name"]'
  );
}

async function extractBrandDetails(page, heading) {
  const brandName =
    (await heading.textContent().catch(() => '') || '')
      .replace(/\s+/g, ' ')
      .trim();

  await heading.click({ force: true }).catch(() => {});

  const panelBody = heading.locator(
    'xpath=ancestor::div[contains(@class,"panel")]//div[contains(@class,"panel-body")]'
  );

  await panelBody.waitFor({
    state: 'attached',
    timeout: 15000
  }).catch(() => {});

  const getFieldValue = async (label) => {
    const row = panelBody.locator('.col-md-12').filter({
      has: page.locator('legend', {
        hasText: `${label} :`
      })
    });

    const value = await row.locator('p').first().textContent().catch(() => '');

    return value
      ? value.replace(/\s+/g, ' ').trim()
      : '';
  };

  const record = {
    'Brand Name': brandName,
    'Firm Name': await getFieldValue('Firm Name'),
        'Generic Name': await getFieldValue('Generic Name'),
    'License Number': await getFieldValue('License Number'),
  };

  await heading.click({ force: true }).catch(() => {});
  return record;
}

async function scrapeBrands() {
  ensureOutputDir();
  ensureCsvFile();

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const processedBrands = loadProcessedBrands();

  try {
    await openBrandsPage(page);

    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    for (const letter of letters) {
      console.log(`Processing ${letter}...`);

      const searchBox = page.getByPlaceholder('Search with Brand name');

      await searchBox.waitFor({
        state: 'visible',
        timeout: 30000
      });

      await searchBox.click();
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');

      await searchBox.fill(letter);
      await page.keyboard.press('Enter');

      await page.waitForLoadState('networkidle', {
        timeout: 30000
      }).catch(() => {});

      await page.waitForSelector('h4.panel-title', {
        state: 'visible',
        timeout: 30000
      }).catch(() => {});

      const headings = page.locator('h4.panel-title');
      const count = await headings.count();

      for (let index = 0; index < count; index += 1) {
        const heading = headings.nth(index);

        const brandName =
          (await heading.textContent().catch(() => '') || '')
            .replace(/\s+/g, ' ')
            .trim();

        const alreadyProcessed = processedBrands.has(brandName);

        if (!brandName || alreadyProcessed) {
          continue;
        }

        processedBrands.add(brandName);

        const record = await extractBrandDetails(page, heading);

        appendCsvRow(record);

        console.log(`Saved: ${record['Brand Name']}`);
      }
    }

    console.log('Scraping complete.');
      } finally {
    await browser.close();
  }
}

scrapeBrands().catch((error) => {
  console.error('Scraping failed:', error);
  process.exitCode = 1;
});