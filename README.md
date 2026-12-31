# ai-code-review-assistant

## Running locally

1. Start the backend:
   ```bash
   cd backend
   npm install
   npm start
   ```
   (or `npm run dev` for development with auto-restart)

2. Start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Using it on a phone

`http://localhost:5003` on a phone points to the **phone**, not your laptop, so the browser shows `Failed to fetch`.

### Same Wi-Fi (laptop backend)

1. Find your laptop's LAN IP address (e.g. `192.168.1.5`).
   - On Windows: `ipconfig` → **IPv4 Address** under Wi-Fi.
2. Start the frontend with `npm run dev` (it now listens on your LAN).
3. Open `http://<laptop-ip>:5173` on your phone.
4. The frontend automatically points the API to `http://<laptop-ip>:5003`.
   - Alternatively, set `VITE_API_URL=http://<laptop-ip>:5003` in `frontend/.env` and restart Vite.
5. Keep both laptop processes running and make sure Windows Firewall allows Node.js on private networks.

### Deployed frontend (e.g. Vercel)

A blank page on Vercel usually means the `VITE_` environment variables were not set. The build still succeeds, but the app throws at startup because `supabaseClient.js` needs them.

Set these in **Vercel → Project Settings → Environment Variables** (for Production, Preview and Development), then **Redeploy**:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable/anon key |
| `VITE_API_URL` | Public HTTPS backend URL (see below) |

Vite reads `VITE_*` variables at **build time** only — changing them without a redeploy has no effect.

A deployed HTTPS site cannot call `http://localhost:5003`, and browser mixed-content rules also block `http://` backend URLs from an HTTPS page. So for the backend:

1. Deploy the backend to a public HTTPS host (with Ollama configured via `OLLAMA_URL`, or an AI API).
2. Set `VITE_API_URL` to that HTTPS backend URL.
3. Redeploy the frontend.

> Keep the Vercel **Root Directory** unset (repository root) so the root `vercel.json` is used (`frontend` as the source, `frontend/dist` as the output).
