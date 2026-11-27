# LCH-BACKEND — Lakshya Corporate Hub Platform API

Production-grade REST API for **Lakshya Corporate Hub (LCH)** built with Node.js, Express, MongoDB/Mongoose, Zod, and JWT authentication.

## 1. Architecture & Directory Structure

```text
src/
├── config/          # Zod-validated env, MongoDB, ImageKit & Resend SDK clients, CORS allow-list, Pino logger
├── constants/       # RBAC roles, domain status enums, LCH disclaimers & default exclusions
├── controllers/     # Thin HTTP handlers delegating to services/models
├── jobs/            # node-cron interview reminder scheduler (24h & 1h windows)
├── middlewares/     # Auth/RBAC, CSRF origin check, Zod validation, NoSQL sanitize, rate limiters, Multer memory buffer + magic-byte upload guard, centralized error handler
├── models/          # Mongoose schemas (incl. OtpToken TTL model, MediaAsset & ImageKit fileAsset subdocument)
├── routes/          # Modular Express v1 routes (/api/v1/*)
├── seeds/           # Idempotent Admin, 4 LCH service verticals, and pre-launch SiteSetting seeder
├── services/        # Auth, Resend email service, 5m OTP service, ImageKit service, audit/notifications, IDOR scoping, PDF generation
├── templates/       # Responsive HTML + plain-text transactional & OTP email templates
├── utils/           # ApiError, asyncHandler, JWT/SHA-256 token helpers, safe pagination, CSV/HTML/NoSQL sanitizers, atomic code generator
├── validators/      # Strict Zod schemas for every request body/params/query
├── app.js           # Hardened Express application factory
└── server.js        # Process bootstrap & graceful SIGINT/SIGTERM shutdown
tests/               # Jest + Supertest integration & security tests
```

## 2. Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Set strong 64+ character random secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (must be distinct), and configure required Admin credentials (`ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
3. Configure `MONGO_URI`, `CORS_ORIGINS` (exact origin allow-list, no `*` in production), ImageKit credentials (`IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`), and Resend email configuration (`RESEND_API_KEY` or `RESEND_KEY`, and `EMAIL_FROM`).
4. Seed initial Admin user, 4 service verticals, and pre-launch site settings (note: server startup also automatically hashes and initializes `ADMIN_*` if not present):
   ```bash
   npm run seed
   ```

## 3. Running Locally & In Production

- Development: `npm run dev`
- Production: `NODE_ENV=production npm start`
- Lint: `npm run lint`
- Automated test suite: `npm test`

## 4. API Endpoint Groups (`/api/v1`)

| Prefix | Purpose | Access |
| --- | --- | --- |
| `GET /health` & `GET /api/v1/health` | Liveness & MongoDB readiness | Public |
| `/api/v1/public/*` | Overview, published website content, industries, active services, inquiry submission, `sitemap.xml`, `robots.txt` | Public (rate-limited) |
| `/api/v1/auth/*` | Public user/client signup, email verification, resend verification, login, refresh-token rotation, logout, invite onboarding, password reset | Public / Auth |
| `/api/v1/users/*` | Authenticated user/client self-service profile editing, ImageKit avatar management, and own inquiries | Authenticated |
| `/api/v1/uploads/*` | Centralized ImageKit media uploads, auth signatures, asset metadata, and reference-safe deletion | Authenticated |
| `/api/v1/admin/*` | Dedicated Admin auth (`/admin/auth/*`), dashboard KPIs, user lifecycle management, `SiteSetting`, dynamic CMS content, notifications, and audit logs | Admin |
| `/api/v1/services/*` | Service catalogue CRUD & capability-gating toggle | Internal / Admin |
| `/api/v1/inquiries/*` | Lead pipeline, notes, conversion to Client | Admin / Delivery Lead |
| `/api/v1/clients/*` | Client organisations (IDOR-scoped for client users) | Internal / Client |
| `/api/v1/proposals/*` | Versioned proposals, auto disclaimers/exclusions, approval -> Project creation, PDF export | Internal / Client |
| `/api/v1/projects/*` | Projects, verified specialist team assignment, milestones, client-visible updates, handover & feedback | Role-scoped |
| `/api/v1/tasks/*` | Granular project task tracking | Staff |
| `/api/v1/tickets/*` | Support tickets & internal vs client-visible replies | Admin / Lead / Client |
| `/api/v1/specialists/*` | Specialist registry & evaluation/verification workflow | Admin / Lead / Self |
| `/api/v1/recruitment/*` | Job requisitions, DPDP-consent candidates, secure resume upload/download, pipeline, interviews | Admin / Recruiter / Client (shortlisted) |
| `/api/v1/invoices/*` | Server-calculated milestone invoices & PDF export | Admin / Client |
| `/api/v1/reports/*` | Pipeline summary aggregations & formula-safe CSV export | Internal |
| `/api/v1/notifications/*` | In-app notifications | Authenticated |

