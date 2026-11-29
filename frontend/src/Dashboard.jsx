import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import Monitoring from "./Monitoring";
import {
  Rocket, Layers, Activity, Cloud, GitFork, Terminal, ArrowRight, LogOut, RefreshCw,
  Globe, Plus, Search, X, Settings, Trash2, Clock, Code2,
} from "lucide-react";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "");
const PRESETS = {
  vite: { label: "React / Vite", install: "npm ci", build: "npm run build", output: "dist" },
  static: { label: "HTML / CSS / JS", install: "", build: "", output: "." },
};
const initialForm = {
  name: "", repository: "", branch: "main", framework: "vite",
  install: PRESETS.vite.install, build: PRESETS.vite.build, output: PRESETS.vite.output,
};
const inputClass = "w-full rounded-xl border border-white/10 bg-[#080c12] px-4 py-3 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/10";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-black transition hover:bg-cyan-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-gray-300 transition hover:border-cyan-400/40 hover:text-white";

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/api/projects${path}`, {
      ...options,
      credentials: "include",
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Cannot reach the backend. Check that the API is running on port 5000 and CORS allows this frontend.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) { const error = new Error(data?.message || `API request failed (${response.status}).`); error.status = response.status; throw error; }
  if (data === null) throw new Error("Invalid API response.");
  return data;
}

async function authApi(path, options = {}) {
  const response = await fetch(`${API_URL}/api/auth${path}`, {
    ...options, credentials: "include", cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message || `GitHub request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function latestPerProject(jobs) {
  return [...new Map([...jobs].reverse().map(job => [job.projectId, job])).values()];
}

function Field({ label, children }) {
  return <label className="flex flex-col gap-2 text-sm font-medium text-gray-300">{label}{children}</label>;
}

