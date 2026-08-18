# Auth API — login & protected routes

A small REST API that knows *who is calling* before it decides what to allow. Built with Node.js, Express and Supabase Auth for the FlyRank backend internship.

Users sign up, log in, and receive a **JSON Web Token (JWT)**. Routes under `/protected/` refuse to answer without a valid one.

In the three assignments before this, the API was wide open — anyone who knew the URL could read, create or delete anything. That is fine for a to-do demo and a disaster for anything real.

| Assignment | What it was | Who could call it |
|---|---|---|
| A1 | Task API, array in memory | anyone |
| A2 | Task API, SQLite file | anyone |
| A3 | Task API, Postgres in a container | anyone |
| **A4 (this one)** | **Auth API, users in Supabase** | **only whoever holds a valid token** |

One rule runs through the whole project: **no password is ever stored here, and nothing is hashed here.** Supabase stores the accounts, hashes the passwords, and signs the tokens. This server does the part a backend developer actually owns — receive a token, verify it, open or refuse the door.

## Running it

You need [Node.js](https://nodejs.org) 20+ and a free Supabase project. No credit card, no database to install.

### 1. Create a Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a new project.
2. Open **Project Settings → API** and copy two values: your **Project URL** and your **anon key** (newer dashboards call this the *publishable key*, starting `sb_publishable_`). Either works.
3. **Never use the `service_role` key.** It bypasses every security rule in the platform and belongs nowhere near an app.
4. Open **Authentication → Sign In / Providers → Email** and turn **"Confirm email" off**.

That last step is not optional for this project. Leave it on and every account you create will sign up successfully and then be unable to log in, which looks exactly like a broken API. In production you would leave it on — email confirmation is a real security feature — but then you would also build the confirmation flow to go with it.

### 2. Configure and run

```
copy .env.example .env
npm install
npm start
```

On macOS or Linux, use `cp .env.example .env` for the first line.

Paste your two Supabase values into `.env`, then `npm start`. The server prints:

```
Server running on port 3000 and connected to Supabase
```

Swagger UI is then at http://localhost:3000/docs.

## Configuration

Three variables, and the real ones are not in this repo:

| Variable | What it is |
|---|---|
| `SUPABASE_URL` | Project URL, e.g. `https://abcdefgh.supabase.co` |
| `SUPABASE_KEY` | The anon / publishable key — safe to use from an app |
| `PORT` | Port the server listens on (`3000`) |

`.env.example` is committed as a template. `.env` is in `.gitignore` and has never been committed — bots scrape public repos for new keys within minutes of a push, so this is a real incident rather than a style mistake.

`npm start` runs `node --env-file=.env index.js`. Node 20+ reads the file natively, so there is no `dotenv` dependency.

## Endpoints

| Method | Path | Auth | What it does | Status codes |
|---|---|---|---|---|
| GET | `/` | — | Name, version, endpoint list | 200 |
| GET | `/health` | — | Check the server is alive | 200 |
| GET | `/public/info` | — | A message anyone may read | 200 |
| POST | `/auth/signup` | — | Create an account from `{ email, password }` | 201, 400 |
| POST | `/auth/login` | — | Authenticate, return the tokens | 200, 400, 401 |
| POST | `/auth/logout` | **Bearer** | End the caller's session | 204, 401 |
| GET | `/protected/profile` | **Bearer** | The caller's id, email, created_at | 200, 401 |
| GET | `/protected/dashboard` | **Bearer** | A second protected route | 200, 401 |

Rules the server follows:

- `signup` and `login` both need `email` and `password`. Missing or empty gives a **400** before anything is sent to Supabase.
- Wrong credentials give a **401**, never a 400 — the request was perfectly well-formed, the claim inside it was false.
- Every error is JSON with an `error` key. No HTML error pages, no empty bodies.
- Protected routes answer **401** for a missing token, a malformed header, and an invalid token alike.

### Why the login error is deliberately vague

`POST /auth/login` always answers `{"error": "Invalid login credentials"}`, whether the email is unknown or the password is wrong. Supabase's own message is more specific, and passing it through would be more helpful — to an attacker. Two distinguishable answers turn the login route into a tool for discovering which email addresses have accounts. One vague answer for both closes that off.

`POST /auth/signup` does the opposite and relays Supabase's message, because *"Password should be at least 6 characters"* is genuinely useful and reveals nothing.

## How the auth works

Four steps, three parties. The server never sees a stored password and never trusts one.

| Step | Who | What happens |
|---|---|---|
| 1 | Client → Supabase | Credentials are sent to `POST /auth/signup` or `/auth/login`, which forwards them to Supabase |
| 2 | Supabase → Client | Supabase checks them and returns a signed JWT — the access token |
| 3 | Client → this server | The client calls a protected route with `Authorization: Bearer <token>` |
| 4 | This server → Supabase | The token is handed to `supabase.auth.getUser(token)`. Real token, open door |

The signature is what makes this work. A JWT's first two parts are readable by anyone — paste one into [jwt.io](https://jwt.io) and the email is right there, which is why a token must never carry a secret. The third part is a signature only Supabase can produce. Change one character anywhere in the token and it stops verifying.

### One guard, every door

Token checking lives in a single middleware function, `requireAuth` in [`index.js`](index.js). It reads the header, verifies the token with Supabase, attaches the result to `req.user`, and calls `next()`. If anything is wrong it answers 401 and the route handler never runs at all.

Protecting a route is then one word:

```js
app.get('/protected/dashboard', requireAuth, (req, res) => {
  res.json({
    message: `Welcome back, ${req.user.email}`,
    secret_data: "Only logged-in users can see this."
  });
});
```

`/protected/dashboard` contains no auth code. That is the point of the pattern: copy-pasting a token check into every route is how one door eventually ends up unguarded.

Two details in the guard worth calling out.

**The `Bearer` prefix is parsed, not assumed.** The header is split on the space and both halves are checked, so `Authorization: <token>` without the prefix is rejected rather than silently accepted or crashing the route.

**The error from `getUser` is checked.** The tempting version is:

```js
const { data } = await supabase.auth.getUser(token);  // error ignored
res.json(data.user);                                   // 200 with null
```

That returns **200 OK** for a forged token. The Supabase SDK returns `{ data, error }` and never throws, so an unchecked `error` is a wide-open door that looks like working code.

**Only three fields are returned.** `/protected/profile` sends `id`, `email` and `created_at` — not the whole user object, which also carries app metadata and identity records the client has no reason to see.

### A note on logout

The obvious implementation of logout does not work on a server, and finding that out was the most interesting part of building this.

`supabase.auth.signOut()` signs out whichever session *the client object* is currently holding. In a browser that is obviously the one person sitting there. On a server there is a single shared client handling every request, and it has no idea who is calling — at best it holds the session of whoever logged in most recently. So `signOut()` either revokes nothing at all and returns a cheerful `204`, or it logs out a completely different user.

This project passes the caller's own token explicitly:

```js
const { error } = await supabase.auth.admin.signOut(req.token);
```

Despite the name, this needs no `service_role` key — it works with the anon key, because it is just "log out the session belonging to this token". The middleware saves `req.token` for exactly this purpose.

You can watch the difference. A token that returns `200` from `/protected/profile` returns `401` immediately after a logout — the session is genuinely gone from Supabase, not merely forgotten locally.

The wider lesson, which applies well beyond logout: **on a server there is no "current user".** There is only the token attached to the request currently in your hand.

## Example requests

Signup:

```
$ curl -i -X POST http://localhost:3000/auth/signup \
    -H "Content-Type: application/json" \
    -d '{"email":"demo@example.com","password":"password123"}'

HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8

{"user":{"id":"f3248e1e-2e54-4d38-aaed-6d1676711157","aud":"authenticated",
"role":"authenticated","email":"demo@example.com", ... }}
```

Login:

```
$ curl -i -X POST http://localhost:3000/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email":"demo@example.com","password":"password123"}'

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"access_token":"eyJhbGciOiJFUzI1NiIsImtpZCI6Ijg5MjQ3MjNi...",
 "refresh_token":"33af...",
 "user":{"id":"f3248e1e-2e54-4d38-aaed-6d1676711157","email":"demo@example.com"}}
```

The protected route, with the token:

```
$ curl -i http://localhost:3000/protected/profile \
    -H "Authorization: Bearer eyJhbGciOiJFUzI1NiIsImtpZCI6Ijg5MjQ3MjNi..."

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"id":"f3248e1e-2e54-4d38-aaed-6d1676711157","email":"demo@example.com",
 "created_at":"2026-08-18T19:08:52.090306Z"}
```

The same request with the **last character of the token changed**:

```
HTTP/1.1 401 Unauthorized
Content-Type: application/json; charset=utf-8

{"error":"Invalid or expired token"}
```

No token at all:

```
$ curl -i http://localhost:3000/protected/profile

HTTP/1.1 401 Unauthorized
Content-Type: application/json; charset=utf-8

{"error":"Access token required"}
```

Missing input:

```
$ curl -i -X POST http://localhost:3000/auth/signup \
    -H "Content-Type: application/json" -d '{"email":"x@example.com"}'

HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"error":"Email and password are required"}
```

Logout, then reusing the token:

```
$ curl -i -X POST http://localhost:3000/auth/logout -H "Authorization: Bearer <token>"
HTTP/1.1 204 No Content

$ curl -i http://localhost:3000/protected/profile -H "Authorization: Bearer <token>"
HTTP/1.1 401 Unauthorized
```

On Windows PowerShell, use `curl.exe` rather than `curl`, and put `--%` straight after it so PowerShell stops rewriting the quotes:

```
curl.exe --% -i -X POST http://localhost:3000/auth/login -H "Content-Type: application/json" -d "{\"email\":\"demo@example.com\",\"password\":\"password123\"}"
```

## Swagger UI

Interactive documentation is at http://localhost:3000/docs while the server is running, generated from `openapi.json` and served with `swagger-ui-express`.

A padlock appears on exactly the three routes that need a token, and on none of the five that do not:

![All endpoints, with padlocks on the protected routes](Swagger%20Screenshot%20All%20Endpoints.png)

The padlocks come from a `securitySchemes` block declaring a bearer scheme, plus one line on each protected operation naming it:

```json
"security": [{ "bearerAuth": [] }]
```

To use it: run **POST /auth/login**, copy the `access_token`, click **Authorize**, paste it, and every locked route becomes callable from the browser.

![An authorized request to /protected/profile returning 200](Swagger%20Screenshot.png)

Paste **only the token** into the Authorize box. Swagger adds the word `Bearer` itself; typing it as well produces `Bearer Bearer eyJ...`, which the header parser correctly rejects with a 401 that looks like a bug in the server.

Worth being clear about what this file is: `openapi.json` only *describes* the API. Writing `security` on a route does not protect it, and omitting it does not unprotect it — `requireAuth` in the code is the only real lock. If the two ever disagree, the documentation is lying.

## Files

| File | What it is |
|---|---|
| `index.js` | The API — the `requireAuth` guard, the five auth/protected routes, validation |
| `supabase.js` | The Supabase client, built once from the environment variables |
| `openapi.json` | Description of the endpoints and which ones are locked, read by Swagger UI |
| `.env.example` | Template for `.env`, which is git-ignored |
| `.gitignore` | Keeps `node_modules` and `.env` out of the repo |
| `package.json` | Dependencies and the `npm start` script |

## Commits

One commit per stage, in order:

```
Stage 0: setup server and supabase client
Stage 1: signup and login routes working
Stage 2: public route and unverified protected route
Stage 3: profile route token verification
Stage 4: auth middleware and logout endpoint
Stage 5: Swagger UI documentation with bearer auth
Stage 6: publish to GitHub and write README
```

Stage 2 deliberately built the protected route *without* verifying anything — it only checked that a token had been presented. Stage 3 then added the verification. Splitting it that way meant that when verification misbehaved, the header-reading half was already known to work.
