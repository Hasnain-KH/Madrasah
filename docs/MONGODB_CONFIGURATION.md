# MongoDB Configuration Guide

## Connection configuration
The API and seed script connect to MongoDB using `MONGO_URI` from `server/.env` (loaded by `server/src/config/env.js`). That file is anchored to `server/.env` regardless of the current working directory, and shell/CI values take precedence over the file. In production, a missing/placeholder `MONGO_URI` causes a fast startup failure.

- **Env var**: `MONGO_URI` (replace the placeholder in `server/.env.example` with your real Atlas URI)
- **Default**: local fallback in `server/src/config/env.js` for non-production only
- **Connection code**: `server/src/config/db.js`
  - `mongoose.set('strictQuery', true)`
  - `mongoose.connect(uri, { maxPoolSize: 20, minPoolSize: 2, serverSelectionTimeoutMS: 10000 })`
- **Database name**: determined by the URI path (default example uses database `madrasa`)

## Local MongoDB (example)
1. Install and start MongoDB locally (Community Server/service or Docker).
2. Set in `server/.env`:
   ```env
   MONGO_URI=mongodb://127.0.0.1:27017/madrasa
   ```
3. Verify connectivity:
   ```bash
   npm run seed
   npm run dev:server
   # then check
   # GET http://localhost:5000/api/health
   ```

## MongoDB Atlas / hosted MongoDB (example)
1. Create a cluster/database user and allow network access from your app environment.
2. Copy the SRV/standard connection string and set credentials/database name:
   ```env
   MONGO_URI=mongodb+srv://<username>:<password>@<cluster-host>/madrasa?retryWrites=true&w=majority
   ```
3. Ensure TLS/network/firewall rules permit the server to reach Atlas.
4. Run `npm run seed` (optional) and start the API.

## Indexes and collections
Mongoose schemas define indexes for integrity and query patterns, including:
- **Users**: unique `email`, `role` index
- **Students**: unique `admissionNumber`, search/status/assignment indexes
- **Attendance**: unique `{ student, date }` (partial), date/class/teacher indexes
- **StudentDailyReport**: unique `{ student, date, subject }` (partial), status/teacher indexes
- **Permission**: status/requestedBy/student/date indexes
- **ParaCompletion**: unique `{ student, paraNumber }`
- **ParaTest**: completion/attempt and student/examiner/status indexes
- **Class**: unique `{ name, academicYear }` for active classes (partial), teacher/category indexes
- **StudentGuardian**: unique `{ student, parent }`
- **AuditLog / Notifications**: actor/action/resource and recipient/read/type/time indexes

Indexes are created/synchronized by Mongoose based on schema definitions and MongoDB behavior when models are used; in fresh environments, allow time for index builds on first connections/writes as applicable.

## Seed data
`server/src/scripts/seed.js`:
- Connects using configured env (`connectDB`)
- Ensures seed users/profiles (admin, teacher, examiner, parent), classes, students, guardian links
- Is idempotent: reactivates demo guardian links and keeps demo class teachers assigned on re-runs; safe to re-run for the baseline demo state
- Logs seeded account emails and student admission numbers only; it never logs passwords, JWT secrets, or connection strings

Run:
```bash
npm run seed
```

## Tests vs real database
- `npm test` runs with `NODE_ENV=test` and uses **`mongodb-memory-server`** (ephemeral in-memory MongoDB). `server/tests/globalSetup.js` sets/uses `MONGOMS_URI`, not `MONGO_URI`; no external MongoDB is required for the automated test suites. Jest config lives in `server/package.json`.
- `npm run dev:server`, `npm start`, and `npm run seed` use the configured `MONGO_URI` (real MongoDB).
- **Live MongoDB integration is not verified in this audit environment**; validate your target `MONGO_URI` by running seed/start and exercising workflows in your deployment environment.

## Operational recommendations
- Use separate databases/URIs per environment (dev/test/stage/prod).
- Back up production data regularly (MongoDB dump/snapshots/Atlas backups).
- Apply least-privilege DB credentials.
- Monitor connection limits and tune pool settings in code if needed for your workload.
- Keep `JWT_SECRET` and DB credentials out of source control.
