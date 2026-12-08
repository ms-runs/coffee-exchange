/**
 * Logins and sessions (ported from worker/src/index.js). Same tables as v1: reviewers, sessions, login_fails.
 * People live in `people`; people.id matches reviewers.key. Only SHA-256 hashes are stored.
 */
import { env } from 'cloudflare:workers';

export const COOKIE = 'round_session';
export const SESSION_DAYS = 90;
const MAX_FAILS_IP = 8;
const MAX_FAILS_NAME = 12;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

export interface Person {
	id: string;
	name: string;
}

const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(text: string): Promise<string> {
	const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return hex(new Uint8Array(buf));
}

/** Lower-case, letters and digits only, so "ABCD-efgh-..." and "abcdefgh..." are the same passcode. */
export const normPass = (code: unknown): string => String(code ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

const sameText = (a: string, b: string): boolean => {
	if (a.length !== b.length) return false;
	let d = 0;
	for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return d === 0;
};

export type LoginResult =
	| { ok: true; token: string; name: string; expires: number }
	| { ok: false; status: 401 | 429; error: string; code?: string };

export async function login(name: unknown, passcode: unknown, ip: string): Promise<LoginResult> {
	const db = env.DB;
	const now = Date.now();
	const since = now - FAIL_WINDOW_MS;
	const key = String(name ?? '').trim().toLowerCase().slice(0, 40);

	const [byIp, byName] = await Promise.all([
		db.prepare('SELECT COUNT(*) AS n FROM login_fails WHERE ip = ?1 AND at > ?2').bind(ip, since).first<{ n: number }>(),
		key
			? db.prepare('SELECT COUNT(*) AS n FROM login_fails WHERE name = ?1 AND at > ?2').bind(key, since).first<{ n: number }>()
			: Promise.resolve({ n: 0 }),
	]);
	if ((byIp?.n ?? 0) >= MAX_FAILS_IP || (byName?.n ?? 0) >= MAX_FAILS_NAME) {
		return { ok: false, status: 429, error: 'Too many tries. Wait 15 minutes and try again.', code: 'rate_limited' };
	}

	const pass = normPass(passcode);
	const row = key
		? await db
				.prepare('SELECT id, name, pass_sha256 FROM reviewers WHERE key = ?1 AND active = 1')
				.bind(key)
				.first<{ id: number; name: string; pass_sha256: string }>()
		: null;
	const given = await sha256(pass);
	if (!row || pass.length !== 16 || !sameText(given, row.pass_sha256)) {
		await db.prepare('INSERT INTO login_fails (ip, at, name) VALUES (?1, ?2, ?3)').bind(ip, now, key || null).run();
		return { ok: false, status: 401, error: "That name and passcode don't match." };
	}

	const token = hex(crypto.getRandomValues(new Uint8Array(32)));
	const expires = now + SESSION_DAYS * 864e5;
	await db.batch([
		db
			.prepare('INSERT INTO sessions (token_sha256, reviewer_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)')
			.bind(await sha256(token), row.id, expires, now),
		db.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
		db.prepare('DELETE FROM login_fails WHERE at < ?1').bind(now - FAIL_WINDOW_MS),
	]);
	return { ok: true, token, name: row.name, expires };
}

/** The raw session token from `Authorization: Bearer` or the round_session cookie, or null. */
export function tokenOf(request: Request): string | null {
	const bearer = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') ?? '');
	if (bearer) return bearer[1];
	const cookie = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`).exec(request.headers.get('Cookie') ?? '');
	return cookie ? cookie[1] : null;
}

/** The person behind this request's session, or null. No token means no database call. */
export async function sessionFor(request: Request): Promise<Person | null> {
	const token = tokenOf(request);
	if (!token) return null;
	const row = await env.DB
		.prepare(
			`SELECT r.key AS id, r.name AS name FROM sessions s JOIN reviewers r ON r.id = s.reviewer_id
			 WHERE s.token_sha256 = ?1 AND s.expires_at > ?2 AND r.active = 1`,
		)
		.bind(await sha256(token), Date.now())
		.first<Person>();
	return row ?? null;
}

export const currentPerson = sessionFor;
export const isMember = async (request: Request): Promise<boolean> => (await sessionFor(request)) !== null;

/** End the session this request belongs to (a no-op without a token). */
export async function logout(request: Request): Promise<void> {
	const token = tokenOf(request);
	if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_sha256 = ?1').bind(await sha256(token)).run();
}

export const sessionCookie = (token: string, expires: number): string =>
	`${COOKIE}=${token}; Path=/; Expires=${new Date(expires).toUTCString()}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = (): string =>
	`${COOKIE}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
