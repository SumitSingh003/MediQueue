CREATE TABLE doctors (
  id text PRIMARY KEY,
  specialization text NOT NULL
);

CREATE TABLE slots (
  id text PRIMARY KEY,
  doctor_id text NOT NULL REFERENCES doctors(id),
  start_time timestamptz NOT NULL,
  max_capacity integer NOT NULL CHECK (max_capacity >= 0),
  effective_capacity integer NOT NULL CHECK (effective_capacity BETWEEN 0 AND max_capacity),
  doctor_status text NOT NULL DEFAULT 'AVAILABLE'
    CHECK (doctor_status IN ('AVAILABLE','DELAYED','ABSENT')),
  UNIQUE (doctor_id, start_time),
  UNIQUE (id, doctor_id)
);

CREATE TABLE tokens (
  id uuid PRIMARY KEY,
  patient_id text NOT NULL,
  slot_id text NOT NULL,
  doctor_id text NOT NULL,
  source text NOT NULL,
  priority integer NOT NULL CHECK (priority BETWEEN 1 AND 5),
  status text NOT NULL CHECK (status IN ('ACTIVE','WAITLISTED')),
  FOREIGN KEY (slot_id, doctor_id) REFERENCES slots(id, doctor_id)
);
CREATE INDEX tokens_by_slot ON tokens (slot_id, status, priority);
