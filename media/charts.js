/*
 * Ranking and single-axis line charts.
 * No dual Y axis, no dashed axes, and no HTML string injection.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});
  var D = null;
  function dom() {
    if (!D) D = EMV.dom;
    return D;
  }

  var STACK = {
    code: { key: 'code', label: 'Code', color: 'var(--series-1)' },
    ro: { key: 'ro', label: 'RO data', color: 'var(--series-3)' },
    rw: { key: 'rw', label: 'RW data', color: 'var(--series-4)' },
    zi: { key: 'zi', label: 'ZI data', color: 'var(--series-7)' },
    removed: { key: 'removed', label: 'Removed', color: 'var(--series-8)' }
  };

  function metricValue(module, metric) {
    if (!module) return 0;
    if (metric === 'rom' || metric === 'flash') return module.rom || 0;
    if (metric === 'ram') return module.ram || 0;
    if (metric === 'removed') return module.removed || 0;
    return module.footprint || ((module.rom || 0) + (module.ram || 0));
  }

  function stackFor(module, metric) {
    if (metric === 'removed') return [{ key: 'removed', label: 'Removed', value: module.removed || 0, color: STACK.removed.color }];
    var parts = [];
    if (metric === 'ram') {
      parts.push({ key: 'rw', label: 'RW data', value: module.rw || 0, color: STACK.rw.color });
      parts.push({ key: 'zi', label: 'ZI data', value: module.zi || 0, color: STACK.zi.color });
    } else if (metric === 'rom' || metric === 'flash') {
      parts.push({ key: 'code', label: 'Code', value: module.code || 0, color: STACK.code.color });
      parts.push({ key: 'ro', label: 'RO data', value: module.ro || 0, color: STACK.ro.color });
      parts.push({ key: 'rw', label: 'RW data', value: module.rw || 0, color: STACK.rw.color });
    } else {
      parts.push({ key: 'code', label: 'Code', value: module.code || 0, color: STACK.code.color });
      parts.push({ key: 'ro', label: 'RO data', value: module.ro || 0, color: STACK.ro.color });
      parts.push({ key: 'rw', label: 'RW data', value: module.rw || 0, color: STACK.rw.color });
      parts.push({ key: 'zi', label: 'ZI data', value: module.zi || 0, color: STACK.zi.color });
    }
    return parts.filter(function (part) { return part.value > 0; });
  }

  function moduleTooltip(module, metric) {
    var rows = [
      { label: 'ROM', value: dom().fmtBytes(module.rom || 0) },
      { label: 'RAM', value: dom().fmtBytes(module.ram || 0) },
      { label: 'Code', value: dom().fmtBytes(module.code || 0) },
      { label: 'RO / RW / ZI', value: dom().fmtBytes(module.ro || 0) + ' / ' + dom().fmtBytes(module.rw || 0) + ' / ' + dom().fmtBytes(module.zi || 0) },
      { label: 'Physical start', value: module.address ? dom().hex(module.address) : '—' },
      { label: 'Removed', value: dom().fmtBytes(module.removed || 0) }
    ];
    if (module.sourcePath) rows.push({ label: 'Source', value: module.sourcePath });
    return rows;
  }

  function addLegend(host, items) {
    if (!host) return;
    dom().clear(host);
    items.forEach(function (item) {
      var node = dom().create('span', 'legend-item');
      if (item.line) {
        var line = dom().create('span', 'legend-line');
        line.style.background = item.color;
        node.appendChild(line);
      } else {
        var swatch = dom().create('span', 'legend-swatch');
        swatch.style.background = item.color;
        node.appendChild(swatch);
      }
      node.appendChild(dom().create('span', '', item.label));
      if (item.value !== undefined) node.appendChild(dom().create('span', 'legend-value', item.value));
      host.appendChild(node);
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Horizontal stacked ranking                                             */
  /* ---------------------------------------------------------------------- */

  function renderRanking(state) {
    var host = dom().$('ranking-chart');
    if (!host) return;
    dom().clear(host);
    var modules = (state.modules || []).slice(0, state.top === 'all' ? undefined : Number(state.top) || 25);
    var metric = state.metric || 'footprint';
    var metricLabel = state.metricLabel || 'Size';
    if (!modules.length) {
      host.appendChild(dom().create('div', 'empty-hint', 'No modules match the current filters.'));
      return;
    }
    var zoom = Math.max(1, Math.min(5, Number(state.rankZoom) || 1));
    var maxValue = Math.max.apply(null, modules.map(function (m) { return metricValue(m, metric); })) || 1;
    var baseWidth = Math.max(540, host.clientWidth || 1000);
    var W = Math.round(baseWidth * zoom);
    var top = 28;
    var rowHeight = 24;
    var barHeight = Math.min(18, rowHeight - 6);
    var gutter = Math.min(224, Math.max(150, Math.round(baseWidth * 0.3)));
    var plotLeft = gutter;
    var plotRight = W - 50;
    var plotWidth = plotRight - plotLeft;
    var height = top + modules.length * rowHeight + 34;
    var svg = dom().svg('svg', { viewBox: '0 0 ' + W + ' ' + height, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Horizontal stacked ranking' });
    svg.style.width = W + 'px';
    svg.style.height = height + 'px';
    svg.style.display = 'block';
    var defs = dom().svg('defs');
    var clip = dom().svg('clipPath', { id: 'rank-clip' });
    clip.appendChild(dom().svg('rect', { x: plotLeft, y: 0, width: plotWidth, height: height }));
    defs.appendChild(clip);
    var patternId = '';
    if (state.pattern) {
      patternId = 'rank-pattern-' + state.pattern;
      var pat = dom().svg('pattern', { id: patternId, width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(' + state.pattern + ')' });
      pat.appendChild(dom().svg('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: 'rgba(100,100,100,0.42)', 'stroke-width': 2 }));
      defs.appendChild(pat);
    }
    svg.appendChild(defs);

    var ticks = dom().ticks(0, maxValue, 5);
    if (ticks[ticks.length - 1] < maxValue) ticks.push(maxValue);
    ticks.forEach(function (tick) {
      var x = plotLeft + tick / maxValue * plotWidth;
      svg.appendChild(dom().svg('line', { x1: x, y1: top - 8, x2: x, y2: top + modules.length * rowHeight, class: 'chart-grid' }));
      dom().svgText(svg, x, top - 12, dom().fmtBytes(tick, 0), 'chart-axis-label', 'middle');
    });
    svg.appendChild(dom().svg('line', { x1: plotLeft, y1: top - 8, x2: plotLeft, y2: top + modules.length * rowHeight, class: 'chart-axis' }));

    var stackTotals = {};
    modules.forEach(function (module, index) {
      var y = top + index * rowHeight;
      var parts = stackFor(module, metric);
      var total = parts.reduce(function (s, p) { return s + p.value; }, 0);
      var value = metricValue(module, metric);
      if (!total && value) total = value;

      var group = dom().svg('g', { class: 'rank-row' });
      var hit = dom().svg('rect', { x: 0, y: y, width: W, height: rowHeight, fill: 'transparent' });
      group.appendChild(hit);

      var name = String(module.name || '');
      if (dom().textFits(name, gutter - 12, 9)) {
        dom().svgText(group, 10, y + barHeight - 3, name, 'chart-cat-label');
      }
      var x = plotLeft;
      parts.forEach(function (part, partIndex) {
        stackTotals[part.key] = (stackTotals[part.key] || 0) + part.value;
        var rawWidth = Math.max(0.5, part.value / Math.max(1, total) * (value / maxValue * plotWidth));
        var isLast = partIndex === parts.length - 1;
        var segWidth = Math.max(0, rawWidth - (isLast ? 0 : 2));
        if (segWidth > 0.2) {
          var barD = dom().barPath(x, y + (rowHeight - barHeight) / 2, segWidth, barHeight, isLast ? 4 : 0);
          var path = dom().svg('path', { d: barD, fill: part.color });
          group.appendChild(path);
          if (patternId) group.appendChild(dom().svg('path', { d: barD, fill: 'url(#' + patternId + ')', 'pointer-events': 'none' }));
        }
        x += rawWidth;
      });
      var totalText = dom().fmtBytes(value, 1);
      if (plotLeft + value / maxValue * plotWidth + 6 + 46 < W && dom().textFits(totalText, 56, 9)) {
        dom().svgText(group, plotLeft + value / maxValue * plotWidth + 5, y + barHeight - 3, totalText, 'chart-series-label');
      }
      group.addEventListener('mousemove', function (event) {
        var rows = moduleTooltip(module, metric);
        var totals = parts.map(function (part) { return { label: part.label, value: dom().fmtBytes(part.value) }; });
        dom().showTip(event, module.name, totals.concat(rows), 'Click to open source');
      });
      group.addEventListener('mouseleave', function () { dom().hideTip(); });
      group.addEventListener('click', function () {
        if (state.onOpen) state.onOpen(module);
      });
      svg.appendChild(group);
    });
    host.appendChild(svg);

    var legend = dom().create('div', 'legend chart-legend');
    var keys = metric === 'ram' ? ['rw', 'zi'] : metric === 'removed' ? ['removed'] : ['code', 'ro', 'rw'];
    if (metric === 'footprint') keys = ['code', 'ro', 'rw', 'zi'];
    addLegend(legend, keys.map(function (key) { return { label: STACK[key].label, color: STACK[key].color, value: dom().fmtBytes(stackTotals[key] || 0) }; }));
    host.appendChild(legend);

    host.style.overflowX = 'auto';
    host.style.overflowY = 'auto';
    host.style.maxHeight = '580px';
    svg.addEventListener('wheel', function (event) {
      if (event.shiftKey || Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      var next = dom().clamp(zoom * (event.deltaY > 0 ? 0.86 : 1.16), 1, 5);
      if (Math.abs(next - zoom) < 0.01) return;
      state.rankZoom = next;
      if (state.onRankZoom) state.onRankZoom(next);
    }, { passive: false });
  }

  function renderRankingTable(state) {
    var host = dom().$('ranking-table');
    if (!host) return;
    dom().clear(host);
    var modules = (state.modules || []).slice(0, state.top === 'all' ? undefined : Number(state.top) || 25);
    if (!modules.length) {
      host.appendChild(dom().create('div', 'empty-hint', 'No modules match the current filters.'));
      return;
    }
    var table = dom().create('table', 'data-table');
    var thead = dom().create('thead');
    var head = dom().create('tr');
    ['Module', 'Code', 'RO', 'RW', 'ZI', 'ROM', 'RAM', 'Removed'].forEach(function (label) {
      head.appendChild(dom().create('th', label === 'Module' ? 'name-cell' : 'num', label));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = dom().create('tbody');
    modules.forEach(function (module) {
      var row = dom().create('tr', 'clickable');
      var name = dom().create('td', 'name-cell mono', module.name);
      row.appendChild(name);
      [module.code, module.ro, module.rw, module.zi, module.rom, module.ram, module.removed].forEach(function (value) {
        row.appendChild(dom().create('td', 'num', dom().fmtBytes(value || 0)));
      });
      row.addEventListener('click', function () {
        if (state.onOpen) state.onOpen(module);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    host.appendChild(table);
  }

  /* ---------------------------------------------------------------------- */
  /* Single-axis line chart                                                 */
  /* ---------------------------------------------------------------------- */

  function paretoSeries(active, modules) {
    var totalRom = active && active.totals ? active.totals.rom || 0 : 0;
    var totalRam = active && active.totals ? active.totals.ram || 0 : 0;
    if (!totalRom) totalRom = modules.reduce(function (s, m) { return s + (m.rom || 0); }, 0);
    if (!totalRam) totalRam = modules.reduce(function (s, m) { return s + (m.ram || 0); }, 0);
    var rom = 0, ram = 0;
    var romValues = [], ramValues = [], labels = [];
    modules.forEach(function (module) {
      rom += module.rom || 0;
      ram += module.ram || 0;
      romValues.push(totalRom ? Math.min(100, rom / totalRom * 100) : 0);
      ramValues.push(totalRam ? Math.min(100, ram / totalRam * 100) : 0);
      labels.push(module.name);
    });
    return {
      labels: labels,
      series: [
        { label: 'Cumulative ROM %', color: 'var(--series-1)', values: romValues, unit: '%' },
        { label: 'Cumulative RAM %', color: 'var(--series-7)', values: ramValues, unit: '%' }
      ],
      yMax: 100,
      yUnit: '%',
      axisTitle: 'Cumulative share of total (%)'
    };
  }

  function rankingSeries(modules, metric, metricLabel) {
    return {
      labels: modules.map(function (m) { return m.name; }),
      series: [{ label: metricLabel, color: 'var(--series-1)', values: modules.map(function (m) { return metricValue(m, metric); }), unit: 'B' }],
      yMax: Math.max.apply(null, modules.map(function (m) { return metricValue(m, metric); }).concat([1])),
      yUnit: 'B',
      axisTitle: metricLabel + ' (bytes)'
    };
  }

  function trendSeries(builds) {
    return {
      labels: builds.map(function (b) { return b.label || ('B' + (builds.indexOf(b) + 1)); }),
      series: [
        { label: 'ROM', color: 'var(--series-1)', values: builds.map(function (b) { return b.rom || 0; }), unit: 'B' },
        { label: 'RAM', color: 'var(--series-7)', values: builds.map(function (b) { return b.ram || 0; }), unit: 'B' }
      ],
      yMax: Math.max.apply(null, builds.map(function (b) { return Math.max(b.rom || 0, b.ram || 0); }).concat([1])),
      yUnit: 'B',
      axisTitle: 'Bytes (single axis)'
    };
  }

  function lineData(state) {
    var limit = state.top === 'all' ? undefined : Number(state.top) || 25;
    var modules = (state.modules || []).slice(0, limit);
    if (state.lineMode === 'trend') {
      var builds = state.trendBuilds || [];
      if (builds.length < 2) return { empty: 'At least two build snapshots are required. Rebuild/save the map, refresh after a compile, or open a build log.' };
      return trendSeries(builds);
    }
    if (!modules.length) return { empty: 'No modules match the current filters.' };
    if (state.lineMode === 'ranking') return rankingSeries(modules, state.metric || 'footprint', state.metricLabel || 'Size');
    return paretoSeries(state.activeAnalysis, modules);
  }

  function renderLine(state) {
    var host = dom().$('line-chart');
    var legendHost = dom().$('line-legend');
    if (!host) return;
    dom().clear(host);
    var data = lineData(state);
    if (data.empty) {
      host.appendChild(dom().create('div', 'empty-hint', data.empty));
      if (legendHost) dom().clear(legendHost);
      return;
    }
    var n = data.labels.length;
    var W = Math.max(560, host.clientWidth || 1000);
    var H = 380;
    var left = 70;
    var right = 28;
    var top = 28;
    var bottom = 66;
    var plotW = W - left - right;
    var plotH = H - top - bottom;
    var domain = { start: 0, end: Math.max(1, n - 1) };
    var svg = dom().svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Single axis line chart' });
    host.appendChild(svg);

    function xFor(index) {
      if (n <= 1) return left + plotW / 2;
      var span = Math.max(1, domain.end - domain.start);
      return left + (index - domain.start) / span * plotW;
    }
    function yFor(value) {
      var max = data.yMax || 1;
      return top + plotH - Math.max(0, Math.min(1, value / max)) * plotH;
    }
    function tickLabel(value) {
      if (data.yUnit === '%') return value.toFixed(0) + '%';
      return dom().fmtBytes(value, 0);
    }

    function draw() {
      if (svg && svg.parentNode) svg.parentNode.removeChild(svg);
      svg = dom().svg('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Single axis line chart' });
      host.appendChild(svg);
      var defs = dom().svg('defs');
      var clip = dom().svg('clipPath', { id: 'line-clip' });
      clip.appendChild(dom().svg('rect', { x: left, y: top, width: plotW, height: plotH }));
      defs.appendChild(clip);
      svg.appendChild(defs);
      var ticks = dom().ticks(0, data.yMax, 5);
      if (ticks[ticks.length - 1] < data.yMax) ticks.push(data.yMax);
      ticks.forEach(function (tick) {
        var y = yFor(tick);
        svg.appendChild(dom().svg('line', { x1: left, y1: y, x2: W - right, y2: y, class: 'chart-grid' }));
        dom().svgText(svg, left - 8, y + 3, tickLabel(tick), 'chart-axis-label', 'end');
      });
      svg.appendChild(dom().svg('line', { x1: left, y1: top, x2: left, y2: top + plotH, class: 'chart-axis' }));
      svg.appendChild(dom().svg('line', { x1: left, y1: top + plotH, x2: W - right, y2: top + plotH, class: 'chart-axis' }));
      dom().svgText(svg, left, 14, data.axisTitle, 'chart-axis-label', 'start');

      var visibleCount = Math.max(1, Math.round(domain.end - domain.start));
      var maxLabels = Math.max(2, Math.floor(plotW / 42));
      var step = Math.max(1, Math.ceil(visibleCount / maxLabels));
      for (var i = Math.max(0, Math.floor(domain.start)); i <= Math.min(n - 1, Math.ceil(domain.end)); i += step) {
        var x = xFor(i);
        var label = data.labels[i] || ('#' + (i + 1));
        var slot = plotW / Math.max(1, visibleCount) * step;
        var display = state.lineMode === 'trend' && dom().textFits(label, slot, 8) ? label : (state.lineMode === 'trend' ? 'B' + (i + 1) : '#' + (i + 1));
        dom().svgText(svg, x, top + plotH + 16, display, 'chart-axis-label', 'middle');
      }
      dom().svgText(svg, left + plotW / 2, H - 8, state.lineMode === 'trend' ? 'Build snapshots (full labels in tooltip)' : 'Module rank (full names in crosshair tooltip and table)', 'chart-axis-label', 'middle');

      data.series.forEach(function (series) {
        var points = [];
        for (var j = Math.max(0, Math.floor(domain.start)); j <= Math.min(n - 1, Math.ceil(domain.end)); j += 1) {
          points.push({ x: xFor(j), y: yFor(series.values[j] || 0), index: j, value: series.values[j] || 0 });
        }
        if (!points.length) return;
        var d = points.map(function (point, index) { return (index ? 'L' : 'M') + point.x + ',' + point.y; }).join(' ');
        var g = dom().svg('g', { 'clip-path': 'url(#line-clip)' });
        g.appendChild(dom().svg('path', { d: d, class: 'chart-line', stroke: series.color }));
        points.forEach(function (point) {
          g.appendChild(dom().svg('circle', { cx: point.x, cy: point.y, r: 2.6, fill: series.color, stroke: 'var(--surface)', 'stroke-width': 1.2 }));
        });
        svg.appendChild(g);
      });
      var cross = dom().svg('g', { class: 'line-crosshair', style: 'display:none' });
      cross.appendChild(dom().svg('line', { x1: 0, y1: top, x2: 0, y2: top + plotH, class: 'chart-crosshair' }));
      data.series.forEach(function (series) {
        cross.appendChild(dom().svg('circle', { cx: 0, cy: 0, r: 4, fill: series.color, class: 'chart-dot' }));
      });
      svg.appendChild(cross);

      var brush = dom().svg('rect', { x: 0, y: top, width: 0, height: plotH, fill: 'var(--selection)', stroke: 'var(--series-1)', 'stroke-width': 1, style: 'display:none' });
      svg.appendChild(brush);

      function nearestIndex(clientX) {
        var rect = svg.getBoundingClientRect();
        if (!rect.width) return null;
        var ratio = (clientX - rect.left) / rect.width;
        var localX = ratio * W;
        if (localX < left || localX > W - right) return null;
        var span = Math.max(1, domain.end - domain.start);
        return dom().clamp(Math.round(domain.start + (localX - left) / plotW * span), 0, n - 1);
      }

      function updateCross(clientX, clientY) {
        var index = nearestIndex(clientX);
        if (index === null) { cross.style.display = 'none'; return null; }
        var x = xFor(index);
        cross.style.display = '';
        cross.firstChild.setAttribute('x1', x);
        cross.firstChild.setAttribute('x2', x);
        data.series.forEach(function (series, seriesIndex) {
          var dot = cross.childNodes[seriesIndex + 1];
          dot.setAttribute('cx', x);
          dot.setAttribute('cy', yFor(series.values[index] || 0));
        });
        return index;
      }

      svg.addEventListener('mousemove', function (event) {
        if (dragging) return;
        var index = updateCross(event.clientX, event.clientY);
        if (index === null) { dom().hideTip(); return; }
        var rows = data.series.map(function (series) {
          var value = series.values[index] || 0;
          return { label: series.label, value: series.unit === '%' ? value.toFixed(1) + '%' : dom().fmtBytes(value) };
        });
        dom().showTip(event, data.labels[index] || ('#' + (index + 1)), rows, 'Crosshair snapped to nearest x value');
      });
      svg.addEventListener('mouseleave', function () {
        cross.style.display = 'none';
        dom().hideTip();
      });

      var brushStart = null;
      var dragging = false;
      function localX(clientX) {
        var rect = svg.getBoundingClientRect();
        return (clientX - rect.left) / rect.width * W;
      }
      svg.addEventListener('pointerdown', function (event) {
        if (event.button !== 0) return;
        var lx = localX(event.clientX);
        if (lx < left || lx > W - right) return;
        dragging = true;
        brushStart = dom().clamp(lx, left, W - right);
        brush.setAttribute('x', brushStart);
        brush.setAttribute('width', 0);
        brush.style.display = '';
        try { svg.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
      });
      svg.addEventListener('pointermove', function (event) {
        if (!dragging || brushStart === null) return;
        var lx = dom().clamp(localX(event.clientX), left, W - right);
        brush.setAttribute('x', Math.min(brushStart, lx));
        brush.setAttribute('width', Math.abs(lx - brushStart));
      });
      function endBrush(event) {
        if (!dragging) return;
        dragging = false;
        var width = Number(brush.getAttribute('width')) || 0;
        brush.style.display = 'none';
        try { svg.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }
        if (width < 8) return;
        var x0 = Number(brush.getAttribute('x'));
        var span = Math.max(1, domain.end - domain.start);
        var start = dom().clamp(Math.floor(domain.start + (x0 - left) / plotW * span), 0, n - 1);
        var end = dom().clamp(Math.ceil(domain.start + (x0 + width - left) / plotW * span), 0, n - 1);
        if (end - start < 1) {
          if (start > 0) start -= 1; else end += 1;
        }
        domain = { start: Math.max(0, start), end: Math.min(n - 1, Math.max(end, start + 1)) };
        draw();
      }
      svg.addEventListener('pointerup', endBrush);
      svg.addEventListener('pointercancel', endBrush);
      svg.addEventListener('wheel', function (event) {
        if (event.deltaY === 0) return;
        var index = nearestIndex(event.clientX);
        if (index === null) return;
        event.preventDefault();
        var span = Math.max(1, domain.end - domain.start);
        var factor = event.deltaY > 0 ? 1.18 : 0.84;
        var newSpan = dom().clamp(span * factor, 1, Math.max(1, n - 1));
        var ratio = (index - domain.start) / span;
        var start = dom().clamp(index - ratio * newSpan, 0, Math.max(0, n - 1 - newSpan));
        domain = { start: start, end: Math.min(n - 1, start + newSpan) };
        draw();
      }, { passive: false });
    }

    draw();
    addLegend(legendHost, data.series.map(function (series) {
      return { label: series.label, color: series.color, line: true };
    }));
  }

  EMV.charts = {
    renderRanking: renderRanking,
    renderRankingTable: renderRankingTable,
    renderLine: renderLine,
    metricValue: metricValue,
    stackFor: stackFor
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

