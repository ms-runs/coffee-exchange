import { describe, expect, it } from 'vitest';
import { applyLookup, blankCard, fromCoffee, lookupSummary, nextNumber, toSavePayload } from '../src/lib/card-model';
import type { Coffee } from '../src/lib/db';
import type { LookupResult } from '../src/lib/lookup';

const coffee: Coffee = {
  number: '01', status: 'tasting', turnId: 1, pickedBy: 'miguel', name: 'Companion', roaster: 'Little Wolf Coffee', roasterCity: 'Ipswich, MA',
  colour: '#008cff', origins: ['Colombia'], details: [['Origin', 'Colombia'], ['Roast', 'Light–medium']], tastingNotes: ['Berry', 'chocolate'],
  bagImage: 'bags/01-companion.jpg', link: null, createdAt: '', updatedAt: '',
};
const found: LookupResult = {
  ok: true, url: 'https://shop.test/products/x', source: 'shopify', name: 'Guji', roaster: 'Deeper Roots', roasterCity: '',
  details: [['Process', 'Natural'], ['Origin', 'Ethiopia'], ['Producer', 'Daye Bensa']], tastingNotes: ['Jasmine'], origins: ['Ethiopia'],
  image: null, images: [], found: [],
};

describe('card model', () => {
  it('finds the next number', () => {
    expect(nextNumber(['01', '02'])).toBe('03');
    expect(nextNumber([])).toBe('01');
  });
  it('starts a card from a coffee on the record', () => {
    const c = fromCoffee(coffee, () => 'Miguel');
    expect(c).toMatchObject({ number: '01', pickedBy: 'Miguel', colour: '#008CFF', from: '01', status: 'tasting', bagKey: 'bags/01-companion.jpg', photoNew: false });
  });
  it('a lookup keeps the number and picker, orders rows, and only adds rows the shop gave', () => {
    const prev = { ...blankCard('03', 'Ben') };
    const c = applyLookup(prev, found, 'https://shop.test/products/x', '03');
    expect(c).toMatchObject({ number: '03', pickedBy: 'Ben', name: 'Guji', status: 'planned', link: 'https://shop.test/products/x' });
    expect(c.details).toEqual([['Origin', 'Ethiopia'], ['Process', 'Natural'], ['Producer', 'Daye Bensa']]);
    expect(c.originText).toBe('Ethiopia');
  });
  it('summarises a lookup and what was missing', () => {
    expect(lookupSummary(found, true, 'shop.test')).toBe(
      'Filled process, origin, producer, tasting notes and bag photo from Deeper Roots. Not on the page: roast. Check it against the bag before printing.',
    );
  });
  it('builds the save payload: new coffees go in as planned, empty rows dropped, origins from the Origin row', () => {
    const c = blankCard('4');
    c.name = 'Guji'; c.details = [['Origin', 'Ethiopia and Kenya'], ['Process', '']]; c.pickedBy = '';
    const p = toSavePayload(c, 'bags/04-guji.jpg', false) as { replace: boolean; coffee: Record<string, unknown> };
    expect(p.replace).toBe(false);
    expect(p.coffee).toMatchObject({ number: '04', status: 'planned', pickedBy: null, bagImage: 'bags/04-guji.jpg', origins: ['Ethiopia', 'Kenya'], details: [['Origin', 'Ethiopia and Kenya']] });
  });
});
