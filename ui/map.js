// Carte : la vue Graphe d'Obsidian appliquée à Claude Code. Tout ce qui est installé est un point ;
// chaque plugin, dossier de skills ou coffre forme un nuage de points avec ce qu'il contient (notes et leurs
// liens [[...]], fichiers d'une skill, contenu d'un plugin). Traits : « contient », lien entre notes, mention
// (pointillés : un texte qui cite un autre élément). Actif : relié à Claude et coloré par son groupe ;
// coupé : gris, comme une note non résolue. Panneau de réglages comme celui d'Obsidian.
// Données : POST /api/graph (src/graph.js). Les textes du disque sont dessinés en texte (canvas).
'use strict';

const MapView = (() => {
  // === [couleurs (variables d'Obsidian) et réglages] ===
  const CSS = getComputedStyle(document.documentElement);
  const v = (name) => CSS.getPropertyValue(name).trim();
  const CATS = {
    plugins: { label: 'Plugins', color: v('--color-orange') },
    skills: { label: 'Skills', color: v('--color-green') },
    mcp: { label: 'Serveurs MCP', color: v('--color-cyan') },
    agents: { label: 'Agents', color: v('--color-pink') },
    memory: { label: 'Instructions', color: v('--color-yellow') },
    vaults: { label: 'Coffres', color: v('--color-purple') },
  };
  const BG = v('--color-base-00'), TEXT = v('--color-base-100'), MUTED = v('--color-base-70');
  const NODE_OFF = v('--color-base-50'), LINE = v('--color-base-35'), ACCENT = v('--color-accent'), ACCENT_TEXT = v('--color-accent-1');
  const FONT = '"Inter", -apple-system, "Segoe UI", sans-serif';
  const REST = { contains: 30, note: 42, vaultSoft: 70, mention: 150, feed: 190 };
  const STIFF = { contains: 0.09, note: 0.05, vaultSoft: 0.015, mention: 0.004, feed: 0.02 };
  const BULK = { 'group:userSkills': 'userSkills', 'group:projectSkills': 'projectSkills', 'group:syncedSkills': 'syncedSkills', 'group:builtinSkills': 'builtinSkills', 'group:mcp': 'mcp', 'group:agents': 'agents', 'group:memory': 'memory' };

  // Réglages du panneau (gardés dans le navigateur).
  const DEFAULTS = { showOff: true, showFiles: true, showNotes: true, showMentions: true, hulls: false, textFade: 1.1, nodeSize: 1, linkWidth: 1, spread: 1, open: true };
  let opts = { ...DEFAULTS };
  try { opts = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('loadout.graph') || '{}') }; } catch { /* stockage indisponible */ }
  const saveOpts = () => { try { localStorage.setItem('loadout.graph', JSON.stringify(opts)); } catch { /* idem */ } };

  let canvas, ctx, tip, W = 0, H = 0, dpr = 1;
  let nodes = [], byId = new Map(), links = [], groups = new Map();
  let view = { k: 1, x: 0, y: 0 }, alpha = 1, raf = 0, running = false, fitted = false;
  let hover = null, drag = null, st = null, h = null;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
  function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; }

  // === [données] ===
  // Graphe reçu du serveur : garde les positions des points déjà connus.
  function setGraph(data) {
    const old = byId;
    const hub = { id: 'claude', label: 'Claude', hub: true, group: 'claude', cat: null };
    nodes = [hub, ...data.nodes.map((n) => ({ ...n }))];
    byId = new Map(nodes.map((n) => [n.id, n]));
    groups = new Map();
    for (const n of nodes) {
      if (n.hub) continue;
      if (!groups.has(n.group)) groups.set(n.group, { id: n.group, nodes: [], anchor: null, cat: n.cat });
      const g = groups.get(n.group);
      g.nodes.push(n);
      if (n.anchor) g.anchor = n;
    }
    const list = [...groups.values()];
    list.forEach((g, i) => {
      const a = (i / list.length) * Math.PI * 2 + 0.3;
      const r = 260 + 60 * hash(g.id);
      for (const n of g.nodes) {
        const o = old.get(n.id);
        if (o) { n.x = o.x; n.y = o.y; continue; }
        const j = n.anchor ? 0 : 30 + 50 * hash(n.id);
        const b = hash(n.id + 'a') * Math.PI * 2;
        n.x = Math.cos(a) * r + Math.cos(b) * j;
        n.y = Math.sin(a) * r + Math.sin(b) * j;
      }
    });
    hub.x = 0; hub.y = 0;
    for (const n of nodes) { n.vx = 0; n.vy = 0; n.degree = 0; }
    links = data.links.map((l) => ({ ...l, source: byId.get(l.s), target: byId.get(l.t) })).filter((l) => l.source && l.target);
    for (const l of links) { l.source.degree++; l.target.degree++; }
    applyState();
    alpha = 1;
    if (!old.size) { for (let i = 0; i < 260; i++) tick(); fitted = false; }
    if (running && !fitted) fit();
  }

  // État actif / coupé de chaque point selon le preset sélectionné.
  function isOn(owner, p) {
    if (!owner) return false;
    const off = new Set(p.pluginSkillsOff);
    switch (owner.kind) {
      case 'plugin': return p.plugins.includes(owner.id);
      case 'pluginItem': return p.plugins.includes(owner.plugin) && !off.has(owner.key);
      case 'skill': return p.skills.includes(owner.name);
      case 'mcp': return p.mcp.includes(owner.name);
      case 'agent': return !p.agentsOff.includes(owner.name);
      case 'memory': return !p.memoryOff.includes(owner.key);
      case 'vault': return p.vaults.includes(owner.path);
      default: return false;
    }
  }
  function applyState() {
    const p = st && st.presets.find((x) => x.id === st.selected);
    const title = document.getElementById('mapTitle');
    if (title) title.textContent = p ? p.name : '';
    if (!p || !nodes.length) return;
    for (const n of nodes) if (!n.hub) n.on = isOn(n.owner, p);
    for (const g of groups.values()) {
      // Un dossier (skills perso, agents…) est allumé si au moins un de ses éléments l'est.
      if (g.anchor && !g.anchor.owner) g.anchor.on = g.nodes.some((n) => n !== g.anchor && n.on);
      g.on = g.anchor ? g.anchor.on : g.nodes.some((n) => n.on);
      // Skill d'un plugin actif coupée seule : encore listée par Claude (appel refusé).
      for (const n of g.nodes) n.listed = n.pluginSkill && !n.on && p.plugins.includes(n.owner.plugin);
    }
    // Filtres du panneau.
    for (const n of nodes) {
      const g = groups.get(n.group);
      n.hidden = !n.hub && ((!opts.showOff && !(g && g.on)) || (!opts.showOff && !n.on && !n.anchor && !n.listed)
        || (!opts.showFiles && n.file) || (!opts.showNotes && n.note));
    }
    links = links.filter((l) => l.kind !== 'feed');
    const hub = byId.get('claude');
    for (const g of groups.values()) if (g.on && g.anchor) links.push({ kind: 'feed', source: hub, target: g.anchor });
    alpha = Math.max(alpha, 0.5);
  }
  const shown = (l) => !l.source.hidden && !l.target.hidden && (l.kind !== 'mention' || opts.showMentions);

  // === [forces] ===
  function tick() {
    const hub = byId.get('claude');
    if (!hub) return;
    const live = nodes.filter((n) => !n.hidden);
    for (const l of links) {
      if (!shown(l)) continue;
      const a = l.source, b = l.target;
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const rest = (l.kind === 'feed' ? REST.feed + 9 * Math.sqrt(groups.get(b.group).nodes.length) : REST[l.kind]) * opts.spread;
      const f = (d - rest) * STIFF[l.kind] * alpha;
      dx /= d; dy /= d;
      const wa = a.hub ? 0 : 1, wb = b.hub ? 0 : 1;
      a.vx += dx * f * wa; a.vy += dy * f * wa;
      b.vx -= dx * f * wb; b.vy -= dy * f * wb;
    }
    const cell = 80, grid = new Map();
    for (const n of live) {
      const key = Math.floor(n.x / cell) + ',' + Math.floor(n.y / cell);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(n);
    }
    for (const n of live) {
      const cx = Math.floor(n.x / cell), cy = Math.floor(n.y / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const list = grid.get((cx + i) + ',' + (cy + j));
        if (!list) continue;
        for (const m of list) {
          if (m === n) continue;
          let dx = n.x - m.x, dy = n.y - m.y;
          let d2 = dx * dx + dy * dy;
          if (d2 > cell * cell) continue;
          if (d2 < 0.01) { dx = hash(n.id) - 0.5; dy = hash(m.id) - 0.5; d2 = 0.01; }
          const f = (n.group === m.group ? 160 : 900) * opts.spread / d2 * alpha;
          n.vx += dx * f; n.vy += dy * f;
        }
      }
    }
    const anchors = [...groups.values()].map((g) => g.anchor).filter((a) => a && !a.hidden);
    for (let i = 0; i < anchors.length; i++) for (let j = i + 1; j < anchors.length; j++) {
      const a = anchors[i], b = anchors[j];
      const dx = a.x - b.x, dy = a.y - b.y, d2 = Math.max(400, dx * dx + dy * dy);
      const d = Math.sqrt(d2);
      const f = 8000 * opts.spread / d2 * alpha;
      a.vx += dx / d * f; a.vy += dy / d * f;
      b.vx -= dx / d * f; b.vy -= dy / d * f;
    }
    // Ce qui est coupé est poussé vers une ceinture éloignée ; le reste est doucement tenu au centre.
    const belt = 560 * opts.spread;
    for (const g of groups.values()) {
      for (const n of g.nodes) {
        if (n.hidden) continue;
        const d = Math.hypot(n.x, n.y) || 1;
        if (!g.on) { const f = (belt - d) * 0.004 * alpha; n.vx += n.x / d * f; n.vy += n.y / d * f; }
        else { n.vx -= n.x * 0.0012 * alpha; n.vy -= n.y * 0.0012 * alpha; }
      }
    }
    for (const n of live) {
      if (n.hub) { n.x = 0; n.y = 0; n.vx = n.vy = 0; continue; }
      if (drag && n === drag.node) { n.vx = 0; n.vy = 0; continue; }
      n.vx *= 0.6; n.vy *= 0.6;
      n.x += n.vx; n.y += n.vy;
    }
    alpha = Math.max(0.004, alpha * 0.985);
  }

  // === [dessin] ===
  const toScreen = (n) => ({ x: n.x * view.k + view.x + W / 2, y: n.y * view.k + view.y + H / 2 });
  function hull(points) {
    const p = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    if (p.length < 3) return p;
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [], upper = [];
    for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
    for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }
  // Taille des points selon le nombre de liens, comme Obsidian.
  const zoomScale = () => Math.max(0.6, Math.min(1.8, view.k));
  const radius = (n) => opts.nodeSize * zoomScale() * (n.hub ? 9 : n.anchor ? 6 : n.file ? 2.3 : 2.8 + Math.min(5, Math.sqrt(n.degree) * 0.8));
  const colorOf = (n) => (n.hub ? ACCENT : n.on ? CATS[n.cat].color : NODE_OFF);

  function draw() {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    if (!nodes.length) {
      ctx.fillStyle = MUTED; ctx.font = '13px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('Lecture de ce qui est installé…', W / 2, H / 2);
      return;
    }
    const near = new Set();
    if (hover) { near.add(hover); for (const l of links) if (shown(l)) { if (l.source === hover) near.add(l.target); if (l.target === hover) near.add(l.source); } }
    const dim = (n) => hover && !near.has(n);

    // Contours des nuages (option).
    if (opts.hulls) {
      ctx.lineJoin = 'round';
      for (const g of groups.values()) {
        const members = g.nodes.filter((n) => !n.hidden);
        if (members.length < 2) continue;
        const raw = hull(members.map(toScreen));
        const cx = raw.reduce((t, q) => t + q.x, 0) / raw.length, cy = raw.reduce((t, q) => t + q.y, 0) / raw.length;
        const pad = Math.min(30, Math.max(10, 18 * view.k));
        const pts = raw.map((q) => { const d = Math.hypot(q.x - cx, q.y - cy) || 1; return { x: q.x + (q.x - cx) / d * pad, y: q.y + (q.y - cy) / d * pad }; });
        ctx.beginPath();
        if (pts.length < 3) {
          const a = pts[0], b = pts[pts.length - 1];
          ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y) / 2 + pad, pad, Math.atan2(b.y - a.y, b.x - a.x), 0, Math.PI * 2);
        } else {
          const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          const m0 = mid(pts[pts.length - 1], pts[0]);
          ctx.moveTo(m0.x, m0.y);
          pts.forEach((q, i) => { const m = mid(q, pts[(i + 1) % pts.length]); ctx.quadraticCurveTo(q.x, q.y, m.x, m.y); });
        }
        ctx.closePath();
        ctx.fillStyle = rgba(g.on ? CATS[g.cat].color : NODE_OFF, 0.06);
        ctx.fill();
      }
    }

    // Traits : gris fins ; ceux du point survolé passent à la couleur d'accent (comme Obsidian).
    const lw = opts.linkWidth * Math.max(0.6, Math.min(1.4, view.k));
    for (const l of links) {
      if (!shown(l) || l.kind === 'vaultSoft') continue;
      const a = toScreen(l.source), b = toScreen(l.target);
      const lit = hover && (l.source === hover || l.target === hover);
      ctx.globalAlpha = hover && !lit ? 0.25 : 1;
      ctx.setLineDash(l.kind === 'mention' ? [3, 3] : []);
      ctx.strokeStyle = lit ? ACCENT : l.kind === 'feed' ? '#4a4a4a' : LINE;
      ctx.lineWidth = lit ? lw * 1.3 : lw;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Points.
    for (const n of nodes) {
      if (n.hidden) continue;
      const p = toScreen(n);
      if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
      const r = radius(n);
      ctx.globalAlpha = dim(n) ? 0.3 : 1;
      if (n.listed) {
        ctx.strokeStyle = CATS[n.cat].color; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = n === hover ? (n.hub ? ACCENT_TEXT : ACCENT) : colorOf(n);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Noms sous les points : Claude et les nuages toujours, le reste quand on zoome (seuil réglable).
    const boxes = [];
    const fade = Math.max(0, Math.min(1, (view.k - opts.textFade) * 2.5));
    const order = nodes.filter((n) => !n.hidden && (n.hub || n.anchor || near.has(n) || fade > 0))
      .sort((a, b) => (near.has(b) - near.has(a)) || (!!b.hub - !!a.hub) || (!!b.anchor - !!a.anchor));
    for (const n of order) {
      const p = toScreen(n);
      if (p.x < -60 || p.y < -20 || p.x > W + 60 || p.y > H + 20) continue;
      const big = n.hub || n.anchor;
      ctx.font = (big ? '500 ' : '') + '12px ' + FONT;
      const text = n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label;
      const w = ctx.measureText(text).width;
      const y = p.y + radius(n) + 13;
      const box = { x: p.x - w / 2, y: y - 11, w, h: 14 };
      if (!near.has(n) && boxes.some((b) => box.x < b.x + b.w + 6 && b.x < box.x + box.w + 6 && box.y < b.y + b.h && b.y < box.y + box.h)) continue;
      boxes.push(box);
      ctx.globalAlpha = dim(n) ? 0.3 : (big || near.has(n) ? 1 : fade);
      ctx.fillStyle = n.on || n.hub ? TEXT : MUTED;
      ctx.textAlign = 'center';
      ctx.fillText(text, p.x, y);
      ctx.globalAlpha = 1;
    }
  }

  function loop() {
    if (!running) return;
    if (alpha > 0.005 || drag) for (let i = 0; i < (reduceMotion ? 4 : 1); i++) tick();
    draw();
    raf = requestAnimationFrame(loop);
  }

  // === [vue : zoom, déplacement, recentrage] ===
  function fit() {
    const vis = nodes.filter((n) => !n.hidden);
    if (!W || !vis.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of vis) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
    const panel = opts.open ? 260 : 40;
    const k = Math.min(2, Math.max(0.15, Math.min((W - panel - 60) / (x1 - x0 || 1), (H - 90) / (y1 - y0 || 1))));
    view = { k, x: -((x0 + x1) / 2) * k - panel / 2, y: -((y0 + y1) / 2) * k };
    fitted = true;
  }
  function pick(mx, my) {
    let best = null, bd = 10;
    for (const n of nodes) {
      if (n.hidden) continue;
      const p = toScreen(n);
      const d = Math.hypot(p.x - mx, p.y - my) - radius(n);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // === [infobulle et clic] ===
  function describe(n) {
    if (n.hub) return { title: 'Claude', desc: 'Tout ce qui lui est relié est chargé au démarrage.', state: '' };
    const cat = CATS[n.cat].label;
    let state = n.on ? 'Chargé par Claude.' : n.listed ? 'Listé mais bloqué : coupe le plugin pour qu\'il disparaisse.' : 'Ignoré.';
    let action = n.on ? 'Clic pour couper.' : 'Clic pour activer.';
    if (n.note) { state = n.on ? 'Note d\'un coffre ouvert à Claude.' : 'Note d\'un coffre fermé.'; action = n.on ? 'Clic pour fermer le coffre.' : 'Clic pour ouvrir le coffre.'; }
    if (n.file) action = n.on ? 'Clic pour couper la skill.' : 'Clic pour activer la skill.';
    if (n.anchor && !n.owner) action = n.on ? 'Clic pour tout couper.' : 'Clic pour tout activer.';
    if (n.owner && n.owner.kind === 'pluginItem' && !st.presets.find((x) => x.id === st.selected).plugins.includes(n.owner.plugin)) action = 'Active d\'abord le plugin.';
    const extra = n.truncated ? ' Seules les ' + n.truncated + ' premières notes sont montrées.' : '';
    return { title: n.label, desc: (n.desc || '') + extra, state: cat + '. ' + state + ' ' + action };
  }
  function showTip(n, mx, my) {
    if (!n) { tip.hidden = true; return; }
    const d = describe(n);
    tip.replaceChildren(View.el('b', {}, d.title), d.desc ? View.el('span', {}, d.desc) : null, d.state ? View.el('em', {}, d.state) : null);
    tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(mx + 14, W - 310)) + 'px';
    tip.style.top = Math.max(8, Math.min(my + 14, H - tip.offsetHeight - 8)) + 'px';
  }
  function activate(n) {
    if (n.hub) return;
    const p = st.presets.find((x) => x.id === st.selected);
    if (n.anchor && !n.owner) { if (BULK[n.id]) h.bulk(BULK[n.id], !n.on); return; }
    const o = n.owner;
    switch (o.kind) {
      case 'plugin': h.toggle('plugins', o.id, !n.on); break;
      case 'pluginItem': if (p.plugins.includes(o.plugin)) h.toggle('pluginSkillsOff', o.key, n.on); break;
      case 'skill': h.toggle('skills', o.name, !n.on); break;
      case 'mcp': h.toggle('mcp', o.name, !n.on); break;
      case 'agent': h.toggle('agentsOff', o.name, n.on); break;
      case 'memory': h.toggle('memoryOff', o.key, n.on); break;
      case 'vault': h.toggle('vaults', o.path, !n.on); break;
      default: break;
    }
  }

  // === [panneau de réglages (comme celui du graphe d'Obsidian)] ===
  function controls() {
    const box = document.getElementById('mapControls');
    const el = View.el;
    const chev = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'chev'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'm9 18 6-6-6-6'); s.append(p); return s; };
    const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); for (const x of d) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', x); s.append(p); } return s; };
    const set = (k, val) => { opts[k] = val; saveOpts(); applyState(); controls(); };
    const tog = (label, k) => el('label', { class: 'gc-row' }, label,
      el('span', { class: 'toggle' + (opts[k] ? ' is-enabled' : '') }, el('input', { type: 'checkbox', checked: opts[k], onchange: (e) => set(k, e.target.checked) })));
    const slider = (label, k, min, max, step) => el('label', { class: 'gc-slider' }, label,
      el('input', { type: 'range', min, max, step, value: opts[k], oninput: (e) => { opts[k] = Number(e.target.value); saveOpts(); alpha = Math.max(alpha, 0.3); } }));
    const section = (title, ...body) => el('details', { class: 'gc-section', open: true }, el('summary', {}, chev(), title), el('div', { class: 'gc-body' }, body));
    // Icônes Lucide (licence ISC) : réglages, et croix.
    const gear = ['M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'];
    const close = ['M18 6 6 18', 'm6 6 12 12'];
    if (!opts.open) {
      box.className = 'graph-controls is-close';
      box.replaceChildren(el('div', { class: 'gc-top' }, el('button', { class: 'clickable', 'aria-label': 'Ouvrir les réglages du graphe', onclick: () => set('open', true) }, icon(gear))));
      return;
    }
    box.className = 'graph-controls';
    box.replaceChildren(
      el('div', { class: 'gc-top' }, el('button', { class: 'clickable', 'aria-label': 'Fermer les réglages', onclick: () => set('open', false) }, icon(close))),
      section('Filtres', tog('Montrer ce qui est coupé', 'showOff'), tog('Fichiers des skills', 'showFiles'), tog('Notes des coffres', 'showNotes'), tog('Mentions', 'showMentions')),
      section('Groupes', Object.values(CATS).map((c) => el('div', { class: 'gc-group', style: '--c:' + c.color }, el('i'), c.label)),
        el('div', { class: 'gc-group', style: '--c:' + NODE_OFF }, el('i'), 'Coupé')),
      section('Affichage', tog('Contours des nuages', 'hulls'), slider('Seuil d\'apparition des noms', 'textFade', 0.3, 2.5, 0.05),
        slider('Taille des points', 'nodeSize', 0.5, 2, 0.05), slider('Épaisseur des traits', 'linkWidth', 0.3, 3, 0.1)),
      section('Forces', slider('Écartement', 'spread', 0.5, 2, 0.05)),
      el('div', { class: 'gc-foot' }, el('button', { class: 'btn', onclick: () => { fit(); } }, 'Recentrer')));
  }

  function mount() {
    if (canvas) return;
    canvas = document.getElementById('mapCanvas');
    ctx = canvas.getContext('2d');
    tip = document.getElementById('mapTip');
    controls();
    new ResizeObserver(() => resize()).observe(canvas.parentElement);
    const local = (e) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const m = local(e);
      const k = Math.min(6, Math.max(0.1, view.k * Math.exp(-e.deltaY * 0.0015)));
      const wx = (m.x - W / 2 - view.x) / view.k, wy = (m.y - H / 2 - view.y) / view.k;
      view.k = k; view.x = m.x - W / 2 - wx * k; view.y = m.y - H / 2 - wy * k;
    }, { passive: false });
    canvas.addEventListener('pointerdown', (e) => {
      const m = local(e);
      const n = pick(m.x, m.y);
      drag = { node: n && !n.hub ? n : null, sx: m.x, sy: m.y, vx: view.x, vy: view.y, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const m = local(e);
      if (drag) {
        if (Math.hypot(m.x - drag.sx, m.y - drag.sy) > 4) drag.moved = true;
        if (!drag.moved) return;
        if (drag.node) { drag.node.x = (m.x - W / 2 - view.x) / view.k; drag.node.y = (m.y - H / 2 - view.y) / view.k; alpha = Math.max(alpha, 0.3); }
        else { view.x = drag.vx + m.x - drag.sx; view.y = drag.vy + m.y - drag.sy; }
        tip.hidden = true;
        return;
      }
      hover = pick(m.x, m.y);
      canvas.style.cursor = hover ? 'pointer' : 'default';
      showTip(hover, m.x, m.y);
    });
    canvas.addEventListener('pointerup', (e) => {
      const m = local(e);
      const d = drag; drag = null;
      if (d && !d.moved) { const n = pick(m.x, m.y); if (n) { activate(n); hover = byId.get(n.id) || null; showTip(hover, m.x, m.y); } }
    });
    canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; tip.hidden = true; } });
  }
  function resize() {
    if (!canvas) return;
    const b = canvas.parentElement.getBoundingClientRect();
    if (!b.width) return;
    dpr = window.devicePixelRatio || 1;
    W = b.width; H = b.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!fitted) fit();
  }

  // === [entrées] ===
  function update(state, handlers) { st = state; h = handlers; mount(); applyState(); }
  function start() { mount(); if (running) return; running = true; requestAnimationFrame(() => { resize(); fit(); loop(); }); }
  function stop() { running = false; cancelAnimationFrame(raf); if (tip) tip.hidden = true; }
  function reset() { nodes = []; byId = new Map(); links = []; groups = new Map(); fitted = false; }

  return { update, start, stop, setGraph, reset };
})();
