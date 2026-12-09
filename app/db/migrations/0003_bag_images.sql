-- Bag photos stored in D1 while R2 is not enabled on the account (photos are flattened to JPEG, capped at 600 px,
-- so a few tens of KB each; a D1 row can hold up to 2 MB). If R2 is enabled later, bind BAGS and new uploads go there.
CREATE TABLE IF NOT EXISTS bag_images (
  key TEXT PRIMARY KEY,              -- 'bags/01-companion.jpg'
  content_type TEXT NOT NULL,
  data BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
