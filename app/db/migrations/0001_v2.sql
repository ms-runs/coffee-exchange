-- Round v2 data model (draft, 8 Dec 2026). Everything in one D1 database; bag photos in R2.
-- Replaces data/*.json in Git. The existing reviewers, sessions and login_fails tables carry over unchanged,
-- so personal passcodes keep working.

CREATE TABLE seats (
  id TEXT PRIMARY KEY,               -- 'cincinnati', 'nyc', 'london', 'barcelona'
  name TEXT NOT NULL,
  lon REAL NOT NULL, lat REAL NOT NULL,
  tz TEXT NOT NULL,
  angle INTEGER NOT NULL,            -- handle angle, degrees clockwise from 12: 270, 0, 90, 180
  turn_order INTEGER NOT NULL        -- west to east, the order the post travels
);

CREATE TABLE people (
  id TEXT PRIMARY KEY,               -- matches reviewers.key
  name TEXT NOT NULL,
  seat_id TEXT REFERENCES seats(id),
  bio TEXT NOT NULL DEFAULT '',
  link_label TEXT, link_url TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

-- A turn: one person's go at picking for everyone else. Coffees are numbered, turns are not shown as numbers.
CREATE TABLE turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  picker_id TEXT NOT NULL REFERENCES people(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','posted','tasting','done')),
  posted_on TEXT,                    -- date the bags went out
  closed_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE coffees (
  number TEXT PRIMARY KEY,           -- '01', '02' ...
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','planned','posted','tasting','tasted','archived')),
  turn_id INTEGER REFERENCES turns(id),
  picked_by TEXT REFERENCES people(id),   -- null while a draft
  name TEXT NOT NULL,
  roaster TEXT NOT NULL DEFAULT '',
  roaster_city TEXT NOT NULL DEFAULT '',
  colour TEXT,                       -- number and disc colour, at least 3:1 on white
  origins TEXT NOT NULL DEFAULT '[]',     -- JSON array of Natural Earth country names (globe)
  details TEXT NOT NULL DEFAULT '[]',     -- JSON [[label, value], ...] for the card
  tasting_notes TEXT NOT NULL DEFAULT '[]',
  bag_image TEXT,                    -- R2 key, e.g. 'bags/02-companion.jpg'
  link TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX coffees_status ON coffees (status);

-- reviews: same shape as today (migrations 0001 and 0003), with a real link to coffees and people.
-- "Who has tasted it" = people with a review for that coffee.
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL REFERENCES coffees(number),
  person_id TEXT NOT NULL REFERENCES people(id),
  date TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
  verdict TEXT NOT NULL DEFAULT '',
  tasting TEXT NOT NULL DEFAULT '[]',
  profile TEXT NOT NULL DEFAULT '{}',
  method TEXT NOT NULL DEFAULT '[]',
  brew TEXT NOT NULL DEFAULT '{}',
  recipe TEXT NOT NULL DEFAULT '',
  again TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (number, person_id)
);
