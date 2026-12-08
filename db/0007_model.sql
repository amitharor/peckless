-- The typist model (packages/core/src/model.ts) is one more document per
-- typist: its weights and its running validation score. See docs/ml.md.
alter table "user_data" drop constraint "user_data_kind_check";
alter table "user_data" add constraint "user_data_kind_check"
  check ("kind" in ('skills', 'history', 'learn', 'settings', 'model'));
