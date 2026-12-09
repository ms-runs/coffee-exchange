import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { bagKey, sniffImage } from '../../lib/bags';
import { json, unauth } from '../../lib/http';

export const prerender = false;

const MAX = 2 * 1024 * 1024;

/** Members only. A JPEG or PNG up to 2 MB, as multipart (fields: file, number, name) or as the raw body with ?number=&name=.
    Stored in R2 as bags/NN-slug.jpg (a PNG keeps .png). Returns { ok, key }. */
export const POST: APIRoute = async ({ request, locals, url }) => {
	if (!locals.person) return unauth();
	if (Number(request.headers.get('Content-Length') || 0) > MAX + 4096) return json({ error: 'That photo is over 2 MB. Use a smaller one.' }, 413);

	let bytes: Uint8Array;
	let number = url.searchParams.get('number') ?? '';
	let name = url.searchParams.get('name') ?? '';
	const type = request.headers.get('Content-Type') ?? '';
	try {
		if (type.startsWith('multipart/form-data')) {
			const form = await request.formData();
			const file = form.get('file');
			if (!(file instanceof File)) return json({ error: 'Send the photo as the "file" field.' }, 400);
			if (file.size > MAX) return json({ error: 'That photo is over 2 MB. Use a smaller one.' }, 413);
			bytes = new Uint8Array(await file.arrayBuffer());
			number = String(form.get('number') ?? number);
			name = String(form.get('name') ?? name);
		} else if (/^image\/(jpeg|png)$/.test(type)) {
			bytes = new Uint8Array(await request.arrayBuffer());
		} else {
			return json({ error: 'Send a JPEG or PNG photo.' }, 415);
		}
	} catch {
		return json({ error: 'Could not read that upload.' }, 400);
	}
	if (bytes.length > MAX) return json({ error: 'That photo is over 2 MB. Use a smaller one.' }, 413);
	const kind = sniffImage(bytes);
	if (!kind) return json({ error: 'That is not a JPEG or PNG photo.' }, 415);
	if (!/^\d{1,3}$/.test(number.trim()) || Number(number) < 1) return json({ error: 'Give the coffee a number first.' }, 400);

	const key = bagKey(number.trim(), name, kind);
	const contentType = kind === 'png' ? 'image/png' : 'image/jpeg';
	if (env.BAGS) {
		await env.BAGS.put(key, bytes, { httpMetadata: { contentType } });
	} else {
		await env.DB.prepare(
			"INSERT INTO bag_images (key, content_type, data, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(key) DO UPDATE SET content_type = excluded.content_type, data = excluded.data, updated_at = excluded.updated_at",
		).bind(key, contentType, bytes).run();
	}
	return json({ ok: true, key });
};
