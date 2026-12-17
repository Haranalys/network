import { describe, expect, it } from 'vitest';
import register from '../public/data/salons.json';
import corrections from '../scripts/registry-corrections.json';
import mapCorrections from '../scripts/map-corrections.json';
import { educationSymbol, filterSalons, hasDaikonBadge, parseSalons, safeWebUrl } from './data';

// Private audit files stay local. A fresh checkout needs only the public registry.
const localAudits = import.meta.glob(['../docs/import-source.json', '../docs/geocoding-cache.json', '../docs/geocoding-followup-cache.json', '../docs/photon-review-cache.json', '../docs/position-review-before.json'], { eager: true, import: 'default' });
const source = (localAudits['../docs/import-source.json'] as { rows: { row: number; fields: Record<string, string | null> }[] } | undefined) ?? null;
const geocodingCache = (localAudits['../docs/geocoding-cache.json'] as Record<string, { results: { lat: string; lon: string }[] }> | undefined) ?? null;
const followupCache = (localAudits['../docs/geocoding-followup-cache.json'] as Record<string, { results: { lat: string; lon: string }[] }> | undefined) ?? null;
const photonCache = (localAudits['../docs/photon-review-cache.json'] as Record<string, { features: { geometry: { coordinates: number[] } }[] }> | undefined) ?? null;
const beforeReview = localAudits['../docs/position-review-before.json'] as { id: string; coordinates: { lat: number; lng: number } | null }[] | undefined;

