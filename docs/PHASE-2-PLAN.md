# Leadify phase 2 build plan

Phase 1 (the MVP, see [MVP-PLAN.md](MVP-PLAN.md)) is a working demo: every
browser has its own copy of the data. Phase 2 makes Leadify something an
admissions team runs on every day. Data is shared, people sign in for real,
enquiries arrive by themselves, and counsellors reach students where they
reply, mostly WhatsApp.

The order is deliberate: first the shared backend and a production launch of
what already exists, then the features that each bring in or convert more
students.

## Goals

1. **One shared system.** The whole team works on the same leads, live, with
   real accounts.
2. **No enquiry waits.** Leads from the website, ads and education portals arrive
   and are assigned within seconds.
3. **Counsellors talk to students from Leadify.** WhatsApp, SMS, email and calls
   are sent and logged without typing notes.
4. **Follow-up doesn't depend on memory.** Rules remind, escalate and nurture.
5. **Students help themselves.** They upload documents, pay the application fee
   and see their status online.

## Architecture on AWS

| Part | Choice | Why |
|---|---|---|
| Region | ap-south-1 (Mumbai) | Data stays in India (DPDP Act); low latency for users |
| Web app | The existing Next.js app, static, on S3 + CloudFront | No rewrite: the screens already talk to a `Repository` interface |
| API | TypeScript (Fastify) in a container on ECS Fargate | Long-lived process suits live updates, background work and database pooling |
| Database | RDS PostgreSQL with Prisma | Relational data, reports and constraints; the zod types become the schema |
| Sign-in | Amazon Cognito: email and password, optional Google sign-in, MFA for admins | Managed, inexpensive, inside AWS |
| Files | S3 with signed upload and download links | Student documents, imports, exports, call recordings |
| Background work | SQS queues + a worker service; EventBridge Scheduler for timed rules | Messaging, imports, automation and "if nothing happens in 24h" checks |
| Live updates | Server-sent events from the API | A lead changed by one person updates on everyone's screen |
| Email | Amazon SES with the institute's own domain | Deliverability and low cost |
| Infrastructure | AWS CDK (TypeScript), deployed by GitHub Actions using OIDC (no stored AWS keys) | Repeatable staging and production environments |
| Monitoring | CloudWatch logs, metrics and alarms; Sentry for errors | Know about problems before users report them |

