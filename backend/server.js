import { startAutoDeploy, isAutoRunning } from "./auto-deploy.js";
import { recoverHistory } from "./history.js";
import { requestTracker, getMonitoring } from "./monitoring.js";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import pool from "./db.js";
import { listBuilds, startBuild, validateBuild, isBuilding } from "./build-engine.js";
import { listPublications, startPublication, startRollback, isPublishing, cloudConfigured } from "./cloud-engine.js";
import createAuthRouter, { createSessionMiddleware, requireLogin, authorizedRepositories } from "./auth.js";

dotenv.config();
const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(createSessionMiddleware());
app.use("/api/auth", createAuthRouter());

app.get("/", (req, res) => {
  res.json({ message: "Welcome to DeployX API", version: "1.0.0", status: "running" });
});

app.get("/api/health", (req, res) => {
  res.json({ service: "DeployX Backend", status: "healthy", uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.get("/api/db-health", async (req, res) => {
  try {
    const result = await pool.query("SELECT current_database() AS database, NOW() AS time");
    res.json({ success: true, status: "Database connected", database: result.rows[0].database, timestamp: result.rows[0].time });
  } catch (error) {
    console.error("Database error:", error.message);
    res.status(503).json({ success: false, status: "Database connection failed" });
  }
});

// Match the field names already used by Dashboard.jsx.
const columns = `id, name, repository, branch, framework,
  install_command AS install, build_command AS build,
  output_directory AS output, created_at AS "createdAt", updated_at AS "updatedAt"`;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateProject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = ["name", "repository", "branch", "framework", "install", "build", "output"];
  if (keys.some(key => typeof body[key] !== "string")) return null;
  const { name, repository, branch, framework, install, build, output } = Object.fromEntries(keys.map(key => [key, body[key].trim()]));
  const repo = repository.replace(/\/$/, "");
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) return null;
  if (repo.length > 300 || !/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null;
  if (!branch || branch.length > 255 || !["vite", "static"].includes(framework)) return null;
  if (!output || output.length > 255 || install.length > 500 || build.length > 500) return null;
  // Commands are configuration strings only; this API never executes them.
  return [name, repo, branch, framework, install, build, output];
}

function route(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function projectId(req, res, next) {
  if (!uuidPattern.test(req.params.id)) return res.status(400).json({ success: false, message: "Invalid project ID" });
  next();
}

// Protect every project endpoint with the authenticated GitHub user ID.
app.use("/api/projects", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, requireLogin, (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("origin") !== (process.env.FRONTEND_URL || "http://localhost:5173")) {
    return res.status(403).json({ message: "Invalid request origin" });
  }
  next();
});

// Reuse the authenticated, no-store project middleware above. Metrics are read-only.
app.use("/api/projects", requestTracker.middleware);
app.get("/api/projects/monitoring", route(async (req, res) => {
  try {
    res.json(await getMonitoring(pool, req.session.user.id, { cloudReady: cloudConfigured() }));
  } catch {
    res.status(503).json({ message: "Monitoring data unavailable. Check PostgreSQL and the backend." });
  }
}));

async function verifyRepository(req, res, values) {
  try {
    const repos = await authorizedRepositories(req.session.token);
    if (!repos.some(repo => repo.url.toLowerCase() === values[1].toLowerCase())) {
      res.status(403).json({ message: "Repository not authorized. Select it in your GitHub App installation first." });
      return false;
    }
    return true;
  } catch (error) {
    res.status(error.status === 401 ? 401 : 502).json({ message: error.status === 401 ? "GitHub authorization expired. Sign in again." : "Could not verify repository access. Try again." });
    return false;
  }
}

app.get("/api/projects", route(async (req, res) => {
  const result = await pool.query(`SELECT ${columns} FROM projects WHERE owner_id = $1 ORDER BY created_at DESC`, [req.session.user.id]);
  res.json(result.rows);
}));

// History is persisted in PostgreSQL; artifacts stay on disk.
app.get("/api/projects/builds", route(async (req, res) => {
  const owned = await pool.query("SELECT id FROM projects WHERE owner_id=$1", [req.session.user.id]);
  const ids = new Set(owned.rows.map(row => row.id));
  res.json((await listBuilds(req.session.user.id)).filter(job => ids.has(job.projectId)));
}));

app.post("/api/projects/:id/build", projectId, route(async (req, res) => {
  if (isAutoRunning() || isPublishing()) return res.status(409).json({ message: "A cloud deployment is running." });
  const result = await pool.query(`SELECT ${columns} FROM projects WHERE id=$1 AND owner_id=$2`, [req.params.id, req.session.user.id]);
  if (!result.rowCount) return res.status(404).json({ message: "Project not found" });
  const project = result.rows[0];
  let repos;
  try { repos = await authorizedRepositories(req.session.token); }
  catch (error) { return res.status(error.status === 401 ? 401 : 502).json({ message: "Could not verify GitHub access. Sign in again if needed." }); }
  const repo = repos.find(r => r.url.toLowerCase() === project.repository.toLowerCase());
  if (!repo) return res.status(403).json({ message: "Repository access is not authorized" });
  const invalid = validateBuild(project, repo);
  if (invalid) return res.status(400).json({ message: invalid });
  if (isAutoRunning() || isPublishing()) return res.status(409).json({ message: "A cloud deployment is running." });
  const id = await startBuild(req.session.user.id, project, repo);
  if (!id) return res.status(409).json({ message: "Another local build is running. Try again after it finishes." });
  res.status(202).json({ id, status: "building" });
}));

app.get("/api/projects/publications", route(async (req, res) => {
  const owned = await pool.query("SELECT id FROM projects WHERE owner_id=$1", [req.session.user.id]);
  const ids = new Set(owned.rows.map(row => row.id));
  res.json((await listPublications(req.session.user.id)).filter(job => ids.has(job.projectId)));
}));

app.post("/api/projects/:id/publish", projectId, route(async (req, res) => {
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "Another build or deployment is running." });
  if (!cloudConfigured()) return res.status(503).json({ message: "Set Cloudflare credentials in backend/.env." });
  const result = await pool.query(`SELECT ${columns} FROM projects WHERE id=$1 AND owner_id=$2`, [req.params.id, req.session.user.id]);
  if (!result.rowCount) return res.status(404).json({ message: "Project not found" });
  const project = result.rows[0];
  let repos;
  try { repos = await authorizedRepositories(req.session.token); }
  catch (error) { return res.status(error.status === 401 ? 401 : 502).json({ message: "Could not verify GitHub access. Sign in again if needed." }); }
  const repo = repos.find(r => r.url.toLowerCase() === project.repository.toLowerCase());
  if (!repo) return res.status(403).json({ message: "Repository access is not authorized" });
  const invalid = validateBuild(project, repo);
  if (invalid) return res.status(400).json({ message: invalid });
  const build = (await listBuilds(req.session.user.id)).find(b => b.projectId === project.id);
  if (build?.status !== "built" || build.configUpdatedAt !== new Date(project.updatedAt).toISOString()) return res.status(409).json({ message: "Build the current project configuration before deploying." });
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "Another build or deployment is running." });
  const id = await startPublication(req.session.user.id, project, build);
  if (!id) return res.status(409).json({ message: "Another deployment is running." });
  res.status(202).json({ id, status: "publishing" });
}));

