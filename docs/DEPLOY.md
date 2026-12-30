# Going live

Online since 29 December 2026. A release changes a real shop, so the owner of this repository decides when.

- Tested before the first release: the app's image was built and run. The backup scripts, the migration and `npm run owner` were run on a local PostgreSQL 16, also with an admin account that is not a superuser, as on Supabase. `ops/cloud.sh` was run against a stand-in for `gcloud`, so its order and inputs are checked, but not Google's answers.

The plan: the app on Google Cloud Run and the database on Supabase, both in Mumbai. A copy of the database goes to Google Cloud Storage at each release, and whenever someone runs `backup`. There is **no timer**: the owner of this repository did not want one. `ops/cloud.sh` does all the Google part. It needs only `gcloud` and `git`: no Docker and no Node, because the images are built and the database is changed on Google's side. It never changes the computer's own `gcloud` settings.

## 0. Accounts

- **Google Cloud:** a personal project with billing on, and a budget alert. The script refuses a project that belongs to an organization, so the shop's data cannot land in an employer's account by mistake.
- **Supabase:** a project in **Mumbai (ap-south-1)**. The free plan is enough to try it out. Free projects pause after a week without use and have no daily backups, so **move to the Pro plan before the first real bill**.

In the Supabase project:

1. Turn the **Data API off** (Data API page, "Enable Data API"). The app does not use it. The migration also takes away its rights.
2. Database settings: download the root certificate.
3. **Connect**: copy the *Session pooler* address, with `[YOUR-PASSWORD]` left in it. That text is not secret. The direct address only works over IPv6, which Cloud Run may not have.

## 1. The commands

Run from this folder. The first two values are the same every time.

```
export PROJECT=the-project-id ACCOUNT=the-google-account
gcloud auth login $ACCOUNT
```

| | Command | Who | What it does |
|---|---|---|---|
| 1 | `./ops/cloud.sh setup` | anyone, or an agent | Checks the project. Services, accounts, rights, image store, backup bucket |
| 2 | `./ops/cloud.sh secrets "SESSION POOLER ADDRESS" path/to/certificate.crt` | **a person, in their own terminal** | Asks for the database password, hidden, and stores the addresses in Secret Manager |
| 3 | `./ops/cloud.sh release` | anyone, or an agent | Builds, updates the tables, puts the app online, makes a backup, checks the books. Prints the address |
| 4 | `./ops/cloud.sh admin` | **a person, in their own terminal** | Makes the super admin. Asks for a name, phone and password. They then create shops in the app, at `/admin` |
| | `./ops/cloud.sh owner` | **a person, in their own terminal** | Not needed any more: creates a shop without the super admin |
| 5 | `./ops/cloud.sh alerts` | anyone, or an agent | Emails `ACCOUNT` when the app does not open |
| Every week | `./ops/cloud.sh backup` | anyone, or an agent | Makes a backup and checks that every balance and count adds up |

| Once | `./ops/cloud.sh domain SHOPS-NAME ADMIN-NAME` | whoever is signed in to Cloudflare on this computer | Puts both names of our own domain in front of the app. See below |
| Once | `./ops/cloud.sh addresses SHOPS-NAME ADMIN-NAME` | anyone, or an agent | Gives each name its own pages. `addresses off` undoes it |

Each can be run again safely.

**Passwords.** Never in a chat, a command or a file. Steps 2 and 4 (and `owner` and `password`) refuse to run without a person at the keyboard. An agent must not ask for the values, nor read the secrets back. The app's own database login gets a random password that nobody sees. What is typed in step 4 is kept as a secret only until the job has read it.

**Who can read what.** `shop-app` (the app) can read `DATABASE_URL` and the certificate, never the admin address. `shop-tools` (the jobs) can also read the admin address, and can add backups. Nobody can delete a backup in its first 7 days. None is deleted by itself.

`MIN_INSTANCES=1 ./ops/cloud.sh release` keeps the app awake all the time. Without it the first page after a quiet time takes a few seconds, and it costs less.

