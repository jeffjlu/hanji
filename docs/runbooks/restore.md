# Backup & Restore Runbook

## Backup Configuration

- **Provider:** Neon (Postgres 18, AWS us-west-2)
- **Built-in restore history (PITR):** 6 hours on the Neon free tier
- **Worst-case data loss (RPO):** Up to 6 hours using Neon history alone; up to 24 hours when paired with a daily `pg_dump`
- **External backup:** Run `pg_dump` off-Neon (since 6 hours of history is not a long-term backup)

### Taking a manual `pg_dump` backup

```bash
export PROD_DATABASE_URL="postgres://..." # direct Neon URL, no channel_binding=require, sslmode=verify-full
pg_dump --format=custom --no-owner --no-privileges "$PROD_DATABASE_URL" > "hanji-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

## Restore Rehearsal

1. Create a temporary branch in Neon (or a fresh local Postgres DB) to restore into.
2. Time the restore into `RESTORE_DATABASE_URL` (direct connection string, no `channel_binding=require`, `sslmode=verify-full`):

```bash
export RESTORE_DATABASE_URL="postgres://..."
time pg_restore --clean --if-exists --no-owner --no-privileges -d "$RESTORE_DATABASE_URL" hanji-YYYYMMDDTHHMMSSZ.dump
```

3. Verify row counts on the restored database:

```bash
psql "$RESTORE_DATABASE_URL" -c "
  SELECT 'app_user' AS tbl, COUNT(*) FROM app_user
  UNION ALL
  SELECT 'review_event', COUNT(*) FROM review_event
  UNION ALL
  SELECT 'user_card', COUNT(*) FROM user_card;
"
```

4. Run the replay/rebuild verification check against the restored database:

```bash
DATABASE_URL="$RESTORE_DATABASE_URL" pnpm db:verify-cards
```

5. If any drift is reported, repair `user_card` from `review_event`:

```bash
DATABASE_URL="$RESTORE_DATABASE_URL" pnpm db:verify-cards -- --rebuild
DATABASE_URL="$RESTORE_DATABASE_URL" pnpm db:verify-cards
```

6. Record the rehearsal date, duration, and row counts below, then delete the temporary branch/DB.

## Production Recovery (Cutover)

Use this procedure if production data is corrupted or lost and needs to be restored from either Neon's 6-hour point-in-time restore history or a `pg_dump` backup.

### Option A: Restore from Neon Point-in-Time History (within 6 hours)

1. In the **Neon Console**, go to **Branches → Create branch** and restore from a timestamp just before the incident.
2. Copy the new branch's **direct** connection string (pooling off), remove `channel_binding=require`, and set `sslmode=verify-full`.
3. Verify the branch before cutting over:

```bash
export RECOVERY_DATABASE_URL="postgres://..."
psql "$RECOVERY_DATABASE_URL" -c "
  SELECT 'app_user' AS tbl, COUNT(*) FROM app_user
  UNION ALL
  SELECT 'review_event', COUNT(*) FROM review_event
  UNION ALL
  SELECT 'user_card', COUNT(*) FROM user_card;
"
DATABASE_URL="$RECOVERY_DATABASE_URL" pnpm db:verify-cards
```

4. If drift is reported, rebuild `user_card` from `review_event`:

```bash
DATABASE_URL="$RECOVERY_DATABASE_URL" pnpm db:verify-cards -- --rebuild
DATABASE_URL="$RECOVERY_DATABASE_URL" pnpm db:verify-cards
```

### Option B: Restore from a `pg_dump` Backup (older than 6 hours)

1. Create a fresh empty Neon branch (or new Neon project/database) and copy its **direct** connection string (no `channel_binding=require`, `sslmode=verify-full`) as `RECOVERY_DATABASE_URL`.
2. Restore the latest good dump:

```bash
export RECOVERY_DATABASE_URL="postgres://..."
pg_restore --clean --if-exists --no-owner --no-privileges -d "$RECOVERY_DATABASE_URL" hanji-YYYYMMDDTHHMMSSZ.dump
```

3. Run the same row-count and `pnpm db:verify-cards` checks from Option A.

### Cut Over Production Traffic

1. Add a new version of the `hanji-database-url` secret in Google Cloud Secret Manager pointing to `RECOVERY_DATABASE_URL`:

```bash
printf '%s' "$RECOVERY_DATABASE_URL" | gcloud secrets versions add hanji-database-url --data-file=-
```

2. Roll Cloud Run to pick up the new secret version:

```bash
gcloud run services update hanji --region=us-west1 --update-secrets=DATABASE_URL=hanji-database-url:latest
```

3. Verify production health:

```bash
curl -i [https://hanji-555109962021.us-west1.run.app/api/v1/health](https://hanji-555109962021.us-west1.run.app/api/v1/health)
```

Confirm HTTP `200` and `{"status":"ok","db":"up"}`.

4. Keep the old broken branch renamed (e.g. `broken-YYYY-MM-DD`) until you finish post-incident review, then delete it.