const { test } = require('@playwright/test');
const fs = require('fs');

test('Extract CDSCO Brands A-Z', async ({ page }) => {

    // Increase timeout to 10 minutes
    test.setTimeout(10 * 60 * 1000);

    // Open website
    await page.goto('https://cdscoonline.gov.in/CDSCO/homepage');

    await page.waitForTimeout(3000);

    // Click Brands
    await page.getByRole('link', { name: 'Brands' }).click();

    await page.waitForTimeout(3000);

    // Letters A-Z
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    for (const letter of letters) {

        console.log(`\n========== ${letter} ==========`);

        const searchBox = page.getByPlaceholder('Search with Brand name');

        await searchBox.waitFor();
        await searchBox.click();
        await page.keyboard.press('Control+A');
        await page.keyboard.press('Backspace');

        await searchBox.fill(letter);
        await page.keyboard.press('Enter');

        // Wait for search results
        await page.waitForTimeout(5000);

        // Extract brand names
        const brands = await page.locator('h4.panel-title').allTextContents();

        // Remove spaces
        const cleanedBrands = brands.map(brand => brand.trim());

        // Remove duplicates
        const uniqueBrands = [...new Set(cleanedBrands)];

        // Sort alphabetically
        uniqueBrands.sort((a, b) => a.localeCompare(b));

        // Save inside output folder
        fs.writeFileSync(
            `output/${letter}_brands.txt`,
            uniqueBrands.join('\n')
        );

        console.log(`${letter} : ${uniqueBrands.length} brands saved`);

    }

    console.log("\n==================================");
    console.log("All A-Z brand files created successfully.");
    console.log("==================================");

});