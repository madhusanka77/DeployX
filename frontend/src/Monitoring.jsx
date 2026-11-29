import { useEffect, useState } from 'react';
import { Activity, Rocket, Clock, Cloud, Terminal, RefreshCw, CheckCircle, Database, GitFork } from 'lucide-react';

const panel = 'rounded-2xl border border-white/10 bg-[#0b1019] p-5 md:p-6';
const fmt = n => n == null ? '—' : Number(n).toLocaleString();
const date = value => value ? new Date(value).toLocaleString() : 'No successful record';
function duration(seconds) {
  if (seconds == null) return '—';
  if (seconds < 60) return `${seconds}s`;
  const n = Math.floor(seconds);
  return `${Math.floor(n / 3600)}h ${Math.floor(n % 3600 / 60)}m ${n % 60}s`;
}
function Stat({ label, value, detail, icon: Icon }) {
  return <article className={panel}><Icon size={22} className="mb-4 text-cyan-400"/><p className="text-2xl font-bold tracking-tight">{value}</p><h3 className="mt-2 text-sm text-gray-300">{label}</h3><p className="mt-2 text-xs leading-relaxed text-gray-500">{detail}</p></article>;
}
function Outcome({ label, data, runningLabel }) {
  const total = data.successful + data.failed + data.running;
  return <div className="space-y-3"><div className="flex justify-between gap-3"><h3 className="text-sm font-semibold">{label}</h3><span className="text-sm text-gray-400">{fmt(total)} attempts</span></div>
    <div className="flex h-3 overflow-hidden rounded-full bg-white/5" aria-hidden="true">
      {[[data.successful,'bg-emerald-400'],[data.failed,'bg-red-400'],[data.running,'bg-cyan-400']].map(([v,c]) => <div key={c} className={c} style={{width:`${total ? v/total*100 : 0}%`}}/>)}
    </div><div className="flex flex-wrap gap-x-4 gap-y-2 text-xs"><span className="text-emerald-300">{fmt(data.successful)} successful</span><span className="text-red-300">{fmt(data.failed)} failed</span><span className="text-cyan-300">{fmt(data.running)} {runningLabel}</span></div></div>;
}
function Service({ icon: Icon, label, value, detail, tone = 'neutral' }) {
  return <div className="flex flex-wrap items-start gap-3 border-b border-white/5 py-4 last:border-0"><Icon size={20} className="mt-1 text-cyan-400"/><div className="min-w-0 flex-1"><p className="text-sm font-medium">{label}</p><p className="mt-1 text-xs text-gray-400">{detail}</p></div><span className={`text-xs ${tone === 'good' ? 'text-emerald-300' : 'text-gray-300'}`}>{value}</span></div>;
}
export default function Monitoring({ api, demoData = null }) {
  const [liveData, setData] = useState(null);
  const data = demoData ?? liveData;
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (demoData) return;
    let stopped = false, timer, controller, timeout;
    async function poll() {
      controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const result = await api('/monitoring', { signal: controller.signal, cache: 'no-store' });
        if (!result?.deployments || !result?.builds || !Array.isArray(result.activity) || !result?.requests || !result?.services || !result?.process) throw new Error('Invalid monitoring response.');
        if (!stopped) { setData(result); setError(''); }
      } catch (e) {
        if (!stopped) {
          if (e.status === 401) setData(null);
          setError(e.name === 'AbortError' ? 'Monitoring request timed out.' : e.message || 'Monitoring unavailable.');
        }
      } finally {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(poll, 10000);
      }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); clearTimeout(timeout); controller?.abort(); };
  }, [api, refresh, demoData]);
  const max = data ? Math.max(1, ...data.activity.map(d => d.successful + d.failed)) : 1;
  return <section className="space-y-5" aria-label="System monitoring">
    <div className={`${panel} flex flex-wrap items-center justify-between gap-3`}><div><div className="flex items-center gap-2"><Activity className="text-cyan-400" size={22}/><h2 className="text-xl font-semibold">System overview</h2></div><p className="mt-2 text-xs text-gray-400">{demoData ? 'Illustrative snapshot · No live metrics or polling' : `${data ? `Last sample: ${date(data.sampledAt)}` : 'No sample received yet'} · Refreshes every 10 seconds while open`}</p></div>{!demoData && <button type="button" onClick={() => setRefresh(n => n+1)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm hover:border-cyan-400/40"><RefreshCw size={16}/> Refresh</button>}</div>
    {demoData && <p className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4 text-sm text-cyan-300">All figures and service signals on this page are illustrative demo data, not measurements of the hosted website or live infrastructure.</p>}
    {error && <p role="alert" className="rounded-xl border border-red-400/30 p-4 text-sm text-red-300">{error} {data && 'Showing the last sample; values may be stale.'}</p>}
    {!data ? (!error && <p role="status" className={panel}>Loading monitoring data…</p>) : <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Cloud} label="Deployment attempts" value={fmt(data.deployments.total)} detail="All retained publish attempts; excludes rollbacks"/>
        <Stat icon={CheckCircle} label="Publication success rate" value={data.deployments.successRate == null ? '—' : `${data.deployments.successRate}%`} detail="Successful / finished publish attempts"/>
        <Stat icon={Clock} label="Average build duration" value={data.builds.averageSeconds == null ? '—' : `${fmt(data.builds.averageSeconds)}s`} detail="Successful builds with recorded finish times"/>
        <Stat icon={Activity} label="Backend process uptime" value={duration(data.process.uptimeSeconds)} detail="Time since Node.js started, not website availability"/>
        <Stat icon={Terminal} label="Project API requests" value={fmt(data.requests.total)} detail="Your completed requests in this process; includes history polling"/>
        <Stat icon={Clock} label="Average API response time" value={data.requests.averageMs == null ? '—' : `${fmt(data.requests.averageMs)} ms`} detail="Server-side time for tracked project requests"/>
        <Stat icon={Database} label="Backend memory (RSS)" value={`${fmt(data.process.memoryMiB)} MiB`} detail="Node.js process only, not total host RAM"/>
        <Stat icon={RefreshCw} label="Successful rollbacks" value={fmt(data.deployments.rollbacks)} detail="Verified restoration records"/>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className={`${panel} space-y-6`}><h2 className="font-semibold">Job outcomes</h2><Outcome label="Production publications" data={{...data.deployments,running:data.deployments.publishing}} runningLabel="publishing"/><Outcome label="Local builds" data={data.builds} runningLabel="building"/><p className="text-xs text-gray-500">History is scoped to your existing projects ({fmt(data.projects)}). Deleted projects are excluded.</p></div>
        <div className={panel}><h2 className="font-semibold">Publication activity</h2><p className="mt-2 text-xs text-gray-400">{demoData ? 'Seven illustrative days (UTC); completed sample publications only.' : 'Last 7 days (UTC), grouped by start date; completed publications only.'}</p><div className="mt-5 space-y-3">{data.activity.map(d => <div key={d.date} className="grid grid-cols-[3.5rem_minmax(0,1fr)_3rem] items-center gap-2 text-xs"><span className="text-gray-400">{d.date.slice(5)}</span><div className="flex h-3 overflow-hidden rounded-full bg-white/5" aria-hidden="true"><div className="bg-emerald-400" style={{width:`${d.successful/max*100}%`}}/><div className="bg-red-400" style={{width:`${d.failed/max*100}%`}}/></div><span className="text-right tabular-nums" title={`${d.successful} successful, ${d.failed} failed`}><span className="text-emerald-300">{d.successful}</span> / <span className="text-red-300">{d.failed}</span></span></div>)}</div><p className="mt-4 text-xs text-gray-400"><span className="text-emerald-300">Successful</span> / <span className="text-red-300">Failed</span></p></div>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className={panel}><h2 className="font-semibold">Service signals</h2><Service icon={Terminal} label="Backend API" value={demoData ? 'Sample only' : error ? 'Stale sample' : 'Reachable'} detail="Monitoring API response" tone={demoData || error ? 'neutral' : 'good'}/><Service icon={Database} label="PostgreSQL" value={demoData ? 'Sample only' : error ? 'Stale sample' : 'Query succeeded'} detail="Owner-scoped history query" tone={demoData || error ? 'neutral' : 'good'}/><Service icon={Rocket} label="Docker build engine" value="History only" detail={`Last successful build: ${date(data.services.lastBuild)}`}/><Service icon={GitFork} label="Jenkins" value={demoData ? 'Sample only' : data.services.jenkinsConfigured ? 'Configured' : 'Not configured'} detail={data.auto?.lastJenkinsPublication ? `Last successful Jenkins-gated publication: ${date(data.auto.lastJenkinsPublication)}` : 'No verified Jenkins-gated publication in this history'}/><Service icon={Cloud} label="Cloudflare Pages" value={demoData ? 'Sample only' : data.services.cloudConfigured ? 'Configured' : 'Not configured'} detail={`Last successful publication: ${date(data.services.lastPublication)}`}/><p className="mt-4 text-xs text-gray-500">Docker, Jenkins, Cloudflare and public site uptime are not actively probed. Configuration or past success does not guarantee current availability.</p></div>
        <div className={panel}><h2 className="font-semibold">Automatic CI/CD</h2><p className="mt-2 text-sm text-gray-400">{demoData ? 'Illustrative webhook job history' : data.services.autoEnabled ? 'Webhook automation enabled on this backend' : 'Webhook automation disabled on this backend'}</p>{data.auto && <div className="mt-5 grid grid-cols-2 gap-3">{[['Queued',data.auto.queued],['Running',data.auto.running],['Succeeded',data.auto.succeeded],['Failed',data.auto.failed]].map(([label,n]) => <div key={label} className="rounded-xl border border-white/10 bg-black/20 p-4"><p className="text-xl font-semibold">{fmt(n)}</p><p className="mt-1 text-xs text-gray-400">{label}</p></div>)}</div>}<h3 className="mt-6 text-sm font-semibold">API counters</h3><p className="mt-2 text-sm text-gray-400">{fmt(data.requests.errors)} HTTP error responses (4xx / 5xx)</p><p className="mt-2 text-xs text-gray-500">Tracking since: {data.requests.since ? date(data.requests.since) : 'No tracked requests yet'}. Counters reset on backend restart or cache eviction; excludes monitoring calls, auth and webhooks.</p></div>
      </div>
    </>}
  </section>;
}
