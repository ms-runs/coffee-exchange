import { describe, it, expect } from 'vitest';
import { brewLine } from '../src/lib/brew';

describe('brewLine', () => {
  it('gives the ratio, grinder, temperature, time and recipe', () => {
    expect(brewLine({ dose: 15, water: 250, grinder: 'Comandante', setting: '24 clicks', temp: 93, time: '2:45' }, 'V60, bloom 45 g'))
      .toBe('15 g : 250 g (1:16.7) · Comandante 24 clicks · 93 °C · 2:45 · V60, bloom 45 g');
  });
  it('keeps only the parts that are present', () => {
    expect(brewLine({ dose: 18 })).toBe('18 g');
    expect(brewLine({ water: 300 })).toBe('300 g water');
    expect(brewLine({ setting: '5' })).toBe('5');
    expect(brewLine({}, '')).toBe('');
    expect(brewLine(null, 'AeroPress')).toBe('AeroPress');
  });
  it('drops a trailing .0 on round ratios', () => {
    expect(brewLine({ dose: 20, water: 320 })).toContain('(1:16)');
  });
});
