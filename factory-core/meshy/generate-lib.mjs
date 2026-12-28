// Meshy API client for meshy.generate / meshy.status / meshy.fetch. Network only on a real (dryRun:false) run,
// or on status/fetch (GET only: they never create a task, so they never spend credits).
// The API key comes ONLY from an environment variable; it is never an input, logged, written or returned.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// ---- Provider constants. Image/text credits, remesh and smart-topology rules: docs.meshy.ai, read 2026-12-22 (the
// 30-credit textured meshy-6 image price also matches a real charge). The rest is unverified: docs/research/MESHY-PIPELINE.md ----
export const MESHY = {
  defaultBaseUrl: 'https://api.meshy.ai/openapi',
  paths: { 'text-to-3d': '/v2/text-to-3d', 'image-to-3d': '/v1/image-to-3d', rig: '/v1/rigging', animate: '/v1/animations' },
  // credits per task; text preview/image are mesh only and depend on ai model (meshy-6 = 20, lite and smart topology = 5);
  // image-to-3d textures by default, which adds imageTexture
  credits: { textPreview: 20, textPreviewLite: 5, textRefine: 10, textRefine8k: 15, image: 20, imageLite: 5, imageTexture: 10, rig: 5, animatePerAction: 3 },
  liteModels: ['meshy-5', 'lite', 'meshy-6-lite', 'meshy-t2', 'meshy-t2.5'],
  // face budget: standard models reach it only through the remesh phase; smart-topology models build to it directly
  remeshMax: 300000, smartTopologyMax: { 'meshy-t2': 15000, 'meshy-t2.5': 30000 },
  // where the downloadable GLB lives in a SUCCEEDED task body
  glbFields: { 'text-to-3d': (t) => t.model_urls?.glb, 'image-to-3d': (t) => t.model_urls?.glb, rig: (t) => t.result?.rigged_character_glb_url, animate: (t) => t.result?.animation_glb_url },
};
// ---- end provider constants ----

// RN-03: only MESHY_* env vars may supply the API key (blocks PATH/HOME/etc exfiltration via keyEnv).
export const KEY_ENV_RE = /^MESHY_[A-Z0-9_]*$/;
export const MAX_DOWNLOAD = 200 * 1024 * 1024;
const lite = (m) => MESHY.liteModels.includes(m);
const fail = (code, message, details) => Object.assign(new Error(message), { code, details });

/** Allow default Meshy host or loopback mocks used in tests. Reject anything else (RN-03). */
export function assertBaseUrl(baseUrl) {
  const base = baseUrl || MESHY.defaultBaseUrl;
  let u;
  try { u = new URL(base); } catch { throw fail('BAD_INPUT', `baseUrl is not a valid URL: ${base}`); }
  const host = u.hostname.toLowerCase();
  const okHost = host === 'api.meshy.ai' || host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (!okHost) throw fail('BAD_INPUT', `baseUrl host must be api.meshy.ai or loopback (got ${u.hostname})`);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw fail('BAD_INPUT', 'baseUrl protocol must be http(s)');
  if (u.protocol === 'http:' && host === 'api.meshy.ai') throw fail('BAD_INPUT', 'api.meshy.ai requires https');
  return base;
}

/** Fields that make targetPolycount/topology take effect. Meshy leaves remesh off by default on most models and then
 *  returns the full-density mesh (1.79M triangles for a 60k target), so a face budget always asks for the remesh. */
function meshFields(i, aiModel) {
  const smartMax = Object.hasOwn(MESHY.smartTopologyMax, aiModel) ? MESHY.smartTopologyMax[aiModel] : null;
  const max = smartMax ?? MESHY.remeshMax, asked = Boolean(i.targetPolycount || i.topology === 'quad'); // triangles are what an unremeshed mesh already has
  if (i.targetPolycount > max) throw fail('BAD_INPUT', `targetPolycount ${i.targetPolycount} is over ${max}, the most ${aiModel} supports`);
  if (smartMax && i.topology === 'quad') throw fail('BAD_INPUT', `${aiModel} makes triangles only`);
  if (!smartMax && asked && i.shouldRemesh === false) throw fail('BAD_INPUT', 'targetPolycount and quad topology need the remesh phase: drop shouldRemesh:false');
  const remesh = smartMax ? undefined : asked ? true : i.shouldRemesh;
  return { ...(remesh !== undefined ? { should_remesh: remesh } : {}), ...(i.targetPolycount ? { target_polycount: i.targetPolycount } : {}), ...(i.topology ? { topology: i.topology } : {}) };
}

