# Jonimga AI

Uzbek-first AI chat app: text chat, image understanding, PDF/DOCX/TXT/MD/CSV extraction, and automatic provider fallback.

## 1. Requirements
- Node.js 20 or newer
- API keys for at least one provider

## 2. Install
```bash
npm install
cp .env.example .env
```
Windows PowerShell:
```powershell
Copy-Item .env.example .env
```

Open `.env` and paste the **newly generated** keys:
```env
GEMINI_API_KEY=your_new_gemini_key
OPENROUTER_API_KEY=your_new_openrouter_key
GROQ_API_KEY=your_new_groq_key
PROVIDER_ORDER=gemini,openrouter,groq
```
Never upload `.env` to GitHub or share it in chats. Do not use keys that have been exposed publicly.

## 3. Run locally
```bash
npm run dev
```
Open http://localhost:5173

## 4. Supported files
- Images: PNG, JPG, WEBP (vision depends on the selected provider/model)
- PDF, DOCX, TXT, MD, CSV
- Maximum 12 MB per file, up to 5 files per message

PDF and DOCX are converted to text before being sent to the AI. Image files are sent as image inputs. The selected model must support vision for image analysis.

## 5. Provider fallback
The server tries providers in `PROVIDER_ORDER`. It moves to the next configured provider on rate limits, quota errors, overload, timeouts, and temporary server errors. It does not fall back on invalid credentials (401/403). Model availability and free-tier limits depend on each provider and can change.

If Groq's configured model doesn't support images, image requests may fail for that provider; set a vision-capable model in `GROQ_MODEL` or keep Gemini first.

## 6. Deploy (single Vercel free project — frontend + backend)
This project is configured to deploy frontend and backend together on Vercel:
- The Vite frontend is built by Vercel (`npm run build` → `dist/`).
- The Express backend in `server/index.ts` runs as a serverless function via `api/index.ts`; `vercel.json` rewrites every `/api/*` request to it, so the frontend keeps calling `/api/chat` and `/api/health` on the same domain. `VITE_API_BASE_URL` is not needed.
- Local development is unchanged: `npm run dev` still runs the Express server + Vite proxy.

### Steps
1. Push this repo to GitHub (make sure `.env` is **not** committed — it is in `.gitignore`).
2. In Vercel: **Add New → Project → Import** the GitHub repo. No special settings needed — `vercel.json` provides install/build/output commands, the `/api` rewrite, and a 300s function duration.
3. In **Settings → Environment Variables** add (Production at least):
   ```
   GEMINI_API_KEY / OPENROUTER_API_KEY / GROQ_API_KEY   (your existing keys)
   GEMINI_MODEL / OPENROUTER_MODEL / GROQ_MODEL         (optional, defaults exist)
   PROVIDER_ORDER=gemini,openrouter,groq                (optional)
   ```
   Do **not** set `PORT` or `CLIENT_ORIGIN` for Vercel — the function doesn't use them.
4. Deploy. After deployment, open the site and check `https://<your-domain>/api/health` — it should return `{"ok":true,"providers":{...}}`.

### Vercel free (Hobby) limits to know
- Serverless function duration is capped at 300s on Hobby — very long AI replies/PDF parsing can still time out.
- Request body limit ~4.5 MB on Vercel — a single message with several large files may be rejected before reaching the server (the 12 MB/file limit still applies locally).
- The function includes `pdf-parse`'s bundled pdf.js build via `includeFiles` in `vercel.json` (required: pdf-parse loads it with a dynamic `require` that Vercel's bundler cannot trace).

## Local-only (classic) deploy alternative
A long-running Node host (Render/Railway/etc.) can also run the whole project: build with `npm install && npm run build`, start with `npm run start`.

## Security
This starter uses server-side environment variables, so API keys are not exposed in browser code. Do not create a frontend key-entry field that stores keys in browser storage. Protect the backend with rate limiting/authentication before sharing publicly, because a public endpoint can otherwise consume your API quota.
