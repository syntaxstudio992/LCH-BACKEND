# LCH-BACKEND — Complete REST API Reference

**Service:** Lakshya Corporate Hub (`LCH`) Platform API  
**Base URL:** `http://localhost:5000` (API Prefix: `/api/v1`)  
**Content-Type:** `application/json` (except `multipart/form-data` for resume upload and binary/XML/text downloads)

---

## Global Conventions

### Authentication
- **User / Staff Access Token:** Pass in the HTTP header:
  ```http
  Authorization: Bearer <accessToken>
  ```
- **User / Staff Refresh Token:** Stored in an `httpOnly`, `SameSite` cookie (`lch_refresh_token`) scoped to `/api/v1/auth`.
- **Dedicated Admin Auth Cookie:** Stored in a separate `httpOnly`, `SameSite` cookie (`lch_admin_refresh_token`) scoped to `/api/v1/admin/auth`.
- **Roles:** `admin`, `delivery_lead`, `recruiter`, `specialist`, `client`, `user`.

### Standard Response Envelopes

**Success:**
```json
{
  "success": true,
  "message": "Success",
  "data": {},
  "meta": {
    "total": 42,
    "page": 1,
    "limit": 20,
    "totalPages": 3,
    "hasNext": true,
    "hasPrev": false
  }
}
```
*(The `meta` field is included on paginated list endpoints.)*

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [{ "path": "email", "message": "Invalid email" }]
  }
}
```

### Standard Pagination Query Parameters
Supported on list endpoints:
- `page` (integer >= 1, default `1`)
- `limit` (integer `1..100`, default `20`)
- `sort` (allow-listed field name, prefix with `-` for descending)
- `search` (optional safe text string, max 100 chars, where supported)

---

## 1. Health Checks

| Method | Path | Auth / Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Server liveness and MongoDB readiness (`200` healthy, `503` degraded) |
| `GET` | `/api/v1/health` | Public | Detailed API + database status, uptimeSeconds, and timestamp |

---

## 2. Public & SEO (`/api/v1/public`)

| Method | Path | Auth / Roles | Rate Limit / Rules | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/public/overview` | Public | Global API limiter | Returns LCH company profile, pre-launch contact state, 4-step delivery process, industry segments, active services, disclaimers, SEO metadata, and published `websiteContent` |
| `GET` | `/api/v1/public/content` | Public | Global API limiter | Returns published dynamic website content (`hero`, `about`, `socialLinks`, `faqs`, `testimonials`, `portfolio`) |
| `GET` | `/api/v1/public/industries` | Public | Global API limiter | Returns the 6 target client industry segments and Noida / Greater Noida / Greater Noida West market focus |
| `GET` | `/api/v1/public/services` | Public | Optional `?vertical=hr\|it\|digital_marketing\|ecommerce` | Lists active services (`isActive: true`) sorted by `displayOrder` |
| `GET` | `/api/v1/public/services/:slug` | Public | Active only | Fetches a single active service by slug (`404` if inactive or missing) |
| `POST` | `/api/v1/public/inquiries` | Public | `inquiryLimiter` (10/hr/IP) | Submits a client inquiry; validates all selected `services` are active |
| `GET` | `/api/v1/public/sitemap.xml` | Public | `Cache-Control: 3600s` | Dynamic XML sitemap including static pages and active service slugs |
| `GET` | `/api/v1/public/robots.txt` | Public | `Cache-Control: 3600s` | Crawler rules disallowing `/admin/`, `/portal/`, `/api/` and linking sitemap |

**`POST /api/v1/public/inquiries` Body:**
```json
{
  "name": "string (2..120, required)",
  "email": "email (required)",
  "phone": "string (6..30, required)",
  "companyName": "string (optional)",
  "segment": "healthcare | education | manufacturing | startup_sme | local_business | enterprise | other",
  "services": ["ObjectId (1..10 active service IDs, required)"],
  "message": "string (10..2000, required)",
  "budgetRange": "lt_50k | 50k_2l | 2l_10l | gt_10l | undecided",
  "expectedTimeline": "string (optional)",
  "location": "string (optional)",
  "source": "website | referral | social | direct | other",
  "consent": true
}
```

---

