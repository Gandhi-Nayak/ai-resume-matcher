# AI Resume Matcher & Optimizer 2.0

A full-stack resume relevance and evidence-first rewriting application. Includes registration/login, SQL-backed analysis history, JD matching, candidate comparison, career-gap analysis, editable rewrite proposals and PDF/DOCX export.

## Run locally (without Docker)

Requires Python 3.11+, Node.js 20+.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
export JWT_SECRET="$(python -c 'import secrets;print(secrets.token_urlsafe(48))')" # Windows: set environment variable manually
uvicorn app.main:app --reload
```

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. SQLite database `backend/resumeiq.db` is created automatically. Register an account with a password of at least 12 characters.

## Run using Docker Compose

```bash
cp .env.example .env
# Replace POSTGRES_PASSWORD and JWT_SECRET with strong, unique random values.
docker compose up --build -d
```

Open http://localhost:8080. The Compose setup uses PostgreSQL with a persistent Docker volume, Nginx static frontend, and FastAPI. Services restart after container or Docker daemon restarts, and health checks are available with `docker compose ps`. The frontend binds to loopback so it is not directly exposed to the internet; put a TLS reverse proxy in front of it for public access.

## Deploy the app with Vercel

The existing Compose stack cannot be deployed as-is to Vercel: Vercel hosts the Vite frontend, while this FastAPI backend needs a Docker-capable host and persistent PostgreSQL needs a managed database. The steps below deploy the complete working app using Vercel for the frontend and Render (or another Docker host) for the API. The frontend sends API requests directly to the backend, so the backend must allow the Vercel site in `CORS_ORIGINS`.

### 1. Prepare and push the source

Run these commands in PowerShell from the project directory. Create an empty GitHub repository first, then replace the remote URL below with its HTTPS URL. `.gitignore` excludes local virtual environments, build output, and local environment files.

```powershell
Set-Location 'C:\Users\YOUR_NAME\Downloads\ai-resume-matcher'
git init
git branch -M main
git add .
git status --short
git commit -m "Prepare project for deployment"
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

Check `git status --short` before committing. Do not add or push `.env`, passwords, API keys, `backend\.venv`, or `frontend\node_modules`.

### 2. Create the production database

Create a managed PostgreSQL database with your backend host. Keep its internal connection URL available for the API service. Do not use the backend's default SQLite database for production; deployed container filesystems are not a persistent database.

### 3. Deploy the FastAPI backend

In Render, create a **Web Service** from the GitHub repository:

- Select **Docker** as the runtime.
- Set **Root Directory** to `backend`; use the existing `backend\Dockerfile`.
- Add these environment variables in the service dashboard:
  - `DATABASE_URL`: the managed PostgreSQL URL. Use the `postgresql+psycopg://` SQLAlchemy scheme; if the provider gives a `postgres://` or `postgresql://` URL, change its scheme to `postgresql+psycopg://`.
  - `JWT_SECRET`: a randomly generated value of at least 32 characters.
  - `CORS_ORIGINS`: temporarily set this to a placeholder; replace it with the Vercel production origin after the first deployment.
  - `OPENAI_API_KEY`: optional, only needed for the AI Resume Builder. Keep this secret on the backend.
  - `OPENAI_MODEL`: optional; defaults to `gpt-4.1-mini`.

Deploy the service and test its health endpoint in PowerShell:

```powershell
Invoke-RestMethod 'https://YOUR-BACKEND-HOST/api/health'
```

It should return a healthy status. Use the backend's origin (for example, `https://your-api.onrender.com`) in the next step—not the health URL.

### 4. Deploy the frontend to Vercel with the CLI

Install the Vercel CLI once, then link and deploy from the `frontend` directory. When prompted, log in, select your Vercel account, and create a project if needed.

```powershell
npm install --global vercel
Set-Location 'C:\Users\YOUR_NAME\Downloads\ai-resume-matcher\frontend'
npm install
npm run build
vercel login
vercel link
vercel env add VITE_API_URL production
```

When `vercel env add` prompts for the value, enter the backend **origin only**, for example `https://your-api.onrender.com` (no trailing slash and no `/api`). Then deploy:

```powershell
vercel --prod
```

The frontend reads `VITE_API_URL` at build time and appends `/api` automatically. If you change the variable later, redeploy with `vercel --prod`. To make pushes to GitHub deploy automatically, connect the Vercel project to the same repository in the Vercel dashboard and set its **Root Directory** to `frontend`; retain the same build command (`npm run build`) and output directory (`dist`).

### 5. Allow the deployed site in backend CORS

