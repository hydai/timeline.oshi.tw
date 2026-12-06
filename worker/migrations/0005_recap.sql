-- Recap periods: computing and publishing are separate states (recap design §6.10).
CREATE TABLE recap_periods (
  period_id      TEXT PRIMARY KEY,                  -- '2026' or '2026-10'
  kind           TEXT NOT NULL CHECK (kind IN ('year', 'month')),
  state          TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'frozen')),
  rules          TEXT,                              -- JSON thresholds the last computation used
  computed_at    TEXT,
  frozen_at      TEXT,
  published_at   TEXT,                              -- NULL while unpublished
  recheck_cursor TEXT,                              -- last YouTube id the pre-freeze recheck covered
  rechecked_at   TEXT                               -- set once the recheck has covered every id
);

-- One full document per period and channel, before hidden cards are removed.
CREATE TABLE recap_results (
  period_id   TEXT NOT NULL REFERENCES recap_periods(period_id) ON DELETE CASCADE,
  channel_id  TEXT NOT NULL REFERENCES channels(channel_id) ON DELETE CASCADE,
  document    TEXT NOT NULL,
  anomalies   TEXT NOT NULL DEFAULT '[]',
  computed_at TEXT NOT NULL,
  PRIMARY KEY (period_id, channel_id)
);

-- Operator-set preferences. Kept out of git: the opt-out list must not be public.
CREATE TABLE recap_channel_prefs (
  channel_id   TEXT PRIMARY KEY REFERENCES channels(channel_id) ON DELETE CASCADE,
  hold         INTEGER NOT NULL DEFAULT 0 CHECK (hold IN (0, 1)),
  opted_out    INTEGER NOT NULL DEFAULT 0 CHECK (opted_out IN (0, 1)),
  hidden_cards TEXT NOT NULL DEFAULT '[]',
  updated_at   TEXT NOT NULL
);

-- twvtuber names, cached so recomputes need no network (decision 12).
CREATE TABLE recap_names (
  channel_id    TEXT PRIMARY KEY REFERENCES channels(channel_id) ON DELETE CASCADE,
  twvtuber_name TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

-- Channels whose recaps must be recomputed after a Twitch consent revocation (Task 14).
CREATE TABLE recap_dirty (
  channel_id TEXT PRIMARY KEY,
  marker     TEXT NOT NULL,
  marked_at  TEXT NOT NULL
);
