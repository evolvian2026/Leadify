# Leadify

An admissions CRM for education teams: enquiries (leads), counselling tasks,
applications pipeline and dashboards for counsellors and managers.

**Live demo:** https://evolvian2026.github.io/Leadify/ (pick any person to sign
in as; all data stays in your browser).

See [docs/MVP-PLAN.md](docs/MVP-PLAN.md) for the MVP scope and milestones, and
[docs/PHASE-2-PLAN.md](docs/PHASE-2-PLAN.md) for the plan to run it on AWS for real use.

## Run locally

Requires Node.js 22.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

`npm run build` writes a static site to `out/`.

End-to-end tests (Playwright) run against that static site, served the way
GitHub Pages serves it. Build first, with the same base path:

```bash
npx playwright install chromium   # once
NEXT_PUBLIC_BASE_PATH=/Leadify npm run build
NEXT_PUBLIC_BASE_PATH=/Leadify npm run e2e
```

They cover sign-in and role access, leads, a lead's page, applications, tasks,
dashboards, reports, settings and phone layouts, and fail on any page or console
error.

## How data works (for now)

The MVP is hosted on GitHub Pages, which only serves static files. The app
therefore generates a reproducible sample dataset in the browser
(`src/lib/seed.ts`: 2,000 students, 13 users, 2 teams) and reads it through the
`Repository` interface in `src/lib/data/`. When the backend moves to AWS, a new
HTTP adapter implements the same interface and the screens stay unchanged.

## Deployment

Pushing to the default branch (or `main`) runs `.github/workflows/pages.yml`,
which checks, builds and end-to-end tests the site, then publishes it to
GitHub Pages. It can also be run by hand from the Actions tab.

One-time setup in the repository: **Settings → Pages → Build and deployment →
Source: GitHub Actions**.
