import { test, expect } from '@playwright/test';
import registry from '../public/data/salons.json' with { type: 'json' };
import mapCorrections from '../scripts/map-corrections.json' with { type: 'json' };
import { educationSymbol, hasDaikonBadge, parseSalons } from '../src/data';

const salons = parseSalons(registry);
const positionedCount = salons.filter(salon => salon.coordinates).length;
const diplomaSalons = salons.filter(salon => educationSymbol(salon) === 'diploma');
const diplomaPositionedCount = diplomaSalons.filter(salon => salon.coordinates).length;
const combinedPositionedCount = diplomaSalons.filter(salon => salon.coordinates && hasDaikonBadge(salon)).length;

test('granskade salonger och en tidigare fungerande salong väljer rätt markör från listan', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.salon-card')).toHaveCount(registry.length);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(positionedCount);
    for (const id of ['HA-002', ...mapCorrections.map(c => c.id)]) {
      await page.goto('/');
      const salon = registry.find(s => s.id === id)!;
      const card = page.locator(`.salon-card[data-id="${id}"]`);
      await card.getByRole('button', { name: `Visa ${salon.name} på kartan`, exact: true }).click();
      await expect(card).toHaveClass(/selected/);
      await expect(page.locator('.salon-popup h3')).toHaveCount(1);
      await expect(page.locator('.salon-popup h3')).toHaveText(salon.name);
      await expect(page.locator('.salon-popup')).toContainText(salon.originalAddress);
      // The selected salon's own marker must be visible after the map moves.
      const namedMarker = page.locator(`.leaflet-marker-icon[title^="${salon.name}"]`);
      await expect(namedMarker).toHaveCount(1);
      await expect.poll(async () => {
        const bounds = (await page.locator('#map').boundingBox())!;
        const box = (await namedMarker.boundingBox())!;
        return box.x >= bounds.x && box.y >= bounds.y && box.x + box.width <= bounds.x + bounds.width && box.y + box.height <= bounds.y + bounds.height;
      }).toBe(true);
      await expect(namedMarker, `${width}px: ${id}`).toBeInViewport();
      // At salon zoom, Mariehamn must not remain inside the mainland map view.
      const farMarker = page.locator('.leaflet-marker-icon[title^="Skönhetsmagasinet"]');
      const mapBounds = (await page.locator('#map').boundingBox())!;
      const farBounds = (await farMarker.boundingBox())!;
      expect(farBounds.x + farBounds.width < mapBounds.x || farBounds.x > mapBounds.x + mapBounds.width
        || farBounds.y + farBounds.height < mapBounds.y || farBounds.y > mapBounds.y + mapBounds.height).toBe(true);
    }
    await expect(page.locator('[data-id="HA-023"] .on-map')).toHaveCount(1);
    await expect(page.locator('[data-id="HA-023"]')).toContainText('Videvägen 26, 641 49 Katrineholm');
    await page.locator('.map-panel').screenshot({ path: `test-results/map-buttons-${width}.png` });
  }
  expect(errors).toEqual([]);
});

test('kompakt register visar bara positiva DAIKON-markeringar och söker i alla poster', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Hitta hjälp nära dig' })).toBeVisible();
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
  await expect(page.locator('.salon-card .daikon-badge')).toHaveCount(23);
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(positionedCount);
  await expect(page.locator('.search-panel')).toBeVisible();
  const legend = page.getByRole('group', { name: 'Teckenförklaring' });
  await expect(legend.locator('.legend-retailer')).toContainText('Återförsäljare av DAIKON');
  await expect(legend.locator('.legend-note')).toContainText('Ett litet grönt D visar att salongen också är återförsäljare av DAIKON.');
  await expect(page.locator('.salon-card .qualification-badge .diploma')).toHaveCount(diplomaSalons.length);
  await expect(page.locator('.salon-card .qualification-badge .trained')).toHaveCount(43);
  await expect(page.locator('select')).toHaveCount(0);
  await expect(page.getByText(/uppgift saknas|säljer inte DAIKON|så läser du kartan/i)).toHaveCount(0);
  await page.getByRole('searchbox').fill('Pia Heikkila');
  await expect(page.locator('.salon-card')).toHaveCount(1);
  await expect(page.locator('.salon-card')).toContainText('Pia’s Hår & Harmoni');
  await expect(page.locator('.salon-card')).toContainText('Odelbergs väg 9A, 134 46 Gustavsberg');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.locator('.daikon-badge')).toHaveCount(0);
  await expect(page.locator('.salon-card .primary-contact')).toHaveText('Boka tid ↗');
  await expect(page.locator('a[href="tel:0857034307"]')).toBeVisible();
  await expect(page.locator('.salon-card .primary-contact')).toHaveAttribute('href', 'https://boka.timma.se/piasharharmoni');
  await expect(page.locator('.salon-card a[href^="tel:"]')).toHaveCount(1);
  await expect(page.locator('.salon-card a[href="mailto:piaheikkilaab%40gmail.com"]')).toBeVisible();
  await page.getByRole('searchbox').fill('Mariehamn');
  await expect(page.locator('.salon-card')).toContainText('Finland');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.locator('.salon-card a[href="https://skonhetsmagasinet.ax/"]')).toBeVisible();
  await page.getByRole('searchbox').fill('finns-inte');
  await expect(page.getByText('Inga salonger hittades')).toBeVisible();
  await page.locator('.empty-state button').click();
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
  expect(errors).toEqual([]);
});