export default function Dashboard() {
  const [projects, setProjects] = useState([]);
  const [builds, setBuilds] = useState([]);
  const [publications, setPublications] = useState([]);
  const latestBuilds = latestPerProject(builds);
  const lastSuccessfulPublications = latestPerProject(publications.filter(p => p.status === "live"));
  const [buildError, setBuildError] = useState("");
  const [buildRequest, setBuildRequest] = useState(false);
  const buildLock = useRef(false);
  const runningBuild = buildRequest || builds.some(b => b.status === "building") || publications.some(p => p.status === "publishing");

  const [tab, setTab] = useState("projects");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(initialForm);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authReload, setAuthReload] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [repositories, setRepositories] = useState([]);
  const [repoLoading, setRepoLoading] = useState(false);
  const [repoError, setRepoError] = useState("");
  const [repoSearch, setRepoSearch] = useState("");
  const [repoReload, setRepoReload] = useState(0);

  useEffect(() => {
    setBuilds([]); setPublications([]); setBuildError("");
    if (!user) return;
    const controller = new AbortController();
    let pending = false;
    async function refreshBuilds() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const [data, cloud] = await Promise.all([api("/builds", { signal: controller.signal }), api("/publications", { signal: controller.signal })]);
        if (!Array.isArray(data) || !Array.isArray(cloud)) throw new Error("Invalid job history.");
        if (!controller.signal.aborted) { setBuilds(data); setPublications(cloud); setBuildError(""); }
      } catch (error) {
        if (!controller.signal.aborted) setBuildError(error.message);
      } finally { pending = false; }
    }
    refreshBuilds();
    const timer = setInterval(refreshBuilds, 2000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [user]);

  async function publishProject(project) {
    if (!user || runningBuild || buildLock.current || busy || loggingOut) return;
    if (!window.confirm(`Publish ${project.name} publicly to Cloudflare Pages? Anyone with the URL can view the site.`)) return;
    buildLock.current = true; setBuildRequest(true); setActionError(""); setNotice("");
    try {
      await api(`/${encodeURIComponent(project.id)}/publish`, { method: "POST" });
      setTab("deployments"); setNotice("Cloud deployment requested. Follow the publishing logs below.");
      setPublications(await api("/publications"));
    } catch (error) { setActionError(error.message); }
    finally { buildLock.current = false; setBuildRequest(false); }
  }

  async function rollbackPublication(publication) {
    if (!user || runningBuild || buildLock.current || busy || loggingOut || buildError) return;
    if (!window.confirm(`Restore ${publication.projectName} to commit ${publication.commit?.slice(0,12)}? The public production website will change. GitHub source will not change, and later pushes may deploy newer code.`)) return;
    buildLock.current = true; setBuildRequest(true); setActionError(""); setNotice("");
    try {
      await api(`/${encodeURIComponent(publication.projectId)}/rollback`, { method: "POST", body: JSON.stringify({ publicationId: publication.id }) });
      setNotice("Rollback requested. Follow the new publication record below.");
      setPublications(await api("/publications"));
    } catch (error) { setActionError(error.message); }
    finally { buildLock.current = false; setBuildRequest(false); }
  }

  async function buildProject(project) {
    if (!user || runningBuild || buildLock.current || busy || loggingOut) return;
    buildLock.current = true;
    setBuildRequest(true); setActionError(""); setNotice("");
    try {
      await api(`/${encodeURIComponent(project.id)}/build`, { method: "POST" });
      setTab("logs");
      setNotice("Local build requested. Follow the build logs below.");
      const data = await api("/builds");
      setBuilds(data);
    } catch (error) { setActionError(error.message); }
    finally { buildLock.current = false; setBuildRequest(false); }
  }


  useEffect(() => {
    const controller = new AbortController();
    setAuthLoading(true);
    setAuthError("");
    authApi("/me", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setUser(data?.authenticated ? data.user : null); })
      .catch(error => {
        if (controller.signal.aborted) return;
        setUser(null);
        if (error.status !== 401) setAuthError("Could not check GitHub login. Verify the backend and try again.");
      })
      .finally(() => { if (!controller.signal.aborted) setAuthLoading(false); });
    return () => controller.abort();
  }, [authReload]);

  useEffect(() => {
    if (!user || !importOpen) return;
    const controller = new AbortController();
    setRepoLoading(true); setRepoError(""); setRepositories([]);
    authApi("/repositories", { signal: controller.signal })
      .then(data => {
        if (!Array.isArray(data)) throw new Error("Invalid repository list.");
        if (!controller.signal.aborted) setRepositories(data);
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          setUser(null); setImportOpen(false);
          setAuthError("Your session expired. Sign in again to import repositories.");
        } else setRepoError(error.message || "Unable to retrieve repositories.");
      })
      .finally(() => { if (!controller.signal.aborted) setRepoLoading(false); });
    return () => controller.abort();
  }, [user, importOpen, repoReload]);

  async function logout() {
    if (loggingOut || busy) return;
    setLoggingOut(true); setAuthError("");
    try {
      await authApi("/logout", { method: "POST" });
      setUser(null); setProjects([]); setBuilds([]); setPublications([]); setImportOpen(false); setRepositories([]); setFormOpen(false); setLoadError("");
      setNotice("Signed out of GitHub. Sign in again to access your projects.");
    } catch (error) { setAuthError(error.message || "Could not sign out."); }
    finally { setLoggingOut(false); }
  }

  function openImport() {
    if (!user || busy || loading || loadError || loggingOut) return;
    setTab("projects"); setFormOpen(false); setImportOpen(true);
    setRepoSearch(""); setNotice(""); setRepoError("");
  }

  function importRepository(repo) {
    if (!user || busy || loading || loadError || loggingOut) return;
    const name = repo.name.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "").slice(0, 63) || "my-project";
    setEditingId(null); setError(""); setNotice(""); setActionError("");
    setForm({ ...initialForm, name, repository: repo.url, branch: repo.branch || "main" });
    setImportOpen(false); setFormOpen(true);
  }

  const filteredRepositories = repositories.filter(repo => `${repo.fullName} ${repo.language || ""}`.toLowerCase().includes(repoSearch.toLowerCase()));

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setProjects([]); setLoadError("");
    if (authLoading || !user) { setLoading(false); return () => controller.abort(); }
    setLoading(true);
    api("", { signal: controller.signal })
      .then(data => {
        if (!Array.isArray(data)) throw new Error("Invalid project list.");
        if (!controller.signal.aborted) setProjects(data);
      })
      .catch(error => { if (!controller.signal.aborted) { if (error.status === 401) { setUser(null); setAuthError(error.message); } else setLoadError(error.message); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload, user, authLoading]);

  const visible = projects.filter(p => `${p.name} ${p.repository} ${p.branch}`.toLowerCase().includes(search.toLowerCase()));
  const navigation = [
    { id: "projects", label: "Projects", icon: Layers },
    { id: "deployments", label: "Deployments", icon: Rocket },
    { id: "logs", label: "Build Logs", icon: Terminal },
    { id: "monitoring", label: "Monitoring", icon: Activity },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  function openForm(project = null) {
    if (!user || authLoading || busy || loading || loadError) return;
    setTab("projects"); setImportOpen(false); setNotice(""); setError(""); setActionError("");
    setEditingId(project?.id ?? null);
    setForm(project ? { ...initialForm, ...project } : { ...initialForm });
    setFormOpen(true);
  }
  function change(key, value) { setForm(f => ({ ...f, [key]: value })); }
  function selectFramework(value) {
    const preset = PRESETS[value];
    setForm(f => ({ ...f, framework: value, install: preset.install, build: preset.build, output: preset.output }));
  }
  async function saveProject(event) {
    event.preventDefault();
    if (!user || authLoading || lock.current || loading || loadError) return;
    setError(""); setNotice(""); setActionError("");
    const name = form.name.trim();
    const repo = form.repository.trim().replace(/\/$/, "");
    const branch = form.branch.trim();
    const output = form.output.trim();
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(name)) { setError("Use a lowercase project name with letters, numbers and hyphens (1–63 characters)."); return; }
    if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) { setError("Enter a GitHub repository URL, e.g. https://github.com/username/my-portfolio."); return; }
    if (!branch || !output) { setError("Branch and output directory are required."); return; }
    if (projects.some(p => p.name === name && p.id !== editingId)) { setError("A project with this name already exists."); return; }
    const payload = { name, repository: repo, branch, framework: form.framework,
      install: form.install.trim(), build: form.build.trim(), output };
    lock.current = true;
    setBusy(true);
    try {
      const project = await api(editingId ? `/${encodeURIComponent(editingId)}` : "", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      setProjects(old => editingId ? old.map(p => p.id === editingId ? project : p) : [project, ...old]);
      setFormOpen(false); setSearch("");
      setNotice(editingId ? "Project configuration updated in the database." : "Project created. Use Build to prepare a local website artifact.");
    } catch (error) { if (error.status === 401) { setUser(null); setProjects([]); setFormOpen(false); setAuthError(error.message); } else setError(error.message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function removeProject(project) {
    if (!user || authLoading || lock.current || loading || loadError || !window.confirm(`Delete the database configuration for ${project.name}?`)) return;
    lock.current = true;
    setBusy(true); setNotice(""); setActionError("");
    try {
      await api(`/${encodeURIComponent(project.id)}`, { method: "DELETE" });
      setProjects(old => old.filter(p => p.id !== project.id));
      if (editingId === project.id) setFormOpen(false);
      setNotice("Project configuration deleted from the database.");
    } catch (error) { if (error.status === 401) { setUser(null); setProjects([]); setFormOpen(false); setAuthError(error.message); } else setActionError(error.message); }
    finally { lock.current = false; setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-[#05070b] text-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080b12]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-8">
          <Link to="/" className="flex items-center gap-3">
            <div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-2.5"><Rocket size={23} className="text-cyan-400" /></div>
            <span className="text-2xl font-bold tracking-tight">Deploy<span className="text-cyan-400">X</span></span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-cyan-400/20 bg-cyan-400/5 px-3 py-1 text-xs text-cyan-300">{authLoading ? "Checking session…" : !user ? "Sign in required" : loading ? "Connecting…" : loadError ? "API unavailable" : "Local API connected"}</span>
            {authLoading ? <span className="text-xs text-gray-400">Checking session…</span> : user ? <>
              <div className="flex items-center gap-2"><img src={user.avatarUrl} alt="GitHub profile" className="h-9 w-9 rounded-full border border-white/15"/><div className="text-sm"><p className="font-medium">{user.name || user.login}</p><p className="text-xs text-gray-400">@{user.login}</p></div></div>
              <button disabled={loggingOut || busy || runningBuild} onClick={logout} className={`${secondary} disabled:opacity-40`}><LogOut size={16}/>{loggingOut ? "Signing out…" : "Sign out"}</button>
            </> : <a href={`${API_URL}/api/auth/github`} className={primary}><GitFork size={17}/> Continue with GitHub</a>}
            <Link to="/" className="text-sm text-gray-400 hover:text-white">Home</Link>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1500px] lg:min-h-[calc(100vh-76px)] lg:grid-cols-[235px_minmax(0,1fr)]">
        <aside className="border-b border-white/10 bg-[#080b12] p-4 lg:border-b-0 lg:border-r lg:p-5">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-[.2em] text-gray-500">Workspace</p>
          <nav className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-1" aria-label="Dashboard navigation">
            {navigation.map(({ id, label, icon: Icon }) => <button key={id} disabled={busy} onClick={() => { setTab(id); setFormOpen(false); setImportOpen(false); setNotice(""); }} aria-current={tab === id ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${tab === id ? "border border-cyan-400/20 bg-cyan-400/10 text-cyan-300" : "border border-transparent text-gray-400 hover:bg-white/5 hover:text-white"}`}><Icon size={19} />{label}</button>)}
          </nav>
          <div className="mt-10 hidden rounded-xl border border-white/10 bg-white/[.03] p-4 lg:block"><Cloud size={23} className="mb-3 text-cyan-400"/><p className="text-sm font-medium">Cloud engine</p><p className="mt-2 text-xs leading-relaxed text-gray-400">Local Docker builds and Cloudflare Pages publishing. Trusted static and React / Vite projects only.</p></div>
        </aside>
        <main className="min-w-0 px-5 py-9 md:px-10">
          {authLoading ? <p role="status" className="p-8 text-gray-400">Checking your session…</p> : !user ? <section className="rounded-2xl border border-cyan-400/20 bg-[#0b1019] p-8 text-center">
            <GitFork size={36} className="mx-auto mb-4 text-cyan-400"/><h1 className="text-2xl font-bold">Sign in to DeployX</h1><p className="my-4 text-sm text-gray-400">Your project configurations are private to your GitHub account.</p>
            {authError && <p role="alert" className="mb-4 text-sm text-red-300">{authError}</p>}
            <a href={`${API_URL}/api/auth/github`} className={primary}>Continue with GitHub <ArrowRight size={16}/></a>
          </section> : <>
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-cyan-400">Developer workspace</p><h1 className="text-3xl font-bold tracking-tight md:text-4xl">{navigation.find(n => n.id === tab)?.label}</h1><p className="mt-3 text-sm text-gray-400">{tab === "monitoring" ? "Track deployment outcomes and local backend performance." : "Manage your website projects and deployment configurations."}</p></div>
            <div className="flex flex-wrap gap-2">
              {tab === "projects" && <button disabled={!user || busy || loading || !!loadError || loggingOut} className={`${secondary} disabled:opacity-40`} onClick={openImport}><GitFork size={18}/> Import Repository</button>}
              <button disabled={busy || loading || !!loadError} className={`${primary} disabled:opacity-40`} onClick={() => openForm()}><Plus size={19}/> New Project</button>
            </div>
          </div>
          {authError && <div role="alert" className="mb-5 rounded-xl border border-red-400/30 p-4 text-sm text-red-200">{authError}<button className={`${secondary} ml-3`} onClick={() => setAuthReload(n => n + 1)}>Retry session</button></div>}
          {loadError && <div role="alert" className="mb-5 rounded-xl border border-red-400/30 p-4 text-sm text-red-200">{loadError}<button className={`${secondary} ml-3`} onClick={() => setReload(n => n + 1)}>Retry</button></div>}
          {actionError && <p role="alert" className="mb-5 rounded-xl border border-red-400/30 p-4 text-sm text-red-200">{actionError}</p>}
          {notice && <p role="status" className="mb-5 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4 text-sm text-cyan-300">{notice}</p>}
          {tab === "projects" && <>
            {importOpen && user && <section className="mb-8 rounded-2xl border border-cyan-400/20 bg-[#0b1019] p-5 md:p-7">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Import Git Repository</h2><p className="mt-2 text-sm text-gray-400">Repositories authorized for your GitHub account. Select one to configure a project.</p></div><button className={secondary} onClick={() => setImportOpen(false)} aria-label="Close repository import"><X size={19}/></button></div>
              <div className="mb-5 flex flex-wrap gap-3"><input className={`${inputClass} flex-1`} aria-label="Search repositories" placeholder="Search repositories…" value={repoSearch} onChange={e => setRepoSearch(e.target.value)}/><button className={secondary} disabled={repoLoading} onClick={() => setRepoReload(n => n+1)}><RefreshCw size={17}/> Refresh</button></div>
              {repoLoading ? <p role="status" className="py-6 text-sm text-gray-400">Loading authorized repositories…</p> : repoError ? <p role="alert" className="py-4 text-sm text-red-300">{repoError}</p> : !filteredRepositories.length ? <p className="py-4 text-sm text-gray-400">{repositories.length ? "No matching repositories." : "No repositories available. Check your GitHub App installation permissions."}</p> : <div className="divide-y divide-white/10">{filteredRepositories.map(repo => <article key={repo.id} className="flex flex-wrap items-center gap-3 py-4"><GitFork className="text-cyan-400" size={23}/><div className="min-w-0 flex-1"><h3 className="break-all text-sm font-semibold">{repo.fullName}</h3><p className="mt-1 text-xs text-gray-400">{repo.language || "Unknown language"} · {repo.branch} · {repo.private ? "Private" : "Public"}</p></div><button disabled={busy || loggingOut} className={primary} onClick={() => importRepository(repo)}>Import <ArrowRight size={16}/></button></article>)}</div>}
              <p className="mt-5 text-xs text-gray-500">Import saves configuration only. Select the correct framework on the next form; framework selection is manual; use Build after saving the project.</p>
            </section>}
            <div className="mb-8 grid gap-4 sm:grid-cols-3">
              {[{ label: "Total projects", value: loading || loadError ? "—" : projects.length, icon: Layers }, { label: "Built projects", value: latestBuilds.filter(b => b.status === "built" && projects.some(p => p.id === b.projectId && b.configUpdatedAt === new Date(p.updatedAt).toISOString())).length, icon: Rocket }, { label: "Published websites", value: lastSuccessfulPublications.filter(b => projects.some(p => p.id === b.projectId)).length, icon: Globe }].map(({ label, value, icon: Icon }) => <div key={label} className="rounded-2xl border border-white/10 bg-[#0b1019] p-5"><Icon size={22} className="mb-5 text-cyan-400"/><p className="text-3xl font-bold">{value}</p><p className="mt-2 text-sm text-gray-400">{label}</p></div>)}
            </div>
            {formOpen && <section className="mb-8 rounded-2xl border border-cyan-400/20 bg-[#0b1019] p-5 md:p-7">
              <div className="mb-6 flex items-center justify-between"><div><h2 className="text-xl font-bold">{editingId ? "Edit project" : "Configure new project"}</h2><p className="mt-2 text-sm text-gray-400">Save configuration to PostgreSQL. Select the correct framework. No repository is cloned or built yet.</p></div><button className="rounded-lg p-2 text-gray-400 hover:bg-white/10" aria-label="Close form" disabled={busy} onClick={() => setFormOpen(false)}><X size={22}/></button></div>
              <form onSubmit={saveProject} className="grid gap-5">
                <fieldset disabled={busy} className="grid gap-5">
                <div className="grid gap-5 md:grid-cols-2">
                  <Field label="Project name"><input required maxLength={63} className={inputClass} placeholder="my-portfolio" value={form.name} onChange={e => change("name", e.target.value)}/></Field>
                  <Field label="GitHub repository URL"><input required type="url" className={inputClass} placeholder="https://github.com/user/repo" value={form.repository} onChange={e => change("repository", e.target.value)}/></Field>
                  <Field label="Framework"><select className={inputClass} value={form.framework} onChange={e => selectFramework(e.target.value)}>{Object.entries(PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select></Field>
                  <Field label="Branch"><input required className={inputClass} value={form.branch} onChange={e => change("branch", e.target.value)}/></Field>
                  <Field label="Install command"><input className={inputClass} value={form.install} onChange={e => change("install", e.target.value)} placeholder="Not required for static HTML"/></Field>
                  <Field label="Build command"><input className={inputClass} value={form.build} onChange={e => change("build", e.target.value)} placeholder="Not required for static HTML"/></Field>
                  <Field label="Output directory"><input required className={inputClass} value={form.output} onChange={e => change("output", e.target.value)}/></Field>
                </div>
                {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                <div className="flex flex-wrap gap-3"><button type="submit" className={`${primary} disabled:opacity-40`} disabled={busy || loading || !!loadError}>{busy ? "Saving…" : editingId ? "Save Changes" : "Create Project"}<ArrowRight size={16}/></button><button type="button" className={secondary} onClick={() => setFormOpen(false)}>Cancel</button></div>
                </fieldset>
              </form>
            </section>}
            <section>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><h2 className="text-xl font-semibold">Your projects</h2><label className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-[#0b1019] px-4 py-2.5 sm:w-72"><Search size={18} className="text-gray-500"/><input aria-label="Search projects" className="w-full bg-transparent text-sm outline-none placeholder:text-gray-500" placeholder="Search projects..." value={search} onChange={e => setSearch(e.target.value)}/></label></div>
              {loading ? <p role="status" className="p-8 text-center text-gray-400">Loading projects…</p> : loadError ? <p className="p-8 text-center text-gray-400">Project list unavailable. Retry the connection above.</p> : !visible.length ? <div className="rounded-2xl border border-dashed border-white/15 bg-[#0b1019]/60 px-6 py-16 text-center"><Layers size={42} className="mx-auto mb-5 text-cyan-400"/><h3 className="text-xl font-semibold">{projects.length ? "No matching projects" : "Create your first project"}</h3><p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-gray-400">{projects.length ? "Try a different search." : "Add a GitHub repository and configure how your website will be built."}</p>{!projects.length && <button className={`${primary} mt-6`} onClick={() => openForm()}><Plus size={18}/> Add Project</button>}</div> : <div className="grid gap-4 xl:grid-cols-2">{visible.map(p => <article key={p.id} className="min-w-0 rounded-2xl border border-white/10 bg-[#0b1019] p-5 transition hover:border-cyan-400/30"><div className="flex items-start gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-3"><Code2 size={23} className="text-cyan-400"/></div><div className="min-w-0 flex-1"><h3 className="break-all font-semibold">{p.name}</h3><a href={p.repository} target="_blank" rel="noreferrer" className="mt-1 block truncate text-sm text-gray-400 hover:text-cyan-400">{p.repository.replace("https://github.com/", "")}</a></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-gray-400">{lastSuccessfulPublications.some(b => b.projectId === p.id) ? "Published" : latestBuilds.find(b => b.projectId === p.id && b.configUpdatedAt === new Date(p.updatedAt).toISOString())?.status || "Not built"}</span></div><div className="mt-5 flex flex-wrap gap-4 text-xs text-gray-400"><span className="flex items-center gap-2"><GitFork size={15}/>{p.branch}</span><span>{PRESETS[p.framework]?.label || p.framework}</span><span className="flex items-center gap-2"><Clock size={15}/>{p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : "—"}</span></div><div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4"><button disabled={busy || runningBuild} className={`${secondary} disabled:opacity-40`} onClick={() => openForm(p)}><Settings size={16}/> Configure</button><button title="Build a configured trusted website" disabled={busy || runningBuild || loggingOut || !["static", "vite"].includes(p.framework)} className={`${primary} disabled:opacity-40`} onClick={() => buildProject(p)}><Rocket size={16}/> {runningBuild ? "Busy" : "Build"}</button><button disabled={busy || runningBuild || loggingOut || !latestBuilds.some(b => b.projectId === p.id && b.status === "built" && b.configUpdatedAt === new Date(p.updatedAt).toISOString())} title="Build the current project first" className={`${primary} disabled:opacity-40`} onClick={() => publishProject(p)}><Cloud size={16}/> Deploy</button><button aria-label={`Delete ${p.name}`} disabled={busy || runningBuild} onClick={() => removeProject(p)} className="ml-auto rounded-lg p-2 text-gray-500 hover:bg-red-500/10 hover:text-red-300"><Trash2 size={19}/></button></div>{lastSuccessfulPublications.find(b => b.projectId === p.id)?.url && <a href={lastSuccessfulPublications.find(b => b.projectId === p.id).url} target="_blank" rel="noopener noreferrer" className="mt-4 block break-all text-sm text-cyan-400 hover:underline">{lastSuccessfulPublications.find(b => b.projectId === p.id).url}</a>}</article>)}</div>}
            </section>
          </>}
          {tab === "deployments" && <section className="rounded-2xl border border-white/10 bg-[#0b1019] p-6">
            <Cloud size={32} className="mb-4 text-cyan-400"/><h2 className="text-xl font-semibold">Cloud deployments</h2>
            <p className="my-4 text-sm text-gray-400">Publication and rollback history saved in PostgreSQL. The latest verified record is not continuous uptime. Restore an earlier successful production deployment without rebuilding.</p>
            {buildError && <p className="text-red-300">{buildError}</p>}
            {!publications.length && <p className="text-gray-400">No cloud deployments yet. Build a project, then click Deploy.</p>}
            {publications.map(b => {
              const latest = lastSuccessfulPublications.find(p => p.projectId === b.projectId);
              const isLatest = latest?.id === b.id;
              const eligible = b.status === "live" && b.deploymentId && latest && latest.deploymentId !== b.deploymentId;
              return <article key={b.id} className="my-3 rounded-xl border border-white/10 bg-black/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold break-all">{b.projectName}</h3><span className={b.status === "live" ? "text-green-400" : b.status === "failed" ? "text-red-300" : "text-cyan-400"}>{b.status === "live" ? (b.operation === "rollback" ? "Restored" : "Published") : b.status}</span></div>
                <p className="mt-2 text-xs text-gray-400">{new Date(b.startedAt).toLocaleString()} · {b.commit?.slice(0,12) || "—"} · {b.operation === "rollback" ? "Rollback" : "Deployment"}{isLatest ? " · Latest verified production" : ""}</p>
                <p className="mt-2 break-all text-xs text-gray-400">Cloud project: {b.cloudProject}</p>
                <pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-gray-300">{b.logs.join("\n")}</pre>
                {b.url && <a href={b.url} target="_blank" rel="noopener noreferrer" className="mt-4 block break-all text-sm text-cyan-400 hover:underline">{b.url}</a>}
                {eligible && <button type="button" disabled={!user || busy || runningBuild || loggingOut || !!buildError} onClick={() => rollbackPublication(b)} className={`${secondary} mt-4 disabled:opacity-40`}><RefreshCw size={16}/> Rollback to this version</button>}
              </article>;
            })}
          </section>}
          {tab === "logs" && <section className="rounded-2xl border border-white/10 bg-[#0b1019] p-6"><div className="flex items-center gap-3"><Terminal className="text-cyan-400"/><h2 className="font-semibold">Build output</h2></div><p className="mt-3 text-xs text-gray-400">History saved in PostgreSQL. Updates every 2 seconds while connected. Cloud upload logs are in Deployments.</p>{buildError && <p className="mt-3 text-red-300">{buildError}</p>}{!builds.length && <p className="mt-5 text-sm text-gray-400">No build jobs yet.</p>}{builds.map(b => <article key={b.id} className="mt-5 rounded-xl border border-white/10 bg-black/40 p-4"><div className="flex justify-between gap-3"><h3 className="font-semibold break-all">{b.projectName}</h3><span className={b.status === "failed" ? "text-red-300" : b.status === "built" ? "text-green-400" : "text-cyan-400"}>{b.status}</span></div><p className="mt-2 text-xs text-gray-400">{new Date(b.startedAt).toLocaleString()} · {b.commit?.slice(0,12) || "—"}</p><pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-gray-300">{b.logs.join("\n")}</pre>{b.artifact && <p className="mt-4 break-all text-xs text-gray-400">Artifact: ~/.deployx-builds/{b.artifact}</p>}</article>)}</section>}
          {tab === "monitoring" && <Monitoring key={String(user.id)} api={api} />}
          {tab === "settings" && <section className="rounded-2xl border border-white/10 bg-[#0b1019] p-6"><h2 className="mb-5 text-xl font-semibold">Platform integrations</h2>{[{name:"GitHub authentication",icon:GitFork},{name:"Backend API",icon:Code2},{name:"Cloudflare hosting",icon:Cloud},{name:"Monitoring",icon:Activity}].map(({name,icon:Icon}) => <div key={name} className="flex flex-wrap items-center gap-3 border-b border-white/5 py-4 last:border-0"><Icon size={20} className="text-cyan-400"/><span className="flex-1 text-sm">{name}</span><span className="text-xs text-gray-400">{name === "Backend API" ? (loading ? "Checking…" : loadError ? "Unavailable" : "Connected") : name === "GitHub authentication" ? (authLoading ? "Checking…" : user ? "Connected" : "Not connected") : name === "Cloudflare hosting" ? "See Monitoring" : "Built-in dashboard"}</span></div>)}<p className="mt-5 text-xs leading-relaxed text-gray-500">GitHub login is required. Project configurations are scoped to your GitHub account. Do not enter API tokens or secrets.</p></section>}
          </>}
        </main>
      </div>
    </div>
  );
}
