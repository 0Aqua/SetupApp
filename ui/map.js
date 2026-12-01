// Carte : le preset vu comme un organisme. Au centre, Claude. Ce qui est actif se rapproche et y est relié
// par un fil où remontent des impulsions (ce que Claude charge) ; ce qui est coupé dérive au bord, sans lien.
// Un coffre échange dans les deux sens (lecture et écriture). Une skill coupée dans un plugin actif garde
// un fil en pointillé (encore listée, appel refusé). Clic sur un point : activer ou couper.
'use strict';

const MapView = (() => {
  // === [réglages] ===
  const CATS = [
    { key: 'plugins', label: 'Plugins', color: '#e9e9e6' },
    { key: 'skills', label: 'Skills', color: '#7ce38b' },
    { key: 'mcp', label: 'MCP', color: '#7fb0ff' },
    { key: 'agents', label: 'Agents', color: '#b79cff' },
    { key: 'memory', label: 'Instructions', color: '#e9c46a' },
    { key: 'vaults', label: 'Coffres', color: '#f08bb4' },
  ];
  const CAT = Object.fromEntries(CATS.map((c, i) => [c.key, { ...c, index: i }]));

  let canvas, ctx, tip, legend, raf = 0, running = false, W = 0, H = 0, dpr = 1;
  let nodes = new Map(); // id -> nœud (garde les positions d'une mise à jour à l'autre)
  let hover = null, st = null, h = null, t0 = performance.now();
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Petit hasard stable par nom : même place à chaque ouverture.
  function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; }

  // === [nœuds à partir du preset] ===
  function build(state, handlers) {
    const p = state.presets.find((x) => x.id === state.selected);
    if (!p || !state.data) return [];
    const inv = state.data.inventory;
    const off = new Set(p.pluginSkillsOff);
    const list = [];
    const add = (o) => list.push(o);
    for (const pl of inv.plugins) {
      const on = p.plugins.includes(pl.id);
      const pid = 'plugin:' + pl.id;
      add({ id: pid, cat: 'plugins', label: pl.name || pl.id, desc: pl.description, on, toggle: (v) => handlers.toggle('plugins', pl.id, v) });
      const kids = [
        ...pl.skills.map((s) => ({ key: s.fullName, label: s.fullName, desc: s.description, cat: 'skills', skill: true })),
        ...(pl.agents || []).map((a) => ({ key: 'agent:' + a.name, label: a.name, desc: a.description, cat: 'agents' })),
        ...(pl.mcp || []).map((m) => ({ key: 'mcp:' + m.fullName, label: m.name, desc: 'Serveur MCP du plugin', cat: 'mcp' })),
      ];
      kids.forEach((k, i) => add({ id: 'sub:' + k.key, cat: k.cat, parent: pid, sibling: i, siblings: kids.length, label: k.label, desc: k.desc,
        on: on && !off.has(k.key), listed: k.skill && on && off.has(k.key), locked: !on,
        toggle: (v) => handlers.toggle('pluginSkillsOff', k.key, !v) }));
    }
    for (const s of [...inv.userSkills, ...inv.projectSkills, ...inv.syncedSkills, ...inv.builtinSkills]) {
      add({ id: 'skill:' + s.name, cat: 'skills', label: s.name, desc: s.description, on: p.skills.includes(s.name), toggle: (v) => handlers.toggle('skills', s.name, v) });
    }
    for (const m of inv.mcp) add({ id: 'mcp:' + m.name, cat: 'mcp', label: m.name, desc: 'Serveur MCP', on: p.mcp.includes(m.name), toggle: (v) => handlers.toggle('mcp', m.name, v) });
    for (const a of inv.agents) add({ id: 'agent:' + a.name, cat: 'agents', label: a.name, desc: a.description, on: !p.agentsOff.includes(a.name), toggle: (v) => handlers.toggle('agentsOff', a.name, !v) });
    for (const f of inv.memory) add({ id: 'mem:' + f.key, cat: 'memory', label: f.rel, desc: f.description, on: !p.memoryOff.includes(f.key), toggle: (v) => handlers.toggle('memoryOff', f.key, !v) });
    for (const v of View.vaultList(inv, p)) add({ id: 'vault:' + v.path, cat: 'vaults', label: v.name, desc: v.path, on: p.vaults.includes(v.path), vault: true, toggle: (val) => handlers.toggle('vaults', v.path, val) });
    return list;
  }

  // === [places] ===
  // Chaque catégorie a un secteur proportionnel à son nombre de points (avec un minimum).
  // Actif : anneaux intérieurs ; coupé : bord extérieur.
  let sectors = [];
  const radius = () => Math.min(W * 0.46, H * 0.43);
  function layout() {
    const R = radius();
    const byCat = {};
    for (const n of nodes.values()) if (!n.parent) (byCat[n.cat] = byCat[n.cat] || []).push(n);
    const weight = CATS.map((c) => Math.max(3, (byCat[c.key] || []).length + 2));
    const total = weight.reduce((a, b) => a + b, 0);
    let a0 = -Math.PI / 2;
    sectors = CATS.map((c, i) => { const span = (weight[i] / total) * Math.PI * 2; const s = { ...c, a0, span }; a0 += span; return s; });
    for (const sec of sectors) {
      const list = (byCat[sec.key] || []).sort((a, b) => a.id.localeCompare(b.id));
      // Actifs et coupés répartis chacun sur toute la largeur du secteur, sur plusieurs anneaux.
      for (const group of [list.filter((n) => n.on), list.filter((n) => !n.on)]) {
        group.forEach((n, i) => {
          const r = hash(n.id);
          const a = sec.a0 + sec.span * (0.1 + 0.8 * ((i + 0.5) / group.length)) + (r - 0.5) * sec.span * 0.04;
          const ring = i % 3;
          const rad = n.on ? R * (0.3 + 0.13 * ring + 0.05 * r) : R * (0.8 + 0.07 * ring + 0.03 * r);
          n.tx = W / 2 + Math.cos(a) * rad;
          n.ty = H / 2 + Math.sin(a) * rad;
          n.angle = a;
        });
      }
    }
    // Contenu d'un plugin : en éventail autour de lui, vers l'extérieur.
    for (const n of nodes.values()) {
      if (!n.parent) continue;
      const p = nodes.get(n.parent);
      if (!p) continue;
      const fan = Math.min(Math.PI * 0.8, 0.32 * n.siblings);
      const a = p.angle + (n.siblings > 1 ? (n.sibling / (n.siblings - 1) - 0.5) * fan : 0);
      const d = R * (0.09 + 0.035 * (n.sibling % 2));
      n.tx = p.tx + Math.cos(a) * d;
      n.ty = p.ty + Math.sin(a) * d;
    }
  }

  // === [dessin] ===
  // Fil courbe vers le centre (ou vers le plugin parent).
  function curve(n, target) {
    const mx = (n.x + target.x) / 2, my = (n.y + target.y) / 2;
    const dx = target.x - n.x, dy = target.y - n.y;
    const bend = (hash(n.id + '~') - 0.5) * 0.5;
    return { x0: n.x, y0: n.y, cx: mx - dy * bend, cy: my + dx * bend, x1: target.x, y1: target.y };
  }
  const at = (c, t) => ({
    x: (1 - t) * (1 - t) * c.x0 + 2 * (1 - t) * t * c.cx + t * t * c.x1,
    y: (1 - t) * (1 - t) * c.y0 + 2 * (1 - t) * t * c.cy + t * t * c.y1,
  });
  const rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';

  function frame(now) {
    const time = (now - t0) / 1000;
    const core = { x: W / 2, y: H / 2 };
    ctx.clearRect(0, 0, W, H);
    const all = [...nodes.values()];
    // Déplacement doux vers la place visée + léger souffle.
    for (const n of all) {
      const k = reduceMotion ? 1 : 0.07;
      n.bx += (n.tx - n.bx) * k; n.by += (n.ty - n.by) * k;
      const s = reduceMotion ? 0 : 2.2;
      const ph = hash(n.id) * 6.28;
      n.x = n.bx + Math.sin(time * 0.5 + ph) * s;
      n.y = n.by + Math.cos(time * 0.4 + ph) * s;
    }
    const loaded = all.filter((n) => n.on).length;

    // Secteurs : étiquettes discrètes au bord.
    const R = radius();
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const sec of sectors) {
      const a = sec.a0 + sec.span / 2;
      ctx.fillStyle = 'rgba(138,138,133,.55)';
      ctx.fillText(sec.label.toUpperCase(), W / 2 + Math.cos(a) * (R + 22), H / 2 + Math.sin(a) * (R + 22) + 3);
      // Fine graduation entre deux secteurs.
      ctx.strokeStyle = 'rgba(255,255,255,.05)';
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(sec.a0) * R * 0.95, H / 2 + Math.sin(sec.a0) * R * 0.95);
      ctx.lineTo(W / 2 + Math.cos(sec.a0) * (R + 8), H / 2 + Math.sin(sec.a0) * (R + 8));
      ctx.stroke();
    }
    // Anneau du bord (là où dérive ce qui est coupé).
    ctx.strokeStyle = 'rgba(255,255,255,.035)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, R * 0.88, 0, Math.PI * 2); ctx.stroke();

    // Fils.
    for (const n of all) {
      const target = n.parent ? nodes.get(n.parent) : core;
      if (!target) continue;
      const col = CAT[n.cat].color;
      const c = curve(n, target);
      if (n.on || n.listed) {
        ctx.strokeStyle = rgba(col, n.on ? (n.parent ? 0.22 : 0.16) : 0.18);
        ctx.lineWidth = n.parent ? 0.7 : 0.9;
        ctx.setLineDash(n.listed ? [2, 4] : []);
        ctx.beginPath(); ctx.moveTo(c.x0, c.y0); ctx.quadraticCurveTo(c.cx, c.cy, c.x1, c.y1); ctx.stroke();
        ctx.setLineDash([]);
        if (n.on && !reduceMotion) {
          // Impulsions qui remontent vers Claude (et redescendent pour un coffre).
          const speed = 0.22 + hash(n.id + 's') * 0.12;
          const pulses = n.vault ? [0, 0.5] : [0];
          for (const off of pulses) {
            let t = (time * speed + hash(n.id) + off) % 1;
            if (n.vault && off) t = 1 - t;
            const p = at(c, t);
            const fade = Math.sin(Math.PI * t);
            ctx.fillStyle = rgba(col, 0.85 * fade);
            ctx.beginPath(); ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2); ctx.fill();
          }
        }
      } else if (!n.parent) {
        // Coupé : petit bout de fil arraché, tourné vers le centre.
        const dx = core.x - n.x, dy = core.y - n.y, d = Math.hypot(dx, dy) || 1;
        ctx.strokeStyle = 'rgba(255,255,255,.07)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(n.x + dx / d * 6, n.y + dy / d * 6); ctx.lineTo(n.x + dx / d * 16, n.y + dy / d * 16); ctx.stroke();
      }
    }

    // Noyau : grossit un peu avec ce qui est chargé.
    const coreR = 10 + Math.min(16, Math.sqrt(loaded) * 1.6);
    const glow = ctx.createRadialGradient(core.x, core.y, 0, core.x, core.y, coreR * 4);
    glow.addColorStop(0, 'rgba(124,227,139,.20)');
    glow.addColorStop(1, 'rgba(124,227,139,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(core.x, core.y, coreR * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0a0a';
    ctx.strokeStyle = 'rgba(233,233,230,.7)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(core.x, core.y, coreR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e9e9e6';
    ctx.font = '500 11px Inter, system-ui, sans-serif';
    ctx.fillText('claude', core.x, core.y + 4);

    // Points, puis étiquettes sans chevauchement (le point survolé passe en premier).
    const placed = [];
    const labels = [];
    for (const n of all) {
      const col = CAT[n.cat].color;
      const r = n.parent ? 2.2 : 3.4;
      if (n.on) {
        ctx.fillStyle = rgba(col, 0.18);
        ctx.beginPath(); ctx.arc(n.x, n.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = col;
      } else {
        ctx.fillStyle = rgba(col, n.listed ? 0.4 : 0.22);
      }
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
      if (n === hover) {
        ctx.strokeStyle = '#e9e9e6'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 4, 0, Math.PI * 2); ctx.stroke();
      }
      if ((n.on && !n.parent) || n === hover) labels.push(n);
    }
    ctx.font = '10.5px ui-monospace, "JetBrains Mono", Consolas, monospace';
    labels.sort((a, b) => (b === hover) - (a === hover));
    for (const n of labels) {
      const label = n.label.length > 26 ? n.label.slice(0, 25) + '…' : n.label;
      const left = n.x < W / 2;
      const tw = ctx.measureText(label).width;
      const box = { x: left ? n.x - 9 - tw : n.x + 9, y: n.y - 7, w: tw, h: 13 };
      if (n !== hover && placed.some((b) => box.x < b.x + b.w + 4 && b.x < box.x + box.w + 4 && box.y < b.y + b.h && b.y < box.y + box.h)) continue;
      placed.push(box);
      if (n === hover) { ctx.fillStyle = 'rgba(5,5,5,.85)'; ctx.fillRect(box.x - 3, box.y - 1, box.w + 6, box.h + 2); }
      ctx.fillStyle = n.on ? 'rgba(233,233,230,.8)' : 'rgba(138,138,133,.95)';
      ctx.textAlign = left ? 'right' : 'left';
      ctx.fillText(label, n.x + (left ? -9 : 9), n.y + 3.5);
    }
    ctx.textAlign = 'center';
    if (running) raf = requestAnimationFrame(frame);
  }

  // === [interaction] ===
  function pick(e) {
    const b = canvas.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top;
    let best = null, bd = 12;
    for (const n of nodes.values()) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return { node: best, x, y };
  }
  function showTip(n, x, y) {
    if (!n) { tip.hidden = true; return; }
    const state = n.on ? 'chargé par Claude' : n.listed ? 'listé mais bloqué (coupe le plugin pour le retirer)' : n.locked ? 'ignoré : son plugin est coupé' : 'ignoré';
    const action = n.locked ? '' : n.on ? 'Clic : couper' : 'Clic : activer';
    tip.replaceChildren(View.el('b', {}, n.label), n.desc ? View.el('span', {}, n.desc) : null,
      View.el('i', {}, CAT[n.cat].label + ' · ' + state + (action ? ' · ' + action : '')));
    tip.hidden = false;
    const left = Math.min(x + 14, W - 290);
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.min(y + 14, H - 90) + 'px';
  }

  function resize() {
    const b = canvas.parentElement.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = b.width; H = b.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
  }

  function mount() {
    if (canvas) return;
    canvas = document.getElementById('mapCanvas');
    ctx = canvas.getContext('2d');
    tip = document.getElementById('mapTip');
    legend = document.getElementById('mapLegend');
    new ResizeObserver(() => { if (running) resize(); }).observe(canvas.parentElement);
    canvas.addEventListener('mousemove', (e) => {
      const { node, x, y } = pick(e);
      hover = node;
      canvas.style.cursor = node && !node.locked ? 'pointer' : 'default';
      showTip(node, x, y);
    });
    canvas.addEventListener('mouseleave', () => { hover = null; tip.hidden = true; });
    canvas.addEventListener('click', (e) => {
      const { node, x, y } = pick(e);
      if (!node || node.locked) return;
      node.toggle(!node.on);
      const fresh = nodes.get(node.id);
      if (fresh) showTip(fresh, x, y);
    });
  }

  // === [entrées] ===
  function update(state, handlers) {
    st = state; h = handlers;
    mount();
    const next = new Map();
    for (const n of build(state, handlers)) {
      const old = nodes.get(n.id);
      // Nouveau point : part du centre.
      next.set(n.id, { ...n, bx: old ? old.bx : W / 2, by: old ? old.by : H / 2, x: old ? old.x : W / 2, y: old ? old.y : H / 2 });
    }
    nodes = next;
    if (hover) hover = nodes.get(hover.id) || null;
    if (W) layout();
    const all = [...nodes.values()];
    const on = all.filter((n) => n.on).length;
    legend.replaceChildren(
      View.el('div', { class: 'big' }, String(on)),
      View.el('div', {}, 'points allumés sur ' + all.length + ' (contenu des plugins compris)'),
      View.el('div', { class: 'cats' }, CATS.map((c) => View.el('span', { style: '--c:' + c.color }, View.el('i'), c.label))));
  }
  function start() {
    mount();
    if (running) return;
    running = true;
    requestAnimationFrame(() => { resize(); if (st) update(st, h); raf = requestAnimationFrame(frame); });
  }
  function stop() { running = false; cancelAnimationFrame(raf); if (tip) tip.hidden = true; }

  return { update, start, stop };
})();
