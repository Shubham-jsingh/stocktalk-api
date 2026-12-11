# Dev vs production environments

This API runs in two isolated GCP setups. **Never share** a database, bucket, or Firebase project between them.

| | **Development (current)** | **Production (Nabz)** |
|---|---------------------------|------------------------|
| GCP project ID | `tradefeedapi` | `nabzprodapi` |
| Region | `asia-south1` | `asia-south1` |
| Cloud Run service | `stocktalk-api` | `nabz-api` |
| Cloud SQL instance | `stocktalk-db` | `nabz-db` |
| SQL connection name | `tradefeedapi:asia-south1:stocktalk-db` | `nabzprodapi:asia-south1:nabz-db` |
| PostgreSQL database | `stocktalk` | `nabz` |
| PostgreSQL user | `stocktalk` | `nabz` |
| GCS bucket | `stocktalk-uploads` | `nabz-uploads` |
| Artifact Registry (Docker) | `stocktalk` | `nabz` |
| Firebase project ID (typical) | `tradefeed-2e60a` | `nabzprodapi` (or your Firebase project ID; update `cloudbuild.prod.yaml` if different) |
| Cloud Build config | `cloudbuild.yaml` | `cloudbuild.prod.yaml` |
| Secret Manager (DB password) | `stocktalk-db-password` | `nabz-db-password` |
| `DB_SYNCHRONIZE` on Cloud Run | `false` | `false` |

## Deploy commands

```bash
# Dev
gcloud builds submit --config cloudbuild.yaml --project=tradefeedapi

# Prod
gcloud builds submit --config cloudbuild.prod.yaml --project=nabzprodapi
```

Each deploy builds a container image, pushes it to Artifact Registry, and updates Cloud Run with:

- Cloud SQL attachment (`--add-cloudsql-instances`)
- `INSTANCE_CONNECTION_NAME` and other non-secret env vars
- `DB_PASSWORD` from Secret Manager (not stored in git)

## Migrations and seed

Run from your laptop via [Cloud SQL Auth Proxy](https://cloud.google.com/sql/docs/postgres/sql-proxy), not from Cloud Run.

| | Dev proxy | Prod proxy |
|---|-----------|------------|
| Command | `cloud-sql-proxy tradefeedapi:asia-south1:stocktalk-db --port 5432` | `cloud-sql-proxy nabzprodapi:asia-south1:nabz-db --port 5433` |
| Env | See `.env.example` | See `.env.nabz.example` |
| Migrate | `npm run migration:run:prod` | same |
| Seed CSV data | `npm run seed:prod` (truncates stocks/sectors) | same (prod only when intended) |

Full one-time prod bootstrap and command explanations: **`docs/setup.md`**.

Migration workflow details: **`docs/production-migrations.md`**.