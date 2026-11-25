CREATE TABLE branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','packing','production','rider')),
  is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0,1) AND (is_owner=0 OR role='admin')),
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0,1))
);
--> statement-breakpoint
CREATE TABLE staff_scopes (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  brand_id TEXT NOT NULL REFERENCES brands(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  PRIMARY KEY (staff_id, brand_id, branch_id)
);
--> statement-breakpoint
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  expires_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE login_attempts (
  attempt_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  brand_id TEXT NOT NULL REFERENCES brands(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  booking_branch TEXT NOT NULL REFERENCES branches(id),
  status TEXT NOT NULL CHECK (status IN ('draft','submitted','preparing','ready','hold','verified','assigned','picked_up','out','arrived','delivered','completed','failed','return_pending','returned')),
  revision INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL CHECK (json_valid(state)),
  due_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES staff(id),
  rider_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  invoice_number TEXT UNIQUE,
  packing_number TEXT UNIQUE
);
--> statement-breakpoint
CREATE INDEX orders_due ON orders(brand_id,branch_id,due_at);
--> statement-breakpoint
CREATE INDEX orders_rider ON orders(rider_id,due_at);
--> statement-breakpoint
CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  actor_id TEXT NOT NULL REFERENCES staff(id),
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  revision INTEGER NOT NULL,
  note TEXT NOT NULL,
  at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX audit_by_order ON audit_events(order_id,at);
--> statement-breakpoint
CREATE TABLE payment_events (
  id TEXT PRIMARY KEY REFERENCES audit_events(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('receipt','handover')),
  method TEXT NOT NULL CHECK (method IN ('cash','upi','bank','card','prepaid')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  reported_by TEXT NOT NULL REFERENCES staff(id),
  rider_id TEXT REFERENCES staff(id),
  reference TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  verified_by TEXT REFERENCES staff(id),
  verified_at TEXT,
  CHECK (verified_by IS NULL OR verified_by <> reported_by)
);
--> statement-breakpoint
CREATE INDEX payment_order ON payment_events(order_id,reported_at);
--> statement-breakpoint
CREATE UNIQUE INDEX payment_unique_company_ref ON payment_events(method,reference)
  WHERE kind='receipt' AND method IN ('upi','bank','card','prepaid');
--> statement-breakpoint
CREATE TABLE evidence (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  uploaded_by TEXT NOT NULL REFERENCES staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('design','delivery')),
  mime TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE demo_ready (id INTEGER PRIMARY KEY CHECK (id=1));
--> statement-breakpoint
CREATE TABLE alert_acknowledgements (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  alert_id TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (staff_id,alert_id)
);