## 3. Authentication, Public Signup & Email Verification (`/api/v1/auth`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/signup` | Public (`signupLimiter`) | Registers a `client` (creates linked `Client` org) or `user` account (role assigned server-side). Stores hashed 6-digit OTP (`OtpToken`, 5m TTL) in MongoDB and emails HTML+text OTP via Resend. Never exposes OTP in API response. Body: `{ fullName, email, phone, password, confirmPassword, companyName?, country, state, city, address?, accountType?: 'client' \| 'user', referralSource? }` |
| `POST` | `/api/v1/auth/verify-email` | Public (`authLimiter`) | Verifies OTP hash for `purpose` (`email_verification` \| `account_verification`, 5m TTL, max 5 attempts, single-use) and activates account + dispatches welcome email. Body: `{ email, otp, purpose? }` |
| `POST` | `/api/v1/auth/resend-verification` | Public (`authLimiter`) | Invalidates previous active OTPs for `(user, purpose)`, stores/emails fresh 6-digit OTP via Resend (60s cooldown, max 5/day, generic response). Body: `{ email, purpose?: 'email_verification' \| 'password_reset' \| 'account_verification' }` |
| `POST` | `/api/v1/auth/login` | Public (`authLimiter`) | Authenticates verified/active user, returns `accessToken` + `user`, sets `lch_refresh_token` cookie. Body: `{ email, password }` |
| `POST` | `/api/v1/auth/refresh` | Cookie + `verifyCookieOrigin` | Rotates refresh token and issues new `accessToken`. Detects token reuse and revokes session |
| `POST` | `/api/v1/auth/logout` | Cookie + `verifyCookieOrigin` | Clears `lch_refresh_token` cookie and revokes stored refresh token hash |
| `POST` | `/api/v1/auth/invite` | Auth + `admin` | Invites a new internal or client user via Resend email (48h expiry). Body: `{ name, email, phone?, role, clientId?, specialistId? }` |
| `POST` | `/api/v1/auth/accept-invite` | Public (`authLimiter`) | Activates invited user, sets password, and dispatches welcome email. Body: `{ token, password }` |
| `POST` | `/api/v1/auth/forgot-password` | Public (`authLimiter`) | Sends password reset link (1h) + 6-digit `password_reset` OTP (5m) via Resend if active user exists (generic response, never exposes token/OTP). Body: `{ email }` |
| `POST` | `/api/v1/auth/reset-password` | Public (`authLimiter`) | Resets password via reset link `{ token, password }` OR OTP `{ email, otp, password }`, revokes sessions, and emails security confirmation |
| `GET` | `/api/v1/auth/me` | Auth (All roles) | Returns currently authenticated user profile |
| `PATCH` | `/api/v1/auth/me/password` | Auth (All roles) | Changes own password, revokes refresh token, and emails security confirmation. Body: `{ currentPassword, newPassword }` |

*Password policy: minimum 10 chars, at least 1 uppercase, 1 lowercase, 1 digit, and 1 special character.*

---

## 4. Service Catalogue (`/api/v1/services`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/services` | `admin`, `delivery_lead`, `recruiter` | Lists all services (active and inactive) |
| `GET` | `/api/v1/services/:id` | `admin`, `delivery_lead`, `recruiter` | Fetches a single service by ID |
| `POST` | `/api/v1/services` | `admin` | Creates a service. Body: `{ vertical, name, slug, shortDescription, description?, deliverables?, defaultExclusions?, disclaimer?, isActive?, displayOrder?, icon? }` |
| `PATCH` | `/api/v1/services/:id` | `admin` | Updates service fields (`id` = ObjectId) |
| `PATCH` | `/api/v1/services/:id/toggle` | `admin` | Toggles capability-gating availability. Body: `{ isActive: boolean }` |
| `POST` | `/api/v1/services/:id/image` | `admin` (`uploadLimiter`) | Uploads/replaces service icon/banner image on ImageKit (`multipart/form-data`, field `image`) |
| `DELETE` | `/api/v1/services/:id/image` | `admin` | Removes service image from ImageKit and clears `service.image` |
| `DELETE` | `/api/v1/services/:id` | `admin` | Deletes unused service (and cleans up unreferenced ImageKit image) or safely deactivates if referenced |

---

## 5. Inquiries / Leads (`/api/v1/inquiries`)