**The code stays one repository:** `apps/web` (today's app), `apps/api`,
`apps/worker`, `packages/shared` (zod types and business rules such as
assignment, scoring and reports, shared by the web app and the API) and
`infra` (CDK).

**Role rules move to the server.** Today `ScopedRepository` enforces them in
the browser. The same rules run in the API, so a counsellor's request for
another counsellor's lead is refused by the server. The browser copy stays
only for the demo.

**Multi-institute from day one.** Every table carries an organisation id.
This costs little now and keeps the option of offering Leadify to other
institutes later. See open question 1.

**The demo stays.** The GitHub Pages build keeps the in-browser data, so
there's always a safe place to try things.

## Milestones

| # | Milestone | Done when |
|---|---|---|
| P1 | **Backend foundation:** monorepo layout, CDK stacks for staging, PostgreSQL schema and migrations from the zod types, seed data, API for every `Repository` method, an `HttpRepository` adapter in the web app, CI deploying to staging on every push | The existing repository test suite passes against both the in-memory and the HTTP implementation (one contract suite, two adapters) |
| P2 | **Real sign-in and roles:** Cognito accounts, invitations, password reset, session expiry; role rules enforced in the API; audit log of who changed what; admins manage users from Settings as today | A counsellor's API request for another counsellor's lead returns 403; every change appears in the audit log |
| P3 | **Every screen on the shared backend:** live updates across users, CSV import and export as background jobs, settings shared by everyone, saved views per user on the server | The Playwright suite passes against staging; two people editing see each other's changes within seconds |
| P4 | **Production launch:** production environment, daily backups with a tested restore, alarms, a security review, consent and data-export and deletion tools (DPDP Act), import of the institute's existing leads from spreadsheets, a custom domain, a short runbook | The admissions team uses Leadify for real work; a restore drill succeeds |
| P5 | **Leads arrive automatically:** an embeddable enquiry form for the website, campaign tags (UTM) captured, Meta and Google lead-ad connections, an API key and webhook for education portals and other tools, duplicate check on arrival, instant assignment, a new-lead alert to the counsellor | A form submission appears as a lead, assigned and with its source and campaign, within 10 seconds |
| P6 | **WhatsApp, SMS and email:** send from a lead or in bulk using approved templates with merge fields (name, programme, fee); WhatsApp and email replies land on the lead's timeline; delivery and read status; opt-out and consent respected; SMS via a DLT-registered provider | A template is sent and the student's reply shows on their timeline; an opted-out student can't be messaged |
| P7 | **Follow-up automation:** rules with a trigger (lead created, stage changed, no activity for a set time, application stuck in a stage), conditions and actions (send a template, create a task, reassign, notify, change stage); ready-made rules for speed to lead and escalation; nurture sequences; a log of every run | "No contact in 2 hours: remind; in 24 hours: reassign and alert the manager" works on staging end to end |
| P8 | **Click-to-call:** call from a lead through a cloud-telephony provider; calls logged automatically with duration, outcome and recording; missed calls to the admissions number become leads or tasks | A call placed from Leadify appears on the timeline with its recording and no typing |
| P9 | **Student portal:** students sign in with a one-time link; upload required documents; counsellors verify or reject them with a reason; application fee paid online (Razorpay); status page that follows the application stages | A student uploads documents and pays, and the application moves to Documents Submitted by itself |

P1 to P4 are the minimum for real use. P5 to P9 can be reordered once the
team is using Leadify and their biggest pain is clear. Each milestone ends
with tests passing in CI, the same as in phase 1.

## Second wave (after P9)

- **Marketing return:** enter ad spend per campaign, then see cost per enquiry
  and cost per enrolment by source and campaign.
- **Merge duplicates:** review suggested pairs and merge them, keeping all
  history.
- **Targets:** monthly enrolment and activity targets per counsellor and team,
  shown on the dashboards; reports emailed on a schedule.
- **Counsellor app:** installable on a phone, tolerant of weak connections,
  with one-tap call logging.
- **AI helpers:** a chance-to-enrol score learned from the institute's own
  history, call and chat summaries, and a suggested next step per lead.

## Testing and quality

- **Contract tests:** one suite runs against both repository implementations,
  so the demo and the real backend can't drift apart.
- **API tests** against a real PostgreSQL started in CI.
- **The Playwright suite** runs against the demo build and against staging
  after each deploy.
- **External services** (WhatsApp, SMS, telephony, payments) sit behind small
  adapters with fakes for tests and for the demo; their sandbox accounts are
  used on staging.

## Running costs (rough)

The AWS infrastructure for staging and production should be in the range of
**US$100–250 a month** at an institute's scale: the database, two small
containers, storage and the CDN. That estimate needs checking against real
usage. Messaging and calls cost extra, per message and per minute, at the
rates of Meta, the SMS provider and the telephony provider.

## Open questions

1. **One institute or many?** Is Leadify for your institute only, or do you
   plan to offer it to other institutes (SaaS)? The plan keeps both open, but
   the answer changes billing, onboarding and branding work.
2. **AWS account:** is there an AWS account to use, and is Mumbai
   (ap-south-1) the right region?
3. **Sign-in:** email and password, or sign-in with Google Workspace or
   Microsoft accounts if staff have them?
4. **Providers:** any existing accounts or preferences for WhatsApp (Meta
   directly or a partner such as Gupshup, Interakt or AiSensy), SMS (for
   example MSG91), telephony (Exotel, Knowlarity or Ozonetel) and payments
   (Razorpay)?
5. **Domain:** which domain should Leadify and the student portal use (for
   example crm.yourinstitute.edu and apply.yourinstitute.edu)?
6. **Existing data:** where do leads live today (spreadsheets or another
   CRM), roughly how many, and should history come across?
