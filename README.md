# MediQueue

A full-stack outpatient queue demo based on [SumitSingh003/opd-token-allocation-engine](https://github.com/SumitSingh003/opd-token-allocation-engine/tree/11b8b4e). React, TypeScript, Tailwind, Express, Socket.IO and PostgreSQL run behind one origin. The root server uses the allocation services in backend/. The original Postman routes under backend/ are for isolated local tests only. Never expose that standalone development server.

## Run locally

Use Node 24 and a **new, empty PostgreSQL database**. From the repository root, run `npm ci`. Create a local .env file with the following keys. Replace the placeholders and URL-encode credentials in the database URL.

```dotenv
DATABASE_URL=postgresql://user:password@localhost:5432/mediqueue
JWT_SECRET=replace-with-a-long-random-secret
ADMIN_EMAIL=admin@example.test
ADMIN_PASSWORD=choose-a-unique-password
DEMO=true
PORT=3000
```

Generate a JWT secret with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Choose a unique admin password of 12–72 bytes.

```sh
npm run setup
npm run build
npm start
```

Open http://localhost:3000. Setup initializes a fresh database only once. Changing environment variables later does not reset existing logins. With DEMO=true, synthetic staff and patients share the initial password for local testing only. Use d1@example.test and p0@example.test in separate tabs alongside the admin account. Seeded sessions start relative to setup time. Create more sessions from the admin dashboard as needed.

## Try the workflow

1. As admin, add a doctor with a department and create a session with capacity one.
2. Register a patient in a second tab, find the doctor and book the session.
3. As admin, register an emergency walk-in for the same session. The original patient should see a waitlist notification. Cancel the walk-in to restore the patient.
4. Sign in as the doctor, call the next patient and complete the consultation. Try updating a different session to delayed or absent to test reassignment.

An hour is allowed per session and wait estimates assume ten minutes per person. Active patients take priority over the waitlist. The inherited policy ranks emergencies, paid bookings, follow-ups, online bookings and walk-ins in that order. This is a simulation, not a clinical triage policy. Notifications appear while the app is open. Departments are the specialization names on doctor accounts. Admins can set session capacity and add doctors. Walk-ins use a guest reference, not a login.

## Tests and deployment

Run `npm test` with TEST_DATABASE_URL or a development DATABASE_URL that allows temporary schema creation. The portal test uses an isolated schema and removes it afterward. For the original engine suite run `cd backend && npm ci && npm test` with TEST_DATABASE_URL set in the shell.

For a portfolio deployment, create a fresh PostgreSQL database (e.g. Neon) and select the repository in Render Blueprints. Supply its connection URL, admin email and a unique admin password. The blueprint generates a JWT secret, disables demo users and serves both the frontend and API on one web service. Keep a single instance for in-process Socket.IO notifications. Verify /health and sign in before adding sessions. Free services may sleep. No public deployment has been provisioned by this project.

**Use synthetic data only.** This demo lacks clinical audit logs, account recovery, patient consent controls and a security or compliance review. The dashboard reads the full schedule for a small clinic. JWTs expire in eight hours and sign-out clears this tab. Use separate databases for development and deployment.
