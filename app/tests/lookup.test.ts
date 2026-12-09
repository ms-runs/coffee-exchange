import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decode, extract, htmlToText, readLdProduct, readMeta, type ProductFeed } from '../src/lib/lookup';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const feed = JSON.parse(fixture('shopify-product.json')).product as ProductFeed;
const page = fixture('product-page.html');

describe('extract from a Shopify product feed', () => {
  const r = extract({ product: feed, html: '', url: 'https://littlewolf.test/products/companion' });
  it('reads name, roaster and source', () => {
    expect(r.source).toBe('shopify');
    expect(r.roaster).toBe('Little Wolf Coffee');
    expect(r.name).toBe('Companion Espresso (Colombia)'); // same as the old Worker: only a trailing size or bracket is cut
  });
  it('finds labelled details in card order', () => {
    expect(r.details.map((d) => d[0])).toEqual(['Origin', 'Process', 'Variety', 'Altitude', 'Roast']);
    expect(Object.fromEntries(r.details)).toMatchObject({
      Origin: 'Colombia', Process: 'Washed and natural', Variety: 'Caturra, Castillo', Altitude: '1600–1900 masl', Roast: 'Light–medium',
    });
    expect(r.origins).toEqual(['Colombia']);
  });
  it('reads tasting notes in sentence case', () => {
    expect(r.tastingNotes).toEqual(['Berry', 'chocolate', 'creamy']);
  });
  it('makes image links absolute https', () => {
    expect(r.images).toEqual(['https://cdn.shopify.com/s/files/1/companion-front.jpg', 'https://cdn.shopify.com/s/files/1/companion-back.jpg']);
    expect(r.image).toBe(r.images[0]);
  });
  it('lists what it found', () => {
    expect(r.found).toEqual(expect.arrayContaining(['name', 'roaster', 'origin', 'notes', 'photo']));
  });
});

describe('extract from a plain product page', () => {
  const r = extract({ product: null, html: page, url: 'https://example-shop.test/p/guji' });
  it('uses ld+json and og tags', () => {
    expect(r.source).toBe('page');
    expect(r.name).toBe('Ethiopia Guji Natural');
    expect(r.roaster).toBe('Deeper Roots Coffee');
    expect(r.images[0]).toBe('https://example-shop.test/img/guji-ld.jpg');
    expect(r.images).toContain('https://example-shop.test/img/guji.jpg');
  });
  it('reads labelled page lines and ignores scripts', () => {
    const d = Object.fromEntries(r.details);
    expect(d.Origin).toBe('Ethiopia');
    expect(d.Process).toBe('Natural');
    expect(d.Roast).toBe('Light roast');
    expect(d.Harvest).toBe('2025/26');
    expect(JSON.stringify(r.details)).not.toContain('Atlantis');
  });
  it('reads notes from "we are tasting" prose', () => {
    expect(r.tastingNotes).toEqual(['Blueberry jam', 'jasmine', 'peach']);
  });
});

describe('small parsers', () => {
  it('htmlToText drops scripts and keeps line breaks', () => {
    expect(htmlToText('<p>One</p><script>x()</script><p>Two&nbsp;&amp; three</p>')).toBe('One\nTwo & three');
  });
  it('readMeta reads property and name tags', () => {
    expect(readMeta(page)['og:site_name']).toBe('Deeper Roots Coffee');
    expect(readMeta(page).description).toBe('Ripe fruit & florals.');
  });
  it('readLdProduct reads brand objects and image arrays', () => {
    expect(readLdProduct(page)).toMatchObject({ name: 'Ethiopia Guji Natural', brand: 'Deeper Roots Coffee', image: 'https://example-shop.test/img/guji-ld.jpg' });
    expect(readLdProduct('<p>nothing</p>')).toEqual({});
    expect(readLdProduct('<script type="application/ld+json">{broken</script>')).toEqual({});
  });
  it('decode handles named and numeric entities', () => {
    expect(decode('Caf&eacute; &#233; &#x2014; &unknown;')).toBe('Café é — &unknown;');
  });
});