| Method | Path | Auth / Roles | Description & Request Body / Query |
| --- | --- | --- | --- |
| `GET` | `/api/v1/inquiries` | `admin`, `delivery_lead` | Paginated list. Query: `page, limit, sort, search, status, assignedTo, segment, includeArchived` |
| `GET` | `/api/v1/inquiries/:id` | `admin`, `delivery_lead` | Get inquiry detail with services, assignee, and internal notes |
| `POST` | `/api/v1/inquiries` | `admin` | Create internal/manual lead. Body: `{ name, email, phone, services[], message, companyName?, segment?, budgetRange?, expectedTimeline?, location?, source?, consent? }` |
| `PATCH` | `/api/v1/inquiries/:id` | `admin` | Update lead status, `followUpAt`, `isArchived`, or assignee. Body: `{ status?, lostReason?, assignedTo?, budgetRange?, expectedTimeline?, followUpAt?, isArchived? }` |
| `POST` | `/api/v1/inquiries/:id/notes` | `admin` | Append internal note. Body: `{ text }` |
| `POST` | `/api/v1/inquiries/:id/convert` | `admin` | Converts inquiry into a `Client` record (`LCH-C-xxxx`). Body: `{ companyName?, segment?, gstin?, website?, accountOwner? }` |
| `DELETE` | `/api/v1/inquiries/:id` | `admin` | Archives spam/closed inquiry (`isArchived: true`) |

---

## 6. Clients (`/api/v1/clients`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/clients` | `admin`, `delivery_lead`, `recruiter`, `client` (own only) | Paginated client list (`?status=active\|inactive&search=...`) |
| `GET` | `/api/v1/clients/:id` | `admin`, `delivery_lead`, `recruiter`, `client` (own only) | Get client details (IDOR-protected) |
| `POST` | `/api/v1/clients` | `admin` | Create client. Body: `{ companyName, segment?, industryNote?, contacts: [{ name, email, phone?, designation?, isPrimary? }], address?, website?, gstin?, accountOwner?, notes? }` |
| `PATCH` | `/api/v1/clients/:id` | `admin` | Update client fields or `status` (`active` \| `inactive`) |
| `POST` | `/api/v1/clients/:id/logo` | `admin`, `client` (own org) (`uploadLimiter`) | Uploads/replaces client company logo on ImageKit (`multipart/form-data`, field `logo`) |
| `DELETE` | `/api/v1/clients/:id/logo` | `admin`, `client` (own org) | Removes client company logo from ImageKit |
| `DELETE` | `/api/v1/clients/:id` | `admin` | Soft-deletes client (`isDeleted: true, status: 'inactive'`) |

---

## 7. Proposals (`/api/v1/proposals`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/proposals` | `admin`, `delivery_lead`, `recruiter`, `client` (own non-draft) | Paginated proposals (`?clientId=...&status=...`) |
| `GET` | `/api/v1/proposals/:id` | `admin`, `delivery_lead`, `recruiter`, `client` (own non-draft) | Get proposal detail |
| `GET` | `/api/v1/proposals/:id/pdf` | `admin`, `delivery_lead`, `recruiter`, `client` (own non-draft) | Downloads generated PDF (`application/pdf`) |
| `POST` | `/api/v1/proposals` | `admin`, `delivery_lead`, `recruiter` | Create draft proposal (`LCH-PR-xxxx`). Auto-adds marketing/HR disclaimers and default e-commerce exclusions. Body: `{ clientId, inquiryId?, title, services[], brief, scope[], exclusions?, deliverables: [{ title, description?, acceptanceCriteria? }], timelineDays?, commercials: { model, currency?, amount, taxPercent?, notes? }, paymentMilestones?, pointOfContact?, disclaimers? }` |
| `PATCH` | `/api/v1/proposals/:id` | `admin`, `delivery_lead`, `recruiter` | Update draft proposal only (`400` if sent/approved) |
| `POST` | `/api/v1/proposals/:id/revise` | `admin`, `delivery_lead`, `recruiter` | Creates new incremented-version draft linked via `previousVersionId` |
| `POST` | `/api/v1/proposals/:id/send` | `admin`, `delivery_lead`, `recruiter` | Marks draft proposal `sent`, updates linked inquiry, notifies client users |
| `POST` | `/api/v1/proposals/:id/respond` | `client` (own only) | Client decision on `sent` proposal. Body: `{ decision: 'approve' \| 'reject' \| 'revision_requested', note? }`. `approve` automatically creates `Project` (`LCH-PJ-xxxx`) and marks linked inquiry `won` |

---

