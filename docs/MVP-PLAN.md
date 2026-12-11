# Leadify MVP build plan

Leadify is an admissions CRM for education institutes. Counsellors manage
student enquiries, counselling tasks and applications from one workspace, and
managers track team performance on dashboards. It has its own name and design;
it does not copy any other product's branding.

## Decisions

| Topic | Decision |
|---|---|
| Stack | Next.js (App Router) + TypeScript, Tailwind CSS, Zod, Vitest, Playwright. UI components, the lead grid, the dashboard grid and charts are hand-built (Tailwind and SVG), so no shadcn/ui, TanStack Table, Recharts or react-grid-layout. |
| Hosting now | GitHub Pages (static files only) |
| Hosting later | AWS (backend API + PostgreSQL) |
| Opportunities | In the MVP, as an **applications pipeline** |
| Industry | Education (admissions) |

### What GitHub Pages means for the MVP

GitHub Pages can only serve static files. It cannot run a server, a database or
a real login. So the MVP is built in two layers:

1. **Screens** talk only to a `Repository` interface (`src/lib/data/repository.ts`).
2. **Data adapter for GitHub Pages:** sample data is generated in the browser,
   and edits are saved in the browser (IndexedDB). Every visitor gets their own
   copy, and a "Reset demo data" button restores it.
3. **Login on GitHub Pages:** a demo sign-in where you pick a user (Admin,
   Manager or Counsellor). Role rules are applied in the data layer, as they
   will be on the server.

On AWS, an HTTP adapter implements the same `Repository` interface against a
real API (PostgreSQL with Prisma, real authentication). The screens don't change.
Data shared between users only exists after the AWS move.

## Education domain

- **Roles:** Admin, Manager (admissions head), Counsellor (the "rep")
- **Teams:** UG Admissions, PG & Executive Admissions
- **Lead = prospective student:** name, email, phone, city, state,
  qualification, programme of interest, intake (for example Jul 2027), source
- **Lead sources:** Website, Google Ads, Facebook, Instagram, Education Portal,
  Education Fair, Referral, Walk-in, School Partnership
- **Lead stages:** New Enquiry → Contacted → Counselling Scheduled →
  Counselled → Application Started → Enrolled (won) / Not Interested (lost)
- **Opportunity = application:** student, programme, fee (INR), win probability,
  expected close date
- **Application stages:** Application Started → Documents Submitted → Under
  Review → Offer Issued → Fee Pending → Enrolled (won) / Lost (with a reason)
- **Programmes:** BBA, B.Com, BCA, B.Tech CSE, B.Des, MBA, MCA, M.Sc Data
  Science, a diploma and a certificate, each with a fee
- **Task types:** Call, Follow-up, Counselling, Campus visit, Document check

## MVP features

1. **App shell and demo login:** sidebar (Home, Workspace, Leads,
   Applications, Tasks, Reports, Settings), top bar with global search,
   "+ New" and notifications, light and dark themes, mobile layout.
2. **Leads:** grid with chosen columns, filters, sorting, paging, bulk assign
   or stage change, saved views, create/edit with duplicate warning, CSV import
   and export.
3. **Lead details page:** summary card (stage, owner, quality and engagement
   scores, quick actions), activity timeline grouped by date (including
   application activities), tasks, applications, field history.
4. **Workspace:** the counsellor's daily screen with Leads, Tasks, Activities
   and Applications tabs, quick filters such as "New today", "Not contacted for
   24h+", "Due today", "Overdue", and live counts.
5. **Tasks:** list and calendar views, complete and reschedule, overdue badges,
   reminders in the notification bell.
6. **Applications pipeline:** Kanban board by stage with drag-and-drop, fee
   value per column, weighted pipeline value, lost reason required when moving
   to Lost, list view with filters.
7. **Dashboards:** draggable and resizable widgets (KPI with period comparison,
   line, bar, donut, funnel, leaderboard, task list), dashboard-wide date,
   owner and team filters linked to every widget, saved layouts.
   - **Counsellor dashboard:** my leads by stage, tasks due today, my
     applications and enrolments, my activity this week.
   - **Manager dashboard:** counsellor leaderboard, speed-to-lead, overdue
     tasks per counsellor, leads by source, enquiry-to-enrolment funnel,
     applications pipeline value by stage, enrolments by programme, enquiry
     trend.
8. **Lead assignment and scoring:** round-robin within the team, skipping
   inactive counsellors and those at their open-lead limit; manual reassign.
   Rule-based quality score and activity-based engagement score.
9. **Settings (admin):** users, teams, lead stages, application stages,
   programmes, lead sources, custom lead fields, assignment and scoring rules.