app.post("/api/projects/:id/rollback", projectId, route(async (req, res) => {
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "Another build or deployment is running." });
  if (!cloudConfigured()) return res.status(503).json({ message: "Cloudflare credentials are unavailable." });
  if (typeof req.body?.publicationId !== "string" || !uuidPattern.test(req.body.publicationId)) return res.status(400).json({ message: "Invalid publication ID" });
  const owner = req.session.user.id;
  const result = await pool.query(`SELECT ${columns} FROM projects WHERE id=$1 AND owner_id=$2`, [req.params.id, owner]);
  if (!result.rowCount) return res.status(404).json({ message: "Project not found" });
  const project = result.rows[0];
  let repos;
  try { repos = await authorizedRepositories(req.session.token); }
  catch (error) { return res.status(error.status === 401 ? 401 : 502).json({ message: "Could not verify GitHub access. Sign in again if needed." }); }
  const repo = repos.find(r => r.url.toLowerCase() === project.repository.toLowerCase());
  if (!repo) return res.status(403).json({ message: "Repository access is not authorized" });
  const invalid = validateBuild(project, repo);
  if (invalid) return res.status(400).json({ message: invalid });
  const target = (await listPublications(owner)).find(p => p.id === req.body.publicationId && p.projectId === project.id);
  if (!target || target.status !== "live" || !uuidPattern.test(target.deploymentId || "")) return res.status(404).json({ message: "Verified rollback target not found" });
  // Do not allow a configuration edit or deletion while authorization was in flight.
  const fresh = await pool.query(`SELECT ${columns} FROM projects WHERE id=$1 AND owner_id=$2`, [project.id, owner]);
  if (!fresh.rowCount || new Date(fresh.rows[0].updatedAt).getTime() !== new Date(project.updatedAt).getTime()) return res.status(409).json({ message: "Project changed. Refresh and try again." });
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "Another build or deployment is running." });
  const id = await startRollback(owner, project, target);
  if (!id) return res.status(409).json({ message: "Another deployment is running." });
  res.status(202).json({ id, status: "publishing" });
}));