See [API_DOCUMENTATION.md](API_DOCUMENTATION.md) for full request/response schemas.

## 5. Security Controls Implemented

- **Authentication & Session Management**: Short-lived JWT access tokens (15m) + rotating 7-day `httpOnly`/`SameSite` refresh cookies stored as SHA-256 hashes; reuse detection revokes the entire session.
- **Brute-Force & Rate Limiting**: Per-IP rate limiting on `/api/v1`, strict limits on `/auth/*` and `/public/inquiries`, plus 5-attempt account lockout (15 minutes).
- **RBAC & IDOR/BOLA Protection**: Route-level role checks plus object-level `clientId` / team / `sharedWithClient` / `visibleToClient` / `internal` reply enforcement.
- **Input & Injection Defense**: Strict Zod schemas stripping unknown keys, recursive NoSQL `$`/`.` operator and prototype-pollution stripping, HTML tag stripping, and CSV formula-injection escaping.
- **File Upload Hardening (ImageKit)**: Memory-buffered Multer uploads with MIME allow-list, magic-byte file signature verification (JPEG/PNG/WebP/GIF/PDF/DOCX), sanitized UUID filenames, upload rate limiting, transactional DB-rollback cleanup, private ImageKit files with signed URLs for resumes & project files, and shared-reference delete protection.
- **Transport & Headers**: Helmet CSP/HSTS/Referrer-Policy, strict CORS allow-list, CSRF origin/referer verification on cookie endpoints, redacted Pino logs, and safe production error masking.

## 6. Production Deployment, Backups & Maintenance

1. **TLS / Reverse Proxy**: Terminate HTTPS at Nginx, Cloudflare, or your cloud load balancer and forward `X-Forwarded-For` / `X-Forwarded-Proto` with `TRUST_PROXY=1`, `COOKIE_SECURE=true`, and `NODE_ENV=production`.
2. **Database (MongoDB Atlas or Replica Set)**:
   - Use a 3-node replica set so proposal-approval transactions (`Proposal` + `Project` + `Inquiry`) run atomically.
   - Enable automated daily snapshots + point-in-time recovery (PITR) or schedule encrypted `mongodump --oplog` backups to off-site object storage (S3/GCS) with a tested monthly restore drill.
   - Run `autoIndex: false` in production and build indexes during deployment windows.
