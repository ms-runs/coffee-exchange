/** Small helpers shared by the API routes. */

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}): Response =>
	new Response(JSON.stringify(data), {
		status,
		headers: { 'Cache-Control': 'no-store', ...headers, 'Content-Type': 'application/json; charset=utf-8' },
	});

export const unauth = (): Response =>
	json({ error: 'Log in with your passcode to do that.', code: 'auth' }, 401);

export const parseJson = async (
	request: Request,
): Promise<Record<string, unknown> | null> => {
	try {
		const body = await request.json();
		return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
	} catch {
		return null;
	}
};

export const parseList = (s: string | null, fallback: unknown): unknown => {
	try {
		return s == null ? fallback : JSON.parse(s);
	} catch {
		return fallback;
	}
};

/** Trim, collapse nothing, cap the length. */
export const str = (v: unknown, max: number): string => String(v ?? '').trim().slice(0, max);
export const strList = (v: unknown, n: number, max: number): string[] =>
	(Array.isArray(v) ? v : []).map((x) => str(x, max)).filter(Boolean).slice(0, n);

/** True when a browser says the request came from another origin. Requests with no Origin header (curl, scripts) pass. */
export const crossOrigin = (request: Request): boolean => {
	const origin = request.headers.get('Origin');
	return origin !== null && origin !== new URL(request.url).origin;
};
