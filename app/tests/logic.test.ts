import { describe, expect, it } from 'vitest';
import {
  average, initial, isPlaceholder, joinNames, nextNumber, nextPicker, nextTurnStatus, parseStatus,
  ratingSummary, safeNext, shortDate, turnLabel, waitingOn, waitingText,
} from '../src/lib/logic';

const seats = [
  { id: 'barcelona', turnOrder: 4 }, { id: 'cincinnati', turnOrder: 1 }, { id: 'london', turnOrder: 3 }, { id: 'nyc', turnOrder: 2 },
];
const people = [
  { id: 'sergio', name: 'Sergio', seatId: 'barcelona', active: true },
  { id: 'francisco', name: 'Francisco', seatId: 'nyc', active: true },
  { id: 'ben', name: 'Ben', seatId: 'cincinnati', active: true },
  { id: 'miguel', name: 'Miguel', seatId: 'london', active: true },
];

describe('nextPicker', () => {
  it('starts at the first seat when there is no last picker', () => {
    expect(nextPicker(seats, people, null)?.id).toBe('ben');
  });
  it('follows seat turn_order, not the order of people', () => {
    expect(nextPicker(seats, people, 'ben')?.id).toBe('francisco');
    expect(nextPicker(seats, people, 'francisco')?.id).toBe('miguel');
    expect(nextPicker(seats, people, 'miguel')?.id).toBe('sergio');
  });
  it('wraps round to the first seat', () => {
    expect(nextPicker(seats, people, 'sergio')?.id).toBe('ben');
  });
  it('skips inactive people and people without a seat', () => {
    const some = people.map((p) => (p.id === 'francisco' ? { ...p, active: false } : p));
    expect(nextPicker(seats, some, 'ben')?.id).toBe('miguel');
    expect(nextPicker(seats, [...some, { id: 'x', name: 'X', seatId: null, active: true }], 'sergio')?.id).toBe('ben');
  });
  it('starts again at the first seat when the last picker has left', () => {
    expect(nextPicker(seats, people, 'nobody')?.id).toBe('ben');
  });
  it('gives null when nobody can pick', () => {
    expect(nextPicker(seats, [], null)).toBeNull();
  });
});

describe('ratings', () => {
  it('averages', () => {
    expect(average([])).toBeNull();
    expect(average([8, 9, 7])).toBe(8);
  });
  it('writes the summary as plain numbers', () => {
    expect(ratingSummary([8, 9, 7])).toBe('8.0 from 3 of us');
    expect(ratingSummary([7, 8])).toBe('7.5 from 2 of us');
    expect(ratingSummary([])).toBeNull();
  });
});

describe('waitingOn', () => {
  it('lists active people who have not rated, in order', () => {
    expect(waitingOn(people, ['miguel', 'francisco']).map((p) => p.name)).toEqual(['Sergio', 'Ben']);
  });
  it('ignores inactive people', () => {
    expect(waitingOn(people.map((p) => (p.id === 'ben' ? { ...p, active: false } : p)), []).map((p) => p.id)).not.toContain('ben');
  });
  it('writes the sentence', () => {
    expect(joinNames(['Ben'])).toBe('Ben');
    expect(joinNames(['Ben', 'Sergio'])).toBe('Ben and Sergio');
    expect(joinNames(['Ben', 'Sergio', 'Miguel'])).toBe('Ben, Sergio and Miguel');
    expect(waitingText(['Ben', 'Sergio'])).toBe('Waiting on Ben and Sergio');
    expect(waitingText([])).toBeNull();
  });
});

describe('status and turns', () => {
  it('parses a status filter, keeping drafts for members', () => {
    expect(parseStatus('tasting', false)).toBe('tasting');
    expect(parseStatus('draft', false)).toBeNull();
    expect(parseStatus('draft', true)).toBe('draft');
    expect(parseStatus('nonsense', true)).toBeNull();
    expect(parseStatus(null, true)).toBeNull();
  });
  it('moves a turn open, posted, tasting, done', () => {
    expect(nextTurnStatus('open')).toBe('posted');
    expect(nextTurnStatus('tasting')).toBe('done');
    expect(nextTurnStatus('done')).toBeNull();
  });
  it('flags a named picker with no turn as a placeholder', () => {
    expect(isPlaceholder({ pickedBy: 'miguel', turnId: null })).toBe(true);
    expect(isPlaceholder({ pickedBy: 'miguel', turnId: 2 })).toBe(false);
    expect(isPlaceholder({ pickedBy: null, turnId: null })).toBe(false);
  });
});

describe('small helpers', () => {
  it('numbers the next coffee', () => {
    expect(nextNumber(['01', '02', '03'])).toBe('04');
    expect(nextNumber([])).toBe('01');
    expect(nextNumber(['09'])).toBe('10');
  });
  it('formats dates and turn labels', () => {
    expect(shortDate('2026-12-08 10:00:00')).toBe('8 Dec');
    expect(shortDate(null)).toBe('');
    expect(turnLabel('Ben', '2026-01-02')).toBe('Ben, 2 Jan');
  });
  it('only lets same-site paths through as a login redirect', () => {
    expect(safeNext('/manage/')).toBe('/manage/');
    expect(safeNext('/coffee/02/?x=1')).toBe('/coffee/02/?x=1');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
  it('takes initials', () => {
    expect(initial('sergio')).toBe('S');
  });
});