## 8. Projects (`/api/v1/projects`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/projects` | All authenticated roles (scoped) | Clients see own org; specialists see assigned projects. Query: `status, vertical, health, clientId` |
| `POST` | `/api/v1/projects` | `admin`, `delivery_lead`, `recruiter` | Direct project creation (`LCH-PJ-xxxx`). Body: `{ clientId, proposalId?, title, vertical, description?, manager?, milestones[], startDate?, endDate?, supportTerms? }` |
| `GET` | `/api/v1/projects/:id` | All authenticated roles (scoped) | Get project detail (`visibleToClient: false` updates hidden from clients) |
| `PATCH` | `/api/v1/projects/:id` | `admin`, `delivery_lead`, `recruiter` | Update project metadata, `status`, `health`, `supportTerms`, `marketing` |
| `DELETE` | `/api/v1/projects/:id` | `admin` | Soft-deletes / cancels project |
| `POST` | `/api/v1/projects/:id/team` | `admin`, `delivery_lead`, `recruiter` | Assign user/specialist. Enforces `verificationStatus === 'verified'` unless `admin` supplies `overrideReason`. Body: `{ userId, specialistId?, roleOnProject, overrideReason? }` |
| `PATCH` | `/api/v1/projects/:id/milestones/:milestoneId` | `admin`, `delivery_lead`, `recruiter`, `client` (own) | Staff updates milestone progress/submits; client can set `approved` or `changes_requested` on `submitted` milestones. Body: `{ status, clientFeedback? }` |
| `POST` | `/api/v1/projects/:id/updates` | All authenticated roles (scoped) | Adds project feed update. Body: `{ text, visibleToClient?, attachments? }` |
| `POST` | `/api/v1/projects/:id/handover` | `admin`, `delivery_lead`, `recruiter` | Marks project `completed` with handover notes and notifies client. Body: `{ notes }` |
| `POST` | `/api/v1/projects/:id/feedback` | `client` (own only) | Submits client rating/comment and optionally accepts handover (`status -> closed`). Body: `{ rating: 1..5, comment?, acceptHandover? }` |
| `POST` | `/api/v1/projects/:id/attachments` | `admin`, `delivery_lead`, `recruiter`, `specialist`, `client` (scoped, `uploadLimiter`) | Uploads private project brief/deliverable to ImageKit (`multipart/form-data`, field `file`, optional `label`). Validates MIME + magic bytes |
| `GET` | `/api/v1/projects/:id/attachments/:attachmentId` | All authenticated roles (scoped) | Returns time-limited signed ImageKit URL (`downloadUrl`, 5m TTL) or 302 redirects if `?redirect=true` |
| `DELETE` | `/api/v1/projects/:id/attachments/:attachmentId` | `admin`, `delivery_lead`, `recruiter`, `specialist`, `client` (own uploaded) | Deletes attachment metadata and cleans up unreferenced private file in ImageKit |
| `GET` | `/api/v1/projects/:id/content-calendar` | All authenticated roles (scoped) | Paginated Digital Marketing content calendar items (`?status=...`) |
| `POST` | `/api/v1/projects/:id/content-calendar` | `admin`, `delivery_lead`, `recruiter`, `specialist` | Add content calendar item. Body: `{ title, platform, contentType?, scheduledFor, status?, captionOrBrief?, creativeUrl? }` |
| `PATCH` | `/api/v1/projects/:id/content-calendar/:itemId` | `admin`, `delivery_lead`, `recruiter`, `specialist`, `client` (own) | Staff edits item; clients can set `status` (`approved` \| `changes_requested`) and `clientFeedback` |
| `POST` | `/api/v1/projects/:id/content-calendar/:itemId/creative` | `admin`, `delivery_lead`, `recruiter`, `specialist` (`uploadLimiter`) | Uploads/replaces creative asset on ImageKit (`multipart/form-data`, field `creative`) |
| `DELETE` | `/api/v1/projects/:id/content-calendar/:itemId` | `admin`, `delivery_lead`, `recruiter` | Removes content calendar item and cleans up unreferenced ImageKit creative |
| `GET` | `/api/v1/projects/:id/ops-reports` | All authenticated roles (scoped) | Lists Marketing & E-commerce operational summaries (`visibleToClient: false` hidden from clients) |
| `POST` | `/api/v1/projects/:id/ops-reports` | `admin`, `delivery_lead`, `recruiter`, `specialist` | Adds campaign or e-commerce catalogue/order summary. Body: `{ category, periodLabel, summaryText, metrics?, visibleToClient? }` |

---

