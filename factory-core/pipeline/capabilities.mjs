// pipeline.* capabilities: drive game-pipeline (manifest-driven, content-addressed asset builds) from every
// factory surface. game-pipeline is a separate Python tool; we call its CLI and pass its {ok,data,error,next}
// envelope through unchanged. Command: $GAME_PIPELINE_CMD (JSON array or space-separated argv), else a sibling
// checkout (../game-pipeline via `uv run --project`), else `game-pipeline` on PATH.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail } from '../registry.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = { type: 'object', required: ['ok', 'data', 'error', 'next'], properties: { ok: { type: 'boolean' }, data: {}, error: { type: ['object', 'null'] }, next: { type: 'array', items: { type: 'string' } } } };
const obj = (properties, required = []) => ({ type: 'object', additionalProperties: false, required, properties });
const manifest = { type: 'string', description: 'pipeline manifest path (YAML), e.g. examples/canyon/pipeline.yaml' };
const mode = { type: 'string', enum: ['fake', 'offline', 'real'], description: 'fake: offline placeholders (default from manifest); offline: real free local tools (blender, ffmpeg, procedural audio); real: paid/network providers' };
const stages = { type: 'array', items: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,63}$' } };

export function pipelineCommand(env = process.env) {
  const raw = env.GAME_PIPELINE_CMD;
  if (raw) { try { const a = JSON.parse(raw); if (Array.isArray(a) && a.length && a.every((x) => typeof x === 'string')) return a; } catch { /* space-separated */ } return raw.trim().split(/\s+/); }
  const sib = resolve(ROOT, '../game-pipeline');
  if (existsSync(join(sib, 'pyproject.toml'))) return ['uv', 'run', '--quiet', '--project', sib, 'game-pipeline'];
  return ['game-pipeline'];
}

export function callPipeline(args, { timeoutSec = 3600, env = process.env } = {}) {
  const [cmd, ...pre] = pipelineCommand(env);
  const r = spawnSync(cmd, [...pre, ...args, '--json'], { encoding: 'utf8', timeout: timeoutSec * 1000, maxBuffer: 64 << 20 });
  if (r.error) return fail(r.error.code === 'ENOENT' ? 'NOT_FOUND' : 'FAILED', `game-pipeline: ${r.error.message}`, undefined, ['install game-pipeline or set GAME_PIPELINE_CMD']);
  try { const env2 = JSON.parse(r.stdout); if (typeof env2?.ok === 'boolean') return { next: [], ...env2 }; } catch { /* fall through */ }
  return fail('FAILED', `game-pipeline exited ${r.status} without an envelope: ${(r.stderr || r.stdout || '').slice(-600)}`);
}

const modeArgs = (i) => (i.mode ? [`--${i.mode}`] : []);

export function registerPipeline(r) {
  r.register({ name: 'pipeline.nodes', summary: 'List game-pipeline node types (mask_to_spline, image_to_3d via meshy/tripo, mesh_enhance via Blender, procedural water/env/scatter, npc definitions, audio_bank and tts via audio-build, video via ffmpeg, exec) with providers, ports and params schemas.',
    inputSchema: obj({ type: { type: 'string' } }), outputSchema: out,
    handler: async (i) => callPipeline(['nodes', ...(i.type ? [i.type] : [])]) });
  r.register({ name: 'pipeline.validate', summary: 'Validate a game-pipeline manifest: schema, includes/foreach/when expansion, node types, params, ports, dependency cycles. Returns the build order.',
    inputSchema: obj({ manifest }, ['manifest']), outputSchema: out,
    handler: async (i) => callPipeline(['validate', i.manifest]) });
  r.register({ name: 'pipeline.plan', summary: 'Free, no-network plan of a game-pipeline manifest: per stage provider, status (CACHED/STALE/PENDING/BLOCKED/DISABLED), drift from the declared REUSE/MODIFY/CREATE_NEW and estimated USD; the total to build.',
    inputSchema: obj({ manifest, mode }, ['manifest']), outputSchema: out,
    handler: async (i) => callPipeline(['plan', i.manifest, ...modeArgs(i)]) });
  r.register({ name: 'pipeline.run', summary: 'Build a game-pipeline manifest in dependency order (parallel, content-addressed cache, exports with .pipeline.json provenance). mode "real" spends money: maxCost is required and the run is refused before any work if the plan exceeds it. stages builds those plus upstream; force rebuilds those plus downstream.',
    inputSchema: obj({ manifest, mode, stages, force: stages, maxCost: { type: 'number', minimum: 0 }, dryRun: { type: 'boolean' }, concurrency: { type: 'integer', minimum: 1, maximum: 64 }, timeoutSec: { type: 'integer', minimum: 1, maximum: 86400 } }, ['manifest']), outputSchema: out,
    handler: async (i) => {
      if (i.mode === 'real' && i.maxCost === undefined) return fail('BAD_INPUT', 'mode "real" needs maxCost (USD); run pipeline.plan {mode:"real"} first', undefined, [`pipeline.plan {"manifest":"${i.manifest}","mode":"real"}`]);
      const args = ['run', i.manifest, ...modeArgs(i)];
      for (const s of i.stages || []) args.push('--stage', s);
      for (const s of i.force || []) args.push('--force', s);
      if (i.maxCost !== undefined) args.push('--max-cost', String(i.maxCost));
      if (i.concurrency) args.push('--concurrency', String(i.concurrency));
      if (i.dryRun) args.push('--dry-run');
      return callPipeline(args, { timeoutSec: i.timeoutSec });
    } });
}
