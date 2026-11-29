# DeployX

**Automated Cloud Deployment & CI/CD Platform**

## Live Demo

[🚀 Launch DeployX](https://deployx-showcase.pages.dev/)

[📊 Explore Demo Dashboard](https://deployx-showcase.pages.dev/dashboard)

The hosted version is a read-only public showcase.
The functional deployment engine runs locally.

DeployX is a local-first developer workspace for configuring, building and publishing trusted static websites and React/Vite applications to Cloudflare Pages. It brings GitHub authentication, Docker-based builds, Jenkins validation, deployment history, rollback and operational metrics into one interface.

> V1.0 is a single-instance portfolio prototype, not a public multi-tenant hosting service. Published websites are hosted on Cloudflare Pages; the DeployX control plane and build workers run locally.

## Features

- GitHub sign-in and import of authorized repositories
- Owner-scoped project configuration and deployment history in PostgreSQL
- Docker-based builds for supported, trusted public repositories
- Static HTML/CSS/JavaScript and React/Vite website publishing
- GitHub push-triggered CI/CD for one configured trusted React repository
- Jenkins validation of the exact commit and required source files before automatic builds
- Cloudflare Pages direct uploads using Wrangler, with publication verification
- Rollback to an earlier verified production deployment
- Build logs, publication records and monitoring dashboard
- Webhook signature verification, duplicate delivery handling and authenticated project APIs

## Architecture

```mermaid
flowchart TD
    U[Developer] --> F[React dashboard]
    F --> A[Express API]
    G[GitHub push] --> T[Cloudflare Tunnel]
    T --> W[Signed webhook receiver]
    W --> A
    A --> J[Jenkins commit validation]
    J -->|Success| B[Docker build worker]
    J -->|Failure| X[Stop automatic deployment]
    A -->|Manual build| B
    B --> V[Static artifact verification]
    V --> C[Cloudflare Pages publishing]
    C --> S[Public website]
    A --> P[(PostgreSQL)]
    F -->|Monitoring API| A
```

The Jenkins gate applies to the configured automatic deployment path. Manual build/publish and rollback are separate workflows. The current gate checks commit identity and required files, not application test coverage or static code quality.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Lucide React |
| Backend | Node.js, Express |
| Persistence | PostgreSQL 16 |
| Source integration | GitHub App, GitHub API, webhooks |
| Build | Docker, Node.js |
| CI/CD | Jenkins, GitHub push events |
| Publication | Cloudflare Pages, Wrangler |
| Monitoring | Built-in Node.js and PostgreSQL metrics |

## Repository layout

```text
DeployX/
├── backend/
│   ├── server.js
│   ├── auth.js
│   ├── db.js
│   ├── github.js
│   ├── build-engine.js
│   ├── cloud-engine.js
│   ├── auto-deploy.js
│   ├── jenkins-engine.js
│   ├── webhook-validation.js
│   ├── history.js
│   ├── monitoring.js
│   └── *.sql
├── frontend/
│   └── src/
│       ├── Dashboard.jsx
│       └── Monitoring.jsx
├── docker-compose.yml
├── Jenkinsfile
└── README.md
```

## Local setup

Prerequisites: Git, Node.js and npm (Node.js 24 recommended for this demo), Docker Desktop, a GitHub App, and a Cloudflare account for publication. Jenkins is required for the automatic gate.

1. Clone the repository and install locked dependencies in both applications:

   ```sh
   cd backend
   npm ci
   cd ../frontend
   npm ci
   cd ..
   ```

2. Create a private root `.env` file for Docker Compose with `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`. Use your own strong password; the existing health check expects the user and database to be named `deployx`. Keep credentials out of Git.

   ```sh
   docker compose config --quiet
   docker compose up -d postgres
   ```

3. Configure `backend/.env` to match the database settings and the environment variables required by `db.js`, `github.js` and the other backend modules. Apply the SQL scripts to a fresh database in the order `schema.sql`, `ownership.sql`, `history.sql`, `auto-deploy.sql`. Do not reinitialize an existing database. Consult the SQL files before applying migrations.

4. Configure the GitHub App for the local callback `http://localhost:5000/api/auth/github/callback` and authorize only the intended repositories. Set a strong session secret and keep the private key outside tracked source.

5. Configure the Cloudflare Pages API credentials to enable publishing. Use minimum necessary account permissions.

6. Start the backend and frontend in separate terminals:

   ```sh
   cd backend
   npm start
   ```

   ```sh
   cd frontend
   npm run dev
   ```

   Open `http://localhost:5173`.

### Configuration reference (partial)

The following names are used by the integration modules. This is not a complete `.env` template: consult `db.js` and `github.js` for their exact required names. Never put real credentials into the README or frontend environment.

| Purpose | Backend environment variables |
| --- | --- |
| Local API | `PORT`, `FRONTEND_URL` |
| Authentication | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_CALLBACK_URL`, `SESSION_SECRET` |
| Trusted static build | `DEPLOYX_TRUSTED_REPOSITORY`, `DEPLOYX_TRUSTED_BRANCH` |
| Trusted Vite build | `DEPLOYX_TRUSTED_VITE_REPOSITORY`, `DEPLOYX_TRUSTED_VITE_BRANCH` |
| Cloud publication | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` |
| Automatic deployment | `DEPLOYX_AUTO_DEPLOY`, `DEPLOYX_AUTO_PROJECT_ID`, `DEPLOYX_AUTO_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`, `WEBHOOK_PORT` |
| Jenkins gate | `JENKINS_URL`, `JENKINS_USERNAME`, `JENKINS_API_TOKEN`, `JENKINS_JOB_NAME` |

Keep automatic deployment disabled until all trusted-project, webhook and Jenkins settings are configured. The supplied `Jenkinsfile` is the demo pipeline: its repository and branch must match the intended trusted React project. Configure the job `DeployX-CI-CD` with this pipeline script and enable the Groovy sandbox. Initialize its `COMMIT_SHA` parameter before attempting automatic deployment. The backend expects Jenkins on local port 8080. A temporary Cloudflare Quick Tunnel can forward the webhook receiver on local port 5001 for development; update the GitHub App webhook URL whenever the temporary hostname changes. Keep the main API and Jenkins private.

## Monitoring

The dashboard provides deployment success rates, build durations, rollback counts, recent publication activity, API request metrics, response time, process memory and process uptime. Project history is owner-scoped. Process counters reset on backend restart. Docker/Jenkins/Cloudflare service signals reflect configuration or historical records rather than continuous external availability probes.

## Validation

Local development demonstrations completed: static and React/Vite publishing, GitHub push-triggered Jenkins-gated deployment, production rollback, monitoring API and dashboard, unauthenticated project access rejection, unsigned webhook rejection, and API/database health checks. These are smoke tests, not a comprehensive production security audit.

## Limitations and roadmap

- Builds are limited to explicitly trusted repositories; arbitrary user-submitted builds are not supported.
- The backend and workers need to remain running for automatic deployments.
- Quick Tunnel URLs are temporary; production needs a stable webhook endpoint, HTTPS, persistent sessions, stronger isolation and resource controls.
- SonarQube code-quality scanning, Trivy vulnerability scanning, Prometheus and Grafana integration are planned, not currently implemented.
- Public hosting of the DeployX control plane is not included in the verified local demonstration.

## Author

S. Pathum Madhusanka — IT undergraduate and software engineering portfolio project.