## 9. Tasks (`/api/v1/tasks`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/tasks` | `admin`, `delivery_lead`, `recruiter`, `specialist` (own assigned) | Paginated task list (`?projectId=...&status=...&assignee=...`) |
| `GET` | `/api/v1/tasks/:id` | `admin`, `delivery_lead`, `recruiter`, `specialist` (own assigned) | Get task detail |
| `POST` | `/api/v1/tasks` | `admin`, `delivery_lead`, `recruiter` | Create project task. Body: `{ projectId, milestoneId?, title, description?, type?, assignee?, priority?, dueDate? }` |
| `PATCH` | `/api/v1/tasks/:id` | `admin`, `delivery_lead`, `recruiter`, `specialist` (own status only) | Update task fields (`completedAt` auto-set on `done`) |
| `DELETE` | `/api/v1/tasks/:id` | `admin`, `delivery_lead`, `recruiter` | Delete task |
| `POST` | `/api/v1/tasks/:id/comments` | `admin`, `delivery_lead`, `recruiter`, `specialist` (own) | Add task comment. Body: `{ text }` |

---

## 10. Support Tickets (`/api/v1/tickets`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/tickets` | `admin`, `delivery_lead`, `client` (own) | Paginated tickets (`internal: true` replies hidden from clients) |
| `GET` | `/api/v1/tickets/:id` | `admin`, `delivery_lead`, `client` (own) | Ticket detail (IDOR-scoped & internal replies stripped for clients) |
| `POST` | `/api/v1/tickets` | `admin`, `delivery_lead`, `client` (own project) | Raise ticket (`LCH-TK-xxxx`). Body: `{ projectId, subject, description, priority? }` |
| `PATCH` | `/api/v1/tickets/:id` | `admin`, `delivery_lead` | Update ticket `status`, `priority`, or `assignedTo` |
| `POST` | `/api/v1/tickets/:id/replies` | `admin`, `delivery_lead`, `client` (own) | Add reply (`internal` forced `false` for clients). Body: `{ text, internal? }` |

---

## 11. Specialists Registry (`/api/v1/specialists`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/specialists` | `admin`, `delivery_lead` | Paginated specialist list (`?verificationStatus=...&vertical=...&availability=...`) |
| `GET` | `/api/v1/specialists/:id` | `admin`, `delivery_lead`, `specialist` (self only) | Get specialist profile |
| `POST` | `/api/v1/specialists` | `admin`, `delivery_lead` | Register specialist. Body: `{ name, email, phone?, type?, verticals[], skills[], portfolioLinks?, workSamples?, rateInfo?, agreementSigned?, notes? }` |
| `PATCH` | `/api/v1/specialists/:id` | `admin`, `delivery_lead` | Update specialist profile or `availability` |
| `POST` | `/api/v1/specialists/:id/photo` | `admin`, `delivery_lead`, `specialist` (self only, `uploadLimiter`) | Uploads/replaces specialist photo on ImageKit (`multipart/form-data`, field `photo`) |
| `DELETE` | `/api/v1/specialists/:id/photo` | `admin`, `delivery_lead`, `specialist` (self only) | Removes specialist photo from ImageKit |
| `POST` | `/api/v1/specialists/:id/evaluate` | `admin`, `delivery_lead` | Record evaluation & verification status (`verified` requires `result === 'pass'`). Body: `{ method, result, verificationStatus, notes? }` |
| `PATCH` | `/api/v1/specialists/:id/performance` | `admin`, `delivery_lead` | Track delivery metrics. Body: `{ projectsCompleted?, avgRating?, onTimePercent? }` |

---

## 12. Recruitment ATS-Lite (`/api/v1/recruitment`)

