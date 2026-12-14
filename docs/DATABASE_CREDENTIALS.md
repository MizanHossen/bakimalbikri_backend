# BakiMalBikri — TiDB Cloud (MySQL) Connection Info

> **Security Note:** Do not commit this file or `.env` to a public GitHub repository. Keep it for local reference and copy these values into **Vercel → Project Settings → Environment Variables**.

## Connection Details
- **Host (`DB_HOST`):** `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`
- **Port (`DB_PORT`):** `4000`
- **Username (`DB_USER`):** `3GYre8Dcse8mBpx.root`
- **Password (`DB_PASSWORD`):** `gx15xhRqNyhQDLJ8`
- **Database (`DB_NAME`):** `bakimalbikri_db`
- **SSL (`DB_SSL`):** `true`
- **Allowed IP (when created):** `118.179.132.81` (Note: for Vercel serverless, allow `0.0.0.0/0` in TiDB Cloud Network Access if Vercel connections are blocked)

## Vercel Environment Variables Checklist
Add these in Vercel before deploying `bakimalbikri_backend`:
- `DB_HOST` = `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`
- `DB_PORT` = `4000`
- `DB_USER` = `3GYre8Dcse8mBpx.root`
- `DB_PASSWORD` = `gx15xhRqNyhQDLJ8`
- `DB_NAME` = `bakimalbikri_db`
- `DB_SSL` = `true`
- `JWT_SECRET` = `bakimalbikri_jwt_secret_2026_prod`
- `JWT_REFRESH_SECRET` = `bakimalbikri_refresh_secret_2026_prod`
- `FIREBASE_STORAGE_BUCKET` = `bakimalbikri.firebasestorage.app`