The owner's Today page warns when the last backup is over 7 days old, and Settings shows its time.

**What can be lost.** Everything since the last backup. On Supabase's free plan that is the last time someone ran `backup` or `release`. On the Pro plan Supabase also makes its own copy every day, so at most about a day.

## Our own domain

Two names: one for owners and workers, one for the super admin. They are settings of the service (`SHOP_HOST`, `ADMIN_HOST`), not in the code. `src/lib/hosts.ts` has the rules.

The domain can be bought anywhere, but its nameservers must be Cloudflare's. If a website or email already uses the domain, copy its DNS records to Cloudflare **before** changing the nameservers, or it stops. `ops/cloudflare/worker.js`, a small Cloudflare Worker, stands at both names and passes each visit to Cloud Run. Cloud Run's own domain mapping is not offered in Mumbai. The free plan allows 100,000 requests a day. An open screen asks for its number three times a minute, so ten devices open for twelve hours use about 22,000. Past the limit, Cloudflare shows an error until midnight UTC.

1. `npx wrangler@4.177.0 login`, by the person whose Cloudflare account has the domain. It opens the browser. This part needs Node. Without it, the same can be done by hand in the Cloudflare dashboard, as the first time: a Worker named `shop-app` with that code, a variable `APP_HOST` with Cloud Run's name, both names under Domains, and its workers.dev address off.
2. `./ops/cloud.sh domain …`. Nothing changes for anyone yet: the old address and both new ones show everything.
3. Try both names. Then `./ops/cloud.sh addresses …`, when the shop is not busy. **Everyone signs in again, and each worker's phone or laptop is added again**, because a sign-in belongs to one address.

After that the address from Google only sends people on to the new names. It must stay, because the Worker uses it. The alert still checks it and follows it to the shops' name, so it also notices when the domain fails. Later releases keep the names.

## 2. Before the first real bill

- [ ] The accountant has seen a printed bill, a credit note and a GST file. Ask about the points marked *check* in RULES.md.
- [ ] Shop details, GST number and the line at the end of the bill are filled in.
- [ ] Every item has an HSN code and the right GST rate.
- [ ] Opening stock and dues are uploaded and compared with the old software.
- [ ] Supabase is on the Pro plan.
- [ ] A backup was restored once into an empty database (below).
- [ ] The printer was tried with a real bill.
- [ ] The first bill number is right. The app starts at 1. If the old software has already used numbers this year, use a letter in front (Shop details), so no number repeats.

## A new version

1. All checks pass, and everything is committed.
2. `./ops/cloud.sh release`. It updates the tables first, so a migration must also work with the version still running.

To go back: `gcloud run services update-traffic shop-app --to-revisions OLD=100 --region asia-south1`.

## Restore a backup

Always into a **new, empty** database. The script refuses any other. This needs Node and the PostgreSQL 17 client on your computer.

```
export DATABASE_ADMIN_URL=<the new database>  DATABASE_URL=<shop_app on it>  DATABASE_CA=...
./ops/restore.sh gs://BUCKET/2026/12/27/….dump
npm run db:migrate      # sets the app's password
npm run books           # must say: The books match
```

Then run steps 2 and 3 above with the new database. The work done since that backup is lost. Its bills are on paper or in WhatsApp and must be typed in again.

`npm run test:backup` does all of this on your computer and compares every row.

## Someone forgot their password

A worker: the owner sets a new PIN under People and phones. The owner: the super admin sets a new password at `/admin`, under Manage. The super admin: `./ops/cloud.sh admin` again with the same phone number, in their own terminal. It sets the new password and signs them out everywhere.

Sources, read in December 2026: [Worker custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), [Cloud Run domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains), [uptime checks and redirects](https://docs.cloud.google.com/monitoring/uptime-checks), [Supabase connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase Data API](https://supabase.com/docs/guides/database/hardening-data-api), [Supabase prices](https://supabase.com/pricing), [Cloud Build accounts](https://docs.cloud.google.com/build/docs/securing-builds/configure-user-specified-service-accounts).
