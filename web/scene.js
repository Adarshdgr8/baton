/* Baton 3D scenes (Three.js r160, vendored in vendor/three.min.js).
 * heroScene: a control network in which links move from the founder to the managers and back.
 * profileScene: the seven scores of one company as columns on a ring.
 * Both stop drawing when off screen, honour prefers-reduced-motion and fail quietly without WebGL.
 */
(function () {
  "use strict";
  const T = window.THREE;
  const reduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function webglOK() {
    if (!T) return false;
    try {
      const c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch { return false; }
  }

  function glowTexture(inner, outer) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, inner); r.addColorStop(0.25, inner); r.addColorStop(1, outer);
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  /* Runs a render loop only while the canvas is on screen and the tab is visible. */
  function loop(canvas, renderer, step) {
    let visible = true, raf = 0, last = performance.now(), dead = false;
    const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }, { threshold: 0 });
    io.observe(canvas);
    function frame(now) {
      raf = 0;
      if (dead || !visible || document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      step(dt, now / 1000);
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    const onVis = () => kick();
    document.addEventListener("visibilitychange", onVis);
    kick();
    return {
      kick,
      stop() {
        dead = true; io.disconnect(); document.removeEventListener("visibilitychange", onVis);
        if (raf) cancelAnimationFrame(raf);
        renderer.dispose();
      },
    };
  }

  function makeRenderer(canvas) {
    const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = T.SRGBColorSpace;
    return r;
  }

  function fit(renderer, camera, el) {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------------ hero */
  function heroScene(canvas, onPhase) {
    if (!webglOK()) return null;
    const renderer = makeRenderer(canvas);
    const scene = new T.Scene();
    scene.fog = new T.FogExp2(0x0b0d12, 0.055);
    const camera = new T.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.6, 12.5);
    const root = new T.Group(); scene.add(root);

    const AMBER = new T.Color(0xf2a65a), TEAL = new T.Color(0x5fd1c1), DIM = new T.Color(0x6a7489);
    const N = 54, nodes = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, rr = Math.sqrt(1 - y * y), th = golden * i;
      const rad = 2.6 + ((i * 37) % 11) / 11 * 1.9;
      nodes.push(new T.Vector3(Math.cos(th) * rr * rad, y * rad * 0.72, Math.sin(th) * rr * rad));
    }
    const founder = new T.Vector3(0, 0, 0);

    // founder links and manager-to-manager links
    const fPos = new Float32Array(N * 6);
    nodes.forEach((p, i) => { fPos.set([0, 0, 0, p.x, p.y, p.z], i * 6); });
    const mEdges = [];
    nodes.forEach((p, i) => {
      const near = nodes.map((q, j) => [j, p.distanceToSquared(q)]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 3);
      near.forEach(([j]) => { if (!mEdges.some(([a, b]) => (a === j && b === i))) mEdges.push([i, j]); });
    });
    const mPos = new Float32Array(mEdges.length * 6);
    mEdges.forEach(([a, b], k) => { const p = nodes[a], q = nodes[b]; mPos.set([p.x, p.y, p.z, q.x, q.y, q.z], k * 6); });

    const fGeo = new T.BufferGeometry(); fGeo.setAttribute("position", new T.BufferAttribute(fPos, 3));
    const mGeo = new T.BufferGeometry(); mGeo.setAttribute("position", new T.BufferAttribute(mPos, 3));
    const fMat = new T.LineBasicMaterial({ color: AMBER, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false });
    const mMat = new T.LineBasicMaterial({ color: TEAL, transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false });
    root.add(new T.LineSegments(fGeo, fMat), new T.LineSegments(mGeo, mMat));

    // nodes as glowing sprites
    const nodeTex = glowTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const nGeo = new T.BufferGeometry();
    const nPos = new Float32Array(N * 3); nodes.forEach((p, i) => nPos.set([p.x, p.y, p.z], i * 3));
    nGeo.setAttribute("position", new T.BufferAttribute(nPos, 3));
    const nMat = new T.PointsMaterial({ size: 0.34, map: nodeTex, color: DIM.clone(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true });
    root.add(new T.Points(nGeo, nMat));

    const core = new T.Mesh(new T.IcosahedronGeometry(0.42, 2), new T.MeshBasicMaterial({ color: AMBER }));
    const halo = new T.Sprite(new T.SpriteMaterial({ map: glowTexture("rgba(242,166,90,0.9)", "rgba(242,166,90,0)"), transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    halo.scale.set(3.4, 3.4, 1);
    root.add(core, halo);

    // pulses travelling along links
    function pulses(count, edgeOf, color, size) {
      const g = new T.BufferGeometry(), pos = new Float32Array(count * 3);
      g.setAttribute("position", new T.BufferAttribute(pos, 3));
      const m = new T.PointsMaterial({ size, map: nodeTex, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
      const pts = new T.Points(g, m); root.add(pts);
      const seeds = Array.from({ length: count }, (_, i) => ({ e: i, t: Math.random(), v: 0.18 + Math.random() * 0.25 }));
      return { g, m, pos, seeds, edgeOf };
    }
    const fp = pulses(70, (k) => [founder, nodes[k % N]], AMBER, 0.16);
    const mp = pulses(90, (k) => { const [a, b] = mEdges[k % mEdges.length]; return [nodes[a], nodes[b]]; }, TEAL, 0.14);

    // distant dust
    const dGeo = new T.BufferGeometry(), dPos = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) dPos.set([(Math.random() - 0.5) * 40, (Math.random() - 0.5) * 24, -8 - Math.random() * 20], i * 3);
    dGeo.setAttribute("position", new T.BufferAttribute(dPos, 3));
    scene.add(new T.Points(dGeo, new T.PointsMaterial({ size: 0.05, color: 0x8a93a6, transparent: true, opacity: 0.5 })));

    const mouse = { x: 0, y: 0 };
    const onMove = (e) => { mouse.x = e.clientX / window.innerWidth - 0.5; mouse.y = e.clientY / window.innerHeight - 0.5; };
    window.addEventListener("pointermove", onMove, { passive: true });
    function place() {
      fit(renderer, camera, canvas);
      const wide = camera.aspect > 1.15;
      root.position.set(wide ? Math.min(4.2, 2.2 * camera.aspect) : 0, wide ? 0 : 2.4, 0);
      root.scale.setScalar(wide ? 1 : 0.78);
    }
    const ro = new ResizeObserver(() => { place(); ctl && ctl.kick(); });
    ro.observe(canvas);
    place();

    // handover cycle: hold founder-run, move, hold professional, move back
    const CYCLE = 16;
    const ease = (x) => x * x * (3 - 2 * x);
    function handover(t) {
      const c = (t % CYCLE) / CYCLE;
      if (c < 0.18) return 0;
      if (c < 0.45) return ease((c - 0.18) / 0.27);
      if (c < 0.68) return 1;
      if (c < 0.95) return 1 - ease((c - 0.68) / 0.27);
      return 0;
    }
    let lastPhase = "";
    const col = new T.Color();
    function step(dt, t) {
      const h = reduced() ? 0.55 : handover(t);
      const phase = h < 0.2 ? "founder" : h > 0.8 ? "pro" : "moving";
      if (phase !== lastPhase) { lastPhase = phase; onPhase && onPhase(phase); }
      fMat.opacity = 0.05 + 0.55 * (1 - h);
      mMat.opacity = 0.06 + 0.5 * h;
      fp.m.opacity = 0.9 * (1 - h); mp.m.opacity = 0.9 * h;
      nMat.color.copy(col.copy(DIM).lerp(TEAL, h));
      nMat.size = 0.3 + 0.16 * h;
      const s = 1.15 - 0.45 * h; core.scale.setScalar(s); halo.scale.setScalar(3.6 * s); halo.scale.z = 1;
      for (const P of [fp, mp]) {
        P.seeds.forEach((sd, i) => {
          sd.t += dt * sd.v; if (sd.t > 1) { sd.t = 0; sd.e = Math.floor(Math.random() * 10000); }
          const [a, b] = P.edgeOf(sd.e);
          P.pos[i * 3] = a.x + (b.x - a.x) * sd.t; P.pos[i * 3 + 1] = a.y + (b.y - a.y) * sd.t; P.pos[i * 3 + 2] = a.z + (b.z - a.z) * sd.t;
        });
        P.g.attributes.position.needsUpdate = true;
      }
      if (!reduced()) root.rotation.y += dt * 0.06;
      // scrolling down pulls the camera back and tips the network away
      const sc = reduced() ? 0 : Math.min(1, window.scrollY / Math.max(1, window.innerHeight));
      camera.position.x += (mouse.x * 2.2 - camera.position.x) * 0.03;
      camera.position.y += (0.6 - mouse.y * 1.4 + sc * 2.2 - camera.position.y) * 0.05;
      camera.position.z += (12.5 + sc * 5 - camera.position.z) * 0.06;
      root.rotation.x += (sc * 0.55 - root.rotation.x) * 0.06;
      camera.lookAt(root.position.x * 0.35, root.position.y * 0.5, 0);
      renderer.render(scene, camera);
    }
    const ctl = loop(canvas, renderer, step);
    return { stop() { ctl.stop(); ro.disconnect(); window.removeEventListener("pointermove", onMove); } };
  }

  /* ------------------------------------------------------------------ profile */
  /* dims: [{id, short, score|null, confidence, tone: "risk"|"safe"|"neutral"}] ; labelsEl: overlay div for HTML labels */
  function profileScene(canvas, labelsEl, dims, opts = {}) {
    if (!webglOK()) return null;
    const renderer = makeRenderer(canvas);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 5.4, 9.6); camera.lookAt(0, 1.1, 0);
    scene.add(new T.HemisphereLight(0xdfe7ff, 0x1a1d25, 1.1));
    const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(4, 8, 6); scene.add(key);
    const rim = new T.DirectionalLight(0x5fd1c1, 0.6); rim.position.set(-6, 3, -5); scene.add(rim);

    const ring = new T.Group(); scene.add(ring);
    const R = 3.1, UNIT = 0.62;
    const disc = new T.Mesh(new T.CircleGeometry(R + 1.1, 72), new T.MeshStandardMaterial({ color: 0x141821, roughness: 0.9, metalness: 0.1, transparent: true, opacity: 0.85 }));
    disc.rotation.x = -Math.PI / 2; ring.add(disc);
    const grid = new T.PolarGridHelper(R + 1.1, 7, 5, 72, 0x2a3140, 0x222835);
    grid.position.y = 0.005; ring.add(grid);
    // height guide rings at levels 1..5 (drawn faintly as circles at the column radius)
    for (let l = 1; l <= 5; l++) {
      const c = new T.Mesh(new T.TorusGeometry(R, 0.004, 4, 96), new T.MeshBasicMaterial({ color: 0x3a4255, transparent: true, opacity: l === 5 ? 0.5 : 0.22 }));
      c.rotation.x = Math.PI / 2; c.position.y = l * UNIT; ring.add(c);
    }

    const TONE = { risk: new T.Color(0xf2a65a), safe: new T.Color(0x5fd1c1), neutral: new T.Color(0x8ea2ff) }, NONE = new T.Color(0x6a7489);
    const cols = [];
    dims.forEach((d, i) => {
      const a = (i / dims.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const g = new T.Group(); g.position.set(x, 0, z); ring.add(g);
      let mesh;
      if (d.score === null || d.score === undefined) {
        const box = new T.BoxGeometry(0.62, 5 * UNIT, 0.62);
        mesh = new T.LineSegments(new T.EdgesGeometry(box), new T.LineBasicMaterial({ color: NONE, transparent: true, opacity: 0.55 }));
        mesh.position.y = 2.5 * UNIT; g.add(mesh);
        const cap = new T.Mesh(new T.BoxGeometry(0.62, 0.04, 0.62), new T.MeshBasicMaterial({ color: NONE, transparent: true, opacity: 0.35 }));
        cap.position.y = 0.02; g.add(cap);
      } else {
        const color = TONE[d.tone] || TONE.neutral;
        const mat = new T.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25, emissive: color, emissiveIntensity: 0.12,
          transparent: d.confidence === "Low", opacity: d.confidence === "Low" ? 0.6 : 1 });
        mesh = new T.Mesh(new T.BoxGeometry(0.62, 1, 0.62), mat);
        mesh.scale.y = 0.001; mesh.position.y = 0; g.add(mesh);
        const ghost = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(0.62, 5 * UNIT, 0.62)), new T.LineBasicMaterial({ color: 0x3a4255, transparent: true, opacity: 0.18 }));
        ghost.position.y = 2.5 * UNIT; g.add(ghost);
      }
      mesh.userData.i = i;
      const label = document.createElement("button");
      label.type = "button"; label.className = "p3-label " + (d.score == null ? "none" : d.tone);
      label.innerHTML = `<span class="p3-score">${d.score == null ? "?" : d.score.toFixed(1)}</span><span class="p3-name">${d.short}</span>`;
      label.addEventListener("click", () => opts.onPick && opts.onPick(d.id));
      label.addEventListener("pointerenter", () => { touched = true; setHover(i); });
      label.addEventListener("pointerdown", () => { touched = true; });
      label.addEventListener("pointerleave", () => setHover(-1));
      labelsEl.appendChild(label);
      cols.push({ d, g, mesh, label, target: d.score == null ? 0 : d.score * UNIT, cur: 0 });
    });

    let hover = -1, touched = false; // idle turning stops for good once the reader interacts
    function setHover(i) {
      hover = i;
      cols.forEach((c, k) => {
        c.label.classList.toggle("on", k === i);
        if (c.mesh.material && c.mesh.material.emissiveIntensity !== undefined) c.mesh.material.emissiveIntensity = k === i ? 0.45 : 0.12;
      });
      opts.onHover && opts.onHover(i < 0 ? null : cols[i].d.id);
      ctl && ctl.kick();
    }

    // drag to turn, idle auto-turn
    let drag = null, vel = 0, idle = 0;
    const down = (e) => { touched = true; drag = { x: e.clientX, r: ring.rotation.y }; idle = 0; canvas.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (drag) { const nr = drag.r + (e.clientX - drag.x) * 0.008; vel = nr - ring.rotation.y; ring.rotation.y = nr; ctl.kick(); return; }
      const rect = canvas.getBoundingClientRect();
      const m = new T.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(m, camera);
      const hit = ray.intersectObjects(cols.map((c) => c.mesh), false)[0];
      const i = hit ? hit.object.userData.i : -1;
      if (i !== hover) setHover(i);
    };
    const up = () => { drag = null; };
    const click = () => { if (hover >= 0 && opts.onPick) opts.onPick(cols[hover].d.id); };
    const ray = new T.Raycaster();
    canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("click", click);

    function place() {
      fit(renderer, camera, canvas);
      const k = Math.max(1, 1.45 / camera.aspect);
      camera.position.set(0, 5.6 * k, 10.2 * k); camera.lookAt(0, 1.2, 0);
    }
    const ro = new ResizeObserver(() => { place(); ctl && ctl.kick(); });
    ro.observe(canvas); place();

    const v = new T.Vector3();
    let settled = false;
    function step(dt) {
      let moving = false;
      cols.forEach((c, k) => {
        if (c.d.score == null) return;
        const goal = c.target;
        if (reduced()) c.cur = goal;
        else { const delay = k * 0.08; c.t = (c.t || 0) + dt; if (c.t > delay) c.cur += (goal - c.cur) * Math.min(1, dt * 4.5); }
        if (Math.abs(goal - c.cur) > 0.002) moving = true;
        c.mesh.scale.y = Math.max(0.001, c.cur); c.mesh.position.y = c.cur / 2;
      });
      if (!drag) {
        if (Math.abs(vel) > 0.0005) { ring.rotation.y += vel; vel *= 0.92; moving = true; }
        else if (!reduced() && hover < 0 && !touched) { idle += dt; if (idle > 1.5) { ring.rotation.y += dt * 0.12; moving = true; } }
      }
      const rect = canvas.getBoundingClientRect();
      cols.forEach((c) => {
        v.set(0, (c.d.score == null ? 5 * UNIT : c.cur) + 0.35, 0); c.g.localToWorld(v); v.project(camera);
        const x = (v.x * 0.5 + 0.5) * rect.width, y = (-v.y * 0.5 + 0.5) * rect.height;
        c.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        c.label.style.zIndex = String(Math.round((1 - v.z) * 1000) + (c.label.classList.contains("on") ? 5000 : 0));
      });
      renderer.render(scene, camera);
      if (!moving && !settled) settled = true;
    }
    const ctl = loop(canvas, renderer, step);
    return {
      highlight(id) { setHover(cols.findIndex((c) => c.d.id === id)); },
      stop() {
        ctl.stop(); ro.disconnect();
        canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up); canvas.removeEventListener("click", click);
        labelsEl.innerHTML = "";
      },
    };
  }

  /* ------------------------------------------------------------------ gauge */
  /* A ring that fills to value (0 to 100) in the tone colour, with a glowing head and a slow orbit of sparks. */
  const GAUGE_TONE = { go: 0x5fd1c1, watch: 0xf4cf6b, stop: 0xff8a80 };
  function gaugeScene(canvas, value, tone, opts = {}) {
    if (!webglOK()) return null;
    const renderer = makeRenderer(canvas);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0, 6.2);
    const color = new T.Color(GAUGE_TONE[tone] || GAUGE_TONE.watch);
    const root = new T.Group(); scene.add(root);
    const RAD = 1.55, TUBE = opts.mini ? 0.13 : 0.11, START = Math.PI / 2;
    const track = new T.Mesh(new T.TorusGeometry(RAD, TUBE * 0.55, 10, 120), new T.MeshBasicMaterial({ color: 0x2a3140, transparent: true, opacity: 0.8 }));
    root.add(track);
    // tick marks every 10 points
    const tg = new T.BufferGeometry(), tp = [];
    for (let i = 0; i < 10; i++) { const a = START - (i / 10) * Math.PI * 2, r0 = RAD + 0.22, r1 = RAD + (i % 5 ? 0.3 : 0.38); tp.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0); }
    tg.setAttribute("position", new T.Float32BufferAttribute(tp, 3));
    root.add(new T.LineSegments(tg, new T.LineBasicMaterial({ color: 0x4a5368, transparent: true, opacity: 0.7 })));
    const arcMat = new T.MeshBasicMaterial({ color });
    const arc = new T.Mesh(new T.TorusGeometry(RAD, TUBE, 12, 8, 0.0001), arcMat);
    // the arc grows clockwise from the top
    arc.rotation.z = START; arc.scale.y = -1; root.add(arc);
    const glowMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false });
    const glow = new T.Mesh(new T.TorusGeometry(RAD, TUBE * 2.6, 8, 8, 0.0001), glowMat);
    glow.rotation.z = START; glow.scale.y = -1; root.add(glow);
    const tex = glowTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const head = new T.Sprite(new T.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    head.scale.set(0.9, 0.9, 1); root.add(head);
    // sparks orbiting just outside the ring
    const SP = opts.mini ? 26 : 60, sg = new T.BufferGeometry(), spos = new Float32Array(SP * 3);
    const seeds = Array.from({ length: SP }, () => ({ a: Math.random() * Math.PI * 2, r: RAD + (Math.random() - 0.5) * 0.7, z: (Math.random() - 0.5) * 0.6, v: 0.15 + Math.random() * 0.35 }));
    sg.setAttribute("position", new T.BufferAttribute(spos, 3));
    const sparks = new T.Points(sg, new T.PointsMaterial({ size: opts.mini ? 0.12 : 0.09, map: tex, color, transparent: true, opacity: 0.75, depthWrite: false, blending: T.AdditiveBlending }));
    root.add(sparks);

    const host = canvas.parentElement;
    const tilt = { x: 0, y: 0 };
    const onMove = (e) => { const r = host.getBoundingClientRect(); tilt.x = ((e.clientX - r.left) / r.width - 0.5); tilt.y = ((e.clientY - r.top) / r.height - 0.5); ctl && ctl.kick(); };
    const onLeave = () => { tilt.x = tilt.y = 0; };
    host.addEventListener("pointermove", onMove, { passive: true }); host.addEventListener("pointerleave", onLeave);
    const ro = new ResizeObserver(() => { fit(renderer, camera, canvas); ctl && ctl.kick(); });
    ro.observe(canvas); fit(renderer, camera, canvas);

    const goal = Math.max(0, Math.min(100, value || 0)) / 100;
    let cur = reduced() ? goal : 0, el = 0, delay = opts.delay || 0, lastBuilt = -1;
    function build(f) {
      if (Math.abs(f - lastBuilt) < 0.002) return;
      lastBuilt = f;
      const ang = Math.max(0.0001, f * Math.PI * 2), seg = Math.max(8, Math.round(120 * f));
      arc.geometry.dispose(); arc.geometry = new T.TorusGeometry(RAD, TUBE, 12, seg, ang);
      glow.geometry.dispose(); glow.geometry = new T.TorusGeometry(RAD, TUBE * 2.6, 8, seg, ang);
      const a = START - ang; head.position.set(Math.cos(a) * RAD, Math.sin(a) * RAD, 0.05);
    }
    function step(dt, t) {
      if (delay > 0) delay -= dt; else if (cur < goal) { el += dt; const k = Math.min(1, el / 1.6); cur = goal * (1 - Math.pow(1 - k, 3)); }
      build(cur);
      opts.onValue && opts.onValue(Math.round(cur * 100));
      const still = reduced();
      seeds.forEach((s, i) => {
        if (!still) s.a += dt * s.v;
        spos[i * 3] = Math.cos(s.a) * s.r; spos[i * 3 + 1] = Math.sin(s.a) * s.r; spos[i * 3 + 2] = s.z + Math.sin(t * 1.3 + i) * 0.08;
      });
      sg.attributes.position.needsUpdate = true;
      const pulse = still ? 1 : 1 + Math.sin(t * 3) * 0.15;
      head.scale.set(0.9 * pulse, 0.9 * pulse, 1);
      glowMat.opacity = 0.14 + 0.08 * Math.sin(t * 2);
      root.rotation.x += ((still ? 0 : -tilt.y * 0.7 + Math.sin(t * 0.6) * 0.06) - root.rotation.x) * 0.08;
      root.rotation.y += ((still ? 0 : tilt.x * 0.9 + Math.cos(t * 0.5) * 0.08) - root.rotation.y) * 0.08;
      renderer.render(scene, camera);
    }
    const ctl = loop(canvas, renderer, step);
    return { stop() { ctl.stop(); ro.disconnect(); host.removeEventListener("pointermove", onMove); host.removeEventListener("pointerleave", onLeave); } };
  }

  window.BatonScenes = { heroScene, profileScene, gaugeScene, webglOK };
})();
