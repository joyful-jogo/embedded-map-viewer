/*
 * Embedded Map Viewer - shared parsers
 *
 * This file is deliberately dependency-free and is loaded both as a classic
 * webview script and through require() in extension.js. It never touches the
 * DOM and never uses eval(), so untrusted map text cannot execute code.
 */
(function (root) {
  'use strict';

  var EMV = root.EMV || (root.EMV = {});
  var MAX_WARNINGS = 80;

  function stripBom(text) {
    if (typeof text !== 'string') return '';
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  function toNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    if (value === null || value === undefined || value === '') return 0;
    var s = String(value).replace(/,/g, '').replace(/_/g, '').trim();
    if (!s) return 0;
    if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
    var n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function uniqPush(list, value) {
    if (value && list.indexOf(value) === -1) list.push(value);
  }

  function normalizePath(p) {
    if (!p) return '';
    var s = String(p).replace(/\\/g, '/').replace(/\/+/g, '/');
    s = s.replace(/^\.\//, '');
    return s;
  }

  function baseName(p) {
    var s = normalizePath(p);
    var i = s.lastIndexOf('/');
    return i === -1 ? s : s.slice(i + 1);
  }

  function stripFileSuffix(name) {
    return String(name || '').replace(/\.(o|obj|a|lib)$/i, '');
  }

  /* ------------------------------------------------------------------ */
  /* Safe numeric expressions (0x..., 128K, 1M, + - * / and parentheses) */
  /* ------------------------------------------------------------------ */

  function tokenizeExpression(input) {
    var s = String(input || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
    var re = /\s*(0x[0-9a-f]+|\d+(?:\.\d+)?(?:[kmg]i?b?)?|<<|>>|[()+\-*/])/gi;
    var tokens = [];
    var match;
    var consumed = 0;
    while ((match = re.exec(s)) !== null) {
      if (match.index !== consumed && s.slice(consumed, match.index).trim() !== '') {
        return null;
      }
      tokens.push(match[1]);
      consumed = re.lastIndex;
    }
    if (s.slice(consumed).trim() !== '') return null;
    return tokens;
  }

  function unitMultiplier(unit) {
    var u = String(unit || '').toLowerCase();
    if (u === 'k' || u === 'kb' || u === 'kib') return 1024;
    if (u === 'm' || u === 'mb' || u === 'mib') return 1024 * 1024;
    if (u === 'g' || u === 'gb' || u === 'gib') return 1024 * 1024 * 1024;
    return 1;
  }

  function numberTokenValue(token) {
    var m = /^(0x[0-9a-f]+|\d+(?:\.\d+)?)([kmg]i?b?)?$/i.exec(token);
    if (!m) return null;
    var n = /^0x/i.test(m[1]) ? parseInt(m[1], 16) : Number(m[1]);
    return n * unitMultiplier(m[2]);
  }

  function evaluateExpression(input) {
    if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : null;
    if (input === null || input === undefined) return null;
    var trimmed = String(input).trim();
    if (!trimmed) return null;
    if (/^(0x[0-9a-f]+|\d+)$/i.test(trimmed)) return toNumber(trimmed);
    var tokens = tokenizeExpression(trimmed);
    if (!tokens || !tokens.length) return null;
    var pos = 0;

    function peek() { return tokens[pos]; }
    function next() { return tokens[pos++]; }

    function parsePrimary() {
      var t = next();
      if (t === undefined) return null;
      if (t === '(') {
        var v = parseAdd();
        if (v === null || next() !== ')') return null;
        return v;
      }
      var n = numberTokenValue(t);
      return n === null ? null : n;
    }

    function parseUnary() {
      var t = peek();
      if (t === '+' || t === '-') {
        next();
        var v = parseUnary();
        if (v === null) return null;
        return t === '-' ? -v : v;
      }
      return parsePrimary();
    }

    function parseMul() {
      var left = parseUnary();
      if (left === null) return null;
      while (peek() === '*' || peek() === '/') {
        var op = next();
        var right = parseUnary();
        if (right === null) return null;
        if (op === '/' && right === 0) return null;
        left = op === '*' ? left * right : left / right;
      }
      return left;
    }

    function parseAdd() {
      var left = parseMul();
      if (left === null) return null;
      while (peek() === '+' || peek() === '-') {
        var op = next();
        var right = parseMul();
        if (right === null) return null;
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }

    function parseShift() {
      var left = parseAdd();
      if (left === null) return null;
      while (peek() === '<<' || peek() === '>>') {
        var op = next();
        var right = parseAdd();
        if (right === null) return null;
        left = op === '<<' ? left * Math.pow(2, right) : Math.floor(left / Math.pow(2, right));
      }
      return left;
    }

    var result = parseShift();
    if (result === null || pos !== tokens.length) return null;
    return Math.round(result);
  }

  function parseSizeLiteral(value) {
    var n = evaluateExpression(value);
    return n === null || n < 0 ? null : n;
  }

  function parseHexValue(value) {
    var n = evaluateExpression(value);
    return n === null || n < 0 ? null : n;
  }

  function hex(value, width) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '0x0';
    var s = Math.max(0, Math.round(n)).toString(16).toUpperCase();
    if (width && s.length < width) s = '00000000'.slice(s.length) + s;
    return '0x' + s;
  }

  function isRamAddress(address) {
    var n = Number(address);
    return Number.isFinite(n) && n >= 0x20000000;
  }

  function sectionKind(section) {
    var n = String(section || '').toLowerCase();
    if (/ramfunc|\.fast|itcm/.test(n)) return 'ramfunc';
    if (/\.(bss|common|noinit|uninit)/.test(n)) return 'zi';
    if (/\.(data|rwdata)/.test(n)) return 'rw';
    if (/\.(rodata|const|rdata)/.test(n)) return 'ro';
    if (/^\.text|code/.test(n)) return 'code';
    return 'other';
  }

  function classifySection(name, type, attr) {
    var k = sectionKind(name);
    if (k !== 'other') return k;
    var t = String(type || '').toLowerCase();
    var a = String(attr || '').toLowerCase();
    if (t === 'code') return 'code';
    if (t === 'zero') return 'zi';
    if (t === 'data') return a === 'ro' ? 'ro' : 'rw';
    if (a === 'ro') return 'ro';
    if (a === 'zi') return 'zi';
    return 'rw';
  }

  function addWarning(analysis, message) {
    if (analysis.warnings.length < MAX_WARNINGS) analysis.warnings.push(message);
    else if (analysis.warnings.length === MAX_WARNINGS) analysis.warnings.push('Additional warnings were omitted.');
  }

  /* ------------------------------------------------------------------ */
  /* Keil ARMCC / ARMCLANG                                              */
  /* ------------------------------------------------------------------ */

  function parseComponentRow(line) {
    var m = /^\s*([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+(.+?)\s*$/.exec(line);
    if (!m) return null;
    var name = m[7].trim();
    if (!name || name === '-' || /^-+$/.test(name)) return null;
    if (/^(Object|Library Member|Library)\s+Totals\b/i.test(name)) return { aggregate: 'totals' };
    if (/^Grand\s+Totals\b/i.test(name)) {
      return {
        aggregate: 'grand',
        code: toNumber(m[1]),
        incData: toNumber(m[2]),
        ro: toNumber(m[3]),
        rw: toNumber(m[4]),
        zi: toNumber(m[5]),
        debug: toNumber(m[6])
      };
    }
    if (/^\(incl\./i.test(name)) return { aggregate: 'included' };
    if (/\bTotals\b/i.test(name)) return { aggregate: 'totals' };
    return {
      name: name,
      code: toNumber(m[1]),
      incData: toNumber(m[2]),
      ro: toNumber(m[3]),
      rw: toNumber(m[4]),
      zi: toNumber(m[5]),
      debug: toNumber(m[6])
    };
  }

  function componentTableType(line) {
    if (/Library\s+Member\s+Name\s*$/i.test(line)) return 'libraryMember';
    if (/Library\s+Name\s*$/i.test(line)) return 'library';
    if (/Object\s+Name\s*$/i.test(line)) return 'object';
    return '';
  }

  function parseLoadRegionHeader(line) {
    var m = /^\s*Load Region\s+(\S+)\s+\(([^)]*)\)/.exec(line);
    if (!m) return null;
    var body = m[2];
    var get = function (label) {
      var re = new RegExp(label + '\\s*:\\s*(0x[0-9a-fA-F]+)', 'i');
      var hit = re.exec(body);
      return hit ? parseInt(hit[1], 16) : null;
    };
    var compressed = /COMPRESSED\s*\[\s*(0x[0-9a-fA-F]+)\s*\]/i.exec(body);
    return {
      name: m[1],
      base: get('Base'),
      size: get('Size'),
      max: get('Max'),
      compressed: compressed ? parseInt(compressed[1], 16) : null,
      uninit: /\bUNINIT\b/i.test(body),
      empty: /\bEMPTY\b/i.test(body),
      raw: body
    };
  }

  function parseExecRegionHeader(line) {
    var m = /^\s*Execution Region\s+(\S+)\s+\(([^)]*)\)/.exec(line);
    if (!m) return null;
    var body = m[2];
    function grab(label) {
      var re = new RegExp(label + '\\s*:\\s*(0x[0-9a-fA-F]+)', 'i');
      var hit = re.exec(body);
      return hit ? parseInt(hit[1], 16) : null;
    }
    var execBase = grab('Exec base');
    if (execBase === null && /^\s*Base\s*:/i.test(body)) execBase = grab('Base');
    return {
      name: m[1],
      execBase: execBase,
      loadBase: grab('Load base'),
      size: grab('Size'),
      max: grab('Max'),
      uninit: /\bUNINIT\b/i.test(body),
      empty: /\bEMPTY\b/i.test(body),
      compressed: /COMPRESSED/i.test(body),
      raw: body
    };
  }

  function parseSectionLine(line) {
    var m = /^\s*(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+|-)\s+(0x[0-9a-fA-F]+)\s+(\w+)\s+(\w+)\s+(\d+)\s+(\*?)\s*(\S+)\s+(.+?)\s*$/.exec(line);
    if (!m) return null;
    return {
      execAddress: parseInt(m[1], 16),
      loadAddress: m[2] === '-' ? parseInt(m[1], 16) : parseInt(m[2], 16),
      size: parseInt(m[3], 16),
      type: m[4],
      attr: m[5],
      index: toNumber(m[6]),
      keep: m[7] === '*',
      name: m[8],
      object: m[9].trim()
    };
  }

  function looksLikeSourceFile(name) {
    return /\.(c|cc|cpp|cxx|s|asm|inc|h|hpp)$/i.test(String(name || '').trim());
  }

  function parseSymbolLine(line, scope) {
    var m = /^(.*?)\s+(0x[0-9a-fA-F]+)\s+(.+?)\s*$/.exec(line.trim());
    if (!m) return null;
    var name = m[1].trim();
    var address = parseInt(m[2], 16);
    var tokens = m[3].trim().split(/\s+/);
    var sizeIndex = -1;
    for (var i = 1; i < tokens.length; i += 1) {
      if (/^\d+$/.test(tokens[i])) { sizeIndex = i; break; }
    }
    if (sizeIndex < 0) return null;
    var type = tokens.slice(0, sizeIndex).join(' ');
    var size = toNumber(tokens[sizeIndex]);
    var objectToken = tokens[sizeIndex + 1] || '';
    if (!objectToken) return null;
    if (/^(ABSOLUTE|RELA|REL)$/i.test(objectToken)) return null;
    var object = objectToken;
    var section = '';
    var sectionMatch = /^(.*)(\(\.[^()]*\))$/.exec(objectToken);
    if (sectionMatch) {
      object = sectionMatch[1];
      section = sectionMatch[2].slice(1, -1);
    } else {
      var paren = /^(.+)\(([^()]*)\)$/.exec(objectToken);
      if (paren) {
        if (looksLikeSourceFile(paren[2]) || /\.(o|obj)$/i.test(paren[2])) object = objectToken;
        else { object = paren[1]; section = paren[2]; }
      }
    }
    if (!object || /^(ABSOLUTE|RELA|REL)$/i.test(object)) return null;
    return {
      name: name,
      address: address,
      type: type || 'Unknown',
      size: size,
      object: object,
      section: section,
      scope: scope
    };
  }

  function parseArmcc(text, scatter) {
    var analysis = createAnalysis('armcc');
    var lines = stripBom(text).split(/\r?\n/);
    var state = 'pre';
    var componentTable = '';
    var currentLoad = null;
    var currentExec = null;
    var buildCount = 0;

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (!line.trim()) continue;

      if (/^\s*Image component sizes\b/i.test(line)) {
        state = 'components';
        componentTable = '';
        continue;
      }
      if (/^\s*Memory Map of the image\b/i.test(line)) {
        state = 'memory';
        currentLoad = null;
        currentExec = null;
        continue;
      }
      if (/^\s*Image Symbol Table\b/i.test(line)) {
        state = 'symbols';
        continue;
      }
      if (/^\s*Removing Unused input sections\b/i.test(line)) {
        state = 'removed';
        continue;
      }
      if (/^\s*Cross Reference Table\b/i.test(line) || /^\s*Expanding File\b/i.test(line)) {
        state = 'other';
        continue;
      }

      // A copied region excerpt can start directly with its header.
      if (/^\s*(?:Load|Execution) Region\s+\S+\s+\(/.test(line)) state = 'memory';
      if (state === 'components') {
        var table = componentTableType(line);
        if (table) { componentTable = table; continue; }
        if (/^\s*Code\s*\(inc\.\s*data\)/i.test(line)) continue;
        var row = parseComponentRow(line);
        if (!row) continue;
        if (row.aggregate === 'grand') {
          analysis.componentGrand = row;
          continue;
        }
        if (row.aggregate) continue;
        if (!componentTable) componentTable = 'object';
        row.componentType = componentTable;
        var lm = /^(.*?)\(([^()]*)\)$/.exec(row.name);
        if (lm && /\.(a|lib)$/i.test(lm[1])) {
          row.libraryName = lm[1];
          row.memberName = lm[2];
        }
        analysis.components.push(row);
        if (componentTable === 'object') buildCount += 1;
        continue;
      }

      if (state === 'memory') {
        var load = parseLoadRegionHeader(line);
        if (load) {
          analysis.loadRegions.push(load);
          currentLoad = load;
          currentExec = null;
          continue;
        }
        var exec = parseExecRegionHeader(line);
        if (exec) {
          exec.loadRegion = currentLoad ? currentLoad.name : '';
          analysis.execRegions.push(exec);
          currentExec = exec;
          continue;
        }
        var pad = /^\s*(0x[\da-f]+)\s+(0x[\da-f]+|-)\s+(0x[\da-f]+)\s+PAD\b/i.exec(line);
        if (pad) {
          analysis.paddingBytes += parseInt(pad[3], 16);
          continue;
        }
        var section = parseSectionLine(line);
        if (!section) continue;
        if (currentExec) section.regionIndex = analysis.execRegions.length - 1;
        var execBase = currentExec && currentExec.execBase !== null ? currentExec.execBase : section.execAddress;
        var ram = isRamAddress(execBase);
        var lower = section.name.toLowerCase();
        var namedRamfunc = lower.indexOf('ramfunc') !== -1 || lower.indexOf('itcm') !== -1 ||
          /(^|[._-])fast([._-]|$)/.test(lower);
        var executableSection = /^(Code|Ven)$/i.test(section.type);
        var ramfunc = ram && (
          (namedRamfunc && executableSection) ||
          /^Ven$/i.test(section.type) ||
          (/^Code$/i.test(section.type) && /^RO$/i.test(section.attr))
        );
        var reserved = !!(currentExec && currentExec.uninit) || /(^|[._])(noinit|uninit|retention|reserved)([._]|$)/i.test(section.name);
        section.region = currentExec ? currentExec.name : '';
        section.loadRegion = currentLoad ? currentLoad.name : '';
        section.execRegionBase = execBase;
        section.execInRam = ram;
        section.ramfunc = ramfunc;
        section.reserved = reserved;
        section.kind = classifySection(section.name, section.type, section.attr);
        section.debug = /^\.debug|^\.comment|^\.ARM\.attributes/i.test(section.name);
        analysis.sections.push(section);
        continue;
      }

      if (state === 'symbols') {
        if (/^\s*(Local Symbols|Global Symbols)\b/i.test(line)) {
          analysis.symbolScope = /Global/i.test(line) ? 'global' : 'local';
          continue;
        }
        if (/^\s*Symbol Name\s+Value\b/i.test(line)) continue;
        var symbol = parseSymbolLine(line, analysis.symbolScope || 'local');
        if (!symbol) continue;
        if (/^Number$/i.test(symbol.type) && looksLikeSourceFile(symbol.name)) {
          var obj = symbol.object;
          if (obj && !analysis.sourceFilesByObject[obj]) {
            analysis.sourceFilesByObject[obj] = normalizePath(symbol.name);
            analysis.sourceFiles.push({ object: obj, path: normalizePath(symbol.name) });
          }
          continue;
        }
        if (/^\$[a-z]/.test(symbol.name)) continue;
        if (/^(Section|File)$/i.test(symbol.type)) continue;
        analysis.symbols.push(symbol);
        continue;
      }

      if (state === 'removed') {
        var rm = /Removing\s+(.+?)\(\s*(\.[^()]*|COMMON|[A-Za-z_][^()]*)\s*\),\s*\(\s*([\d,]+)\s+bytes\s*\)/i.exec(line);
        if (rm) {
          var removed = {
            object: rm[1].trim(),
            section: rm[2].trim(),
            bytes: toNumber(rm[3])
          };
          analysis.removed.push(removed);
          analysis.removedTotal += removed.bytes;
          var key = removed.object;
          if (!analysis.removedByObject[key]) analysis.removedByObject[key] = { bytes: 0, sections: 0 };
          analysis.removedByObject[key].bytes += removed.bytes;
          analysis.removedByObject[key].sections += 1;
          continue;
        }
        var rt = /(\d+)\s+unused\s+section\(s\)\s+\(total\s+([\d,]+)\s+bytes\)/i.exec(line);
        if (rt) {
          analysis.removedDeclaredTotal = toNumber(rt[2]);
          analysis.removedDeclaredCount = toNumber(rt[1]);
        }
      }
    }

    parseArmccBottomTotals(analysis, lines);
    classifyReservations(analysis, scatter);
    finalizeArmcc(analysis, scatter);
    return analysis;
  }

  function parseArmccBottomTotals(analysis, lines) {
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (/\bTotal\s+RO\s+Size\b/i.test(line)) {
        var ro = /Total\s+RO\s+Size[^0-9]*([0-9][0-9,]*)/i.exec(line);
        if (ro) analysis.reported.ro = toNumber(ro[1]);
      } else if (/\bTotal\s+RW\s+Size\b/i.test(line)) {
        var rw = /Total\s+RW\s+Size[^0-9]*([0-9][0-9,]*)/i.exec(line);
        if (rw) analysis.reported.rw = toNumber(rw[1]);
      } else if (/\bTotal\s+ROM\s+Size\b/i.test(line)) {
        var rom = /Total\s+ROM\s+Size[^0-9]*([0-9][0-9,]*)/i.exec(line);
        if (rom) analysis.reported.rom = toNumber(rom[1]);
      }
    }
  }

  function isActiveComponent(component) {
    return component.componentType === 'object' || component.componentType === 'libraryMember';
  }

  function classifyReservations(a, scatter) {
    var groups = a.execRegions.map(function () { return []; });
    a.sections.forEach(function (s) {
      if (groups[s.regionIndex]) groups[s.regionIndex].push(s);
    });
    var excluded = new Map();
    a.execRegions.forEach(function (er, i) {
      var rows = groups[i];
      var script = scatter && scatter.regions && scatter.regions.find(function (r) {
        return r.name === er.name && r.base === er.execBase;
      });
      // Never treat an arbitrary anonymous object, or an entire mixed region, as EMPTY.
      var placeholder = rows.length === 1 && rows[0].object === 'anon$$obj.o' &&
        rows[0].name === er.name + '.bss' && /^Zero$/i.test(rows[0].type) &&
        rows[0].execAddress === er.execBase && rows[0].size === er.size;
      er.empty = !!(er.empty || placeholder || (script && script.empty));
      er.uninit = !!(er.uninit || (script && script.uninit));
      er.reserved = er.empty || er.uninit;
      if (script && (!er.max || er.max === 0xffffffff)) {
        er.max = script.size;
        er.limitSource = script.source;
      }
      if (er.max === 0xffffffff) er.max = null;
      if (!er.reserved) return;
      rows.forEach(function (row) {
        row.reserved = true;
        if (!er.empty || row.kind !== 'zi') return;
        row.placeholder = true;
        excluded.set(row.object, (excluded.get(row.object) || 0) + row.size);
      });
    });
    // Keep other contributions from the same generated object intact.
    a.components = a.components.filter(function (row) {
      var n = excluded.get(row.name);
      if (!n || !row.zi || !isActiveComponent(row)) return true;
      var remove = Math.min(n, row.zi);
      excluded.set(row.name, n - remove);
      row.zi -= remove;
      return row.zi || row.rw || row.ro || row.code;
    });
  }

  function ramUsage(t) {
    return Number.isFinite(t.physicalRam) ? t.physicalRam : (t.ramWithRamfunc || t.ram || 0);
  }

  // Count each address once. A region's Size includes alignment and RAM code.
  // Max limits the allocation, and only represents occupied bytes for fixed slots.
  function measureRam(a) {
    var events = [];
    a.ramSpans = [];
    var hasSpan = false;
    a.regions.forEach(function (r) {
      if (r.type !== 'exec' || !r.inRam || !Number.isFinite(r.base)) return;
      var size = r.reserved ? r.reservedBytes : r.size;
      if (r.hasSize && !r.reserved) hasSpan = true;
      if (!size) return;
      events.push([r.base, r.reserved ? 0 : 1, r.reserved ? 1 : 0],
        [r.base + size, r.reserved ? 0 : -1, r.reserved ? -1 : 0]);
    });
    events.sort(function (a, b) { return a[0] - b[0]; });
    var prev = 0, live = 0, slots = 0, used = 0, reserved = 0;
    events.forEach(function (event) {
      if (event[0] > prev && (live || slots)) {
        a.ramSpans.push({ start: prev, end: event[0], reserved: !live });
      }
      if (live) used += event[0] - prev;
      else if (slots) reserved += event[0] - prev;
      prev = event[0];
      live += event[1];
      slots += event[2];
    });
    var t = a.totals;
    t.reservedRam = reserved;
    if (hasSpan || events.length) t.physicalRam = used;
    else if (Number.isFinite(a.reported.rw)) t.physicalRam = a.reported.rw + t.ramfunc;
  }

  function finalizeArmcc(analysis, scatter) {
    var active = analysis.components.filter(isActiveComponent);
    if (!active.length) {
      active = analysis.components.slice();
    }
    analysis.activeComponents = active;
    sumComponents(analysis, active);

    if (!analysis.totals.rom && analysis.reported.rom) {
      analysis.totals.rom = analysis.reported.rom;
      analysis.totals.romReportedOnly = true;
    }
    if (analysis.componentGrand && !active.length && !analysis.sections.some(function (s) { return s.placeholder; })) {
      analysis.totals.code = analysis.componentGrand.code;
      analysis.totals.ro = analysis.componentGrand.ro;
      analysis.totals.rw = analysis.componentGrand.rw;
      analysis.totals.zi = analysis.componentGrand.zi;
      analysis.totals.rom = analysis.totals.code + analysis.totals.ro + analysis.totals.rw;
      analysis.totals.ram = analysis.totals.rw + analysis.totals.zi;
    }

    var compressed = 0;
    for (var i = 0; i < analysis.loadRegions.length; i += 1) {
      if (analysis.loadRegions[i].compressed) compressed = Math.max(compressed, analysis.loadRegions[i].compressed);
    }
    analysis.totals.compressed = compressed;
    analysis.totals.ramfunc = analysis.sections.reduce(function (sum, s) { return sum + (s.ramfunc ? s.size : 0); }, 0);
    analysis.totals.ramWithRamfunc = analysis.totals.ram + analysis.totals.ramfunc;

    if (analysis.reported.rom && analysis.totals.rom && Math.abs(analysis.reported.rom - analysis.totals.rom) > Math.max(64, analysis.reported.rom * 0.02)) {
      addWarning(analysis, 'Computed ROM (' + analysis.totals.rom + ' B) differs from the map summary (' + analysis.reported.rom + ' B). The Image component rows are authoritative for the breakdown.');
    }
    if (analysis.removedDeclaredTotal && analysis.removedTotal && analysis.removedDeclaredTotal !== analysis.removedTotal) {
      addWarning(analysis, 'Removed-section total (' + analysis.removedTotal + ' B) differs from the linker total (' + analysis.removedDeclaredTotal + ' B).');
    }

    var t = analysis.totals;
    t.componentRom = t.code + t.ro + t.rw;
    if (!t.rom && !Number.isFinite(analysis.reported.rom)) {
      t.rom = analysis.loadRegions.reduce(function (n, r) {
        return n + (r.uninit || isRamAddress(r.base) ? 0 : (r.size || 0));
      }, 0);
      if (!t.rom) t.rom = analysis.execRegions.reduce(function (n, r) {
        return n + (r.reserved || isRamAddress(r.execBase) ? 0 : (r.size || 0));
      }, 0);
    }
    if (Number.isFinite(analysis.reported.rom)) t.rom = analysis.reported.rom;
    buildSourceAssociations(analysis);
    deriveArmccMemory(analysis, scatter);
    buildRegions(analysis);
    measureRam(analysis);
    analysis.modules = buildModules(analysis);
    analysis.fileCount = analysis.modules.length;
    analysis.builds = [];
    var build = analysis.totals;
    if (build.rom || ramUsage(build)) {
      analysis.builds.push({
        label: 'Current map',
        rom: build.rom,
        ram: ramUsage(build),
        code: build.code,
        ro: build.ro,
        rw: build.rw,
        zi: build.zi
      });
    }
  }

  function sumComponents(analysis, components) {
    var t = analysis.totals;
    t.code = 0; t.incData = 0; t.ro = 0; t.rw = 0; t.zi = 0; t.debug = 0;
    for (var i = 0; i < components.length; i += 1) {
      t.code += components[i].code || 0;
      t.incData += components[i].incData || 0;
      t.ro += components[i].ro || 0;
      t.rw += components[i].rw || 0;
      t.zi += components[i].zi || 0;
      t.debug += components[i].debug || 0;
    }
    t.rom = t.code + t.ro + t.rw;
    t.ram = t.rw + t.zi;
  }

  function buildSourceAssociations(analysis) {
    for (var o in analysis.sourceFilesByObject) {
      if (!Object.prototype.hasOwnProperty.call(analysis.sourceFilesByObject, o)) continue;
    }
    for (var i = 0; i < analysis.sections.length; i += 1) {
      analysis.sections[i].sourceFile = analysis.sourceFilesByObject[analysis.sections[i].object] || '';
    }
    for (var s = 0; s < analysis.symbols.length; s += 1) {
      analysis.symbols[s].sourceFile = analysis.sourceFilesByObject[analysis.symbols[s].object] || '';
    }
  }

  function deriveArmccMemory(analysis, scatter) {
    var flash = null;
    var ram = null;
    for (var i = 0; i < analysis.loadRegions.length; i += 1) {
      var lr = analysis.loadRegions[i];
      if (lr.base === null) continue;
      if (isRamAddress(lr.base)) continue;
      if (lr.max === 0xffffffff) lr.max = null;
      var span = lr.max || 0;
      if (!flash) {
        flash = { name: lr.name, base: lr.base, end: lr.base + span, size: span, attributes: 'xr', source: 'map load region' };
      } else {
        var flashStart = Math.min(flash.base, lr.base);
        var flashEnd = Math.max(flash.end, lr.base + span);
        flash.base = flashStart;
        flash.end = flashEnd;
        flash.size = flashEnd - flashStart;
      }
    }
    for (var e = 0; e < analysis.execRegions.length; e += 1) {
      var er = analysis.execRegions[e];
      if (er.execBase === null) continue;
      if (!isRamAddress(er.execBase)) {
        if (!flash || (!flash.size && er.max)) {
          flash = { name: er.name, base: er.execBase, size: er.max || 0, attributes: 'xr', source: er.limitSource || 'map execution region' };
        }
        continue;
      }
      var rspan = er.max || 0;
      if (!ram) {
        ram = { name: er.name, base: er.execBase, end: er.execBase + rspan, size: rspan, attributes: 'xrw', source: er.limitSource || 'map execution region' };
      } else {
        var ramStart = Math.min(ram.base, er.execBase);
        var ramEnd = Math.max(ram.end, er.execBase + rspan);
        ram.base = ramStart;
        ram.end = ramEnd;
        ram.size = ramEnd - ramStart;
      }
    }
    if (flash) { flash.name = 'FLASH'; delete flash.end; analysis.memory.flash = flash; }
    if (ram) { ram.name = 'SRAM'; delete ram.end; analysis.memory.ram = ram; }
    if (scatter) {
      ['flash', 'ram'].forEach(function (key) {
        var candidate = scatter[key], current = analysis.memory[key];
        if (candidate && (!current || (!current.size && candidate.base === current.base))) {
          analysis.memory[key] = candidate;
        }
      });
    }
    analysis.memory.regions = analysis.memory.regions.concat(analysis.loadRegions.map(function (r) {
      return { name: r.name, base: r.base, size: r.max || r.size || 0, attributes: 'xr', source: 'load region', reserved: r.uninit };
    }));
    analysis.memory.regions = analysis.memory.regions.concat(analysis.execRegions.map(function (r) {
      return { name: r.name, base: r.execBase, size: r.max || r.size || 0, attributes: isRamAddress(r.execBase) ? 'xrw' : 'xr', source: 'execution region', reserved: r.reserved };
    }));
  }

  function buildRegions(analysis) {
    var regions = [];
    for (var i = 0; i < analysis.loadRegions.length; i += 1) {
      var lr = analysis.loadRegions[i];
      regions.push({
        name: lr.name,
        type: 'load',
        base: lr.base,
        loadBase: lr.base,
        size: lr.size || 0,
        max: lr.max || 0,
        reserved: lr.uninit || lr.empty,
        compressed: lr.compressed || 0
      });
    }
    for (var e = 0; e < analysis.execRegions.length; e += 1) {
      var er = analysis.execRegions[e];
      regions.push({
        name: er.name,
        type: 'exec',
        base: er.execBase,
        loadBase: er.loadBase,
        size: er.reserved ? 0 : (er.size || 0),
        hasSize: Number.isFinite(er.size),
        reservedBytes: er.reserved ? Math.max(er.max || 0, er.size || 0) : 0,
        max: er.max || 0,
        reserved: er.reserved,
        inRam: isRamAddress(er.execBase)
      });
    }
    analysis.regions = regions;
  }

  function buildModules(analysis) {
    var byName = Object.create(null);
    var modules = [];
    var active = analysis.activeComponents && analysis.activeComponents.length ? analysis.activeComponents : analysis.components;
    if (active && active.length) {
      for (var i = 0; i < active.length; i += 1) {
        var c = active[i];
        if (!c.name) continue;
        var key = c.componentType + '\u0000' + c.name;
        if (byName[key]) continue;
        var module = {
          name: c.name,
          componentType: c.componentType || 'object',
          library: c.libraryName || '',
          member: c.memberName || '',
          code: c.code || 0,
          incData: c.incData || 0,
          ro: c.ro || 0,
          rw: c.rw || 0,
          zi: c.zi || 0,
          debug: c.debug || 0,
          ramfunc: 0,
          removed: 0,
          address: null,
          sourcePath: analysis.sourceFilesByObject[c.name] || '',
          sections: [],
          symbolCount: 0,
          sectionCount: 0
        };
        module.rom = module.code + module.ro + module.rw;
        module.ram = module.rw + module.zi;
        module.footprint = module.rom + module.ram;
        byName[key] = module;
        modules.push(module);
      }
    }

    /* GCC and partially-specified maps: synthesize components by object. */
    if (!modules.length && analysis.sections.length) {
      var secMap = Object.create(null);
      for (var s = 0; s < analysis.sections.length; s += 1) {
        var sec = analysis.sections[s];
        if (sec.debug || sec.placeholder) continue;
        var obj = sec.object || '(unknown)';
        if (!secMap[obj]) {
          secMap[obj] = {
            name: obj,
            componentType: 'object',
            code: 0,
            incData: 0,
            ro: 0,
            rw: 0,
            zi: 0,
            debug: 0,
            ramfunc: 0,
            removed: 0,
            address: null,
            sourcePath: analysis.sourceFilesByObject[obj] || '',
            sections: [],
            symbolCount: 0,
            sectionCount: 0,
            library: '',
            member: ''
          };
          modules.push(secMap[obj]);
        }
        var m = secMap[obj];
        if (sec.kind === 'code' || sec.kind === 'ramfunc') m.code += sec.size;
        else if (sec.kind === 'ro') m.ro += sec.size;
        else if (sec.kind === 'rw') m.rw += sec.size;
        else if (sec.kind === 'zi') m.zi += sec.size;
        if (sec.ramfunc) m.ramfunc += sec.size;
      }
    }

    var names = Object.create(null);
    for (var j = 0; j < modules.length; j += 1) names[modules[j].name] = modules[j];

    for (var k = 0; k < analysis.sections.length; k += 1) {
      var section = analysis.sections[k];
      if (section.debug || section.placeholder) continue;
      var target = names[section.object];
      if (target) {
        target.sections.push(section);
        target.sectionCount += 1;
        if (section.ramfunc) target.ramfunc += section.size;
        var candidate = Number.isFinite(section.loadAddress) && !isRamAddress(section.loadAddress) ? section.loadAddress : section.execAddress;
        if (Number.isFinite(candidate) && (target.address === null || candidate < target.address)) target.address = candidate;
      }
    }
    for (var q = 0; q < analysis.symbols.length; q += 1) {
      var sym = analysis.symbols[q];
      var owner = names[sym.object];
      if (owner) owner.symbolCount += 1;
    }
    for (var r = 0; r < modules.length; r += 1) {
      var mod = modules[r];
      var removed = analysis.removedByObject[mod.name];
      mod.removed = removed ? removed.bytes : 0;
      if (mod.rom === undefined) mod.rom = mod.code + mod.ro + mod.rw;
      if (mod.ram === undefined) mod.ram = mod.rw + mod.zi;
      mod.footprint = mod.rom + mod.ram;
      if (!mod.sourcePath) mod.sourcePath = sourceForObject(analysis, mod.name);
    }
    modules.sort(function (a, b) { return b.footprint - a.footprint || b.rom - a.rom || a.name.localeCompare(b.name); });
    return modules;
  }

  function sourceForObject(analysis, object) {
    if (analysis.sourceFilesByObject[object]) return analysis.sourceFilesByObject[object];
    var base = baseName(object);
    for (var key in analysis.sourceFilesByObject) {
      if (!Object.prototype.hasOwnProperty.call(analysis.sourceFilesByObject, key)) continue;
      if (baseName(key) === base) return analysis.sourceFilesByObject[key];
    }
    return '';
  }

  /* ------------------------------------------------------------------ */
  /* GNU LD: linker script, memory configuration and memory map         */
  /* ------------------------------------------------------------------ */

  function parseLinkerScript(text, sourceName) {
    var source = stripBom(text)
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ');
    var memory = [];
    var start = source.search(/\bMEMORY\s*\{/i);
    if (start !== -1) {
      var open = source.indexOf('{', start);
      var depth = 0;
      var end = -1;
      for (var i = open; i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
          depth -= 1;
          if (depth === 0) { end = i; break; }
        }
      }
      if (end > open) {
        var body = source.slice(open + 1, end);
        var re = /([A-Za-z_.$][\w.$]*)\s*(?:\(([^)]*)\))?\s*:\s*(?:ORIGIN|org|o)\s*=\s*([^,]+?)\s*,\s*(?:LENGTH|len|l)\s*=\s*(.+?)(?=\s+[A-Za-z_.$][\w.$]*\s*(?:\([^)]*\))?\s*:\s*(?:ORIGIN|org|o)\s*=|$)/gis;
        var m;
        while ((m = re.exec(body)) !== null) {
          var base = parseSizeLiteral(m[3]);
          var length = parseSizeLiteral(m[4]);
          if (base === null || length === null) continue;
          memory.push({
            name: m[1],
            attributes: (m[2] || '').trim(),
            base: base,
            size: length,
            source: sourceName || 'linker script'
          });
        }
      }
    }
    var analysis = createAnalysis('linker');
    analysis.linkerScript = sourceName || '';
    analysis.memory.regions = memory;
    applyMemoryRegions(analysis, memory);
    analysis.sections = [];
    analysis.modules = [];
    if (!memory.length) addWarning(analysis, 'No MEMORY regions could be parsed from this linker script.');
    return analysis;
  }

  function parseScatterFile(text, sourceName) {
    var source = stripBom(text).replace(/;.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ' ');
    var analysis = createAnalysis('scatter');
    analysis.linkerScript = sourceName || '';
    var re = /([A-Za-z_.$][\w.$]*)\s+(0x[\da-f]+|\d+)\s+(?:(UNINIT|EMPTY)\s+)?(-?(?:0x[\da-f]+|\d+[km]?))\s*\{/gi;
    var m;
    var flash = null;
    while ((m = re.exec(source)) !== null) {
      var base = toNumber(m[2]);
      var length = evaluateExpression(m[4]);
      if (!length || Math.abs(length) >= 0xffffffff) continue;
      if (length < 0) base += length;
      var size = Math.abs(length);
      var reserved = !!m[3];
      var region = {
        name: m[1],
        base: base,
        size: size,
        attributes: isRamAddress(base) ? 'xrw' : 'xr',
        source: sourceName || 'scatter file',
        reserved: reserved,
        empty: /^EMPTY$/i.test(m[3]),
        uninit: /^UNINIT$/i.test(m[3])
      };
      analysis.memory.regions.push(region);
      analysis.scatterRegions.push(region);
      if (!flash && !isRamAddress(base) && !reserved) flash = region;
      if (isRamAddress(base) && (!analysis.memory.ram || size > analysis.memory.ram.size)) {
        analysis.memory.ram = { name: region.name, base: base, size: size, attributes: 'xrw', source: region.source };
      }
    }
    if (flash) analysis.memory.flash = { name: flash.name, base: flash.base, size: flash.size, attributes: 'xr', source: flash.source };
    analysis.regions = analysis.scatterRegions.map(function (r) {
      return { name: r.name, base: r.base, type: 'exec', inRam: isRamAddress(r.base),
        size: 0, max: r.size, reserved: r.reserved, reservedBytes: r.reserved ? r.size : 0 };
    });
    measureRam(analysis);
    analysis.sections = [];
    analysis.modules = [];
    if (!analysis.memory.regions.length) addWarning(analysis, 'No load/execution regions could be parsed from this scatter file.');
    return analysis;
  }

  function applyMemoryRegions(analysis, memory) {
    var flash = null;
    var ram = null;
    for (var i = 0; i < memory.length; i += 1) {
      var region = memory[i];
      var attrs = String(region.attributes || '').toLowerCase();
      var executable = attrs.indexOf('x') !== -1;
      var ramCandidate = isRamAddress(region.base) || (attrs.indexOf('w') !== -1 && !executable);
      if (ramCandidate) {
        if (!ram || region.size > ram.size) {
          ram = { name: region.name, base: region.base, size: region.size, attributes: attrs || 'xrw', source: region.source || 'memory configuration' };
        }
      } else if (!flash || region.size > flash.size) {
        flash = { name: region.name, base: region.base, size: region.size, attributes: attrs || 'xr', source: region.source || 'memory configuration' };
      }
    }
    if (flash) analysis.memory.flash = flash;
    if (ram) analysis.memory.ram = ram;
  }

  function parseGnuMemoryConfiguration(lines) {
    var regions = [];
    var active = false;
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (/^\s*Memory Configuration\b/i.test(line)) { active = true; continue; }
      if (!active) continue;
      if (/^\s*Linker script and memory map\b/i.test(line)) break;
      if (/^\s*Name\s+Origin\s+Length/i.test(line)) continue;
      if (!line.trim()) continue;
      var m = /^\s*([^\s*]\S*)\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)\s*(\S*)\s*$/.exec(line);
      if (!m) {
        if (/^\s*\*default\*/i.test(line)) continue;
        if (regions.length && !/^\s+\S/.test(line)) active = false;
        continue;
      }
      if (/^\*default\*$/i.test(m[1])) continue;
      regions.push({
        name: m[1],
        base: parseInt(m[2], 16),
        size: parseInt(m[3], 16),
        attributes: m[4] || '',
        source: 'map memory configuration'
      });
    }
    return regions;
  }

  function parseGnuMap(text) {
    var analysis = createAnalysis('gcc');
    var lines = stripBom(text).split(/\r?\n/);
    var memoryRegions = parseGnuMemoryConfiguration(lines);
    analysis.memory.regions = memoryRegions;
    applyMemoryRegions(analysis, memoryRegions);

    var inMap = false;
    var outputSections = [];
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      if (/^\s*Linker script and memory map\b/i.test(line)) { inMap = true; continue; }
      if (!inMap) continue;
      if (/^\s*(Cross Reference Table|Memory Configuration)\b/i.test(line)) break;
      if (!line.trim()) continue;

      var input = /^\s+(\.[^\s]+)\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)\s+(.+?)\s*$/.exec(line);
      if (input) {
        var object = input[4].trim();
        var loadPart = /\s+load address\s+0x[0-9a-fA-F]+/i.exec(object);
        if (loadPart) object = object.slice(0, loadPart.index).trim();
        if (/^(\.debug|\.comment|\.ARM\.attributes|\.note)/i.test(input[1])) continue;
        if (object.indexOf('*(') === 0 || object === '*fill*' || object.indexOf('0x') === 0) continue;
        if (!/\.(o|obj)(\b|\)|$)/i.test(object) && !/\.(a|lib)\([^)]*\.(o|obj)\)$/i.test(object)) continue;
        var addr = parseInt(input[2], 16);
        var size = parseInt(input[3], 16);
        if (!size) continue;
        var kind = classifySection(input[1], '', '');
        var inRam = isRamAddress(addr);
        var ramfunc = inRam && /ramfunc|\.fast|itcm/i.test(input[1]);
        var section = {
          name: input[1],
          object: object,
          execAddress: addr,
          loadAddress: addr,
          size: size,
          type: kind === 'code' ? 'Code' : (kind === 'zi' ? 'Zero' : 'Data'),
          attr: kind === 'ro' || kind === 'code' || kind === 'ramfunc' ? 'RO' : (kind === 'zi' ? 'ZI' : 'RW'),
          kind: kind,
          ramfunc: ramfunc,
          reserved: /noinit|uninit|retention|reserved/i.test(input[1]),
          execInRam: inRam,
          debug: false,
          region: inRam ? (analysis.memory.ram ? analysis.memory.ram.name : 'RAM') : (analysis.memory.flash ? analysis.memory.flash.name : 'FLASH'),
          sourceFile: ''
        };
        analysis.sections.push(section);
        continue;
      }

      var output = /^\s*(\.[^\s]+)\s+(0x[0-9a-fA-F]+)\s+(0x[0-9a-fA-F]+)\s*$/.exec(line);
      if (output) outputSections.push({ name: output[1], address: parseInt(output[2], 16), size: parseInt(output[3], 16) });
    }
    analysis.outputSections = outputSections;
    finalizeGnu(analysis);
    return analysis;
  }

  function finalizeGnu(analysis) {
    var code = 0, ro = 0, rw = 0, zi = 0;
    for (var i = 0; i < analysis.sections.length; i += 1) {
      var s = analysis.sections[i];
      if (s.kind === 'code' || s.kind === 'ramfunc') code += s.size;
      else if (s.kind === 'ro') ro += s.size;
      else if (s.kind === 'rw') rw += s.size;
      else if (s.kind === 'zi') zi += s.size;
    }
    var t = analysis.totals;
    t.code = code; t.ro = ro; t.rw = rw; t.zi = zi;
    t.rom = code + ro + rw;
    t.ram = rw + zi;
    t.ramfunc = analysis.sections.reduce(function (sum, s) { return sum + (s.ramfunc ? s.size : 0); }, 0);
    t.ramWithRamfunc = t.ram + t.ramfunc;

    if (analysis.memory.flash && !analysis.memory.flash.used) {
      analysis.memory.flash.used = analysis.sections.reduce(function (sum, s) {
        return sum + (!s.execInRam && !s.debug ? s.size : 0);
      }, 0);
    }
    if (analysis.memory.ram && !analysis.memory.ram.used) {
      analysis.memory.ram.used = analysis.sections.reduce(function (sum, s) {
        return sum + (s.execInRam && !s.debug ? s.size : 0);
      }, 0);
    }
    analysis.regions = (analysis.memory.regions || []).map(function (r) {
      var inRam = isRamAddress(r.base) || (String(r.attributes).toLowerCase().indexOf('w') !== -1 && String(r.attributes).toLowerCase().indexOf('x') === -1);
      var used = 0;
      for (var j = 0; j < analysis.sections.length; j += 1) {
        var sec = analysis.sections[j];
        if (sec.debug) continue;
        if (inRam === sec.execInRam) used += sec.size;
      }
      return {
        name: r.name,
        type: 'memory',
        base: r.base,
        size: used,
        max: r.size,
        reserved: !!r.reserved,
        inRam: inRam
      };
    });

    buildSourceAssociations(analysis);
    analysis.modules = buildModules(analysis);
    analysis.fileCount = analysis.modules.length;
    analysis.builds = [];
    if (t.rom || t.ram) {
      analysis.builds.push({ label: 'Current map', rom: t.rom, ram: t.ram, code: t.code, ro: t.ro, rw: t.rw, zi: t.zi });
    }
    if (!analysis.sections.length) addWarning(analysis, 'No input-section rows with object files were found in the GNU memory map.');
  }

  /* ------------------------------------------------------------------ */
  /* Build logs and CSV fallback                                        */
  /* ------------------------------------------------------------------ */

  function parseBuildLog(text) {
    var lines = stripBom(text).split(/\r?\n/);
    var analysis = createAnalysis('build-log');
    var re = /Program\s+Size:\s*Code\s*=\s*([\d,]+)\s+RO-data\s*=\s*([\d,]+)\s+RW-data\s*=\s*([\d,]+)\s+ZI-data\s*=\s*([\d,]+)/gi;
    for (var i = 0; i < lines.length; i += 1) {
      re.lastIndex = 0;
      var m = re.exec(lines[i]);
      if (!m) continue;
      var code = toNumber(m[1]), ro = toNumber(m[2]), rw = toNumber(m[3]), zi = toNumber(m[4]);
      var label = '';
      var time = '';
      for (var back = Math.max(0, i - 4); back <= i; back += 1) {
        var stamp = /(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2})/.exec(lines[back]);
        if (stamp) { time = stamp[1]; break; }
      }
      if (time) label = time;
      else label = 'Build ' + (analysis.builds.length + 1);
      analysis.builds.push({
        label: label,
        time: time,
        code: code,
        ro: ro,
        rw: rw,
        zi: zi,
        rom: code + ro + rw,
        ram: rw + zi,
        line: i + 1
      });
    }
    if (!analysis.builds.length) return null;
    var last = analysis.builds[analysis.builds.length - 1];
    analysis.totals.code = last.code;
    analysis.totals.ro = last.ro;
    analysis.totals.rw = last.rw;
    analysis.totals.zi = last.zi;
    analysis.totals.rom = last.rom;
    analysis.totals.ram = last.ram;
    analysis.modules = [];
    analysis.sections = [];
    analysis.reported.rom = last.rom;
    analysis.kind = 'build-log';
    analysis.labels = { primary: 'Build log', note: analysis.builds.length + ' build(s) parsed' };
    return analysis;
  }

  function splitCsvLine(line, delimiter) {
    var cells = [];
    var current = '';
    var quoted = false;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { current += '"'; i += 1; }
        else if (ch === '"') quoted = false;
        else current += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { cells.push(current); current = ''; }
      else current += ch;
    }
    cells.push(current);
    return cells;
  }

  function parseCsvMap(text) {
    var lines = stripBom(text).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lines.length < 2) return null;
    var delimiter = ',';
    if (lines[0].indexOf('\t') !== -1) delimiter = '\t';
    else if (lines[0].indexOf(';') !== -1 && lines[0].indexOf(',') === -1) delimiter = ';';
    var header = splitCsvLine(lines[0], delimiter).map(function (h) { return h.trim().toLowerCase(); });
    var find = function (names) {
      for (var i = 0; i < header.length; i += 1) {
        for (var j = 0; j < names.length; j += 1) {
          if (header[i] === names[j] || header[i].indexOf(names[j]) !== -1) return i;
        }
      }
      return -1;
    };
    var iName = find(['module', 'object', 'name', 'file', 'symbol']);
    var iCode = find(['code']);
    var iRo = find(['ro data', 'ro-data', 'rodata', 'ro']);
    var iRw = find(['rw data', 'rw-data', 'rwdata', 'rw']);
    var iZi = find(['zi data', 'zi-data', 'zidata', 'bss', 'zi']);
    if (iName < 0 || (iCode < 0 && iRo < 0 && iRw < 0 && iZi < 0)) return null;
    var analysis = createAnalysis('csv');
    for (var n = 1; n < lines.length; n += 1) {
      var cells = splitCsvLine(lines[n], delimiter);
      var row = {
        name: (cells[iName] || '').trim(),
        componentType: 'object',
        code: iCode >= 0 ? toNumber(cells[iCode]) : 0,
        incData: 0,
        ro: iRo >= 0 ? toNumber(cells[iRo]) : 0,
        rw: iRw >= 0 ? toNumber(cells[iRw]) : 0,
        zi: iZi >= 0 ? toNumber(cells[iZi]) : 0,
        debug: 0
      };
      if (!row.name || /^total/i.test(row.name)) continue;
      analysis.components.push(row);
    }
    analysis.activeComponents = analysis.components;
    sumComponents(analysis, analysis.activeComponents);
    analysis.modules = buildModules(analysis);
    analysis.builds = [];
    if (analysis.totals.rom || analysis.totals.ram) {
      analysis.builds.push({ label: 'CSV snapshot', rom: analysis.totals.rom, ram: analysis.totals.ram, code: analysis.totals.code, ro: analysis.totals.ro, rw: analysis.totals.rw, zi: analysis.totals.zi });
    }
    return analysis;
  }

  function parseGenericTable(text) {
    var analysis = createAnalysis('table');
    var lines = stripBom(text).split(/\r?\n/);
    for (var i = 0; i < lines.length; i += 1) {
      var row = parseComponentRow(lines[i]);
      if (!row) continue;
      if (row.aggregate === 'grand') {
        analysis.componentGrand = row;
        continue;
      }
      if (row.aggregate) continue;
      row.componentType = 'object';
      analysis.components.push(row);
    }
    if (!analysis.components.length) return null;
    analysis.activeComponents = analysis.components.slice();
    sumComponents(analysis, analysis.activeComponents);
    analysis.modules = buildModules(analysis);
    analysis.builds = [];
    if (analysis.totals.rom || analysis.totals.ram) {
      analysis.builds.push({ label: 'Table snapshot', rom: analysis.totals.rom, ram: analysis.totals.ram, code: analysis.totals.code, ro: analysis.totals.ro, rw: analysis.totals.rw, zi: analysis.totals.zi });
    }
    analysis.labels = { primary: 'Whitespace table', note: 'Generic six-column table' };
    return analysis;
  }

  function parseGenericText(text) {
    var analysis = createAnalysis('text');
    analysis.labels = { primary: 'Plain text', note: 'No map structure detected' };
    var interesting = text.split(/\r?\n/).filter(function (line) {
      return /\b(rom|ram|flash|size|region|total)\b/i.test(line);
    }).slice(0, 40);
    analysis.previewLines = interesting;
    addWarning(analysis, 'This file does not look like a supported ARMCC/ARMCLANG map, GNU LD map, linker script or build log.');
    return analysis;
  }

  /* ------------------------------------------------------------------ */
  /* Shared analysis / modules / summaries                              */
  /* ------------------------------------------------------------------ */

  function createAnalysis(kind) {
    return {
      kind: kind || 'unknown',
      components: [],
      activeComponents: [],
      componentGrand: null,
      sections: [],
      symbols: [],
      symbolScope: 'local',
      loadRegions: [],
      execRegions: [],
      regions: [],
      scatterRegions: [],
      sourceFiles: [],
      sourceFilesByObject: Object.create(null),
      removed: [],
      removedByObject: Object.create(null),
      removedTotal: 0,
      removedDeclaredTotal: 0,
      removedDeclaredCount: 0,
      paddingBytes: 0,
      totals: { code: 0, incData: 0, ro: 0, rw: 0, zi: 0, debug: 0, rom: 0, ram: 0, ramfunc: 0, ramWithRamfunc: 0, compressed: 0 },
      reported: {},
      memory: { flash: null, ram: null, regions: [] },
      modules: [],
      builds: [],
      warnings: [],
      labels: { primary: '', note: '' },
      metadata: {}
    };
  }

  function detectKind(text) {
    var head = stripBom(text).slice(0, 262144);
    if (/Image component sizes|Memory Map of the image|Image Symbol Table|ARM Compiler|^\s*(?:Load|Execution) Region\s+\S+\s+\(|^\s*Total\s+ROM\s+Size\b/im.test(head)) return 'armcc';
    if (/Linker script and memory map|Memory Configuration/i.test(head)) return 'gcc';
    if (/Program\s+Size:\s*Code\s*=/i.test(head)) return 'build-log';
    if (/\bMEMORY\s*\{[\s\S]{0,4000}(ORIGIN|org)\s*=/i.test(head)) return 'linker';
    if (/^\s*[\w.$]+\s+0x[\da-f]+\s+(?:EMPTY|UNINIT)\s+/im.test(head)) return 'scatter';
    if (/\bLR_[A-Za-z0-9_]+\s+0x[0-9a-fA-F]+\s+0x[0-9a-fA-F]+/.test(head) && /\{/.test(head)) return 'scatter';
    var firstLines = head.split(/\r?\n/).slice(0, 8).join('\n');
    if (/[,;\t]/.test(firstLines) && /(code|rom|ram|module|object|name)/i.test(firstLines)) return 'csv';
    var tableRows = head.split(/\r?\n/).slice(0, 80).filter(function (line) {
      return /^\s*[\d,]+\s+[\d,]+\s+[\d,]+\s+[\d,]+\s+[\d,]+\s+[\d,]+\s+\S/.test(line);
    });
    if (tableRows.length >= 2 && /object|module|code|ro data|rw data/i.test(head)) return 'table';
    return 'text';
  }

  function parseMap(text, options) {
    options = options || {};
    var clean = stripBom(text);
    var kind = detectKind(clean);
    var analysis;
    try {
      if (kind === 'armcc') analysis = parseArmcc(clean, options.scatter);
      else if (kind === 'gcc') analysis = parseGnuMap(clean);
      else if (kind === 'linker') analysis = parseLinkerScript(clean, options.name || '');
      else if (kind === 'scatter') analysis = parseScatterFile(clean, options.name || '');
      else if (kind === 'build-log') analysis = parseBuildLog(clean);
      else if (kind === 'csv') analysis = parseCsvMap(clean);
      else if (kind === 'table') analysis = parseGenericTable(clean) || parseGenericText(clean);
      else analysis = parseGenericText(clean);
    } catch (error) {
      analysis = createAnalysis('error');
      analysis.error = error && error.message ? error.message : String(error);
      addWarning(analysis, 'Parser failure: ' + analysis.error);
    }
    analysis = analysis || parseGenericText(clean);
    analysis.kind = analysis.kind || kind;
    analysis.name = options.name || '';
    analysis.uri = options.uri || '';
    analysis.sizeBytes = clean.length;
    analysis.parsedAt = options.parsedAt || Date.now();
    if (!analysis.modules) analysis.modules = [];
    analysis.moduleCount = analysis.modules.length;
    analysis.symbolCount = analysis.symbols.length;
    analysis.sectionCount = analysis.sections.length;
    return analysis;
  }

  // The status bar and webview share the same accounting, even for pasted
  // headers or an active image with zero live bytes.
  function estimateUsage(analyses, context) {
    var base = context.flashBase, limit = base + context.flashTotal;
    var intervals = [];
    function add(start, size) {
      if (!Number.isFinite(start) || !size || start >= limit || start + size <= base) return;
      intervals.push([Math.max(start, base), Math.min(start + size, limit)]);
    }
    analyses.forEach(function (a) {
      (a.sections || []).forEach(function (s) {
        if (s.debug || s.kind === 'zi' || s.reserved) return;
        add(Number.isFinite(s.loadAddress) ? s.loadAddress : s.execAddress, s.size);
      });
      (a.loadRegions || []).forEach(function (r) {
        if (!r.uninit && !r.empty) add(r.base, r.size);
      });
    });
    intervals.sort(function (a, b) { return a[0] - b[0]; });
    var total = 0, cursor = base;
    intervals.forEach(function (pair) {
      total += Math.max(0, pair[1] - Math.max(pair[0], cursor));
      cursor = Math.max(cursor, pair[1]);
    });
    var t = analyses[0] && analyses[0].totals || {};
    return { flashUsed: Math.min(context.flashTotal, Math.max(total, t.rom || 0)), ramUsed: ramUsage(t) };
  }

  function resolveMemory(analysis, settings, overrides) {
    var ctx = buildMemoryContext([analysis], settings, overrides);
    ctx.detectedFlash = analysis && analysis.memory.flash;
    ctx.detectedRam = analysis && analysis.memory.ram;
    return ctx;
  }

  function buildMemoryContext(analyses, settings, overrides) {
    analyses = (analyses || []).filter(Boolean);
    settings = settings || {};
    overrides = overrides || {};
    var auto = settings.autoDetectLinkerScripts !== false;
    var flash = null, ram = null;
    analyses.forEach(function (a) {
      var m = a.memory || {};
      // SRAM describes the active image only. Never sum boot and application RAM.
      if (a === analyses[0] && m.ram && Number.isFinite(m.ram.base)) ram = m.ram;
      var f = m.flash;
      if (!f || !Number.isFinite(f.base)) return;
      if (!flash) flash = Object.assign({}, f);
      else if (auto && f.base <= flash.base + flash.size && flash.base <= f.base + f.size) {
        // Adjacent or overlapping images share an address range. Do not bridge
        // separate address spaces from unrelated sibling builds.
        var end = Math.max(flash.base + flash.size, f.base + f.size);
        flash.base = Math.min(flash.base, f.base);
        flash.size = end - flash.base;
      }
    });
    var explicitBase = parseHexValue(settings.flashBaseHex);
    var base = explicitBase !== null ? explicitBase : flash ? flash.base : 0x08000000;
    var flashSize = auto && flash && flash.size && !overrides.flashTotalKB && !settings.forceFlashSize;
    var total = flashSize ? flash.size : Math.max(1, toNumber(overrides.flashTotalKB || settings.flashTotalKB) || 128) * 1024;
    var baseSource = explicitBase !== null || !flash ? 'settings' : flash.source;
    var capacitySource = overrides.flashTotalKB ? 'manual' : flashSize ? flash.source : 'settings';

    var partitions = [];
    var rawPartitions = Array.isArray(settings.customPartitions) ? settings.customPartitions : [];
    for (var p = 0; p < rawPartitions.length; p += 1) {
      var part = rawPartitions[p] || {};
      var partStart = parseSizeLiteral(part.start);
      var partSize = parseSizeLiteral(part.size);
      if (partStart === null || partSize === null || partSize <= 0) continue;
      partitions.push({
        name: String(part.name || 'Partition'),
        start: partStart,
        size: partSize,
        kind: String(part.kind || 'data'),
        end: partStart + partSize
      });
      if (!overrides.flashTotalKB && !settings.forceFlashSize) {
        if (partStart < base && explicitBase === null) {
          baseSource = 'settings';
          total += base - partStart;
          base = partStart;
        }
        if (partStart + partSize > base + total) {
          total = partStart + partSize - base;
          capacitySource = 'settings';
        }
      }
    }

    var ramBase = parseHexValue(settings.ramBaseHex);
    var ramBaseSource = ramBase === null && ram ? ram.source : 'settings';
    if (ramBase === null) ramBase = ram ? ram.base : 0x20000000;
    var ramSize = auto && ram && ram.size && !overrides.ramTotalKB && !settings.forceRamSize;
    var ramTotal = ramSize ? ram.size : Math.max(1, toNumber(overrides.ramTotalKB || settings.ramTotalKB) || 32) * 1024;
    var ramCapacitySource = overrides.ramTotalKB ? 'manual' : ramSize ? ram.source : 'settings';
    var flashSource = baseSource === capacitySource ? baseSource : baseSource + ' / ' + capacitySource;
    var pageSize = toNumber(overrides.flashPageSizeBytes || settings.flashPageSizeBytes) || 1024;
    if ([512, 1024, 2048, 4096, 8192, 16384].indexOf(pageSize) === -1) pageSize = 1024;
    return {
      flashBase: base,
      flashTotal: Math.max(total, 0),
      ramBase: ramBase,
      ramTotal: Math.max(ramTotal, 0),
      pageSize: pageSize,
      partitions: partitions,
      autoDetected: !!(flashSize || ramSize),
      flashSource: flashSource,
      ramSource: ramCapacitySource,
      ramBaseSource: ramBaseSource,
      source: flashSource
    };
  }

  function summarize(analysis, options) {
    options = options || {};
    if (!analysis) return null;
    var t = analysis.totals || {};
    return {
      uri: analysis.uri || '',
      name: analysis.name || '',
      kind: analysis.kind,
      totals: {
        code: t.code || 0,
        ro: t.ro || 0,
        rw: t.rw || 0,
        zi: t.zi || 0,
        rom: t.rom || 0,
        ram: ramUsage(t),
        ramfunc: t.ramfunc || 0,
        ramWithRamfunc: t.ramWithRamfunc || 0,
        compressed: t.compressed || 0
      },
      reported: analysis.reported || {},
      memory: {
        flash: analysis.memory && analysis.memory.flash ? analysis.memory.flash : null,
        ram: analysis.memory && analysis.memory.ram ? analysis.memory.ram : null
      },
      moduleCount: analysis.modules ? analysis.modules.length : 0,
      symbolCount: analysis.symbols ? analysis.symbols.length : 0,
      sectionCount: analysis.sections ? analysis.sections.length : 0,
      removedTotal: analysis.removedTotal || 0,
      warnings: analysis.warnings ? analysis.warnings.slice(0, 8) : [],
      parsedAt: analysis.parsedAt || 0,
      topModules: (analysis.modules || []).slice(0, options.top || 20).map(function (m) {
        return { name: m.name, rom: m.rom, ram: m.ram, address: m.address };
      })
    };
  }

  function humanBytes(bytes) {
    var n = Number(bytes) || 0;
    if (Math.abs(n) >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
    if (Math.abs(n) >= 1024) return (n / 1024).toFixed(n >= 10240 ? 1 : 2) + ' KB';
    return Math.round(n) + ' B';
  }

  function sanitizeCsvCell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    var s = String(value);
    if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && !/^-?\d+(?:\.\d+)?$/.test(s))) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  EMV.estimateUsage = estimateUsage;
  EMV.ramUsage = ramUsage;
  EMV.parseMap = parseMap;
  EMV.parseLinkerScript = parseLinkerScript;
  EMV.parseScatterFile = parseScatterFile;
  EMV.parseBuildLog = parseBuildLog;
  EMV.resolveMemory = resolveMemory;
  EMV.summarize = summarize;
  EMV.buildMemoryContext = buildMemoryContext;
  EMV.detectKind = detectKind;
  EMV.evaluateExpression = evaluateExpression;
  EMV.parseSizeLiteral = parseSizeLiteral;
  EMV.normalizePath = normalizePath;
  EMV.baseName = baseName;
  EMV.hex = hex;
  EMV.humanBytes = humanBytes;
  EMV.sanitizeCsvCell = sanitizeCsvCell;
  EMV.toNumber = toNumber;
  EMV.isRamAddress = isRamAddress;

  if (typeof module === 'object' && module.exports) module.exports = EMV;
})(typeof globalThis !== 'undefined' ? globalThis : this);
