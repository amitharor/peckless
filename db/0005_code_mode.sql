-- Code practice is its own mode, so its results never mix with Flow's.
alter table "run" drop constraint "run_mode_check";
alter table "run" add constraint "run_mode_check"
  check ("mode" in ('flow', 'code', 'drill', 'learn'));
