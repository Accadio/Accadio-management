ALTER TABLE business_settings ADD COLUMN assistant_name TEXT NOT NULL DEFAULT 'Ezzu AI'
 CHECK(length(trim(assistant_name)) BETWEEN 1 AND 40);
