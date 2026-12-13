/*
 * Small DOM/format helpers shared by the webview modules.
 * untrusted strings are ALWAYS assigned with textContent or createTextNode.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});

  function $(id) {
    return document.getElementById(id);
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  function create(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svg(tag, attributes) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attributes) {
      for (var key in attributes) {
        if (!Object.prototype.hasOwnProperty.call(attributes, key)) continue;
        if (attributes[key] !== undefined && attributes[key] !== null) node.setAttribute(key, String(attributes[key]));
      }
    }
    return node;
  }

  function svgText(parent, x, y, text, className, anchor) {
    var node = svg('text', { x: x, y: y, class: className || 'svg-label', 'text-anchor': anchor || 'start' });
    node.textContent = String(text);
    parent.appendChild(node);
    return node;
  }

  function fmtBytes(bytes, decimals) {
    var n = Number(bytes) || 0;
    var d = decimals === undefined ? 1 : decimals;
    if (Math.abs(n) >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(d) + ' MB';
    if (Math.abs(n) >= 1024) return (n / 1024).toFixed(d) + ' KB';
    return Math.round(n) + ' B';
  }

  function fmtBytesExact(bytes) {
    var n = Math.round(Number(bytes) || 0);
    return n.toLocaleString('en-US') + ' B';
  }

  function fmtPct(value, decimals) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(decimals === undefined ? 1 : decimals) + '%';
  }

  function fmtDelta(value) {
    var n = Number(value) || 0;
    if (n > 0) return '+' + n.toLocaleString('en-US');
    if (n < 0) return '−' + Math.abs(n).toLocaleString('en-US');
    return '0';
  }

  function hex(value, width) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '0x0';
    var s = Math.max(0, Math.round(n)).toString(16).toUpperCase();
    if (width && s.length < width) s = '00000000'.slice(s.length) + s;
    return '0x' + s;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments;
      var self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  function defaultTicks(min, max, count) {
    var lo = Number(min) || 0;
    var hi = Number(max) || 0;
    if (hi <= lo) return [lo];
    var target = count || 6;
    var raw = (hi - lo) / Math.max(1, target - 1);
    var power = Math.pow(10, Math.floor(Math.log10(raw)));
    var scaled = raw / power;
    var step = (scaled >= 5 ? 10 : scaled >= 2 ? 5 : scaled >= 1 ? 2 : 1) * power;
    var first = Math.ceil(lo / step) * step;
    var ticks = [];
    for (var value = first; value <= hi + step * 0.01; value += step) ticks.push(Math.round(value));
    return ticks;
  }

  function humanAddr(value) {
    return hex(value, 8);
  }

  /* Tooltip: no HTML string API is exposed. */
  var tip = null;

  function ensureTip() {
    if (tip) return tip;
    tip = create('div', 'emv-tooltip');
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    return tip;
  }

  function showTip(event, title, rows, footer) {
    var node = ensureTip();
    clear(node);
    var head = create('div', 'tip-title', title || '');
    node.appendChild(head);
    if (rows && rows.length) {
      var list = create('div', 'tip-rows');
      rows.forEach(function (row) {
        if (!row) return;
        var line = create('div', 'tip-row');
        line.appendChild(create('span', 'tip-label', row.label || ''));
        line.appendChild(create('span', 'tip-value', row.value === undefined || row.value === null ? '' : String(row.value)));
        list.appendChild(line);
      });
      node.appendChild(list);
    }
    if (footer) node.appendChild(create('div', 'tip-foot', footer));
    node.classList.add('visible');
    var width = node.offsetWidth || 240;
    var height = node.offsetHeight || 80;
    var x = event && event.clientX ? event.clientX + 14 : 12;
    var y = event && event.clientY ? event.clientY + 14 : 12;
    if (x + width > window.innerWidth - 8) x = Math.max(8, x - width - 28);
    if (y + height > window.innerHeight - 8) y = Math.max(8, y - height - 28);
    node.style.left = x + 'px';
    node.style.top = y + 'px';
  }

  function hideTip() {
    if (tip) tip.classList.remove('visible');
  }

  function attachTooltip(node, titleFn, rowsFn, footerFn) {
    node.addEventListener('mousemove', function (event) {
      showTip(event, titleFn(), rowsFn ? rowsFn() : [], footerFn ? footerFn() : '');
    });
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('blur', hideTip);
  }

  /* Horizontal bar: square baseline at x, 4px rounded data end. */
  function barPath(x, y, width, height, radius) {
    var w = Math.max(0, width);
    var h = Math.max(0, height);
    var r = Math.min(radius === undefined ? 4 : radius, h / 2, w);
    if (w <= 0.5) return 'M' + x + ',' + y + 'h0.5v' + h + 'h-0.5z';
    if (r <= 0.5) return 'M' + x + ',' + y + 'h' + w + 'v' + h + 'h-' + w + 'z';
    var x2 = x + w;
    return 'M' + x + ',' + y +
      'H' + (x2 - r) +
      'Q' + x2 + ',' + y + ' ' + x2 + ',' + (y + r) +
      'V' + (y + h - r) +
      'Q' + x2 + ',' + (y + h) + ' ' + (x2 - r) + ',' + (y + h) +
      'H' + x + 'Z';
  }

  function textFits(text, width, fontPx) {
    var size = fontPx || 11;
    return String(text || '').length * size * 0.58 <= width - 8;
  }

  function statusTone(pct) {
    if (!Number.isFinite(pct)) return 'unknown';
    if (pct >= 95) return 'tight';
    if (pct >= 85) return 'high';
    if (pct >= 70) return 'watch';
    return 'good';
  }

  function statusMeta(pct, reserved) {
    var tr = EMV.i18n ? EMV.i18n.t : function (key) { return key; };
    if (reserved) return { tone: 'reserved', icon: '◆', label: tr('Reserved / fixed') };
    var tone = statusTone(pct);
    if (tone === 'tight') return { tone: tone, icon: '▲', label: tr('Critical') };
    if (tone === 'high') return { tone: tone, icon: '▲', label: tr('High') };
    if (tone === 'watch') return { tone: tone, icon: '●', label: tr('Watch') };
    return { tone: 'good', icon: '✓', label: tr('Healthy') };
  }

  function setAttrs(node, attrs) {
    for (var key in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, key)) continue;
      if (attrs[key] === undefined || attrs[key] === null || attrs[key] === false) continue;
      node.setAttribute(key, attrs[key] === true ? '' : String(attrs[key]));
    }
  }

  EMV.dom = {
    $: $,
    clear: clear,
    create: create,
    svg: svg,
    svgText: svgText,
    fmtBytes: fmtBytes,
    fmtBytesExact: fmtBytesExact,
    fmtPct: fmtPct,
    fmtDelta: fmtDelta,
    hex: hex,
    clamp: clamp,
    debounce: debounce,
    ticks: defaultTicks,
    humanAddr: humanAddr,
    showTip: showTip,
    hideTip: hideTip,
    attachTooltip: attachTooltip,
    barPath: barPath,
    textFits: textFits,
    statusTone: statusTone,
    statusMeta: statusMeta,
    setAttrs: setAttrs
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
