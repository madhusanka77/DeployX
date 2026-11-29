import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Rocket, Layers, Activity, Cloud, GitFork, Terminal, Globe, Search, Settings, Code2, ShieldCheck, ArrowRight } from 'lucide-react';
import Monitoring from './Monitoring.jsx';

const panel = 'rounded-2xl border border-white/10 bg-[#0b1019] p-5 md:p-6';
const nav = [
  { id: 'projects', label: 'Projects', icon: Layers },
  { id: 'deployments', label: 'Deployments', icon: Rocket },
  { id: 'logs', label: 'Build Logs', icon: Terminal },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];
const projects = [
  { name: 'portfolio-demo', repository: 'example/portfolio-demo', framework: 'HTML / CSS / JS', branch: 'main', output: '.', command: 'Static asset verification', commit: '8c142a7' },
  { name: 'react-demo', repository: 'example/react-demo', framework: 'React / Vite', branch: 'main', output: 'dist', command: 'npm ci → npm run build', commit: '3f7a892' },
];
const builds = [
  { name: 'react-demo', commit: '3f7a892', status: 'built', date: '2026-11-29T10:10:00Z', logs: ['Checking Docker image…', 'Cloning authorized repository…', 'Jenkins validation passed.', 'Installing locked dependencies: npm ci', 'Running npm run build in Docker (network disabled)…', 'Verified index.html and packaged dist/.', 'Build successful. Artifact ready for publishing.'] },
  { name: 'portfolio-demo', commit: 'b4e102c', status: 'built', date: '2026-11-28T11:00:00Z', logs: ['Checking Docker image…', 'Cloning authorized repository…', 'Verified updated static assets.', 'Build successful.'] },
  { name: 'portfolio-demo', commit: '8c142a7', status: 'built', date: '2026-11-28T09:00:00Z', logs: ['Checking Docker image…', 'Cloning authorized repository…', 'Running static asset verification…', 'Verified index.html.', 'Build successful.'] },
  { name: 'react-demo', commit: '1e734a8', status: 'failed', date: '2026-11-27T08:20:00Z', logs: ['Checking Docker image…', 'Installing locked dependencies: npm ci', 'Build stopped: dependency lockfile does not match package.json.'] },
];
const deployments = [
  { name: 'react-demo', commit: '3f7a892', status: 'Published', date: '2026-11-29T10:12:00Z', logs: ['Checking verified static artifact…', 'Preparing Cloudflare Pages project…', 'Uploading static files with Wrangler…', 'Verifying production deployment…', 'Production deployment successful.'] },
  { name: 'portfolio-demo', commit: '8c142a7', status: 'Restored', date: '2026-11-28T12:00:00Z', logs: ['Checking previous successful production deployment…', 'Requesting rollback…', 'Verifying restored version…', 'Production rollback successful.'] },
  { name: 'portfolio-demo', commit: 'b4e102c', status: 'Published', date: '2026-11-28T11:03:00Z', logs: ['Checking verified static artifact…', 'Uploading updated static files with Wrangler…', 'Production deployment successful.'] },
  { name: 'portfolio-demo', commit: '8c142a7', status: 'Published', date: '2026-11-28T09:03:00Z', logs: ['Checking verified static artifact…', 'Uploading static files with Wrangler…', 'Production deployment successful.'] },
  { name: 'portfolio-demo', commit: '91a22f0', status: 'Failed', date: '2026-11-27T09:00:00Z', logs: ['Checking verified static artifact…', 'Upload interrupted. Publication unsuccessful.'] },
];
const demoData = {
  sampledAt: '2026-11-29T10:15:00Z', projects: 2,
  deployments: { total: 4, successful: 3, failed: 1, publishing: 0, successRate: 75, rollbacks: 1 },
  builds: { successful: 3, failed: 1, running: 0, averageSeconds: 48.5 },
  process: { uptimeSeconds: 3720, memoryMiB: 70.7 },
  requests: { total: 41, averageMs: 13.7, errors: 0, since: '2026-11-29T09:13:00Z' },
  activity: Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${23+i}`, successful: i === 5 ? 2 : i === 6 ? 1 : 0, failed: i === 4 ? 1 : 0 })),
  services: { lastBuild: '2026-11-29T10:10:00Z', lastPublication: '2026-11-29T10:12:00Z', jenkinsConfigured: true, cloudConfigured: true, autoEnabled: true },
  auto: { queued: 0, running: 0, succeeded: 1, failed: 1, lastJenkinsPublication: '2026-11-29T10:12:00Z' },
};
const examples = [
  { name: 'Portfolio website', url: 'https://deployx-e3f0461e2a9644988d0fb18a2fd99872.pages.dev/' },
  { name: 'React / Vite demo', url: 'https://deployx-7105bfab4c0a440c88cc0f14a55cb080.pages.dev/' },
];
const integrations = [
  ['GitHub authentication & repository import', 'OAuth and authorized repository selection in the local prototype.'],
  ['Jenkins validation', 'Webhook-triggered commit validation before automatic builds.'],
  ['Docker build engine', 'Trusted static and React / Vite builds; isolated build environments.'],
  ['Cloudflare Pages', 'Verified static artifact publishing and production rollback.'],
  ['PostgreSQL', 'Persistent project configurations, history and webhook job records.'],
  ['Built-in monitoring', 'Deployment outcomes, API performance and process metrics.'],
];
function JobCard({ job }) {
  return <article className="rounded-xl border border-white/10 bg-black/25 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{job.name}</h3><span className={job.status.toLowerCase() === 'failed' ? 'text-red-300 text-sm' : 'text-emerald-300 text-sm'}>{job.status}</span></div>
    <p className="mt-2 text-xs text-gray-400">Sample record · {job.date.slice(0,10)} · {job.commit}</p>
    <pre className="mt-4 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-gray-300">{job.logs.join('\n')}</pre>
  </article>;
}
export default function DemoDashboard() {
  const [tab,setTab] = useState('projects');
  const [search,setSearch] = useState('');
  const [expanded,setExpanded] = useState(null);
  const visible = projects.filter(p => `${p.name} ${p.repository} ${p.framework}`.toLowerCase().includes(search.toLowerCase()));
  useEffect(() => { window.scrollTo(0,0); }, []);
  return <div className="min-h-screen bg-[#05070b] text-white">
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#080b12]/95 backdrop-blur-xl"><div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-8">
      <Link to="/" className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/30 bg-cyan-400/10 p-2.5"><Rocket size={23} className="text-cyan-400"/></div><span className="text-2xl font-bold tracking-tight">Deploy<span className="text-cyan-400">X</span></span></Link>
      <div className="flex flex-wrap items-center gap-4"><span className="rounded-full border border-cyan-400/20 bg-cyan-400/5 px-3 py-1 text-xs text-cyan-300">Public showcase · Read-only</span><Link to="/" className="text-sm text-gray-400 hover:text-white">Home</Link></div>
    </div></header>
    <div className="mx-auto grid max-w-[1500px] lg:min-h-[calc(100vh-76px)] lg:grid-cols-[235px_minmax(0,1fr)]">
      <aside className="border-b border-white/10 bg-[#080b12] p-4 lg:border-b-0 lg:border-r lg:p-5"><p className="mb-3 px-3 text-xs font-semibold uppercase tracking-[.2em] text-gray-500">Workspace</p><nav className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-1" aria-label="Demo navigation">{nav.map(({id,label,icon:Icon}) => <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab===id?'page':undefined} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${tab===id?'border border-cyan-400/20 bg-cyan-400/10 text-cyan-300':'border border-transparent text-gray-400 hover:bg-white/5 hover:text-white'}`}><Icon size={19}/>{label}</button>)}</nav>
        <div className="mt-10 hidden rounded-xl border border-white/10 bg-white/[.03] p-4 lg:block"><Cloud size={23} className="mb-3 text-cyan-400"/><p className="text-sm font-medium">Cloud engine</p><p className="mt-2 text-xs leading-relaxed text-gray-400">The operational backend runs locally. This hosted frontend does not connect to Docker, GitHub OAuth or a database.</p></div>
      </aside>
      <main className="min-w-0 px-5 py-9 md:px-10">
        <div className="mb-6"><p className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-cyan-400">Developer workspace · Demo</p><h1 className="text-3xl font-bold tracking-tight md:text-4xl">{nav.find(n=>n.id===tab).label}</h1><p className="mt-3 text-sm text-gray-400">Explore the DeployX V1.0 interface and its deployment workflow.</p></div>
        <div className="mb-6 rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4 text-sm leading-relaxed text-cyan-200"><span className="font-semibold">Portfolio preview.</span> Projects, logs and metrics below are illustrative samples. No sign-in, builds, deployments, rollback or backend requests are performed in this public demo.</div>
        {tab==='projects' && <>
          <div className="mb-8 grid gap-4 sm:grid-cols-3">{[{label:'Sample projects',value:2,icon:Layers},{label:'Sample built projects',value:2,icon:Rocket},{label:'Sample published websites',value:2,icon:Globe}].map(({label,value,icon:Icon})=><article key={label} className={panel}><Icon size={22} className="mb-5 text-cyan-400"/><p className="text-3xl font-bold">{value}</p><p className="mt-2 text-sm text-gray-400">{label}</p></article>)}</div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><h2 className="text-xl font-semibold">Example projects</h2><label className="flex w-full items-center gap-2 rounded-xl border border-white/10 bg-[#0b1019] px-4 py-2.5 sm:w-72"><Search size={18} className="text-gray-500"/><input aria-label="Search example projects" className="w-full bg-transparent text-sm outline-none" placeholder="Search projects…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
          {!visible.length && <p className={panel}>No matching example projects.</p>}
          <div className="grid gap-4 xl:grid-cols-2">{visible.map(p=><article key={p.name} className={panel}><div className="flex items-start gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-3"><Code2 size={23} className="text-cyan-400"/></div><div className="min-w-0 flex-1"><h3 className="break-all font-semibold">{p.name}</h3><p className="mt-1 text-sm text-gray-400">{p.repository}</p></div><span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-emerald-300">Sample published</span></div><div className="mt-5 flex flex-wrap gap-4 text-xs text-gray-400"><span className="flex items-center gap-2"><GitFork size={15}/>{p.branch}</span><span>{p.framework}</span></div><div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4"><button type="button" aria-expanded={expanded===p.name} onClick={()=>setExpanded(expanded===p.name?null:p.name)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-gray-300 hover:border-cyan-400/40"><Settings size={16}/> {expanded===p.name?'Hide configuration':'View configuration'}</button><button type="button" onClick={()=>setTab('logs')} className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-black hover:bg-cyan-300"><Terminal size={16}/> Build logs</button></div>{expanded===p.name&&<dl className="mt-4 space-y-3 rounded-xl bg-black/30 p-4 text-sm"><div><dt className="text-xs text-gray-500">Build workflow</dt><dd className="mt-1 break-words font-mono text-cyan-200">{p.command}</dd></div><div><dt className="text-xs text-gray-500">Output directory</dt><dd className="mt-1 font-mono">{p.output}</dd></div><div><dt className="text-xs text-gray-500">Example commit</dt><dd className="mt-1 font-mono">{p.commit}</dd></div></dl>}</article>)}</div>
          <section className={`${panel} mt-6`}><h2 className="flex items-center gap-2 text-xl font-semibold"><Globe className="text-cyan-400" size={21}/> Previously published websites</h2><p className="mt-2 text-sm text-gray-400">Separate examples published through the working local DeployX prototype. Current availability is not monitored here.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{examples.map(e=><a key={e.url} href={e.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-white/10 p-4 text-sm text-cyan-300 hover:border-cyan-400/40">{e.name}<ArrowRight size={16}/></a>)}</div></section>
        </>}
        {tab==='deployments' && <section className={`${panel} space-y-4`}><Cloud size={30} className="text-cyan-400"/><h2 className="text-xl font-semibold">Cloud deployments</h2><p className="text-sm text-gray-400">Illustrative publication and rollback history. Rollback controls are not enabled in the public demo.</p>{deployments.map((j,i)=><JobCard key={i} job={j}/>)}</section>}
        {tab==='logs' && <section className={`${panel} space-y-4`}><h2 className="flex items-center gap-2 text-xl font-semibold"><Terminal className="text-cyan-400"/> Build output</h2><p className="text-sm text-gray-400">Illustrative build logs showing successful and failed build paths.</p>{builds.map((j,i)=><JobCard key={i} job={j}/>)}</section>}
        {tab==='monitoring' && <Monitoring demoData={demoData}/>}
        {tab==='settings' && <section className={panel}><h2 className="mb-5 text-xl font-semibold">Platform integrations</h2>{integrations.map(([name,detail])=><div key={name} className="flex items-start gap-3 border-b border-white/5 py-4 last:border-0"><ShieldCheck size={20} className="mt-1 shrink-0 text-cyan-400"/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{name}</p><p className="mt-1 text-xs text-gray-400">{detail}</p></div><span className="text-xs text-gray-400">Local prototype</span></div>)}<p className="mt-5 text-xs leading-relaxed text-gray-500">No credentials or integration settings can be entered in this showcase. SonarQube, Trivy, Prometheus and Grafana remain planned features.</p></section>}
      </main>
    </div>
  </div>;
}