### Job Requisitions
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/recruitment/jobs` | `admin`, `recruiter`, `client` (own `clientVisible`) | Paginated job requisitions (`?status=...&clientId=...`) |
| `GET` | `/api/v1/recruitment/jobs/:id` | `admin`, `recruiter`, `client` (own `clientVisible`) | Get job requisition detail |
| `GET` | `/api/v1/recruitment/jobs/:id/report` | `admin`, `recruiter`, `client` (own `clientVisible`) | Requisition pipeline summary (`totalApplications`, `scheduledInterviews`, `stageBreakdown`) |
| `POST` | `/api/v1/recruitment/jobs` | `admin`, `recruiter` | Create requisition (`LCH-JR-xxxx`). Body: `{ clientId, projectId?, title, department?, jobDescription, selectionCriteria[], skills?, experience?, location, employmentType?, compensation: { min, max, currency?, period? }, openings?, targetCloseDate, recruiter?, status?, clientVisible? }` |
| `PATCH` | `/api/v1/recruitment/jobs/:id` | `admin`, `recruiter` | Update job requisition |

### Candidates
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/recruitment/candidates` | `admin`, `recruiter` | Paginated talent database (`?search=...`) |
| `GET` | `/api/v1/recruitment/candidates/:id` | `admin`, `recruiter` | Get single candidate profile |
| `POST` | `/api/v1/recruitment/candidates` | `admin`, `recruiter` | Create candidate (requires `email` or `phone`). Body: `{ name, email?, phone?, currentLocation?, currentCompany?, currentTitle?, totalExperienceYears?, currentCTC?, expectedCTC?, noticePeriodDays?, skills?, linkedinUrl?, source?, consent: { given, at?, method? }, tags? }` |
| `PATCH` | `/api/v1/recruitment/candidates/:id` | `admin`, `recruiter` | Update candidate details |
| `DELETE` | `/api/v1/recruitment/candidates/:id` | `admin`, `recruiter` | DPDP privacy anonymization/deletion (deletes private ImageKit resume file and wipes PII) |
| `POST` | `/api/v1/recruitment/candidates/:id/resume` | `admin`, `recruiter` (`uploadLimiter`) | Uploads private resume to ImageKit (`multipart/form-data`, field `resume`). Requires `consent.given === true`; validates PDF/DOCX MIME + magic bytes |
| `GET` | `/api/v1/recruitment/candidates/:id/resume` | `admin`, `recruiter`, `client` (if shared) | Returns time-limited signed ImageKit URL (`downloadUrl`, 5m TTL) or 302 redirects if `?redirect=true` |

### Applications
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/recruitment/applications` | `admin`, `recruiter`, `client` (shared only) | Paginated pipeline (`?requisitionId=...&stage=...`). Clients never see `screeningNotes`, `matchScore`, or `stageHistory` |
| `GET` | `/api/v1/recruitment/applications/:id` | `admin`, `recruiter`, `client` (shared only) | Get single application (internal notes stripped for clients) |
| `POST` | `/api/v1/recruitment/applications` | `admin`, `recruiter` | Link candidate to requisition. Body: `{ requisitionId, candidateId, screeningNotes?, matchScore? }` |
| `PATCH` | `/api/v1/recruitment/applications/:id/stage` | `admin`, `recruiter` | Advance stage (`sourced -> screened -> shortlisted -> interview -> offered -> hired \| rejected \| withdrawn`) & toggle `sharedWithClient`. Body: `{ stage, note?, screeningNotes?, matchScore?, sharedWithClient?, rejectionReason?, offer? }` |
| `POST` | `/api/v1/recruitment/applications/:id/client-feedback` | `client` (own shared only) | Submit client feedback on shortlisted candidate. Body: `{ clientFeedback }` |

### Interviews
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/recruitment/interviews` | `admin`, `recruiter` | Paginated interviews (`?applicationId=...&status=...`) |
| `GET` | `/api/v1/recruitment/interviews/:id` | `admin`, `recruiter` | Get single interview details |
| `POST` | `/api/v1/recruitment/interviews` | `admin`, `recruiter` | Schedule interview (auto-moves application to `interview`). Body: `{ applicationId, round?, mode?, scheduledAt, durationMinutes?, location?, meetingLink?, interviewers? }` |
| `PATCH` | `/api/v1/recruitment/interviews/:id` | `admin`, `recruiter` | Reschedule, update status, or log interviewer feedback (`rating`, `recommendation`, `comments`) |

---

## 13. Invoices (`/api/v1/invoices`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/invoices/summary` | `admin` | Revenue & billing totals (`totalBilled`, `totalCollected`, `pendingAmount`, `overdueAmount`, `byStatus`) |
| `GET` | `/api/v1/invoices` | `admin`, `client` (own non-draft) | Paginated invoices (`?clientId=...&status=...`) |
| `GET` | `/api/v1/invoices/:id` | `admin`, `client` (own non-draft) | Get invoice detail |
| `GET` | `/api/v1/invoices/:id/pdf` | `admin`, `client` (own non-draft) | Downloads generated invoice PDF (`application/pdf`) |
| `POST` | `/api/v1/invoices` | `admin` | Create invoice (`LCH-INV-xxxx`). Server computes `amount`, `subtotal`, `taxAmount`, and `total`. Body: `{ clientId, projectId, milestoneId?, items: [{ description, quantity, rate }], taxPercent?, currency?, issueDate?, dueDate, notes? }` |
| `PATCH` | `/api/v1/invoices/:id` | `admin` | Update draft/unpaid invoice items, taxPercent, dueDate, or notes |
| `POST` | `/api/v1/invoices/:id/payments` | `admin` | Record verified payment; updates `amountPaid`, `paymentHistory`, and status (`partially_paid` \| `paid`). Body: `{ amount, method, reference }` |
| `PATCH` | `/api/v1/invoices/:id/status` | `admin` | Update status (`draft \| sent \| partially_paid \| paid \| overdue \| cancelled`) and `paymentRef` |

