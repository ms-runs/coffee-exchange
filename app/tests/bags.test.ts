import { describe, expect, it } from 'vitest';
import { bagFile, bagKey, bagUrl, slugify, sniffImage } from '../src/lib/bags';

describe('bag helpers', () => {
  it('maps a stored key to one URL, with or without the bags/ prefix', () => {
    expect(bagUrl('bags/01-companion.jpg')).toBe('/bags/01-companion.jpg');
    expect(bagUrl('/bags/01-companion.jpg')).toBe('/bags/01-companion.jpg');
    expect(bagFile('01-companion.jpg')).toBe('01-companion.jpg');
  });
  it('adds a version for cache busting', () => {
    expect(bagUrl('bags/01-companion.jpg', '2026-12-09 10:00:00')).toBe('/bags/01-companion.jpg?v=2026-12-09%2010%3A00%3A00');
  });
  it('makes keys as bags/NN-slug.jpg', () => {
    expect(bagKey('3', 'Ethiopia Guji (Natural)!')).toBe('bags/03-ethiopia-guji-natural.jpg');
    expect(bagKey('12', 'Café Ñandú', 'png')).toBe('bags/12-cafe-nandu.png');
    expect(slugify('')).toBe('coffee');
  });
  it('sniffs JPEG and PNG', () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0]))).toBe('png');
    expect(sniffImage(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39]))).toBeNull();
  });
});
