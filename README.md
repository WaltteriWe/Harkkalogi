# Harkkalogi – Internship Reporting Prototype

A prototype that aims to make Metropolia's internship (harjoittelu) reporting process clearer and easier to follow. Built as a course project, based on user stories and usability testing of the current reporting system.

> ⚠️ **Prototype.** Not production ready.

## Features

**Student**
- Internship overview with step-by-step progress
- Internship plan, report and guidance evaluation
- Drafts saved to the server automatically
- Submissions view and messages
- Study type: daytime or multiform

**Teacher**
- Report review queue with approve / needs changes decisions
- Student list with search and filtering
- Marking credits as recorded in OMA
- Messages

**Admin**
- Overview, users, programmes and settings screens (not finalized)

### Internship workflow

`Plan draft → Plan submitted → In progress → Report ready → Report submitted → Evaluation pending → Completed`

## Current state

| Area | Status |
| --- | --- |
| Teacher review of internship plans | Missing from the teacher UI. The API already accepts approval decisions on plans. |
| Admin pages | Not finalized; parts use hardcoded or browser-stored sample data |
| School account login | Not implemented (no access to the school login system) |
| Edge case handling | Partial |
| Visual polish | Missing on some parts |
| Hosting | Not defined here |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Backend | Node.js 22, Express 4, TypeScript, Zod |
| Database | PostgreSQL 16, Prisma 7 |
| Auth | JWT, Argon2 password hashing, role-based access |
| Testing | Node test runner (via tsx), Playwright |
| Containers | Docker Compose |

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>Student / Teacher / Admin]
    F[Frontend<br/>Next.js :3000]
    B[Backend<br/>Express REST API :4000]
    D[(PostgreSQL :5432)]
    S[Prisma Studio :5555<br/>development only]

    U -->|pages| F
    U -->|JSON + Bearer token| B
    B -->|Prisma| D
    S --> D
```

- The frontend route guard (`frontend/src/proxy.ts`) verifies the JWT cookie and limits pages by role.
- The API authenticates each protected request with the Bearer token.

## Data flow

```mermaid
sequenceDiagram
    actor S as Student
    participant F as Frontend
    participant A as API
    participant D as Database
    actor T as Teacher

    S->>F: Log in
    F->>A: POST /api/auth/login
    A->>D: Check user and password hash
    A-->>F: JWT
    S->>F: Edit plan or report
    F->>A: Auto-save draft (after 2 s pause)
    A->>D: Store draft
    S->>F: Submit report
    F->>A: Create or update report
    T->>F: Open review queue
    F->>A: GET /api/reports
    T->>F: Approve or request changes
    F->>A: POST /api/reports/:id/reviews
    A->>D: Store review and update status
```

## Database

Defined in `backend/prisma/schema.prisma`.

```mermaid
erDiagram
    User ||--o{ Internship : "student of"
    User |o--o{ Internship : supervises
    User ||--o{ Plan : writes
    User ||--o{ Review : gives
    User ||--o{ Message : sends
    User |o--o{ Message : receives
    Internship |o--o| Plan : has
    Internship ||--o{ Report : has
    Internship ||--o| GuidanceEvaluation : has
    Internship |o--o{ Message : "context for"
    Report ||--o{ Review : receives
    Message |o--o{ Message : replies
    Message ||--o{ MessageAttachment : includes
```

`GuidanceEvaluation` also stores a `studentId`, without a database relation to `User`.

## API

Base URL: `http://localhost:4000/api`. Endpoints other than login and logout require `Authorization: Bearer <token>`, except the development-only demo reset.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/auth/login` | Log in |
| GET | `/auth/me` | Current user |
| POST | `/auth/logout` | Log out |
| GET | `/users` | List users (teacher, admin) |
| GET | `/users/:id` | Get a user |
| GET | `/internships` | List internships |
| POST | `/internships` | Create second internship (student) |
| GET | `/internships/:id` | Get an internship |
| PATCH | `/internships/:id/credits` | Mark credits in OMA (teacher, admin) |
| GET, POST | `/internships/:id/guidance-evaluation` | Read or save guidance evaluation |
| GET | `/plans/my-plan` | Get own plan |
| POST | `/plans` | Save a plan |
| PUT, PATCH | `/plans/my-plan` | Save own plan |
| GET, PATCH | `/plans/:id` | Read or update a plan |
| GET, POST | `/reports` | List or create reports |
| GET, PATCH, DELETE | `/reports/:id` | Read, update or delete a report |
| POST | `/reports/:id/reviews` | Review a report (teacher, admin) |
| GET | `/messages/inbox` | Inbox |
| GET | `/messages/recipients` | Available recipients |
| POST | `/messages` | Send a message |
| GET | `/messages/thread/:id` | Read a thread |
| POST | `/messages/thread/:id/reply` | Reply |
| PATCH | `/messages/thread/:id/read` | Mark as read |
| POST | `/demo/reset` | Reset demo student (not available in production) |

Health check: `GET http://localhost:4000/health`

## Getting started

Requires Docker with Docker Compose.

```bash
git clone https://github.com/WaltteriWe/Harkkalogi.git
cd Harkkalogi
docker compose up
```

- Web app: http://localhost:3000
- API: http://localhost:4000/api
- Prisma Studio: http://localhost:5555

Migrations and seed data are applied on startup. Stop with `docker compose down`.

### Test accounts (local development only)

Password for all: `password123`

| Role | Email |
| --- | --- |
| Student | `aino.korhonen@metropolia.fi` |
| Teacher | `mikko.laine@metropolia.fi` |
| Admin | `admin@metropolia.fi` |

### Configuration

The compose files have development defaults. To override them, create a `.env` in the repository root using the variables in `backend/.env.example`. For the frontend outside Docker, see `frontend/.env.example`.

### Production build

```bash
docker compose -f docker-compose.prod.yml up --build -d
```

Set your own `JWT_SECRET` (at least 32 characters) and database password first; the backend refuses to start in production with the default secret. The startup script also runs the seed, so remove or change the test accounts before any real use.

### Database commands

```bash
docker compose exec backend npm run studio
docker compose exec backend npm run seed
```

## Testing

```bash
# Backend (some tests need a running database)
cd backend && npm install && npm run generate && npm test

# Frontend unit tests
cd frontend && npm install && npm test

# Frontend end-to-end (needs the backend running)
cd frontend && npm run test:e2e
```

## Project structure

```
backend/
  prisma/        schema, migrations, seed
  src/modules/   auth, users, internships, plans, reports, messages, demo
frontend/
  src/app/       pages by role
  src/components, context, hooks, lib
  e2e/           Playwright tests
docs/designs/    design documents (see SITEMAP.md)
```
