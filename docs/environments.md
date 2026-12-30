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
| Firebase project ID (typical) | `tradefeedapi` | `nabzprodapi` (or your Firebase project ID; update `cloudbuild.prod.yaml` if different) |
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

## X (Twitter) ads: install and sign-up reporting

`POST /ads/install` and `POST /ads/sign-up` pass the event and the phone's advertising ID to
[X's App Conversion API](https://docs.x.com/x-ads-api/measurement/app-conversions). Nothing is
stored. They do nothing until both settings below exist, so set them on **production only**.

1. In X Ads Manager → Events manager → **Manage App Events** → **X App Conversion API**, connect
   `com.baazar247.nabz` and generate the access token (shown once).
2. Still there, choose the app, click **Add event** and create **Sign up** (`SIGN_UP`).
3. Save the token as a secret. Paste it when the command waits, then press Enter and Ctrl-D:

   ```bash
   gcloud secrets create nabz-x-app-conversion-token --data-file=- --project=nabzprodapi
   ```

4. Give the Cloud Run runtime and Cloud Build service accounts access to it, with the same two
   `add-iam-policy-binding` commands `docs/setup.md` uses for `nabz-db-password`.
5. Once this code is deployed, turn it on. `X_ADS_ACCOUNT_ID` is the ID after `/accounts/` in
   the request X shows in its setup window:

   ```bash
   gcloud run services update nabz-api --region=asia-south1 --project=nabzprodapi --update-env-vars=X_ADS_ACCOUNT_ID=YOUR_X_ADS_ACCOUNT_ID --update-secrets=X_APP_CONVERSION_TOKEN=nabz-x-app-conversion-token:latest
   ```

Later deploys keep both settings. After a new install, the Install event in Events manager
turns **Active**. To stop sending, remove `X_ADS_ACCOUNT_ID`.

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