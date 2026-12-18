/* 06 · Why toast lands butter-side down: page interactions.
   All physics lives in model.js (window.ToastModel). */
(function () {
  "use strict";
  const M = window.ToastModel;
  const DEG = M.DEG;
  const FPS = 30;
  const $ = (id) => document.getElementById(id);
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = mq.matches;
  if (mq.addEventListener) mq.addEventListener("change", (e) => { reduce = e.matches; });

  const BLUE = "#0000ff", INK = "#000", PAPER = "#fff", GREY = "#8a8a8a";
  const MONO = '"Martian Mono", ui-monospace, Menlo, monospace';
  const SLICE_T = 0.013; // drawn thickness of a slice, m (Bacon et al.'s slice: 1.3 cm). The model's slab is thin.

  const fmt = (x, n) => x.toFixed(n);
  const deg0 = (rad) => Math.round(rad * DEG);
  const cmOrM = (H) => (H < 1 ? Math.round(H * 100) + " cm" : H.toFixed(2) + " m");
  const verdictWord = (down) => (down ? "Butter down" : "Butter up");

  // announce politely, only when the text changes
  function announcer(id) {
    let last = "";
    return (text) => { if (text === last) return; last = text; $(id).textContent = text; };
  }

  /* ---------------------------------------------------------------- frames */
  // a drop with a fine trace, and its frames at 30 per second plus the landing
  function runDrop(p) {
    const res = M.drop(p, { dt: 2e-5, rec: 1 / 600 });
    const frames = [];
    const K = Math.floor(res.tTotal * FPS + 1e-9);
    for (let k = 0; k <= K; k++) {
      const t = k / FPS;
      if (t >= res.tTotal - 1e-6) break;
      frames.push(frameAt(res, p, t, false));
    }
    frames.push(frameAt(res, p, res.tTotal, true));
    return { res, frames };
  }
  function frameAt(res, p, t, land) {
    const pose = M.poseAt(res, p, t);
    let state = "fall";
    if (land) state = "land";
    else if (t < res.tLeave) state = (res.contact.slipT !== null && t >= res.contact.slipT) ? "slide" : "pivot";
    if (p.v > 0 && !land && t < res.tLeave) state = "slide";
    return { t, pose, state, land };
  }
  const STATE_LABEL = { pivot: "Pivot", slide: "Slide", fall: "Fall", land: "Lands" };

  // small square drawing of a slice at tilt th (radians, clockwise on screen)
  function sliceSVG(th, land, down) {
    const a = (th * DEG).toFixed(1);
    const inv = land && down;
    const line = inv ? PAPER : INK;
    const vb = land ? "-52 0 204 72" : "0 0 100 72";
    return `<svg viewBox="${vb}" aria-hidden="true" focusable="false">` +
      `<line x1="${land ? -48 : 4}" y1="36" x2="${land ? 148 : 96}" y2="36" stroke="${line}" stroke-width="1" stroke-dasharray="2 4"/>` +
      `<g transform="translate(50 36) rotate(${a})">` +
      `<rect x="-36" y="-6" width="72" height="12" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/>` +
      `<rect x="-36" y="-6" width="72" height="5" fill="${INK}"/>` +
      `</g></svg>`;
  }

  function framesHTML(frames, down, opts) {
    const every = (opts && opts.every) || 1;
    let html = "";
    frames.forEach((f, i) => {
      if (!f.land && i % every !== 0) return;
      const n = String(i + 1).padStart(2, "0");
      const turn = Math.round(f.pose.th * DEG);
      const cls = "fr" + (f.land ? " is-land" + (down ? "" : " is-upland") : "");
      const tag = opts && opts.buttons ? "button" : "div";
      const attrs = tag === "button" ? ` type="button" data-i="${i}" aria-label="Frame ${i + 1}, ${fmt(f.t, 3)} seconds, ${STATE_LABEL[f.state].toLowerCase()}, turned ${turn} degrees"` : "";
      html += `<li${f.land ? ' class="li-land"' : ""}><${tag} class="${cls}"${attrs}>` +
        `<span class="fr-top"><span class="fr-n">${f.land ? (down ? "Splat" : "Dry") : n}</span><span class="fr-s">${STATE_LABEL[f.state]}</span></span>` +
        sliceSVG(f.pose.th, f.land, down) +
        `<span class="fr-b"><span>${fmt(f.t, 3)}s</span><span>${turn}°</span></span>` +
        `</${tag}></li>`;
    });
    return html;
  }

  /* ---------------------------------------------------------------- canvas helpers */
  function fitCanvas(c, ratio) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(200, Math.round(c.clientWidth || c.width));
    const h = Math.round(w * ratio);
    if (c.style.height !== h + "px") c.style.height = h + "px";
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawSlab(ctx, X, Y, s, pose, a, style) {
    const len = 2 * a * s, th = Math.max(SLICE_T * s, 4);
    ctx.save();
    ctx.translate(X(pose.x), Y(pose.y));
    ctx.rotate(pose.th);
    // the model's slab is thin: draw the slice resting on that line, butter face on top
    ctx.fillStyle = PAPER;
    ctx.fillRect(-len / 2, -th, len, th);
    ctx.fillStyle = style.stroke === GREY ? GREY : INK;
    ctx.fillRect(-len / 2, -th, len, style.ghost ? Math.min(Math.max(th * 0.25, 2), 3) : Math.max(th * 0.45, 2));
    ctx.lineWidth = style.lw;
    ctx.strokeStyle = style.stroke;
    ctx.strokeRect(-len / 2, -th, len, th);
    ctx.restore();
  }

  /* ================================================================ RIG */
  const rig = {
    p: Object.assign(M.defaults(), { d: 0.001 }),
    run: null, frame: 0, drops: 0,
    anim: null, visible: true, speed: 0.25
  };
  const S = { h: $("s-h"), d: $("s-d"), v: $("s-v"), mu: $("s-mu"), L: $("s-L"), f: $("s-f") };
  const rigSay = announcer("rig-live");

  function readSliders() {
    const p = rig.p;
    p.H = +S.h.value;
    p.a = +S.L.value / 200;
    const dMax = Math.floor((p.a * 1000 - 0.5) * 2) / 2;
    S.d.max = String(dMax);
    if (+S.d.value > dMax) S.d.value = String(dMax);
    p.d = +S.d.value / 1000;
    p.v = +S.v.value;
    p.mus = +S.mu.value;
    p.muk = 0.75 * p.mus;
  }

  function labelSliders() {
    const p = rig.p;
    $("o-h").textContent = cmOrM(p.H);
    S.h.setAttribute("aria-valuetext", (p.H < 1 ? Math.round(p.H * 100) + " centimetres" : p.H.toFixed(2) + " metres") + (Math.abs(p.H - 0.76) < 0.005 ? ", a standard table" : ""));
    const dmm = p.d * 1000;
    $("o-d").textContent = fmt(dmm, 1) + " mm";
    S.d.setAttribute("aria-valuetext", fmt(dmm, 1) + " millimetres past the edge" + (dmm <= 2 ? ", a slow nudge" : ""));
    $("o-v").textContent = fmt(p.v, 2) + " m/s";
    S.v.setAttribute("aria-valuetext", p.v === 0 ? "no push" : fmt(p.v, 2) + " metres per second");
    $("o-mu").textContent = fmt(p.mus, 2);
    let muNote = "";
    if (Math.abs(p.mus - 0.32) < 0.005) muNote = ", like the plywood board on a table edge";
    else if (Math.abs(p.mus - 0.25) < 0.005) muNote = ", Matthews' toast";
    else if (Math.abs(p.mus - 0.62) < 0.005) muNote = ", Bacon's toast on an edge";
    S.mu.setAttribute("aria-valuetext", fmt(p.mus, 2) + muNote);
    $("o-L").textContent = fmt(p.a * 200, 1) + " cm";
    S.L.setAttribute("aria-valuetext", fmt(p.a * 200, 1) + " centimetres");
  }

  function updateRig(opts) {
    stopAnim();
    readSliders();
    labelSliders();
    rig.run = runDrop(rig.p);
    const n = rig.run.frames.length;
    S.f.max = String(n);
    rig.frame = n - 1;
    S.f.value = String(n);
    renderVerdict();
    renderPhases();
    $("frames").innerHTML = framesHTML(rig.run.frames, rig.run.res.down, { buttons: true });
    markFrame();
    drawSide();
    if (!opts || !opts.keepMap) requestMap();
    drawMap();
  }

  function renderVerdict() {
    const r = rig.run.res;
    const v = $("verdict");
    v.classList.toggle("is-up", !r.down);
    $("v-word").textContent = verdictWord(r.down);
    $("v-turn").textContent = Math.round(r.angleDeg) + "°";
    $("v-edge").textContent = fmt(r.tLeave, 2) + " s";
    $("v-air").textContent = fmt(r.tFall, 2) + " s";
    $("v-spin").textContent = Math.round(r.w * DEG) + "°/s";
    $("v-no").textContent = "Drop Nº " + String(rig.drops).padStart(3, "0") + (rig.drops ? "" : " · preview");
    $("mini-read").textContent = `→ ${verdictWord(r.down)} · ${Math.round(r.angleDeg)}°`;
    $("view-read").textContent = `Leaves the edge ${fmt(r.tLeave, 2)} s · lands turned ${Math.round(r.angleDeg)}°`;
  }

  function renderPhases() {
    const r = rig.run.res, c = r.contact;
    const hasPivot = c.slipT !== null && c.slipT > 0;
    $("p1t").textContent = hasPivot ? fmt(c.slipT, 3) + " s" : "skipped";
    $("p1a").textContent = hasPivot ? Math.round(c.slipTh * DEG) + "°" : "–";
    $("p1w").textContent = hasPivot ? Math.round(c.slipW * DEG) + "°/s" : "–";
    $("p2t").textContent = fmt(r.tLeave, 3) + " s";
    $("p2a").textContent = Math.round(r.thLeave * DEG) + "°";
    $("p2w").textContent = Math.round(r.w * DEG) + "°/s";
    $("p3t").textContent = fmt(r.tTotal, 3) + " s";
    $("p3a").textContent = Math.round(r.angleDeg) + "°";
    $("p3w").textContent = Math.round(r.w * DEG) + "°/s";
    let note;
    if (!hasPivot) note = "The push starts it sliding at once, so there is no pivot phase. ";
    else if (c.end === "end") note = "It slid until its back end passed the edge. ";
    else note = "";
    note += r.down
      ? `Turned ${Math.round(r.angleDeg)}°, between 90° and 270°: butter-side down.`
      : `Turned ${Math.round(r.angleDeg)}°, ${r.angleDeg < 90 ? "less than 90°" : r.angleDeg > 450 ? "more than 450°" : "more than 270°"}: butter-side up.`;
    $("ph-note").textContent = note;
  }

  function rigSentence() {
    const p = rig.p, r = rig.run.res;
    return `${cmOrM(p.H)} table, ${fmt(p.d * 1000, 1)} mm overhang, push ${fmt(p.v, 2)} metres per second, friction ${fmt(p.mus, 2)}, slice ${fmt(p.a * 200, 1)} cm: turns ${Math.round(r.angleDeg)} degrees and lands ${r.down ? "butter-side down" : "butter-side up"}.`;
  }

  function markFrame() {
    const n = rig.run.frames.length;
    const i = Math.min(rig.frame, n - 1);
    const f = rig.run.frames[i];
    $("o-f").textContent = (i + 1) + " of " + n;
    S.f.setAttribute("aria-valuetext", `frame ${i + 1} of ${n}, ${fmt(f.t, 3)} seconds, ${STATE_LABEL[f.state].toLowerCase()}, turned ${Math.round(f.pose.th * DEG)} degrees`);
    $("frames").querySelectorAll(".fr").forEach((b) => b.setAttribute("aria-current", String(+b.dataset.i === i)));
  }

  /* ---------- side view */
  function drawSide(tNow) {
    const c = $("side");
    const p = rig.p, run = rig.run;
    const frames = run.frames;
    let xmax = 0.3;
    frames.forEach((f) => { xmax = Math.max(xmax, f.pose.x + p.a + 0.04); });
    const xmin = -Math.max(0.24, p.H * 0.22);
    const ymax = 0.1, ymin = -p.H - 0.05;
    // canvas height follows the scene: tall drops get up to 1.3 x the width, short ones shrink to fit
    const cw = Math.max(200, c.clientWidth || 640);
    const ml = cw < 420 ? 56 : 64, mr = 10, mt = 16, mb = 36;
    const fitH = (cw - ml - mr) / (xmax - xmin) * (ymax - ymin) + mt + mb;
    const { ctx, w, h } = fitCanvas(c, Math.max(0.55, Math.min(1.3, fitH / cw)));
    const s = Math.min((w - ml - mr) / (xmax - xmin), (h - mt - mb) / (ymax - ymin));
    const X = (x) => ml + (x - xmin) * s;
    const Y = (y) => mt + (ymax - y) * s;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);

    // floor + hatching
    const fy = Y(-p.H);
    ctx.fillStyle = INK;
    ctx.fillRect(ml - 20, fy, w - ml + 20, 4);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = ml - 14; x < w; x += 12) { ctx.moveTo(x, fy + 4); ctx.lineTo(x - 8, fy + 14); }
    ctx.stroke();

    // table: top slab and one leg
    ctx.fillStyle = INK;
    const topT = Math.max(0.03 * s, 6);
    ctx.fillRect(X(xmin) - 4, Y(0), X(0) - X(xmin) + 4, topT);
    const legX = X(-Math.max(0.16, (-xmin) * 0.6));
    ctx.fillRect(legX - Math.max(0.035 * s, 5), Y(0), Math.max(0.035 * s, 5), fy - Y(0));

    // height ruler
    const rx = 40;
    ctx.strokeStyle = INK; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(rx, Y(0)); ctx.lineTo(rx, fy); ctx.stroke();
    const step = p.H <= 1.2 ? 0.1 : 0.5;
    ctx.font = `600 10px ${MONO}`;
    ctx.fillStyle = INK; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (let k = 0; k * step <= p.H + 1e-9; k++) {
      const yy = fy - k * step * s;
      const major = p.H <= 1.2 ? k % 5 === 0 : true;
      ctx.beginPath(); ctx.moveTo(rx, yy); ctx.lineTo(rx + (major ? 10 : 6), yy); ctx.stroke();
      if (major && k > 0 && Y(0) - yy < -14) ctx.fillText((k * step).toFixed(1), rx - 5, yy);
    }
    ctx.beginPath(); ctx.moveTo(rx - 6, Y(0)); ctx.lineTo(rx + 12, Y(0)); ctx.stroke();
    ctx.font = `700 11px ${MONO}`;
    ctx.textAlign = "left"; ctx.textBaseline = "bottom";
    ctx.fillText(cmOrM(p.H), 6, Y(0) - 6);
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText("0 m", rx - 5, fy);
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("FLOOR", ml + 8, fy + 17);

    // strobe: every frame up to now
    const upto = tNow === undefined ? Infinity : tNow;
    const cur = tNow === undefined ? frames[Math.min(rig.frame, frames.length - 1)].pose : M.poseAt(run.res, p, Math.min(tNow, run.res.tTotal));
    let lastTh = -1;
    frames.forEach((f) => {
      if (f.t > upto + 1e-9) return;
      if (f.pose.onEdge && lastTh >= 0 && Math.abs(f.pose.th - lastTh) * DEG < 6) return;
      lastTh = f.pose.th;
      // ghosts still on the edge are grey and thin so the pivot point doesn't turn into a black fan
      drawSlab(ctx, X, Y, s, f.pose, p.a, f.pose.onEdge ? { lw: 1, stroke: GREY, ghost: true } : { lw: 1.2, stroke: INK, ghost: true });
    });
    drawSlab(ctx, X, Y, s, cur, p.a, { lw: 3.5, stroke: BLUE });

    // labels: where it leaves the edge, where it lands
    const r = run.res;
    const lab = (pose, text, dy) => {
      const half = p.a * s;
      ctx.font = `700 11px ${MONO}`;
      const tw = ctx.measureText(text).width;
      let x = X(pose.x) + half + 16;
      let y = Math.min(Y(pose.y) + dy, fy - 12);
      const right = x + tw < w - 4;
      if (!right) { x = Math.max(4, w - tw - 6); y = Math.min(y + 26, fy - 12); }
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(X(pose.x) + half * 0.7, Y(pose.y)); ctx.lineTo(right ? x - 4 : Math.min(x + tw * 0.5, X(pose.x) + half), y - (right ? 0 : 8)); ctx.stroke();
      ctx.fillStyle = PAPER; ctx.fillRect(x - 3, y - 8, tw + 6, 16);
      ctx.fillStyle = INK; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(text, x, y);
    };
    // on narrow canvases the same facts appear as a text line under the canvas instead
    if (w >= 480) {
      if (upto >= r.tLeave) lab(M.poseAt(r, p, r.tLeave), `LEAVES THE EDGE · ${fmt(r.tLeave, 2)} s`, 0);
      if (upto >= r.tTotal) lab(frames[frames.length - 1].pose, `LANDS · TURNED ${Math.round(r.angleDeg)}°`, -22);
    }

    // edge marker
    ctx.fillStyle = INK; ctx.font = `700 10px ${MONO}`; ctx.textAlign = "right"; ctx.textBaseline = "top";
    ctx.fillText("EDGE", X(0) - 4, Y(0) + topT + 4);
  }

  /* ---------- drop log */
  const log = [];
  function logDrop() {
    const p = rig.p, r = rig.run.res;
    log.unshift({ n: rig.drops, H: p.H, d: p.d, v: p.v, turn: Math.round(r.angleDeg), down: r.down });
    if (log.length > 6) log.pop();
    $("log").querySelector("tbody").innerHTML = log.map((e) =>
      `<tr><td>${String(e.n).padStart(3, "0")}</td><td>${cmOrM(e.H)}</td><td>${fmt(e.d * 1000, 1)} mm</td><td>${fmt(e.v, 2)}</td><td>${e.turn}°</td><td class="${e.down ? "is-d" : "is-u"}">${e.down ? "DOWN" : "UP"}</td></tr>`).join("");
  }

  /* ---------- animation (Drop it) */
  function stopAnim() {
    if (rig.anim) { cancelAnimationFrame(rig.anim.raf); rig.anim = null; $("b-drop").textContent = "Drop it"; }
  }
  function playDrop() {
    rig.drops++;
    logDrop();
    renderVerdict();
    rigSay("Drop " + rig.drops + ". " + rigSentence());
    stopAnim();
    const run = rig.run;
    if (reduce || !rig.visible || document.hidden) {
      rig.frame = run.frames.length - 1; S.f.value = String(run.frames.length); markFrame(); drawSide();
      return;
    }
    const SPEED = rig.speed;
    const start = performance.now();
    rig.anim = { raf: 0 };
    $("b-drop").textContent = SPEED < 1 ? "Dropping… ¼ speed" : "Dropping…";
    const tick = (now) => {
      if (!rig.anim) return;
      const t = Math.max(0, (now - start) / 1000 * SPEED);
      if (t >= run.res.tTotal) {
        rig.anim = null; $("b-drop").textContent = "Drop it";
        rig.frame = run.frames.length - 1; S.f.value = String(run.frames.length); markFrame(); drawSide();
        return;
      }
      const i = Math.max(0, Math.min(run.frames.length - 2, Math.floor(t * FPS)));
      if (i !== rig.frame) { rig.frame = i; S.f.value = String(i + 1); markFrame(); }
      drawSide(t);
      rig.anim.raf = requestAnimationFrame(tick);
    };
    rig.anim.raf = requestAnimationFrame(tick);
  }

  /* ---------- phase map */
  const map = { key: "", cols: [], ds: [], Hs: [], job: null, cur: null, area: null };
  // rows 0.31 … 3.51 m every 0.05 m, so 0.76 m (a standard table) is a row of its own
  const H0 = 0.31;
  for (let i = 0; i <= 64; i++) map.Hs.push(+(H0 + 0.05 * i).toFixed(2));
  const mapSay = announcer("map-read");

  function requestMap() {
    const p = rig.p;
    const key = [p.a, p.v, p.mus].join("|");
    if (key === map.key) return;
    map.key = key;
    const n = Math.max(1, Math.ceil(p.a * 1000) - 1);
    map.ds = []; for (let j = 0; j < n; j++) map.ds.push((j + 1) / 1000);
    map.cols = new Array(n).fill(null);
    if (map.job) clearTimeout(map.job);
    let j = 0;
    const q = Object.assign({}, p);
    const work = () => {
      const t0 = performance.now();
      while (j < n && performance.now() - t0 < 12) {
        map.cols[j] = M.phaseColumn(q, map.ds[j], map.Hs, { dt: 5e-5 }).map((c) => c.down);
        j++;
      }
      drawMap();
      if (j < n) map.job = setTimeout(work, 0); else map.job = null;
    };
    work();
  }

  function cursorCell() {
    const p = rig.p;
    let j = Math.round(p.d * 1000) - 1;
    j = Math.max(0, Math.min(map.ds.length - 1, j));
    let i = Math.round((p.H - H0) / 0.05);
    i = Math.max(0, Math.min(map.Hs.length - 1, i));
    return { i, j };
  }

  function drawMap() {
    const c = $("map");
    const { ctx, w, h } = fitCanvas(c, 460 / 560);
    const ml = 40, mr = 6, mt = 8, mb = 26;
    const gw = w - ml - mr, gh = h - mt - mb;
    const n = map.ds.length, m = map.Hs.length;
    const cw = gw / n, ch = gh / m;
    map.area = { ml, mt, gw, gh, cw, ch };
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
    for (let j = 0; j < n; j++) {
      const col = map.cols[j];
      for (let i = 0; i < m; i++) {
        const x = ml + j * cw, y = mt + gh - (i + 1) * ch;
        if (!col) { ctx.fillStyle = "#e6e6e6"; ctx.fillRect(x, y, cw + 0.5, ch + 0.5); continue; }
        if (col[i]) { ctx.fillStyle = INK; ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cw) + 1, Math.ceil(ch) + 1); }
      }
    }
    // 76 cm line
    const y76 = mt + gh - ((0.76 - (H0 - 0.025)) / 0.05) * ch;
    ctx.save();
    ctx.strokeStyle = GREY; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(ml, y76); ctx.lineTo(ml + gw, y76); ctx.stroke();
    ctx.restore();
    // frame
    ctx.strokeStyle = INK; ctx.lineWidth = 3;
    ctx.strokeRect(ml, mt, gw, gh);
    // ticks
    ctx.fillStyle = INK; ctx.font = `600 10px ${MONO}`;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (const H of [0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
      const y = mt + gh - ((H - (H0 - 0.025)) / 0.05) * ch;
      ctx.fillRect(ml - 6, y - 1, 6, 2);
      ctx.fillText(H.toFixed(1) + "m", ml - 8, y);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    const amm = Math.ceil(rig.p.a * 1000);
    for (let mm = 0; mm <= amm; mm += 10) {
      const x = ml + (mm - 0.5) / n * gw;
      if (x < ml) { ctx.fillRect(ml, mt + gh, 2, 6); ctx.fillText("0", ml + 3, mt + gh + 9); continue; }
      ctx.fillRect(x - 1, mt + gh, 2, 6);
      ctx.fillText(String(mm), x, mt + gh + 9);
    }
    // cursor
    const { i, j } = cursorCell();
    map.cur = { i, j };
    const cx = ml + j * cw, cy = mt + gh - (i + 1) * ch;
    ctx.strokeStyle = BLUE; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ml, cy + ch / 2); ctx.lineTo(ml + gw, cy + ch / 2);
    ctx.moveTo(cx + cw / 2, mt); ctx.lineTo(cx + cw / 2, mt + gh);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 3, cy - 3, cw + 6, ch + 6);
    ctx.fillStyle = PAPER; ctx.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
    const col = map.cols[j];
    ctx.fillStyle = rig.run.res.down ? INK : PAPER; // the cursor shows your exact drop
    ctx.fillRect(cx + 1, cy + 1, Math.max(cw - 2, 1), Math.max(ch - 2, 1));
    const done = map.cols.every(Boolean);
    const rp = rig.p;
    mapSay(`Your drop: ${cmOrM(rp.H)} table, ${fmt(rp.d * 1000, 1)} mm overhang: ${rig.run.res.down ? "butter down" : "butter up"}.` + (done ? "" : " Map still filling in."));
  }

  function setFromCell(i, j) {
    S.h.value = String(map.Hs[i]);
    S.d.value = String(Math.round(map.ds[j] * 1000));
    updateRig({ keepMap: true });
  }

  function mapPointer(e) {
    const c = $("map"), r = c.getBoundingClientRect();
    const A = map.area; if (!A) return;
    const x = (e.clientX - r.left) * (c.clientWidth / r.width), y = (e.clientY - r.top) * (c.clientHeight / r.height);
    if (x < A.ml || x > A.ml + A.gw || y < A.mt || y > A.mt + A.gh) return;
    const j = Math.max(0, Math.min(map.ds.length - 1, Math.floor((x - A.ml) / A.cw)));
    const i = Math.max(0, Math.min(map.Hs.length - 1, Math.floor((A.mt + A.gh - y) / A.ch)));
    setFromCell(i, j);
    playDrop();
  }

  /* ---------- wiring */
  function wireRig() {
    ["h", "d", "v", "mu", "L"].forEach((k) => {
      S[k].addEventListener("input", () => updateRig());
      S[k].addEventListener("change", () => rigSay(rigSentence()));
    });
    S.f.addEventListener("input", () => { stopAnim(); rig.frame = +S.f.value - 1; markFrame(); drawSide(); });
    $("b-drop").addEventListener("click", playDrop);
    document.querySelectorAll(".seg-speed .seg-b").forEach((b) => b.addEventListener("click", () => {
      rig.speed = +b.dataset.speed;
      document.querySelectorAll(".seg-speed .seg-b").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      $("view-lbl").textContent = "Side view · true scale · one outline every 1/30 s · plays at " + (rig.speed < 1 ? "¼ speed" : "real speed");
    }));
    $("b-reset").addEventListener("click", () => {
      S.h.value = "0.76"; S.d.value = "1"; S.v.value = "0"; S.mu.value = "0.32"; S.L.value = "10.2";
      updateRig(); rigSay("Reset. " + rigSentence());
    });
    $("frames").addEventListener("click", (e) => {
      const b = e.target.closest(".fr"); if (!b) return;
      stopAnim(); rig.frame = +b.dataset.i; S.f.value = String(rig.frame + 1); markFrame(); drawSide();
    });
    const mc = $("map");
    // mouse acts on press; touch and pen act on click so a scroll can't trigger a drop
    let lastMouse = 0;
    mc.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button === 0) { lastMouse = performance.now(); e.preventDefault(); mc.focus({ preventScroll: true }); mapPointer(e); } });
    mc.addEventListener("click", (e) => { if (e.pointerType === "mouse" || e.detail === 0 || performance.now() - lastMouse < 600) return; mapPointer(e); });
    mc.addEventListener("keydown", (e) => {
      const cur = cursorCell();
      let { i, j } = cur;
      if (e.key === "ArrowUp") i++;
      else if (e.key === "ArrowDown") i--;
      else if (e.key === "ArrowRight") j++;
      else if (e.key === "ArrowLeft") j--;
      else if (e.key === "PageUp") i += 10;
      else if (e.key === "PageDown") i -= 10;
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setFromCell(i, j); playDrop(); return; }
      else return;
      e.preventDefault();
      i = Math.max(0, Math.min(map.Hs.length - 1, i));
      j = Math.max(0, Math.min(map.ds.length - 1, j));
      setFromCell(i, j);
      rigSay(rigSentence());
    });
    // pause when off-screen or hidden
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((es) => { es.forEach((en) => { rig.visible = en.isIntersecting; if (!rig.visible && rig.anim) { stopAnim(); rig.frame = rig.run.frames.length - 1; S.f.value = String(rig.run.frames.length); markFrame(); drawSide(); } }); }).observe($("rig"));
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden && rig.anim) { stopAnim(); rig.frame = rig.run.frames.length - 1; S.f.value = String(rig.run.frames.length); markFrame(); drawSide(); } });
  }

  /* ================================================================ HERO FILM STRIP */
  // the hero film strip: as many cells as fit the width, sampled evenly, the landing cell always last
  let filmRun = null;
  function drawFilm() {
    if (!filmRun) filmRun = runDrop(Object.assign(M.defaults(), { d: 0.001 }));
    const all = filmRun.frames;
    const svg = $("film");
    const px = svg.clientWidth || 1100, H = 86;
    const fw = px < 520 ? 52 : 64;
    const n = Math.max(5, Math.min(all.length, Math.floor((px - 8) / fw)));
    const pick = [];
    for (let k = 0; k < n; k++) pick.push(all[Math.round(k * (all.length - 1) / (n - 1))]);
    const W = n * fw + 8;
    let s = `<rect x="0" y="0" width="${W}" height="${H}" fill="${INK}"/>`;
    for (let x = 6; x < W - 8; x += 16) {
      s += `<rect x="${x}" y="5" width="8" height="7" fill="${PAPER}"/><rect x="${x}" y="${H - 12}" width="8" height="7" fill="${PAPER}"/>`;
    }
    pick.forEach((f, k) => {
      const x0 = 4 + k * fw;
      s += `<rect x="${x0 + 3}" y="17" width="${fw - 6}" height="52" fill="${f.land ? INK : PAPER}"/>`;
      const a = (f.pose.th * DEG).toFixed(1), hl = fw / 2 - 10;
      s += `<g transform="translate(${x0 + fw / 2} 43) rotate(${a})"><rect x="${-hl}" y="-4" width="${2 * hl}" height="8" fill="${PAPER}" stroke="${f.land ? PAPER : INK}" stroke-width="1.6"/><rect x="${-hl}" y="-4" width="${2 * hl}" height="3.4" fill="${f.land ? PAPER : INK}"/></g>`;
    });
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.height = Math.round(H * px / W) + "px";
    svg.innerHTML = s;
  }

  /* ================================================================ TABLE 02: Bacon vs theories */
  // Rows are built at once (measured + simple theory are instant), so the table's height never jumps;
  // the model column fills in as each drop is computed.
  function buildCompare() {
    const T = [[0.10, 6.93], [0.30, 8.80], [0.55, 10.03], [0.85, 10.90], [1.10, 11.57], [1.30, 12.2], [1.60, 12.47], [1.85, 12.57], [2.10, 12.17], [2.30, 12.43]];
    const base = { H: 0.76, a: 0.051, v: 0, mus: 0.32, muk: 0.24, g: M.G, slip: true };
    $("cmp").querySelector("tbody").innerHTML = T.map(([dcm, w], k) => {
      const d = dcm / 100;
      const simple = M.simpleOmega(d, base.a, M.simpleSlipAngle(d, base.a, base.mus));
      return `<tr><th scope="row">${dcm.toFixed(2)} cm</th><td class="hi">${Math.round(w * DEG)}°/s</td><td>${Math.round(simple * DEG)}°/s</td><td id="cmp-m${k}">…</td></tr>`;
    }).join("");
    return () => {
      let k = 0;
      const step = () => {
        const t0 = performance.now();
        while (k < T.length && performance.now() - t0 < 14) {
          $("cmp-m" + k).textContent = Math.round(M.drop(Object.assign({}, base, { d: T[k][0] / 100 }), { dt: 2e-5 }).w * DEG) + "°/s";
          k++;
        }
        if (k < T.length) setTimeout(step, 0);
      };
      step();
    };
  }
  /* ================================================================ data-calc numbers in the prose */
  // Runs in small tasks so it never blocks input for long; fills each [data-calc] as soon as it is known.
  function fillCalc() {
    const vals = { firstUp: "2.06" };
    const put = (o) => {
      Object.assign(vals, o);
      document.querySelectorAll("[data-calc]").forEach((el) => { const v = o[el.dataset.calc]; if (v !== undefined) el.textContent = v; });
    };
    const base = Object.assign(M.defaults(), { d: 0.001 });
    let r = null;
    const bis = { lo: 0.6, hi: 1.4 };
    const tasks = [
      () => {
        r = M.drop(base, { dt: 2e-5 });
        const c = r.contact;
        put({
          fall: fmt(r.tFall, 2), turn: String(Math.round(r.angleDeg)),
          slipT: fmt(c.slipT, 2), slipTh: String(Math.round(c.slipTh * DEG)), slipW: String(Math.round(c.slipW * DEG)),
          spin: String(Math.round(r.w * DEG)), leaveTh: String(Math.round(r.thLeave * DEG)),
          airTurn: String(Math.round(r.angleDeg) - Math.round(r.thLeave * DEG))
        });
        // first butter-up height for this launch
        const L = M.launch(c);
        for (let H = 0.30; H <= 4.0001; H += 0.01) {
          if (!M.isDown(M.land(L, base.a, H).ang)) { put({ firstUp: fmt(H, 2), firstUpPerson: fmt(2 * H, 1) }); break; }
        }
      },
      () => put({ simpleTurn: String(Math.round(M.drop(Object.assign({}, base, { slip: false }), { dt: 2e-5 }).angleDeg)) }),
      // push needed: bisection between a down and an up push, one drop per task
      ...Array.from({ length: 14 }, (_, k) => () => {
        const mid = (bis.lo + bis.hi) / 2;
        if (M.drop(Object.assign({}, base, { v: mid }), { dt: 2e-5 }).down) bis.lo = mid; else bis.hi = mid;
        if (k === 13) put({ pushThr: fmt(bis.hi, 1) });
      }),
      () => {
        const t25 = M.drop(Object.assign({}, base, { mus: 0.25, muk: 0.1875 }), { dt: 2e-5 }).angleDeg;
        const t62 = M.drop(Object.assign({}, base, { mus: 0.62, muk: 0.465 }), { dt: 2e-5 }).angleDeg;
        put({ muSpread: String(Math.round(t25) - Math.round(t62)) });
      },
      () => put({ turn8: String(Math.round(M.drop(Object.assign({}, base, { a: 0.04 }), { dt: 2e-5 }).angleDeg)) }),
      () => put({ turn15: String(Math.round(M.drop(Object.assign({}, base, { a: 0.075 }), { dt: 2e-5 }).angleDeg)) })
    ];
    let i = 0;
    const next = () => { if (i < tasks.length) { tasks[i++](); setTimeout(next, 0); } };
    setTimeout(next, 0);
    return vals;
  }

  /* ================================================================ QUIZ: 3 m shelf */
  function wireQuiz(vals) {
    const say = announcer("quiz-live");
    const q = Object.assign(M.defaults(), { d: 0.001, H: 3.0 });
    let run = null;
    const opts = document.querySelectorAll("#quiz .btn-opt");
    opts.forEach((b) => b.addEventListener("click", () => {
      if (!run) run = runDrop(q);
      const r = run.res;
      const g = b.dataset.guess;
      opts.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      const turn = Math.round(r.angleDeg), tt = fmt(r.tTotal, 2);
      const side = r.down ? "The buttered side" : "The dry side";
      $("quiz-verdict").textContent = side + " lands down";
      let text;
      if (!r.down && g === "up") text = `Right. From 3 m the slice is falling for ${tt} s in all, long enough to turn ${turn}°. That is past 270°, nearly a full turn, so the butter has come back round to the top.`;
      else if (!r.down && g === "down") text = `Not from up here. The extra height gives the slice ${tt} s to fall, and it turns ${turn}°, nearly a full turn. Butter-down needs a turn between 90° and 270°, and it has gone past that.`;
      else if (!r.down && g === "even") text = `There is no luck in the model: the same nudge gives the same fall every time. From 3 m it falls for ${tt} s and turns ${turn}°, past 270°, so the butter comes back to the top.`;
      else text = `In the model it turns ${turn}° in ${tt} s and lands ${r.down ? "butter-side down" : "butter-side up"}.`;
      text += ` In the model, this 1 mm nudge first lands butter-up from a ${vals.firstUp} m table. Matthews' own estimate was about 3 m, and in the schools test, toast dropped from above 8 ft (2.44 m) landed face-down only 47% of the time.`;
      $("quiz-text").textContent = text;
      $("quiz-frames").innerHTML = framesHTML(run.frames, r.down, { every: 3 });
      $("quiz-reveal").hidden = false;
      say(side + " lands down. " + text);
    }));
    $("quiz-again").addEventListener("click", () => {
      $("quiz-reveal").hidden = true;
      opts.forEach((o) => o.setAttribute("aria-pressed", "false"));
      opts[0].focus();
      say("Prediction cleared.");
    });
  }

  /* ================================================================ BAT IT: push sweep */
  function wireBat() {
    const say = announcer("bat-live");
    const base = Object.assign(M.defaults(), { d: 0.001 });
    const vs = []; for (let k = 0; k <= 40; k++) vs.push(+(k * 0.05).toFixed(2));
    const res = new Array(vs.length).fill(null);
    const sl = $("s-bat");
    let built = false;
    let layout = { ml: 44, bw: 13, W: 600 };

    function compute(done) {
      let k = 0;
      const step = () => {
        const t0 = performance.now();
        while (k < vs.length && performance.now() - t0 < 12) { res[k] = M.drop(Object.assign({}, base, { v: vs[k] }), { dt: 5e-5 }); k++; }
        draw();
        if (k < vs.length) setTimeout(step, 0); else if (done) done();
      };
      step();
    }
    function draw() {
      const svg = $("bat-svg");
      const W = Math.max(280, Math.round(svg.clientWidth || 600));
      const narrow = W < 460;
      const H = narrow ? 250 : 260, ml = 44, mr = 8, mt = 14, mb = narrow ? 48 : 34;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const gw = W - ml - mr, gh = H - mt - mb;
      const y = (deg) => mt + gh - deg / 360 * gh;
      const bw = gw / vs.length;
      layout = { ml, bw, W };
      const sel = Math.round(+sl.value / 0.05);
      let s = "";
      s += `<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="2" height="7" fill="#000"/></pattern></defs>`;
      s += `<rect x="${ml}" y="${y(270)}" width="${gw}" height="${y(90) - y(270)}" fill="url(#hatch)" opacity=".22"/>`;
      for (const d of [0, 90, 180, 270, 360]) {
        s += `<line x1="${ml}" x2="${ml + gw}" y1="${y(d)}" y2="${y(d)}" stroke="#000" stroke-width="${d === 90 || d === 270 ? 2 : 1}" ${d === 90 || d === 270 ? "" : 'stroke-dasharray="2 4"'}/>`;
        s += `<text x="${ml - 6}" y="${y(d) + 4}" text-anchor="end" font-family='${MONO}' font-size="11" font-weight="600">${d}°</text>`;
      }
      s += `<text x="${ml + gw - 6}" y="${y(180) + 4}" text-anchor="end" font-family='${MONO}' font-size="11" font-weight="700" fill="#000" paint-order="stroke" stroke="#fff" stroke-width="5">${narrow ? "BUTTER DOWN" : "BUTTER-DOWN ZONE"}</text>`;
      res.forEach((r, k) => {
        if (!r) return;
        const deg = Math.min(r.angleDeg, 360);
        const x = ml + k * bw + 1.5;
        const fill = k === sel ? BLUE : (r.down ? INK : PAPER);
        s += `<rect x="${x}" y="${y(deg)}" width="${Math.max(bw - 3, 2)}" height="${y(0) - y(deg)}" fill="${fill}" stroke="${k === sel ? BLUE : INK}" stroke-width="1.5"/>`;
      });
      for (let v = 0; v <= 2; v += 0.5) {
        const x = ml + (v / 0.05 + 0.5) * bw;
        s += `<line x1="${x}" x2="${x}" y1="${y(0)}" y2="${y(0) + 6}" stroke="#000" stroke-width="2"/><text x="${x}" y="${y(0) + 19}" text-anchor="middle" font-family='${MONO}' font-size="11" font-weight="600">${v.toFixed(1)}</text>`;
      }
      s += `<text x="${ml + gw}" y="${narrow ? H - 18 : H - 2}" text-anchor="end" font-family='${MONO}' font-size="10.5" font-weight="700">PUSH, m/s →</text>`;
      s += `<text x="${narrow ? 0 : ml}" y="${H - 2}" font-family='${MONO}' font-size="10.5" font-weight="700">TOTAL TURN ↑ · WHITE BARS: BUTTER-UP</text>`;
      svg.innerHTML = s;
    }
    function select(announce) {
      const v = +sl.value;
      $("o-bat").textContent = fmt(v, 2) + " m/s";
      sl.setAttribute("aria-valuetext", v === 0 ? "no push" : fmt(v, 2) + " metres per second");
      const run = runDrop(Object.assign({}, base, { v }));
      const r = run.res;
      const read = $("bat-read");
      read.classList.toggle("is-up", !r.down);
      read.innerHTML = `<b>${verdictWord(r.down)}</b><br>turns ${Math.round(r.angleDeg)}°`;
      $("bat-frames").innerHTML = framesHTML(run.frames, r.down, {});
      draw();
      if (announce) say(`Push ${fmt(v, 2)} metres per second: turns ${Math.round(r.angleDeg)} degrees, ${r.down ? "butter-side down" : "butter-side up"}.`);
    }
    sl.addEventListener("input", () => select(false));
    sl.addEventListener("change", () => select(true));
    $("bat-svg").addEventListener("click", (e) => {
      const svg = $("bat-svg"), r = svg.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width * layout.W;
      const k = Math.floor((x - layout.ml) / layout.bw);
      if (k < 0 || k >= vs.length) return;
      sl.value = String(vs[k]); select(true);
    });
    const start = () => { if (built) return; built = true; compute(); select(false); };
    window.addEventListener("resize", () => { if (built) draw(); });
    lazy($("bat"), start);
  }

  /* ================================================================ TALLY */
  function wireTally() {
    const say = announcer("tally-live");
    const base = Object.assign(M.defaults(), { d: 0.001 });
    const st = { how: "nudge", H: 0.76, down: 0, up: 0, marks: [], job: null, queue: 0 };
    const cache = new Map();
    const notes = { nudge: "Overhang 0.5–2 mm, no push.", knock: "Overhang 0.5–2 mm, push 0–1.5 m/s.", any: "Overhang anywhere from 0 to half the slice, no push." };
    function pick() {
      if (st.how === "any") return { d: Math.max(0.00001, Math.random() * base.a), v: 0 };
      const d = 0.0005 + Math.random() * 0.0015;
      return { d, v: st.how === "knock" ? Math.random() * 1.5 : 0 };
    }
    function one() {
      const { d, v } = pick();
      const dr = Math.round(d * 1e5) / 1e5, vr = Math.round(v * 100) / 100;
      const key = dr + "|" + vr;
      let L = cache.get(key);
      if (!L) {
        L = M.launch(M.contact(Object.assign({}, base, { d: Math.max(dr, 1e-5), v: vr }), { dt: 5e-5 }));
        if (cache.size > 20000) cache.clear();
        cache.set(key, L);
      }
      return M.isDown(M.land(L, base.a, st.H).ang);
    }
    function render() {
      $("t-down").textContent = st.down.toLocaleString("en-GB");
      $("t-up").textContent = st.up.toLocaleString("en-GB");
      const n = st.down + st.up;
      $("t-pct").textContent = n ? Math.round(100 * st.down / n) + "%" : "–";
      const c = $("t-marks");
      const cw0 = c.clientWidth || 600;
      const cols = cw0 < 500 ? 20 : 30, rows = 300 / cols, gap = 3;
      const cell = (cw0 - gap * (cols - 1)) / cols;
      const { ctx, w, h } = fitCanvas(c, (rows * cell + (rows - 1) * gap) / cw0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "#c8c8c8"; ctx.lineWidth = 1;
      for (let k = st.marks.length; k < 300; k++) {
        const x = (k % cols) * (cell + gap), y = Math.floor(k / cols) * (cell + gap);
        ctx.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      }
      st.marks.forEach((d, k) => {
        const x = (k % cols) * (cell + gap), y = Math.floor(k / cols) * (cell + gap);
        if (d) { ctx.fillStyle = INK; ctx.fillRect(x, y, cell, cell); }
        else { ctx.fillStyle = PAPER; ctx.fillRect(x, y, cell, cell); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2); }
      });
    }
    function add(n) {
      st.queue += n;
      if (st.job) return;
      const step = () => {
        const t0 = performance.now();
        while (st.queue > 0 && performance.now() - t0 < 14) {
          const d = one();
          if (d) st.down++; else st.up++;
          st.marks.push(d); if (st.marks.length > 300) st.marks.shift();
          st.queue--;
        }
        render();
        if (st.queue > 0) st.job = setTimeout(step, 0);
        else {
          st.job = null;
          const tot = st.down + st.up;
          say(`${tot} drops: ${st.down} butter down, ${st.up} butter up, ${Math.round(100 * st.down / tot)} percent down.`);
        }
      };
      step();
    }
    function clear(msg) {
      if (st.job) { clearTimeout(st.job); st.job = null; }
      st.queue = 0; st.down = 0; st.up = 0; st.marks = [];
      render();
      if (msg) say(msg);
    }
    document.querySelectorAll("#tally [data-how]").forEach((b) => b.addEventListener("click", () => {
      st.how = b.dataset.how;
      document.querySelectorAll("#tally [data-how]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      $("how-note").textContent = notes[st.how];
      clear("Board cleared. " + b.textContent + ": " + notes[st.how]);
    }));
    document.querySelectorAll("#tally [data-from]").forEach((b) => b.addEventListener("click", () => {
      st.H = +b.dataset.from;
      document.querySelectorAll("#tally [data-from]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      clear("Board cleared. From " + b.textContent + ".");
    }));
    $("t-100").addEventListener("click", () => add(100));
    $("t-1000").addEventListener("click", () => add(1000));
    $("t-clear").addEventListener("click", () => clear("Board cleared."));
    render();
    window.addEventListener("resize", render);
  }

  /* ================================================================ HOW TALL */
  function wireTall() {
    const say = announcer("tall-live");
    const base = Object.assign(M.defaults(), { d: 0.001 });
    const c = M.contact(base, { dt: 2e-5 });
    const L = M.launch(c);
    const sl = $("s-me");
    function draw(hm) {
      const tH = hm / 2;
      const k = Math.max(1, 420 / Math.max(200, $("tall-svg").clientWidth || 420));
      const fs = (n) => (n * Math.min(k, 1.45)).toFixed(1);
      const f = M.land(L, base.a, tH);
      const turn = Math.round(f.ang * DEG), down = M.isDown(f.ang);
      const W = 420, H = 360, fy = 332, top = 18;
      // axis runs to 4.5 m, and grows only when you are taller than that
      const ymax = Math.max(4.5, Math.ceil((hm + 0.3) * 2) / 2);
      const s = (fy - top) / ymax; // px per metre
      const y = (m) => fy - m * s;
      let g = "";
      // reference lines, labelled at the left so they never meet the figures
      const refs = [[3.0, "3 m · Matthews' limit", -6, "8 5", 2], [2.72, "2.72 m · Wadlow", 14, "2 4", 1.5]];
      refs.forEach(([m, t, dy, dash, sw]) => {
        g += `<line x1="40" x2="${W - 4}" y1="${y(m)}" y2="${y(m)}" stroke="#000" stroke-width="${sw}" stroke-dasharray="${dash}"/>`;
        g += `<text x="46" y="${y(m) + dy}" font-family='${MONO}' font-size="${fs(11)}" font-weight="700" paint-order="stroke" stroke="#fff" stroke-width="5">${t}</text>`;
      });
      // ruler
      for (let m = 0; m <= ymax + 1e-9; m += 0.5) {
        const whole = Math.abs(m - Math.round(m)) < 1e-9;
        g += `<line x1="${whole ? 28 : 31}" x2="36" y1="${y(m)}" y2="${y(m)}" stroke="#000" stroke-width="2"/>`;
        if (whole) g += `<text x="24" y="${y(m) + 4}" text-anchor="end" font-family='${MONO}' font-size="${fs(10.5)}" font-weight="600">${m}</text>`;
      }
      g += `<line x1="36" x2="36" y1="${y(0)}" y2="${y(ymax)}" stroke="#000" stroke-width="2"/>`;
      g += `<text x="6" y="${top - 4}" font-family='${MONO}' font-size="${fs(10.5)}" font-weight="700">m</text>`;
      // table at centre, person at the right
      const tx0 = 196, tx1 = 316, ty = y(tH);
      g += `<rect x="${tx0}" y="${ty}" width="${tx1 - tx0}" height="7" fill="#000"/><rect x="${tx0 + 8}" y="${ty}" width="7" height="${fy - ty}" fill="#000"/><rect x="${tx1 - 15}" y="${ty}" width="7" height="${fy - ty}" fill="#000"/>`;
      g += `<text x="${(tx0 + tx1) / 2}" y="${ty - 7}" text-anchor="middle" font-family='${MONO}' font-size="${fs(11)}" font-weight="700" paint-order="stroke" stroke="#fff" stroke-width="5">table ${tH.toFixed(2)} m</text>`;
      const px = 372, ph = hm * s, headR = Math.max(ph * 0.065, 3);
      const bodyTop = fy - ph + headR * 2, hip = fy - ph * 0.48, bw = Math.max(ph * 0.17, 6);
      g += `<circle cx="${px}" cy="${fy - ph + headR}" r="${headR}" fill="#000"/>`;
      g += `<rect x="${px - bw / 2}" y="${bodyTop + 1}" width="${bw}" height="${hip - bodyTop}" fill="#000"/>`;
      g += `<rect x="${px - bw / 2}" y="${hip}" width="${bw * 0.42}" height="${fy - hip}" fill="#000"/><rect x="${px + bw * 0.08}" y="${hip}" width="${bw * 0.42}" height="${fy - hip}" fill="#000"/>`;
      g += `<rect x="${px - bw * 0.95}" y="${bodyTop + 2}" width="${bw * 0.3}" height="${(hip - bodyTop) * 0.95}" fill="#000"/><rect x="${px + bw * 0.65}" y="${bodyTop + 2}" width="${bw * 0.3}" height="${(hip - bodyTop) * 0.95}" fill="#000"/>`;
      // slice on the floor in front of the table, at its landing angle (butter = thick black face)
      const a = (f.ang * DEG).toFixed(1);
      g += `<g transform="translate(${tx0 - 40} ${fy - 9}) rotate(${a})"><rect x="-16" y="-3.5" width="32" height="7" fill="#fff" stroke="#000" stroke-width="2"/><rect x="-16" y="-3.5" width="32" height="3" fill="#000"/></g>`;
      // floor
      g += `<rect x="36" y="${fy}" width="${W - 36}" height="4" fill="#000"/>`;
      $("tall-svg").innerHTML = g;
      $("o-me").textContent = hm.toFixed(2) + " m";
      sl.setAttribute("aria-valuetext", `${hm.toFixed(2)} metres, table ${Math.round(tH * 100)} centimetres`);
      const read = $("tall-read");
      read.classList.toggle("is-up", !down);
      read.innerHTML = `<b>${verdictWord(down)}</b><br>Table ${tH.toFixed(2)} m · turns ${turn}°`;
      return `${hm.toFixed(2)} metres tall, table ${tH.toFixed(2)} metres: the slice turns ${turn} degrees and lands ${down ? "butter-side down" : "butter-side up"}.`;
    }
    sl.addEventListener("input", () => draw(+sl.value));
    sl.addEventListener("change", () => say(draw(+sl.value)));
    window.addEventListener("resize", () => draw(+sl.value));
    draw(+sl.value);
  }

  /* ================================================================ helpers */
  function lazy(el, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { rootMargin: "400px" });
    io.observe(el);
  }

  /* ================================================================ boot */
  function boot() {
    wireRig();
    updateRig();
    drawFilm();
    const vals = fillCalc();
    wireQuiz(vals);
    wireBat();
    wireTally();
    wireTall();
    lazy($("cmp"), buildCompare());
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { drawSide(); drawMap(); drawFilm(); }, 80); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { drawSide(); drawMap(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
