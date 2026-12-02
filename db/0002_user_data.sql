-- One JSON document per typist and kind. `version` rises by one on every
-- write and guards against two devices overwriting each other.
create table "user_data" (
  "user_id" text not null references "user" ("id") on delete cascade,
  "kind" text not null check ("kind" in ('skills', 'history', 'learn')),
  "data" jsonb not null,
  "version" integer not null default 1,
  "updated_at" timestamptz not null default now(),
  primary key ("user_id", "kind")
);
