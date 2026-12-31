-- Bills that only bring an old balance into the app, not a sale with items. They count in what a party owes
-- and never in the sales reports. Only adds a column, so the app that is running keeps working.
alter table bills add column opening_dues boolean not null default false;

-- The door sales of the old shop software came in as one total for each party, under these numbers.
-- The app itself never gives such a number.
update bills set opening_dues = true where number like 'OLD/DOORS%';
