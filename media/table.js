/*
 * Five sortable detail tables and UTF-8 BOM CSV generation.
 * Header labels and all cell values use textContent.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});
  var D = null;
  function tr(key, params) { return EMV.i18n ? EMV.i18n.t(key, params) : key; }
  function dom() {
    if (!D) D = EMV.dom;
    return D;
  }

  var NUMERIC = {
    code: true, ro: true, rw: true, zi: true, rom: true, ram: true, size: true,
    sections: true, removed: true, delta: true, baseline: true, current: true,
    bytes: true, share: true, cumulative: true, foot: true, ramfunc: true, deltaRom: true
  };

  function moduleGroup(module) {
    return module.groupLabel || module.group || '';
  }

  function diffFor(module, state) {
    if (!state.diffByName) return null;
    return state.diffByName[module.name] || null;
  }

  var DEFS = {
    modules: {
      label: 'Modules',
      defaultSort: 'rom',
      defaultDir: 'desc',
      columns: [
        { key: 'name', label: 'Module', kind: 'module', cls: 'name-cell mono' },
        { key: 'group', label: 'Group', get: moduleGroup, cls: 'muted' },
        { key: 'code', label: 'Code', num: true, get: function (m) { return m.code || 0; } },
        { key: 'ro', label: 'RO', num: true, get: function (m) { return m.ro || 0; } },
        { key: 'rw', label: 'RW', num: true, get: function (m) { return m.rw || 0; } },
        { key: 'zi', label: 'ZI', num: true, get: function (m) { return m.zi || 0; } },
        { key: 'rom', label: 'ROM', num: true, get: function (m) { return m.rom || 0; } },
        { key: 'ram', label: 'RAM', num: true, get: function (m) { return m.ram || 0; } },
        { key: 'address', label: 'Address', get: function (m) { return Number.isFinite(m.address) ? dom().hex(m.address, 8) : '—'; }, cls: 'mono' },
        { key: 'sections', label: 'Secs', num: true, get: function (m) { return m.sectionCount || (m.sections ? m.sections.length : 0); } },
        { key: 'removed', label: 'Removed', num: true, get: function (m) { return m.removed || 0; } },
        { key: 'delta', label: 'Δ baseline', num: true, get: function (m, state) { var d = diffFor(m, state); return d ? d.delta : null; } }
      ]
    },
    symbols: {
      label: 'Functions & symbols',
      defaultSort: 'size',
      defaultDir: 'desc',
      columns: [
        { key: 'name', label: 'Symbol', kind: 'symbol', cls: 'name-cell mono' },
        { key: 'type', label: 'Type', cls: 'muted' },
        { key: 'scope', label: 'Scope', cls: 'muted' },
        { key: 'size', label: 'Size', num: true, get: function (s) { return s.size || 0; } },
        { key: 'address', label: 'Address', get: function (s) { return Number.isFinite(s.address) ? dom().hex(s.address, 8) : '—'; }, cls: 'mono' },
        { key: 'object', label: 'Object', cls: 'mono' },
        { key: 'section', label: 'Section', cls: 'mono' },
        { key: 'source', label: 'Source', kind: 'source', cls: 'source-cell' }
      ]
    },
    sections: {
      label: 'Sections & regions',
      defaultSort: 'size',
      defaultDir: 'desc',
      columns: [
        { key: 'name', label: 'Section', kind: 'section', cls: 'name-cell mono' },
        { key: 'object', label: 'Object', kind: 'object', cls: 'mono source-cell' },
        { key: 'region', label: 'Region', cls: 'mono' },
        { key: 'execAddress', label: 'Exec', get: function (s) { return dom().hex(s.execAddress); }, cls: 'mono' },
        { key: 'loadAddress', label: 'Load', get: function (s) { return dom().hex(s.loadAddress); }, cls: 'mono' },
        { key: 'size', label: 'Size', num: true, get: function (s) { return s.size || 0; } },
        { key: 'type', label: 'Type', cls: 'muted' },
        { key: 'attr', label: 'Attr', cls: 'muted' },
        { key: 'ramfunc', label: 'ramfunc', get: function (s) { return s.ramfunc ? 'yes' : ''; } },
        { key: 'reserved', label: 'Reserved', get: function (s) { return s.reserved ? 'neutral' : ''; } }
      ]
    },
    removed: {
      label: 'Removed unused sections',
      defaultSort: 'bytes',
      defaultDir: 'desc',
      columns: [
        { key: 'object', label: 'Object', cls: 'name-cell mono' },
        { key: 'section', label: 'Removed section', cls: 'mono' },
        { key: 'bytes', label: 'Bytes', num: true, get: function (r) { return r.bytes || 0; } },
        { key: 'share', label: 'Share', num: true, get: function (r, state) { return state.removedTotal ? (r.bytes || 0) / state.removedTotal * 100 : 0; } },
        { key: 'objectTotal', label: 'Object total', num: true, get: function (r) { return r.objectTotal || r.bytes || 0; } },
        { key: 'cumulative', label: 'Cumulative', num: true, get: function (r) { return r.cumulative || 0; } }
      ]
    },
    diff: {
      label: 'Diff',
      defaultSort: 'delta',
      defaultDir: 'desc',
      columns: [
        { key: 'name', label: 'Module', kind: 'diff', cls: 'name-cell mono' },
        { key: 'baseline', label: 'Baseline', num: true, get: function (d) { return d.baseline || 0; } },
        { key: 'current', label: 'Current', num: true, get: function (d) { return d.current || 0; } },
        { key: 'delta', label: 'Δ bytes', num: true, get: function (d) { return d.delta || 0; } },
        { key: 'percent', label: 'Δ %', num: true, get: function (d) { return d.percent || 0; } },
        { key: 'status', label: 'Status', get: function (d) { return d.status || ''; } }
      ]
    },
    workspace: {
      label: 'Workspace maps',
      defaultSort: 'rom',
      defaultDir: 'desc',
      columns: [
        { key: 'name', label: 'Map', cls: 'name-cell mono' },
        { key: 'rom', label: 'ROM', num: true, get: function (s) { return s.totals.rom || 0; } },
        { key: 'ram', label: 'RAM', num: true, get: function (s) { return s.totals.ram || 0; } },
        { key: 'code', label: 'Code', num: true, get: function (s) { return s.totals.code || 0; } },
        { key: 'ro', label: 'RO', num: true, get: function (s) { return s.totals.ro || 0; } },
        { key: 'rw', label: 'RW', num: true, get: function (s) { return s.totals.rw || 0; } },
        { key: 'zi', label: 'ZI', num: true, get: function (s) { return s.totals.zi || 0; } },
        { key: 'modules', label: 'Modules', num: true, get: function (s) { return s.moduleCount || 0; } },
        { key: 'removed', label: 'Removed', num: true, get: function (s) { return s.removedTotal || 0; } },
        { key: 'deltaRom', label: 'Δ ROM', num: true, get: function (s) { return s._deltaRom; } }
      ]
    }
  };

  function sortState(state, table) {
    if (!state.tableSort) state.tableSort = {};
    if (!state.tableSort[table]) {
      state.tableSort[table] = { key: DEFS[table].defaultSort || 'name', dir: DEFS[table].defaultDir || 'asc' };
    }
    return state.tableSort[table];
  }

  function rawValue(row, column, state) {
    if (column.get) return column.get(row, state);
    return row[column.key];
  }

  function visibleValue(row, column, table, state) {
    if (table === 'modules') {
      if (column.key === 'delta') {
        var d = diffFor(row, state);
        if (!d) return '—';
        return dom().fmtDelta(d.delta);
      }
      if (column.key === 'removed') return row.removed ? dom().fmtBytes(row.removed) : '—';
    }
    if (table === 'symbols') {
      if (column.key === 'source') return row.sourceFile || row.source || '—';
      if (column.key === 'size') return dom().fmtBytes(row.size);
      if (column.key === 'scope') return row.scope || '—';
    }
    if (table === 'sections') {
      if (column.key === 'size') return dom().fmtBytes(row.size);
      if (column.key === 'ramfunc') return row.ramfunc ? 'yes' : '—';
      if (column.key === 'reserved') return row.reserved ? '预留空槽 / 固定保留' : '—';
      if (column.key === 'source') return row.sourceFile || '—';
    }
    if (table === 'removed') {
      if (column.key === 'bytes' || column.key === 'objectTotal' || column.key === 'cumulative') return dom().fmtBytes(row[column.key] || 0);
      if (column.key === 'share') {
        var pct = state.removedTotal ? (row.bytes || 0) / state.removedTotal * 100 : 0;
        return dom().fmtPct(pct, 1);
      }
    }
    if (table === 'diff') {
      if (column.key === 'baseline' || column.key === 'current') return dom().fmtBytes(row[column.key] || 0);
      if (column.key === 'delta') return dom().fmtDelta(row.delta);
      if (column.key === 'percent') return dom().fmtPct(row.percent, 1);
    }
    if (table === 'workspace') {
      if (column.key === 'rom' || column.key === 'ram' || column.key === 'code' || column.key === 'ro' || column.key === 'rw' || column.key === 'zi') {
        return dom().fmtBytes(row.totals[column.key] || 0);
      }
      if (column.key === 'removed') return dom().fmtBytes(row.removedTotal || 0);
      if (column.key === 'modules') return String(row.moduleCount || 0);
      if (column.key === 'deltaRom') return dom().fmtDelta(row._deltaRom || 0);
    }
    var value = rawValue(row, column, state);
    if (column.num) return dom().fmtBytes(value);
    return value === undefined || value === null ? '—' : String(value);
  }

  function compare(a, b, column, state) {
    var av = rawValue(a, column, state);
    var bv = rawValue(b, column, state);
    if (column.num || NUMERIC[column.key]) {
      return (Number(av) || 0) - (Number(bv) || 0);
    }
    return String(av === undefined || av === null ? '' : av).localeCompare(String(bv === undefined || bv === null ? '' : bv));
  }

  function prepareRows(state, table) {
    if (table === 'workspace') {
      var summaries = (state.workspaceCompare || []).slice();
      summaries.forEach(function (s, index) {
        var prev = index > 0 ? summaries[index - 1].totals.rom || 0 : 0;
        s._deltaRom = (s.totals.rom || 0) - prev;
      });
      return summaries;
    }
    if (table === 'diff') return (state.diffRows || []).slice();
    if (table === 'modules') return (state.modules || []).slice();
    if (table === 'symbols') return (state.symbols || []).slice();
    if (table === 'sections') return (state.sections || []).slice();
    if (table === 'removed') {
      var removed = (state.removed || []).slice();
      var cumulative = 0;
      removed.forEach(function (row) {
        cumulative += row.bytes || 0;
        row.cumulative = cumulative;
        var total = 0;
        for (var i = 0; i < removed.length; i += 1) {
          if (removed[i].object === row.object) total += removed[i].bytes || 0;
        }
        row.objectTotal = total;
      });
      return removed;
    }
    return [];
  }

  function openRow(row, table, state) {
    if (!state.onOpen) return;
    if (table === 'modules' || table === 'diff') {
      state.onOpen(row);
      return;
    }
    if (table === 'symbols') {
      state.onOpen({
        object: row.object,
        name: row.name,
        symbol: row.name,
        file: row.sourceFile || '',
        kind: /data/i.test(row.type) ? 'data' : 'code',
        address: row.address,
        section: row.section
      });
      return;
    }
    if (table === 'sections') {
      state.onOpen({
        object: row.object,
        name: row.object,
        file: row.sourceFile || '',
        kind: /zi|data|rw/i.test(row.attr) ? 'data' : 'code',
        address: row.execAddress,
        section: row.name
      });
    }
  }

  function renderTable(state) {
    var host = dom().$('table-view');
    if (!host) return;
    dom().clear(host);
    var table = state.activeTable || 'modules';
    if (table === 'diff' && state.workspaceCompare && state.workspaceMode) table = 'workspace';
    var def = DEFS[table];
    var rows = prepareRows(state, table);
    var sort = sortState(state, table);
    rows.sort(function (a, b) {
      var column = def.columns.find(function (c) { return c.key === sort.key; }) || def.columns[0];
      var result = compare(a, b, column, state);
      return sort.dir === 'asc' ? result : -result;
    });

    var countLabel = dom().$('table-count');
    if (countLabel) countLabel.textContent = tr('{count} rows', { count: rows.length.toLocaleString('en-US') });
    var subtitle = dom().$('table-subtitle');
    if (subtitle) {
      if (table === 'workspace') subtitle.textContent = 'Workspace .map summaries, Δ ROM against the previous row';
      else if (table === 'diff') subtitle.textContent = 'Current analysis against the previous saved build (or an empty baseline)';
      else subtitle.textContent = 'Click a column header to sort · click a module or source cell to navigate';
    }
    if (state.workspaceCompare && state.workspaceMode) {
      var note = dom().create('div', 'workspace-note');
      note.appendChild(dom().create('span', '', 'Workspace comparison: ' + state.workspaceCompare.length + ' maps.'));
      if (state.onExitWorkspace) {
        var btn = dom().create('button', 'text-btn subtle', 'Return to build diff');
        btn.type = 'button';
        btn.addEventListener('click', state.onExitWorkspace);
        note.appendChild(btn);
      }
      host.appendChild(note);
    }
    if (table === 'diff' && !rows.length) {
      host.appendChild(dom().create('div', 'empty-hint', 'No baseline yet. Recompile and save the map; the previous analysis is kept automatically as a baseline snapshot.'));
      return;
    }
    if (!rows.length) {
      host.appendChild(dom().create('div', 'empty-hint', tr('No rows match the current search or page filter.')));
      return;
    }
    var tableNode = dom().create('table', 'data-table');
    var thead = dom().create('thead');
    var headRow = dom().create('tr');
    def.columns.forEach(function (column) {
      var th = dom().create('th', (column.num ? 'num' : '') + (sort.key === column.key ? ' sortable-' + sort.dir : ''));
      th.textContent = tr(column.label);
      th.setAttribute('scope', 'col');
      th.addEventListener('click', function () {
        if (sort.key === column.key) sort.dir = sort.dir === 'asc' ? 'desc' : 'asc';
        else { sort.key = column.key; sort.dir = column.num ? 'desc' : 'asc'; }
        renderTable(state);
      });
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    tableNode.appendChild(thead);
    var tbody = dom().create('tbody');
    rows.forEach(function (row) {
      var tr = dom().create('tr');
      def.columns.forEach(function (column) {
        var value = visibleValue(row, column, table, state);
        var td = dom().create('td', (column.cls || '') + (column.num ? ' num' : ''), value);
        if (column.kind === 'module' || column.kind === 'diff') {
          td.classList.add('source-cell');
          td.addEventListener('click', function () { openRow(row, table, state); });
        } else if (column.kind === 'symbol' || column.kind === 'section') {
          td.addEventListener('click', function () { openRow(row, table, state); });
        } else if (column.kind === 'source' || column.kind === 'object') {
          if (value && value !== '—') {
            td.addEventListener('click', function () { openRow(row, table, state); });
          }
        }
        tr.appendChild(td);
      });
      tr.addEventListener('mousemove', function (event) {
        if (table === 'modules') {
          dom().showTip(event, row.name, [
            { label: 'ROM', value: dom().fmtBytes(row.rom || 0) },
            { label: 'RAM', value: dom().fmtBytes(row.ram || 0) },
            { label: 'Address', value: Number.isFinite(row.address) ? dom().hex(row.address, 8) : '—' },
            { label: 'Source', value: row.sourcePath || '—' },
            { label: 'Removed', value: dom().fmtBytes(row.removed || 0) }
          ], 'Click the module name to open source');
        } else if (table === 'symbols') {
          dom().showTip(event, row.name, [
            { label: 'Type', value: row.type || '—' },
            { label: 'Address', value: dom().hex(row.address || 0) },
            { label: 'Size', value: dom().fmtBytes(row.size || 0) },
            { label: 'Object', value: row.object || '—' },
            { label: 'Source', value: row.sourceFile || '—' }
          ], 'Click to open source');
        } else if (table === 'sections') {
          dom().showTip(event, row.name, [
            { label: 'Object', value: row.object || '—' },
            { label: 'Region', value: row.region || '—' },
            { label: 'Exec', value: dom().hex(row.execAddress || 0) },
            { label: 'Load', value: dom().hex(row.loadAddress || 0) },
            { label: 'Size', value: dom().fmtBytes(row.size || 0) },
            { label: 'ramfunc', value: row.ramfunc ? 'yes' : 'no' }
          ], row.reserved ? 'Fixed reservation — neutral status' : '');
        }
      });
      tr.addEventListener('mouseleave', function () { dom().hideTip(); });
      tbody.appendChild(tr);
    });
    tableNode.appendChild(tbody);
    host.appendChild(tableNode);
  }

  function buildCsv(state) {
    var table = state.activeTable || 'modules';
    if (table === 'diff' && state.workspaceCompare && state.workspaceMode) table = 'workspace';
    var def = DEFS[table];
    var rows = prepareRows(state, table);
    var sort = sortState(state, table);
    rows.sort(function (a, b) {
      var column = def.columns.find(function (c) { return c.key === sort.key; }) || def.columns[0];
      var result = compare(a, b, column, state);
      return sort.dir === 'asc' ? result : -result;
    });
    var lines = [];
    lines.push(def.columns.map(function (c) { return EMV.sanitizeCsvCell(c.label); }).join(','));
    rows.forEach(function (row) {
      var cells = def.columns.map(function (column) {
        var value = rawValue(row, column, state);
        if (value === undefined || value === null) value = '';
        if (column.key === 'address' || column.key === 'execAddress' || column.key === 'loadAddress') value = dom().hex(value);
        return EMV.sanitizeCsvCell(value);
      });
      lines.push(cells.join(','));
    });
    return {
      name: 'embedded-map-' + table + '.csv',
      content: lines.join('\r\n')
    };
  }

  EMV.table = {
    render: renderTable,
    buildCsv: buildCsv,
    defs: DEFS
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
