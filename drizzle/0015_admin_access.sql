DROP TRIGGER protect_active_owner;
--> statement-breakpoint
CREATE TRIGGER protect_last_admin BEFORE UPDATE OF active,role ON staff
WHEN OLD.role='admin' AND OLD.active=1 AND (NEW.role<>'admin' OR NEW.active=0)
 AND NOT EXISTS(SELECT 1 FROM staff WHERE id<>OLD.id AND demo=OLD.demo AND role='admin' AND active=1)
BEGIN SELECT RAISE(ABORT,'The last active Admin must retain access.'); END;
--> statement-breakpoint
DROP VIEW customer_ledger;
--> statement-breakpoint
DROP TRIGGER check_receipt_reference;
--> statement-breakpoint
DROP TRIGGER check_fund_reference;
--> statement-breakpoint
CREATE TABLE migration_copy_payment_events AS SELECT * FROM payment_events;
--> statement-breakpoint
CREATE TABLE migration_copy_customer_funds AS SELECT * FROM customer_funds;
--> statement-breakpoint
CREATE TABLE migration_copy_fund_allocations AS SELECT * FROM fund_allocations;
--> statement-breakpoint
CREATE TABLE migration_copy_receipt_refunds AS SELECT * FROM receipt_refunds;
--> statement-breakpoint
DROP TABLE fund_allocations;
--> statement-breakpoint
DROP TABLE receipt_refunds;
--> statement-breakpoint
DROP TABLE payment_events;
--> statement-breakpoint
DROP TABLE customer_funds;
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
  verified_at TEXT
);
--> statement-breakpoint
CREATE INDEX payment_order ON payment_events(order_id,reported_at);
--> statement-breakpoint
CREATE UNIQUE INDEX payment_unique_company_ref ON payment_events(method,reference)
  WHERE kind='receipt' AND method IN ('upi','bank','card','prepaid');
--> statement-breakpoint
CREATE TABLE customer_funds (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), branch_id TEXT NOT NULL REFERENCES branches(id),
 customer TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('upi','bank','card','cash','prepaid')), reference TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), available INTEGER NOT NULL CHECK(available>=0 AND available<=amount),
 reported_by TEXT NOT NULL REFERENCES staff(id), reported_at TEXT NOT NULL, verified_by TEXT REFERENCES staff(id), verified_at TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX funds_reference ON customer_funds(method,reference) WHERE method<>'cash';
--> statement-breakpoint
CREATE TRIGGER check_fund_reference BEFORE INSERT ON customer_funds WHEN NEW.method<>'cash' AND EXISTS(
 SELECT 1 FROM payment_events WHERE kind='receipt' AND method=NEW.method AND reference=NEW.reference) BEGIN
 SELECT RAISE(ABORT,'duplicate company reference'); END;
--> statement-breakpoint
CREATE TRIGGER check_receipt_reference BEFORE INSERT ON payment_events WHEN NEW.kind='receipt' AND NEW.method<>'cash' AND EXISTS(
 SELECT 1 FROM customer_funds WHERE method=NEW.method AND reference=NEW.reference) BEGIN
 SELECT RAISE(ABORT,'duplicate company reference'); END;
--> statement-breakpoint
CREATE TABLE fund_allocations (
 id TEXT PRIMARY KEY REFERENCES audit_events(id), fund_id TEXT NOT NULL REFERENCES customer_funds(id),
 order_id TEXT NOT NULL REFERENCES orders(id), amount INTEGER NOT NULL CHECK(amount>0)
);
--> statement-breakpoint
CREATE TABLE receipt_refunds (
 id TEXT PRIMARY KEY REFERENCES audit_events(id), order_id TEXT NOT NULL REFERENCES orders(id),
 source_id TEXT NOT NULL, method TEXT NOT NULL, reference TEXT NOT NULL, reason TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), reported_by TEXT NOT NULL REFERENCES staff(id), reported_at TEXT NOT NULL,
 verified_by TEXT REFERENCES staff(id), verified_at TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX refund_reference ON receipt_refunds(method,reference);
--> statement-breakpoint
CREATE VIEW customer_ledger AS SELECT p.* FROM payment_events p UNION ALL
 SELECT a.id,a.order_id,'receipt',f.method,a.amount,f.reported_by,NULL,f.reference,e.at,f.verified_by,e.at
 FROM fund_allocations a JOIN customer_funds f ON f.id=a.fund_id JOIN audit_events e ON e.id=a.id
 UNION ALL SELECT id,order_id,'refund',method,amount,reported_by,NULL,reference,reported_at,verified_by,verified_at FROM receipt_refunds;
--> statement-breakpoint
INSERT INTO payment_events SELECT * FROM migration_copy_payment_events;
--> statement-breakpoint
DROP TABLE migration_copy_payment_events;
--> statement-breakpoint
INSERT INTO customer_funds SELECT * FROM migration_copy_customer_funds;
--> statement-breakpoint
DROP TABLE migration_copy_customer_funds;
--> statement-breakpoint
INSERT INTO fund_allocations SELECT * FROM migration_copy_fund_allocations;
--> statement-breakpoint
DROP TABLE migration_copy_fund_allocations;
--> statement-breakpoint
INSERT INTO receipt_refunds SELECT * FROM migration_copy_receipt_refunds;
--> statement-breakpoint
DROP TABLE migration_copy_receipt_refunds;
