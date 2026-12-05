CREATE TABLE business_settings (
  demo INTEGER PRIMARY KEY CHECK (demo IN (0,1)),
  business_name TEXT NOT NULL,
  printer_width TEXT NOT NULL CHECK (printer_width IN ('A4','76mm'))
);
--> statement-breakpoint
CREATE TABLE order_notifications (
  event_id TEXT NOT NULL REFERENCES audit_events(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  audience TEXT NOT NULL,
  recipient TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY(event_id,audience,recipient)
);
--> statement-breakpoint
CREATE INDEX order_notification_lookup ON order_notifications(audience,order_id,at);
