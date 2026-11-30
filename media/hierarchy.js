/*
 * Hierarchy views: squarified treemap, icicle bands and expandable tree list.
 * Every label is rendered with textContent/createTextNode.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});
  var D = null;
  function dom() {
    if (!D) D = EMV.dom;
    return D;
  }

  function childrenOf(node) {
    return (node && node.children ? node.children : []).filter(function (child) {
      return child && Number(child.value) > 0;
    });
  }

  function valueOf(list) {
    return list.reduce(function (sum, item) { return sum + (Number(item.value) || 0); }, 0);
  }

  function indexTree(root) {
    var parents = Object.create(null);
    var byId = Object.create(null);
    function walk(node, parent) {
      if (!node) return;
      byId[node.id] = node;
      parents[node.id] = parent ? parent.id : null;
      for (var i = 0; i < (node.children || []).length; i += 1) walk(node.children[i], node);
    }
    walk(root, null);
    return { byId: byId, parents: parents };
  }

  function pathFor(id, root) {
    var index = indexTree(root);
    var path = [];
    var cursor = index.byId[id];
    while (cursor) {
      path.unshift(cursor);
      var parentId = index.parents[cursor.id];
      cursor = parentId ? index.byId[parentId] : null;
    }
    return path;
  }

  function resolvePath(root, ids) {
    var path = [root];
    var node = root;
    (ids || []).forEach(function (id) {
      var found = (node.children || []).find(function (child) { return child.id === id; });
      if (!found) return;
      node = found;
      path.push(found);
    });
    return path;
  }

  function nodeColor(node) {
    return node.color || 'var(--series-other)';
  }

  function tooltipRows(node, rootValue) {
    var rows = [
      { label: 'Bytes', value: dom().fmtBytes(node.value) },
      { label: 'Share', value: dom().fmtPct((node.value / Math.max(1, rootValue)) * 100) },
      { label: 'Kind', value: node.kind || 'node' }
    ];
    if (node.module) rows.push({ label: 'Module', value: node.module.name || node.module });
    if (node.address !== undefined && node.address !== null) rows.push({ label: 'Address', value: dom().hex(node.address) });
    if (node.sourcePath) rows.push({ label: 'Source', value: node.sourcePath });
    if (node.children && node.children.length) rows.push({ label: 'Children', value: String(node.children.length) });
    return rows;
  }

  function labelInk(node) {
    return node.ink === 'light' ? ' light-ink' : '';
  }

  /* ---------------------------------------------------------------------- */
  /* Squarified treemap                                                     */
  /* ---------------------------------------------------------------------- */

  function worst(areas, side) {
    if (!areas.length) return Infinity;
    var sum = areas.reduce(function (s, v) { return s + v; }, 0);
    var max = Math.max.apply(null, areas);
    var min = Math.min.apply(null, areas);
    if (!sum || !min) return Infinity;
    var s2 = side * side;
    return Math.max((s2 * max) / (sum * sum), (sum * sum) / (s2 * min));
  }

  function layoutRow(row, rect) {
    var area = row.reduce(function (s, item) { return s + item.area; }, 0);
    if (rect.w >= rect.h) {
      var colWidth = Math.min(rect.w, area / Math.max(1, rect.h));
      var y = rect.y;
      row.forEach(function (item, index) {
        var h = index === row.length - 1 ? rect.h - (y - rect.y) : item.area / Math.max(1, colWidth);
        item.x = rect.x;
        item.y = y;
        item.w = colWidth;
        item.h = Math.max(0, h);
        y += item.h;
      });
      rect.x += colWidth;
      rect.w -= colWidth;
    } else {
      var rowHeight = Math.min(rect.h, area / Math.max(1, rect.w));
      var x = rect.x;
      row.forEach(function (item, index) {
        var w = index === row.length - 1 ? rect.w - (x - rect.x) : item.area / Math.max(1, rowHeight);
        item.x = x;
        item.y = rect.y;
        item.w = Math.max(0, w);
        item.h = rowHeight;
        x += item.w;
      });
      rect.y += rowHeight;
      rect.h -= rowHeight;
    }
  }

  function squarify(children, x, y, w, h) {
    var total = valueOf(children);
    if (!total || !w || !h) return [];
    var items = children.slice().sort(function (a, b) { return b.value - a.value || a.name.localeCompare(b.name); }).map(function (node) {
      return { node: node, area: node.value / total * w * h };
    });
    var rect = { x: x, y: y, w: w, h: h };
    var row = [];
    var result = [];
    while (items.length) {
      var item = items[0];
      var side = Math.min(rect.w, rect.h);
      if (!row.length || worst(row.map(function (r) { return r.area; }).concat(item.area), side) <= worst(row.map(function (r) { return r.area; }), side)) {
        row.push(item);
        items.shift();
      } else {
        layoutRow(row, rect);
        row.forEach(function (r) { result.push(r); });
        row = [];
      }
    }
    if (row.length) {
      layoutRow(row, rect);
      row.forEach(function (r) { result.push(r); });
    }
    return result.filter(function (r) { return r.w > 0 && r.h > 0; });
  }

  function patternDefs(svg, pattern) {
    if (!pattern) return null;
    var id = 'emv-pattern-' + pattern;
    var defs = dom().svg('defs');
    var pat = dom().svg('pattern', { id: id, width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(' + pattern + ')' });
    var line = dom().svg('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(100,100,100,0.42)', 'stroke-width': 2 });
    pat.appendChild(line);
    defs.appendChild(pat);
    svg.appendChild(defs);
    return id;
  }

  function renderTreemap(host, state, path) {
    var current = path[path.length - 1];
    var children = childrenOf(current);
    var container = dom().$('hierarchy-view');
    if (!container) return;
    dom().clear(container);
    if (!children.length) {
      var empty = dom().create('div', 'hierarchy-empty', current.children && current.children.length ? 'All children are zero-sized.' : 'No modules match the current filter.');
      container.appendChild(empty);
      return;
    }
    var W = 1000;
    var H = 540;
    var svg = dom().svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Squarified treemap' });
    svg.setAttribute('tabindex', '0');
    var pattern = patternDefs(svg, state.pattern);
    var cells = squarify(children, 0, 0, W, H);
    var rootValue = Math.max(1, state.root ? state.root.value : valueOf(children));
    cells.forEach(function (cell) {
      var node = cell.node;
      var x = cell.x + 1;
      var y = cell.y + 1;
      var w = Math.max(0.5, cell.w - 2);
      var h = Math.max(0.5, cell.h - 2);
      var group = dom().svg('g', { 'data-node-id': node.id });
      var rect = dom().svg('rect', { x: x, y: y, width: w, height: h, rx: 3, fill: nodeColor(node), class: 'treemap-node' });
      group.appendChild(rect);
      if (pattern && w > 2 && h > 2) {
        group.appendChild(dom().svg('rect', { x: x, y: y, width: w, height: h, fill: 'url(#' + pattern + ')', 'pointer-events': 'none', rx: 3 }));
      }
      if (w > 38 && h > 18) {
        var label = String(node.name || '');
        if (dom().textFits(label, w, 10)) {
          dom().svgText(group, x + 5, y + 14, label, 'treemap-label' + labelInk(node));
        }
        if (h > 34 && w > 52) {
          var size = dom().fmtBytes(node.value);
          if (dom().textFits(size, w, 9)) dom().svgText(group, x + 5, y + 27, size, 'treemap-size' + labelInk(node));
        }
      }
      group.addEventListener('mousemove', function (event) {
        var footer = childrenOf(node).length ? 'Click to drill down' : (node.kind === 'module' ? 'Double-click a tree row to open source' : 'Click to open source');
        dom().showTip(event, node.name, tooltipRows(node, rootValue), footer);
      });
      group.addEventListener('mouseleave', function () { dom().hideTip(); });
      group.setAttribute('tabindex', '0');
      group.setAttribute('role', 'button');
      group.setAttribute('aria-label', node.name + ', ' + dom().fmtBytes(node.value));
      group.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activateNode(node, path, state);
        }
      });
      group.addEventListener('click', function () {
        if (svg.__emvMoved) { svg.__emvMoved = false; return; }
        activateNode(node, path, state);
      });
      svg.appendChild(group);
    });
    container.appendChild(svg);
    attachTreemapZoom(svg);
    buildBreadcrumb(path, state);
  }

  function attachTreemapZoom(svg) {
    var W = 1000, H = 540;
    var view = { x: 0, y: 0, w: W, h: H };
    function apply() {
      svg.setAttribute('viewBox', view.x + ' ' + view.y + ' ' + view.w + ' ' + view.h);
    }
    svg.addEventListener('wheel', function (event) {
      event.preventDefault();
      var rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var px = (event.clientX - rect.left) / rect.width;
      var py = (event.clientY - rect.top) / rect.height;
      var factor = event.deltaY > 0 ? 1.16 : 0.86;
      var newW = Math.max(140, Math.min(1400, view.w * factor));
      var newH = newW * (H / W);
      view.x += (view.w - newW) * Math.max(0, Math.min(1, px));
      view.y += (view.h - newH) * Math.max(0, Math.min(1, py));
      view.w = newW; view.h = newH;
      apply();
    }, { passive: false });
    var dragging = false;
    var start = null;
    var moved = false;
    svg.addEventListener('pointerdown', function (event) {
      if (event.button !== 0) return;
      dragging = true;
      moved = false;
      svg.__emvMoved = false;
      start = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y, w: view.w, h: view.h };
      try { svg.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
    });
    svg.addEventListener('pointermove', function (event) {
      if (!dragging || !start) return;
      var rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      var dx = (event.clientX - start.x) / rect.width * start.w;
      var dy = (event.clientY - start.y) / rect.height * start.h;
      if (Math.abs(event.clientX - start.x) + Math.abs(event.clientY - start.y) > 4) {
        moved = true;
        svg.__emvMoved = true;
      }
      view.x = start.vx - dx;
      view.y = start.vy - dy;
      apply();
    });
    function end(event) {
      if (!dragging) return;
      dragging = false;
      try { svg.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
      setTimeout(function () { svg.__emvMoved = false; }, 0);
    }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', function () { view = { x: 0, y: 0, w: W, h: H }; apply(); });
    apply();
  }

  function activateNode(node, path, state) {
    if (childrenOf(node).length) {
      var prefix = path.slice(1).map(function (n) { return n.id; });
      if (prefix.length && prefix[prefix.length - 1] === node.id) {
        if (state.onOpen) state.onOpen(node);
        return;
      }
      if (state.onPath) state.onPath(prefix.concat(node.id));
      return;
    }
    if (state.onOpen) state.onOpen(node);
  }

  /* ---------------------------------------------------------------------- */
  /* Icicle                                                                 */
  /* ---------------------------------------------------------------------- */

  function buildIcicleRows(root) {
    var rows = [];
    var current = [{ node: root, x: 96, w: 900 }];
    var depth = 0;
    while (current.length && depth < 4) {
      rows.push(current);
      var next = [];
      current.forEach(function (cell) {
        var children = childrenOf(cell.node);
        if (!children.length) return;
        var total = valueOf(children);
        var x = cell.x;
        children.forEach(function (child) {
          var w = total ? cell.w * child.value / total : 0;
          if (w <= 0) return;
          next.push({ node: child, x: x, w: w });
          x += w;
        });
      });
      current = next;
      depth += 1;
    }
    return rows;
  }

  function renderIcicle(host, state, path) {
    var container = dom().$('hierarchy-view');
    if (!container) return;
    dom().clear(container);
    var rows = buildIcicleRows(state.root);
    var rowHeight = 30;
    var gap = 6;
    var top = 20;
    var totalHeight = top + rows.length * (rowHeight + gap) + 10;
    var W = 1000;
    var svg = dom().svg('svg', { viewBox: '0 0 ' + W + ' ' + totalHeight, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Icicle hierarchy' });
    var pattern = patternDefs(svg, state.pattern);
    var rootValue = Math.max(1, state.root.value);
    rows.forEach(function (row, rowIndex) {
      var y = top + rowIndex * (rowHeight + gap);
      var label = rowIndex === 0 ? 'All' : rowIndex === 1 ? 'Groups' : rowIndex === 2 ? 'Modules' : 'Sections / symbols';
      dom().svgText(svg, 3, y + 20, label, 'chart-axis-label');
      row.forEach(function (cell) {
        var node = cell.node;
        if (rowIndex === 0) return;
        var x = cell.x;
        var w = Math.max(0.5, Math.min(W - x, cell.w) - 2);
        if (x >= W - 2 || w <= 0) return;
        var group = dom().svg('g', { 'data-node-id': node.id });
        var rect = dom().svg('rect', { x: x + 1, y: y, width: w, height: rowHeight, rx: 3, fill: nodeColor(node), class: 'icicle-node' });
        group.appendChild(rect);
        if (pattern) group.appendChild(dom().svg('rect', { x: x + 1, y: y, width: w, height: rowHeight, rx: 3, fill: 'url(#' + pattern + ')', 'pointer-events': 'none' }));
        if (w > 44) {
          var name = String(node.name || '');
          if (dom().textFits(name, w, 10)) dom().svgText(group, x + 6, y + 19, name, 'icicle-label' + labelInk(node));
        }
        group.addEventListener('mousemove', function (event) {
          dom().showTip(event, node.name, tooltipRows(node, rootValue), childrenOf(node).length ? 'Click to drill into this layer' : 'Click to open source');
        });
        group.addEventListener('mouseleave', function () { dom().hideTip(); });
        group.setAttribute('tabindex', '0');
        group.setAttribute('role', 'button');
        group.setAttribute('aria-label', node.name + ', ' + dom().fmtBytes(node.value));
        group.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (childrenOf(node).length) {
              var focusPath = pathFor(node.id, state.root);
              if (state.onPath) state.onPath(focusPath.slice(1).map(function (n) { return n.id; }));
            } else if (state.onOpen) state.onOpen(node);
          }
        });
        group.addEventListener('click', function () {
          if (childrenOf(node).length) {
            var fullPath = pathFor(node.id, state.root);
            if (state.onPath) state.onPath(fullPath.slice(1).map(function (n) { return n.id; }));
          } else if (state.onOpen) state.onOpen(node);
        });
        svg.appendChild(group);
      });
      var sep = dom().svg('line', { x1: 0, y1: y + rowHeight + gap / 2, x2: W, y2: y + rowHeight + gap / 2, class: 'chart-grid' });
      svg.appendChild(sep);
    });
    container.appendChild(svg);
    buildBreadcrumb(path, state);
  }

  /* ---------------------------------------------------------------------- */
  /* Tree list                                                              */
  /* ---------------------------------------------------------------------- */

  function renderTree(host, state, path) {
    var container = dom().$('tree-view');
    var hierarchyHost = dom().$('hierarchy-view');
    if (!container) return;
    if (hierarchyHost) hierarchyHost.hidden = true;
    container.hidden = false;
    dom().clear(container);
    var table = dom().create('table', 'tree-table');
    var thead = dom().create('thead');
    var headRow = dom().create('tr');
    ['Name', 'Share', 'Bytes', 'Address', 'Kind'].forEach(function (label, index) {
      var th = dom().create('th', index === 1 ? 'tree-bar-cell' : index === 2 || index === 3 ? 'tree-num' : '', label);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = dom().create('tbody');
    var rootValue = Math.max(1, state.root.value);
    var expanded = state.expanded || new Set();

    function addRow(node, depth) {
      if (!node) return;
      var hasChildren = (node.children || []).length > 0;
      var row = dom().create('tr', 'tree-row');
      row.setAttribute('data-node-id', node.id);
      var nameCell = dom().create('td');
      var nameBox = dom().create('div', 'tree-name-cell');
      nameBox.style.paddingLeft = Math.min(56, depth * 14) + 'px';
      if (hasChildren) {
        var toggle = dom().create('button', 'tree-toggle', expanded.has(node.id) ? '▾' : '▸');
        toggle.type = 'button';
        toggle.setAttribute('aria-label', (expanded.has(node.id) ? 'Collapse ' : 'Expand ') + node.name);
        toggle.addEventListener('click', function (event) {
          event.stopPropagation();
          if (expanded.has(node.id)) expanded.delete(node.id); else expanded.add(node.id);
          if (state.onExpandChange) state.onExpandChange(expanded);
          else renderTree(host, state, resolvePath(state.root, state.pathIds || []));
        });
        nameBox.appendChild(toggle);
      } else {
        nameBox.appendChild(dom().create('span', 'tree-spacer'));
      }
      var swatch = dom().create('span', 'legend-swatch');
      swatch.style.background = nodeColor(node);
      nameBox.appendChild(swatch);
      nameBox.appendChild(dom().create('span', 'tree-name', node.name));
      nameCell.appendChild(nameBox);
      row.appendChild(nameCell);

      var barCell = dom().create('td', 'tree-bar-cell');
      var bar = dom().create('div', 'tree-bar');
      var fill = dom().create('div', 'tree-bar-fill patternable');
      fill.style.width = Math.min(100, node.value / rootValue * 100) + '%';
      fill.style.backgroundColor = nodeColor(node);
      bar.appendChild(fill);
      barCell.appendChild(bar);
      row.appendChild(barCell);

      var bytes = dom().create('td', 'tree-num', dom().fmtBytes(node.value));
      row.appendChild(bytes);
      var address = dom().create('td', 'tree-num', node.address !== undefined && node.address !== null ? dom().hex(node.address) : '—');
      row.appendChild(address);
      row.appendChild(dom().create('td', 'muted', node.kind || ''));
      row.addEventListener('mouseenter', function (event) {
        dom().showTip(event, node.name, tooltipRows(node, rootValue), hasChildren ? 'Click the arrow to expand' : 'Double-click to open source');
      });
      row.addEventListener('mouseleave', function () { dom().hideTip(); });
      if (node.kind === 'module' || node.kind === 'section' || node.kind === 'symbol') {
        row.classList.add('clickable');
        row.addEventListener('dblclick', function () {
          if (state.onOpen) state.onOpen(node);
        });
      }
      tbody.appendChild(row);
      if (hasChildren && expanded.has(node.id)) {
        node.children.forEach(function (child) { addRow(child, depth + 1); });
      }
    }
    (state.root.children || []).forEach(function (child) { addRow(child, 0); });
    table.appendChild(tbody);
    container.appendChild(table);
    buildBreadcrumb(path, state);
  }

  function buildBreadcrumb(path, state) {
    var host = dom().$('breadcrumb');
    if (!host) return;
    dom().clear(host);
    path.forEach(function (node, index) {
      if (index > 0) host.appendChild(dom().create('span', 'crumb-sep', '/'));
      var current = index === path.length - 1;
      if (current) {
        host.appendChild(dom().create('span', 'crumb-current', node.name));
      } else {
        var btn = dom().create('button', 'crumb-btn', node.name);
        btn.type = 'button';
        btn.addEventListener('click', function () {
          if (state.onPath) state.onPath(path.slice(1, index + 1).map(function (n) { return n.id; }));
        });
        host.appendChild(btn);
      }
    });

  }

  function render(state) {
    var path = resolvePath(state.root, state.pathIds || []);
    var hierarchyHost = dom().$('hierarchy-view');
    var treeHost = dom().$('tree-view');
    if (state.shape === 'tree') {
      if (hierarchyHost) hierarchyHost.hidden = true;
      var host = treeHost || hierarchyHost;
      renderTree(host, state, path);
      return;
    }
    if (hierarchyHost) hierarchyHost.hidden = false;
    if (treeHost) treeHost.hidden = true;
    if (state.shape === 'icicle') renderIcicle(hierarchyHost, state, path);
    else renderTreemap(hierarchyHost, state, path);
  }

  EMV.hierarchy = {
    render: render,
    squarify: squarify,
    pathFor: pathFor,
    resolvePath: resolvePath
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

