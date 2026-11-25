CREATE TABLE finished_cake_lots (
  id TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL REFERENCES brands(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  flavour TEXT NOT NULL,
  weight TEXT NOT NULL,
  flavour_key TEXT NOT NULL,
  weight_key TEXT NOT NULL,
  batch_reference TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= quantity),
  prepared_by TEXT NOT NULL REFERENCES staff(id),
  released_at TEXT NOT NULL,
  expires_on TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX finished_cakes_available ON finished_cake_lots(brand_id,branch_id,flavour_key,weight_key,expires_on);
--> statement-breakpoint
CREATE TABLE cake_reservations (
  id TEXT PRIMARY KEY,
  lot_id TEXT NOT NULL REFERENCES finished_cake_lots(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  line_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  revision INTEGER NOT NULL,
  inscription TEXT NOT NULL,
  reserved_by TEXT NOT NULL REFERENCES staff(id),
  reserved_at TEXT NOT NULL,
  released_by TEXT REFERENCES staff(id),
  released_at TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX cake_reservation_active_line ON cake_reservations(order_id,line_id) WHERE released_at IS NULL;
