ALTER TABLE doctors ADD name text NOT NULL;
ALTER TABLE tokens DROP CONSTRAINT tokens_status_check;
ALTER TABLE tokens ADD CONSTRAINT tokens_status_check CHECK(status IN ('ACTIVE','WAITLISTED','CALLED','COMPLETED','CANCELLED'));
ALTER TABLE tokens ADD number bigint GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX one_call ON tokens(doctor_id) WHERE status='CALLED';
CREATE UNIQUE INDEX one_booking ON tokens(slot_id,patient_id) WHERE status IN ('ACTIVE','WAITLISTED','CALLED');
CREATE TABLE accounts(
 id text PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL, hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','doctor','patient')),
 doctor_id text UNIQUE REFERENCES doctors(id)
);
