ALTER TABLE branches ADD COLUMN location_kind TEXT NOT NULL DEFAULT 'branch' CHECK(location_kind IN ('branch','counter'));
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN default_brand TEXT REFERENCES brands(id);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN default_location TEXT REFERENCES branches(id);
--> statement-breakpoint
ALTER TABLE business_settings ADD COLUMN deadline_minutes INTEGER NOT NULL DEFAULT 60 CHECK(deadline_minutes IN (15,30,60,120));
--> statement-breakpoint
CREATE TABLE location_creations (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff(id), kind TEXT NOT NULL,
 brand_id TEXT NOT NULL REFERENCES brands(id), branch_id TEXT NOT NULL REFERENCES branches(id), at TEXT NOT NULL
);
