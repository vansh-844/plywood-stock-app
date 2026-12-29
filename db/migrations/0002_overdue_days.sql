-- New bills stop for a customer with a payment due for more than this many days. Null: no such rule.
alter table businesses add column max_due_days int check (max_due_days between 1 and 999);
grant update (max_due_days) on businesses to shop_app;
