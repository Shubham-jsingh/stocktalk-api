# Nabz production setup (GCP + Cloud Run + Cloud SQL)

This guide creates **production** in GCP project **`nabzprodapi`** with **Nabz** naming (`nabz-api`, `nabz-db`, `nabz-uploads`, …). Your existing **`tradefeedapi`** project stays **development** until you migrate it to Nabz naming later.

**Secrets never belong in git.** Use Secret Manager and a local env file ignored by git.

Quick reference table: **`docs/environments.md`**.

---

## Values you write vs values already chosen

### Already fixed (do not change unless you renamed resources)

These names are baked into **`cloudbuild.prod.yaml`**, **`docs/environments.md`**, and most commands below:

| Kind | Production value | Dev value (existing) |
|------|------------------|----------------------|
| GCP project ID | `nabzprodapi` | `tradefeedapi` |
| Region | `asia-south1` | `asia-south1` |
| Cloud Run service | `nabz-api` | `stocktalk-api` |
| Cloud SQL instance | `nabz-db` | `stocktalk-db` |
| SQL connection name | `nabzprodapi:asia-south1:nabz-db` | `tradefeedapi:asia-south1:stocktalk-db` |
| DB name / user | `nabz` / `nabz` | `stocktalk` / `stocktalk` |
| GCS bucket | `nabz-uploads` | `stocktalk-uploads` |
| Docker repo in Artifact Registry | `nabz` | `stocktalk` |
| Secret Manager secret name | `nabz-db-password` | `stocktalk-db-password` |

### You must provide (write these yourself)

| Placeholder | Where you get it | Used in |
|-------------|------------------|---------|
| **`BILLING_ACCOUNT_ID`** | Output of `gcloud billing accounts list` (column `ACCOUNT_ID`, looks like `012345-6789AB-CDEF01`) | Phase 1 — link billing to `nabzprodapi` |
| **`CHOOSE_STRONG_PASSWORD`** | You invent a strong password; save in a password manager | Phase 3 — SQL user `nabz`; Phase 4 — Secret Manager `nabz-db-password`; Phase 7 — `export DB_PASSWORD=...` for migrations. **Must be the same password** for SQL user and secret. |
| **`YOUR_DEV_DB_PASSWORD`** | Your existing Cloud SQL password for dev (`stocktalk` user on `stocktalk-db`) | Phase 9 — secret `stocktalk-db-password` in project `tradefeedapi` (one-time, if not created yet). Not written in this repo. |
| **`/path/to/stocktalk-api`** | Absolute path to this git repo on your Mac | Phase 0, 7 — `cd` before `npm` |
| **`your-firebase-project-id`** | Firebase Console → Project settings → **Project ID** (prod) | Phase 6 & deploy **only if** it is **not** `nabzprodapi`. Default in `cloudbuild.prod.yaml` is `nabzprodapi`. |
| **`gs://nabz-uploads`** vs **`gs://nabz-uploads-prod`** | Try `nabz-uploads` first; if GCP says name taken, pick another globally unique name and update `cloudbuild.prod.yaml` (`_GCS_BUCKET`) + Phase 5 commands | Phase 5 |
| **`db-custom-2-3840`** (SQL tier) | Optional — smaller/cheaper tier if you want (Console or `gcloud sql tiers list`) | Phase 3 |

### Filled in by commands (you copy, not type from memory)

| Value | How you get it |
|-------|----------------|
| **`PROJECT_NUMBER`** | `gcloud projects describe nabzprodapi --format='value(projectNumber)'` — used in IAM blocks; scripts set `PROJECT_NUMBER=$(...)` for you. |
| **Cloud Run URL** | `gcloud run services describe nabz-api ... --format='value(status.url)'` — put this in the **prod Android** app as API base URL. |
| **Connection name** | Should match `nabzprodapi:asia-south1:nabz-db`; confirm with `gcloud sql instances describe nabz-db ...`. |

### Commands with no placeholders

These use only fixed names; run as written (after `gcloud auth login` and correct `--project`):

- Enable APIs (Phase 1)
- Create Artifact Registry repo `nabz`
- Most `gcloud builds submit` / `cloud-sql-proxy` lines
- Prod deploy: `gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi` (unless you override Firebase ID)

