CREATE TABLE shift_assets (
 id TEXT PRIMARY KEY, branch_id TEXT NOT NULL REFERENCES branches(id),
 kind TEXT NOT NULL CHECK(kind IN ('phone','vehicle')), label TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), UNIQUE(branch_id,kind,label)
);
--> statement-breakpoint
CREATE TABLE rider_shifts (
 id TEXT PRIMARY KEY, rider_id TEXT NOT NULL REFERENCES staff(id), branch_id TEXT NOT NULL REFERENCES branches(id),
 day TEXT NOT NULL, started_at TEXT NOT NULL, ended_at TEXT,
 phone_id TEXT NOT NULL REFERENCES shift_assets(id), vehicle_id TEXT NOT NULL REFERENCES shift_assets(id),
 version INTEGER NOT NULL DEFAULT 1, handover TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE UNIQUE INDEX shift_rider_active ON rider_shifts(rider_id) WHERE ended_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX shift_phone_active ON rider_shifts(phone_id) WHERE ended_at IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX shift_vehicle_active ON rider_shifts(vehicle_id) WHERE ended_at IS NULL;
--> statement-breakpoint
CREATE TABLE shift_events (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff(id), shift_id TEXT REFERENCES rider_shifts(id),
 action TEXT NOT NULL, at TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details))
);
--> statement-breakpoint
CREATE TABLE booking_drafts (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff(id), body TEXT NOT NULL CHECK(json_valid(body)),
 version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE issued_invoices (
 order_id TEXT PRIMARY KEY REFERENCES orders(id), number TEXT UNIQUE NOT NULL, revision INTEGER NOT NULL,
 issued_at TEXT NOT NULL, origin TEXT NOT NULL, document TEXT NOT NULL CHECK(json_valid(document))
);
--> statement-breakpoint
CREATE VIEW invoice_source AS SELECT o.id, o.invoice_number, o.revision,
 COALESCE(json_extract(o.state,'$.check.at'),o.updated_at) AS issued_at,
 json_object('id',o.id,'number',o.number,'invoice_number',o.invoice_number,'due_at',o.due_at,
 'brand_name',br.name,'booking_name',b.name,'state',json_object('customer',json_extract(o.state,'$.customer'),
 'deliveryCharge',json_extract(o.state,'$.deliveryCharge'),'discount',json_extract(o.state,'$.discount'),
 'lines',json((SELECT json_group_array(json_object('flavour',json_extract(j.value,'$.flavour'),'weight',json_extract(j.value,'$.weight'),
 'quantity',json_extract(j.value,'$.quantity'),'price',json_extract(j.value,'$.price'))) FROM json_each(o.state,'$.lines') j))),
 'verified',COALESCE((SELECT sum(amount) FROM payment_events WHERE order_id=o.id AND kind='receipt' AND verified_at<=COALESCE(json_extract(o.state,'$.check.at'),o.updated_at)),0)) AS document
 FROM orders o JOIN brands br ON br.id=o.brand_id JOIN branches b ON b.id=o.booking_branch WHERE o.invoice_number IS NOT NULL;
--> statement-breakpoint
INSERT INTO issued_invoices SELECT id,invoice_number,revision,issued_at,'migration',document FROM invoice_source;
--> statement-breakpoint
CREATE TRIGGER issue_verified_invoice AFTER UPDATE OF invoice_number ON orders
 WHEN OLD.invoice_number IS NULL AND NEW.invoice_number IS NOT NULL BEGIN
 INSERT INTO issued_invoices SELECT id,invoice_number,revision,issued_at,'issued',document FROM invoice_source WHERE id=NEW.id;
 END;
--> statement-breakpoint
CREATE TRIGGER import_numbered_invoice AFTER INSERT ON orders WHEN NEW.invoice_number IS NOT NULL BEGIN
 INSERT INTO issued_invoices SELECT id,invoice_number,revision,issued_at,'import',document FROM invoice_source WHERE id=NEW.id;
 END;
