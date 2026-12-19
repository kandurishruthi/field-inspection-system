# Field Inspection Management System (Offline-first)

A local-first field inspection application with two roles (Manager and Staff), PostgreSQL as the central database, FastAPI APIs, React UI, Dexie/IndexedDB offline storage and automatic synchronization.

## Requirements

Install these once:
- Python 3.11 or newer
- Node.js 20 LTS or newer (includes npm)
- Docker Desktop **or** PostgreSQL 15+
- Git (optional)

> The application uses PostgreSQL only. It does not use SQLite.

## Quick start on Windows PowerShell

### 1. Start PostgreSQL using Docker

Open Docker Desktop, then from the project root:

```powershell
docker compose up -d db
```

Wait until the container is healthy:

```powershell
docker compose ps
```

If you already have PostgreSQL running locally on port 5432, you can skip Docker and edit `backend/.env` with your own PostgreSQL username, password and database.

### 2. Start the FastAPI backend

Open a PowerShell terminal:

```powershell
cd backend
Copy-Item .env.example .env
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload
```

If PowerShell blocks activation, run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

Backend: http://127.0.0.1:8000  
API docs: http://127.0.0.1:8000/docs

The first backend start creates the PostgreSQL tables and demo data.

### 3. Start the React frontend

Open a **second** PowerShell terminal from the project root:

```powershell
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite (normally http://localhost:5173).

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Manager | manager@example.com | Manager@123 |
| Staff | staff@example.com | Staff@123 |

Change these credentials before using the application outside a local demo.

## Offline demonstration

1. Sign in as Manager while online and create/assign inspection work.
2. Sign in as Staff and open the assigned inspection once while online. Assignments are cached locally.
3. In browser DevTools > Network, choose **Offline** (or disconnect Wi-Fi).
4. Open the cached task, complete the checklist and save. The app writes the inspection to IndexedDB and displays **Saved on this device · Waiting to sync**.
5. Restore the network. The sync engine retries automatically and sends queued changes to `POST /api/sync/push`.
6. The backend validates the staff member and assignment, deduplicates operation IDs and persists the inspection in PostgreSQL.
7. The UI marks the record as synced. Managers can review conflicts in the Manager dashboard.

For a reliable demo, keep the same browser profile and device when going offline. A browser cannot display tasks that were never downloaded to that device.

## Main features

- Manager: dashboard totals, completed/pending inspection counts, assignment progress, recent sync activity, searchable staff/site/assignment management, task assignment, report review and conflict resolution. Sites with assignments cannot be deleted, staff with open assignments cannot be deactivated, and assignment cancellation preserves its record.
- Staff: assigned/pending/completed/overdue dashboard counts, assigned work, offline inspection drafts/submissions, required yes/no checklist answers, notes, local photo attachment and sync status.
- Offline: Dexie.js/IndexedDB local database and PWA service worker caching; cached assignments, inspections and queued changes are scoped to the signed-in staff account.
- Sync: push/pull API, operation UUIDs for idempotency, automatic retries with exponential backoff, manual retry for failed changes, last server contact time and version conflict detection. Manager sessions never push staff outbox records.
- Security: JWT login, password hashing and server-side role/ownership checks.

## Important implementation notes

- PostgreSQL is the source of truth; IndexedDB is a device-side working copy/outbox.
- Photo files are stored locally while offline and uploaded as base64 with the queued operation. For production, replace this demo transport with authenticated multipart uploads or object storage and enforce file-size limits.
- Browser background sync support varies. This project syncs on app startup, `online` events, and periodic foreground checks. The app must be open (or reopened) for reliable synchronization across browsers.
- Conflict policy: a stale update is stored as a conflict for Manager review; it is not silently overwritten.
- This is a development-ready MVP, not a production security review. Use HTTPS, strong secrets, backups, rate limiting, secure cookie/token strategy, audit retention and hardened upload validation before deployment.

## Useful commands

Stop PostgreSQL:

```powershell
docker compose down
```

Stop and delete the local database volume (DELETES demo data):

```powershell
docker compose down -v
```
