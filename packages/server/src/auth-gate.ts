import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyPassphrase, type StoredPassphrase } from '@pulsegraph/core';
import { HttpError } from './http.js';

const COOKIE_NAME = 'pulsegraph_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 60_000;

export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) cookies.set(name, decodeURIComponent(value));
  }
  return cookies;
}

/**
 * Passphrase gate for the local dashboard.
 *
 * Sessions live in memory only: restarting the server requires unlocking again,
 * and nothing is written to disk beyond the scrypt hash the user created with
 * `pulsegraph passphrase set`.
 */
export class AuthGate {
  readonly enabled: boolean;
  private readonly sessions = new Map<string, number>();
  private readonly failures: number[] = [];

  constructor(private readonly credential: StoredPassphrase | null) {
    this.enabled = credential !== null;
  }

  tokenFor(req: IncomingMessage): string | null {
    return parseCookies(req.headers.cookie).get(COOKIE_NAME) ?? null;
  }

  isAuthenticated(req: IncomingMessage): boolean {
    if (!this.enabled) return true;
    const token = this.tokenFor(req);
    if (!token) return false;
    const expiresAt = this.sessions.get(token);
    if (!expiresAt) return false;
    if (expiresAt <= Date.now()) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  /** Returns a session token, or an error describing why unlocking failed. */
  unlock(passphrase: string): { token: string } {
    if (!this.enabled) return { token: this.issue() };
    const now = Date.now();
    while (this.failures.length > 0 && now - this.failures[0]! > ATTEMPT_WINDOW_MS) {
      this.failures.shift();
    }
    if (this.failures.length >= MAX_ATTEMPTS) {
      const retryAfter = Math.ceil((ATTEMPT_WINDOW_MS - (now - this.failures[0]!)) / 1000);
      throw new HttpError(
        429,
        'TOO_MANY_ATTEMPTS',
        `Too many failed attempts. Try again in ${Math.max(retryAfter, 1)}s.`
      );
    }
    if (!verifyPassphrase(this.credential, passphrase)) {
      this.failures.push(now);
      throw new HttpError(401, 'INVALID_PASSPHRASE', 'That passphrase is not correct.');
    }
    this.failures.length = 0;
    return { token: this.issue() };
  }

  revoke(req: IncomingMessage): void {
    const token = this.tokenFor(req);
    if (token) this.sessions.delete(token);
  }

  attachCookie(res: ServerResponse, token: string): void {
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`
    );
  }

  clearCookie(res: ServerResponse): void {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  }

  private issue(): string {
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, Date.now() + SESSION_TTL_MS);
    return token;
  }
}

/**
 * Minimal, self-contained unlock screen. No external assets, no framework: the
 * dashboard bundle is only served after a valid session exists.
 */
export function renderLoginPage(options: { projectName: string }): string {
  const name = options.projectName.replace(/[<>&"]/g, (char) => `&#${char.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PulseGraph — locked</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: radial-gradient(120% 120% at 50% 0%, #131a2a 0%, #0a0d14 60%, #07090e 100%);
    color: #e7ecf5; font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    padding: 24px;
  }
  .card {
    width: 100%; max-width: 380px; padding: 28px;
    background: rgba(19, 26, 40, 0.86); border: 1px solid #263349; border-radius: 14px;
    box-shadow: 0 24px 60px -24px rgba(0, 0, 0, 0.8);
  }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: #c8963e; display: inline-block; margin-right: 8px; }
  h1 { font-size: 17px; letter-spacing: -0.01em; margin: 0 0 6px; font-weight: 600; display: flex; align-items: center; }
  p { margin: 0 0 20px; color: #8f9bb1; font-size: 13px; }
  label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #7f8ba1; margin-bottom: 8px; }
  input {
    width: 100%; padding: 11px 12px; border-radius: 9px; border: 1px solid #2c3a52;
    background: #0d121c; color: #e7ecf5; font-size: 14px; outline: none;
  }
  input:focus { border-color: #4b6489; box-shadow: 0 0 0 3px rgba(75, 100, 137, 0.25); }
  button {
    width: 100%; margin-top: 14px; padding: 11px 12px; border-radius: 9px; border: 1px solid #3a4a66;
    background: linear-gradient(180deg, #22304a, #1a2436); color: #dbe4f3; font-size: 14px;
    font-weight: 550; cursor: pointer;
  }
  button:hover { background: linear-gradient(180deg, #28384f, #1e2a3e); }
  button:disabled { opacity: 0.6; cursor: default; }
  .error { min-height: 18px; margin-top: 12px; font-size: 12.5px; color: #e08a7a; }
  .foot { margin-top: 20px; padding-top: 14px; border-top: 1px solid #223044; color: #6f7c92; font-size: 11.5px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #9fb0c9; }
</style>
</head>
<body>
  <main class="card">
    <h1><span class="dot"></span>Dashboard locked</h1>
    <p>Enter the passphrase for <strong>${name}</strong> to open the local dashboard.</p>
    <form id="unlock" autocomplete="off">
      <label for="passphrase">Passphrase</label>
      <input id="passphrase" name="passphrase" type="password" autofocus required minlength="1" />
      <button id="submit" type="submit">Unlock</button>
      <div class="error" id="error" role="alert"></div>
    </form>
    <div class="foot">Forgot it? Run <code>pulsegraph passphrase set</code> to replace the passphrase (this clears nothing else).</div>
  </main>
  <script>
    (function () {
      var form = document.getElementById('unlock');
      var input = document.getElementById('passphrase');
      var button = document.getElementById('submit');
      var error = document.getElementById('error');
      form.addEventListener('submit', async function (event) {
        event.preventDefault();
        error.textContent = '';
        button.disabled = true;
        try {
          var response = await fetch('/api/unlock', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ passphrase: input.value })
          });
          if (response.ok) {
            window.location.replace('/');
            return;
          }
          var payload = await response.json().catch(function () { return {}; });
          error.textContent = payload.message || 'Could not unlock.';
        } catch (failure) {
          error.textContent = 'Could not reach the dashboard server.';
        }
        button.disabled = false;
        input.select();
      });
    })();
  </script>
</body>
</html>
`;
}
