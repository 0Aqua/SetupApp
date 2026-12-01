// Rendu de l'interface : barre de gauche, en-tête du preset, liste, panneau « Appliquer ».
// Aucune logique réseau ici (voir app.js). Les textes du disque sont toujours insérés en texte.
'use strict';

const View = (() => {
  // === [outils] ===
  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') n.className = v;
      else if (k === 'style') n.setAttribute('style', v);
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'open') n[k] = !!v;
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const c of children.flat(Infinity)) if (c != null && c !== false) n.append(c);
    return n;
  }
  const colorVar = (c) => '--c: var(--c-' + (c || 'vert') + ')';
  const baseName = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
  const parentPath = (p) => p.slice(0, p.length - baseName(p).length).replace(/[\\/]$/, '');
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
  const COLORS = ['vert', 'bleu', 'violet', 'orange', 'rose', 'gris'];

  // Interrupteur d'Obsidian, à droite de la ligne. Toute la ligne se clique aussi.
  function toggle(on, onChange, label, disabled) {
    return el('label', { class: 'toggle' + (on ? ' is-enabled' : '') + (disabled ? ' is-disabled' : '') },
      el('input', { type: 'checkbox', 'aria-label': label, checked: on, disabled, onchange: (e) => onChange(e.target.checked) }));
  }

  function row(on, onChange, name, desc, tags, disabled, cat) {
    const click = (e) => { if (disabled || e.target.closest('.toggle')) return; onChange(!on); };
    return el('div', { class: 'item' + (on && !disabled ? '' : ' off') + (cat ? ' cat-' + cat : ''), onclick: click },
      el('div', { class: 'txt' },
        el('div', { class: 'name' }, name, ...(tags || []).map((t) => (typeof t === 'string' ? el('span', { class: 'tag' }, t) : t))),
        desc ? el('div', { class: 'desc', title: desc }, desc) : null),
      toggle(on && !disabled, onChange, name, disabled));
  }

  // === [barre de gauche] ===
  function projects(st, h) {
    const q = st.projectSearch.toLowerCase();
    const list = st.data.projects.filter((p) => p.path.toLowerCase().includes(q));
    const ul = document.getElementById('projectList');
    if (!st.data.projects.length) {
      ul.replaceChildren(el('li', { class: 'empty-box' }, 'Aucun projet trouvé. Ouvre Claude Code une fois dans un dossier, ou ajoute-le ci-dessous.'));
      return;
    }
    ul.replaceChildren(...list.map((p) => {
      const preset = p.status && st.presets.find((x) => x.id === p.status.preset);
      return el('li', {}, el('button', { class: 'project' + (p.path === st.project ? ' selected' : ''), title: p.path, onclick: () => h.selectProject(p.path) },
        el('span', { class: 'pname' }, baseName(p.path)),
        el('span', { class: 'ppath' }, parentPath(p.path)),
        p.status ? el('span', { class: 'badge', style: colorVar(preset && preset.color) }, el('span', { class: 'dot' }), p.status.presetName) : null));
    }));
  }

  function presetTabs(st, h) {
    const active = st.data.status && st.data.status.preset;
    document.getElementById('presetTabs').replaceChildren(
      ...st.presets.map((p) => el('button', { class: 'preset-tab' + (p.id === st.selected ? ' selected' : ''), style: colorVar(p.color), onclick: () => h.selectPreset(p.id) },
        el('span', { class: 'dot' }), p.name, p.id === active ? el('span', { class: 'mini' }, 'ACTIF') : null)),
      el('button', { class: 'preset-tab add', onclick: h.newPreset }, '+ Nouveau preset'));
  }

  // === [en-tête du preset] ===
  function presetHead(st, h) {
    const box = document.getElementById('presetHead');
    const p = st.presets.find((x) => x.id === st.selected);
    if (!p) { box.replaceChildren(el('p', { class: 'muted' }, 'Aucun preset. Crée-en un avec « + Nouveau preset ».')); return; }
    box.replaceChildren(
      el('div', {},
        el('input', { type: 'text', class: 'ed-name', value: p.name, 'aria-label': 'Nom du preset', oninput: (e) => h.field('name', e.target.value) }),
        el('input', { type: 'text', class: 'ed-desc', value: p.description, placeholder: 'Ajoute une description', 'aria-label': 'Description', oninput: (e) => h.field('description', e.target.value) })),
      el('div', { class: 'ed-tools' },
        el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Couleur' }, COLORS.map((c) =>
          el('button', { class: 'swatch' + (p.color === c ? ' selected' : ''), style: colorVar(c), title: c, 'aria-label': 'Couleur ' + c, onclick: () => h.field('color', c, true) }))),
        el('button', { class: 'clickable', onclick: h.duplicate }, 'Dupliquer'),
        el('button', { class: 'clickable', onclick: h.exportPresets }, 'Exporter'),
        el('button', { class: 'clickable', onclick: h.importPresets }, 'Importer'),
        el('button', { class: 'clickable danger', onclick: h.remove }, 'Supprimer')));
  }

  // === [liste] ===
  const GROUPS = {
    plugins: ['Plugins', 'Couper un plugin coupe tout son contenu : rien de lui n\'est chargé.'],
    mcp: ['Serveurs MCP', 'Coupé, le serveur n\'est même pas lancé.'],
    userSkills: ['Skills perso', 'Dans ~/.claude/skills, pour tous tes projets.'],
    projectSkills: ['Skills du projet', 'Dans .claude/skills de ce projet.'],
    syncedSkills: ['Skills de claude.ai', 'Synchronisées depuis ton compte.'],
    builtinSkills: ['Skills intégrées', 'Livrées avec Claude Code (liste indicative).'],
    agents: ['Agents', 'Assistants que Claude peut lancer pour une sous-tâche.'],
    memory: ['Instructions', 'CLAUDE.md et règles lus au démarrage. Coupés, ils ne sont pas lus.'],
    vaults: ['Coffres Obsidian', 'Ouverts, Claude peut lire et modifier ces notes en plus du projet.'],
  };
  const MCP_SCOPE = { user: 'perso', local: 'local', project: '.mcp.json', desktop: 'Claude Desktop' };

  const GROUP_CAT = { plugins: 'plugins', mcp: 'mcp', userSkills: 'skills', projectSkills: 'skills', syncedSkills: 'skills', builtinSkills: 'skills', agents: 'agents', memory: 'memory', vaults: 'vaults' };
  const LIMIT = 6;
  function group(key, onCount, total, rows, h, emptyText, st, footer) {
    const [title, explain] = GROUPS[key];
    // Longues listes repliées (sauf plugins, dont les lignes vont par paires plugin + contenu).
    const fold = st && key !== 'plugins' && !st.search && !st.expanded[key] && rows.length > LIMIT + 1;
    const hidden = fold ? rows.length - LIMIT : 0;
    if (fold) rows = rows.slice(0, LIMIT);
    return el('section', { class: 'group cat-' + GROUP_CAT[key] },
      el('div', { class: 'group-head' }, el('h3', {}, title), el('span', { class: 'count', title: onCount + ' actifs sur ' + total }, onCount + ' sur ' + total)),
      el('p', { class: 'explain' }, explain),
      total ? el('div', { class: 'bulk' },
        el('button', { class: 'link', onclick: () => h.bulk(key, true) }, 'Tout activer'),
        el('button', { class: 'link', onclick: () => h.bulk(key, false) }, 'Tout couper')) : null,
      rows.length ? rows : el('p', { class: 'empty' }, total ? 'Rien ne correspond au filtre.' : emptyText),
      hidden ? el('button', { class: 'link more', onclick: () => h.expand(key) }, 'Afficher les ' + hidden + ' autres') : null,
      footer || null);
  }

  // Tout ce qu'un preset peut régler, avec l'état actif de chaque élément (sert aussi à la carte).
  function vaultList(inv, p) {
    return [...inv.vaults, ...p.vaults.filter((v) => !inv.vaults.some((x) => x.path === v)).map((v) => ({ path: v, name: baseName(v), manual: true }))];
  }

  function editor(st, h) {
    const box = document.getElementById('editor');
    const p = st.presets.find((x) => x.id === st.selected);
    if (!p) { box.replaceChildren(); return; }
    const inv = st.data.inventory;
    const q = st.search.toLowerCase();
    const match = (...texts) => !q || texts.some((t) => (t || '').toLowerCase().includes(q));
    const keep = (on) => st.filter === 'all' || (st.filter === 'on') === on;
    const off = new Set(p.pluginSkillsOff);

    const pluginRows = [];
    for (const pl of inv.plugins) {
      const on = p.plugins.includes(pl.id);
      const parts = [
        ...pl.skills.map((s) => ({ key: s.fullName, name: s.fullName, desc: s.description, tags: s.command ? ['commande'] : [], skill: true, cat: 'skills' })),
        ...(pl.agents || []).map((a) => ({ key: 'agent:' + a.name, name: a.name, desc: a.description, tags: ['agent'], cat: 'agents' })),
        ...(pl.mcp || []).map((m) => ({ key: 'mcp:' + m.fullName, name: m.name, desc: '', tags: ['serveur MCP'], cat: 'mcp' })),
      ];
      const subs = parts.filter((s) => match(s.name, s.desc) && keep(on && !off.has(s.key)));
      if (!(match(pl.id, pl.description) && keep(on)) && !subs.length) continue;
      const tags = [];
      if (pl.skills.length) tags.push(plural(pl.skills.length, 'skill', 'skills'));
      if (pl.source) tags.push(pl.source);
      pluginRows.push(row(on, (v) => h.toggle('plugins', pl.id, v), pl.name || pl.id, pl.description, tags, false, 'plugins'));
      if (parts.length) {
        pluginRows.push(el('div', { class: 'sub' }, (subs.length ? subs : parts).map((s) => {
          const t = s.tags.slice();
          // Seule limite de Claude Code : une skill coupée dans un plugin actif reste listée (son appel est refusé).
          if (s.skill && on && off.has(s.key)) t.push(el('span', { class: 'tag warn', title: 'Claude voit encore son nom mais ne peut plus l\'ouvrir. Coupe le plugin pour qu\'elle disparaisse.' }, 'reste listée'));
          return row(on && !off.has(s.key), (v) => h.toggle('pluginSkillsOff', s.key, !v), s.name, s.desc, t, !on, s.cat);
        })));
      }
    }
    const skillRows = (list) => list.filter((s) => match(s.name, s.description) && keep(p.skills.includes(s.name)))
      .map((s) => row(p.skills.includes(s.name), (v) => h.toggle('skills', s.name, v), s.name, s.description, s.title && s.title !== s.name ? [s.title] : [], false, 'skills'));
    const mcpRows = inv.mcp.filter((m) => match(m.name) && keep(p.mcp.includes(m.name)))
      .map((m) => row(p.mcp.includes(m.name), (v) => h.toggle('mcp', m.name, v), m.name, '', [MCP_SCOPE[m.scope]], false, 'mcp'));
    const agentRows = inv.agents.filter((a) => match(a.name, a.description) && keep(!p.agentsOff.includes(a.name)))
      .map((a) => row(!p.agentsOff.includes(a.name), (v) => h.toggle('agentsOff', a.name, !v), a.name, a.description, [a.scope], false, 'agents'));
    const memRows = inv.memory.filter((m) => match(m.rel, m.description) && keep(!p.memoryOff.includes(m.key)))
      .map((m) => row(!p.memoryOff.includes(m.key), (v) => h.toggle('memoryOff', m.key, !v), m.rel, m.description, [m.scope], false, 'memory'));
    const countIn = (list, key, sel) => list.filter((x) => sel.includes(x[key])).length;
    const countOut = (list, key, sel) => list.filter((x) => !sel.includes(x[key])).length;
    // Coffres : ceux d'Obsidian + ceux ajoutés à la main dans ce preset.
    const vaults = vaultList(inv, p);
    const vaultRows = vaults.filter((v) => match(v.name, v.path) && keep(p.vaults.includes(v.path)))
      .map((v) => row(p.vaults.includes(v.path), (val) => h.toggle('vaults', v.path, val), v.name, v.path, v.manual ? ['ajouté à la main'] : [], false, 'vaults'));
    const addVault = el('form', { class: 'row add-vault', onsubmit: (e) => { e.preventDefault(); h.addVault(e.target.elements.dir.value); } },
      el('input', { type: 'text', name: 'dir', placeholder: 'Chemin d\'un autre coffre', spellcheck: 'false', 'aria-label': 'Chemin du coffre' }),
      el('button', { class: 'btn', type: 'submit' }, 'Ajouter'));

    box.replaceChildren(
      el('details', { class: 'detect', open: st.detectOpen, ontoggle: (e) => { st.detectOpen = e.target.open; } },
        el('summary', {}, 'Reconnaissance automatique ', el('span', {}, '(optionnel)')),
        el('div', { class: 'grid' },
          el('label', {}, 'Fichiers qui signalent ce type de projet',
            el('input', { type: 'text', value: p.detect.join(', '), placeholder: 'default.project.json, *.luau', spellcheck: 'false', oninput: (e) => h.listField('detect', e.target.value) })),
          el('label', {}, 'Mots-clés',
            el('div', { class: 'row' },
              el('input', { type: 'text', value: p.keywords.join(', '), placeholder: 'roblox, luau', spellcheck: 'false', oninput: (e) => h.listField('keywords', e.target.value) }),
              el('button', { class: 'btn', onclick: h.autoCheck }, 'Activer ce qui correspond')))),
        el('p', { class: 'hint' }, 'Les fichiers servent à te conseiller ce preset quand tu ouvres un projet. Les mots-clés activent d\'un coup tout ce dont le nom ou la description en parle.')),
      el('div', { class: 'toolbar' },
        el('input', { type: 'search', class: 'search', placeholder: 'Filtrer par nom ou description', value: st.search, oninput: (e) => h.search(e.target.value) }),
        el('div', { class: 'chips', role: 'radiogroup' }, [['all', 'Tout'], ['on', 'Actifs'], ['off', 'Coupés']].map(([k, l]) =>
          el('button', { class: 'chip' + (st.filter === k ? ' selected' : ''), onclick: () => h.filter(k) }, l)))),
      el('div', { class: 'groups' },
        group('plugins', countIn(inv.plugins, 'id', p.plugins), inv.plugins.length, pluginRows, h, 'Aucun plugin installé.'),
        group('mcp', countIn(inv.mcp, 'name', p.mcp), inv.mcp.length, mcpRows, h, 'Aucun serveur MCP trouvé.', st),
        group('userSkills', countIn(inv.userSkills, 'name', p.skills), inv.userSkills.length, skillRows(inv.userSkills), h, 'Aucune skill dans ~/.claude/skills.', st),
        group('projectSkills', countIn(inv.projectSkills, 'name', p.skills), inv.projectSkills.length, skillRows(inv.projectSkills), h,
          st.project ? 'Aucune skill dans .claude/skills.' : 'Choisis un projet pour les voir.', st),
        group('syncedSkills', countIn(inv.syncedSkills, 'name', p.skills), inv.syncedSkills.length, skillRows(inv.syncedSkills), h, 'Aucune skill synchronisée.', st),
        group('builtinSkills', countIn(inv.builtinSkills, 'name', p.skills), inv.builtinSkills.length, skillRows(inv.builtinSkills), h, '', st),
        group('agents', countOut(inv.agents, 'name', p.agentsOff), inv.agents.length, agentRows, h, 'Aucun agent dans ~/.claude/agents ni .claude/agents.', st),
        group('memory', countOut(inv.memory, 'key', p.memoryOff), inv.memory.length, memRows, h,
          st.project ? 'Aucun CLAUDE.md ni règle.' : 'Choisis un projet pour les voir.', st),
        group('vaults', countIn(vaults, 'path', p.vaults), vaults.length, vaultRows, h, 'Aucun coffre Obsidian trouvé. Ajoute son dossier ci-dessous.', st, addVault)));
  }

  // === [panneau « Appliquer »] ===
  const CATS = [['plugins', 'Plugins'], ['skills', 'Skills'], ['mcp', 'Serveurs MCP'], ['agents', 'Agents'], ['memory', 'Instructions']];
  function apply(st, h) {
    const box = document.getElementById('applyPanel');
    const p = st.presets.find((x) => x.id === st.selected);
    if (!st.project) { box.replaceChildren(el('section', {}, el('h3', {}, 'Appliquer'), el('p', { class: 'muted' }, 'Choisis un projet à gauche pour voir ce que le preset va changer.'))); return; }
    const status = st.data.status;
    const sug = st.data.suggestions.map((s) => ({ ...s, preset: st.presets.find((x) => x.id === s.id) })).find((s) => s.preset);
    const pv = st.preview;
    const sections = [];

    const top = [el('h3', {}, baseName(st.project)),
      el('div', { class: 'current' },
        status ? el('span', {}, 'Preset en place : ', el('b', {}, status.presetName)) : el('span', { class: 'muted' }, 'Aucun preset en place.'),
        status ? el('button', { class: 'btn small mod-warning', onclick: h.clear }, 'Retirer') : null)];
    if (sug && (!status || status.preset !== sug.id) && sug.id !== st.selected) {
      top.push(el('div', { class: 'suggest' }, el('span', {}, 'Ce projet ressemble à ', el('b', {}, sug.preset.name), ' (', sug.hits.join(', '), ').'),
        el('button', { class: 'btn small', onclick: () => h.selectPreset(sug.id) }, 'Choisir ' + sug.preset.name)));
    }
    sections.push(top);

    if (p && pv) {
      const n = (side) => CATS.reduce((t, [k]) => t + pv.summary[side][k].length, 0);
      const allOff = CATS.flatMap(([k]) => pv.summary.off[k]);
      const vaults = pv.summary.on.vaults.length;
      sections.push([el('h3', {}, 'Ce que Claude chargera'),
        el('p', { class: 'sentence' }, 'Avec ', el('b', {}, p.name), ', Claude charge ', el('b', {}, String(n('on'))), ' éléments et en ignore ', el('b', {}, String(n('off'))),
          vaults ? ['. Il peut aussi lire ', el('b', {}, String(vaults)), vaults > 1 ? ' coffres.' : ' coffre.'] : '.'),
        el('div', { class: 'breakdown' }, CATS.flatMap(([k, label]) => [el('span', { class: 'dot cat-' + k, style: 'background: var(--c)' }), el('span', {}, label),
          el('span', { class: 'n' }, pv.summary.on[k].length + ' sur ' + (pv.summary.on[k].length + pv.summary.off[k].length))])),
        allOff.length ? el('details', { class: 'details-list' }, el('summary', {}, 'Voir ce qui sera ignoré'),
          el('ul', {}, allOff.map((x) => el('li', {}, x)))) : null,
        pv.warnings.map((w) => el('div', { class: 'warn' }, w))]);
    }
    const mode = (value, title, text) => el('label', { class: 'mode' },
      el('input', { type: 'radio', name: 'mode', value, checked: st.mode === value, onchange: () => h.mode(value) }),
      el('div', {}, el('b', {}, title), el('span', {}, text)));
    const go = [el('h3', {}, 'Appliquer'), el('div', { class: 'modes' },
      mode('local', 'Pour moi, dans ce projet', 'Écrit .claude/settings.local.json. Rien n\'est partagé.'),
      mode('shared', 'Pour toute l\'équipe', 'Écrit .claude/settings.json, à committer.'),
      mode('session', 'Pour une seule session', 'Ne touche à rien et ouvre un terminal Claude.')),
    el('button', { class: 'btn mod-cta big', disabled: !p || st.busy, onclick: h.go },
      st.mode === 'session' ? 'Lancer Claude avec ' + (p ? p.name : 'ce preset') : 'Appliquer à ' + baseName(st.project))];
    if (st.result) {
      go.push(el('div', { class: 'result' }, st.result.text,
        st.result.command ? el('div', { class: 'cmd' }, el('code', {}, st.result.command), el('button', { class: 'btn small', onclick: () => h.copy(st.result.command) }, 'Copier')) : null));
    }
    sections.push(go);
    if (pv && st.mode !== 'session') {
      sections.push([el('details', { class: 'json details-list' }, el('summary', {}, 'Voir le fichier ' + pv.file + ' obtenu'),
        el('pre', {}, JSON.stringify(pv.after, null, 2)))]);
    }
    box.replaceChildren(...sections.map((s) => el('section', {}, s)));
  }

  // Barre d'état en bas à droite, comme dans Obsidian.
  function statusBar(st) {
    const bar = document.getElementById('statusBar');
    const pv = st.preview;
    const parts = [];
    if (pv) {
      const n = (side) => CATS.reduce((t, [k]) => t + pv.summary[side][k].length, 0);
      parts.push(el('span', {}, n('on') + ' chargés'), el('span', {}, n('off') + ' ignorés'));
    }
    if (st.saveState) parts.push(el('span', {}, st.saveState));
    bar.replaceChildren(...parts);
  }

  return { el, statusBar, baseName, vaultList, projects, presetTabs, presetHead, editor, apply };
})();