test('mobilen visar kartan över listan och datorn visar dem bredvid varandra', async ({ page }) => {
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.locator('.salon-card')).toHaveCount(registry.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('searchbox').fill('Uppsala');
    await expect(page.locator('.salon-card')).toHaveCount(1);
    await expect(page.locator('#result-count')).toHaveText(`1 av ${registry.length} salonger`);
    await expect(page.locator('.salon-card .primary-contact')).toHaveText('Webbplats ↗');
    await expect(page.locator('.salon-card a[href="tel:018102888"]')).toBeVisible();
    await expect(page.locator('.salon-card .people-label')).toHaveText('Kontaktpersoner:');
    await expect(page.locator('.filter-controls button')).toHaveCount(5);
    for (const filter of await page.locator('.filter-controls button').all()) await expect(filter).toBeVisible();
    await expect(page.locator('#map')).toBeInViewport();
    const mapBounds = (await page.locator('.map-panel').boundingBox())!;
    const directory = (await page.locator('.directory').boundingBox())!;
    const listLink = page.getByRole('link', { name: 'Till salongslistan' }).last();
    if (width >= 900) {
      expect(directory.x + directory.width).toBeLessThan(mapBounds.x);
      expect(directory.y).toBe(mapBounds.y);
    } else {
      expect(mapBounds.y + mapBounds.height).toBeLessThan(directory.y);
      await listLink.click();
      await expect(page.getByRole('heading', { name: 'Choices Uppsala' })).toBeInViewport();
      await expect(page.getByRole('searchbox')).toHaveValue('Uppsala');
    }
  }
});

test('salongskort prioriterar bokning, webbplats, e-post och sist telefon', async ({ page }) => {
  await page.goto('/?theme=huv');
  for (const [id, label] of [
    ['HA-009', 'Boka tid ↗'], ['HA-026', 'Webbplats ↗'], ['HA-003', 'Webbplats ↗'],
    ['HA-016', 'E-post'], ['HA-030', /^Tel: /],
  ] as const) {
    const card = page.locator(`.salon-card[data-id="${id}"]`);
    await expect(card.locator('.primary-contact')).toHaveText(label);
    await expect(card.locator('a[href^="tel:"]')).toHaveText(/^Tel: \d/);
  }
});

