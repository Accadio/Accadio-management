CREATE TABLE order_event_roles (
  event_id TEXT PRIMARY KEY REFERENCES audit_events(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER preserve_order_event_role AFTER INSERT ON audit_events
BEGIN
  INSERT INTO order_event_roles SELECT NEW.id,role FROM staff WHERE id=NEW.actor_id;
END;
