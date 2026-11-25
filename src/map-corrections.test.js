import { describe, expect, it } from 'vitest';
import corrections from '../scripts/map-corrections.json';
import registry from '../public/data/salons.json';
import { applyMapCorrection } from '../scripts/apply-map-corrections.mjs';

describe('granskade kartpositioner vid omimport', () => {
  it('återskapar rättningar från gamla Excel-adresser även utan tidigare register', () => {
    for (const correction of corrections) {
      const fromExcel = { id: correction.id, ...correction.expected, coordinates: null };
      const result = applyMapCorrection(fromExcel);
      const saved = registry.find(salon => salon.id === correction.id);
      expect(result.coordinates).toEqual(saved.coordinates);
      expect(result.position).toEqual(saved.position);
      for (const key of ['name', 'address', 'postalCode', 'city', 'originalAddress']) expect(result[key]).toEqual(saved[key]);
      expect(fromExcel.coordinates).toBeNull();
      expect(applyMapCorrection(result)).toEqual(result);
    }
  });

  it('avvisar ändrad identitet, adress och nya koordinater i stället för att återanvända fel punkt', () => {
    const correction = corrections[0];
    const base = { id: correction.id, ...correction.expected, coordinates: null };
    for (const change of [{ name: 'Annan salong' }, { address: 'Annan gata 9' }, { postalCode: '111 11' }, { coordinates: { lat: 60, lng: 15 } }]) {
      expect(() => applyMapCorrection({ ...base, ...change })).toThrow(/granskas/);
    }
  });

  it('bevarar andra salonger och flyttar Wild and Well till den bekräftade mottagningen', () => {
    for (const salon of registry.filter(s => !corrections.some(c => c.id === s.id))) expect(applyMapCorrection(salon)).toBe(salon);
    expect(registry.find(s => s.id === 'HA-023')).toMatchObject({
      name: 'Wild and Well', address: 'Videvägen 26', postalCode: '641 49', city: 'Katrineholm',
      originalAddress: 'Videvägen 26, 641 49 Katrineholm', coordinates: { lat: 59.000256, lng: 16.235980 },
    });
  });
});
