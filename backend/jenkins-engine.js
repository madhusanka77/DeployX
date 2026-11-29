import { setTimeout as sleep } from 'node:timers/promises';

// Local single-controller demo only. Credentials never leave the configured origin.
export async function runJenkinsGate(commit, { fetcher = fetch, pause = sleep, env = process.env } = {}) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Jenkins gate: invalid commit SHA');
  const { JENKINS_URL, JENKINS_USERNAME, JENKINS_API_TOKEN, JENKINS_JOB_NAME } = env;
  if (!['http://127.0.0.1:8080','http://localhost:8080'].includes(JENKINS_URL?.replace(/\/+$/, '')) || !JENKINS_USERNAME || !JENKINS_API_TOKEN || JENKINS_JOB_NAME !== 'DeployX-CI-CD') throw new Error('Jenkins gate: missing or invalid local configuration');
  const base = JENKINS_URL.replace(/\/+$/, '');
  const job = `${base}/job/${encodeURIComponent(JENKINS_JOB_NAME)}`;
  const auth = Buffer.from(`${JENKINS_USERNAME}:${JENKINS_API_TOKEN}`).toString('base64');
  const deadline = Date.now() + 600000;
  async function request(url, method = 'GET', body) {
    let res;
    try {
      res = await fetcher(url, { method, body, headers: { Authorization: `Basic ${auth}`, Accept: 'application/json', ...(body ? {'Content-Type':'application/x-www-form-urlencoded'} : {}) }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    } catch { throw new Error('Jenkins gate: connection failed or request timed out'); }
    if (!res.ok) throw new Error(`Jenkins gate: HTTP ${res.status}`);
    return res;
  }
  const response = await request(`${job}/buildWithParameters`, 'POST', new URLSearchParams({COMMIT_SHA: commit}));
  const queueId = response.headers.get('location')?.match(/\/queue\/item\/(\d+)\/?$/)?.[1];
  if (!queueId) throw new Error('Jenkins gate: queue ID missing');
  let number;
  while (Date.now() < deadline) {
    const queued = await (await request(`${base}/queue/item/${queueId}/api/json`)).json();
    if (queued.cancelled) throw new Error('Jenkins gate: queue cancelled');
    if (Number.isSafeInteger(queued.executable?.number) && queued.executable.number > 0) { number = queued.executable.number; break; }
    await pause(1500);
  }
  if (!number) throw new Error('Jenkins gate: queue timeout');
  while (Date.now() < deadline) {
    const build = await (await request(`${job}/${number}/api/json?tree=number,queueId,building,result,actions[parameters[name,value]]`)).json();
    if (!build.building && build.result) {
      const commitMatches = (build.actions || []).some(a => a?.parameters?.some(p => p.name === 'COMMIT_SHA' && p.value === commit));
      if (build.number !== number || String(build.queueId) !== queueId || !commitMatches) throw new Error('Jenkins gate: build identity or commit mismatch');
      if (build.result !== 'SUCCESS') throw new Error(`Jenkins gate: build #${number} did not succeed`);
      return { number };
    }
    await pause(1500);
  }
  throw new Error('Jenkins gate: build timeout');
}
