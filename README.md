# Sprout — AI task manager

Sprout combines personal task tracking with shared projects. Teams can invite members, assign tasks, discuss work in threads, and use AI to draft task descriptions or break work into checklist steps.

- **Live app:** https://sprout-ai-task-manager.onrender.com
- **GitHub repository:** https://github.com/AnshMotghare/SyncSas-Assigment
- **SyncSaS Technologies GitHub organization:** **[PLACEHOLDER — candidate to insert the official URL; unavailable in this repository]**

## Run locally

Use **Node.js 26.x**, npm and a transaction-capable MongoDB deployment (Atlas or a local replica set). From the repository root, copy `server/.env.example` to `server/.env` and `frontend/.env.example` to `frontend/.env.development` if those files do not already exist. Set the database URI and JWT secret before starting.

```sh
# Terminal 1 — Express
cd server
npm ci
npm start
```

```sh
# Terminal 2 — Vite
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173 and check http://localhost:5000/api/health. Use `localhost` consistently: switching to `127.0.0.1` or letting Vite change ports can break cookies or origin checks. Local invitation links point to the recipient's own machine; use the deployed app for remote invitations.

## Environment and external services

Only `VITE_API_URL` belongs in the frontend. Vite exposes it to the browser at build time. Keep server credentials out of Git and client bundles.

| Variable | Purpose / setting |
| --- | --- |
| `VITE_API_URL` | Local: `http://localhost:5000/api`. Omit in production to use `/api`. |
| `PORT` | Express port, default `5000`; use Render's assigned port in production. |
| `MONGODB_URI` | MongoDB connection string for the application database. |
| `CLIENT_ORIGIN` | Exact browser origin, locally `http://localhost:5173`, without a trailing slash. |
| `NODE_ENV` | `development` locally; `production` on HTTPS. |
| `JWT_SECRET` | Required signing secret. Generate 32 random bytes encoded as hex. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Defaults to `z-ai/glm-5.3:free` with ordered fallbacks to `nvidia/nemotron-3.5-super-vl:free` and `openrouter/free`. Restart the server after editing the environment. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google Gemini fallback; example model `gemini-3.5-flash-lite`. |
| `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Gmail address, Google app password and optional sender for Nodemailer. |
| `RESEND_API_KEY`, `RESEND_FROM` | Optional Resend API credentials and sender. Verify a domain to send beyond the sandbox recipient. |

**AI selection:** OpenRouter takes priority. Sprout tries up to three free routes within a shared 55-second budget for model outages, upstream throttling and timeouts. Other explicit model choices are used individually except the retired Muse Ember free model, which uses the default chain. Without an OpenRouter key the server uses Gemini. Without either key, Mock AI returns deterministic suggestions. Account quotas still apply.

**Email:** Gmail SMTP takes priority. Resend is selected when SMTP is not configured or when SMTP fails. Without mail credentials, admins can copy invitation links. HMAC-SHA256 invitation tokens expire after 48 hours and require the invited email account. Resending invalidates the previous link. Direct self-registration also sends a welcome email when a provider is configured; delivery failure does not undo account creation. On Render, configure Resend if Gmail SMTP is blocked by the service tier.

## Architecture and decisions

`frontend/` is a React 19 single-page app with React Router, Tailwind CSS and Vite. Its API client sends cookies and handles CSRF tokens. `server/` uses Express 5 routes, middleware and services with Mongoose for MongoDB. Keeping AI and mail calls on the server protects provider credentials. In production, Express serves `frontend/dist` and falls back to the SPA for browser routes, keeping the UI and API on one origin.

## Screenshots

These sanitized screenshots show the working dashboard, task workflow, AI suggestions, projects, invitations, and discussions. Account details are blurred or redacted.

### Dashboard
![Sprout dashboard](docs/screenshots/01-dashboard.png)

### Task workflow
![New task modal](docs/screenshots/02-new-task.png)
![AI-generated description](docs/screenshots/03-ai-description.png)
![AI task breakdown](docs/screenshots/04-ai-steps.png)
![My Tasks](docs/screenshots/05-my-tasks.png)

### Projects
![Projects](docs/screenshots/06-projects.png)
![New project](docs/screenshots/07-new-project.png)
![Project creation](docs/screenshots/08-project-filled.png)
![Project tasks](docs/screenshots/09-project-tasks.png)

### Collaboration
![Members and invitations](docs/screenshots/10-members.png)
![Discussions](docs/screenshots/11-discussions.png)

### Database schema

| Model | Main fields and relationships |
| --- | --- |
| User | Name, unique normalized email, bcrypt password hash, session version. |
| Project | Name, description, category, embedded members (user and admin/member role) and invitations (email, role, inviter, nonce, expiry, acceptance and delivery state). |
| Task | Owner/assignee, optional project reference, title, description, status, priority, category, due date and embedded checklist steps. |
| Discussion | Project and author references, title, body and embedded replies with authors and timestamps. |

### Security and access

- JWT sessions use `HttpOnly` cookies; production adds `Secure`, `SameSite=None` and the `__Host-` prefix. Logout increments the user's session version to invalidate existing sessions.
- Credentialed CORS and origin checks use `CLIENT_ORIGIN`. Authenticated writes require that origin, cookies and an `X-CSRF-Token` header from `GET /api/auth/csrf-token`. Login and registration are exempt from the token requirement.
- Personal queries scope tasks to the signed-in owner and current project memberships. Project admins manage membership and assignments. Members can manage their own tasks; discussion edits and deletions require authorship.
- Helmet, input validation and rate limits protect authentication, AI and invitation flows. In-memory counters are per process; use a shared store before scaling horizontally.

## API routes

Prefix all paths with `/api`. Health, CSRF bootstrap, registration and login are public. The remaining routes require a session.

| Method | Path | Action |
| --- | --- | --- |
| GET | `/health` | Readiness (`200` or `503`) |
| GET | `/auth/csrf-token`, `/auth/me` | Get CSRF token or current user |
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | Manage account session |
| GET, POST | `/tasks` | List own tasks or create a personal task |
| GET | `/tasks/stats` | User-scoped statistics |
| GET, PATCH, DELETE | `/tasks/:id` | Read, update or delete a task |
| GET, POST | `/projects` | List joined projects or create one |
| GET | `/projects/:id` | Project details and roster |
| POST | `/projects/:id/members` | Invite by email |
| PATCH, DELETE | `/projects/:id/members/:userId` | Change role or remove member |
| POST | `/projects/:id/invitations/:inviteId/resend` | Renew and resend invitation |
| DELETE | `/projects/:id/invitations/:inviteId` | Revoke invitation |
| POST | `/invitations/accept` | Accept invitation token |
| GET, POST | `/projects/:id/tasks` | List or create project tasks |
| PATCH, DELETE | `/projects/:id/tasks/:taskId` | Update or delete project task |
| GET, POST | `/projects/:id/discussions` | List or start threads |
| PATCH, DELETE | `/projects/:id/discussions/:postId` | Edit or delete post |
| POST | `/projects/:id/discussions/:postId/replies` | Reply to post |
| PATCH, DELETE | `/projects/:id/discussions/:postId/replies/:replyId` | Edit or delete reply |
| POST | `/ai/description`, `/ai/breakdown` | Suggest description or steps from task text |

## Testing and results

| Directory | Command | Coverage |
| --- | --- | --- |
| `server/` | `npm test` | Foundation, authentication and AI tests |
| `server/` | `node --test` | All discovered tests, including task, project and discussion files |
| `frontend/` | `node --test` | Authentication, dashboard and projects |
| `frontend/` | `npm run build` | Vite production build |

Live checks are opt-in: set the relevant `LIVE_TASKS`, `LIVE_PROJECTS`, `LIVE_DISCUSSIONS` or `LIVE_AI` flag to `1` with test credentials. Use a disposable database. Focused verification completed during implementation includes: server foundation/auth `10 passed`, server AI `4 passed / 1 skipped`, server project `1 passed / 1 skipped`, frontend project `4 passed`, and successful Vite production builds. The skipped checks are opt-in live integrations; no full-suite result is claimed here.

## Deploy on Render

1. Connect the GitHub repository to a single Node web service on `main`, using the repository root and Node 26.x. Allow the service to connect to MongoDB.
2. Set the server variables above with `NODE_ENV=production` and `CLIENT_ORIGIN=https://sprout-ai-task-manager.onrender.com`. Leave `VITE_API_URL` unset.
3. Build: `npm ci --prefix server && npm ci --include=dev --prefix frontend && npm run build --prefix frontend`.
4. Start: `npm start --prefix server`. Set the health check to `/api/health`, then verify sign-in and task creation over HTTPS.

Render free services may sleep when idle, delaying the first request. Free-tier outbound SMTP restrictions can prevent Gmail delivery. Configure Resend without SMTP credentials or share the invitation link directly.

## Assignment deliverables

- [x] Source repository and deployed application links
- [x] Frontend, backend, database schema and API reference
- [x] Local setup, environment examples, security and integration notes
- [x] Deployment instructions and test commands
- [ ] Record verified test results and add the official organization URL
- [ ] Review and complete the confirmation below

## Independent-implementation confirmation — candidate review required

Check only if accurate and disclose assistance as required by the assignment:

- [ ] I confirm that I independently implemented this submission in accordance with the assignment rules and have disclosed all external code, tools, AI assistance and collaboration as required.

**Candidate:** __________ **Date:** __________ **Disclosures:** __________