export function buildRequest(i) {
  const t = i.task, aiModel = i.aiModel || 'meshy-6';
  let body, credits, label;
  if (t === 'text-to-3d') {
    const mode = i.mode || 'preview';
    if (mode === 'refine') {
      if (!i.previewTaskId) throw Object.assign(new Error('refine needs previewTaskId'), { code: 'BAD_INPUT' });
      body = { mode: 'refine', preview_task_id: i.previewTaskId, ai_model: aiModel }; credits = MESHY.credits.textRefine; label = 'text refine';
    } else {
      if (!i.prompt) throw Object.assign(new Error('text-to-3d preview needs prompt'), { code: 'BAD_INPUT' });
      body = { mode: 'preview', prompt: i.prompt, ai_model: aiModel, ...meshFields(i, aiModel) };
      credits = lite(aiModel) ? MESHY.credits.textPreviewLite : MESHY.credits.textPreview; label = 'text preview';
    }
  } else if (t === 'image-to-3d') {
    const img = i.imageUrl || i.imageDataUri;
    if (!img) throw Object.assign(new Error('image-to-3d needs imageUrl or imagePath'), { code: 'BAD_INPUT' });
    const texture = i.texture !== false;
    body = { image_url: img, ai_model: aiModel, ...(Object.hasOwn(MESHY.smartTopologyMax, aiModel) ? { model_type: 'smart-topology' } : {}), should_texture: texture, ...meshFields(i, aiModel) };
    credits = (lite(aiModel) ? MESHY.credits.imageLite : MESHY.credits.image) + (texture ? MESHY.credits.imageTexture : 0); label = 'image to 3d';
  } else if (t === 'rig') {
    if (!i.inputTaskId && !i.modelUrl) throw Object.assign(new Error('rig needs inputTaskId or modelUrl'), { code: 'BAD_INPUT' });
    body = { ...(i.inputTaskId ? { input_task_id: i.inputTaskId } : { model_url: i.modelUrl }), ...(i.heightMeters ? { height_meters: i.heightMeters } : {}), ...(i.skeletonTemplate ? { skeleton_template: i.skeletonTemplate } : {}), ...(i.includeFingers !== undefined ? { include_fingers: i.includeFingers } : {}) };
    credits = MESHY.credits.rig; label = 'rig';
  } else if (t === 'animate') {
    if (!i.rigTaskId) throw Object.assign(new Error('animate needs rigTaskId'), { code: 'BAD_INPUT' });
    const ids = i.actionIds && i.actionIds.length ? i.actionIds : null;
    if (!ids && i.actionId === undefined) throw Object.assign(new Error('animate needs actionId or actionIds'), { code: 'BAD_INPUT' });
    body = { rig_task_id: i.rigTaskId, ...(ids ? { action_ids: ids } : { action_id: i.actionId }), ...(i.fps ? { post_process: { operation_type: 'change_fps', fps: i.fps } } : {}) };
    credits = MESHY.credits.animatePerAction * (ids ? ids.length : 1); label = 'animate';
  } else throw Object.assign(new Error(`unknown task ${t}`), { code: 'BAD_INPUT' });
  return { method: 'POST', path: MESHY.paths[t], body, estimatedCredits: credits, label };
}

const redact = (s, key) => (key ? String(s).split(key).join('[REDACTED]') : String(s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(base, key, method, path, body) {
  let res;
  try {
    res = await fetch(base.replace(/\/+$/, '') + path, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw fail('TASK_FAILED', redact(`network error: ${e.message}`, key)); }
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = null; }
  if (!res.ok) throw fail('TASK_FAILED', redact(`Meshy API ${res.status} on ${method} ${path}: ${(json?.message || text).slice(0, 300)}`, key), { status: res.status });
  return json || {};
}

export const keyFrom = (keyEnv) => {
  const name = keyEnv || 'MESHY_API_KEY';
  if (!KEY_ENV_RE.test(name)) throw fail('BAD_INPUT', 'keyEnv must match /^MESHY_[A-Z0-9_]*$/ (default MESHY_API_KEY)');
  const v = process.env[name];
  if (!v) throw fail('BAD_INPUT', `environment variable ${name} is not set (the API key is read only from the environment)`);
  return v;
};

// what Meshy says the task cost; absent (never guessed) when the API does not report a sane number
const consumed = (t) => (Number.isFinite(t.consumed_credits) && t.consumed_credits >= 0 ? { consumedCredits: t.consumed_credits } : {});
export const outPublic = (t) => ({ id: t.id, status: t.status, progress: t.progress, ...consumed(t), taskError: t.task_error?.message || undefined });

async function download(url, dest, base, key) {
  const u = new URL(url), b = new URL(base);
  if (u.protocol !== 'https:' && u.host !== b.host) throw fail('BAD_INPUT', `refusing non-https download host ${u.host}`);
  const res = await fetch(url);   // result URLs are pre-signed: no auth header sent
  if (!res.ok) throw fail('TASK_FAILED', `download failed: ${res.status}`);
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_DOWNLOAD) throw fail('TASK_FAILED', 'download exceeds size cap');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_DOWNLOAD) throw fail('TASK_FAILED', 'download exceeds size cap');
  writeFileSync(dest, buf); return buf.length;
}

