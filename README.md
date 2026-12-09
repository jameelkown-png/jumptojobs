# Meridian Career Agent — Personal AI Job Application Platform

A full-stack personal AI recruitment assistant built to analyze any job link or description, tailor an independent ATS-friendly Modern Corporate resume grounded strictly in your verified Master Career Profile, export downloadable PDF and DOCX documents, generate personalized cover letters, prepare human-approved screening answers, track every application across 9 pipeline stages, and generate STAR interview guides.

---

## Core Architecture

- **Frontend**: React 19 + TypeScript + Tailwind CSS (Executive Editorial Light workspace with 8 dashboard sections).
- **Backend**: Express + TypeScript (`server.ts`) serving both authenticated `/api/*` endpoints and Vite/static frontend assets on port `3000`.
- **Database**: Cloud SQL for PostgreSQL via Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`, `src/db/repository.ts`) storing separate relational records per user, master profile, job opportunity, versioned tailored resume, cover letter, application preparation draft, and interview guide.
- **Authentication**: Firebase Authentication (Google Sign-In) with server-side ID token verification (`firebase-admin`) and strict per-user data ownership checks on every protected route.
- **AI Engine**: Server-side `@google/genai` (`gemini-4-hydrogen`) using structured JSON schemas for CV parsing, job analysis, independent resume tailoring, estimated ATS compatibility scoring, cover letter writing, screening Q&A preparation, and STAR interview prep.
- **Document Generation**: Programmatic server-side binary PDF (`pdfkit`) and editable DOCX (`docx`) rendering in a clean Modern Corporate single-column sans-serif layout with `FirstName_LastName_Company_JobTitle_CV.pdf/.docx` file naming.

---

## Environment Variables

Secrets are managed server-side and never exposed to the browser bundle:

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini API key for AI job analysis, CV parsing, tailoring, and cover letters. |
| `SQL_HOST` | Cloud SQL Auth Proxy Unix socket path / host. |
| `SQL_DB_NAME` | PostgreSQL database name. |
| `SQL_USER` | Runtime application PostgreSQL user (read/write). |
| `SQL_PASSWORD` | Runtime application PostgreSQL password. |
| `SQL_ADMIN_USER` | Admin PostgreSQL user used exclusively by Drizzle Kit migrations (`src/db/drizzle.config.ts`). |
| `SQL_ADMIN_PASSWORD` | Admin PostgreSQL password for schema updates. |
| `PORT` | Server listening port (defaults to `3000`). |

Firebase client/admin project configuration is stored in `firebase-applet-config.json`.

---

## Local Development & Deployment

```bash
# Install dependencies
npm install

# Run full-stack development server (Express + Vite middleware on port 3000)
npm run dev

# Type-check codebase
npm run lint

# Build production frontend bundle
npm run build

# Start production server
NODE_ENV=production npm start
```

---

## Important Limitations & Ethical Safeguards

1. **Job Portal Access Restrictions**: LinkedIn, Naukri, Indeed, and some ATS portals enforce login sessions, JavaScript-only rendering, or anti-bot protections. When automated retrieval is blocked, the platform never fabricates requirements—it explicitly asks you to paste the job description text so tailoring remains 100% accurate.
2. **Estimated ATS Compatibility Score**: Scores displayed out of 100 are transparent estimates calculated by comparing your Master Career Profile against extracted job requirements and target markets (`India` and `US, UK, and Europe Remote`). They are not official scores from an employer's proprietary ATS.
3. **Human-in-the-Loop Application Assistant**: The platform prepares truthful screening answers, highlights missing personal details (such as notice period or expected CTC) for your input, pairs the exact job-specific CV, and opens the employer's application link. It never bypasses logins/CAPTCHAs and never submits an application without your explicit approval.
4. **Factual Integrity Policy**: Tailored resumes are generated independently per job from your Master Career Profile without overwriting your Master Resume and without inventing employers, dates, credentials, skills, or metrics.
