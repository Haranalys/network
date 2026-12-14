import { expect, test } from '@playwright/test';
import registry from '../public/data/salons.json' with { type: 'json' };

import { educationSymbol, parseSalons } from '../src/data';

const palettes = {
  default: { page: '#f7f0eb', card: '#fffcfa', heading: '#513931', text: '#372f2d', line: '#ded0c8', fonts: ['Arial', 'Cormorant Garamond'] },
  huv: { page: '#ffffff', card: '#f7f7f7', heading: '#192b70', text: '#333333', line: '#dddddd', fonts: ['Montserrat', 'Playfair Display'] },
  neutral: { page: '#ffffff', card: '#ffffff', heading: '#333333', text: '#333333', line: '#dddddd', fonts: ['Arial', 'Cormorant Garamond'] },
};
const variants = [
  { requested: null, palette: palettes.default },
  { requested: 'huv', palette: palettes.huv },
  { requested: 'neutral', palette: palettes.neutral },
  { requested: 'okänt', palette: palettes.default },
];
const rgb = (hex: string) => `rgb(${hex.slice(1).match(/../g)!.map(channel => parseInt(channel, 16)).join(', ')})`;
const tile = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf5sAAAAASUVORK5CYII=', 'base64');
const positionedCount = registry.filter(salon => salon.coordinates).length;
const diplomaCount = parseSalons(registry).filter(salon => educationSymbol(salon) === 'diploma').length;

for (const { requested, palette } of variants) {
  for (const embed of [false, true]) {
    test(`tema ${requested ?? 'standard'}, inbäddning ${embed}, på dator och mobil`, async ({ page }) => {
      await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: tile }));
      const params = new URLSearchParams();
      if (requested) params.set('theme', requested);
      if (embed) params.set('embed', 'true');
      else if (requested === 'okänt') params.set('embed', 'false');

      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${params.size ? `?${params}` : ''}`);

        const header = page.locator('.site-header');
        const intro = page.locator('.intro');
        const search = page.getByRole('searchbox');
        if (embed) {
          await expect(header).toBeHidden();
          await expect(intro).toBeHidden();
          expect((await search.boundingBox())!.y).toBeLessThanOrEqual(12);
        } else {
          await expect(header).toBeVisible();
          await expect(intro).toBeVisible();
        }

        const cards = page.locator('.salon-card');
        const markers = page.locator('.leaflet-marker-icon');
        await expect(cards).toHaveCount(registry.length);
        await expect(markers).toHaveCount(positionedCount);
        await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
        await expect(page.locator('html')).toHaveCSS('background-color', rgb(palette.page));
        await expect(search).toHaveCSS('color', rgb(palette.text));
        await expect(search).toHaveCSS('font-family', new RegExp(palette.fonts[0]));
        await expect(cards.first()).toHaveCSS('background-color', rgb(palette.card));
        await expect(cards.first()).toHaveCSS('border-top-color', rgb(palette.line));
        const heading = cards.first().getByRole('heading');
        await expect(heading).toHaveCSS('color', rgb(palette.heading));
        await expect(heading).toHaveCSS('font-family', new RegExp(palette.fonts[1]));
        await expect(page.locator('.salon-card .daikon-symbol').first()).toHaveCSS('font-family', /Cormorant Garamond/);
        if (requested === 'huv') {
          await expect(page.locator('#fit-map')).toHaveCSS('background-color', rgb(palette.heading));
          expect(await page.evaluate(async () => {
            const faces = await Promise.all([
              document.fonts.load('600 24px "Playfair Display"'),
              document.fonts.load('400 16px Montserrat'),
            ]);
            return faces.every(group => group.some(face => face.status === 'loaded'));
          })).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

        const diploma = page.getByRole('button', { name: 'Diplomerad i hårbottenproblematik', exact: true });
        await diploma.click();
        await expect(diploma).toHaveAttribute('aria-pressed', 'true');
        await expect(cards).toHaveCount(diplomaCount);
        await page.locator('#search-form .reset-button').click();
        await search.fill('Uppsala');
        await expect(cards).toHaveCount(1);
        await expect(markers).toHaveCount(1);
        await cards.getByRole('button', { name: /på kartan/ }).click();
        await expect(page.locator('.salon-popup h3')).toHaveText('Choices Uppsala');
      }
    });
  }
}