---

## 14. Reports (`/api/v1/reports`)

| Method | Path | Auth / Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/reports/my-summary` | All authenticated roles | Role-tailored dashboard summary (`client`, `specialist`, or internal staff metrics + unread notifications) |
| `GET` | `/api/v1/reports/summary` | `admin`, `delivery_lead`, `recruiter` | Aggregated counts for inquiries, proposals, project health, recruitment stages, specialist verification, and open jobs |
| `GET` | `/api/v1/reports/inquiries.csv` | `admin`, `delivery_lead`, `recruiter` | Exports up to 5,000 inquiries as `text/csv` with formula-injection neutralization |

---

## 15. Notifications (`/api/v1/notifications`)

| Method | Path | Auth / Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notifications` | Auth (All roles) | Lists current user's notifications + `unreadCount` (`?unreadOnly=true`) |
| `PATCH` | `/api/v1/notifications/:id/read` | Auth (All roles) | Marks a single own notification as read |
| `POST` | `/api/v1/notifications/read-all` | Auth (All roles) | Marks all own unread notifications as read |

---

## 16. Admin Authentication & Management (`/api/v1/admin`)

### Dedicated Admin Auth
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `POST` | `/api/v1/admin/auth/login` | Public (`authLimiter`) | Admin-only login; sets `lch_admin_refresh_token` httpOnly cookie and returns `accessToken`. Non-admins receive generic `401 Invalid email or password`. Body: `{ email, password }` |
| `POST` | `/api/v1/admin/auth/refresh` | Admin Cookie + `verifyCookieOrigin` | Rotates admin refresh token and issues new admin `accessToken` |
| `POST` | `/api/v1/admin/auth/logout` | Admin Cookie + `verifyCookieOrigin` | Clears admin cookie and invalidates session |
| `GET` | `/api/v1/admin/auth/me` | `admin` | Returns authenticated admin profile |
| `PATCH` | `/api/v1/admin/auth/password` | `admin` | Securely changes admin password and revokes active sessions. Body: `{ currentPassword, newPassword }` |