3. **Monitoring & Logging**: Ship Pino JSON logs to your log aggregator (Datadog, CloudWatch, Loki) and monitor `/api/v1/health` every 30s.
4. **Maintenance**:
   - Rotate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` periodically and immediately on suspected compromise.
   - Run `npm audit --omit=dev` in CI before each release.
   - Update `SiteSetting` via `PATCH /api/v1/admin/settings` once official phone, email, office address, and canonical domain are finalised.


```
LCH-BACKEND
├─ API_DOCUMENTATION.md
├─ eslint.config.mjs
├─ package-lock.json
├─ package.json
├─ README.md
└─ src
   ├─ app.js
   ├─ config
   │  ├─ cors.js
   │  ├─ db.js
   │  ├─ env.js
   │  ├─ imagekit.js
   │  ├─ logger.js
   │  └─ resend.js
   ├─ constants
   │  ├─ roles.js
   │  └─ statuses.js
   ├─ controllers
   │  ├─ admin.controller.js
   │  ├─ auth.controller.js
   │  ├─ client.controller.js
   │  ├─ inquiry.controller.js
   │  ├─ invoice.controller.js
   │  ├─ notification.controller.js
   │  ├─ operations.controller.js
   │  ├─ project.controller.js
   │  ├─ proposal.controller.js
   │  ├─ public.controller.js
   │  ├─ recruitment.controller.js
   │  ├─ report.controller.js
   │  ├─ service.controller.js
   │  ├─ specialist.controller.js
   │  ├─ task.controller.js
   │  ├─ ticket.controller.js
   │  ├─ upload.controller.js
   │  └─ user.controller.js
   ├─ jobs
   │  └─ reminders.job.js
   ├─ middlewares
   │  ├─ auth.middleware.js
   │  ├─ error.middleware.js
   │  ├─ rateLimiter.middleware.js
   │  ├─ sanitize.middleware.js
   │  ├─ upload.middleware.js
   │  └─ validate.middleware.js
   ├─ models
   │  ├─ ActivityLog.js
   │  ├─ Application.js
   │  ├─ Candidate.js
   │  ├─ Client.js
   │  ├─ common
   │  │  └─ fileAsset.schema.js
   │  ├─ ContentCalendarItem.js
   │  ├─ Counter.js
   │  ├─ Inquiry.js
   │  ├─ Interview.js
   │  ├─ Invoice.js
   │  ├─ JobRequisition.js
   │  ├─ MediaAsset.js
   │  ├─ Notification.js
   │  ├─ OpsSummary.js
   │  ├─ OtpToken.js
   │  ├─ Project.js
   │  ├─ Proposal.js
   │  ├─ Service.js
   │  ├─ SiteSetting.js
   │  ├─ Specialist.js
   │  ├─ Task.js
   │  ├─ Ticket.js
   │  └─ User.js
   ├─ routes
   │  ├─ admin.routes.js
   │  ├─ auth.routes.js
   │  ├─ client.routes.js
   │  ├─ index.js
   │  ├─ inquiry.routes.js
   │  ├─ invoice.routes.js
   │  ├─ notification.routes.js
   │  ├─ project.routes.js
   │  ├─ proposal.routes.js
   │  ├─ public.routes.js
   │  ├─ recruitment.routes.js
   │  ├─ report.routes.js
   │  ├─ service.routes.js
   │  ├─ specialist.routes.js
   │  ├─ task.routes.js
   │  ├─ ticket.routes.js
   │  ├─ upload.routes.js
   │  └─ user.routes.js
   ├─ seeds
   │  └─ seedAll.js
   ├─ server.js
   ├─ services
   │  ├─ audit.service.js
   │  ├─ auth.service.js
   │  ├─ email.service.js
   │  ├─ imagekit.service.js
   │  ├─ otp.service.js
   │  ├─ pdf.service.js
   │  └─ scope.service.js
   ├─ templates
   │  └─ emails
   │     ├─ layout.js
   │     ├─ notification.template.js
   │     ├─ otp.template.js
   │     ├─ password-reset.template.js
   │     └─ welcome.template.js
   ├─ utils
   │  ├─ ApiError.js
   │  ├─ apiResponse.js
   │  ├─ asyncHandler.js
   │  ├─ cache.js
   │  ├─ codeGenerator.js
   │  ├─ pagination.js
   │  ├─ sanitize.js
   │  └─ tokens.js
   └─ validators
      ├─ admin.validator.js
      ├─ auth.validator.js
      ├─ common.validator.js
      ├─ crm.validator.js
      ├─ delivery.validator.js
      ├─ public.validator.js
      ├─ recruitment.validator.js
      └─ user.validator.js

```