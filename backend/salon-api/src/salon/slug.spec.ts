import { describe, expect, it } from 'vitest';
import { SLUG_PATTERN, slugFor } from './slug.js';

describe('slugFor', () => {
  it.each([
    ["Nimali's Hair & Beauty", 'nimali-s-hair-beauty'],
    ['  Café Élan  ', 'cafe-elan'],
    ['x'.repeat(80), 'x'.repeat(50)],
  ])('turns %s into an address', (name, slug) => {
    expect(slugFor(name)).toBe(slug);
  });

  it.each(['සැලෝන් නිමාලි', 'சலூன்', '!!', 'AB'])('makes a valid address for %s', (name) => {
    expect(slugFor(name)).toMatch(/^salon-[0-9a-f]{6}$/);
  });

  it('adds a suffix when the plain address is taken', () => {
    expect(slugFor('Glow', true)).toMatch(/^glow-[0-9a-f]{6}$/);
    expect(slugFor('Glow', true)).toMatch(SLUG_PATTERN);
  });
});
