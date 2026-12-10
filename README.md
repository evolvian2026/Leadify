# Leadify

An admissions CRM for education teams: enquiries (leads), counselling tasks,
applications pipeline and dashboards for counsellors and managers.

See [docs/MVP-PLAN.md](docs/MVP-PLAN.md) for the MVP scope and milestones.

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

## How data works (for now)

The MVP is hosted on GitHub Pages, which only serves static files. The app
therefore generates a reproducible sample dataset in the browser
(`src/lib/seed.ts`: 2,000 students, 13 users, 2 teams) and reads it through the
`Repository` interface in `src/lib/data/`. When the backend moves to AWS, a new
HTTP adapter implements the same interface and the screens stay unchanged.

## Deployment

Pushing to `main` runs `.github/workflows/pages.yml`, which builds and
publishes the site. One-time setup in the repository: **Settings → Pages →
Build and deployment → Source: GitHub Actions**.
