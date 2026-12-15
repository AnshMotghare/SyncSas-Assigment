# Sprout
## Interview and Project Explanation Guide

**Repository:** https://github.com/AnshMotghare/SyncSas-Assigment
**Live application:** https://sprout-ai-task-manager.onrender.com

> Review this guide before the interview. The candidate should explain the implementation in their own words and disclose AI assistance or other external tools as required by the assignment.

## 1. Project Overview

Sprout is an AI-powered task manager for individuals and small teams. It combines personal task tracking with shared project workspaces.

The main problem it solves is scattered task coordination. A user can keep personal work in one place, create collaborative projects, invite teammates, assign work, discuss tasks, and use AI to turn rough ideas into useful descriptions or checklist steps.

The application is a real full-stack product, not only a static interface. It has authentication, persistent MongoDB data, protected API routes, email invitations, AI provider calls, validation, error handling, and a production deployment.

## 2. Main Features

- User registration, login, current-session lookup, and logout.
- Personal task creation, editing, deletion, filtering, priorities, due dates, and checklist steps.
- Dashboard statistics for the signed-in user.
- Shared projects with project members and administrator/member roles.
- Project task assignment and membership-based access control.
- Project invitations by email, resend, revoke, expiry, and acceptance.
- Project discussions with posts and replies.
- AI-generated task descriptions.
- AI-generated task breakdowns into checklist steps.
- Responsive React interface for desktop and mobile layouts.
- Production deployment with the frontend and API served from one origin.

## 3. High-Level Architecture

```text
Browser
  React 19 + React Router + Tailwind CSS
        |
        | credentialed fetch requests and CSRF header
        v
Express 5 API
  security middleware -> routes -> services -> Mongoose models
        |                         |
        v                         v
  MongoDB                    AI and mail providers
```

The `frontend/` directory contains the React single-page application. The `server/` directory contains the Express API, security middleware, route handlers, service logic, and Mongoose models.

In production, Vite builds the frontend into `frontend/dist`. Express serves those static files and falls back to `index.html` for browser routes. The API remains under `/api`, so the browser, cookies, and API share one origin.

This same-origin choice reduces cookie and CORS problems in production and means the browser does not need provider credentials.

## 4. Frontend Decisions

The frontend uses React 19, React Router, Tailwind CSS, and Vite. It is intentionally a single-page application because task and project workflows benefit from changing views without full page reloads.

The API client centralizes requests. It sends cookies with requests and obtains a CSRF token when needed. Components handle loading, success, empty, and error states instead of assuming every request succeeds.

The UI is organized around real user workflows:

1. Authenticate or create an account.
2. View personal work on the dashboard.
3. Create or update a task.
4. Ask AI for a description or task breakdown when useful.
5. Create a project and invite members.
6. Assign project work and discuss progress.

The frontend does not contain secrets. `VITE_API_URL` is the only frontend environment variable and is safe to expose because it is only a URL.

## 5. Backend Decisions

Express 5 provides the HTTP layer. The server separates concerns into:

- Routes for HTTP endpoints and request flow.
- Middleware for origin checks, CSRF, authentication, rate limits, headers, and errors.
- Services for AI and email provider calls.
- Mongoose models for MongoDB schemas and validation.

The API uses JSON responses with a consistent success/error shape. Unexpected errors are converted into safe server responses rather than exposing stack traces or provider diagnostics.

The server validates input at the trust boundary. It normalizes email addresses, validates names and passwords, limits request bodies, and uses Mongoose validation as a second protection layer.

## 6. Data Model

### User

- Name.
- Unique normalized email.
- Bcrypt password hash.
- Session version used to invalidate old tokens after logout.

### Task

- Owner and optional assignee.
- Optional project reference.
- Title and description.
- Status, priority, category, and due date.
- Embedded checklist steps.

### Project

- Name, description, and category.
- Embedded members with user references and roles.
- Embedded invitations containing email, role, inviter, nonce, expiry, acceptance, and delivery state.

### Discussion

- Project and author references.
- Post title and body.
- Embedded replies with authors and timestamps.

Embedding project members, invitations, and replies keeps the common project reads simple. Referencing users and projects avoids duplicating their primary data.

## 7. Authentication and Security

Authentication uses JWT sessions in secure HttpOnly cookies. The browser cannot read an HttpOnly session cookie through JavaScript, which reduces exposure to client-side token theft.

Passwords are hashed with bcrypt. Passwords are never stored or included in logs, welcome emails, AI requests, or API responses.

The main protections are:

- Exact configured-origin checks.
- Credentialed CORS limited to the configured origin.
- CSRF token binding for authenticated writes.
- HttpOnly, Secure, SameSite cookie settings in production.
- Session version increments on logout to invalidate the previous token.
- Rate limits for authentication, AI, and invitation operations.
- Helmet security headers.
- Bounded JSON request bodies.
- Input validation and safe error responses.
- User-scoped task queries.
- Project membership and role checks.
- Author checks for discussion editing and deletion.

An important design point is that authentication and authorization are different. Authentication identifies the user. Authorization checks whether that user owns a task, belongs to a project, is an administrator, or authored a discussion item.

## 8. AI Integration

The browser calls the server's AI endpoints. The server calls OpenRouter first, using the configured model, and can use Gemini or deterministic mock behavior when configured according to the environment.

The API sends only the task information required for the requested result. Provider keys remain on the server. Returned content is validated before it is sent to the frontend, especially for checklist breakdowns where the response must have usable step data.

Provider failures return a controlled error such as `502`; raw provider responses and credentials are not exposed. AI is an assistant, not the source of truth. The user can review and edit generated content before saving it.

