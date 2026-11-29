import { Router } from "express";
import session from "express-session";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";

const cookieName = "deployx.sid";
const random = () => randomBytes(32).toString("base64url");
const save = (req) => new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
const destroy = (req) => new Promise((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
function sameState(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
async function githubGet(endpoint, token) {
  const response = await fetch(`https://api.github.com${endpoint}`, {
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "DeployX-Local" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) { const e = new Error("GitHub API request failed"); e.status = response.status; throw e; }
  return response.json();
}
async function pages(endpoint, key, token) {
  const items = [];
  for (let page = 1; page <= 100; page++) {
    const data = await githubGet(`${endpoint}?per_page=100&page=${page}`, token);
    if (!Array.isArray(data[key])) throw new Error("Unexpected GitHub response");
    items.push(...data[key]);
    if (data[key].length < 100 || items.length >= data.total_count) return items;
  }
  throw new Error("Repository pagination limit reached");
}
export function createSessionMiddleware() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set SESSION_SECRET in backend/.env");
  return session({ name: cookieName, secret, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: false, maxAge: 60 * 60 * 1000, path: "/" } });
}
export function requireLogin(req, res, next) {
  if (!Number.isSafeInteger(req.session?.user?.id) || req.session.user.id <= 0 || !req.session.token || !(Date.now() < req.session.expiresAt)) {
    return res.status(401).json({ authenticated: false, message: "Sign in with GitHub first or sign in again." });
  }
  next();
}
export async function authorizedRepositories(token) {
  const installations = await pages("/user/installations", "installations", token);
  const repositories = new Map();
  for (const installation of installations) {
    const list = await pages(`/user/installations/${installation.id}/repositories`, "repositories", token);
    for (const repo of list) repositories.set(repo.id, { id: repo.id, name: repo.name, fullName: repo.full_name,
      description: repo.description, url: repo.html_url, branch: repo.default_branch, language: repo.language, private: repo.private, installationId: installation.id });
  }
  return [...repositories.values()];
}
export default function createAuthRouter() {
  const router = Router();
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const callback = process.env.GITHUB_CALLBACK_URL || "http://localhost:5000/api/auth/github/callback";
  const frontend = process.env.FRONTEND_URL || "http://localhost:5173";
  const sessionSecret = process.env.SESSION_SECRET;
  if (!clientId || !clientSecret || !sessionSecret || sessionSecret.length < 32) {
    throw new Error("Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and SESSION_SECRET in backend/.env");
  }
  // Local prototype only: MemoryStore and HTTP loopback. Use a persistent store and HTTPS in production.
  // Shared session middleware is mounted in server.js before all API routes.
  router.use((req, res, next) => { res.set("Cache-Control", "no-store"); res.set("Referrer-Policy", "no-referrer"); next(); });
  router.get("/github", async (req, res, next) => {
    try {
      const state = random(), verifier = random();
      req.session.oauth = { state, verifier, expiresAt: Date.now() + 10 * 60 * 1000 };
      await save(req);
      const url = new URL("https://github.com/login/oauth/authorize");
      url.search = new URLSearchParams({ client_id: clientId, redirect_uri: callback, state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", scope: "offline_access" }).toString();
      res.redirect(url.toString());
    } catch (e) { next(e); }
  });
  router.get("/github/callback", async (req, res) => {
    try {
      const pending = req.session.oauth;
      delete req.session.oauth;
      await save(req);
      if (!pending || pending.expiresAt < Date.now() || !sameState(req.query.state, pending.state)) {
        return res.status(400).json({ message: "Invalid or expired OAuth state. Start GitHub login again." });
      }
      if (req.query.error || typeof req.query.code !== "string" || !req.query.code) {
        return res.status(400).json({ message: "GitHub authorization was not completed. Start login again." });
      }
      const response = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code: req.query.code, redirect_uri: callback, code_verifier: pending.verifier }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok || !data.access_token || data.error) {
        return res.status(502).json({ message: "GitHub token exchange failed. Check client credentials and callback URL." });
      }
      const profile = await githubGet("/user", data.access_token);
      await regenerate(req);
      req.session.user = { id: profile.id, login: profile.login, name: profile.name, avatarUrl: profile.avatar_url };
      req.session.token = data.access_token;
      req.session.expiresAt = Date.now() + Math.min(3600, Number(data.expires_in) || 3600) * 1000;
      await save(req);
      res.redirect(new URL("/dashboard", frontend).toString());
    } catch {
      res.status(502).json({ message: "GitHub login failed. Check the configuration and try again." });
    }
  });
  router.get("/me", requireLogin, (req, res) => res.json({ authenticated: true, user: req.session.user }));
  router.get("/repositories", requireLogin, async (req, res) => {
    try {
      res.json(await authorizedRepositories(req.session.token));
    } catch (error) {
      if (error.status === 401) { await destroy(req).catch(() => {}); return res.status(401).json({ message: "GitHub authorization expired. Sign in again." }); }
      res.status(502).json({ message: "Could not retrieve authorized GitHub repositories." });
    }
  });
  router.post("/logout", async (req, res, next) => {
    if (req.get("origin") !== frontend) return res.status(403).json({ message: "Invalid origin" });
    try { await destroy(req); res.clearCookie(cookieName, { path: "/", httpOnly: true, sameSite: "lax", secure: false }); res.json({ success: true }); } catch(e) { next(e); }
  });
  return router;
}
