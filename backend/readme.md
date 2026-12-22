# OPD Token Allocation Engine

## Overview
A backend system to manage OPD token allocation for hospitals with  
priority-based scheduling, dynamic capacity, and real-world handling  
of delays, absences, and emergencies.

## Tech Stack
- Node.js  
- Express.js  
- PostgreSQL  
- REST APIs  

## API Design

### Create Token
POST /tokens

### Slot Status
GET /slots/:slotId/status

### Doctor Status Update
POST /doctor/status

## Data Schema
- doctors  
- slots (dynamic capacity)  
- tokens  
- Doctor availability is stored on each slot.

## Prioritization Logic
Emergency > Paid > Follow-up > Online > Walk-in  

Lower numeric priority always overrides higher ones.

## Edge Cases Handled
- Slot full → priority-based preemption  
- Doctor delayed → dynamic capacity reduction  
- Doctor absent → patient reallocation  
- No available doctor → patient is waitlisted  

## Failure Handling
- Transactional database operations  
- Row-level locking for concurrency safety  
- No overbooking guaranteed  
- Safe rollback on failure  

## Run locally with Postman

Use Node.js 22.9+ and PostgreSQL. From the project directory, create a **fresh** local database for the simulation. These scripts are for initial setup only.

```sh
npm ci
createdb -U postgres opd_demo
psql -U postgres -d opd_demo -v ON_ERROR_STOP=1 -f sql/schema.sql -f sql/seed.sql
```

Create a local `.env` file with your own PostgreSQL credentials. URL-encode special characters in the password.

```
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/opd_demo
PORT=3000
```

Run `npm start`. Alternatively set DB_USER, DB_PASSWORD, DB_NAME and optionally DB_HOST and DB_PORT in place of DATABASE_URL.

Import [OPD.postman_collection.json](OPD.postman_collection.json) into Postman and run the seven requests in order. On fresh seed data, the emergency patient takes the only remaining seat and the online patient is waitlisted. After marking D1 absent, D2-09 should have one active patient. Requests change the database, so repeating the simulation requires a fresh demo database.

Valid booking sources are EMERGENCY, PAID, FOLLOW_UP, ONLINE and WALK_IN. Doctor statuses are AVAILABLE, DELAYED and ABSENT. Every 15 minutes of delay removes one seat. Restoring capacity does not automatically promote waitlisted patients.

## Tests

Run `npm test`. To include HTTP and concurrency tests, set TEST_DATABASE_URL to a separate PostgreSQL test URL in your shell first. The suite creates and removes its own temporary schema.
