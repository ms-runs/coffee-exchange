import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { coffeeNumber, planRemove, plural } from '../src/lib/remove';

describe('coffeeNumber', () => {
  it('pads and rejects', () => {
    expect(coffeeNumber('3')).toBe('03');
    expect(coffeeNumber('12')).toBe('12');
    expect(coffeeNumber('abc')).toBeNull();
    expect(coffeeNumber('1234')).toBeNull();
    expect(coffeeNumber(undefined)).toBeNull();
  });
});

describe('planRemove', () => {
  const s = { reviews: 0, bagKey: 'bags/02-companion.jpg', bagSharedWith: 0 };
  it('removes the photo and the coffee when nothing is rated', () => {
    const p = planRemove('02', s, false);
    expect(p).toMatchObject({ ok: true, deletesReviews: 0 });
    if (p.ok) expect(p.statements.map(([q]) => q.split(' WHERE')[0])).toEqual(['DELETE FROM bag_images', 'DELETE FROM coffees']);
  });
  it('answers 409 with the count when rated and not told to take the ratings too', () => {
    expect(planRemove('02', { ...s, reviews: 3 }, false)).toEqual({
      ok: false, status: 409, body: { error: 'Coffee 02 has 3 ratings.', reviews: 3 },
    });
    expect(planRemove('02', { ...s, reviews: 1 }, false)).toMatchObject({ body: { error: 'Coffee 02 has 1 rating.' } });
  });
  it('deletes ratings first when told to', () => {
    const p = planRemove('02', { ...s, reviews: 2 }, true);
    expect(p.ok && p.statements.map(([q]) => q.split(' WHERE')[0])).toEqual(['DELETE FROM reviews', 'DELETE FROM bag_images', 'DELETE FROM coffees']);
  });
  it('keeps a photo another coffee still uses, and skips it when there is none', () => {
    const shared = planRemove('02', { ...s, bagSharedWith: 1 }, false);
    expect(shared.ok && shared.statements).toHaveLength(1);
    const none = planRemove('02', { ...s, bagKey: null }, false);
    expect(none.ok && none.statements).toHaveLength(1);
  });
  it('pluralises', () => expect([plural(1, 'rating', 'ratings'), plural(2, 'rating', 'ratings')]).toEqual(['1 rating', '2 ratings']));
});

/** The statements run against the real schema, as one transaction like env.DB.batch. */
describe('planRemove against the migrations', () => {
  const db = () => {
    const d = new DatabaseSync(':memory:');
    for (const f of ['0001_v2.sql', '0002_auth.sql', '0003_bag_images.sql']) d.exec(readFileSync(`db/migrations/${f}`, 'utf8'));
    d.exec(`PRAGMA foreign_keys = ON;
      INSERT INTO people (id, name) VALUES ('ben', 'Ben'), ('ana', 'Ana');
      INSERT INTO turns (picker_id) VALUES ('ben');
      INSERT INTO coffees (number, name, turn_id, picked_by, bag_image) VALUES ('01', 'One', 1, 'ben', 'bags/01-one.jpg'), ('02', 'Two', 1, 'ben', 'bags/02-two.jpg');
      INSERT INTO bag_images (key, content_type, data) VALUES ('bags/01-one.jpg', 'image/jpeg', x'ffd8ff'), ('bags/02-two.jpg', 'image/jpeg', x'ffd8ff');
      INSERT INTO reviews (number, person_id, date, score) VALUES ('02', 'ben', '2026-12-01', 8), ('02', 'ana', '2026-12-02', 7);`);
    return d;
  };
  const run = (d: DatabaseSync, plan: ReturnType<typeof planRemove>) => {
    if (!plan.ok) throw new Error('blocked');
    d.exec('BEGIN');
    for (const [sql, p] of plan.statements) d.prepare(sql.replace(/\?\d/g, '?')).run(...(p as string[]));
    d.exec('COMMIT');
  };
  const count = (d: DatabaseSync, table: string) => (d.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;

  it('removes an unrated coffee, its photo, and leaves the turn and other coffees alone', () => {
    const d = db();
    run(d, planRemove('01', { reviews: 0, bagKey: 'bags/01-one.jpg', bagSharedWith: 0 }, false));
    expect(d.prepare("SELECT number FROM coffees").all()).toEqual([{ number: '02' }]);
    expect(d.prepare("SELECT key FROM bag_images").all()).toEqual([{ key: 'bags/02-two.jpg' }]);
    expect(count(d, 'turns')).toBe(1);
    expect(count(d, 'reviews')).toBe(2);
  });
  it('needs the ratings gone first, or the foreign key refuses', () => {
    const d = db();
    expect(() => d.exec("DELETE FROM coffees WHERE number = '02'")).toThrow();
    run(d, planRemove('02', { reviews: 2, bagKey: 'bags/02-two.jpg', bagSharedWith: 0 }, true));
    expect(count(d, 'reviews')).toBe(0);
    expect(d.prepare("SELECT number FROM coffees").all()).toEqual([{ number: '01' }]);
  });
});