### Legend in command blocks

- **`ALL_CAPS`** = replace with your value before running.
- **`$PROJECT_NUMBER` / `$RUNTIME_SA`** = set by the shell lines above the block; run the block top to bottom.
- **No placeholder** = literal; run unchanged.

### One-time checklist (prod)

1. [ ] `BILLING_ACCOUNT_ID` linked to `nabzprodapi`
2. [ ] `CHOOSE_STRONG_PASSWORD` set on SQL user **and** same value in Secret Manager `nabz-db-password`
3. [ ] Firebase prod project created; note Firebase **Project ID** (update `cloudbuild.prod.yaml` or `--substitutions` if ≠ `nabzprodapi`)
4. [ ] GCS bucket created (note final bucket name if not `nabz-uploads`)
5. [ ] Migrations run via proxy with `DB_PASSWORD='CHOOSE_STRONG_PASSWORD'`
6. [ ] `gcloud builds submit ... cloudbuild.prod.yaml` succeeded
7. [ ] Android prod flavor: **Cloud Run URL** + prod **`google-services.json`**

---

## What you are creating

```mermaid
flowchart LR
  Android --> Firebase
  Android --> CloudRun[nabz-api Cloud Run]
  CloudRun --> CloudSQL[(nabz-db Cloud SQL)]
  CloudRun --> GCS[nabz-uploads bucket]
  CloudBuild --> ArtifactRegistry[nabz Docker repo]
  CloudBuild --> CloudRun
```

---

## Phase 0 — Tools and repo

| Command | What it does |
|---------|----------------|
| `gcloud version` | Confirms Google Cloud CLI is installed. |
| `gcloud auth login` | Opens browser login for your Google account. |
| `gcloud auth application-default login` | ADC for Firebase Admin when you run the API locally. |
| `brew install cloud-sql-proxy` | Installs the proxy used for migrations from your Mac. |

From the repo root, dependencies for local builds/migrations:

```bash
cd /path/to/stocktalk-api
npm ci
```

---

## Phase 1 — GCP project `nabzprodapi`

GCP **project IDs** must be **6–30 characters** (lowercase letters, digits, hyphens). Short IDs like `nabz` are invalid; this project uses **`nabzprodapi`**.

If you already created the project, skip `projects create` and run billing link + `config set` only.

| Command | What it does |
|---------|----------------|
| `gcloud projects create nabzprodapi --name="Nabz Prod"` | Creates project ID `nabzprodapi` (skip if it already exists). |
| `gcloud billing accounts list` | Lists billing accounts (need one ID). |
| `gcloud billing projects link nabzprodapi --billing-account=BILLING_ACCOUNT_ID` | Enables billable resources on the project. **You write:** `BILLING_ACCOUNT_ID`. |
| `gcloud config set project nabzprodapi` | Makes `nabzprodapi` the default for following `gcloud` commands. |

Enable APIs (Cloud Run, SQL, build, registry, storage, secrets, IAM):

```bash
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  iam.googleapis.com \
  --project=nabzprodapi
```

**What it does:** Turns on the services Cloud Build, Cloud Run, Cloud SQL, and GCS need in this project.

---

## Phase 2 — Artifact Registry (Docker images)

| Command | What it does |
|---------|----------------|
| `gcloud artifacts repositories create nabz --repository-format=docker --location=asia-south1 --description="Nabz API images" --project=nabzprodapi` | Creates the `nabz` Docker repository referenced by `cloudbuild.prod.yaml`. |
| `gcloud auth configure-docker asia-south1-docker.pkg.dev` | Lets Docker push to Artifact Registry from your machine (optional for manual pushes). |

Images will be stored as:

`asia-south1-docker.pkg.dev/nabzprodapi/nabz/nabz-api:<tag>`

---

## Phase 3 — Cloud SQL `nabz-db`

Postgres 16 defaults to **Enterprise Plus**, which does **not** accept `db-custom-*` machine types (that is why `db-custom-2-3840` fails).

**Option A — recommended (Cloud SQL Enterprise, 2 vCPU / ~3.75 GiB RAM):**

