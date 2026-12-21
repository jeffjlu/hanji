#!/bin/sh
# Release step: migrate, then seed. Both are idempotent.
set -eu
cd /app/packages/db
node --import tsx src/migrate-cli.ts
node --import tsx src/seed.ts
