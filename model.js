/* Tumbling toast: a thin rigid slab tipping over a table edge.
   Equations follow Bacon, Heald & James (2001), Am. J. Phys. 69, 38, eqs (4)-(7) with the
   thickness b set to 0 (thin board):
     radial (along the slab):      r'' - r w^2  = g sin(th) - F/m
     across the slab:              r th'' + 2 r' w = g cos(th) - N/m
     spin about the centre:        (a^2/3) th'' = (N/m) r
   th = tilt below horizontal, w = th', r = distance from the table edge to the centre of mass,
   N = normal force from the edge, F = friction (positive = pulling the slab back onto the table).
   Phase 1, pivot: r fixed while |F| <= mu_s N.  Phase 2, slip: F = mu_k N against the sliding.
   Contact ends when N reaches 0 (Bacon et al.'s condition) or the slab's back end passes the edge.
   Phase 3, free fall: centre of mass in a parabola, spin rate constant (no air).
   Works in the browser (window.ToastModel) and in node (module.exports). */
(function (root) {
  "use strict";
  const G = 9.81;
  const DEG = 180 / Math.PI;

  // defaults: Bacon et al.'s toast-sized board and its measured edge friction; a standard 76 cm table
  function defaults() {
    return { H: 0.76, a: 0.051, d: 0.004, v: 0, mus: 0.32, muk: 0.24, g: G, slip: true };
  }

  // accelerations and contact forces (per unit mass) for the current phase
  function forces(p, s, phase) {
    const { a, g } = p;
    const k = a * a / 3;
    const c = Math.cos(s.th), sn = Math.sin(s.th);
    if (phase === "pivot") {
      const thdd = g * c * s.r / (s.r * s.r + k);
      const N = k * thdd / s.r;
      const F = g * sn + s.r * s.w * s.w;          // friction needed to stop sliding
      return { thdd, rdd: 0, N, F };
    }
    // sliding: friction opposes the sliding direction
    const thdd = (g * c - 2 * s.u * s.w) * s.r / (s.r * s.r + k);
    const N = k * thdd / s.r;
    const dir = s.u >= 0 ? 1 : -1;
    const F = p.muk * Math.max(N, 0) * dir;
    const rdd = s.r * s.w * s.w + g * sn - F;
    return { thdd, rdd, N, F };
  }

  function deriv(p, s, phase) {
    const f = forces(p, s, phase);
    return { th: s.w, w: f.thdd, r: phase === "pivot" ? 0 : s.u, u: f.rdd };
  }
  const add = (s, k, h) => ({ th: s.th + k.th * h, w: s.w + k.w * h, r: s.r + k.r * h, u: s.u + k.u * h });

  function rk4(p, s, phase, h) {
    const k1 = deriv(p, s, phase);
    const k2 = deriv(p, add(s, k1, h / 2), phase);
    const k3 = deriv(p, add(s, k2, h / 2), phase);
    const k4 = deriv(p, add(s, k3, h), phase);
    return {
      th: s.th + h / 6 * (k1.th + 2 * k2.th + 2 * k3.th + k4.th),
      w: s.w + h / 6 * (k1.w + 2 * k2.w + 2 * k3.w + k4.w),
      r: s.r + h / 6 * (k1.r + 2 * k2.r + 2 * k3.r + k4.r),
      u: s.u + h / 6 * (k1.u + 2 * k2.u + 2 * k3.u + k4.u)
    };
  }

  /* Contact phase on the table edge. Returns the state when the slab leaves the edge, plus a
     coarse trace (every `rec` seconds) for drawing. dt is the integration step in seconds. */
  function contact(p, opt) {
    const dt = (opt && opt.dt) || 2e-5;
    const rec = (opt && opt.rec) || 0;
    let s = { th: 0, w: 0, r: Math.max(p.d, 1e-4), u: p.v, t: 0 };
    let phase = p.v > 0 ? "slide" : "pivot";
    let slipT = p.v > 0 ? 0 : null, slipTh = p.v > 0 ? 0 : null, slipW = p.v > 0 ? 0 : null;
    const trace = rec ? [{ t: 0, th: s.th, r: s.r, phase }] : null;
    let nextRec = rec;
    let end = "edge";
    for (let i = 0; i < 400000; i++) {
      // phase changes
      const f = forces(p, s, phase);
      if (f.N <= 0) { end = "lift"; break; }
      if (phase === "pivot" && f.F > p.mus * f.N) {
        if (!p.slip) { end = "slip"; slipT = s.t; slipTh = s.th; slipW = s.w; break; } // simple theory: leaves at slip
        phase = "slide"; s.u = 0;
        if (slipT === null) { slipT = s.t; slipTh = s.th; slipW = s.w; }
      } else if (phase === "slide" && s.u <= 0) {
        // stopped sliding: re-stick only if static friction can supply what pivoting needs (g sin th + r w^2)
        const fp = forces(p, s, "pivot");
        s.u = 0;
        if (fp.N > 0 && Math.abs(fp.F) <= p.mus * fp.N) phase = "pivot";
      }
      if (s.r >= p.a) { end = "end"; break; }
      if (s.th >= Math.PI / 2) { end = "lift"; break; }
      const n = rk4(p, s, phase, dt);
      // locate N = 0 inside the step by linear interpolation
      const fn = forces(p, n, phase);
      if (fn.N <= 0 && f.N > 0) {
        const x = f.N / (f.N - fn.N);
        s = { th: s.th + (n.th - s.th) * x, w: s.w + (n.w - s.w) * x, r: s.r + (n.r - s.r) * x, u: s.u + (n.u - s.u) * x, t: s.t + dt * x };
        end = "lift"; break;
      }
      n.t = s.t + dt;
      if (phase === "slide" && s.u > 0 && n.u < 0) n.u = 0;
      s = n;
      if (rec && s.t >= nextRec) { trace.push({ t: s.t, th: s.th, r: s.r, phase }); nextRec += rec; }
    }
    if (rec) trace.push({ t: s.t, th: s.th, r: s.r, phase: "leave" });
    return { s, end, slipT, slipTh, slipW, trace };
  }

  // centre-of-mass position and velocity at the moment of leaving (origin at the edge, y up)
  function launch(c) {
    const { th, w, r, u } = c.s;
    const ct = Math.cos(th), st = Math.sin(th);
    return {
      x: r * ct, y: -r * st,
      vx: u * ct - r * w * st,
      vy: -u * st - r * w * ct,
      th, w, t: c.s.t
    };
  }

  // free fall until the slab's lowest point reaches the floor, a height H below the table top
  function land(L, a, H, g) {
    g = g || G;
    const low = (t) => L.y + L.vy * t - 0.5 * g * t * t - a * Math.abs(Math.sin(L.th + L.w * t)) + H;
    let t0 = 0, h = 2e-3;
    if (low(0) <= 0) return { tf: 0, ang: L.th };
    let t1 = h;
    while (low(t1) > 0 && t1 < 30) { t0 = t1; t1 += h; }
    for (let i = 0; i < 40; i++) { const m = (t0 + t1) / 2; if (low(m) > 0) t0 = m; else t1 = m; }
    return { tf: t1, ang: L.th + L.w * t1 };
  }

  const isDown = (ang) => { const x = ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return x > Math.PI / 2 && x < 3 * Math.PI / 2; };

  // one complete drop
  function drop(p, opt) {
    const c = contact(p, opt);
    const L = launch(c);
    const f = land(L, p.a, p.H, p.g);
    const total = f.ang;
    return {
      contact: c, launch: L,
      tLeave: L.t, thLeave: L.th, w: L.w,
      tFall: f.tf, tTotal: L.t + f.tf,
      angle: total, angleDeg: total * DEG,
      down: isDown(total)
    };
  }

  /* Pose of the slab at time t after release (for drawing): centre (x, y) and tilt th.
     Uses the recorded contact trace, then the free-fall parabola. */
  function poseAt(res, p, t) {
    const tr = res.contact.trace;
    if (t <= res.tLeave && tr && tr.length) {
      let i = 0;
      while (i < tr.length - 1 && tr[i + 1].t < t) i++;
      const A = tr[i], B = tr[Math.min(i + 1, tr.length - 1)];
      const x = B.t > A.t ? (t - A.t) / (B.t - A.t) : 0;
      const th = A.th + (B.th - A.th) * x, r = A.r + (B.r - A.r) * x;
      return { x: r * Math.cos(th), y: -r * Math.sin(th), th, onEdge: true };
    }
    const L = res.launch, tt = Math.min(t, res.tTotal) - res.tLeave;
    return { x: L.x + L.vx * tt, y: L.y + L.vy * tt - 0.5 * (p.g || G) * tt * tt, th: L.th + L.w * tt, onEdge: false };
  }

  /* Phase map: rows of table heights, columns of overhangs. The contact phase does not depend
     on the height, so it runs once per overhang. */
  function phaseColumn(p, d, heights, opt) {
    const q = Object.assign({}, p, { d });
    const c = contact(q, opt);
    const L = launch(c);
    return heights.map((H) => { const f = land(L, p.a, H, p.g); return { down: isDown(f.ang), ang: f.ang }; });
  }

  // Simple (no-slip) theory of Matthews and Steinert: Bacon et al. eqs (14) and (15)
  function simpleSlipAngle(d, a, mus) { return Math.atan(mus / (1 + 9 * d * d / (a * a))); }
  function simpleOmega(d, a, th, g) { return Math.sqrt(6 * (g || G) * d * Math.sin(th) / (a * a + 3 * d * d)); }

  const api = { defaults, contact, launch, land, drop, poseAt, phaseColumn, isDown, simpleSlipAngle, simpleOmega, G, DEG };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ToastModel = api;
})(typeof window !== "undefined" ? window : globalThis);