```bash
gcloud sql instances create nabz-db \
  --database-version=POSTGRES_16 \
  --edition=enterprise \
  --region=asia-south1 \
  --cpu=2 \
  --memory=3840MB \
  --storage-auto-increase \
  --project=nabzprodapi
```

**Option B — Enterprise Plus (what Postgres 16 uses if you omit `--edition`):** use a **predefined** tier, not `db-custom-*`:

```bash
gcloud sql instances create nabz-db \
  --database-version=POSTGRES_16 \
  --edition=enterprise-plus \
  --region=asia-south1 \
  --tier=db-perf-optimized-N-2 \
  --storage-auto-increase \
  --project=nabzprodapi
```

List other tiers: `gcloud sql tiers list --filter=region:asia-south1`.

| Command | What it does |
|---------|----------------|
| `gcloud sql databases create nabz --instance=nabz-db --project=nabzprodapi` | Creates database `nabz` inside the instance. |
| `gcloud sql users create nabz --instance=nabz-db --password='CHOOSE_STRONG_PASSWORD' --project=nabzprodapi` | Creates SQL user `nabz`. **You write:** `CHOOSE_STRONG_PASSWORD` (reuse in Secret Manager + migrations). |

Connection name (used by Cloud Run and proxy):

```bash
gcloud sql instances describe nabz-db --project=nabzprodapi --format='value(connectionName)'
# Expected: nabzprodapi:asia-south1:nabz-db
```

Enable automated backups (recommended via Console: **SQL → nabz-db → Backups**).

---

## Phase 4 — Secret Manager (DB password for Cloud Run)

Cloud Build deploys with `--set-secrets=DB_PASSWORD=nabz-db-password:latest`. Create the secret once:

```bash
# Replace with your real password; do not commit this command to shell history in shared machines if possible.
printf '%s' 'CHOOSE_STRONG_PASSWORD' | gcloud secrets create nabz-db-password \
  --data-file=- \
  --project=nabzprodapi
```

| Command | What it does |
|---------|----------------|
| `gcloud secrets create nabz-db-password --data-file=-` | Stores the DB password in Secret Manager. |
| Later: `gcloud secrets versions add nabz-db-password --data-file=-` | Rotates the password (then update SQL user + redeploy). |

Grant the **Cloud Run runtime** service account access to read the secret:

```bash
PROJECT_NUMBER=$(gcloud projects describe nabzprodapi --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud secrets add-iam-policy-binding nabz-db-password \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/secretmanager.secretAccessor" \
  --project=nabzprodapi
```

Grant the **Cloud Build** service account permission to deploy and to attach that secret to Cloud Run:

```bash
CLOUD_BUILD_SA="${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"

gcloud projects add-iam-policy-binding nabzprodapi \
  --member="serviceAccount:${CLOUD_BUILD_SA}" \
  --role="roles/run.admin"

gcloud projects add-iam-policy-binding nabzprodapi \
  --member="serviceAccount:${CLOUD_BUILD_SA}" \
  --role="roles/iam.serviceAccountUser"

gcloud secrets add-iam-policy-binding nabz-db-password \
  --member="serviceAccount:${CLOUD_BUILD_SA}" \
  --role="roles/secretmanager.secretAccessor" \
  --project=nabzprodapi
```

**What it does:** Cloud Build can deploy `nabz-api` and map `DB_PASSWORD` from Secret Manager into the container environment.

---

## Phase 5 — GCS bucket `nabz-uploads`

| Command | What it does |
|---------|----------------|
| `gcloud storage buckets create gs://nabz-uploads --location=asia-south1 --uniform-bucket-level-access --project=nabzprodapi` | Creates the prod uploads bucket. **You may need** a different bucket name if `nabz-uploads` is taken; then update `cloudbuild.prod.yaml` `_GCS_BUCKET`. |
| `gcloud storage buckets update gs://nabz-uploads --cors-file=config/gcs-cors.json --project=nabzprodapi` | Allows Android `PUT` to signed URLs from the app. |

Grant the Cloud Run service account object access and token creator (for signed URLs):