10. **Reports:** source performance, counsellor productivity, stage
    conversion, programme-wise enrolments, all exportable to CSV.

## Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | **Project setup:** Next.js static export, data types, sample data generator, `Repository` interface, tests, CI and GitHub Pages workflows | **Done.** Build exports a static site; 9 tests pass |
| M1 | **App shell and demo login** with role rules in the data layer | **Done.** Each role signs in and sees its own data; a counsellor can't open another counsellor's lead |
| M2 | **Lead grid, create/edit, saved views, bulk actions, CSV import/export, browser persistence (IndexedDB), reset demo data** | **Done.** Filters and sorting respond instantly on 2k leads; edits and saved views survive a reload |
| M3 | **Lead details page**: quick actions, activity timeline, tasks on the lead, applications list, field history | **Done.** Logging a call shows in the timeline and updates engagement; edits show in History |
| M4 | **Tasks**: list grouped by due date, month and week calendar with drag to reschedule, filters, bulk complete and reschedule, reminders | **Done.** Overdue tasks show a badge on Tasks in the sidebar and in the bell |
| M5 | **Applications pipeline**: board by stage with drag and drop or a move menu, list with sorting and CSV export, summary (pipeline, weighted, enrolled this month, win rate, overdue decisions), start and edit applications from anywhere | **Done.** Dragging an application updates its stage and probability; Lost requires a reason; starting one moves the student to Application Started and enrolling marks them Enrolled |
| M6 | **Workspace**: queues for tasks (overdue, due today, next 7 days, done today), leads (new this week, never contacted, engaged, going cold, unassigned), applications (decision overdue, this week, offer and fee stage) and recent activity, with live counts; a work panel to call, log, plan tasks, change stage and move applications; today's progress; keyboard shortcuts | **Done.** A counsellor can work the whole day from this one screen |
| M7 | **Lead assignment and scoring**: routing rules pick the team, round robin or least loaded picks the counsellor (skipping inactive, paused and full ones), auto-assign on create and import and in bulk, per-counsellor lead limits; editable quality and engagement points with rescoring | **Done.** New leads spread evenly across available counsellors; scores update after activities and when the rules change |
| M8 | **Dashboards** with counsellor and manager defaults: key numbers compared with the previous period, enquiry trend, enquiry-to-enrolment funnel, leads by stage and source, counsellor leaderboard with speed to lead, overdue tasks per counsellor, pipeline value by stage, enrolments by programme, activity by type, tasks due today; one date, team and counsellor filter row; widgets can be dragged, resized, added and removed, with layouts saved per user; every chart has a table view | **Done.** Changing the date or team filter updates every widget (tasks due today always shows today) |
| M9 | **Settings and reports** (CSV import/export moved into M2): admins manage users, teams, lead and application stages (with probabilities), programmes, lead sources and custom lead fields (text, number, date, choice, yes/no), with removals moving affected leads; custom fields appear in the lead form, grid, detail page, history and CSV import/export; reports for source performance, counsellor productivity, stage conversion and programme-wise enrolments with the date, team and counsellor filters, sortable tables, totals and CSV export | **Done.** A new custom field appears in the grid; reports export to CSV |
| M10 | **Polish and release:** empty and loading states, mobile layout (no sideways scrolling on any page), a 404 page, the intermittent hydration error fixed, end-to-end tests (Playwright, run in CI against the Pages build), deploy workflow on the default branch | **Done.** Tests pass in CI; the Pages site goes live once Pages is switched on in the repository settings |

## After the MVP

- **AWS move:** API (for example Node on ECS or Lambda), PostgreSQL on RDS
  with Prisma, Cognito or Auth.js login, HTTP `Repository` adapter, the app on
  Amplify Hosting or S3 + CloudFront
- Workflow automation builder
- Email and WhatsApp campaigns, telephony
- Enquiry forms and an API for incoming leads
- Gmail and Calendar sync
- Mobile app
- Multiple institutes on one install
- Custom report builder

## Risks

- **Browser-only data on GitHub Pages:** data isn't shared between users or
  devices. Acceptable for a demo; solved by the AWS move.
- **Saving in the browser:** the whole dataset (about 4 MB) is written to
  IndexedDB after each change, which takes about 35 ms. A reload within that
  moment can lose the last change. Fine for a demo; the AWS backend saves per
  record.
- **Bundle size:** the sample-data generator adds about 200 kB. If it slows
  the first load, generate the data at build time as a JSON file instead.
- **Data access rules:** enforced in the data layer now, and in the API later,
  with tests in both places. Never only by hiding things in the UI.
