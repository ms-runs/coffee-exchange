import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, formatReport, NUMBER_MAP, parseDump } from '../db/copy-v1.mjs';

const dump = readFileSync(new URL('./fixtures/v1-dump.sql', import.meta.url), 'utf8');
const known = new Set(['sergio', 'francisco', 'ben', 'miguel']);

describe('copy-v1 parsing', () => {
  const parsed = parseDump(dump);
  it('reads reviewers and reviews, ignoring CREATE TABLE', () => {
    expect(parsed.reviewers).toHaveLength(3);
    expect(parsed.reviews).toHaveLength(6);
    expect(parsed.reviewers[2]).toMatchObject({ name: 'Test Person', key: 'tester', active: 0 });
  });
  it('handles escaped quotes, char(10) joins, commas and NULL', () => {
    expect(parsed.reviews[0].notes).toBe("It's juicy.\nSecond line, with a comma (and brackets).");
    expect(parsed.reviews[1].again).toBeNull();
    expect(parsed.reviews[0].score).toBe(8);
  });
});

describe('copy-v1 mapping', () => {
  it('has the mapping table: 02 to 01, 01 and 03 skipped', () => {
    expect(NUMBER_MAP).toEqual({ '01': null, '02': '01', '03': null });
  });
  const { sql, report } = build(parseDump(dump), known);
  it('maps 02 to 01 and skips the rest with a report', () => {
    expect(report.copied).toBe(2);
    expect(report.skipped.map((r: any) => r.number).sort()).toEqual(['01', '03']);
    expect(report.unknownPerson).toHaveLength(1);
    expect(report.unmapped).toHaveLength(1);
    expect(sql).toContain("VALUES ('01', 'miguel', '2026-12-01', 8, 'Lovely'");
    expect(sql).not.toMatch(/city/i);
    expect(formatReport(report)).toContain('placeholder coffees');
  });
  it('copies reviewer hashes', () => {
    expect(sql).toContain("'tester', '0000000000000000000000000000000000000000000000000000000000000003', 0");
  });
});

describe('copy-v1 end to end (script, then SQL in a scratch sqlite)', () => {
  it('writes valid SQL that runs against the v2 schema', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'copyv1-'));
    try {
      const fixture = new URL('./fixtures/v1-dump.sql', import.meta.url).pathname;
      const script = new URL('../db/copy-v1.mjs', import.meta.url).pathname;
      const stdout = execFileSync('node', [script, fixture], { encoding: 'utf8' });
      expect(stdout).toContain('Reviews copied: 2');
      const out = new URL('../db/copy-v1.out.sql', import.meta.url).pathname;
      expect(existsSync(out)).toBe(true);
      // Run it in node's built-in sqlite when available.
      {
        const { DatabaseSync } = await import('node:sqlite');
        const db = new DatabaseSync(':memory:');
        for (const f of ['0001_v2.sql', '0002_auth.sql']) db.exec(readFileSync(new URL(`../db/migrations/${f}`, import.meta.url), 'utf8'));
        db.exec("INSERT INTO people (id, name) VALUES ('ben','Ben'), ('miguel','Miguel');");
        db.exec("INSERT INTO coffees (number, name) VALUES ('01','Companion');");
        db.exec(readFileSync(out, 'utf8'));
        expect(db.prepare('SELECT count(*) AS n FROM reviewers').get()).toEqual({ n: 3 });
        expect(db.prepare("SELECT person_id, number FROM reviews ORDER BY person_id").all().map((r: any) => `${r.person_id}:${r.number}`)).toEqual(['ben:01', 'miguel:01']);
        db.exec(readFileSync(out, 'utf8')); // idempotent
        expect(db.prepare('SELECT count(*) AS n FROM reviews').get()).toEqual({ n: 2 });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(new URL('../db/copy-v1.out.sql', import.meta.url).pathname, { force: true });
    }
  });
});