```bash
PROJECT_NUMBER=$(gcloud projects describe nabzprodapi --format='value(projectNumber)')
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"

gcloud storage buckets add-iam-policy-binding gs://nabz-uploads \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/storage.objectAdmin" \
  --project=nabzprodapi

gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/iam.serviceAccountTokenCreator" \
  --project=nabzprodapi

gcloud projects add-iam-policy-binding nabzprodapi \
  --member="serviceAccount:${RUNTIME_SA}" \
  --role="roles/cloudsql.client"
```

**What it does:** `nabz-api` can upload via signed URLs and connect to Cloud SQL over the Unix socket.

---

## Phase 6 — Firebase (production)

1. In [Firebase Console](https://console.firebase.google.com/), create a **production** Firebase project (often linked to `nabzprodapi` or a dedicated ID).
2. Enable the same sign-in providers as dev (e.g. Google).
3. Register the **production** Android app (or flavor) and download `google-services.json`.
4. Note the **Firebase project ID** (may differ from `nabzprodapi`). If it differs, change `_FIREBASE_PROJECT_ID` in `cloudbuild.prod.yaml` or override at build time:

```bash
gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi \
  --substitutions=_FIREBASE_PROJECT_ID=your-firebase-project-id
```

Grant the Cloud Run runtime service account permission to verify ID tokens (e.g. **Firebase Admin** or **Service Account Token Creator** + Firebase IAM as you use for dev).

---

## Phase 7 — Database migrations (before first prod traffic)

Do **not** rely on `DB_SYNCHRONIZE=true` in production.

**Terminal 1 — proxy to prod SQL:**

```bash
cloud-sql-proxy nabzprodapi:asia-south1:nabz-db --port 5433
```

**Terminal 2 — apply migrations:**

```bash
cd /path/to/stocktalk-api

export DB_HOST=127.0.0.1
export DB_PORT=5433
export DB_USERNAME=nabz
export DB_PASSWORD='CHOOSE_STRONG_PASSWORD'
export DB_NAME=nabz
unset INSTANCE_CONNECTION_NAME

npm run migration:show:prod
```

| Command | What it does |
|---------|----------------|
| `migration:show:prod` | Lists which TypeORM migrations are pending on the DB you pointed at. |
| `npm run migration:run:prod` | Applies all pending migrations to `nabz` (starts with `InitialSchema` on empty DB). |

Optional — load sectors/stocks CSV ( **destructive**: truncates `stocks`, `sectors`, `stock_sectors` ):

```bash
npm run seed:prod
```

---

## Phase 8 — Deploy API to Cloud Run (`nabz-api`)

**Prerequisite:** Phase 7 migrations must succeed first. With `DB_SYNCHRONIZE=false`, an empty database has no `stocks` table; startup seeding in `StocksService` queries that table and the process exits before binding port **8080**. Cloud Run then shows *"failed to start and listen on PORT=8080"* even though the real error in logs is `relation "stocks" does not exist` (Postgres `42P01`).

From repo root:

```bash
gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi
```

**What this does (defined in `cloudbuild.prod.yaml`):**

1. **Docker build** — builds the NestJS app image from the `Dockerfile`.
2. **Docker push** — pushes to `asia-south1-docker.pkg.dev/nabzprodapi/nabz/nabz-api:$SHORT_SHA` and `:latest`.
3. **`gcloud run deploy nabz-api`** — deploys that image and sets:
   - `--add-cloudsql-instances=nabzprodapi:asia-south1:nabz-db`
   - Env: `INSTANCE_CONNECTION_NAME`, `DB_SYNCHRONIZE=false`, `GCS_BUCKET_NAME=nabz-uploads`, `FIREBASE_PROJECT_ID`, `DB_USERNAME=nabz`, `DB_NAME=nabz`
   - Secret: `DB_PASSWORD` from `nabz-db-password:latest`

Get the public URL:

```bash
gcloud run services describe nabz-api \
  --region=asia-south1 \
  --project=nabzprodapi \
  --format='value(status.url)'
```

Smoke test:

```bash
curl "$(gcloud run services describe nabz-api --region=asia-south1 --project=nabzprodapi --format='value(status.url)')/api/health"
```

Point the **production** Android build to this base URL and the prod `google-services.json`.

---

## Phase 9 — Development deploy (unchanged project)

Dev still uses `tradefeedapi` and `cloudbuild.yaml` (legacy `stocktalk-*` names):

```bash
gcloud builds submit --config cloudbuild.yaml --project=tradefeedapi
```

Before the first dev deploy with the updated `cloudbuild.yaml`, create Secret Manager secret `stocktalk-db-password` with **YOUR_DEV_DB_PASSWORD** (your existing dev Cloud SQL password) and grant the same IAM roles as prod (runtime + Cloud Build) in project `tradefeedapi`:

```bash
# **You write:** YOUR_DEV_DB_PASSWORD (same as dev stocktalk SQL user today)
printf '%s' 'YOUR_DEV_DB_PASSWORD' | gcloud secrets create stocktalk-db-password \
  --data-file=- \
  --project=tradefeedapi
```

Then add the same IAM bindings as Phase 4 / 5, but `--project=tradefeedapi` and secret name `stocktalk-db-password`.

Dev proxy for migrations:

```bash
cloud-sql-proxy tradefeedapi:asia-south1:stocktalk-db --port 5432
```

---

## Phase 10 — Ongoing workflow

| Task | Production | Development |
|------|------------|-------------|
| Deploy | `gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi` | `gcloud builds submit --config cloudbuild.yaml --project=tradefeedapi` |
| Migrations | Proxy `nabzprodapi:asia-south1:nabz-db` port `5433`, env per `.env.nabz.example` | Proxy `tradefeedapi:asia-south1:stocktalk-db` port `5432` |
| Android API base URL | Cloud Run URL of `nabz-api` | Cloud Run URL of `stocktalk-api` |

**Suggested git flow:** merge to `main` → prod deploy; `develop` → dev deploy (wire Cloud Build triggers when ready).

---

## Phase 11 — Optional: Cloud Build triggers

In GCP Console → **Cloud Build → Triggers**:

- **Dev trigger:** branch `develop`, config `cloudbuild.yaml`, project `tradefeedapi`.
- **Prod trigger:** branch `main`, config `cloudbuild.prod.yaml`, project `nabzprodapi`.

Each run uses the substitutions in the yaml file unless you override them.

---

## Files added or changed in this repo

| File | Purpose |
|------|---------|
| `cloudbuild.yaml` | Dev deploy + Cloud SQL + env + `DB_PASSWORD` secret mapping |
| `cloudbuild.prod.yaml` | Prod `nabzprodapi` defaults (`nabz-api`, `nabz-db`, `nabz-uploads`, …) |
| `docs/environments.md` | Short dev vs prod table |
| `docs/setup.md` | This guide |
| `.env.nabz.example` | Template for local proxy + prod DB (no secrets committed) |

---

## Troubleshooting

| Symptom | Check |
|---------|--------|
| Deploy fails on secret | Secret `nabz-db-password` exists; Cloud Build SA has `secretAccessor`. |
| `connection refused` on Cloud Run | `INSTANCE_CONNECTION_NAME` set; `--add-cloudsql-instances` matches; runtime SA has `cloudsql.client`. |
| Firebase `UNAUTHORIZED` | `FIREBASE_PROJECT_ID` matches the project that issued the Android token; runtime SA can call Firebase Admin. |
| GCS signed URL fails | Bucket CORS applied; runtime SA has `objectAdmin` + `serviceAccountTokenCreator`. |
| Migration fails locally | Proxy running; `unset INSTANCE_CONNECTION_NAME`; correct port (`5433` prod). |
| Cloud Run: *failed to listen on PORT=8080* | Check Logs → often `relation "stocks" does not exist`. Run `npm run migration:run:prod` against prod SQL, then redeploy. |
| Cloud Run: *not authenticated* on URL | Run `gcloud run services add-iam-policy-binding nabz-api --region=asia-south1 --project=nabzprodapi --member=allUsers --role=roles/run.invoker` if deploy warned about IAM. |

---

## Renaming dev to Nabz later (optional)

When you are ready to drop `stocktalk-*` in dev: create `nabz-dev` (or rename resources), duplicate the prod steps with dev-sized SQL tier, and switch `cloudbuild.yaml` substitutions to Nabz names. Until then, **dev = tradefeedapi**, **prod = nabzprodapi**.