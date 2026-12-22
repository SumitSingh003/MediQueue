INSERT INTO doctors VALUES
  ('D1','Cardiology'), ('D2','Cardiology'), ('D3','Orthopedics');

INSERT INTO slots (id, doctor_id, start_time, max_capacity, effective_capacity)
SELECT id || '-' || hour_label, id,
       CURRENT_DATE + start_at, 10, 10
FROM doctors CROSS JOIN (VALUES ('09', TIME '09:00'), ('10', TIME '10:00')) times(hour_label, start_at)
WHERE id IN ('D1','D2','D3');
