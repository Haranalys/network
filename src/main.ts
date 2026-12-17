import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { diplomaLabel, educationSymbol, filterSalons, hasDaikonBadge, parseSalons, safeWebUrl } from './data';
import type { Salon } from './data';

const basicTrainingLabel = 'Grundutbildning i hårbottenproblematik';
const certifiedLabel = 'Certifierad i hårbottenproblematik';
const appLabel = 'Håranalys-appen';
const icons = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  diploma: '<path d="M6 3h12v12H6zM9 7h6M9 10h4"/><circle cx="15" cy="16" r="3"/><path d="m13 18-1 4 3-2 3 2-1-4"/>',
  certified: '<path d="M12 2.5 20 6v5c0 4.5-3.1 8-8 10.5C7.1 19 4 15.5 4 11V6Z"/><path fill="currentColor" stroke="none" d="m12 6.5 1.5 3.1 3.5.5-2.5 2.5.6 3.4-3.1-1.6L8.9 16l.6-3.4L7 10.1l3.5-.5Z"/>',
};
const icon = (name: keyof typeof icons) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const appSymbol = '<span class="app-symbol" aria-hidden="true"></span>';
const daikonCorner = '<i class="daikon-symbol marker-daikon"><span>D</span></i>';
const retailerIcon = `<svg viewBox="0 0 18 18" aria-hidden="true">
  <circle cx="9" cy="9" r="8.25" fill="var(--daikon)" stroke="currentColor" stroke-width="1.5"/>
  <path transform="translate(5 5)" fill="currentColor" fill-rule="evenodd" d="M.5 .5H3.65C6 .5 7.5 1.85 7.5 4S6 7.5 3.65 7.5H.5v-.65h1V1.15h-1Z
    M3 1.15v5.7h.6c1.5 0 2.25-1 2.25-2.85S5.1 1.15 3.6 1.15Z"/>
</svg>`;
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const params = new URLSearchParams(window.location.search);
const requestedTheme = params.get('theme');
const theme = requestedTheme === 'huv' || requestedTheme === 'neutral' ? requestedTheme : null;
if (theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff');
}
if (params.get('embed') === 'true') document.documentElement.dataset.embed = 'true';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <a class="skip-link" href="#results">Till salongslistan</a>
  <header class="site-header"><a class="brand" href="${theme ? `?theme=${theme}` : './'}" aria-label="Frisörnätverkets startsida">Frisörnätverk</a></header>
  <main>
    <section class="intro" aria-labelledby="page-title"><h1 id="page-title">Hitta hjälp nära dig</h1><p>Hitta frisörer och behandlare inom vårt Frisörnätverk.</p></section>

    <form id="search-form" class="search-panel" role="search" aria-label="Sök och filtrera salonger">
      <label class="visually-hidden" for="search">Ort, salong eller person</label>
      <div class="input-wrap">${icon('search')}<input id="search" type="search" placeholder="Sök ort, salong eller person" autocomplete="off"></div>
      <fieldset class="filter-controls">
        <legend>Filter</legend>
        <div class="filter-groups">
          <button type="button" class="filter-button trained" data-filter="trained" aria-pressed="false">${qualificationSymbol('trained')}<span>${basicTrainingLabel}</span></button>
          <button type="button" class="filter-button diploma" data-filter="diploma" aria-pressed="false">${qualificationSymbol('diploma')}<span>${diplomaLabel}</span></button>
          <button type="button" class="filter-button certified" data-filter="scalpCertified" aria-pressed="false">${qualificationSymbol('certified')}<span>${certifiedLabel}</span></button>
          <button type="button" class="filter-button" data-filter="haranalysApp" aria-pressed="false">${appSymbol}<span>${appLabel}</span></button>
          <button type="button" class="filter-button retailer" data-filter="retailer" aria-pressed="false"><span class="daikon-symbol" aria-hidden="true">${retailerIcon}</span><span>Återförsäljare DAIKON</span></button>
        </div>
      </fieldset>
      <div class="results-toolbar">
        <span id="result-count" role="status">Läser in…</span>
        <button type="reset" class="reset-button" hidden>Rensa alla</button>
        <a class="to-directory" href="#results">Till salongslistan ↓</a>
      </div>
    </form>
    <div class="search-results">
      <section id="map-panel" class="map-panel" aria-label="Salongskarta">
        <div class="map-toolbar"><span>${icon('pin')}Salongskartan</span><button type="button" id="fit-map">Återställ kartvy</button></div>
        <p id="map-status" class="map-notice" role="status" hidden></p>
        <div id="map" role="region" aria-label="Karta med salonger"></div>
        <div class="symbol-legend" role="group" aria-label="Teckenförklaring">
          <span>${qualificationSymbol('trained')}Grundutbildad</span>
          <span>${qualificationSymbol('diploma')}Diplomerad</span>
          <span>${qualificationSymbol('certified')}Certifierad</span>
          <span>${appSymbol}Håranalys-appen</span>
          <span class="legend-retailer">${qualificationSymbol('retailer')}Återförsäljare av DAIKON</span>
          <span class="legend-note">${qualificationSymbol('trained', daikonCorner)}Ett litet grönt D visar att salongen också är återförsäljare av DAIKON.</span>
        </div>
        <div class="map-caption"><p id="map-coverage" hidden></p><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Rapportera kartfel ↗</a></div>
      </section>
      <section class="directory" aria-labelledby="results">
        <div class="results-heading">
          <h2 id="results" tabindex="-1">Salonger</h2>
          <p class="sort-note">I alfabetisk ordning</p>
        </div>
        <div id="salon-list" class="salon-list"></div>
      </section>
    </div>
  </main>