Copy the production origin shown by Vercel, such as `https://your-project.vercel.app`. In the backend service's environment settings, set `CORS_ORIGINS` to that exact origin, without a trailing slash, then restart/redeploy the backend. Add your custom domain's origin too if you use one; comma-separated origins are supported.

### 6. Test the complete deployment

Open the Vercel production URL and test account registration, sign-in, resume upload/parsing, matching, and PDF/DOCX export. If API calls fail, confirm that `VITE_API_URL` is the backend origin and that `CORS_ORIGINS` exactly matches the Vercel site origin. Check backend health directly with `Invoke-RestMethod 'https://YOUR-BACKEND-HOST/api/health'`.

For local development, leave `VITE_API_URL` unset: Vite's existing proxy continues to send `/api` requests to `http://127.0.0.1:8000`.

## Keep the app available on a VPS

For continuous public access, use an always-on VPS plan (not a free service that sleeps). These steps assume a Linux VPS, a domain name, and Docker Compose:

1. Point the domain's DNS A record to the VPS public IP. Allow inbound SSH, HTTP (80), and HTTPS (443) in the VPS firewall and provider firewall.
2. Install Docker Engine and the Compose plugin using the official instructions for the VPS distribution. Enable Docker at boot, for example on systemd-based distributions:

   ```bash
   sudo systemctl enable --now docker
   ```

3. Clone this project onto the VPS and create `.env` from `.env.example`. Set unique `POSTGRES_PASSWORD` and `JWT_SECRET` values, and set `CORS_ORIGINS` to the exact public origin, such as `https://resume.example.com`. Do not commit or publish `.env`.
4. Install Caddy on the VPS and configure a site for the domain:

   ```caddy
   resume.example.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Replace `resume.example.com` with the domain from step 1. Caddy obtains and renews HTTPS certificates automatically when DNS and ports 80/443 are configured correctly.
5. Start the stack and confirm its health:

   ```bash
   docker compose up --build -d
   docker compose ps
   ```

   Visit `https://resume.example.com/api/health`; the backend should return `{"status":"ok","version":"2.0.0"}`.

The PostgreSQL data is stored in the `postgres_data` Docker volume and survives container replacement, but it is not a backup. Set up regular off-server database backups and test restoring them. Add an external uptime monitor for the HTTPS health URL and configure alerts. Restart policies and monitoring reduce recovery time but do not guarantee zero downtime: VPS outages, maintenance, network failures, and database failures can still interrupt service. High availability requires redundant infrastructure and a separately managed database.

## Advanced matching

Default semantic relevance is offline lexical cosine for zero-download operation. For transformer embeddings, install `backend/requirements-ai.txt`, download/cache the model, and set `SEMANTIC_MODEL=sentence-transformers/all-MiniLM-L6-v2` before starting the backend. This is optional and not pre-bundled in the Docker image. The relevance indicator uses 70% recognized JD skill coverage and 30% similarity; it is heuristic, not a calibrated ATS prediction. Evidence is cited from resume lines. No automated hiring decision is made.

## Rewriting

`POST /api/rewrite` returns *reviewable line-level suggestions* that only clean or clarify existing resume content containing JD-overlapping skills. The candidate explicitly approves each change. This is conservative rewriting, **not an external generative LLM**; it does not fabricate metrics, projects, or experience. More sophisticated language-model rewriting can be added behind a provider integration with factuality checks and user approval.

## Authentication and storage

Passwords use PBKDF2-SHA256 with a per-user salt. Access tokens are signed JWTs valid for 12 hours, stored in browser sessionStorage. Backend routes (except health/register/login) require a bearer token. Only analysis result summaries (including short evidence snippets) are saved in the database, not full original documents. Implement retention/deletion, email verification, account recovery, audit logs, CSRF/XSS hardening and request rate limits before public production use. Never commit `.env`.

## Tests

```bash
cd backend
pytest -q
```

API documentation is available at http://localhost:8000/docs in local development. See `docs/IMPLEMENTATION.md` for scope.

## Generative AI Resume Builder
Set OPENAI_API_KEY and optionally OPENAI_MODEL in .env before starting Docker Compose. For local backend execution export these variables in the backend shell. Open AI Resume Builder after signing in, enter confirmed facts, optional JD and preferences, consent to external processing, generate, review, and approve before transferring to the existing optimizer and PDF/DOCX export. The provider may charge API usage separately. Generated drafts are not persisted by the new endpoint. Model output can contain errors; review every claim. No live provider test has been performed. Existing exports use the original plain-text layout; template selection and per-section regeneration are not yet implemented.
