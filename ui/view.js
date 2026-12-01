// Rendu de l'interface : fonctions qui dessinent les 3 colonnes à partir de l'état.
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
    for (const c of children.flat()) if (c != null && c !== false) n.append(c);
    return n;
  }
  const colorVar = (c) => '--c: var(--c-' + (c || 'vert') + ')';
  const baseName = (p) => p.split(/[\\/]/).filter(Boolean).pop() || p;
  const parentPath = (p) => p.slice(0, p.length - baseName(p).length).replace(/[\\/]$/, '');
  const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
  const COLORS = ['vert', 'bleu', 'violet', 'orange', 'rose', 'gris'];

  function sw(on, onChange, label, disabled) {
    return el('span', { class: 'switch' },
      el('input', { type: 'checkbox', role: 'switch', 'aria-label': label, checked: on, disabled, onchange: (e) => onChange(e.target.checked) }),
      el('span', { class: 'track' }));
  }

  function row(on, onChange, name, desc, tags, disabled) {
    return el('div', { class: 'item' }, sw(on, onChange, name, disabled),
      el('div', { class: 'txt' },
        el('div', { class: 'name' }, name, ...(tags || []).map((t) => el('span', { class: 'tag' }, t))),
        desc ? el('div', { class: 'desc', title: desc }, desc) : null));
  }

  // === [colonne 1 : projets] ===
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

  // === [colonne 2 : presets] ===
  function presetTabs(st, h) {
    const active = st.data.status && st.data.status.preset;
    document.getElementById('presetTabs').replaceChildren(
      ...st.presets.map((p) => el('button', { class: 'preset-tab' + (p.id === st.selected ? ' selected' : ''), style: colorVar(p.color), onclick: () => h.selectPreset(p.id) },
        el('span', { class: 'dot' }), p.name, p.id === active ? el('span', { class: 'mini' }, 'ACTIF') : null)),
      el('button', { class: 'preset-tab add', onclick: h.newPreset }, '+ Nouveau'));
  }

  const GROUPS = {
    plugins: ['Plugins', 'Paquets installés. Couper un plugin coupe tout son contenu ; tu peux aussi couper une seule de ses skills.'],
    userSkills: ['Skills perso', 'Dans ~/.claude/skills : disponibles dans tous tes projets.'],
    projectSkills: ['Skills du projet', 'Dans .claude/skills de ce projet.'],
    syncedSkills: ['Skills de claude.ai', 'Synchronisées depuis ton compte claude.ai.'],
    builtinSkills: ['Skills intégrées', 'Livrées avec Claude Code (liste indicative).'],
    mcp: ['Serveurs MCP', 'Connecteurs qui donnent des outils à Claude (GitHub, Figma, Roblox Studio…).'],
    vaults: ['Coffres Obsidian', 'Dossiers de notes ouverts à Claude en plus du projet : il peut les lire et les modifier.'],
  };
  const MCP_SCOPE = { user: 'perso', local: 'ce projet (local)', project: '.mcp.json', desktop: 'Claude Desktop' };

  const LIMIT = 6;
  function group(key, onCount, total, rows, h, emptyText, st, footer) {
    const [title, explain] = GROUPS[key];
    // Longues listes repliées (sauf plugins, dont les lignes vont par paires plugin + skills).
    const fold = st && key !== 'plugins' && !st.search && !st.expanded[key] && rows.length > LIMIT + 1;
    const hidden = fold ? rows.length - LIMIT : 0;
    if (fold) rows = rows.slice(0, LIMIT);
    return el('section', { class: 'group' },
      el('div', { class: 'group-head' }, el('h3', {}, title), el('span', { class: 'count' }, onCount + ' / ' + total + (onCount > 1 ? ' actifs' : ' actif'))),
      el('p', { class: 'explain' }, explain),
      total ? el('div', { class: 'bulk' },
        el('button', { class: 'link', onclick: () => h.bulk(key, true) }, 'Tout activer'),
        el('button', { class: 'link', onclick: () => h.bulk(key, false) }, 'Tout couper')) : null,
      rows.length ? rows : el('p', { class: 'empty' }, total ? 'Rien ne correspond au filtre.' : emptyText),
      hidden ? el('button', { class: 'link more', onclick: () => h.expand(key) }, 'Voir les ' + hidden + ' autres') : null,
      footer || null);
  }

  function editor(st, h) {
    const box = document.getElementById('editor');
    const p = st.presets.find((x) => x.id === st.selected);
    if (!p) { box.replaceChildren(el('p', { class: 'muted' }, 'Aucun preset. Crée-en un avec « + Nouveau ».')); return; }
    const inv = st.data.inventory;
    const q = st.search.toLowerCase();
    const match = (...texts) => !q || texts.some((t) => (t || '').toLowerCase().includes(q));
    const keep = (on) => st.filter === 'all' || (st.filter === 'on') === on;

    const pluginRows = [];
    for (const pl of inv.plugins) {
      const on = p.plugins.includes(pl.id);
      const subs = pl.skills.filter((s) => match(s.fullName, s.description) && keep(on && !p.pluginSkillsOff.includes(s.fullName)));
      if (!(match(pl.id, pl.description) && keep(on)) && !subs.length) continue;
      const tags = [plural(pl.skills.length, 'skill', 'skills')];
      if (pl.source) tags.push(pl.source);
      pluginRows.push(row(on, (v) => h.toggle('plugins', pl.id, v), pl.id, pl.description, tags));
      if (pl.skills.length) {
        pluginRows.push(el('div', { class: 'sub' }, (subs.length ? subs : pl.skills).map((s) =>
          row(on && !p.pluginSkillsOff.includes(s.fullName), (v) => h.toggle('pluginSkillsOff', s.fullName, !v), s.fullName, s.description,
            s.command ? ['commande'] : [], !on))));
      }
    }
    const skillRows = (list) => list.filter((s) => match(s.name, s.description) && keep(p.skills.includes(s.name)))
      .map((s) => row(p.skills.includes(s.name), (v) => h.toggle('skills', s.name, v), s.name, s.description, s.title && s.title !== s.name ? [s.title] : []));
    const mcpRows = inv.mcp.filter((m) => match(m.name) && keep(p.mcp.includes(m.name)))
      .map((m) => row(p.mcp.includes(m.name), (v) => h.toggle('mcp', m.name, v), m.name, '', [MCP_SCOPE[m.scope]]));
    const countIn = (list, key, sel) => list.filter((x) => sel.includes(x[key])).length;
    // Coffres : ceux d'Obsidian + ceux ajoutés à la main dans ce preset.
    const vaults = [...inv.vaults, ...p.vaults.filter((v) => !inv.vaults.some((x) => x.path === v)).map((v) => ({ path: v, name: baseName(v), manual: true }))];
    const vaultRows = vaults.filter((v) => match(v.name, v.path) && keep(p.vaults.includes(v.path)))
      .map((v) => row(p.vaults.includes(v.path), (val) => h.toggle('vaults', v.path, val), v.name, v.path, v.manual ? ['ajouté à la main'] : []));
    const addVault = el('form', { class: 'row add-vault', onsubmit: (e) => { e.preventDefault(); h.addVault(e.target.elements.dir.value); } },
      el('input', { type: 'text', name: 'dir', placeholder: 'Chemin d\'un autre coffre ou dossier de notes', spellcheck: 'false', 'aria-label': 'Chemin du coffre' }),
      el('button', { class: 'btn', type: 'submit' }, 'Ajouter'));

    box.replaceChildren(
      el('div', { class: 'ed-head' },
        el('div', {},
          el('input', { type: 'text', class: 'ed-name', value: p.name, 'aria-label': 'Nom du preset', oninput: (e) => h.field('name', e.target.value) }),
          el('input', { type: 'text', class: 'ed-desc', value: p.description, placeholder: 'Ajoute une description', 'aria-label': 'Description', oninput: (e) => h.field('description', e.target.value) })),
        el('div', { class: 'ed-tools' },
          el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Couleur' }, COLORS.map((c) =>
            el('button', { class: 'swatch' + (p.color === c ? ' selected' : ''), style: colorVar(c), title: c, 'aria-label': 'Couleur ' + c, onclick: () => h.field('color', c, true) }))),
          el('button', { class: 'btn ghost', onclick: h.duplicate }, 'Dupliquer'),
          el('button', { class: 'btn ghost', onclick: h.exportPresets }, 'Exporter'),
          el('button', { class: 'btn ghost', onclick: h.importPresets }, 'Importer'),
          el('button', { class: 'btn ghost danger', onclick: h.remove }, 'Supprimer'))),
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
        group('vaults', countIn(vaults, 'path', p.vaults), vaults.length, vaultRows, h, 'Aucun coffre Obsidian trouvé. Ajoute son dossier ci-dessous.', st, addVault)),
      el('div', { class: 'saved', id: 'savedState' }, st.saveState));
  }

  // === [colonne 3 : appliquer] ===
  function apply(st, h) {
    const box = document.getElementById('applyPanel');
    const p = st.presets.find((x) => x.id === st.selected);
    if (!st.project) { box.replaceChildren(el('p', { class: 'muted' }, 'Choisis un projet à gauche pour voir ce que le preset va changer.')); return; }
    const status = st.data.status;
    const sug = st.data.suggestions.map((s) => ({ ...s, preset: st.presets.find((x) => x.id === s.id) })).find((s) => s.preset);
    const pv = st.preview;
    const parts = [];

    parts.push(el('div', { class: 'current' },
      status ? el('span', {}, 'Actif ici : ', el('b', {}, status.presetName)) : el('span', { class: 'muted' }, 'Aucun preset appliqué à ', el('b', {}, baseName(st.project))),
      status ? el('button', { class: 'btn small danger', onclick: h.clear }, 'Retirer') : null));
    if (sug && (!status || status.preset !== sug.id) && sug.id !== st.selected) {
      parts.push(el('div', { class: 'suggest' }, el('span', {}, 'Ce projet ressemble à ', el('b', {}, sug.preset.name), ' (', sug.hits.join(', '), ').'),
        el('button', { class: 'btn', onclick: () => h.selectPreset(sug.id) }, 'Choisir ce preset')));
    }
    if (p && pv) {
      const n = (side) => pv.summary[side].plugins.length + pv.summary[side].skills.length + pv.summary[side].mcp.length;
      const line = (label, key) => el('span', {}, label + ' : ' + plural(pv.summary.on[key].length, 'actif', 'actifs') + ', ' + plural(pv.summary.off[key].length, 'coupé', 'coupés'));
      parts.push(el('h3', {}, 'Avec « ' + p.name + ' »'),
        el('div', { class: 'summary' },
          el('div', { class: 'stat on' }, el('div', { class: 'big' }, String(n('on'))), el('div', { class: 'lbl' }, 'restent actifs')),
          el('div', { class: 'stat off' }, el('div', { class: 'big' }, String(n('off'))), el('div', { class: 'lbl' }, 'seront coupés'))),
        el('div', { class: 'breakdown' }, line('Plugins', 'plugins'), line('Skills', 'skills'), line('Serveurs MCP', 'mcp'),
          pv.summary.on.vaults.length ? el('span', {}, 'Coffres Obsidian ouverts : ' + pv.summary.on.vaults.map(baseName).join(', ')) : null),
        n('off') ? el('details', { class: 'details-list' }, el('summary', {}, 'Voir ce qui sera coupé'),
          el('ul', {}, [...pv.summary.off.plugins, ...pv.summary.off.skills, ...pv.summary.off.mcp].map((x) => el('li', {}, x)))) : null);
      pv.warnings.forEach((w) => parts.push(el('div', { class: 'warn' }, w)));
    }
    const mode = (value, title, text) => el('label', { class: 'mode' },
      el('input', { type: 'radio', name: 'mode', value, checked: st.mode === value, onchange: () => h.mode(value) }),
      el('div', {}, el('b', {}, title), el('span', {}, text)));
    parts.push(el('h3', {}, 'Comment'), el('div', { class: 'modes' },
      mode('local', 'Ce projet, pour moi', 'Écrit dans .claude/settings.local.json. Rien n\'est partagé.'),
      mode('shared', 'Ce projet, partagé', 'Écrit dans .claude/settings.json, à committer pour l\'équipe et le cloud.'),
      mode('session', 'Une seule session', 'Ne touche à rien : ouvre un terminal Claude avec ce preset.')));
    parts.push(el('button', { class: 'btn primary big', disabled: !p || st.busy, onclick: h.go },
      st.mode === 'session' ? 'Lancer Claude avec ce preset' : 'Appliquer à ' + baseName(st.project)));
    if (st.result) {
      parts.push(el('div', { class: 'result' }, st.result.text,
        st.result.command ? el('div', { class: 'cmd' }, el('code', {}, st.result.command), el('button', { class: 'btn', onclick: () => h.copy(st.result.command) }, 'Copier')) : null));
    }
    if (pv && st.mode !== 'session') {
      parts.push(el('details', { class: 'json details-list' }, el('summary', {}, 'Voir le fichier ' + pv.file + ' obtenu'),
        el('pre', {}, JSON.stringify(pv.after, null, 2))));
    }
    box.replaceChildren(...parts);
  }

  return { el, projects, presetTabs, editor, apply };
})();
