import { describe, expect, it } from 'vitest';
import { isPrivateHost, publicHttpsUrl, readCapped } from '../src/lib/netguard';

describe('isPrivateHost', () => {
  it.each(['localhost', 'foo.localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0',
    '100.64.0.1', '[::1]', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '2130706433', '0x7f000001', 'intranet', 'printer.local', 'db.internal'])(
    'blocks %s', (h) => expect(isPrivateHost(h)).toBe(true));
  it.each(['example.com', 'cdn.shopify.com', '8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700::1111'])('allows %s', (h) => expect(isPrivateHost(h)).toBe(false));
});

describe('publicHttpsUrl', () => {
  it('accepts a public https link and drops the hash', () => {
    expect(publicHttpsUrl('https://example.com/p?x=1#top')?.href).toBe('https://example.com/p?x=1');
  });
  it.each(['http://example.com', 'ftp://example.com', 'https://127.0.0.1/', 'https://user:pw@example.com/', 'https://example.com:8443/', 'javascript:alert(1)', '', 'not a link', null])(
    'refuses %s', (u) => expect(publicHttpsUrl(u)).toBeNull());
});

describe('readCapped', () => {
  it('returns the bytes under the cap and null over it', async () => {
    expect((await readCapped(new Response(new Uint8Array(100)), 200))?.length).toBe(100);
    expect(await readCapped(new Response(new Uint8Array(300)), 200)).toBeNull();
  });
});