test('filterknappar fungerar med tangentbord, kombineras och återställs med Rensa alla', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
  const trained = page.getByRole('button', { name: 'Grundutbildning i hårbottenproblematik', exact: true });
  const diploma = page.getByRole('button', { name: 'Diplomerad i hårbottenproblematik', exact: true });
  const retailer = page.getByRole('button', { name: 'Återförsäljare DAIKON', exact: true });
  await expect(page.locator('#result-count')).toHaveText(`${registry.length} salonger`);
  await expect(trained).toBeVisible();
  await trained.click();
  await expect(trained).toHaveAttribute('aria-pressed', 'true');
  await diploma.focus();
  await page.keyboard.press('Enter');
  await expect(diploma).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.salon-card')).toHaveCount(diplomaSalons.length);
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(diplomaPositionedCount);
  await retailer.focus();
  await page.keyboard.press('Space');
  await expect(retailer).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.salon-card')).toHaveCount(combinedPositionedCount);
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(combinedPositionedCount);
  await expect(page.locator('#result-count')).toHaveText(`${combinedPositionedCount} av ${registry.length} salonger`);
  await page.getByRole('searchbox').fill('Lisa Souheil');
  await expect(page.locator('.salon-card')).toContainText('Haircut by Lina');
  await expect(page.locator('.leaflet-marker-icon .diploma .marker-daikon')).toHaveCount(1);
  await page.getByRole('searchbox').clear();
  await retailer.click();
  await expect(retailer).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#result-count')).toHaveText(`${diplomaSalons.length} av ${registry.length} salonger`);
  await expect(page.locator('.salon-card')).toHaveCount(diplomaSalons.length);
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(diplomaPositionedCount);
  await diploma.click();
  await expect(page.locator('.salon-card')).toHaveCount(salons.filter(salon => educationSymbol(salon) !== 'neutral').length);
  await diploma.click();
  await expect(page.locator('.salon-card')).toHaveCount(diplomaSalons.length);
  await page.getByRole('searchbox').fill('Pia');
  await expect(page.getByText('Inga salonger hittades')).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
  await page.locator('.empty-state').getByRole('button', { name: 'Rensa alla' }).click();
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  for (const button of [trained, diploma, retailer]) await expect(button).toHaveAttribute('aria-pressed', 'false');
  await diploma.click();
  await retailer.click();
  await page.getByRole('searchbox').fill('Göteborg');
  await page.locator('.search-panel').getByRole('button', { name: 'Rensa alla' }).click();
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(positionedCount);
  await expect(page.locator('#result-count')).toHaveText(`${registry.length} salonger`);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  for (const button of [trained, diploma, retailer]) await expect(button).toHaveAttribute('aria-pressed', 'false');
  const app = page.getByRole('button', { name: 'Håranalys-appen', exact: true });
  await app.click();
  await expect(app).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('searchbox').fill('Martina Örebro');
  const essenza = page.locator('.salon-card');
  await expect(essenza).toHaveCount(1);
  await expect(essenza.locator('.qualification-badge').filter({ has: page.locator('.qualification-symbol.trained') }))
    .toHaveText('Grundutbildning i hårbottenproblematik');
  await expect(essenza.locator('.qualification-badge .diploma')).toBeVisible();
  await expect(essenza.locator('.people')).toHaveText(/Kontaktperson:\s*Martina Karlsson$/);
  await expect(essenza).toContainText('Vallare Walls gata 22, 703 81 Örebro');
  const booking = essenza.getByRole('link', { name: 'Boka tid ↗', exact: true });
  await expect(booking).toHaveClass(/primary-contact/);
  await expect(booking).toHaveAttribute('href', 'https://www.bokadirekt.se/places/essenza-clinic-head-spa-134443');
  await expect(essenza.getByRole('link', { name: 'E-post' })).toHaveCount(0);
  await essenza.getByRole('button', { name: 'Visa Essenza clinic & head spa på kartan' }).click();
  await expect(page.locator('.salon-popup h3')).toHaveText('Essenza clinic & head spa');
  await expect(page.locator('.salon-popup .qualification-badge .trained')).toBeVisible();
  await expect(page.locator('.salon-popup .people')).toHaveText('Martina Karlsson');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  const certified = page.getByRole('button', { name: 'Certifierad i hårbottenproblematik', exact: true });
  await certified.click();
  await expect(certified).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Inga salonger hittades')).toBeVisible();
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0);
  await page.locator('.empty-state').getByRole('button', { name: 'Rensa alla' }).click();
  await expect(app).toHaveAttribute('aria-pressed', 'false');
  await expect(certified).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.salon-card')).toHaveCount(registry.length);
});

