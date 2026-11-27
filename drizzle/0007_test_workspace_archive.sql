ALTER TABLE finished_cake_lots ADD COLUMN consumed INTEGER NOT NULL DEFAULT 0
  CHECK (consumed >= 0 AND reserved + consumed <= quantity);
--> statement-breakpoint
ALTER TABLE cake_reservations ADD COLUMN consumed_at TEXT;
--> statement-breakpoint
CREATE TABLE order_archive (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  archived_at TEXT NOT NULL,
  reason TEXT NOT NULL
);
--> statement-breakpoint
CREATE VIEW active_orders AS
SELECT o.* FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_archive a WHERE a.order_id=o.id);
--> statement-breakpoint
CREATE TRIGGER ready_stock_consumed AFTER UPDATE OF consumed_at ON cake_reservations
WHEN OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
BEGIN
  UPDATE finished_cake_lots SET reserved=reserved-NEW.quantity, consumed=consumed+NEW.quantity WHERE id=NEW.lot_id;
END;
--> statement-breakpoint
CREATE TRIGGER ready_stock_at_handoff AFTER UPDATE OF status,state ON orders
BEGIN
  UPDATE cake_reservations SET released_at=NEW.updated_at, consumed_at=NEW.updated_at
  WHERE order_id=NEW.id AND released_at IS NULL AND (
    (NEW.status='picked_up' AND OLD.status='assigned') OR
    (NEW.status='delivered' AND OLD.status='verified' AND json_extract(NEW.state,'$.type')='pickup') OR
    EXISTS (SELECT 1 FROM json_each(NEW.state,'$.lines') line
      WHERE json_extract(line.value,'$.id')=line_id AND json_extract(line.value,'$.transfer.sent')>=cake_reservations.quantity)
  );
END;
--> statement-breakpoint
CREATE TRIGGER archive_unused_reservations AFTER INSERT ON order_archive
BEGIN
  UPDATE cake_reservations SET released_at=NEW.archived_at, consumed_at=NEW.archived_at
  WHERE order_id=NEW.order_id AND released_at IS NULL AND EXISTS (
    SELECT 1 FROM orders o WHERE o.id=NEW.order_id AND (
      json_extract(o.state,'$.dispatch.pickedUpAt') IS NOT NULL OR
      (o.status IN ('delivered','completed') AND json_extract(o.state,'$.type')='pickup') OR
      EXISTS (SELECT 1 FROM json_each(o.state,'$.lines') line WHERE json_extract(line.value,'$.id')=line_id
        AND json_extract(line.value,'$.transfer.sent')>=cake_reservations.quantity)
    )
  );
  UPDATE cake_reservations SET released_at=NEW.archived_at
  WHERE order_id=NEW.order_id AND released_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM orders o, json_each(o.state,'$.lines') line
    WHERE o.id=NEW.order_id AND json_extract(line.value,'$.id')=line_id AND json_extract(line.value,'$.transfer.sent')>0
  );
END;
--> statement-breakpoint
CREATE TRIGGER archive_stock_released AFTER UPDATE OF released_at ON cake_reservations
WHEN OLD.released_at IS NULL AND NEW.released_at IS NOT NULL AND NEW.consumed_at IS NULL
  AND NEW.released_by IS NULL AND EXISTS (SELECT 1 FROM order_archive WHERE order_id=NEW.order_id)
BEGIN
  UPDATE finished_cake_lots SET reserved=reserved-NEW.quantity WHERE id=NEW.lot_id;
END;
--> statement-breakpoint
INSERT OR IGNORE INTO order_archive(order_id,archived_at,reason)
SELECT o.id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'Confirmed legacy test order'
FROM orders o JOIN staff creator ON creator.id=o.created_by AND creator.demo=1
WHERE EXISTS (SELECT 1 FROM audit_events a WHERE a.order_id=o.id AND a.actor_id=o.created_by AND a.action='create'
  AND ((o.id IN ('demo-1041','demo-1042','demo-1043','demo-1044','demo-1045','demo-1046','demo-1047','demo-1048')
          AND a.note='Fictional order booked for the demonstration.')
    OR NOT EXISTS (SELECT 1 FROM staff WHERE demo=0)));
--> statement-breakpoint
CREATE TABLE demo_archive_review (order_id TEXT PRIMARY KEY REFERENCES orders(id));
--> statement-breakpoint
INSERT INTO demo_archive_review
SELECT o.id FROM active_orders o JOIN staff s ON s.id=o.created_by WHERE s.demo=1 OR o.id LIKE 'demo-%';