app.get("/api/projects/:id", projectId, route(async (req, res) => {
  const result = await pool.query(`SELECT ${columns} FROM projects WHERE id = $1 AND owner_id = $2`, [req.params.id, req.session.user.id]);
  if (!result.rowCount) return res.status(404).json({ success: false, message: "Project not found" });
  res.json(result.rows[0]);
}));

app.post("/api/projects", route(async (req, res) => {
  const values = validateProject(req.body);
  if (!values) return res.status(400).json({ success: false, message: "Invalid project configuration" });
  if (!await verifyRepository(req, res, values)) return;
  const result = await pool.query(`INSERT INTO projects (name, repository, branch, framework, install_command, build_command, output_directory, owner_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${columns}`, [...values, req.session.user.id]);
  res.status(201).json(result.rows[0]);
}));

app.put("/api/projects/:id", projectId, route(async (req, res) => {
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "A local build is running. Try again after it finishes." });
  const values = validateProject(req.body);
  if (!values) return res.status(400).json({ success: false, message: "Invalid project configuration" });
  if (!await verifyRepository(req, res, values)) return;
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "A build or deployment is running." });
  const result = await pool.query(`UPDATE projects SET name=$1, repository=$2, branch=$3, framework=$4,
    install_command=$5, build_command=$6, output_directory=$7, updated_at=NOW()
    WHERE id=$8 AND owner_id=$9 RETURNING ${columns}`, [...values, req.params.id, req.session.user.id]);
  if (!result.rowCount) return res.status(404).json({ success: false, message: "Project not found" });
  res.json(result.rows[0]);
}));

app.delete("/api/projects/:id", projectId, route(async (req, res) => {
  if (isAutoRunning() || isBuilding() || isPublishing()) return res.status(409).json({ message: "A local build is running. Try again after it finishes." });
  const result = await pool.query("DELETE FROM projects WHERE id=$1 AND owner_id=$2 RETURNING id", [req.params.id, req.session.user.id]);
  if (!result.rowCount) return res.status(404).json({ success: false, message: "Project not found" });
  res.json({ success: true, message: "Project deleted", id: result.rows[0].id });
}));

app.use((req, res) => res.status(404).json({ success: false, message: "API endpoint not found" }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === "23505") return res.status(409).json({ success: false, message: "A project with this name already exists" });
  if (error.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Invalid JSON body" });
  if (error.type === "entity.too.large") return res.status(413).json({ success: false, message: "Request body too large" });
  console.error("API error:", error.message);
  res.status(500).json({ success: false, message: "Internal server error" });
});

// Local-only prototype; production needs HTTPS, persistent sessions and hardened deployment isolation.
try {
  await recoverHistory();
  console.log("Persistent deployment history ready");
  await startAutoDeploy();
} catch (error) {
  console.error("History initialization failed. Run history.sql and check PostgreSQL:", error.message);
  await pool.end();
  process.exit(1);
}

app.listen(PORT, "127.0.0.1", async () => {
  console.log("================================");
  console.log("DeployX Backend Started");
  console.log(`Server: http://localhost:${PORT}`);
  try {
    await pool.query("SELECT 1");
    console.log("PostgreSQL Connected Successfully");
  } catch (error) {
    console.error("Database connection failed:", error.message);
  }
  console.log("================================");
});
