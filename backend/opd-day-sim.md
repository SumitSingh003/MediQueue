# OPD Day Simulation

This document simulates one complete OPD day to demonstrate how the
token allocation engine behaves under real-world conditions such as
priority bookings, doctor delays, and doctor absence.

## Doctors
- D1: Cardiology
- D2: Cardiology
- D3: Orthopedics

## Slots
- 09:00–10:00
- 10:00–11:00

Each slot has a maximum capacity of 10 tokens.
Effective capacity may change dynamically.

---

## Step 1: Online Bookings (09:00 – 10:00)
8 online patients booked D1 09–10.

Result:
- All 8 tokens are marked ACTIVE
- Slot capacity is not exceeded

---

## Step 2: Walk-in Bookings
2 walk-in patients filled the slot.

Result:
- Slot reaches full capacity (10 ACTIVE tokens)
- No waitlisting occurs

---

## Step 3: Paid Patient
Paid patient preempted a walk-in.

System behavior:
- Slot is already full
- Paid priority has higher priority than walk-in
- One walk-in token is moved to WAITLIST
- Paid patient token is marked ACTIVE

## Step 4: Emergency Case
Emergency patient preempted a lower-priority token.

System behavior:
- Emergency has the highest priority
- Lowest-priority ACTIVE token is preempted
- Emergency token is marked ACTIVE
- Preempted token is moved to WAITLIST


## Step 5: Doctor Delay
Doctor D1 delayed → capacity reduced → overflow handled.

System behavior:
- Effective capacity for D1’s 09:00–10:00 slot is reduced
- Active token count exceeds effective capacity
- Overflow tokens are identified
- Overflow patients are reallocated to:
  - Another cardiologist in the same slot, if capacity allows
  - Otherwise, the next available slot (10:00–11:00)
  - If no safe option exists, patients are waitlisted
  
No doctor is overloaded.

---

## Step 6: Doctor Absent
Doctor D1 marked absent → all patients reallocated to
other cardiologists or next slot.

## Result
No slot exceeded capacity.
No patient was lost.
Emergency and paid priorities respected.
