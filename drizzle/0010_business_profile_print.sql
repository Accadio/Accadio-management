ALTER TABLE business_settings ADD COLUMN address TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN contact TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN opening_hours TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN payment_details TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE business_logos (
  id TEXT PRIMARY KEY,
  demo INTEGER NOT NULL CHECK(demo IN (0,1)),
  png BLOB NOT NULL
);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN logo_id TEXT REFERENCES business_logos(id);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN lead_minutes INTEGER NOT NULL DEFAULT 0 CHECK(lead_minutes BETWEEN 0 AND 10080);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN expiry_days INTEGER NOT NULL DEFAULT 0 CHECK(expiry_days BETWEEN 0 AND 90);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN report_days INTEGER NOT NULL DEFAULT 7 CHECK(report_days IN (7,14,30));
--> statement-breakpoint
ALTER TABLE branches ADD COLUMN address TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE branches ADD COLUMN contact TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE branches ADD COLUMN opening_hours TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TRIGGER snapshot_invoice_issuer AFTER INSERT ON issued_invoices
WHEN NEW.origin='issued'
BEGIN
  UPDATE issued_invoices SET document=json_set(document,'$.issuer',json((
    SELECT json_object('name',b.business_name,'address',b.address,'contact',b.contact,
      'paymentDetails',b.payment_details,'logoId',b.logo_id)
    FROM business_settings b JOIN orders o ON o.id=NEW.order_id
    JOIN staff s ON s.id=o.created_by AND s.demo=b.demo
  )))
  WHERE order_id=NEW.order_id;
END;
