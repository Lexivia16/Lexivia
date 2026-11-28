# group-project

## Deploy the Lexivia pilot

Use the same Git branch for both services. Choose a Cloudflare Pages project name
and use its `https://<project>.pages.dev` origin when setting up Render.

### 1. Create the Render web service

In Render, create a Blueprint from this repository. [`render.yaml`](render.yaml)
defines a Python web service rooted at `backend`, installs its requirements,
starts Uvicorn on Render's port, and uses `/` as the health check. The Blueprint
selects the free plan for the pilot.

Set these values in Render's environment settings.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase Postgres Session pooler URI on port `5432`, including the database password. |
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend service-role key. Keep it in Render. |
| `R2_ACCOUNT_ID` | Cloudflare account ID for the account that owns the R2 bucket. |
| `R2_ACCESS_KEY_ID` | R2 S3 access key ID with object read and write access to the bucket. |
| `R2_SECRET_ACCESS_KEY` | R2 S3 secret access key. Keep it in Render. |
| `R2_BUCKET` | Name of the private R2 bucket. The app defaults to `lexivia`. |
| `FRONTEND_ORIGINS` | The Pages origin, such as `https://<project>.pages.dev`. Separate multiple origins with commas. |
| `EMAIL_REDIRECT_URL` | The frontend origin followed by `/auth/callback`. |

When Render marks the deploy healthy, open `https://<service>.onrender.com/`.

For an existing pilot, add the R2 values in the Render dashboard before deploying
this revision. Configure browser reads from the Pages origin in the R2 bucket's
CORS policy. If you have existing files in Supabase Storage, use
[`backend/scripts/migrate_storage_to_r2.py`](backend/scripts/migrate_storage_to_r2.py)
to copy them before switching the live backend to R2.

### 2. Create the Cloudflare Pages project

Connect the Git repository to Pages and enter these build settings.

| Setting | Value |
| --- | --- |
| Root directory | `Lexivia` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| `NODE_VERSION` | `24.16.0` |
| `VITE_API_URL` | Render service origin, such as `https://<service>.onrender.com`. |
| `VITE_SUPABASE_URL` | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon key. |

Set the variables in the Pages production environment before building. Changing
a `VITE_` variable requires a new frontend build. If Pages assigns a different
origin, update the two frontend URL settings in Render. In Supabase Auth URL
Configuration, set the Site URL to the Pages origin and allow the exact
`https://<project>.pages.dev/auth/callback` redirect.

### 3. Verify the hosted pilot

Open the Pages site in a private browser window. Sign in, refresh a nested route,
and open a pilot competition to verify the browser can reach the API. Test an
audio upload, playback, and dataset export before sharing the site with testers.
Play back a recording created before the migration and download a CSV from
**Dataset → Versions** to verify R2 reads.

The Blueprint disables the experiment, workspace, model submission, and leaderboard
API routes for the pilot. Local development enables those routes by default.
Team logos saved to Render's local disk can disappear on restart or redeploy.