const retiredIds = new Set(['HA-019', 'HA-029', 'HA-031']);
const salons = parseSalons(register);
const filter = (search = '', education = '', daikon = '') => filterSalons(salons, { search, education, daikon });
describe('Excel-import och sökning', () => {
  it('kräver att salongen matchar alla aktiva filter', () => {
    const base = salons[0];
    const examples = [
      { ...base, id: 'trained', name: 'Utbildad', legacy: { diplomaSymbol: null, daikonSymbol: null, educationStatement: 'Utbildning i hårbottenproblematik' } },
      { ...base, id: 'diploma', name: 'Diplomerad', legacy: { diplomaSymbol: true, daikonSymbol: true, educationStatement: null } },
      { ...base, id: 'unknown', name: 'Okänd', legacy: undefined, people: null },
    ];
    const data = parseSalons(examples);
    const apply = (trained = false, diploma = false, retailer = false, search = '') => filterSalons(data, { search, education: '', daikon: '', trained, diploma, retailer }).map(salon => salon.id);
    expect(apply()).toEqual(['trained', 'diploma', 'unknown']);
    expect(apply(true)).toEqual(['trained', 'diploma']);
    expect(apply(false, true)).toEqual(['diploma']);
    expect(apply(true, true)).toEqual(['diploma']);
    expect(apply(false, true, true)).toEqual(['diploma']);
    expect(apply(true, true, true, 'Utbildad')).toEqual([]);
    expect(apply(false, false, true)).toEqual(['diploma']);
    expect(filterSalons(salons, { search: '', education: '', daikon: '', diploma: true, retailer: true })).toHaveLength(15);
  });
  it('matchar appanvändning och certifiering endast vid positiv registeruppgift', () => {
    const base = salons[0];
    const data = parseSalons([
      { ...base, id: 'app', haranalysApp: true, scalpCertified: false },
      { ...base, id: 'certified', haranalysApp: null, scalpCertified: true },
      { ...base, id: 'both', haranalysApp: true, scalpCertified: true },
      { ...base, id: 'unknown' },
    ]);
    const filters = { search: '', education: '', daikon: '' };
    expect(filterSalons(data, { ...filters, haranalysApp: true }).map(salon => salon.id)).toEqual(['app', 'both']);
    expect(filterSalons(data, { ...filters, scalpCertified: true }).map(salon => salon.id)).toEqual(['certified', 'both']);
    expect(filterSalons(data, { ...filters, haranalysApp: true, scalpCertified: true }).map(salon => salon.id)).toEqual(['both']);
  });
  it('visar endast positiv återförsäljarmärkning och låter aktuellt nej gå före äldre symbol', () => {
    expect(salons.filter(hasDaikonBadge)).toHaveLength(22);
    const marked = salons.find(salon => salon.legacy?.daikonSymbol === true)!;
    expect(hasDaikonBadge({ ...marked, daikonRetailer: false })).toBe(false);
    expect(hasDaikonBadge({ ...salons[0], daikonRetailer: true })).toBe(true);
    expect(hasDaikonBadge(salons[0])).toBe(false);
  });
  it('bevarar registerordningen och ger nya salonger unika ID:n', () => {
    const ids = Array.from({ length: 51 }, (_, index) => `HA-${String(index + 1).padStart(3, '0')}`);
    expect(salons.map(s => s.id)).toEqual(ids.filter(id => !retiredIds.has(id)));
    expect(salons.filter(s => s.isPreliminary)).toHaveLength(39);
    expect(salons.every(s => !s.isDemo)).toBe(true);
    expect(salons.filter(s => s.country === 'Sverige')).toHaveLength(47);
    expect(salons.filter(s => s.country === 'Finland')).toHaveLength(1);
  });
  it.skipIf(!source)('bevarar namn, personer, adresser och kontaktlänkar exakt mot lokal privat källsnapshot', () => {
    source!.rows.forEach(({ fields: f, row }) => {
      if (retiredIds.has(f.ID ?? '')) return;
      const salon = register.find(entry => entry.id === f.ID)!;
      const updates = mapCorrections.find(correction => correction.id === salon.id)?.updates;
      const alexandra = salon.id === 'HA-009';
      expect(salon.name).toBe(alexandra ? 'Salong Alexandra' : updates?.name ?? f['Salong / verksamhet']);
      expect(salon.address).toBe(updates?.address ?? f.Gatuadress);
      expect(salon.originalAddress).toBe(updates?.originalAddress ?? f['Adress enligt sidan']);
      expect(salon.postalCode).toBe(updates?.postalCode ?? f.Postnummer);
      expect(salon.city).toBe(updates?.city ?? f.Ort);
      expect(salon.country).toBe(f.Land);
      expect(salon.contact).toEqual(alexandra
        ? { website: 'https://www.salongalexandra.se/', bookingUrl: 'https://salongalexandra.valei.com/', email: 'info@salongalexandra.se', phone: f.Telefon }
        : updates?.contact ?? { website: corrections.find(correction => correction.id === salon.id)?.value ?? f['Webb / social sida'], bookingUrl: f.Bokningslänk, email: f['E-post'], phone: f.Telefon });
      expect(salon.people?.map(person => person.name) ?? null).toEqual(f['Personer enligt sidan']?.split(/;|\s+och\s+/).map(name => name.trim()) ?? null);
      expect(salon.source?.row).toBe(row);
      if (alexandra) expect(salon.notes).toContain('Headspa Göteborg');
      else expect(salon.notes).toBe(updates?.notes ?? f['Anmärkning / namnkälla']);
      expect(salon.legacy?.diplomaSymbol).toBe(f['Diplomerad-symbol på sidan'] === 'Finns' ? true : null);
      expect(salon.legacy?.daikonSymbol).toBe(f['DAIKON-symbol på sidan'] === 'Finns' ? true : null);
    });
  });
  it('använder bara dokumenterade adressmatchningar och bevarar övriga okända uppgifter', () => {
    expect(salons.filter(s => s.coordinates)).toHaveLength(48);
    expect(salons.filter(s => !s.coordinates)).toHaveLength(0);
    expect(salons.filter(s => s.position?.precision === 'exact')).toHaveLength(39);
    expect(salons.filter(s => s.position?.precision === 'approximate')).toHaveLength(9);
    const candidates = geocodingCache || followupCache || photonCache ? [
      ...[...Object.values(geocodingCache ?? {}), ...Object.values(followupCache ?? {})].flatMap(entry => entry.results),
      ...Object.values(photonCache ?? {}).flatMap(entry => entry.features.map(feature => ({ lat: feature.geometry.coordinates[1], lon: feature.geometry.coordinates[0] }))),
    ] : null;
    register.filter(salon => salon.coordinates && salon.isPreliminary).forEach(salon => {
      expect(['address-match', 'approximate-position']).toContain(salon.geocoding?.status);
      expect(Number.isFinite(salon.coordinates!.lat) && Number.isFinite(salon.coordinates!.lng)).toBe(true);
      const correction = mapCorrections.find(correction => correction.id === salon.id);
      if (correction) {
        expect(salon.coordinates).toEqual(correction.coordinates);
        expect(salon.position).toEqual(correction.position);
      } else if (salon.position?.method === 'shared-building-entrances-midpoint') {
        expect(salon.coordinates).toEqual({ lat: (59.2501306 + 59.250308)/2, lng: (17.9981633 + 17.9981402)/2 });
        expect(salon.position.precision).toBe('approximate');
      } else {
        expect(salon.position?.source.licence).toContain('ODbL');
        if (candidates) expect(candidates.some(candidate => Number(candidate.lat) === salon.coordinates!.lat && Number(candidate.lon) === salon.coordinates!.lng)).toBe(true);
      }
    });
    expect(salons.find(s => s.id === 'HA-027')?.originalAddress).toBe('Torsgatan 49 2, 113 37 Stockholm');
    expect(salons.filter(s => s.isPreliminary).every(s => s.services === null && s.daikonRetailer === (s.id === 'HA-009' ? true : null))).toBe(true);
    expect(salons.filter(s => s.isPreliminary).every(s => (s.people ?? []).every(p => p.educations === null))).toBe(true);
    expect(filter('', 'legacy:diploma')).toHaveLength(29);
    expect(filter('', 'legacy:education')).toHaveLength(39);
    expect(filter('', '', 'legacy:symbol')).toHaveLength(12);
    expect(filter('', '', 'unknown')).toHaveLength(38);
    expect(filter('', '', 'no')).toHaveLength(0);
    expect(filter('', '', 'yes').map(s => s.id)).toEqual(['HA-009', 'HA-043', 'HA-044', 'HA-045', 'HA-046', 'HA-047', 'HA-048', 'HA-049', 'HA-050', 'HA-051']);
  });
  it('hittar Lisa Souheil som diplomerad återförsäljare och undviker dubbletter på Vegagatan', () => {
    expect(filterSalons(salons, { search: 'Lisa Souheil', education: '', daikon: '', diploma: true, retailer: true })
      .map(s => s.name)).toEqual(['Haircut by Lina']);
    expect(salons.filter(s => s.address === 'Vegagatan 54').map(s => s.name)).toEqual(['Salong Alexandra']);
  });
  it('rättar Skönhetsmagasinets länk och separerar källa från publik text', () => {
    expect(salons.find(salon => salon.id === 'HA-042')?.contact.website).toBe('https://skonhetsmagasinet.ax/');
    expect(salons.filter(salon => salon.contact.website === 'https://www.klipphornanydre.se/').map(salon => salon.id)).toEqual(['HA-041']);
    expect(salons.filter(salon => salon.position?.precision === 'approximate').every(salon => salon.position?.source.url && salon.position.reviewNote)).toBe(true);
    for (const old of beforeReview ?? []) if (old.coordinates && !retiredIds.has(old.id)) {
      const correction = mapCorrections.find(entry => entry.id === old.id);
      expect(salons.find(salon => salon.id === old.id)?.coordinates).toEqual(correction?.coordinates ?? old.coordinates);
    }
  });
  it('låter diplomering ersätta grundsymbolen utan att skapa nya utbildningsnivåer', () => {
    expect(salons.filter(salon => educationSymbol(salon) === 'diploma')).toHaveLength(31);
    expect(salons.filter(salon => educationSymbol(salon) === 'trained')).toHaveLength(10);
    expect(educationSymbol({ ...salons[0], legacy: undefined, people: null })).toBe('neutral');
  });
  it('hittar personer, orter och salonger med kombinerade filter', () => {
    expect(filter('Selinda grythyttan', 'legacy:diploma', 'legacy:symbol').map(s => s.id)).toEqual(['HA-003']);
    expect(filter('choices UPPSALA').map(s => s.id)).toEqual(['HA-037']);
    expect(filter('Pia Heikkila').map(s => s.id)).toEqual(['HA-005']);
    expect(filter('Mariehamn').map(s => s.id)).toEqual(['HA-042']);
    expect(filterSalons(salons, {
      search: 'Martina Örebro', education: '', daikon: '', trained: true, diploma: true, retailer: true, haranalysApp: true,
    }).map(s => s.id)).toEqual(['HA-043']);
    expect(filter('Uppsala', 'legacy:diploma')).toHaveLength(0);
    expect(filter('', 'Håranalys')).toHaveLength(0);
  });
  it('bevarar okänt, tillåter uttryckligt nej och avvisar felaktiga importer', () => {
    const empty = parseSalons([{ ...register[0], daikonRetailer: '', coordinates: null, people: null, services: null, contact: null }])[0];
    expect(empty.daikonRetailer).toBeNull();
    expect(empty.contact.website).toBeNull();
    expect(filterSalons(parseSalons([{ ...register[0], daikonRetailer: false }]), { search: '', education: '', daikon: 'no' })).toHaveLength(1);
    expect(() => parseSalons([{ ...register[0], daikonRetailer: 'nej' }])).toThrow();
    expect(() => parseSalons([{ ...register[0], legacy: { diplomaSymbol: false, daikonSymbol: null } }])).toThrow();
    expect(() => parseSalons([{ ...register[0], coordinates: { lat: 150, lng: 18 } }])).toThrow();
    expect(() => parseSalons([register[0], register[0]])).toThrow();
  });
  it('tillåter bara säkra webblänkar', () => {
    expect(safeWebUrl('javascript:alert(1)')).toBeNull();
    expect(safeWebUrl('https://example.com')).toBe('https://example.com/');
  });
});
