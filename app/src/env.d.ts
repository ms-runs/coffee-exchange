/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

declare namespace Cloudflare {
	interface Env {
		DB: D1Database;
		/** Bag photos: keys like 'bags/02-companion.jpg'. */
		BAGS?: R2Bucket; // optional: photos fall back to D1 (bag_images)
		ASSETS: Fetcher;
	}
}

declare namespace App {
	interface Locals {
		/** The logged-in member, or null. Set by src/middleware.ts. */
		person: { id: string; name: string } | null;
	}
}
