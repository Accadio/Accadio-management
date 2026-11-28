CREATE TABLE bug_reports (
  id TEXT PRIMARY KEY,
  demo INTEGER NOT NULL CHECK(demo IN (0,1)),
  reporter_id TEXT NOT NULL REFERENCES staff(id),
  reporter_name TEXT NOT NULL,
  workspace TEXT NOT NULL CHECK(workspace IN ('admin','production','packing','rider')),
  screen TEXT NOT NULL,
  description TEXT NOT NULL,
  order_id TEXT REFERENCES orders(id),
  order_number TEXT,
  required_scopes TEXT NOT NULL CHECK(json_valid(required_scopes)),
  screenshot BLOB,
  mime TEXT,
  status TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New','In Progress','Resolved')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES staff(id)
);
--> statement-breakpoint
CREATE INDEX bug_reports_reporter_recent ON bug_reports(demo,reporter_id,created_at);
