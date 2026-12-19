CREATE TABLE web_controller_access (
  demo INTEGER PRIMARY KEY CHECK(demo IN (0,1)),
  staff_id TEXT NOT NULL UNIQUE REFERENCES staff(id)
);
--> statement-breakpoint
CREATE TRIGGER web_controller_designation BEFORE INSERT ON web_controller_access
WHEN NOT EXISTS (SELECT 1 FROM staff WHERE id=NEW.staff_id AND demo=NEW.demo AND role<>'admin' AND active=1)
BEGIN SELECT RAISE(ABORT,'Designate an active dedicated non-Admin account in this environment'); END;
--> statement-breakpoint
CREATE TRIGGER web_controller_designation_update BEFORE UPDATE ON web_controller_access
WHEN NOT EXISTS (SELECT 1 FROM staff WHERE id=NEW.staff_id AND demo=NEW.demo AND role<>'admin' AND active=1)
BEGIN SELECT RAISE(ABORT,'Designate an active dedicated non-Admin account in this environment'); END;
--> statement-breakpoint
CREATE TABLE control_audit (
  id TEXT PRIMARY KEY,
  demo INTEGER NOT NULL,
  actor_id TEXT NOT NULL REFERENCES staff(id),
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX control_audit_recent ON control_audit(demo,at DESC);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN device_notifications INTEGER NOT NULL DEFAULT 1 CHECK(device_notifications IN (0,1));
--> statement-breakpoint
ALTER TABLE bug_reports ADD COLUMN reported_role TEXT CHECK(reported_role IS NULL OR reported_role='controller');
--> statement-breakpoint
CREATE TABLE device_notification_failure (
  staff_id TEXT PRIMARY KEY REFERENCES staff(id),
  failed_at TEXT NOT NULL
);
