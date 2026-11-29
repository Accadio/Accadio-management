CREATE TABLE removal_log (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, record_id TEXT NOT NULL, label TEXT NOT NULL,
 actor_id TEXT NOT NULL REFERENCES staff(id), at TEXT NOT NULL, reason TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX removed_record ON removal_log(kind,record_id);
--> statement-breakpoint
CREATE TABLE saved_reports (
 id TEXT PRIMARY KEY, label TEXT NOT NULL, format TEXT NOT NULL CHECK(format IN ('pdf','xlsx')),
 demo INTEGER NOT NULL, scopes TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES staff(id),
 created_at TEXT NOT NULL, file BLOB NOT NULL
);
--> statement-breakpoint
CREATE TABLE retired_booking_requests (id TEXT PRIMARY KEY, removal_id TEXT NOT NULL REFERENCES removal_log(id));
