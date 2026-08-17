import { readdirSync, statSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const TPL = readFileSync(join(import.meta.dir, "page.html"), "utf8");
const F = join(import.meta.dir, "skipped.json");
const SK = new Set(["Library", "Downloads", ".Trash", ".cache", ".npm", ".bun", ".git"]);
let NAME = process.argv[2] || "node_modules";
const build = name => { const M = []; (function w(d, dp) { if (dp > 20) return; let e; try { e = readdirSync(d); } catch { return; } e.sort(); for (const n of e) { if (n === name) { try { M.push({ p: join(d, n), d: dp, n: readdirSync(join(d, n)).length }); } catch {} continue; } if (SK.has(n)) continue; const f = join(d, n); try { const s = statSync(f); if (s.isDirectory() && !s.isSymbolicLink()) w(f, dp + 1); } catch {} } })(homedir(), 1); return M; };
let M = build(NAME);

let s = new Set();
try { const p = JSON.parse(readFileSync(F, "utf8")); if (Array.isArray(p.s)) s = new Set(p.s); } catch {}
let visited = new Set();
let c = 0; while (c < M.length && s.has(M[c].p)) c++;
let seq = c + 1, h = null, st = "idle", pending = null;
const save = () => { const t = F + ".tmp"; writeFileSync(t, JSON.stringify({ s: [...s] })); renameSync(t, F); };
const du = p => Bun.spawnSync(["du", "-sh", p]).stdout.toString().trim().split(/\s+/)[0];
const rmrf = p => { try { Bun.spawnSync(["rm", "-rf", p]); return true; } catch { return false; } };

const enc = new TextEncoder();
const ss = new Set();
let reloadFlag = false;
const state = () => ({ h, st, pending, name: NAME, t: M.length, s: s.size, v: visited.size, reload: reloadFlag });
const broadcast = (forceReload = false) => { if (forceReload) reloadFlag = true; const out = state(); reloadFlag = false; const m = enc.encode(`data: ${JSON.stringify(out)}\n\n`); for (const x of ss) try { x.enqueue(m); } catch {} };
const noContent = () => new Response(null, { status: 204 });

const hitHtml = x => x ? `<b>${(x.seq+"").padStart(5,"0")}</b> d${x.d} ${x.size ?? x.n+"p"} <code>${x.p}</code>` : "—";
const render = () => TPL
  .replace("__NAME__", NAME)
  .replace("__T__", M.length).replace("__S__", s.size)
  .replace("__ST__", st).replace("__HIT__", hitHtml(h));

const A = {
  next: () => {
    pending = null;
    let wrapped = c >= M.length;
    if (wrapped || visited.size >= M.length - s.size) { visited = new Set(); c = 0; wrapped = true; }
    const e = M[c]; visited.add(e.p); h = { seq, d: e.d, n: e.n, p: e.p }; c++; seq++;
    const remaining = M.length - visited.size - s.size;
    st = wrapped ? "wrap → OK" : (remaining === 0 ? "DONE — n to re-iterate" : "OK");
    broadcast(); return noContent();
  },
  size: () => { pending = null; if (!h) { st = "err: none"; broadcast(); return noContent(); } if (!h.size) h = { ...h, size: du(h.p) }; st = `du ${h.size}`; broadcast(); return noContent(); },
  skip: () => {
    pending = null;
    if (!h) { st = "err: none"; broadcast(); return noContent(); }
    const skipped = h.p;
    s.add(skipped); save(); visited.add(skipped);
    let wrapped = c >= M.length;
    if (wrapped || visited.size >= M.length - s.size) { visited = new Set(); c = 0; wrapped = true; }
    const e = M[c]; visited.add(e.p); h = { seq, d: e.d, n: e.n, p: e.p }; c++; seq++;
    const remaining = M.length - visited.size - s.size;
    st = wrapped ? `wrap → skipped ${skipped.split("/").pop()}` : (remaining === 0 ? "skipped — DONE" : `skipped ${skipped.split("/").pop()} → ${M[c-1].p.split("/").pop()}`);
    broadcast(); return noContent();
  },
  delete: () => {
    if (!h) { st = "err: none"; broadcast(); return noContent(); }
    if (pending && pending.p === h.p) {
      const ok = rmrf(h.p); pending = null; visited.add(h.p); if (c >= M.length) c = 0; c++;
      st = ok ? `deleted ${h.p}` : `delete FAILED ${h.p}`;
      broadcast(); return noContent();
    }
    pending = { p: h.p, size: du(h.p) };
    st = `DELETE? ${h.p} (${pending.size}) — d confirm, Esc cancel`;
    broadcast(); return noContent();
  },
  cancel: () => { if (pending) { st = "cancelled"; pending = null; broadcast(); } return noContent(); },
  reload: () => { broadcast(true); return noContent(); },
  config: (body) => {
    const name = (body.name ?? "").trim();
    if (!name || name.length > 64 || /[\/\\\0]/.test(name) || name.includes("..")) { st = "err: invalid name"; broadcast(); return noContent(); }
    NAME = name; M = build(NAME); c = 0; seq = 1; h = null; pending = null; visited = new Set();
    st = `search: ${NAME} (${M.length})`; broadcast(); return noContent();
  },
  shell: async (body) => {
    const cmd = (body.cmd ?? "").trim();
    if (!cmd) return Response.json({ out: "", err: "empty", code: 1 });
    try {
      const proc = Bun.spawn(["sh", "-c", cmd], { stdout: "pipe", stderr: "pipe" });
      const out = await new Response(proc.stdout).text();
      const err = await new Response(proc.stderr).text();
      const code = await proc.exited;
      return Response.json({ out: out.slice(0, 10000), err: err.slice(0, 5000), code });
    } catch (e) { return Response.json({ out: "", err: String(e), code: 1 }); }
  },
};

Bun.serve({
  port: 3000,
  fetch: async req => {
    const u = new URL(req.url), m = req.method;
    if (m === "GET" && u.pathname === "/") return new Response(render(), { headers: { "content-type": "text/html; charset=utf-8" } });
    if (m === "GET" && u.pathname === "/events") return new Response(new ReadableStream({
      start(c) { ss.add(c); },
      cancel() { ss.delete(c); }
    }), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
    if (m === "POST" && u.pathname === "/action") {
      const body = await req.json().catch(() => ({}));
      const fn = A[body.type];
      if (!fn) return new Response("unknown: " + body.type, { status: 400 });
      return await fn(body);
    }
    return new Response("404", { status: 404 });
  },
});
console.log("dir-iter v1.0.0 on http://localhost:3000");
