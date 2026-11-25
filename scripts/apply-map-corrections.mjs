import { readFileSync } from 'node:fs';

const corrections = JSON.parse(readFileSync(new URL('./map-corrections.json', import.meta.url), 'utf8'));

// Accept either the reviewed source address or the corrected address on reimport.
// A changed identity/address or new source coordinates require a fresh review.
export function applyMapCorrection(salon) {
  const correction = corrections.find(entry => entry.id === salon.id);
  if (!correction) return salon;
  const corrected = { ...correction.expected, ...correction.updates };
  const matches = expected => Object.entries(expected).every(([key, value]) => salon[key] === value);
  if (!matches(correction.expected) && !matches(corrected)) {
    throw new Error(`${salon.id}: namn/adress har ändrats och måste granskas mot den sparade karträttelsen.`);
  }
  if (salon.coordinates && (salon.coordinates.lat !== correction.coordinates.lat || salon.coordinates.lng !== correction.coordinates.lng)) {
    throw new Error(`${salon.id}: nya källkoordinater måste granskas mot den sparade karträttelsen.`);
  }
  return {
    ...salon,
    ...correction.updates,
    coordinates: structuredClone(correction.coordinates),
    position: structuredClone(correction.position),
    geocoding: {
      provider: correction.position.source.provider,
      status: correction.position.precision === 'approximate' ? 'approximate-position' : 'address-match',
      matchedAddress: corrected.originalAddress,
      reason: correction.position.reviewNote,
      reviewedOn: correction.position.reviewedOn,
    },
  };
}
