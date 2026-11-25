CREATE TABLE staff_tv_modes (
  staff_id TEXT PRIMARY KEY REFERENCES staff(id),
  lock_id TEXT NOT NULL UNIQUE,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  entered_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE staff_tv_drafts (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  draft_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK (json_valid(body)),
  expires_at TEXT NOT NULL,
  PRIMARY KEY (staff_id,draft_id)
);
