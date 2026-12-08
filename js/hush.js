// HUSH canopy rule — the same model as the 2D proto-twin, generalised to any room.
// SENSE (level-only mics) → REMEMBER (memory τ, heat) → DECIDE (T1/T2 + hysteresis, light cap)
// → RESPOND (motors under a power budget) → EXPLAIN (amber cue lowers voices: loop B2).
import { clamp, LOG, rng, D2R } from './util.js';

export const FELT = { 9: .65, 12: .8, 24: .95 };
export const DEF = { size: 1, T1: 57, T2: 66, hyst: 2, tau: 8, antic: 10, speed: 30, phiMax: 70, luxMin: 300, budget: 120, felt: 12, cue: .5, comfort: 65, hubLed: 0 };
export const AMB = 38, PHI_HARD = 75, SAFE_PHI = 30, K4 = 2 / (4 * Math.PI), LED_LUX = 250, LED_W = 3;
const P_MOVE = 3.5, P_STBY = .15, E_ELEC = 350, SPRING = 4;

export class HushRoom {
  /**
   * o: {W,D,H, alpha (avg. surface absorption of the hard room), seats:[{x,y,g,stand}], groups,
   *     V:{occ,act,day}, P:{...}, seed}
   * Sim coordinates: x ∈ [0,W], y ∈ [0,D] (plan), z = height.
   */
  constructor(o) {
    this.W = o.W; this.D = o.D; this.H = o.H; this.Vol = o.W * o.D * o.H;
    this.Aroom = o.alpha * 2 * (o.W * o.D + o.W * o.H + o.D * o.H);
    this.P = { ...DEF, ...(o.P || {}) }; this.V = { ...o.V };
    this.G = o.groups; this.rule = 2; this.powerCut = false; this.ext = [];
    this.hubZ = o.H - .42;
    const seed = o.seed || 11; this.R = rng(seed); this.R2 = rng(seed * 7 + 3);
    const order = o.seats.map((s, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = (this.R() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
    this.people = order.map(i => { const s = o.seats[i]; return { x: s.x, y: s.y, g: s.g, z: s.stand ? 1.6 : 1.2, stand: !!s.stand, talk: false, tt: this.R() * 3, Lw: 66, Lw0: 66, lvl: 40, loud: false, ph: this.R() * 6 }; });
    this.t = 0; this.Lbg = 45; this.Lbg0 = 45; this.RT = 1; this.RT0 = 1.5; this.A = 50; this.A0 = 30; this.rev = 1e4; this.rev0 = 1e4; this.T = [];
    this.tableQ = new Float64Array(this.G); this.tableQ0 = new Float64Array(this.G); this.tableN = new Uint8Array(this.G);
    this.hist = []; this.hT = 0; this.cycWin = []; this.cycAcc = 0; this.cycT = 0; this.cycRate = 0;
    this.comfort = 1; this.comfort0 = 1; this.phiCap = 75; this.E0 = 650; this.luxMin = 650; this.pw = 0; this.moved = 0; this.nMove = 0; this.ledW = 0;
    this.s = { L: 45, L0: 45, c: 1, c0: 1, rt: 1, rt0: 1.5, phi: 0 }; // smoothed values for display
    this.build();
  }

  build() {
    const s = this.P.size, nx = Math.max(1, Math.floor(this.W / s + 1e-6)), ny = Math.max(1, Math.floor(this.D / s + 1e-6));
    this.nx = nx; this.ny = ny; this.ox = (this.W - nx * s) / 2; this.oy = (this.D - ny * s) / 2; this.mods = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.mods.push({
      i, j, k: j * nx + i, x: this.ox + (i + .5) * s, y: this.oy + (j + .5) * s, phi: 0, tgt: 0, tgtRaw: 0, pend: 0, pt: 0, lv: -1, M: NaN, heat: 0,
      raw: 45, read: 45, tru: 45, st: 'REST', flag: 'ok', lim: false, q: false, mv: false, cue: false, alive: true, stuck: false, cyc: 0, ls: 0, idle: 9, lux: 0, A: 0, dirty: true
    });
    for (const m of this.mods) m.nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => { const ii = m.i + a, jj = m.j + b; return ii >= 0 && jj >= 0 && ii < nx && jj < ny ? jj * nx + ii : -1; }).filter(k => k >= 0);
    this.version = (this.version || 0) + 1;
  }

  modAt(x, y) {
    if (!this.mods.length) return null; const s = this.P.size;
    const i = clamp(Math.floor((x - this.ox) / s), 0, this.nx - 1), j = clamp(Math.floor((y - this.oy) / s), 0, this.ny - 1);
    return this.mods[j * this.nx + i];
  }

  step(dt) {
    const P = this.P, V = this.V, R = this.R, ms = this.mods, ps = this.people, v2 = this.rule === 2;
    const occ = clamp(Math.round(V.occ), 0, ps.length); this.t += dt;
    const gc = new Uint8Array(this.G); for (let k = 0; k < occ; k++) gc[ps[k].g]++;
    // ABSORPTION (Sabine) — canopy room vs. identical hard room
    const fe = FELT[P.felt] || .8, s2 = P.size * P.size, sH = Math.sin(PHI_HARD * D2R);
    const A0 = this.Aroom + .45 * occ; let A = A0;
    for (const m of ms) { m.A = s2 * fe * (.3 + 1.2 * Math.sin(m.phi * D2R) / sH); A += m.A; }
    this.A = A; this.A0 = A0; this.RT = .161 * this.Vol / A; this.RT0 = .161 * this.Vol / A0;
    // VOICES — Lombard: people react to the level of their own room
    const T = []; let Ws = 0, Ws0 = 0; const tq = this.tableQ, tq0 = this.tableQ0, tn = this.tableN; tq.fill(0); tq0.fill(0); tn.fill(0);
    const lomb = Math.min(12, .3 * Math.max(0, this.Lbg - 55)), lomb0 = Math.min(12, .3 * Math.max(0, this.Lbg0 - 55));
    for (let k = 0; k < ps.length; k++) {
      const p = ps[k]; if (k >= occ) { p.talk = false; continue; }
      p.tt -= dt;
      if (p.tt <= 0) { const pr = p.loud ? .95 : gc[p.g] > 1 ? V.act * .6 : V.act * .12; p.talk = R() < pr; p.tt = p.talk ? 1.5 + R() * 3.5 : .8 + R() * 2.5; }
      if (p.talk) {
        const m = this.modAt(p.x, p.y), cue = m && m.cue && !this.powerCut ? P.cue * 3 : 0, base = 62 + 4 * V.act + (p.loud ? 8 : 0);
        p.Lw = clamp(base + lomb - cue, 55, 92); p.Lw0 = clamp(base + lomb0, 55, 92);
        const q = 10 ** (p.Lw / 10), q0 = 10 ** (p.Lw0 / 10);
        T.push({ x: p.x, y: p.y, z: p.z, q, q0, p }); Ws += q; Ws0 += q0; tq[p.g] += q; tq0[p.g] += q0; tn[p.g]++;
      }
    }
    for (const e of this.ext) { const q = 10 ** (e.Lw / 10); T.push({ x: e.x, y: e.y, z: e.z, q, q0: q, p: null, user: true }); Ws += q; Ws0 += q; }
    const amb = 10 ** (AMB / 10), rev = Ws * 4 / A + amb, rev0 = Ws0 * 4 / A0 + amb;
    this.rev = rev; this.rev0 = rev0; this.T = T; this.Lbg = LOG(rev); this.Lbg0 = LOG(rev0);
    const hz = this.hubZ;
    // SENSE — level-only microphone in every hub
    for (const m of ms) {
      let e = rev; for (const t of T) { const dx = t.x - m.x, dy = t.y - m.y, dz = hz - t.z; e += t.q * K4 / (dx * dx + dy * dy + dz * dz); }
      m.tru = LOG(e); m.raw = !m.alive ? NaN : m.stuck ? 96 : m.tru + (this.R2() - .5) * 1.2;
    }
    // neighbour vote: dead or lying microphones are replaced by the neighbours' median
    for (const m of ms) {
      const nv = []; for (const k of m.nb) { const r = ms[k].raw; if (r === r) nv.push(r); }
      nv.sort((a, b) => a - b); const med = nv.length ? nv[nv.length >> 1] : NaN;
      if (m.raw !== m.raw) { m.flag = 'dead'; m.read = med; }
      else if (nv.length >= 2 && Math.abs(m.raw - med) > 15) { m.flag = 'conflict'; m.read = med; }
      else { m.flag = 'ok'; m.read = m.raw; }
    }
    // DECIDE — thresholds, hysteresis, memory, light cap
    const E0 = E_ELEC + V.day; this.E0 = E0;
    const Lx = P.hubLed ? LED_LUX : 0, den = .75 * E0 - Lx, covMax = den <= 0 ? 1 : (E0 - P.luxMin) / den;
    const sMax = Math.min(1, Math.sqrt(Math.max(0, covMax)) / .95);
    const pmax = Math.min(P.phiMax, PHI_HARD), phiCap = Math.min(pmax, Math.asin(sMax) / D2R); this.phiCap = phiCap;
    const h = v2 ? P.hyst / 2 : 0, tau = v2 ? P.tau : 0;
    for (const m of ms) {
      if (m.read !== m.read) { m.st = 'REST'; m.tgtRaw = SAFE_PHI; m.tgt = Math.min(SAFE_PHI, phiCap); m.lim = false; m.cue = false; continue; }
      if (m.M !== m.M) m.M = m.read;
      m.M = tau > 0 ? m.M + (m.read - m.M) * Math.min(1, dt / tau) : m.read; const L = m.M;
      if (v2) { if (L > P.T2) m.heat = Math.min(1, m.heat + dt / 25); else m.heat = Math.max(0, m.heat - dt / (40 + P.tau * 4)); } else m.heat = 0;
      let s = m.st;
      if (s === 'REST' && L > P.T1 + h) s = 'ABSORB';
      if (s === 'ABSORB') { if (L > P.T2 + h) s = 'HUSH'; else if (L < P.T1 - h) s = 'REST'; }
      else if (s === 'HUSH' && L < P.T2 - h) s = L < P.T1 - h ? 'REST' : 'ABSORB';
      const f = clamp((L - P.T1) / Math.max(1, P.T2 - P.T1), 0, 1);
      let t;
      if (v2) {
        if (s === 'ABSORB') { const NL = 4; if (m.lv < 0 || f < (m.lv - .2) / NL || f > (m.lv + 1.2) / NL) m.lv = clamp(Math.floor(f * NL), 0, NL - 1); } else m.lv = -1;
        t = s === 'REST' ? 0 : s === 'HUSH' ? pmax : pmax * (.2 + .6 * (m.lv + .5) / 4);
        t = Math.min(pmax, t + P.antic * Math.round(m.heat * 2) / 2);
      } else t = s === 'REST' ? 0 : s === 'HUSH' ? pmax : pmax * (.2 + .6 * f);
      const ch = s !== m.st; if (ch) m.dirty = true; m.st = s;
      if (!v2 || ch) m.tgtRaw = t;
      else if (Math.abs(t - m.tgtRaw) > 4) { if (Math.abs(t - m.pend) <= 4) m.pt += dt; else { m.pend = t; m.pt = 0; } if (m.pt >= 2.5) { m.tgtRaw = t; m.pt = 0; } }
      else m.pt = 0;
      m.lim = m.tgtRaw > phiCap + .01; m.tgt = Math.min(m.tgtRaw, phiCap); m.cue = s === 'HUSH';
    }
    // RESPOND — motors queue under the power budget, biggest error first
    const nMove = this.powerCut ? 0 : Math.max(0, Math.floor((P.budget - P_STBY * ms.length) / P_MOVE)); let moved = 0, cyc = 0;
    if (this.powerCut) {
      for (const m of ms) { const e = SAFE_PHI - m.phi; m.phi += Math.sign(e) * Math.min(Math.abs(e), SPRING * dt); m.cue = false; m.mv = false; m.q = false; }
    } else {
      const cand = []; for (const m of ms) { m.mv = false; const wasQ = m.q; m.q = false; if (wasQ) m.dirty = true; if (Math.abs(m.tgt - m.phi) > .5) cand.push(m); else m.idle += dt; }
      cand.sort((a, b) => Math.abs(b.tgt - b.phi) - Math.abs(a.tgt - a.phi));
      for (let k = 0; k < cand.length; k++) {
        const m = cand[k];
        if (k < nMove) { const e = m.tgt - m.phi, sg = Math.sign(e); m.phi += sg * Math.min(Math.abs(e), P.speed * dt); m.mv = true; moved++; if (m.idle > .6 || sg !== m.ls) { m.cyc++; cyc++; } m.ls = sg; m.idle = 0; }
        else { m.q = Math.abs(m.tgt - m.phi) > 2; if (m.q) m.dirty = true; m.idle += dt; }
      }
    }
    this.moved = moved; this.nMove = nMove; this.pw = this.powerCut ? 0 : P_STBY * ms.length + moved * P_MOVE;
    let lm = 1e9, lw = 0;
    for (const m of ms) { const c = (.95 * Math.sin(m.phi * D2R)) ** 2; m.lux = E0 * (1 - .75 * c) + Lx * c; lw += Lx ? LED_W * c : 0; if (m.lux < lm) lm = m.lux; }
    this.luxMin = ms.length ? lm : E0; this.ledW = lw;
    // COMFORT at every person — canopy room and hard room, same talkers
    let ok = 0, ok0 = 0;
    for (let k = 0; k < occ; k++) {
      const p = ps[k]; let e = rev, e0 = rev0;
      for (const t of T) { if (t.p === p) continue; const dx = t.x - p.x, dy = t.y - p.y, d = K4 / Math.max(.36, dx * dx + dy * dy); e += t.q * d; e0 += t.q0 * d; }
      p.lvl = LOG(e); if (p.lvl <= P.comfort) ok++; if (LOG(e0) <= P.comfort) ok0++;
    }
    this.comfort = occ ? ok / occ : 1; this.comfort0 = occ ? ok0 / occ : 1;
    // smoothed display values + history
    const a = Math.min(1, dt / 1.5), S = this.s;
    let ph = 0; for (const m of ms) ph += m.phi; ph /= Math.max(1, ms.length);
    S.L += (this.Lbg - S.L) * a; S.L0 += (this.Lbg0 - S.L0) * a; S.c += (this.comfort - S.c) * a; S.c0 += (this.comfort0 - S.c0) * a;
    S.rt += (this.RT - S.rt) * a; S.rt0 += (this.RT0 - S.rt0) * a; S.phi = ph;
    this.hT += dt; if (this.hT >= .5) { this.hT = 0; this.hist.push({ a: this.Lbg, b: this.Lbg0 }); if (this.hist.length > 120) this.hist.shift(); }
    this.cycAcc += cyc; this.cycT += dt;
    if (this.cycT >= 1) { this.cycWin.push(this.cycAcc); if (this.cycWin.length > 60) this.cycWin.shift(); this.cycAcc = 0; this.cycT = 0; const sum = this.cycWin.reduce((x, y) => x + y, 0); this.cycRate = ms.length ? sum / ms.length / this.cycWin.length * 3600 : 0; }
  }

  dstate(m) { return this.powerCut ? 'SAFE' : m.flag !== 'ok' ? 'FALLBACK' : m.q ? 'QUEUED' : m.lim ? 'LIGHT' : m.st; }

  gstate() {
    const ms = this.mods, n = Math.max(1, ms.length), c = { REST: 0, ABSORB: 0, HUSH: 0, LIGHT: 0, QUEUED: 0, FALLBACK: 0, SAFE: 0 };
    for (const m of ms) c[this.dstate(m)]++;
    const ph = this.s.phi, occ = Math.round(this.V.occ), user = this.ext.length > 0; let k, d, col;
    if (this.powerCut) { k = 'SAFE MODE'; d = 'Power lost. Return springs bring every petal to a 30° half-bloom, no motor needed.'; col = '#F0F0F0'; }
    else if (c.FALLBACK / n > .02) { k = 'RECOVERY'; d = `${c.FALLBACK} modules distrust their own microphone and use their neighbours' median.`; col = '#FF5046'; }
    else if (occ === 0 && !user && c.ABSORB + c.HUSH === 0) { k = 'IDLE'; d = 'Nobody is talking. Petals rest closed; full light reaches the desks.'; col = '#8C98AA'; }
    else if (this.Lbg > this.P.T2 + 3 && ph > .85 * this.phiCap) { k = 'AT CAPACITY'; d = 'Fully bloomed and still loud. The amber glow asks the room to soften.'; col = '#FF5A36'; }
    else if (c.LIGHT / n > .25) { k = 'LIGHT-LIMITED'; d = `Desks would drop below ${this.P.luxMin} lux, so bloom is capped at ${this.phiCap.toFixed(0)}°.`; col = '#5B8DEF'; }
    else if (c.HUSH / n > .2) { k = 'HUSH'; d = 'Loud zones are fully bloomed and glow amber as a cue.'; col = '#F2A541'; }
    else if (c.ABSORB + c.HUSH + c.LIGHT > 0) { k = 'ABSORB'; d = 'Petals open only above the conversations that need it.'; col = '#4EBE96'; }
    else { k = 'LISTENING'; d = 'Voices are below the quiet threshold. The canopy waits.'; col = '#8C98AA'; }
    return { k, d, c, ph, col };
  }

  // failure / scenario tools
  breakSensors(frac = .25, seed = 99) { const R = rng(seed); this.mods.forEach(m => { if (R() < frac) { m.alive = false; m.dirty = true; } }); const al = this.mods.filter(m => m.alive); for (let i = 0; i < 2 && al.length; i++) al[(al.length * (.3 + .4 * i)) | 0].stuck = true; }
  repair() { this.mods.forEach(m => { m.alive = true; m.stuck = false; m.dirty = true; }); }
  broken() { return this.mods.some(m => !m.alive || m.stuck); }
  setLoudTable(g, on) { this.people.forEach(p => { if (p.g === g) p.loud = on; }); }
  loudTable(g) { return this.people.some(p => p.g === g && p.loud); }
}
