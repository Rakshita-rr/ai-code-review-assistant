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

## Using it on a phone (same Wi-Fi, no deployment)

`http://localhost:5003` on a phone points to the **phone**, not your laptop, so the browser shows `Failed to fetch`.

1. Find your laptop's LAN IP (Windows: `ipconfig` → Wi-Fi IPv4, e.g. `192.168.1.5`).
2. Start backend: `cd backend && npm start` (keep Ollama running for AI review/refactor).
3. Start frontend: `cd frontend && npm run dev`.
4. On your phone (same Wi-Fi), open `http://<laptop-ip>:5173`.
5. The frontend auto-detects the LAN host and calls `http://<laptop-ip>:5003`.
6. Allow Node.js through Windows Firewall on private networks if needed.

## Deploy both frontend and backend on Vercel

Deploy as **two separate Vercel projects** from the same GitHub repo.

### 1) Deploy backend (Vercel project #1)

- Import the same repo in Vercel.
- **Root Directory:** `backend`
- Framework preset: Other (or leave default)
- Environment variables (optional but needed for AI):
  - `OLLAMA_URL` = public HTTPS URL of an Ollama/model API (Vercel cannot reach your laptop localhost)
  - `AI_MODEL` = model name (optional, default `gemma3:1b`)
- Deploy.
- Open the backend URL; you should see: `AI Code Review Assistant Backend is running!`

### 2) Deploy frontend (Vercel project #2)

- Import the same repo in Vercel.
- **Root Directory:** leave as repository root (so root `vercel.json` builds `frontend`).
- Environment variables (set for Production/Preview/Development), then **Redeploy**:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable/anon key |
| `VITE_API_URL` | Your **backend Vercel URL** (HTTPS), e.g. `https://your-backend.vercel.app` |

Vite reads `VITE_*` variables at **build time** only — redeploy after changes.

### Notes / common errors

- **Blank page:** missing Supabase `VITE_*` vars or no redeploy after adding them.
- **"Cannot connect to the backend":** `VITE_API_URL` missing/wrong, backend not deployed, or backend URL not reachable.
- **AI review/refactor unavailable on Vercel:** backend is deployed but `OLLAMA_URL` still points to localhost / no public AI endpoint. Static ESLint review can still work.
- **Tunnel URLs (tunnelmole/ngrok) change** when restarted — update `VITE_API_URL` and redeploy frontend.
- Do not commit real `.env` secrets to Git.
