-- Complete history: one row per finished run, kept until the typist resets.
create table "run" (
  "id" bigint generated always as identity primary key,
  "user_id" text not null references "user" ("id") on delete cascade,
  "finished_at" timestamptz not null,
  "mode" text not null check ("mode" in ('flow', 'drill', 'learn')),
  "summary" jsonb not null,
  unique ("user_id", "finished_at")
);

create index "run_user_idx" on "run" ("user_id", "finished_at" desc);

alter table "user_data" drop constraint "user_data_kind_check";
alter table "user_data" add constraint "user_data_kind_check"
  check ("kind" in ('skills', 'history', 'learn', 'settings'));