## 9. Email and Invitation Flow

Project invitations use Gmail SMTP when configured and can fall back to Resend. The server creates an expiring invitation containing a random nonce. The link contains an HMAC-SHA256 value derived from the project, invitation, nonce, and server secret.

When the recipient accepts:

1. The token format and signature are validated.
2. The invitation is checked for expiry and prior acceptance.
3. The authenticated email must match the invited email.
4. A conditional database update consumes the exact invitation generation.
5. The user is added to the project.

Direct self-registration now sends a separate branded welcome email after the account is created. The email contains the user's name and the application URL, but never the password. If email delivery fails, registration still succeeds because the account is already valid and the provider error is contained on the server.

## 10. Important API Groups

- `GET /api/health`: readiness check.
- `GET /api/auth/csrf-token`: CSRF bootstrap.
- `POST /api/auth/register`: create an account and start a session.
- `POST /api/auth/login`: authenticate and start a session.
- `POST /api/auth/logout`: invalidate the current session.
- `GET, POST /api/tasks`: list or create personal tasks.
- `PATCH, DELETE /api/tasks/:id`: update or delete an owned task.
- `GET, POST /api/projects`: list or create projects.
- `POST /api/projects/:id/members`: invite a member.
- `POST /api/invitations/accept`: accept a valid invitation.
- `GET, POST /api/projects/:id/discussions`: list or create discussion posts.
- `POST /api/ai/description`: request an AI task description.
- `POST /api/ai/breakdown`: request AI checklist steps.

## 11. Testing Approach

The server uses Node's built-in test runner. Tests cover foundation/security behavior, authentication, AI request validation, invitation mail behavior, project access, tasks, and discussions.

Important test cases include:

- Invalid origins and CSRF tokens are rejected.
- Invalid credentials receive safe errors.
- Email normalization and validation are enforced.
- Password hashes are stored instead of plaintext passwords.
- Login does equivalent credential work for missing users.
- Logout invalidates the old session.
- Welcome email content contains no password.
- Welcome email provider failure does not prevent registration.
- Invitation tokens expire and cannot be reused.
- Project access is scoped to membership and role.
- AI output is validated and provider failures do not leak diagnostics.

Focused server verification for this change:

```text
npm test -- --test-name-pattern "normalized registration|origin, CSRF|signup enforces"
14 passed, 1 skipped
```

The skipped test is an opt-in live AI integration test. It requires provider credentials and is not needed for the local authentication test.

## 12. Deployment

The application is deployed on Render as one Node web service. The service builds the frontend and starts Express. Express serves the generated frontend and API from the same process.

Production environment variables include:

- `MONGODB_URI`
- `CLIENT_ORIGIN`
- `JWT_SECRET`
- `NODE_ENV=production`
- AI provider credentials and model configuration
- Gmail SMTP credentials or Resend credentials

Secrets belong only in Render environment settings or local `.env` files. They must never be committed to GitHub, screenshots, PDFs, browser bundles, or emails.

## 13. Key Tradeoffs

### One origin instead of separate frontend hosting

This makes cookies and origin checks simpler. A future larger deployment could separate the services, but it would require more deliberate CORS and cookie configuration.

### Embedded project members and invitations

This keeps project reads straightforward for the current scale. A very large organization might move membership and invitations into separate collections.

### In-memory rate-limit counters

They are simple and appropriate for one Render process. Horizontal scaling would require a shared store such as Redis.

### AI provider fallback

Fallback behavior keeps local development usable. Production still reports provider failures clearly instead of silently replacing a failed configured provider with unexpected output.

### Email delivery during registration

The account is created before the welcome email is attempted. This prevents a temporary SMTP outage from blocking sign-up. A larger system could add a durable background job and delivery status tracking.

## 14. Interview Questions and Short Answers

### Why keep AI calls on the backend?

Provider keys must not be exposed in a browser bundle. The backend also gives one place for validation, rate limits, provider selection, and safe error handling.

### Why use HttpOnly cookies instead of localStorage tokens?

HttpOnly cookies are unavailable to JavaScript, reducing token theft through client-side scripts. CSRF protection and origin checks are added because cookies are sent automatically.

### How do you prevent one user from reading another user's tasks?

Task queries include the authenticated owner or authorized project membership in their database filters. Authorization is enforced on the server, not only by hiding UI controls.

### How does an invitation stay secure?

The link is signed with HMAC-SHA256, includes a random nonce, expires after 48 hours, becomes invalid when resent, and can only be accepted by the invited email address.

### What happens if the AI provider is down?

The server returns a controlled error and does not expose provider diagnostics. Local configuration can use Gemini or deterministic mock suggestions, while the user can still create tasks manually.

### Why does logout invalidate the JWT?

The token is stateless by itself. Incrementing the user's session version gives the server a small revocation mechanism: tokens with the old version stop authenticating.

### What would you improve next?

I would add durable background email jobs, a shared rate-limit store for multiple instances, stronger observability, broader browser end-to-end tests, and pagination for larger projects.

### What did you personally learn?

The main lesson is that a functional product needs more than UI screens. Authentication boundaries, ownership checks, provider failures, email delivery, deployment cookies, and testable error behavior all need to be designed together.

## 15. Candidate Checklist

- Confirm every feature in this guide exists in the submitted code.
- Replace the organization URL placeholder in `README.md`.
- Review the assignment's independent-implementation and AI-disclosure requirements.
- Never claim that a skipped live integration test passed.
- Be ready to explain one request from browser to route, service, database, and response.
- Be ready to explain why secrets stay server-side.
- Test the live login, task creation, AI, invitation, and welcome-email flows with disposable accounts.