### Admin Management
| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/dashboard` | `admin` | Complete KPIs: users by role/status, clients, inquiries, projects, services, billing (`totalBilled`, `totalCollected`, `pendingAmount`, `overdueAmount`), recent registrations, and recent activities |
| `GET` | `/api/v1/admin/users` | `admin` | Paginated user list (`?search=...&role=...&accountStatus=...&accountType=...&emailVerified=...`) |
| `GET` | `/api/v1/admin/users/:id` | `admin` | Individual user detail plus associated client, inquiries, projects, invoices, and activity logs |
| `PATCH` | `/api/v1/admin/users/:id` | `admin` | Update user fields, role, or `accountStatus` (blocks self-deactivation/suspension) |
| `PATCH` | `/api/v1/admin/users/:id/status` | `admin` | Account lifecycle transition. Body: `{ action: 'activate' \| 'deactivate' \| 'suspend' \| 'restore', reason? }` |
| `POST` | `/api/v1/admin/users/:id/avatar` | `admin` (`uploadLimiter`) | Uploads/replaces target user's avatar on ImageKit (`multipart/form-data`, field `avatar`) |
| `DELETE` | `/api/v1/admin/users/:id/avatar` | `admin` | Removes target user's avatar from ImageKit |
| `DELETE` | `/api/v1/admin/users/:id` | `admin` | Safe soft-delete, ImageKit avatar cleanup, & PII anonymization (blocks self and primary Super Admin) |
| `GET` | `/api/v1/admin/settings` | `admin` | Get global `SiteSetting` |
| `PATCH` | `/api/v1/admin/settings` | `admin` | Update company profile, `publicContact`, `disclaimers`, and `seo` metadata |
| `GET` | `/api/v1/admin/content` | `admin` | Get full dynamic `websiteContent` (`hero`, `about`, `socialLinks`, `faqs`, `testimonials`, `portfolio`) |
| `PATCH` | `/api/v1/admin/content` | `admin` | Update dynamic website content sections |
| `POST` | `/api/v1/admin/content/media` | `admin` (`uploadLimiter`) | Uploads ImageKit media (`multipart/form-data`, fields `image`, `section` = `hero \| about \| portfolio \| testimonial`, `itemId?`, `mode?`) |
| `POST` | `/api/v1/admin/notifications` | `admin` | Dispatch in-app + optional email notification to `userIds[]`, `clientId`, or `role`. Body: `{ userIds?, clientId?, role?, type?, title, message, link?, sendEmail? }` |
| `GET` | `/api/v1/admin/audit-logs` | `admin` | Paginated audit trail (`?entityType=...&actor=...`) |

---

## 17. User & Client Self-Service (`/api/v1/users`)

*Note: To avoid API duplication, clients access their own projects, proposals, invoices, tickets, notifications, and change password via the existing role-scoped endpoints (`/api/v1/projects`, `/api/v1/proposals`, `/api/v1/invoices`, `/api/v1/tickets`, `/api/v1/notifications`, `/api/v1/auth/me/password`).*

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me` | Auth (All roles) | Returns own profile, location, notification preferences, and linked `client` organisation details |
| `PATCH` | `/api/v1/users/me` | Auth (All roles) | Supports JSON or `multipart/form-data` (optional `avatar` image + `removeAvatar`). Updates personal profile (`name`, `phone`, `bio`, `designation`, `dateOfBirth`, `gender`, `skills`, `socialLinks`, `emergencyContact`, `country`, `state`, `city`, `address`, `referralSource`, `notificationPreferences`) and linked client fields (`companyName`, `website`, `gstin`, `industryNote`). Role and verification fields cannot be modified |
| `POST` | `/api/v1/users/me/avatar` | Auth (`uploadLimiter`) | Uploads/replaces own profile photo on ImageKit (`multipart/form-data`, field `avatar`) and removes superseded unreferenced photo |
| `DELETE` | `/api/v1/users/me/avatar` | Auth (All roles) | Removes own profile photo from ImageKit and clears `avatar` / `avatarUrl` |
| `GET` | `/api/v1/users/me/inquiries` | Auth (All roles) | Paginated inquiries submitted by or linked to the authenticated user/client |

---

## 18. Centralized ImageKit Media Management (`/api/v1/uploads`)

| Method | Path | Auth / Roles | Description & Request Body |
| --- | --- | --- | --- |
| `GET` | `/api/v1/uploads/auth` | Auth (`uploadLimiter`) | Generates short-lived ImageKit client upload signature (`token`, `expire`, `signature`, `publicKey`, `urlEndpoint`) |
| `GET` | `/api/v1/uploads` | Auth (own assets; `admin` sees all) | Lists uploaded `MediaAsset` records (`?category=...&page=...&limit=...`) |
| `POST` | `/api/v1/uploads/image` | Auth (`uploadLimiter`) | Uploads validated JPEG/PNG/WebP/GIF image (`multipart/form-data`, fields `image`, optional `folder`, `category`) to ImageKit |
| `GET` | `/api/v1/uploads/:fileId` | Auth (owner or `admin`) | Fetches live ImageKit metadata + access URL (signed if private) |
| `DELETE` | `/api/v1/uploads/:fileId` | Auth (owner or `admin`) | Safely deletes an unreferenced file from ImageKit & DB (`409 FILE_IN_USE` if referenced by any user, client, specialist, service, project, candidate, creative, or website section) |

---

## 19. Required Environment Variables

```env
MONGO_URI=mongodb://127.0.0.1:27017/lch_platform
JWT_ACCESS_SECRET=<64+ char secret>
JWT_REFRESH_SECRET=<distinct 64+ char secret>
ADMIN_NAME=Super Admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=<strong 12+ char password>
CORS_ORIGINS=http://localhost:5173
IMAGEKIT_PUBLIC_KEY=<your_public_key>
IMAGEKIT_PRIVATE_KEY=<your_private_key>
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/<your_id>
RESEND_API_KEY=<your_resend_api_key>   # or RESEND_KEY
EMAIL_FROM=Lakshya Corporate Hub <verified-email@yourdomain.com>
```
