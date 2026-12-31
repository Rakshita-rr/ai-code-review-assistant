# AI Code Review Assistant — API Documentation

Complete single-file reference for the backend service.

- [Overview](#overview)
- [How to Run](#how-to-run)
- [Configuration](#configuration)
- [Endpoints](#endpoints)
  - [GET / — Health Check](#1-health-check)
  - [POST /api/review — Review Code](#2-review-code)
  - [POST /api/refactor — Refactor Code](#3-refactor-code)
- [Frontend Integration](#frontend-integration)
- [Deployment](#deployment)
- [Error Handling Summary](#error-handling-summary)

---

## Overview

The backend is a single-file Express server (`backend/server.js`) that provides:

- **ESLint static analysis** with automatic fixes
- **Complexity and quality scoring**
- **Logical risk detection** (division by zero, etc.)
- **AI code review** and **AI refactoring** via Ollama (`gemma3:1b` by default)

| Item | Value |
|---|---|
| Local Base URL | `http://localhost:5003` |
| Public Tunnel Base URL | configured via `VITE_API_URL` (e.g. `https://fmvd1k-ip-106-221-195-205-free.tunnelmole.net`) |
| Content Type | `application/json` (requests & responses) |
| CORS | Enabled for all origins (`Access-Control-Allow-Origin: *`) |
| Supported Language | JavaScript only |
| JSON Body Limit | `5mb` |

---

## How to Run

```bash
# 1. Start Ollama (must be running with the model pulled)
ollama serve
ollama pull gemma3:1b

# 2. Start the backend
cd backend
npm install
node server.js
```

The server starts on `http://localhost:5003` and prints:

```
Backend running at http://localhost:5003
AI model: gemma3:1b
```

**Quick check:**

```bash
curl http://localhost:5003/
```

---

## Configuration

Environment variables read by `backend/server.js`:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5003` | Port the Express server listens on |
| `OLLAMA_URL` | `http://localhost:11434/api/generate` | Ollama generate endpoint |
| `AI_MODEL` | `gemma3:1b` | Ollama model name |

Frontend (`frontend/.env` or Vercel Environment Variables):

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable/anon key |
| `VITE_API_URL` | Public backend URL (falls back to `http://localhost:5003`) |

---

## Endpoints

### 1. Health Check

`GET /`

Returns a plain-text status message. Useful to verify the server (or tunnel) is reachable.

**Response `200 OK`** (`text/html`)

```
AI Code Review Assistant Backend is running!
```

---

### 2. Review Code

`POST /api/review`

Runs ESLint static analysis on JavaScript code, applies safe auto-fixes, re-analyzes the fixed code, computes complexity and a quality score, detects logical risks, and requests a written AI review.

#### Request Body

| Field | Type | Required | Description |
|---|---|---|---|
| `code` | string | Yes | JavaScript source code to review |
| `language` | string | No | Must be `"javascript"` if provided (case-insensitive) |

**Example Request**

```json
{
  "code": "var x = 1; console.log(x);",
  "language": "javascript"
}
```

#### Success Response `200 OK`

| Field | Type | Description |
|---|---|---|
| `success` | boolean | Always `true` |
| `message` | string | Summary message (mentions automatic fixes when applied) |
| `language` | string | Language used (defaults to `"javascript"`) |
| `linesOfCode` | number | Number of lines in the improved code |
| `totalIssues` | number | Number of issues remaining after auto-fix |
| `issues` | Issue[] | Issues remaining after auto-fix (same as `suggestions`) |
| `suggestions` | Issue[] | Issues remaining after auto-fix |
| `originalIssues` | Issue[] | Issues found before auto-fix |
| `complexity` | object | `{ functions, variables, cyclomaticComplexity }` |
| `qualityScore` | number | `max(0, 100 - totalIssues * 5)` |
| `logicalRisks` | string[] | Logical risk warnings detected |
| `improvedCode` | string | Code after ESLint auto-fixes |
| `fixesApplied` | boolean | Whether `improvedCode` differs from the input |
| `aiReview` | string | Markdown review from the AI model |

**Issue object**

| Field | Type | Description |
|---|---|---|
| `rule` | string | ESLint rule ID (e.g. `no-var`, `prefer-const`, `eqeqeq`, `no-undef`) or `"syntax-error"` |
| `message` | string | Human-readable problem description |
| `line` | number | 1-based line number |
| `column` | number | 1-based column number |
| `severity` | string | `"Error"` or `"Warning"` |

**Example Response**

```json
{
  "success": true,
  "message": "Code analysis completed. Automatic fixes were applied!",
  "language": "javascript",
  "linesOfCode": 1,
  "totalIssues": 0,
  "issues": [],
  "suggestions": [],
  "complexity": {
    "functions": 0,
    "variables": 1,
    "cyclomaticComplexity": 1
  },
  "qualityScore": 100,
  "logicalRisks": [],
  "improvedCode": "const x = 1; console.log(x);",
  "fixesApplied": true,
  "originalIssues": [
    {
      "rule": "no-var",
      "message": "Unexpected var, use let or const instead.",
      "line": 1,
      "column": 1,
      "severity": "Warning"
    }
  ],
  "aiReview": "### Overall Review\n..."
}
```

**AI Review Format** — the `aiReview` field is markdown using these headings:

```
### Overall Review
### Confirmed Problems
### Potential Risks
### Suggested Improvements
### Final Verdict
```

#### Error Responses

| Status | Condition | Body |
|---|---|---|
| `400` | `code` missing / not a string | `{ "success": false, "message": "Please provide code to review." }` |
| `400` | `language` is not JavaScript | `{ "success": false, "message": "Currently, only JavaScript code review is supported." }` |
| `500` | Unexpected server error | `{ "success": false, "message": "Code review failed.", "error": "<details>" }` |

> **Note:** If Ollama is unreachable, the endpoint still succeeds (`200`) with ESLint results. The `aiReview` field will be:
> `"AI review is temporarily unavailable. Static analysis was completed successfully."`

---

### 3. Refactor Code

`POST /api/refactor`

Uses the AI model to refactor JavaScript code for readability, organization, naming, maintainability, and safe performance improvements while preserving original functionality.

#### Request Body

| Field | Type | Required | Description |
|---|---|---|---|
| `code` | string | Yes | JavaScript source code to refactor (non-empty, max 50,000 characters) |
| `language` | string | No | Must be `"javascript"` if provided (case-insensitive) |

**Example Request**

```json
{
  "code": "function add(a,b){ const sum = a+b; return sum; }",
  "language": "javascript"
}
```

#### Success Response `200 OK`

| Field | Type | Description |
|---|---|---|
| `success` | boolean | Always `true` |
| `message` | string | `"AI code refactoring completed successfully!"` |
| `originalCode` | string | The code that was sent |
| `refactoredCode` | string | The refactored JavaScript code |
| `explanation` | string | Changes as markdown bullet lines (`- change`) |
| `changes` | string[] | List of individual change descriptions |
| `language` | string | Language used (defaults to `"javascript"`) |

**Example Response**

```json
{
  "success": true,
  "message": "AI code refactoring completed successfully!",
  "originalCode": "function add(a,b){ const sum = a+b; return sum; }",
  "refactoredCode": "const add = (a, b) => a + b;",
  "explanation": "- Converted the normal function into an arrow function.\n- Removed the unnecessary sum variable.\n- Simplified the code.\n- Preserved the original functionality.",
  "changes": [
    "Converted the normal function into an arrow function.",
    "Removed the unnecessary sum variable.",
    "Simplified the code.",
    "Preserved the original functionality."
  ],
  "language": "javascript"
}
```

#### Error Responses

| Status | Condition | Body |
|---|---|---|
| `400` | `code` missing / not a string / blank | `{ "success": false, "message": "Please provide code to refactor." }` |
| `400` | `code` longer than 50,000 characters | `{ "success": false, "message": "Code is too large. Please provide code under 50,000 characters." }` |
| `400` | `language` is not JavaScript | `{ "success": false, "message": "Currently, AI refactoring supports JavaScript only." }` |
| `500` | AI unavailable or unexpected format | `{ "success": false, "message": "AI code refactoring failed.", "error": "<details>" }` |

Common `error` values:
- `"Ollama returned status <code>"`
- `"AI did not return code in the expected format. Please try again."`
- `fetch failed` (network error when Ollama is not running)

---

## cURL Examples

```bash
# Health check
curl http://localhost:5003/

# Review code
curl -X POST http://localhost:5003/api/review \
  -H "Content-Type: application/json" \
  -d "{\"code\":\"var x = 1; console.log(x);\",\"language\":\"javascript\"}"

# Refactor code
curl -X POST http://localhost:5003/api/refactor \
  -H "Content-Type: application/json" \
  -d "{\"code\":\"function add(a,b){ const sum = a+b; return sum; }\",\"language\":\"javascript\"}"
```

PowerShell:

```powershell
$body = @{ code = "var x = 1; console.log(x);"; language = "javascript" } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:5003/api/review" -Method Post -ContentType "application/json" -Body $body
```

---

## Frontend Integration

`frontend/src/App.jsx` reads the backend base URL from the Vite environment variable `VITE_API_URL` (falling back to the local backend):

```js
const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:5003'
).replace(/\/+$/, '');

// POST `${API_BASE_URL}/api/review`
// POST `${API_BASE_URL}/api/refactor`
```

Request bodies sent by the frontend:

```js
// Review
fetch(`${API_BASE_URL}/api/review`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ code, language: 'javascript' }),
});

// Refactor
fetch(`${API_BASE_URL}/api/refactor`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ code, language: 'javascript' }),
});
```

---

## Deployment

### Frontend (Vercel)
- Root `vercel.json` builds from `frontend/` and rewrites all routes to `/index.html`.
- Set these Environment Variables (Type: **Config**, Environment: **Production**):
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - `VITE_API_URL` → public backend URL, no trailing slash
- **Redeploy** after changing any environment variable (uncheck "Use existing Build Cache").

### Backend
- The backend needs a long-running host (Render, Railway, Fly.io, etc.) or a tunnel while running on your laptop.
- Start command: `node server.js`; it listens on `process.env.PORT`.
- The host must be able to reach `OLLAMA_URL`. Local Ollama only exists on your machine; for cloud hosts, point `OLLAMA_URL` to a hosted Ollama/AI endpoint or replace the Ollama call with a hosted AI API.
- CORS is already open, so the Vercel frontend can call the backend directly.

---

## Error Handling Summary

| Status | Meaning |
|---|---|
| `200` | Request succeeded |
| `400` | Validation error (missing/blank/invalid `code`, unsupported `language`, code too large) |
| `500` | Server/AI failure (`review` or `refactor` failed) |

Error response shape:

```json
{
  "success": false,
  "message": "Human-readable explanation",
  "error": "Optional technical detail"
}
```
