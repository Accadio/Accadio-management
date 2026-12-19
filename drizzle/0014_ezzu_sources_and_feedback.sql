CREATE TABLE ezzu_public_config (
  demo INTEGER PRIMARY KEY CHECK (demo IN (0,1)),
  website TEXT NOT NULL,
  instagram TEXT NOT NULL,
  updated_by TEXT NOT NULL REFERENCES staff(id)
);
--> statement-breakpoint
CREATE TABLE ezzu_public_sources (
  id TEXT PRIMARY KEY,
  demo INTEGER NOT NULL CHECK (demo IN (0,1)),
  kind TEXT NOT NULL CHECK (kind IN ('website','instagram')),
  topic TEXT NOT NULL CHECK (topic IN ('about','hours','contact','products','promotion','announcement')),
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  published_on TEXT NOT NULL,
  expires_on TEXT,
  approved_profile TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL REFERENCES staff(id),
  UNIQUE (demo,url,topic)
);
--> statement-breakpoint
CREATE TABLE ezzu_reply_feedback (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  demo INTEGER NOT NULL CHECK (demo IN (0,1)),
  role TEXT NOT NULL,
  topic TEXT NOT NULL,
  created_at TEXT NOT NULL,
  vote TEXT CHECK (vote IN ('helpful','unresolved'))
);
--> statement-breakpoint
CREATE INDEX ezzu_feedback_workspace ON ezzu_reply_feedback(demo,created_at);
--> statement-breakpoint
CREATE INDEX ezzu_feedback_retention ON ezzu_reply_feedback(staff_id,created_at);