test('certifiering och Håranalys-appen har symboler i filter, lista och karta', async ({ page }) => {
  const base = { isDemo: true, city: 'Testort', address: null, people: null, services: null, contact: null };
  await page.route('**/data/salons.json', route => route.fulfill({ json: [
    { ...base, id: 'expert', name: 'Certifierad salong', coordinates: { lat: 59.3, lng: 18 },
      scalpCertified: true, haranalysApp: true, daikonRetailer: true,
      legacy: { diplomaSymbol: true, daikonSymbol: null, educationStatement: null } },
    { ...base, id: 'app-only', name: 'Salong med appen', coordinates: { lat: 57.7, lng: 12 },
      scalpCertified: false, haranalysApp: true },
    { ...base, id: 'unmarked', name: 'Salong utan appen', coordinates: { lat: 60, lng: 15 },
      haranalysApp: false },
  ] }));
  await page.goto('/');

  const certified = page.getByRole('button', { name: 'Certifierad i hårbottenproblematik', exact: true });
  const app = page.getByRole('button', { name: 'Håranalys-appen', exact: true });
  await expect(certified.locator('.qualification-symbol.certified svg')).toBeVisible();
  await expect(app.locator('.app-symbol')).toBeVisible();
  await expect(page.locator('.salon-card .app-symbol')).toHaveCount(2);
  await expect(page.locator('.salon-card .certified-badge')).toHaveCount(1);

  await app.click();
  await expect(page.locator('.salon-card')).toHaveCount(2);
  await certified.click();
  const cards = page.locator('.salon-card');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.qualification-badge').first()).toHaveText('Certifierad i hårbottenproblematik');
  await expect(cards.locator('.qualification-symbol.diploma')).toBeVisible();

  const marker = page.locator('.leaflet-marker-icon');
  await expect(marker).toHaveCount(1);
  await expect(marker.locator('.qualification-symbol.certified')).toBeVisible();
  await expect(marker.locator('.marker-app .app-symbol')).toBeVisible();
  await expect(marker.locator('.marker-daikon')).toBeVisible();
  await cards.getByRole('button', { name: 'Visa Certifierad salong på kartan' }).click();
  const popup = page.locator('.leaflet-popup');
  await expect(popup.locator('.certified-badge')).toHaveText('Certifierad i hårbottenproblematik');
  await expect(popup.locator('.qualification-badge').filter({ hasText: 'Håranalys-appen' }).locator('.app-symbol')).toBeVisible();
});

