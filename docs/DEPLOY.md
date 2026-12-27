# Going live

**Not done yet.** Nothing here has been run on a real account. It costs money every month (see step 0), so the owner of the business decides when. Tested so far: the app's image was built and run, and the backup scripts were run against a local PostgreSQL 16. Not tested: the `tools` image (its package servers were blocked where it was written), every Google Cloud and Supabase command below, and the certificate check against Supabase.

The plan: the app on Google Cloud Run and the database on Supabase, both in Mumbai. A copy of the database goes to Google Cloud Storage every hour.

## 0. Accounts and cost

- Supabase, Pro plan. The free plan pauses a project that is not used and has no daily backups.
- Google Cloud with billing on. Look up today's prices first, and set a budget alert.

## 1. Database

1. New Supabase project, region **Mumbai (ap-south-1)**, PostgreSQL 17.
2. Turn the **Data API off** (Data API page, "Enable Data API"). The app does not use it. The migration also takes away its rights.
3. Database settings: download the root certificate. Its text goes in `DATABASE_CA`.
4. From **Connect**, copy the two *shared pooler* addresses. The direct address only works over IPv6, which Cloud Run may not have.

| Setting | Address | User |
|---|---|---|
| `DATABASE_URL` (the app) | transaction mode, port 6543 | `shop_app.PROJECTREF`, with a new long password you make up |
| `DATABASE_ADMIN_URL` (migrations, backup) | session mode, port 5432 | `postgres.PROJECTREF` |

Leave `sslmode` out of both. The app then always encrypts and checks the certificate.

5. On your computer, with those three set: `npm run db:migrate`. It creates the tables and the `shop_app` login.
6. Open the shop: `npm run owner -- create --shop "Shop name" --state 07 --name "Owner" --phone 98XXXXXXXX`. It asks for the password and PIN.

## 2. Google Cloud

```
gcloud config set project PROJECT
gcloud services enable run.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories create shop --repository-format=docker --location=asia-south1
# Secrets: type or paste each value, so it is not kept in the shell history
for s in DATABASE_URL DATABASE_ADMIN_URL DATABASE_CA; do gcloud secrets create $s --data-file=-; done
gcloud iam service-accounts create shop-app
gcloud iam service-accounts create shop-tools
```

Give `shop-app` *Secret Manager Secret Accessor* on `DATABASE_URL` and `DATABASE_CA` only. Give `shop-tools` the same on `DATABASE_ADMIN_URL` and `DATABASE_CA`. The app must never hold the admin address.

Build both images (Cloud Build or a local Docker), then:

```
R=asia-south1-docker.pkg.dev/PROJECT/shop
docker build --target app   -t $R/app:$(git rev-parse --short HEAD) .   && docker push $R/app:$(git rev-parse --short HEAD)
docker build --target tools -t $R/tools:$(git rev-parse --short HEAD) . && docker push $R/tools:$(git rev-parse --short HEAD)

gcloud run deploy shop-app --image $R/app:VERSION --region asia-south1 --service-account shop-app@PROJECT.iam.gserviceaccount.com \
  --set-secrets DATABASE_URL=DATABASE_URL:latest,DATABASE_CA=DATABASE_CA:latest --allow-unauthenticated --min-instances 0 --max-instances 3 --memory 512Mi
```

`--min-instances 0` is cheapest, but the first page after a quiet time takes a few seconds. `1` avoids that and costs more.

## 3. Backup, every hour

1. A bucket in Mumbai: uniform access, no public access, delete files after 90 days (a lifecycle rule), and a retention rule of 7 days so nobody can delete the newest ones. Give `shop-tools` *Storage Object Creator* on it.
2. The job, and its timer (`shop-tools` also needs *Cloud Run Invoker* on the job):

```
gcloud run jobs deploy shop-backup --image $R/tools:VERSION --region asia-south1 --service-account shop-tools@PROJECT.iam.gserviceaccount.com \
  --set-secrets DATABASE_ADMIN_URL=DATABASE_ADMIN_URL:latest,DATABASE_CA=DATABASE_CA:latest --set-env-vars BACKUP_TO=gs://BUCKET --max-retries 2
gcloud scheduler jobs create http shop-backup --location asia-south1 --schedule="15 * * * *" --http-method POST \
  --uri="https://run.googleapis.com/v2/projects/PROJECT/locations/asia-south1/jobs/shop-backup:run" --oauth-service-account-email shop-tools@PROJECT.iam.gserviceaccount.com
```

3. A second job, `shop-books`, from the same image with `--command npm --args run,books`, at 3 at night. It adds up every balance and count.
4. An alert to your email when either job fails, and an uptime check on `/sign-in`.

The owner's Today page also warns when the last backup is over 6 hours old, and Settings shows its time.

## 4. Before the first real bill

- [ ] The accountant has seen a printed bill, a credit note and a GST file. Ask about the points marked *check* in RULES.md.
- [ ] Shop details, GST number and the line at the end of the bill are filled in.
- [ ] Every item has an HSN code and the right GST rate.
- [ ] Opening stock and dues are uploaded and compared with the old software.
- [ ] A backup was restored once into an empty database (below).
- [ ] The printer was tried with a real bill.
- [ ] The first bill number is right. The app starts at 1. If the old software has already used numbers this year, use a letter in front (Shop details), so no number repeats.

## A new version

1. All checks pass.
2. `npm run db:migrate` first, if there is a new migration. It must also work with the version still running.
3. Build and deploy the new image. To go back: `gcloud run services update-traffic shop-app --to-revisions OLD=100 --region asia-south1`.

## Restore a backup

Always into a **new, empty** database. The script refuses any other.

```
export DATABASE_ADMIN_URL=<the new database>  DATABASE_URL=<shop_app on it>  DATABASE_CA=...
./ops/restore.sh gs://BUCKET/2026/12/27/….dump
npm run db:migrate      # sets the app's password
npm run books           # must say: The books match
```

Then point the secrets at the new database and deploy again. At most one hour of work is lost. The bills made in that hour are on paper or in WhatsApp.

`npm run test:backup` does all of this on your computer and compares every row.

## Someone forgot their password

A worker: the owner sets a new PIN under People and phones. The owner: `npm run owner -- password --phone 98XXXXXXXX`.

Sources, read in December 2026: [Supabase connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase Data API](https://supabase.com/docs/guides/database/hardening-data-api), [Cloud Run jobs on a schedule](https://docs.cloud.google.com/run/docs/execute/jobs-on-schedule).
