import { describe, expect, it } from 'vitest';
import {
  blankState, brewLine, chatText, draftKey, fieldForError, isBlank, normaliseState, ownNote, ownNotes, parseDecimal,
  parseDraft, ratio, roasterLists, serialiseDraft, summaryRows, toPayload, toggle, validate,
} from '../src/scripts/rate-logic';

const coffee = { number: '02', name: 'Companion', roaster: 'Little Wolf Coffee' };
const filled = () => ({
  ...blankState(), score: 8, verdict: 'Best so far', tasting: ['Cherry', 'Blood orange'], profile: { acidity: 4, body: 3 },
  method: ['Pour-over'], recipe: '30 s bloom', again: 'yes' as const, notes: 'Sweeter as it cooled.',
  brew: { dose: '15', water: '250', grinder: 'Comandante', setting: '24 clicks', temp: '94', time: '2:40' },
});

describe('ratio', () => {
  it('works out water over coffee to one decimal', () => {
    expect(ratio('15', '250')).toBe('1:16.7');
    expect(ratio('20', '300')).toBe('1:15');
    expect(ratio(18, 36)).toBe('1:2');
  });
  it('is empty when either is missing or not positive', () => {
    expect(ratio('', '250')).toBe('');
    expect(ratio('15', '0')).toBe('');
    expect(ratio('abc', '250')).toBe('');
  });
  it('accepts a comma decimal', () => expect(ratio('15,5', '250')).toBe('1:16.1'));
});

describe('parseDecimal', () => {
  it('parses plain numbers and rejects the rest', () => {
    expect(parseDecimal(' 94 ')).toBe(94);
    expect(parseDecimal('1e3')).toBeNaN();
    expect(parseDecimal('-5')).toBeNaN();
  });
});

describe('notes', () => {
  it('toggles', () => {
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('capitalises and trims an own note', () => {
    expect(ownNote('  blood orange ')).toBe('Blood orange');
    expect(ownNote('   ')).toBe('');
    expect(ownNote('x'.repeat(60))).toHaveLength(40);
  });
  it('finds own notes and roaster notes', () => {
    expect(ownNotes(['Cherry', 'Blood orange'])).toEqual(['Blood orange']);
    expect(roasterLists(['Berry', 'chocolate'], 'Chocolate')).toBe(true);
    expect(roasterLists(['Berry'], 'Cherry')).toBe(false);
  });
});

describe('validate', () => {
  it('needs a score', () => expect(validate(blankState()).score).toMatch(/1 to 10/));
  it('passes a full state', () => expect(validate(filled())).toEqual({}));
  it('checks brew ranges and time like the API', () => {
    const s = filled();
    s.brew.dose = '0'; s.brew.water = '5000'; s.brew.temp = '20'; s.brew.time = '2.40';
    expect(Object.keys(validate(s)).sort()).toEqual(['dose', 'temp', 'time', 'water']);
  });
  it('lets brew fields stay empty', () => expect(validate({ ...blankState(), score: 5 })).toEqual({}));
});

describe('toPayload', () => {
  it('builds the API body with numbers for dose, water and temp', () => {
    const p = toPayload('02', filled(), '2026-12-08');
    expect(p).toMatchObject({
      number: '02', date: '2026-12-08', score: 8, verdict: 'Best so far', again: 'yes',
      brew: { dose: 15, water: 250, temp: 94, grinder: 'Comandante', setting: '24 clicks', time: '2:40' },
    });
  });
  it('drops empty brew fields and sends null for no answer', () => {
    const p = toPayload('02', { ...blankState(), score: 6 }, '2026-12-08');
    expect(p.brew).toEqual({});
    expect(p.again).toBeNull();
  });
});

describe('drafts', () => {
  it('round-trips', () => {
    const d = parseDraft(serialiseDraft(filled(), 123));
    expect(d?.savedAt).toBe(123);
    expect(d?.state).toEqual(filled());
  });
  it('rejects junk', () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft('not json')).toBeNull();
    expect(parseDraft('{"v":2,"state":{}}')).toBeNull();
  });
  it('cleans bad fields', () => {
    const s = normaliseState({ score: 99, again: 'sure', profile: { acidity: 9, body: 2 }, tasting: ['', 'Cherry', 5], brew: { dose: 15 } });
    expect(s.score).toBeNull();
    expect(s.again).toBe('');
    expect(s.profile).toEqual({ body: 2 });
    expect(s.tasting).toEqual(['Cherry', '5']);
    expect(s.brew.dose).toBe('15');
  });
  it('knows a blank state and keys by person and coffee', () => {
    expect(isBlank(blankState())).toBe(true);
    expect(isBlank(filled())).toBe(false);
    expect(draftKey('miguel', '02')).toBe('round-rate:miguel:02');
  });
});

describe('text', () => {
  it('writes the brew line', () => {
    expect(brewLine(filled().brew, '30 s bloom')).toBe('15 g : 250 g (1:16.7) · Comandante 24 clicks · 94 °C · 2:40 · 30 s bloom');
    expect(brewLine(blankState().brew)).toBe('');
  });
  it('writes the group chat message', () => {
    const t = chatText(coffee, 'Miguel', 'London', filled());
    expect(t.split('\n').slice(0, 7)).toEqual([
      'Coffee 02, Companion (Little Wolf Coffee): 8/10',
      'From Miguel, London',
      '"Best so far"',
      'Tasted: Cherry, Blood orange',
      'Profile: Acidity 4/5, Body 3/5',
      'Brewed: Pour-over · 15 g : 250 g (1:16.7) · Comandante 24 clicks · 94 °C · 2:40 · 30 s bloom',
      'Buy a bag: Yes',
    ]);
    expect(t).toMatch(/\n\nSweeter as it cooled\.$/);
    expect(t).not.toMatch(/!/);
  });
  it('leaves blank parts out', () => {
    expect(chatText(coffee, 'Ben', null, { ...blankState(), score: 5 })).toBe('Coffee 02, Companion (Little Wolf Coffee): 5/10\nFrom Ben');
    expect(summaryRows({ ...blankState(), score: 5 })).toEqual([]);
  });
});

describe('fieldForError', () => {
  it('sends score errors to the score', () => {
    expect(fieldForError('Score must be 1 to 10.')).toBe('score');
    expect(fieldForError('Coffee 09 is not on the record.')).toBe('form');
  });
});