test('DAIKON visas som huvudmarkör eller hörnsymbol med och utan appen', async ({ page }) => {
  const examples = [];
  for (const level of ['neutral', 'trained', 'diploma', 'certified']) {
    for (const retailer of [false, true]) {
      for (const app of [false, true]) {
        const id = `${level}-${retailer}-${app}`;
        examples.push({
          id, name: id, isDemo: true, city: 'Testort', address: null, contact: null, services: null,
          coordinates: { lat: 59 + examples.length / 10, lng: 16 },
          people: null, scalpCertified: level === 'certified', daikonRetailer: retailer, haranalysApp: app,
          legacy: { diplomaSymbol: level === 'diploma' ? true : null, daikonSymbol: null,
            educationStatement: level === 'trained' ? 'Utbildning i hårbottenproblematik' : null },
          expected: level === 'neutral' && retailer ? 'retailer' : level,
        });
      }
    }
  }
  await page.route('**/data/salons.json', route => route.fulfill({ json: examples }));
  await page.goto('/');
  for (const salon of examples) {
    const marker = page.locator(`.leaflet-marker-icon[title^="${salon.id}"] .qualification-symbol`);
    await expect(marker).toHaveClass(`qualification-symbol ${salon.expected}`);
    await expect(marker.locator('.marker-app')).toHaveCount(Number(salon.haranalysApp));
    await expect(marker.locator('.marker-daikon')).toHaveCount(Number(salon.daikonRetailer && salon.expected !== 'retailer'));
    if (salon.expected === 'retailer') await expect(marker.locator('.daikon-letter')).toHaveText('D');
  }
  const main = page.locator('.leaflet-marker-icon .retailer').first();
  const corner = page.locator('.leaflet-marker-icon .marker-daikon').first();
  const blue = page.locator('.leaflet-marker-icon .trained').first();
  const css = (element: HTMLElement | SVGElement, property: string) => getComputedStyle(element).getPropertyValue(property);
  for (const property of ['width', 'height', 'border', 'box-shadow']) {
    await expect(main).toHaveCSS(property, await blue.evaluate(css, property));
  }
  await expect(main).toHaveCSS('background-color', await corner.evaluate(css, 'background-color'));
  await expect(main.locator('.daikon-letter')).toHaveCSS('font-family', await corner.evaluate(css, 'font-family'));
  await expect(main.locator('.daikon-letter')).toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('utbildningssymboler, D-tillägg och helt överlappande markörer går att välja', async ({ page }) => {
  // Syntetiska positioner enbart i testsvaret, aldrig i salongsregistret.
  const base = { isDemo: true, city: 'Testort', address: null, people: null, services: null, contact: null };
  await page.route('**/data/salons.json', route => route.fulfill({ json: [
    { ...base, id: 'positive', name: 'Markerad salong', coordinates: { lat: 59.3, lng: 18 }, daikonRetailer: null,
      legacy: { diplomaSymbol: true, daikonSymbol: true, educationStatement: null },
      people: [{ name: 'Testperson', educations: ['Registrerad utbildning'] }], contact: { website: 'https://example.com' } },
    { ...base, id: 'no', name: 'Utan märke', coordinates: { lat: 59.3, lng: 18 }, daikonRetailer: false,
      legacy: { diplomaSymbol: null, daikonSymbol: null, educationStatement: 'Utbildning i hårbottenproblematik' } },
    { ...base, id: 'unknown', name: 'Tomma fält', coordinates: { lat: 59.3, lng: 18 }, daikonRetailer: null },
  ] }));
  await page.goto('/');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(3);
  await expect(page.locator('.salon-card .daikon-badge')).toHaveCount(1);
  await expect(page.locator('.leaflet-marker-pane .diploma')).toHaveCount(1);
  await expect(page.locator('.leaflet-marker-pane .trained')).toHaveCount(1);
  await expect(page.locator('.leaflet-marker-pane .marker-daikon')).toHaveCount(1);
  const unknown = page.locator('[data-id="unknown"]');
  await expect(unknown).toHaveText('Tomma fält Testort Visa på kartan');
  await expect(unknown.locator('.salon-details')).toBeHidden();
  await expect(page.locator('[data-id="positive"] .people-label')).toHaveText('Kontaktperson:');
  const trained = page.getByRole('button', { name: 'Grundutbildning i hårbottenproblematik', exact: true });
  await expect(page.locator('[data-id="no"] .qualification-badge')).toHaveText('Grundutbildning i hårbottenproblematik');
  await trained.click();
  await expect(page.locator('.salon-card')).toHaveCount(2);
  await trained.click();
  await page.getByRole('button', { name: 'Visa Markerad salong på kartan' }).click();
  await expect(page.locator('.leaflet-popup')).toContainText('Testperson');
  await expect(page.locator('.leaflet-popup')).toContainText('Registrerad utbildning');
  await expect(page.locator('.leaflet-popup .daikon-badge')).toContainText('Återförsäljare DAIKON');
  await expect(page.locator('.leaflet-popup a[href="https://example.com/"]')).toBeVisible();
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  await page.locator('.leaflet-popup').getByRole('button', { name: 'Utan märke', exact: true }).click();
  await expect(page.locator('.leaflet-popup').last()).toContainText('Utan märke');
  await expect(page.locator('.leaflet-popup').last().locator('.daikon-badge')).toHaveCount(0);
  await page.locator('.leaflet-popup').last().getByRole('button', { name: 'Tomma fält', exact: true }).click();
  await expect(page.locator('.leaflet-popup').last()).toContainText('Tomma fält');
  await page.getByRole('searchbox').fill('Utan märke');
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1);
  await expect(page.locator('.leaflet-popup')).toHaveCount(0);
  await page.locator('.leaflet-marker-icon').click();
  await expect(page.locator('.leaflet-popup')).toContainText('Utan märke');
  await expect(page.locator('.leaflet-popup .daikon-badge')).toHaveCount(0);
});

test('geokodning anropas aldrig vid sidbesök och alla placerade träffar ryms i startvyn', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('nominatim')) requests.push(request.url()); });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(positionedCount);
    await expect.poll(async () => {
      const map = (await page.locator('#map').boundingBox())!;
      for (const marker of await page.locator('.leaflet-marker-icon').all()) {
        const box = (await marker.boundingBox())!;
        if (box.x < map.x || box.y < map.y || box.x + box.width > map.x + map.width || box.y + box.height > map.y + map.height) return false;
      }
      return true;
    }).toBe(true);
  }
  expect(requests).toEqual([]);
});

test('felaktigt register ger tydligt fel', async ({ page }) => {
  await page.route('**/data/salons.json', route => route.fulfill({ json: [{ id: 'invalid' }] }));
  await page.goto('/');
  await expect(page.getByText('Registret är inte tillgängligt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Försök igen' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeDisabled();
});

test('kartans popup visar adressen utan uppgifter om kartnålens precision', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox').fill('Beauty Treatments');
  await page.getByRole('button', { name: 'Visa Beauty Treatments på kartan' }).click();
  const popup = page.locator('.salon-popup');
  await expect(popup).toContainText('Vartoftagatan 47A, 118 30 Stockholm');
  await expect(popup).not.toContainText(/Ungefärlig placering|OSM/);
});