`;

const search = document.querySelector<HTMLInputElement>('#search')!;
const list = document.querySelector<HTMLDivElement>('#salon-list')!;
const count = document.querySelector<HTMLSpanElement>('#result-count')!;
const mapStatus = document.querySelector<HTMLParagraphElement>('#map-status')!;
const mapPanel = document.querySelector<HTMLElement>('#map-panel')!;
const resetButton = document.querySelector<HTMLButtonElement>('#search-form .reset-button')!;
const defaultFilters = { trained: false, diploma: false, retailer: false, haranalysApp: false, scalpCertified: false };
let activeFilters = { ...defaultFilters };
const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
let salons: Salon[] = [];
let results: Salon[] = [];
let map: L.Map | undefined;
let markerLayer: L.LayerGroup | undefined;
let selectedId: string | null = null;
const markers = new Map<string, L.Marker>();
const swedenBounds: L.LatLngBoundsExpression = [[55.2, 10.8], [69.15, 24.3]];

function address(salon: Salon) {
  return salon.originalAddress || (salon.address || salon.postalCode ? [salon.address, [salon.postalCode, salon.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '');
}
function retailerBadge(salon: Salon) {
  if (!hasDaikonBadge(salon)) return '';
  return `<span class="daikon-badge"><i class="daikon-symbol" aria-hidden="true"><span>D</span></i>Återförsäljare DAIKON</span>`;
}
function qualificationSymbol(kind: ReturnType<typeof educationSymbol> | 'certified' | 'retailer', markerBadges = '') {
  const artwork = kind === 'retailer' ? '<span class="daikon-letter">D</span>'
    : kind === 'diploma' || kind === 'certified' ? icon(kind) : '';
  return `<span class="qualification-symbol ${kind}" aria-hidden="true">${artwork}${markerBadges}</span>`;
}
function qualificationBadge(salon: Salon) {
  const kind = educationSymbol(salon);
  if (kind === 'neutral') return '';
  return `<span class="qualification-badge">${qualificationSymbol(kind)}${kind === 'diploma' ? diplomaLabel : basicTrainingLabel}</span>`;
}
function educationDetails(salon: Salon) {
  if (educationSymbol(salon) === 'trained') return '';
  const statement = salon.legacy?.educationStatement?.trim();
  const legacyTraining = statement && /h[åa]rbottenproblematik/i.test(statement);
  const personalTraining = salon.people?.some(person => person.educations?.includes(basicTrainingLabel));
  const badge = legacyTraining || personalTraining
    ? `<span class="qualification-badge">${qualificationSymbol('trained')}${basicTrainingLabel}</span>`
    : '';
  const details = statement && !legacyTraining
    ? `<p class="education">${escape(statement.replace(/^Enligt nätverkssidan: gått utbildning i /i, 'Utbildning i '))}</p>`
    : '';
  return badge + details;
}
function salonBadges(salon: Salon) {
  const certified = salon.scalpCertified === true
    ? `<span class="qualification-badge certified-badge">${qualificationSymbol('certified')}${certifiedLabel}</span>` : '';
  const app = salon.haranalysApp === true
    ? `<span class="qualification-badge">${appSymbol}${appLabel}</span>` : '';
  return `${certified}${qualificationBadge(salon)}${educationDetails(salon)}${app}${retailerBadge(salon)}`;
}
function peopleDetails(salon: Salon, showLabel = false) {
  const people = salon.people ?? [];
  const entries = people.map(person => {
    const educations = (person.educations ?? [])
      .filter(text => text !== basicTrainingLabel && text !== diplomaLabel)
      .map(text => text.trim())
      .filter(Boolean);
    return `${person.name.trim() ? `<span class="person-name">${escape(person.name)}</span>` : ''}${educations.length ? `<span class="person-education">${educations.map(escape).join(', ')}</span>` : ''}`;
  }).filter(Boolean);
  if (!entries.length) return '';
  const namedCount = showLabel ? people.filter(person => person.name.trim()).length : 0;
  const label = namedCount ? `<p class="people-label">${namedCount === 1 ? 'Kontaktperson:' : 'Kontaktpersoner:'}</p>` : '';
  return `<div class="people">${label}${entries.map(person => `<p>${person}</p>`).join('')}</div>`;
}
function contactLinks(salon: Salon, emphasize = false) {
  const links: { href?: string; text: string; className?: string; external?: boolean }[] = [];
  const booking = safeWebUrl(salon.contact.bookingUrl);
  const website = safeWebUrl(salon.contact.website);
  if (booking) links.push({ href: booking, text: 'Boka tid ↗', className: 'booking-link', external: true });
  if (website) links.push({ href: website, text: 'Webbplats ↗', external: true });
  const { email, phone } = salon.contact;
  if (email && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) links.push({ href: `mailto:${encodeURIComponent(email)}`, text: 'E-post' });
  if (phone) phone.split(/\s+eller\s+|;/).map(number => number.trim()).filter(Boolean).forEach(number => {
    const digits = number.replace(/[^+\d]/g, '');
    const href = /^\+?\d+$/.test(digits) && /^[+\d()\s-]+$/.test(number) ? `tel:${digits}` : undefined;
    links.push({ href, text: number });
  });
  const primary = emphasize ? links.find(link => link.className === 'booking-link' || link.href?.startsWith('tel:')) : undefined;
  const ordered = primary ? [primary, ...links.filter(link => link !== primary)] : links;
  return ordered.length ? `<div class="contact-links">${ordered.map(link => {
    if (!link.href) return `<span>${escape(link.text)}</span>`;
    const isPrimary = link === primary;
    const label = isPrimary && link.href.startsWith('tel:') ? `Ring ${link.text}` : link.text;
    return `<a class="${[link.className, isPrimary && 'primary-contact'].filter(Boolean).join(' ')}" href="${escape(link.href)}"${link.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${escape(label)}</a>`;
  }).join('')}</div>` : '';
}
function card(salon: Salon) {
  const article = document.createElement('article');
  article.className = `salon-card${selectedId === salon.id ? ' selected' : ''}`;
  article.dataset.id = salon.id;
  const location = [salon.city, salon.country && salon.country !== 'Sverige' ? salon.country : null].filter(Boolean).join(' · ');
  const streetAddress = address(salon);
  const services = (salon.services ?? []).map(text => text.trim()).filter(Boolean);
  const mapButton = salon.coordinates
    ? `<button type="button" class="on-map" aria-label="Visa ${escape(salon.name)} på kartan">${icon('pin')}Visa på kartan</button>`
    : '';
  const serviceDetails = services.length ? `<p class="services">${services.map(escape).join(' · ')}</p>` : '';
  article.innerHTML = `
    <div class="salon-identity">
      <h3>${escape(salon.name)}</h3>
      ${location ? `<p class="city">${escape(location)}</p>` : ''}
      ${streetAddress ? `<p class="address">${escape(streetAddress)}</p>` : ''}
    </div>
    <div class="salon-contact">${contactLinks(salon, true)}${mapButton}</div>
    <div class="salon-details">${salonBadges(salon)}${peopleDetails(salon, true)}${serviceDetails}</div>`;
  article.querySelector('button')?.addEventListener('click', () => selectSalon(salon.id, true));
  return article;
}
function selectSalon(id: string, openMap: boolean) {
  selectedId = id;
  list.querySelectorAll<HTMLElement>('.salon-card').forEach(element => element.classList.toggle('selected', element.dataset.id === id));
  if (openMap) {
    const marker = markers.get(id);
    if (marker && map) {
      // Finish the move before calculating popup neighbours at the new zoom.
      map.setView(marker.getLatLng(), 13, { animate: false });
      openSalonPopup(salonById(id)!, marker);
      map.getContainer().focus({ preventScroll: true });
    }
    const mapTop = mapPanel.getBoundingClientRect().top;
    if (mapTop < 0 || mapTop > innerHeight / 2) {
      mapPanel.scrollIntoView({ block: 'start' });
    }
  }
}
function salonById(id: string) { return results.find(salon => salon.id === id); }
function openSalonPopup(salon: Salon, marker: L.Marker) {
  if (!map) return;
  const popup = document.createElement('div');
  popup.className = 'salon-popup';
  const location = address(salon) || [salon.city, salon.country].filter(Boolean).join(', ');
  popup.innerHTML = `<h3>${escape(salon.name)}</h3>${location ? `<p>${escape(location)}</p>` : ''}${peopleDetails(salon)}${salonBadges(salon)}${contactLinks(salon)}`;
  const point = map.latLngToContainerPoint(marker.getLatLng());
  const neighbours = results.filter(other => other.id !== salon.id && other.coordinates
    && point.distanceTo(map!.latLngToContainerPoint([other.coordinates.lat, other.coordinates.lng])) < 44);
  if (neighbours.length) {
    const choices = document.createElement('div');
    choices.className = 'nearby-salons';
    choices.innerHTML = '<p>Fler salonger i närheten</p>';
    neighbours.forEach(other => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = other.name;
      button.addEventListener('click', () => {
        const otherMarker = markers.get(other.id);
        if (otherMarker) { selectSalon(other.id, false); openSalonPopup(other, otherMarker); }
      });
      choices.append(button);
    });
    popup.append(choices);
  }
  L.popup({ maxHeight: 340, minWidth: 220 }).setLatLng(marker.getLatLng()).setContent(popup).openOn(map);
}
function fitResults() {
  if (!map || !map.getContainer().offsetWidth) return;
  map.invalidateSize();
  const locations = results.flatMap(salon => salon.coordinates ? [L.latLng(salon.coordinates.lat, salon.coordinates.lng)] : []);
  // An active initial fit animation can otherwise swallow a quick list selection.
  if (locations.length) map.fitBounds(L.latLngBounds(locations), { padding: [35, 35], maxZoom: 12, animate: false });
  else map.fitBounds(swedenBounds, { padding: [16, 16], animate: false });
}
function renderMarkers() {
  map?.closePopup();
  markerLayer?.clearLayers(); markers.clear();
  if (!map || !markerLayer) return;
  results.forEach(salon => {
    if (!salon.coordinates) return;
    const education = educationSymbol(salon);
    const certified = salon.scalpCertified === true;
    const usesApp = salon.haranalysApp === true;
    const retailer = hasDaikonBadge(salon);
    const app = usesApp ? `<span class="marker-app">${appSymbol}</span>` : '';
    const kind = certified ? 'certified' : retailer && education === 'neutral' ? 'retailer' : education;
    const daikon = retailer && kind !== 'retailer' ? daikonCorner : '';
    const title = [salon.name, certified && certifiedLabel, education === 'diploma' && diplomaLabel,
      usesApp && appLabel, retailer && 'Återförsäljare DAIKON'].filter(Boolean).join(' · ');
    const marker = L.marker([salon.coordinates.lat, salon.coordinates.lng], {
      icon: L.divIcon({ className: 'salon-marker-wrap', html: qualificationSymbol(kind, app + daikon), iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -18] }),
      title,
      alt: [salon.name, salon.city].filter(Boolean).join(', '),
    });
    marker.on('click', () => { selectSalon(salon.id, false); openSalonPopup(salon, marker); }).addTo(markerLayer!);
    markers.set(salon.id, marker);
  });
}
function render() {
  results = filterSalons(salons, { search: search.value, education: '', daikon: '', ...activeFilters });
  selectedId = null;
  resetButton.hidden = !search.value && !Object.values(activeFilters).some(Boolean);
  count.textContent = results.length === salons.length
    ? `${salons.length} ${salons.length === 1 ? 'salong' : 'salonger'}`
    : `${results.length} av ${salons.length} salonger`;
  const missingCoordinates = results.filter(salon => !salon.coordinates).length;
  const coverage = document.querySelector<HTMLParagraphElement>('#map-coverage')!;
  coverage.hidden = missingCoordinates === 0;
  coverage.textContent = `${missingCoordinates} ${missingCoordinates === 1 ? 'salong inväntar' : 'salonger inväntar'} adresskontroll och visas bara i listan.`;
  list.replaceChildren(...results.map(card));
  if (!results.length) {
    list.innerHTML = '<div class="empty-state"><h3>Inga salonger hittades</h3><p>Prova en annan sökning eller färre filter.</p><button type="button">Rensa alla</button></div>';
    list.querySelector('button')!.addEventListener('click', reset);
  }
  renderMarkers(); fitResults();
}
function reset() {
  search.value = '';
  activeFilters = { ...defaultFilters };
  filterButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
  render();
  search.focus();
}
filterButtons.forEach(button => button.addEventListener('click', () => {
  const key = button.dataset.filter as keyof typeof activeFilters;
  activeFilters[key] = !activeFilters[key];
  button.setAttribute('aria-pressed', String(activeFilters[key]));
  render();
}));
document.querySelector('#fit-map')!.addEventListener('click', fitResults);
document.querySelector('#search-form')!.addEventListener('submit', event => event.preventDefault());
document.querySelector('#search-form')!.addEventListener('reset', event => { event.preventDefault(); reset(); });
search.addEventListener('input', render);

async function fetchJson(path: string) {
  const response = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!response.ok) throw new Error(`Kunde inte läsa ${path} (${response.status}).`);
  return response.json();
}
async function initMap() {
  try {
    const config = await fetchJson('map-config.json');
    if (typeof config.tileUrl !== 'string' || !config.tileUrl.startsWith('https://') || typeof config.attribution !== 'string'
      || !Number.isInteger(config.maxZoom) || config.maxZoom < 5 || config.maxZoom > 22) throw new Error('Ogiltig kartkonfiguration.');
    map = L.map('map', { scrollWheelZoom: false, minZoom: 3, zoomControl: false, zoomSnap: 0.25 }).setView([62, 16], 4);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer(config.tileUrl, { attribution: config.attribution, maxZoom: config.maxZoom }).on('tileerror', () => {
      mapStatus.hidden = false;
      mapStatus.textContent = 'Kartbakgrunden kunde inte läsas in. Salongerna finns i listan.';
    }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    renderMarkers(); fitResults();
    new ResizeObserver(() => {
      map?.invalidateSize();
      if (!selectedId) fitResults();
    }).observe(map.getContainer());
  } catch (error) {
    mapStatus.hidden = false;
    mapStatus.textContent = 'Kartan kunde inte starta. Salongerna finns i listan.';
    console.error(error);
  }
}
async function initSalons() {
  try {
    salons = parseSalons(await fetchJson('data/salons.json')).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
    render();
  } catch (error) {
    count.textContent = '– kunde inte läsas in';
    list.innerHTML = '<div class="empty-state"><h3>Registret är inte tillgängligt</h3><p>Försök läsa in sidan igen.</p><button type="button">Försök igen</button></div>';
    list.querySelector('button')!.addEventListener('click', () => location.reload());
    search.disabled = true;
    filterButtons.forEach(button => button.disabled = true);
    console.error(error);
  }
}
await Promise.allSettled([initSalons(), initMap()]);
