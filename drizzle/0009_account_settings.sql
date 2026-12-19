ALTER TABLE staff ADD COLUMN email TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE staff ADD COLUMN contact TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE staff ADD COLUMN account_version TEXT NOT NULL DEFAULT '0';
--> statement-breakpoint
CREATE TABLE staff_password_links (
  staff_id TEXT PRIMARY KEY REFERENCES staff(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER protect_active_owner BEFORE UPDATE OF active,is_owner,role ON staff
WHEN OLD.is_owner=1 AND OLD.active=1 AND (NEW.is_owner=0 OR NEW.active=0 OR NEW.role<>'admin')
 AND NOT EXISTS(SELECT 1 FROM staff WHERE id<>OLD.id AND demo=OLD.demo AND active=1 AND is_owner=1)
BEGIN
  SELECT RAISE(ABORT,'The last active owner must retain access.');
END;
