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
npm ci --onnxruntime-node-install-cuda=skip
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

Import the same GitHub repository into two Vercel projects. Use `frontend` as the root for the Vite site and `backend` as the root for the FastAPI API. Each has its own `vercel.json`. No Docker is needed for either Vercel deployment.

1. Connect a managed PostgreSQL database to the API project. Set `DATABASE_URL` to its PostgreSQL connection string or connect Neon through Vercel with the `RESUMEIQ_NEON` prefix. The API creates its tables on startup.
2. Set `JWT_SECRET` on the API project to a randomly generated secret of at least 32 characters. Set `CORS_ORIGINS` to the exact public frontend origin, with no trailing slash.
3. Deploy the API and verify `GET /api/health` returns `{"status":"ok","version":"2.0.0"}`.
4. Set `VITE_API_URL` on the frontend project to the exact API origin without `/api`. Deploy the frontend, then register, sign in, and test matching. Vite reads this variable at build time, so redeploy the frontend after changing it.

Vercel applies a default request limit of 4.5 MB including multipart overhead. For larger resume files, paste the document text or configure a larger request body on the API project if the plan supports it.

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

Default semantic relevance is offline lexical cosine for zero-download operation. For transformer embeddings, install `backend/requirements-ai.txt`, download/cache the model, and set `SEMANTIC_MODEL=sentence-transformers/all-MiniLM-L6-v2` before starting the backend. This is optional and not pre-bundled in the Docker image. The relevance indicator uses 70% recognized JD skill coverage and 30% similarity, with half credit for skills listed without supporting work evidence; it is heuristic, not a calibrated ATS prediction. Evidence is cited from resume lines. No automated hiring decision is made.

## Rewriting

`POST /api/rewrite` returns *reviewable line-level suggestions* that only clean or clarify existing resume content containing JD-overlapping skills. The candidate explicitly approves each change. This is conservative rewriting, **not an external generative LLM**; it does not fabricate metrics, projects, or experience. More sophisticated language-model rewriting can be added behind a provider integration with factuality checks and user approval.

## Authentication and storage

Passwords use PBKDF2-SHA256 with a per-user salt. Access tokens are signed JWTs valid for 12 hours, stored in browser sessionStorage. Backend routes (except health/register/login) require a bearer token. Only analysis result summaries (including short evidence snippets) are saved in the database, not full original documents. Implement retention/deletion, email verification, account recovery, audit logs, CSRF/XSS hardening and request rate limits before public production use. Never commit `.env`.

## Tests

```bash
cd backend
python -m pip install pytest httpx
python -m pytest -q
```

API documentation is available at http://localhost:8000/docs in local development. See `docs/IMPLEMENTATION.md` for scope.

## AI Resume Builder

The builder runs a quantized MiniLM model in the browser to rank confirmed candidate details against the target role and job description. It formats relevant details into an editable resume and rewrites common first-person notes as action bullets. The initial model download requires internet access. Generation requires no provider account or API key.

The builder flags recognized job skills for the candidate to confirm. When there is no completed project, it suggests a portfolio project separately. After completing it, the candidate can enter the actual work and results under **Completed projects**. The candidate reviews the draft before transferring it to the optimizer for PDF or DOCX export.

### Resume layout

The optimizer preview and PDF and DOCX exports use a classic single-column
layout inspired by the [Harvard College Bullet Point Resume Template](https://careerservices.fas.harvard.edu/resources/bullet-point-resume-template/).
The layout uses the candidate's own text, with a centered name and contact block,
ruled section headings, and indented accomplishment bullets.

### Portfolio project ideas

After matching a resume or generating a draft, use **Find project ideas** to
rank independent briefs against the target role, job description and resume
skills. The browser model ranks public references from providers including
Gusto, Microsoft, Google and AWS. Choose a time budget to adjust the scope.
Provider names credit public reference material. Add a structured plan in one click under **Proposed Portfolio Projects**, or
record completed work with its actual results and optional completion date.
Matching and rewrites exclude proposed projects from skill evidence.

## Saved work and public deployment checks

- **My Resumes** stores only versions that the user explicitly saves. Open a version in the optimizer, compare two versions, or delete a saved resume and its versions. Match history has its own deletion controls.
- **Applications** links a company, role, stage, interview date and job description to saved resume versions.
- **Portfolio Workspace** tracks project milestones, actual results and a repository or demo link.
- **Resume templates** include Classic, Compact and Early career. The PDF preview uses the export renderer so it shows actual page breaks.
- **Import review** shows recognized sections before matching. English OCR for scanned PDFs runs in the browser and supports up to five pages per scan. Review the recognized text before using it.
- **Account recovery** uses a one-time code created from the profile menu. Store the code privately. A successful reset invalidates existing sessions.
- **Deployment checks** include request limits, a database-aware readiness endpoint at `/api/ready`, and GitHub Actions tests for the API, frontend build, and the browser signup/upload/tailor/save/export flow.