export async function run(i, { outDir, key, req }) {
  const base = assertBaseUrl(i.baseUrl);
  const created = await api(base, key, 'POST', req.path, req.body);
  const jobId = created.result || created.id;
  if (!jobId) throw fail('TASK_FAILED', 'Meshy API returned no task id');
  if (!TASK_ID_RE.test(String(jobId))) throw fail('TASK_FAILED', 'Meshy API returned an unexpected task id');
  const prov = { source: 'meshy', jobId, taskType: i.task, ...(i.mode ? { mode: i.mode } : {}), ...(i.prompt ? { prompt: i.prompt } : {}), ...(i.plan ? { plan: i.plan } : {}), estimatedCredits: req.estimatedCredits, submittedAt: new Date().toISOString() };
  mkdirSync(outDir, { recursive: true });
  if (i.image_sha256) prov.image_sha256 = i.image_sha256;
  const provPath = join(outDir, `${jobId}.meshy.json`);
  writeFileSync(provPath, JSON.stringify(prov, null, 2) + '\n');
  if (i.wait === false) return { jobId, status: 'SUBMITTED', provenance: provPath };
  return poll(i, { base, key, path: `${req.path}/${jobId}`, jobId, outDir, prov, provPath });
}

// Poll one task until it finishes, then download its GLB and record it in the provenance file.
// once: a single GET; an unfinished task returns its status instead of waiting.
async function poll(i, { base, key, path, jobId, outDir, prov, provPath, once = false }) {
  const deadline = Date.now() + (i.timeoutSec ?? 600) * 1000, pollMs = i.pollMs ?? 3000;
  for (;;) {
    const t = await api(base, key, 'GET', path);
    if (t.status === 'SUCCEEDED') {
      const url = MESHY.glbFields[i.task](t);
      if (!url) throw fail('TASK_FAILED', `task ${jobId} succeeded but has no GLB url`);
      const file = join(outDir, `${jobId}.glb`);
      const bytes = await download(url, file, base, key);
      Object.assign(prov, { status: 'SUCCEEDED', finishedAt: new Date().toISOString(), glb: `${jobId}.glb`, bytes, ...consumed(t) });
      writeFileSync(provPath, JSON.stringify(prov, null, 2) + '\n');
      return { jobId, status: 'SUCCEEDED', glb: file, bytes, ...consumed(t), provenance: provPath };
    }
    if (t.status === 'FAILED' || t.status === 'CANCELED') throw fail('TASK_FAILED', `task ${jobId} ${t.status}: ${t.task_error?.message || ''}`, { jobId });
    if (once) return { jobId, status: t.status, progress: t.progress, provenance: provPath };
    if (Date.now() > deadline) throw fail('TASK_FAILED', `timed out waiting for task ${jobId} (last status ${t.status}); check with meshy.status or resume with meshy.fetch`, { jobId });
    await sleep(pollMs);
  }
}

// Task ids go into a URL path and a file name: allow only plain id characters.
export const TASK_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const checkId = (id) => { if (!TASK_ID_RE.test(String(id))) throw fail('BAD_INPUT', 'taskId may only hold letters, digits, - and _ (1-128 chars)'); };

/** Resume an existing task: poll it (GET only, no new task, no credits) and download its GLB.
 *  Reuses <jobId>.meshy.json written by meshy.generate when present; an already downloaded GLB is returned as is. */
export async function fetchTask(i, { outDir, key }) {
  checkId(i.taskId);
  const base = assertBaseUrl(i.baseUrl), jobId = i.taskId;
  mkdirSync(outDir, { recursive: true });
  const provPath = join(outDir, `${jobId}.meshy.json`), file = join(outDir, `${jobId}.glb`);
  let prov = null;
  if (existsSync(provPath)) { try { prov = JSON.parse(readFileSync(provPath, 'utf8')); } catch { prov = null; } }
  if (prov && prov.taskType && prov.taskType !== i.task) throw fail('BAD_INPUT', `task ${jobId} was submitted as ${prov.taskType}, not ${i.task}`);
  if (!i.force && prov?.status === 'SUCCEEDED' && existsSync(file)) return { jobId, status: 'SUCCEEDED', glb: file, bytes: prov.bytes, ...consumed({ consumed_credits: prov.consumedCredits }), provenance: provPath, cached: true };
  prov = { source: 'meshy', jobId, taskType: i.task, ...(prov || {}), resumedAt: new Date().toISOString() };
  writeFileSync(provPath, JSON.stringify(prov, null, 2) + '\n');
  return poll(i, { base, key, path: `${MESHY.paths[i.task]}/${jobId}`, jobId, outDir, prov, provPath, once: i.wait === false });
}

export async function status(i, key) {
  checkId(i.taskId);
  const base = assertBaseUrl(i.baseUrl);
  return outPublic(await api(base, key, 'GET', `${MESHY.paths[i.task]}/${i.taskId}`));
}
export { existsSync, readFileSync };
