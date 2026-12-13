/*
 * Embedded Map Viewer webview application.
 *
 * State flow: extension message -> parse documents -> one analysis per file ->
 * shared filters -> memory views / hierarchy / charts / tables.
 * Untrusted map text is never inserted as HTML.
 */
(function () {
  'use strict';

  var EMV = window.EMV;
  var D = EMV.dom;
  var L = EMV.i18n;
  var tr = L.t;
  var hostLocale = document.documentElement.getAttribute('data-host-locale') || navigator.language;
  var hasHost = typeof acquireVsCodeApi === 'function';
  var vscode = hasHost ? acquireVsCodeApi() : {
    postMessage: function () {},
    getState: function () { return null; },
    setState: function () {}
  };

  var saved = null;
  try { saved = vscode.getState ? vscode.getState() : null; } catch (error) { saved = null; }
  saved = saved && typeof saved === 'object' ? saved : {};

  var METRICS = {
    footprint: 'ROM + RAM',
    rom: 'ROM',
    ram: 'RAM',
    flash: 'Flash',
    removed: 'Removed'
  };

  var GROUPS = {
    logical: 'logical layer',
    source: 'source directory',
    region: 'execution region',
    flat: 'all objects'
  };

  var PALETTE = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)', 'var(--series-7)', 'var(--series-8)'];
  var LIGHT_INK = [true, false, true, false, false, true, true, true];
  var LOGICAL = ['app', 'ctrl', 'drv', 'hal', 'mw', 'lib', 'bsp', 'stdlib'];

  var state = {
    language: ['auto', 'zh-cn', 'en'].indexOf(saved.language) !== -1 ? saved.language : 'auto',
    payload: null,
    docs: [],
    activeUri: '',
    activeAnalysis: null,
    settings: {},
    context: null,
    usage: { flashUsed: 0, ramUsed: 0 },
    overrides: { flashTotalKB: null, pageSize: null },
    modules: [],
    symbols: [],
    sections: [],
    removed: [],
    removedTotal: 0,
    groups: [],
    root: null,
    pathIds: [],
    expanded: new Set(),
    shape: saved.shape || 'treemap',
    group: saved.group || 'logical',
    sort: saved.sort || 'metric-desc',
    metric: saved.metric || 'footprint',
    top: saved.top || '25',
    search: '',
    pageFilter: null,
    layout: saved.layout || 'integrated',
    theme: saved.theme || 'auto',
    pattern: saved.pattern || 'none',
    activeTable: saved.activeTable || 'modules',
    lineMode: saved.lineMode || 'pareto',
    rankZoom: Number(saved.rankZoom) || 1,
    rankTable: false,
    tableSort: saved.tableSort && typeof saved.tableSort === 'object' ? saved.tableSort : {},
    baselines: new Map(),
    history: new Map(),
    baselineAnalysis: null,
    diffRows: [],
    diffByName: {},
    trendBuilds: [],
    workspaceCompare: null,
    workspaceMode: false,
    flashModel: null,
    fatal: '',
    docKey: '',
    _expandDoc: ''
  };

  function activeDoc() {
    return state.docs.find(function (doc) { return doc.uri === state.activeUri; }) || state.docs[0] || null;
  }

  function nowTime(ts) {
    try {
      return new Date(ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    } catch (error) {
      return '';
    }
  }

  function stableIndex(value) {
    var text = String(value || '');
    var hash = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash) % 8;
  }

  function colorForModule(name) {
    var index = stableIndex(name);
    return { color: PALETTE[index], ink: LIGHT_INK[index] ? 'light' : 'dark', index: index };
  }

  function logicalGroup(module) {
    var text = ((module.sourcePath || '') + ' ' + module.name + ' ' + (module.componentType || '')).toLowerCase().replace(/\\/g, '/');
    if (module.componentType === 'libraryMember' || /\.a\(|libc|libm|libdsp|newlib/.test(text)) return 'lib';
    if (/startup|(^|\/)(bsp|board)(\/|_)|(^|_)bsp(_|$)|board_/.test(text)) return 'bsp';
    if (/(^|\/)(hal|ll)(\/|_)|hal_|(^|_)hal(_|$)/.test(text)) return 'hal';
    if (/(^|\/)(drv|driver)(\/|_)|drv_|(^|_)drv(_|$)/.test(text)) return 'drv';
    if (/control|ctrl|motor|pid|traj|foc/.test(text)) return 'ctrl';
    if (/(^|\/)(mw|middleware)(\/|_)|mw_|sched|ringbuf|ota|crc|(^|_)log(_|$)/.test(text)) return 'mw';
    if (/stdlib|platform|syscall|(^|\/)lib(\/|_)|(^|_)lib(_|$)/.test(text)) return 'stdlib';
    if (/app|shell|console|protocol|main|integrity/.test(text)) return 'app';
    return 'app';
  }

  function groupInfo(module, dimension) {
    if (dimension === 'flat') return { key: 'all', label: 'All objects', logical: false };
    if (dimension === 'logical') {
      var key = logicalGroup(module);
      return { key: key, label: key, logical: true, colorIndex: LOGICAL.indexOf(key) };
    }
    if (dimension === 'source') {
      var source = EMV.normalizePath(module.sourcePath || '');
      var dir = source.lastIndexOf('/') !== -1 ? source.slice(0, source.lastIndexOf('/')) : '(no source directory)';
      if (!dir) dir = '(workspace root)';
      return { key: dir, label: dir, logical: false };
    }
    var primary = null;
    for (var i = 0; i < (module.sections || []).length; i += 1) {
      var section = module.sections[i];
      if (!primary || section.size > primary.size) primary = section;
    }
    var region = primary ? (primary.region || (primary.execInRam ? 'SRAM' : 'FLASH')) : 'Unknown';
    return { key: region, label: region, logical: false };
  }

  function groupColor(info) {
    if (info.logical) {
      if (info.key === 'other' || info.colorIndex < 0) return { color: 'var(--series-other)', ink: 'light', index: 8 };
      return { color: PALETTE[info.colorIndex], ink: LIGHT_INK[info.colorIndex] ? 'light' : 'dark', index: info.colorIndex };
    }
    var idx = stableIndex(info.key);
    return { color: PALETTE[idx], ink: LIGHT_INK[idx] ? 'light' : 'dark', index: idx };
  }

  function moduleTouchesPage(module, page) {
    if (!page) return true;
    return (module.sections || []).some(function (section) {
      var address = section.loadAddress;
      if (!Number.isFinite(address)) address = section.execAddress;
      return Number.isFinite(address) && section.size && address < page.end && address + section.size > page.start;
    });
  }

  function searchModule(module, query) {
    if (!query) return true;
    return String(module._search || module.name || '').toLowerCase().indexOf(query) !== -1;
  }

  function searchText(values, query) {
    if (!query) return true;
    for (var i = 0; i < values.length; i += 1) {
      if (String(values[i] === undefined || values[i] === null ? '' : values[i]).toLowerCase().indexOf(query) !== -1) return true;
    }
    return false;
  }

  function metricValue(module) {
    return EMV.charts.metricValue(module, state.metric);
  }

  function sortModules(modules) {
    var sorted = modules.slice();
    var dir = state.sort;
    sorted.sort(function (a, b) {
      var av, bv;
      if (dir === 'rom-desc') return (b.rom || 0) - (a.rom || 0);
      if (dir === 'ram-desc') return (b.ram || 0) - (a.ram || 0);
      if (dir === 'name-asc') return String(a.name).localeCompare(String(b.name));
      if (dir === 'sections-desc') return (b.sectionCount || 0) - (a.sectionCount || 0) || (b.rom || 0) - (a.rom || 0);
      if (dir === 'removed-desc') return (b.removed || 0) - (a.removed || 0) || (b.rom || 0) - (a.rom || 0);
      if (dir === 'delta-desc') {
        var ad = state.diffByName[a.name] ? state.diffByName[a.name].delta : 0;
        var bd = state.diffByName[b.name] ? state.diffByName[b.name].delta : 0;
        return bd - ad;
      }
      if (dir === 'address-asc') {
        av = a.address === undefined || a.address === null || !a.address ? Infinity : a.address;
        bv = b.address === undefined || b.address === null || !b.address ? Infinity : b.address;
        return av - bv || String(a.name).localeCompare(String(b.name));
      }
      av = metricValue(a);
      bv = metricValue(b);
      if (dir === 'metric-asc') return av - bv || String(a.name).localeCompare(String(b.name));
      return bv - av || String(a.name).localeCompare(String(b.name));
    });
    return sorted;
  }

  function buildGroups(modules) {
    var map = new Map();
    modules.forEach(function (module) {
      var info = groupInfo(module, state.group);
      var meta = groupColor(info);
      if (!map.has(info.key)) {
        map.set(info.key, {
          key: info.key,
          label: info.label,
          color: meta.color,
          ink: meta.ink,
          colorIndex: meta.index,
          modules: [],
          value: 0,
          id: 'g:' + state.group + ':' + info.key
        });
      }
      var group = map.get(info.key);
      group.modules.push(module);
      group.value += metricValue(module);
      module.groupKey = info.key;
      module.groupLabel = info.label;
      module.groupColor = group.color;
      module.groupInk = group.ink;
    });
    var groups = Array.from(map.values());
    if (state.group === 'logical') {
      groups.sort(function (a, b) {
        var ai = LOGICAL.indexOf(a.key);
        var bi = LOGICAL.indexOf(b.key);
        if (ai === -1) ai = 99;
        if (bi === -1) bi = 99;
        return ai - bi || b.value - a.value;
      });
    } else {
      groups.sort(function (a, b) { return b.value - a.value || a.label.localeCompare(b.label); });
    }
    return groups;
  }

  function leavesFor(module, metricName) {
    var analysis = state.activeAnalysis;
    if (!analysis) return [];
    if (metricName === 'removed') {
      var removed = (analysis.removed || []).filter(function (row) { return row.object === module.name; });
      return removed.map(function (row) {
        return {
          name: row.section,
          value: row.bytes || 0,
          kind: 'removed',
          address: null,
          section: null,
          removed: row,
          module: module
        };
      });
    }
    var sections = (module.sections || []).filter(function (section) { return !section.debug; });
    if (metricName === 'ram') {
      sections = sections.filter(function (section) { return section.execInRam || section.ramfunc || section.kind === 'rw' || section.kind === 'zi'; });
    } else if (metricName === 'rom' || metricName === 'flash') {
      sections = sections.filter(function (section) { return section.kind !== 'zi'; });
    }
    return sections.map(function (section) {
      var address = section.execInRam ? section.execAddress : (section.loadAddress !== undefined ? section.loadAddress : section.execAddress);
      return {
        name: section.name,
        value: section.size || 0,
        kind: 'section',
        address: address,
        section: section,
        module: module
      };
    });
  }

  function buildHierarchy(groups, metricName) {
    var root = { id: 'root', name: 'All modules', kind: 'root', value: 0, children: [], color: 'var(--series-other)', ink: 'light' };
    groups.forEach(function (group) {
      var groupNode = {
        id: group.id,
        name: group.label,
        kind: 'group',
        value: group.value,
        color: group.color,
        ink: group.ink,
        children: []
      };
      group.modules.forEach(function (module, moduleIndex) {
        var value = metricValue(module);
        var moduleColor = colorForModule(module.name);
        var moduleNode = {
          id: 'm:' + group.key + ':' + module.name + ':' + moduleIndex,
          name: module.name,
          kind: 'module',
          value: value,
          color: moduleColor.color,
          ink: moduleColor.ink,
          module: module,
          address: module.address,
          sourcePath: module.sourcePath,
          children: []
        };
        var leaves = leavesFor(module, metricName);
        leaves.forEach(function (leaf, leafIndex) {
          if (!leaf.value) return;
          moduleNode.children.push({
            id: 'l:' + group.key + ':' + module.name + ':' + leafIndex + ':' + leaf.name,
            name: leaf.name,
            kind: leaf.kind,
            value: leaf.value,
            color: leaf.kind === 'removed' ? 'var(--series-8)' : moduleColor.color,
            ink: leaf.kind === 'removed' ? 'light' : moduleColor.ink,
            module: module,
            section: leaf.section,
            removed: leaf.removed,
            address: leaf.address,
            sourcePath: module.sourcePath,
            children: []
          });
        });
        if (!moduleNode.children.length && value > 0) {
          moduleNode.children.push({
            id: 'l:' + group.key + ':' + module.name + ':aggregate',
            name: 'aggregate',
            kind: 'module',
            value: value,
            color: moduleColor.color,
            ink: moduleColor.ink,
            module: module,
            address: module.address,
            sourcePath: module.sourcePath,
            children: []
          });
        }
        groupNode.children.push(moduleNode);
      });
      groupNode.children = groupNode.children.filter(function (module) { return module.value > 0; });
      groupNode.value = groupNode.children.reduce(function (sum, module) { return sum + module.value; }, 0);
      root.children.push(groupNode);
      root.value += groupNode.value;
    });
    root.children = root.children.filter(function (group) { return group.value > 0; });
    return root;
  }

  function ensurePath(root) {
    var node = root;
    var valid = [];
    (state.pathIds || []).forEach(function (id) {
      var child = (node.children || []).find(function (candidate) { return candidate.id === id; });
      if (!child) return;
      node = child;
      valid.push(id);
    });
    state.pathIds = valid;
  }

  function prepareAnalysis(doc) {
    var analysis = doc.analysis;
    if (!analysis) return;
    var byObject = Object.create(null);
    var symbols = analysis.symbols || [];
    symbols.forEach(function (symbol) {
      if (!byObject[symbol.object]) byObject[symbol.object] = [];
      byObject[symbol.object].push(symbol);
    });
    analysis._symbolsByObject = byObject;
    var removedByObject = Object.create(null);
    (analysis.removed || []).forEach(function (row) {
      if (!removedByObject[row.object]) removedByObject[row.object] = [];
      removedByObject[row.object].push(row);
    });
    analysis._removedByObject = removedByObject;
    (analysis.modules || []).forEach(function (module) {
      var sections = (module.sections || []).map(function (section) { return section.name; });
      var symbolsFor = (byObject[module.name] || []).map(function (symbol) { return symbol.name; });
      var removedFor = (removedByObject[module.name] || []).map(function (row) { return row.section; });
      module._search = [module.name, module.sourcePath || '', module.groupLabel || '', sections.join(' '), symbolsFor.join(' '), removedFor.join(' ')].join(' ').toLowerCase();
    });
  }

  function parseDocument(doc) {
    if (!doc || typeof doc.text !== 'string') return null;
    var name = String(doc.name || '');
    var analysis;
    if (/\.ld$/i.test(name)) analysis = EMV.parseLinkerScript(doc.text, name);
    else if (/\.sct$/i.test(name)) analysis = EMV.parseScatterFile(doc.text, name);
    else analysis = EMV.parseMap(doc.text, { name: name, uri: doc.uri || '' });
    analysis.name = name;
    analysis.uri = doc.uri || '';
    analysis.parsedAt = Date.now();
    return analysis;
  }

  function pushHistory(uri, analysis) {
    if (!uri || !analysis || !analysis.totals) return;
    var list = state.history.get(uri) || [];
    var snapshot = {
      at: analysis.parsedAt || Date.now(),
      rom: analysis.totals.rom || 0,
      ram: analysis.totals.ramWithRamfunc || analysis.totals.ram || 0
    };
    var last = list[list.length - 1];
    if (last && last.rom === snapshot.rom && last.ram === snapshot.ram) return;
    list.push(snapshot);
    if (list.length > 16) list.shift();
    state.history.set(uri, list);
  }

  function computeDiff(baseline, current) {
    var rows = [];
    var byName = {};
    if (!baseline || !current) {
      state.diffRows = rows;
      state.diffByName = byName;
      return;
    }
    var baseMap = Object.create(null);
    (baseline.modules || []).forEach(function (module) { baseMap[module.name] = module; });
    var currentMap = Object.create(null);
    (current.modules || []).forEach(function (module) { currentMap[module.name] = module; });
    var names = Object.keys(baseMap);
    Object.keys(currentMap).forEach(function (name) { if (names.indexOf(name) === -1) names.push(name); });
    names.forEach(function (name) {
      var before = baseMap[name] ? baseMap[name].rom || 0 : 0;
      var after = currentMap[name] ? currentMap[name].rom || 0 : 0;
      var delta = after - before;
      var status = !baseMap[name] ? 'added' : !currentMap[name] ? 'removed' : delta ? 'changed' : 'unchanged';
      var row = {
        name: name,
        baseline: before,
        current: after,
        delta: delta,
        percent: before ? delta / before * 100 : (after ? 100 : 0),
        status: status
      };
      rows.push(row);
      byName[name] = row;
    });
    rows.sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta) || String(a.name).localeCompare(String(b.name)); });
    state.diffRows = rows;
    state.diffByName = byName;
  }

  function prepareTrend() {
    var analysis = state.activeAnalysis;
    if (!analysis) { state.trendBuilds = []; return; }
    if (state.payload && state.payload.demoBuilds && state.payload.demoBuilds.length) {
      state.trendBuilds = state.payload.demoBuilds.map(function (build, index) {
        return {
          label: build.label || ('Build ' + (index + 1)),
          rom: build.rom || 0,
          ram: build.ram || 0
        };
      });
      return;
    }
    if (analysis.kind === 'build-log' && analysis.builds && analysis.builds.length > 1) {
      state.trendBuilds = analysis.builds.map(function (build, index) {
        return { label: build.label || ('Build ' + (index + 1)), rom: build.rom || 0, ram: build.ram || 0 };
      });
      return;
    }
    var history = (state.history.get(state.activeUri) || []).slice(-10).map(function (item) {
      return { label: nowTime(item.at), rom: item.rom, ram: item.ram };
    });
    history.push({
      label: 'Current',
      rom: analysis.totals.rom || 0,
      ram: analysis.totals.ramWithRamfunc || analysis.totals.ram || 0
    });
    state.trendBuilds = history;
  }

  function applyContext() {
    var active = activeDoc();
    if (!active) return;
    state.activeAnalysis = active.analysis;
    var ordered = [active].concat(state.docs.filter(function (doc) { return doc !== active; }));
    var analyses = ordered.map(function (doc) { return doc.analysis; }).filter(Boolean);
    var linkers = [];
    if (state.payload && state.payload.linkers && !(active.analysis.memory && active.analysis.memory.flash)) {
      state.payload.linkers.filter(function (linker) { return linker.sameDirectory; }).slice(0, 2).forEach(function (linker) {
        linkers.push({ kind: 'linker', name: linker.name, memory: linker.memory, sections: [], modules: [], totals: {}, warnings: [] });
      });
    }
    state.context = EMV.buildMemoryContext(analyses.concat(linkers), state.settings, state.overrides);
    state.usage = computeUsage(analyses, state.context);
  }

  function computeUsage(analyses, context) {
    var base = context.flashBase;
    var limit = base + context.flashTotal;
    var intervals = [];
    for (var d = 0; d < analyses.length; d += 1) {
      var sections = analyses[d] && analyses[d].sections ? analyses[d].sections : [];
      for (var s = 0; s < sections.length; s += 1) {
        var section = sections[s];
        if (section.debug) continue;
        var address = section.loadAddress;
        if (!Number.isFinite(address)) address = section.execAddress;
        if (!Number.isFinite(address) || !section.size) continue;
        if (address < base || address >= limit) continue;
        intervals.push([address, Math.min(address + section.size, limit)]);
      }
    }
    intervals.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [];
    intervals.forEach(function (interval) {
      var last = merged[merged.length - 1];
      if (!last || interval[0] > last[1]) merged.push(interval.slice());
      else last[1] = Math.max(last[1], interval[1]);
    });
    var union = merged.reduce(function (sum, interval) { return sum + (interval[1] - interval[0]); }, 0);
    var active = state.activeAnalysis;
    var rom = active && active.totals ? active.totals.rom || 0 : 0;
    var ram = active && active.totals ? active.totals.ramWithRamfunc || active.totals.ram || 0 : 0;
    return {
      flashUsed: Math.min(context.flashTotal, Math.max(union, rom)),
      ramUsed: Math.min(context.ramTotal, ram)
    };
  }

  function rebuild() {
    if (!state.activeAnalysis) return;
    var analysis = state.activeAnalysis;
    var query = String(state.search || '').trim().toLowerCase();
    var page = state.pageFilter;
    var modules = (analysis.modules || []).filter(function (module) {
      return searchModule(module, query) && moduleTouchesPage(module, page);
    });
    state.groups = buildGroups(modules);
    state.modules = sortModules(modules);
    state.root = buildHierarchy(state.groups, state.metric);
    ensurePath(state.root);

    var docKey = state.activeUri + '|' + state.group;
    if (state._expandDoc !== docKey) {
      state.expanded = new Set();
      state.root.children.forEach(function (group) { state.expanded.add(group.id); });
      state._expandDoc = docKey;
    }
    state.symbols = (analysis.symbols || []).filter(function (symbol) {
      if (!searchText([symbol.name, symbol.type, symbol.object, symbol.section, symbol.sourceFile], query)) return false;
      if (!page) return true;
      return Number.isFinite(symbol.address) && symbol.size && symbol.address < page.end && symbol.address + symbol.size > page.start;
    });
    state.sections = (analysis.sections || []).filter(function (section) {
      if (section.debug) return false;
      if (!searchText([section.name, section.object, section.region, section.kind, section.attr, section.sourceFile], query)) return false;
      if (!page) return true;
      var address = section.loadAddress;
      if (!Number.isFinite(address)) address = section.execAddress;
      return Number.isFinite(address) && section.size && address < page.end && address + section.size > page.start;
    });
    state.removed = (analysis.removed || []).filter(function (row) {
      return searchText([row.object, row.section], query);
    });
    state.removedTotal = analysis.removedTotal || state.removed.reduce(function (sum, row) { return sum + (row.bytes || 0); }, 0);
  }

  /* ---------------------------------------------------------------------- */
  /* Rendering                                                              */
  /* ---------------------------------------------------------------------- */

  function flashState() {
    return {
      analyses: state.docs.map(function (doc) { return { name: doc.name, uri: doc.uri, analysis: doc.analysis }; }),
      activeAnalysis: state.activeAnalysis,
      context: state.context,
      usage: state.usage,
      pageFilter: state.pageFilter,
      onPageClick: onPageClick,
      onSegmentClick: onSegmentClick
    };
  }

  function renderAll() {
    if (!state.context) return;
    rebuild();
    var memoryState = flashState();
    EMV.flashMap.renderSummary(memoryState);
    state.flashModel = EMV.flashMap.renderFlash(memoryState);
    if (state.flashModel) EMV.flashMap.renderPageGrid(memoryState, state.flashModel);
    EMV.flashMap.renderSram(memoryState);
    EMV.flashMap.renderRegions(memoryState);
    renderHierarchy();
    renderRanking();
    renderLine();
    renderTable();
    renderControls();
    renderContext();
    renderFooter();
  }

  function renderHierarchy() {
    if (!state.root) return;
    EMV.hierarchy.render({
      root: state.root,
      shape: state.shape,
      pathIds: state.pathIds,
      expanded: state.expanded,
      pattern: state.pattern === 'none' ? '' : state.pattern,
      onPath: function (ids) {
        state.pathIds = ids;
        renderHierarchy();
      },
      onOpen: function (node) { openNode(node); },
      onExpandChange: function (set) {
        state.expanded = set;
        renderHierarchy();
        updateExpandButton();
      }
    });
    var up = D.$('btn-hierarchy-up');
    if (up) up.disabled = !state.pathIds.length;
    renderHierarchyLegend();
    updateExpandButton();
  }

  function renderHierarchyLegend() {
    var host = D.$('hierarchy-legend');
    if (!host) return;
    D.clear(host);
    state.groups.forEach(function (group) {
      var item = D.create('span', 'legend-item');
      var swatch = D.create('span', 'legend-swatch');
      swatch.style.background = group.color;
      item.appendChild(swatch);
      item.appendChild(D.create('span', '', group.label));
      item.appendChild(D.create('span', 'legend-value', D.fmtBytes(group.value)));
      host.appendChild(item);
    });
    if (state.pathIds.length) {
      host.appendChild(D.create('span', 'legend-value', 'modules and sections use stable 8-slot colors'));
    }
  }

  function allTreeNodeIds() {
    var ids = [];
    function walk(node) {
      if (!node) return;
      if (node.children && node.children.length) {
        ids.push(node.id);
        node.children.forEach(walk);
      }
    }
    if (state.root) walk(state.root);
    return ids;
  }

  function updateExpandButton() {
    var btn = D.$('btn-expand-all');
    if (!btn) return;
    var ids = allTreeNodeIds();
    var all = ids.length > 0 && ids.every(function (id) { return state.expanded.has(id); });
    btn.textContent = tr(all ? 'Collapse all' : 'Expand all');
    btn.style.display = state.shape === 'tree' ? '' : 'none';
  }

  function renderRanking() {
    var chart = D.$('ranking-chart');
    var table = D.$('ranking-table');
    var btn = D.$('btn-rank-table');
    if (!chart || !table) return;
    chart.hidden = state.rankTable;
    table.hidden = !state.rankTable;
    if (btn) btn.textContent = tr(state.rankTable ? 'Chart view' : 'Table view');
    var reset = D.$('btn-rank-zoom-reset');
    if (reset) reset.textContent = Math.round(state.rankZoom * 100) + '%';
    var subtitle = D.$('ranking-subtitle');
    if (subtitle) subtitle.textContent = (state.top === 'all' ? 'All objects' : 'Top ' + state.top) + ' · ' + (METRICS[state.metric] || state.metric) + ' · stack shows memory categories';
    EMV.charts.renderRanking({
      modules: state.modules,
      top: state.top,
      metric: state.metric,
      metricLabel: METRICS[state.metric] || state.metric,
      rankZoom: state.rankZoom,
      pattern: state.pattern === 'none' ? '' : state.pattern,
      onOpen: function (module) { openNode(module); },
      onRankZoom: function (zoom) {
        state.rankZoom = zoom;
        if (reset) reset.textContent = Math.round(zoom * 100) + '%';
        renderRanking();
      }
    });
    if (state.rankTable) {
      EMV.charts.renderRankingTable({
        modules: state.modules,
        top: state.top,
        onOpen: function (module) { openNode(module); }
      });
    }
  }

  function renderLine() {
    var subtitle = D.$('line-subtitle');
    if (subtitle) {
      subtitle.textContent = tr(state.lineMode === 'pareto' ? 'Cumulative ROM% and RAM% on one percent axis' :
        state.lineMode === 'ranking' ? 'Module size ranking on one bytes axis' :
          'ROM and RAM across builds on one bytes axis');
    }
    EMV.charts.renderLine({
      activeAnalysis: state.activeAnalysis,
      modules: state.modules,
      metric: state.metric,
      metricLabel: METRICS[state.metric] || state.metric,
      lineMode: state.lineMode,
      top: state.top,
      trendBuilds: state.trendBuilds
    });
  }

  function renderTable() {
    var tabs = document.querySelectorAll('#table-tabs .tab-btn');
    tabs.forEach(function (tab) {
      var active = tab.getAttribute('data-table') === state.activeTable;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    EMV.table.render({
      activeTable: state.activeTable,
      activeAnalysis: state.activeAnalysis,
      modules: state.modules,
      symbols: state.symbols,
      sections: state.sections,
      removed: state.removed,
      removedTotal: state.removedTotal,
      diffRows: state.diffRows,
      diffByName: state.diffByName,
      tableSort: state.tableSort,
      workspaceCompare: state.workspaceCompare,
      workspaceMode: state.workspaceMode,
      onSort: function () {},
      onExitWorkspace: function () {
        state.workspaceMode = false;
        renderTable();
      },
      onOpen: function (row) { openNode(row); }
    });
  }

  function renderControls() {
    var docSelect = D.$('doc-select');
    if (docSelect) {
      D.clear(docSelect);
      state.docs.forEach(function (doc) {
        var option = D.create('option', '', doc.name + (doc.demo ? tr(' · demo') : ''));
        option.value = doc.uri;
        docSelect.appendChild(option);
      });
      docSelect.value = state.activeUri;
    }
    document.querySelectorAll('#shape-modes .seg-btn').forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-shape') === state.shape);
    });
    document.querySelectorAll('#layout-modes .seg-btn').forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-layout') === state.layout);
    });
    var group = D.$('group-select'); if (group) group.value = state.group;
    var sort = D.$('sort-select'); if (sort) sort.value = state.sort;
    var metric = D.$('metric-select'); if (metric) metric.value = state.metric;
    var top = D.$('top-select'); if (top) top.value = state.top;
    var line = D.$('line-mode'); if (line) line.value = state.lineMode;
    updateFlashSelects();
    var themeButton = D.$('btn-theme');
    if (themeButton) themeButton.title = tr('Theme: {mode} (click to cycle auto / light / dark)', { mode: tr(state.theme) });
    var patternButton = D.$('btn-pattern');
    if (patternButton) {
      patternButton.title = tr('Color-vision pattern: {mode} (click to cycle off / 45° / 135°)', { mode: tr(state.pattern) });
      patternButton.textContent = state.pattern === 'none' ? '▨' : '▨ ' + state.pattern + '°';
    }
    var filterNote = D.$('filter-note');
    if (filterNote) {
      var total = state.activeAnalysis && state.activeAnalysis.modules ? state.activeAnalysis.modules.length : 0;
      filterNote.textContent = tr('{shown}/{total} objects · {group} · {metric}', { shown: state.modules.length, total: total, group: tr(GROUPS[state.group] || state.group), metric: tr(METRICS[state.metric] || state.metric) });
    }
    var clearPage = D.$('btn-page-filter-clear');
    if (clearPage) clearPage.hidden = !state.pageFilter;
    var expand = D.$('btn-expand-all');
    if (expand) expand.style.display = state.shape === 'tree' ? '' : 'none';
  }

  function updateFlashSelects() {
    var select = D.$('flash-total-select');
    if (select && state.context) {
      var values = [32, 64, 128, 192, 256, 512, 768, 1024, 2048, 4096];
      var currentKB = Math.round(state.context.flashTotal / 1024);
      if (values.indexOf(currentKB) === -1) values.push(currentKB);
      values.sort(function (a, b) { return a - b; });
      D.clear(select);
      var auto = D.create('option', '', tr('Auto') + ' · ' + currentKB + ' KB');
      auto.value = 'auto';
      select.appendChild(auto);
      values.forEach(function (kb) {
        var option = D.create('option', '', String(kb) + ' KB');
        option.value = String(kb);
        select.appendChild(option);
      });
      select.value = state.overrides.flashTotalKB ? String(state.overrides.flashTotalKB) : 'auto';
    }
    var page = D.$('page-size-select');
    if (page && state.context) {
      page.value = String(state.context.pageSize);
    }
  }

  function renderContext() {
    var host = D.$('context-strip');
    if (!host) return;
    D.clear(host);
    function chip(label, value, warn) {
      var node = D.create('span', 'context-chip' + (warn ? ' warn' : ''));
      if (label) node.appendChild(D.create('span', '', tr(label)));
      if (value !== undefined) node.appendChild(D.create('strong', '', value));
      host.appendChild(node);
      return node;
    }
    var active = activeDoc();
    if (!active) return;
    chip('Map', active.name);
    chip(active.analysis.kind.toUpperCase());
    if (state.context) {
      chip('FLASH', D.hex(state.context.flashBase, 8) + ' · ' + D.fmtBytes(state.context.flashTotal));
      chip('SRAM', D.fmtBytes(state.context.ramTotal));
      if (state.context.partitions && state.context.partitions.length) chip('Partitions', String(state.context.partitions.length));
    }
    if (state.docs.length > 1) chip('Images', String(state.docs.length));
    if (state.payload && state.payload.mode === 'demo') chip('Built-in demo', '', false);
    if (state.context && state.context.autoDetected) chip('Context', tr('auto-detected'));
    if (state.payload && state.payload.linkers && state.payload.linkers.length) chip('Linker', state.payload.linkers.length + ' scanned');
    if (state.baselineAnalysis) chip('Baseline', tr('previous build'));
    if (state.pageFilter) chip('Page filter', D.hex(state.pageFilter.start, 8) + '–' + D.hex(state.pageFilter.end, 8), false);
    if (active.analysis.warnings && active.analysis.warnings.length) {
      var warn = chip('⚠', active.analysis.warnings.length + ' warning' + (active.analysis.warnings.length > 1 ? 's' : ''), true);
      D.attachTooltip(warn, function () { return tr('Parser warnings'); }, function () {
        return active.analysis.warnings.map(function (message, index) { return { label: '#' + (index + 1), value: message }; });
      }, '');
    }
    var title = D.$('doc-title');
    if (title) title.textContent = active.name + ' · ' + D.fmtBytes(active.analysis.totals.rom || 0) + ' ROM';
    document.title = 'Embedded Map Viewer — ' + active.name;
    showError(state.fatal || (active.analysis.error ? tr('Parser error: ') + active.analysis.error : ''));
  }

  function showError(message) {
    var banner = D.$('error-banner');
    if (!banner) return;
    if (!message) {
      banner.hidden = true;
      D.clear(banner);
      return;
    }
    banner.hidden = false;
    banner.textContent = message;
  }

  function renderFooter() {
    var footer = D.$('footer-status');
    if (footer) {
      var total = state.activeAnalysis && state.activeAnalysis.modules ? state.activeAnalysis.modules.length : 0;
      footer.textContent = tr('{shown}/{total} objects · {group} · {metric}', { shown: state.modules.length, total: total, group: tr(GROUPS[state.group] || state.group), metric: tr(METRICS[state.metric] || state.metric) });
    }
    var build = D.$('footer-build');
    if (build) {
      build.textContent = 'v' + (state.payload && state.payload.version ? state.payload.version : '0.1.0') +
        ' · ' + tr(state.docs.length === 1 ? '{count} image' : '{count} images', { count: state.docs.length }) +
        (state.activeAnalysis ? ' · ' + tr('parsed {time}', { time: nowTime(state.activeAnalysis.parsedAt) }) : '');
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Navigation / actions                                                   */
  /* ---------------------------------------------------------------------- */

  function openNode(node) {
    if (!node) return;
    if (node.kind === 'group' || node.kind === 'root') return;
    var module = node.module || (node.name && node.rom !== undefined ? node : null);
    var section = node.section || null;
    var file = (section && section.sourceFile) || (module && module.sourcePath) || node.sourcePath || '';
    var object = module ? module.name : '';
    var symbol = node.symbol || (node.kind === 'symbol' ? node.name : '');
    var kind = section && /zi|rw|data|bss/i.test((section.kind || '') + ' ' + (section.attr || '')) ? 'data' : 'code';
    if (node.removed) { file = module ? module.sourcePath : ''; }
    if (!file && !object) {
      toast('No source association is available for this selection.');
      return;
    }
    if (!hasHost) {
      toast('Built-in demo: source paths are illustrative and do not exist on disk.');
      return;
    }
    vscode.postMessage({
      type: 'openSource',
      file: file,
      object: object,
      name: node.name,
      symbol: symbol,
      kind: kind,
      line: 0,
      mapUri: state.activeUri
    });
  }

  function onPageClick(page) {
    if (!page) return;
    var target = null;
    state.docs.some(function (doc) {
      var hit = (doc.analysis.sections || []).some(function (section) {
        var address = section.loadAddress;
        if (!Number.isFinite(address)) address = section.execAddress;
        return Number.isFinite(address) && address < page.end && address + section.size > page.start;
      });
      if (hit) target = doc;
      return hit;
    });
    if (target && target.uri !== state.activeUri) {
      setActiveDoc(target.uri, { preservePage: true });
    }
    state.pageFilter = { start: page.start, end: page.end, label: 'Flash page #' + page.index };
    renderAll();
  }

  function onSegmentClick(segment) {
    if (!segment) return;
    var target = null;
    if (segment.doc && segment.doc !== 'partition') {
      target = state.docs.find(function (doc) { return doc.name === segment.doc; }) || null;
    }
    if (target && target.uri !== state.activeUri) setActiveDoc(target.uri, { preservePage: true });
    state.pageFilter = { start: segment.start, end: segment.end, label: segment.label };
    renderAll();
  }

  function setActiveDoc(uri, options) {
    options = options || {};
    var doc = state.docs.find(function (candidate) { return candidate.uri === uri; });
    if (!doc) return;
    state.activeUri = doc.uri;
    state.activeAnalysis = doc.analysis;
    state.baselineAnalysis = state.baselines.get(uri) || null;
    computeDiff(state.baselineAnalysis, state.activeAnalysis);
    state.pathIds = [];
    state.pageFilter = options.preservePage ? state.pageFilter : null;
    state._expandDoc = '';
    state.workspaceMode = false;
    applyContext();
    prepareTrend();
    renderAll();
  }

  function toast(message) {
    var node = document.querySelector('.emv-toast');
    if (!node) {
      node = D.create('div', 'emv-toast');
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { node.classList.remove('visible'); }, 2600);
  }

  function downloadCsv(name, content) {
    var blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = String(name || 'embedded-map.csv').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  function exportCsv() {
    var csv = EMV.table.buildCsv(state);
    if (!csv || !csv.content) {
      toast('There is no table data to export.');
      return;
    }
    if (hasHost) {
      vscode.postMessage({
        type: 'saveCsv',
        content: csv.content,
        name: csv.name,
        mapUri: state.activeUri
      });
    } else {
      downloadCsv(csv.name, csv.content);
      toast('CSV downloaded (UTF-8 BOM).');
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Payload handling                                                       */
  /* ---------------------------------------------------------------------- */

  function applyPayload(payload, reason) {
    if (!payload || !Array.isArray(payload.documents) || !payload.documents.length) {
      showFatal('The extension sent no map documents.');
      return;
    }
    var oldActive = state.activeAnalysis;
    var oldUri = state.activeUri;
    var same = oldUri && payload.activeUri && oldUri === payload.activeUri;
    if (same && oldActive && (reason === 'save' || reason === 'manual')) {
      state.baselines.set(oldUri, oldActive);
      pushHistory(oldUri, oldActive);
    }

    state.payload = payload;
    state.settings = Object.assign({}, payload.settings || {});
    state.fatal = '';
    if (!same) {
      state.overrides = { flashTotalKB: null, pageSize: null };
      state.pageFilter = null;
      state.pathIds = [];
      state.expanded = new Set();
      state._expandDoc = '';
      state.workspaceMode = false;
    }
    state.docs = payload.documents.map(function (doc) {
      var analysis = parseDocument(doc);
      var copy = Object.assign({}, doc, { analysis: analysis });
      prepareAnalysis(copy);
      return copy;
    }).filter(function (doc) { return !!doc.analysis; });
    if (!state.docs.length) {
      showFatal('No document could be parsed.');
      return;
    }
    var active = state.docs.find(function (doc) { return doc.uri === payload.activeUri; }) || state.docs[0];
    state.activeUri = active.uri;
    state.activeAnalysis = active.analysis;
    state.baselineAnalysis = state.baselines.get(active.uri) || null;
    computeDiff(state.baselineAnalysis, state.activeAnalysis);
    if (payload.workspaceCompare && payload.workspaceCompare.length) {
      state.workspaceCompare = payload.workspaceCompare;
      state.workspaceMode = true;
      state.activeTable = 'diff';
    } else if (!same) {
      state.workspaceCompare = null;
      state.workspaceMode = false;
    }
    state._expandDoc = '';
    applyContext();
    prepareTrend();
    renderAll();
    hideLoading();
  }

  function localDemoPayload() {
    var app = EMV.getSampleMap();
    var boot = EMV.getSampleBootloaderMap();
    return {
      mode: 'demo',
      activeUri: 'demo:application',
      documents: [
        { uri: 'demo:application', name: 'Application.map', text: app.text, demo: true, encoding: 'utf-8', kind: 'armcc' },
        { uri: 'demo:bootloader', name: 'Bootloader.map', text: boot.text, demo: true, encoding: 'utf-8', kind: 'armcc' }
      ],
      settings: EMV.getSampleSettings(),
      linkers: [],
      demoBuilds: EMV.parseBuildLog(EMV.getSampleBuildLog()).builds,
      theme: 'auto',
      version: '0.1.0',
      reason: 'demo',
      workspaceCompare: null
    };
  }

  function hideLoading() {
    var loading = D.$('loading');
    if (loading) loading.classList.add('hidden');
  }

  function showFatal(message) {
    state.fatal = String(message || 'Unknown error');
    hideLoading();
    showError(state.fatal);
    var footer = D.$('footer-status');
    if (footer) footer.textContent = tr('Analysis failed.');
  }

  function onHostMessage(event) {
    var message = event.data;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'init') {
      applyPayload(message.payload, message.payload && message.payload.reason);
      return;
    }
    if (message.type === 'fatal') {
      showFatal(message.message || 'The extension host reported an error.');
      return;
    }
    if (message.type === 'workspaceCompare') {
      state.workspaceCompare = message.payload || [];
      state.workspaceMode = true;
      state.activeTable = 'diff';
      renderTable();
      renderControls();
      toast('Workspace comparison ready: ' + state.workspaceCompare.length + ' maps.');
      return;
    }
    if (message.type === 'theme') {
      /* CSS variables follow VS Code automatically in auto mode. */
      return;
    }
    if (message.type === 'hostReady') {
      if (!state.payload) {
        var text = D.$('loading-text');
        if (text) text.textContent = 'Waiting for the analysis payload…';
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* UI bindings                                                            */
  /* ---------------------------------------------------------------------- */

  function setTheme(theme) {
    state.theme = theme;
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    persist();
    renderControls();
  }

  function cycleTheme() {
    setTheme(state.theme === 'auto' ? 'light' : state.theme === 'light' ? 'dark' : 'auto');
  }

  function setPattern(pattern) {
    state.pattern = pattern;
    if (pattern === 'none') document.body.removeAttribute('data-pattern');
    else document.body.setAttribute('data-pattern', pattern);
    persist();
    renderControls();
    if (state.root) renderHierarchy();
    renderRanking();
  }

  function cyclePattern() {
    setPattern(state.pattern === 'none' ? '45' : state.pattern === '45' ? '135' : 'none');
  }

  function setLayout(layout) {
    state.layout = layout;
    document.body.setAttribute('data-layout', layout);
    persist();
    renderControls();
  }

  function persist() {
    if (!hasHost) return;
    try {
      vscode.setState({
        language: state.language,
        layout: state.layout,
        shape: state.shape,
        group: state.group,
        sort: state.sort,
        metric: state.metric,
        top: state.top,
        theme: state.theme,
        pattern: state.pattern,
        activeTable: state.activeTable,
        lineMode: state.lineMode,
        rankZoom: state.rankZoom,
        tableSort: state.tableSort
      });
    } catch (error) {
      /* state persistence is optional */
    }
  }

  function bind() {
    var language = D.$('language-select');
    if (language) {
      language.value = state.language;
      language.addEventListener('change', function () {
        state.language = language.value;
        L.setLanguage(state.language, hostLocale, document);
        persist();
        if (state.context) renderAll();
        else renderControls();
      });
    }
    document.querySelectorAll('#panel-nav [data-panel]').forEach(function (button) {
      button.addEventListener('click', function () {
        var panel = D.$(button.getAttribute('data-panel'));
        if (!panel) return;
        panel.focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start', inline: 'nearest' });
      });
    });
    document.querySelectorAll('#layout-modes .seg-btn').forEach(function (button) {
      button.addEventListener('click', function () { setLayout(button.getAttribute('data-layout')); });
    });
    document.querySelectorAll('#shape-modes .seg-btn').forEach(function (button) {
      button.addEventListener('click', function () {
        state.shape = button.getAttribute('data-shape');
        state.pathIds = [];
        persist();
        renderHierarchy();
        renderControls();
      });
    });
    var group = D.$('group-select');
    if (group) group.addEventListener('change', function () {
      state.group = group.value;
      state.pathIds = [];
      state._expandDoc = '';
      persist();
      renderAll();
    });
    var sort = D.$('sort-select');
    if (sort) sort.addEventListener('change', function () { state.sort = sort.value; persist(); renderAll(); });
    var metric = D.$('metric-select');
    if (metric) metric.addEventListener('change', function () {
      state.metric = metric.value;
      state.pathIds = [];
      persist();
      renderAll();
    });
    var top = D.$('top-select');
    if (top) top.addEventListener('change', function () { state.top = top.value; persist(); renderAll(); });
    var doc = D.$('doc-select');
    if (doc) doc.addEventListener('change', function () {
      if (doc.value === state.activeUri) return;
      setActiveDoc(doc.value);
      persist();
    });
    var search = D.$('search-input');
    if (search) {
      var runSearch = D.debounce(function () {
        state.search = search.value;
        renderAll();
      }, 140);
      search.addEventListener('input', runSearch);
      search.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
          search.value = '';
          state.search = '';
          renderAll();
          search.blur();
        }
      });
    }
    var clear = D.$('btn-clear-search');
    if (clear) clear.addEventListener('click', function () {
      if (search) search.value = '';
      state.search = '';
      renderAll();
      if (search) search.focus();
    });
    var theme = D.$('btn-theme');
    if (theme) theme.addEventListener('click', cycleTheme);
    var pattern = D.$('btn-pattern');
    if (pattern) pattern.addEventListener('click', cyclePattern);
    var refresh = D.$('btn-refresh');
    if (refresh) refresh.addEventListener('click', function () {
      if (state.payload && state.payload.mode === 'demo') applyPayload(localDemoPayload(), 'demo');
      else if (hasHost) vscode.postMessage({ type: 'refresh' });
    });
    var text = D.$('btn-text');
    if (text) text.addEventListener('click', function () {
      if (!hasHost) { toast('The demo has no original text file in this browser preview.'); return; }
      vscode.postMessage({ type: 'viewText' });
    });
    var settings = D.$('btn-settings');
    if (settings) settings.addEventListener('click', function () {
      if (!hasHost) { toast('Open VS Code settings to change chip context.'); return; }
      vscode.postMessage({ type: 'openSettings' });
    });
    var exportButton = D.$('btn-export');
    if (exportButton) exportButton.addEventListener('click', exportCsv);
    var exportTable = D.$('btn-export-table');
    if (exportTable) exportTable.addEventListener('click', exportCsv);
    var flashTotal = D.$('flash-total-select');
    if (flashTotal) flashTotal.addEventListener('change', function () {
      if (flashTotal.value === 'auto') state.overrides.flashTotalKB = null;
      else state.overrides.flashTotalKB = Number(flashTotal.value) || null;
      state.pageFilter = null;
      applyContext();
      renderAll();
    });
    var pageSize = D.$('page-size-select');
    if (pageSize) pageSize.addEventListener('change', function () {
      state.overrides.pageSize = Number(pageSize.value) || null;
      state.pageFilter = null;
      applyContext();
      renderAll();
    });
    var pageClear = D.$('btn-page-filter-clear');
    if (pageClear) pageClear.addEventListener('click', function () {
      state.pageFilter = null;
      renderAll();
    });
    var up = D.$('btn-hierarchy-up');
    if (up) up.addEventListener('click', function () {
      state.pathIds = state.pathIds.slice(0, -1);
      renderHierarchy();
    });
    var reset = D.$('btn-hierarchy-reset');
    if (reset) reset.addEventListener('click', function () {
      state.pathIds = [];
      renderHierarchy();
    });
    var expand = D.$('btn-expand-all');
    if (expand) expand.addEventListener('click', function () {
      var ids = allTreeNodeIds();
      var all = ids.length > 0 && ids.every(function (id) { return state.expanded.has(id); });
      state.expanded = all ? new Set() : new Set(ids);
      renderHierarchy();
    });
    var rankOut = D.$('btn-rank-zoom-out');
    if (rankOut) rankOut.addEventListener('click', function () {
      state.rankZoom = D.clamp(state.rankZoom / 1.25, 1, 5);
      renderRanking();
    });
    var rankIn = D.$('btn-rank-zoom-in');
    if (rankIn) rankIn.addEventListener('click', function () {
      state.rankZoom = D.clamp(state.rankZoom * 1.25, 1, 5);
      renderRanking();
    });
    var rankReset = D.$('btn-rank-zoom-reset');
    if (rankReset) rankReset.addEventListener('click', function () {
      state.rankZoom = 1;
      renderRanking();
    });
    var rankTable = D.$('btn-rank-table');
    if (rankTable) rankTable.addEventListener('click', function () {
      state.rankTable = !state.rankTable;
      renderRanking();
    });
    var lineMode = D.$('line-mode');
    if (lineMode) lineMode.addEventListener('change', function () {
      state.lineMode = lineMode.value;
      persist();
      renderLine();
    });
    var lineReset = D.$('btn-line-reset');
    if (lineReset) lineReset.addEventListener('click', function () { renderLine(); });
    document.querySelectorAll('#table-tabs .tab-btn').forEach(function (button) {
      button.addEventListener('click', function () {
        state.activeTable = button.getAttribute('data-table');
        persist();
        renderTable();
      });
    });
    document.addEventListener('keydown', function (event) {
      var target = event.target;
      var editing = target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (event.key === '/' && !editing) {
        event.preventDefault();
        if (search) search.focus();
      } else if (event.key === 'Escape' && !editing && (state.search || state.pageFilter)) {
        state.search = '';
        state.pageFilter = null;
        if (search) search.value = '';
        renderAll();
      }
    });
    window.addEventListener('resize', D.debounce(function () {
      if (state.payload) {
        var memoryState = flashState();
        if (state.flashModel) EMV.flashMap.renderFlash(memoryState);
        if (state.flashModel) EMV.flashMap.renderPageGrid(memoryState, state.flashModel);
        renderRanking();
        renderLine();
      }
    }, 180));
    window.addEventListener('message', onHostMessage);
  }

  function restoreUi() {
    if (state.theme !== 'auto' && state.theme !== 'light' && state.theme !== 'dark') state.theme = 'auto';
    if (['integrated', 'space', 'compact'].indexOf(state.layout) === -1) state.layout = 'integrated';
    if (['treemap', 'icicle', 'tree'].indexOf(state.shape) === -1) state.shape = 'treemap';
    if (['logical', 'source', 'region', 'flat'].indexOf(state.group) === -1) state.group = 'logical';
    if (['metric-desc', 'metric-asc', 'rom-desc', 'ram-desc', 'address-asc', 'name-asc', 'sections-desc', 'removed-desc', 'delta-desc'].indexOf(state.sort) === -1) state.sort = 'metric-desc';
    if (['footprint', 'rom', 'ram', 'flash', 'removed'].indexOf(state.metric) === -1) state.metric = 'footprint';
    if (['15', '25', '50', 'all'].indexOf(state.top) === -1) state.top = '25';
    if (['modules', 'symbols', 'sections', 'removed', 'diff'].indexOf(state.activeTable) === -1) state.activeTable = 'modules';
    if (['pareto', 'ranking', 'trend'].indexOf(state.lineMode) === -1) state.lineMode = 'pareto';
    if (['none', '45', '135'].indexOf(state.pattern) === -1) state.pattern = 'none';
    if (state.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', state.theme);
    document.body.setAttribute('data-layout', state.layout);
    if (state.pattern === 'none') document.body.removeAttribute('data-pattern');
    else document.body.setAttribute('data-pattern', state.pattern);
  }

  function init() {
    L.setLanguage(state.language, hostLocale, document);
    restoreUi();
    bind();
    renderControls();
    if (hasHost) {
      vscode.postMessage({ type: 'ready' });
    } else {
      setTimeout(function () {
        if (!state.payload) applyPayload(localDemoPayload(), 'demo');
      }, 30);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
