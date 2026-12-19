CREATE TABLE branch_hours_events (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  actor_id TEXT NOT NULL REFERENCES staff(id),
  previous_hours TEXT NOT NULL,
  new_hours TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
