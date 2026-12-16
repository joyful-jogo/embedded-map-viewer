/*
 * Physical memory views: whole-chip flash, page heatmap, SRAM, region water
 * levels and ROM/RAM composition. All labels pass through textContent.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});
  var D = null;
  function tr(key, params) { return EMV.i18n ? EMV.i18n.t(key, params) : key; }

  var CATEGORIES = {
    bootloader: { label: 'Bootloader', color: 'var(--series-2)', ink: 'dark' },
    code: { label: 'Code', color: 'var(--series-1)', ink: 'light' },
    ro: { label: 'RO data', color: 'var(--series-3)', ink: 'light' },
    data: { label: '.data load image', color: 'var(--series-4)', ink: 'dark' },
    ramfunc: { label: 'ramfunc image', color: 'var(--series-7)', ink: 'light' },
    integrity: { label: 'CRC / signature', color: 'var(--series-8)', ink: 'light' },
    eeprom: { label: 'EEPROM / FEE', color: 'var(--series-5)', ink: 'dark' },
    calibration: { label: 'Calibration', color: 'var(--series-6)', ink: 'light' },
    ota: { label: 'OTA / metadata', color: 'var(--series-7)', ink: 'light' },
    partition: { label: 'User partition', color: 'var(--series-5)', ink: 'dark' },
    reserved: { label: 'Reserved', color: 'var(--series-other)', ink: 'light' },
    free: { label: 'Free / unallocated', color: 'var(--surface-3)', ink: 'dark' }
  };

  function dom() {
    if (!D) D = EMV.dom;
    return D;
  }

  function sourceText(source) {
    return String(source || 'settings').split(' / ').map(function (item) { return tr(item); }).join(' / ');
  }

  function bootDocument(doc) {
    return /boot|loader|iap|bl_/i.test(String(doc.name || doc.uri || ''));
  }

  function isCrcName(name, object) {
    var text = String(name || '');
    return /firmware[_-]?crc|image[_-]?crc|checksum|signature|integrity|^\.crc$/i.test(text) ||
      /^(integrity|checksum|signature)[._]/i.test(String(object || ''));
  }

  function partitionCategory(kind) {
    var k = String(kind || 'data').toLowerCase();
    if (k === 'bootloader') return 'bootloader';
    if (k === 'eeprom') return 'eeprom';
    if (k === 'calibration') return 'calibration';
    if (k === 'ota') return 'ota';
    if (k === 'reserved' || k === 'crc') return k === 'crc' ? 'integrity' : 'reserved';
    return 'partition';
  }

  function sectionCategory(doc, section) {
    if (section.reserved) return 'reserved';
    if (isCrcName(section.name, section.object)) return 'integrity';
    if (section.ramfunc) return 'ramfunc';
    if (section.kind === 'rw' || (section.loadAddress !== section.execAddress && section.execInRam)) return 'data';
    if (section.kind === 'ro') return 'ro';
    if (section.kind === 'code') return bootDocument(doc) ? 'bootloader' : 'code';
    if (section.kind === 'zi') return null;
    return section.execInRam ? null : 'code';
  }

  function categoryMeta(cat, customLabel) {
    if (cat === 'partition') return { label: customLabel || CATEGORIES.partition.label, color: 'var(--series-5)', ink: 'dark' };
    return CATEGORIES[cat] || CATEGORIES.free;
  }

  function sectionAddress(section) {
    var address = section.loadAddress;
    if (!Number.isFinite(address)) address = section.execAddress;
    return address;
  }

  function baseFlashSections(analyses, context) {
    var start = context.flashBase;
    var end = context.flashBase + context.flashTotal;
    var records = [];
    for (var d = 0; d < analyses.length; d += 1) {
      var doc = analyses[d];
      var analysis = doc.analysis;
      if (!analysis) continue;
      var sections = analysis.sections || [];
      var maxFlashEnd = start;
      var firstRecord = records.length;
      var hasCompressed = (analysis.loadRegions || []).some(function (region) { return !!region.compressed; });
      for (var s = 0; s < sections.length; s += 1) {
        var section = sections[s];
        if (section.debug || (section.kind === 'zi' && !section.reserved)) continue;
        var address = sectionAddress(section);
        if (!Number.isFinite(address) || !section.size) continue;
        if (!section.execInRam && address >= start && address < end) maxFlashEnd = Math.max(maxFlashEnd, address + section.size);
        var cat = sectionCategory(doc, section);
        if (!cat) continue;
        var clippedStart = Math.max(start, address);
        var clippedEnd = Math.min(end, address + section.size);
        if (clippedEnd <= clippedStart) continue;
        records.push({
          start: clippedStart,
          end: clippedEnd,
          cat: cat,
          category: cat,
          doc: doc.name,
          module: section.object || section.name,
          section: section,
          partition: null,
          compressed: hasCompressed,
          synthetic: false
        });
      }
      // Fill gaps (including PAD) and maps with region headers but no section rows.
      if (analysis.kind === 'armcc') {
        var coverage = mergeIntervals(records.slice(firstRecord).map(function (r) { return [r.start, r.end]; }));
        var spans = analysis.loadRegions.length ? analysis.loadRegions : analysis.regions.filter(function (r) { return !r.inRam; });
        spans.forEach(function (r) {
          if (!Number.isFinite(r.base) || !r.size || r.reserved || r.uninit) return;
          var cursor = Math.max(start, r.base), stop = Math.min(end, r.base + r.size);
          function gap(to) {
            if (cursor >= to) return;
            var category = bootDocument(doc) ? 'bootloader' : 'code';
            records.push({ start: cursor, end: to, cat: category, category: category,
              doc: doc.name, module: r.name, synthetic: true, section: null, partition: null });
          }
          coverage.forEach(function (pair) {
            gap(Math.min(stop, pair[0]));
            cursor = Math.max(cursor, pair[1]);
          });
          gap(stop);
        });
      }
      /* A GNU LD map usually gives VMA semantics only. Place the .data load
         image after the last flash section, clearly marked as estimated. */
      if (analysis.kind === 'gcc' && analysis.totals && analysis.totals.rw > 0) {
        var imageStart = Math.min(end, maxFlashEnd);
        var imageEnd = Math.min(end, imageStart + analysis.totals.rw);
        if (imageEnd > imageStart) {
          records.push({
            start: imageStart,
            end: imageEnd,
            cat: 'data',
            category: 'data',
            doc: doc.name,
            module: '.data load image (estimated)',
            section: null,
            partition: null,
            synthetic: true
          });
        }
      }
      if (firstRecord === records.length && !sections.length && analysis.totals && analysis.totals.rom > 0 && d === 0) {
        records.push({
          start: start,
          end: Math.min(end, start + analysis.totals.rom),
          cat: 'code',
          category: 'code',
          doc: doc.name,
          module: 'Firmware (aggregate from build log)',
          section: null,
          partition: null,
          synthetic: true
        });
      }
    }
    return records;
  }

  function partitionRecords(partitions) {
    return (partitions || []).map(function (part, index) {
      return {
        id: index,
        name: part.name,
        kind: part.kind,
        start: part.start,
        end: part.end,
        cat: partitionCategory(part.kind),
        partition: part
      };
    });
  }

  function overlapAmount(record, start, end) {
    return Math.max(0, Math.min(record.end, end) - Math.max(record.start, start));
  }

  function chooseCategory(sections, start, end) {
    if (!sections.length) return null;
    var order = ['bootloader', 'integrity', 'ramfunc', 'data', 'ro', 'code'];
    var sorted = sections.slice().sort(function (a, b) {
      var ai = order.indexOf(a.cat);
      var bi = order.indexOf(b.cat);
      if (ai !== bi) return ai - bi;
      return (b.end - b.start) - (a.end - a.start);
    });
    return sorted[0];
  }

  function buildFlashSegments(analyses, context) {
    var start = context.flashBase;
    var end = start + context.flashTotal;
    var sections = baseFlashSections(analyses, context);
    var partitions = partitionRecords(context.partitions);
    partitions.forEach(function (partition) {
      partition.hasFirmware = sections.some(function (section) {
        return section.start < partition.end && section.end > partition.start;
      });
    });
    var boundaries = [start, end];
    sections.forEach(function (r) { boundaries.push(r.start, r.end); });
    partitions.forEach(function (p) { boundaries.push(Math.max(start, p.start), Math.min(end, p.end)); });
    boundaries = boundaries.filter(function (b) { return b >= start && b <= end; });
    boundaries = Array.from(new Set(boundaries.map(function (b) { return Math.round(b); }))).sort(function (a, b) { return a - b; });

    var segments = [];
    for (var i = 0; i < boundaries.length - 1; i += 1) {
      var a = boundaries[i];
      var b = boundaries[i + 1];
      if (b <= a) continue;
      var mid = (a + b) / 2;
      var covering = sections.filter(function (r) { return r.start < mid && r.end > mid; });
      var chosen = chooseCategory(covering, a, b);
      var partition = null;
      for (var p = 0; p < partitions.length; p += 1) {
        if (partitions[p].start < mid && partitions[p].end > mid) { partition = partitions[p]; break; }
      }
      var cat;
      var label = '';
      var doc = '';
      var modules = [];
      if (chosen) {
        cat = chosen.cat;
        doc = chosen.doc;
        modules = covering.map(function (r) { return r.module; }).filter(Boolean);
      } else if (partition) {
        if (partition.kind === 'bootloader' && partition.hasFirmware) {
          cat = 'free';
          label = 'Free in ' + partition.name;
        } else {
          cat = partition.cat;
          label = partition.name;
        }
        doc = 'partition';
      } else {
        cat = 'free';
        label = 'Unallocated';
      }
      var meta = categoryMeta(cat, label);
      if (cat === 'data' && chosen && chosen.compressed) label = 'Compressed .data';
      var seg = {
        start: a,
        end: b,
        cat: cat,
        category: cat,
        label: label || meta.label,
        color: meta.color,
        ink: meta.ink,
        doc: doc,
        modules: modules.filter(function (value, index, arr) { return arr.indexOf(value) === index; }).slice(0, 10),
        partition: partition ? partition.partition : null,
        synthetic: chosen ? chosen.synthetic : false
      };
      var previous = segments[segments.length - 1];
      if (previous && previous.cat === seg.cat && previous.label === seg.label && previous.doc === seg.doc) {
        previous.end = seg.end;
        previous.modules = previous.modules.concat(seg.modules).filter(function (value, index, arr) { return value && arr.indexOf(value) === index; }).slice(0, 10);
      } else {
        segments.push(seg);
      }
    }
    return { start: start, end: end, segments: segments, sections: sections, partitions: partitions };
  }

  function pageModel(flashModel, context) {
    var pageSize = context.pageSize || 1024;
    var count = Math.ceil(context.flashTotal / pageSize) || 1;
    var pages = [];
    var limit = Math.min(count, 16384);
    for (var i = 0; i < limit; i += 1) {
      var start = context.flashBase + i * pageSize;
      var end = Math.min(start + pageSize, context.flashBase + context.flashTotal);
      var intervals = [];
      var modules = [];
      var reserved = false;
      for (var s = 0; s < flashModel.sections.length; s += 1) {
        var record = flashModel.sections[s];
        var overlap = overlapAmount(record, start, end);
        if (!overlap) continue;
        intervals.push([Math.max(start, record.start), Math.min(end, record.end)]);
        modules.push({ name: record.module, bytes: overlap });
        if (record.cat === 'reserved') reserved = true;
      }
      for (var p = 0; p < flashModel.partitions.length; p += 1) {
        var part = flashModel.partitions[p];
        if (part.start < end && part.end > start) {
          if (part.kind === 'reserved' || part.kind === 'crc') reserved = true;
        }
      }
      intervals = mergeIntervals(intervals);
      var covered = intervals.reduce(function (sum, pair) { return sum + (pair[1] - pair[0]); }, 0);
      var ratio = Math.min(1, covered / Math.max(1, end - start));
      modules.sort(function (a, b) { return b.bytes - a.bytes || a.name.localeCompare(b.name); });
      pages.push({
        index: i,
        start: start,
        end: end,
        ratio: ratio,
        level: ratio <= 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.75 ? 3 : ratio < 1 ? 4 : 5,
        modules: modules.slice(0, 5),
        reserved: reserved
      });
    }
    return { pages: pages, count: count, pageSize: pageSize, truncated: count > limit };
  }

  function mergeIntervals(intervals) {
    intervals.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var merged = [];
    for (var i = 0; i < intervals.length; i += 1) {
      var current = intervals[i];
      var last = merged[merged.length - 1];
      if (!last || current[0] > last[1]) merged.push([current[0], current[1]]);
      else last[1] = Math.max(last[1], current[1]);
    }
    return merged;
  }

  function renderRuler(context) {
    var host = dom().$('flash-ruler');
    if (!host) return;
    dom().clear(host);
    var total = context.flashTotal;
    var start = context.flashBase;
    var tickValues = dom().ticks(start, start + total, 9);
    if (tickValues[0] !== start) tickValues.unshift(start);
    if (tickValues[tickValues.length - 1] !== start + total) tickValues.push(start + total);
    tickValues.forEach(function (value) {
      if (value < start || value > start + total) return;
      var pct = (value - start) / total * 100;
      var tick = dom().create('div', 'ruler-tick', dom().hex(value, 8));
      tick.style.left = pct + '%';
      host.appendChild(tick);
    });
  }

  function renderLegend(host, categories) {
    if (!host) return;
    dom().clear(host);
    categories.forEach(function (item) {
      var node = dom().create('span', 'legend-item');
      var swatch = dom().create('span', 'legend-swatch');
      swatch.style.background = item.color;
      node.appendChild(swatch);
      node.appendChild(dom().create('span', '', tr(item.label)));
      if (item.bytes !== undefined) node.appendChild(dom().create('span', 'legend-value', dom().fmtBytes(item.bytes)));
      host.appendChild(node);
    });
  }

  function segmentTooltip(context, segment) {
    var rows = [
      { label: 'Range', value: dom().hex(segment.start) + ' – ' + dom().hex(segment.end) },
      { label: 'Size', value: dom().fmtBytes(segment.end - segment.start) },
      { label: 'Share', value: dom().fmtPct((segment.end - segment.start) / context.flashTotal * 100) }
    ];
    if (segment.doc && segment.doc !== 'partition') rows.push({ label: 'Image', value: segment.doc });
    if (segment.modules && segment.modules.length) {
      rows.push({ label: 'Top objects', value: segment.modules.slice(0, 4).join(', ') });
    }
    if (segment.partition) rows.push({ label: 'Partition', value: segment.partition.name + ' (' + segment.partition.kind + ')' });
    if (segment.synthetic) rows.push({ label: 'Note', value: 'Estimated from map totals' });
    return rows;
  }

  function renderFlash(state) {
    var context = state.context;
    var host = dom().$('flash-bar');
    var legend = dom().$('flash-legend');
    var note = dom().$('flash-note');
    if (!host) return null;
    dom().clear(host);
    var model = buildFlashSegments(state.analyses, context);
    var total = context.flashTotal || 1;
    model.segments.forEach(function (segment) {
      var pct = (segment.end - segment.start) / total * 100;
      var node = dom().create('button', 'flash-seg patternable');
      node.type = 'button';
      node.style.left = ((segment.start - context.flashBase) / total * 100) + '%';
      node.style.width = pct + '%';
      node.style.backgroundColor = segment.color;
      if (segment.ink === 'light') node.classList.add('on-dark');
      if (segment.cat === 'data' || segment.cat === 'eeprom' || segment.cat === 'partition') node.classList.add('is-yellow');
      if (segment.cat === 'free' || segment.cat === 'reserved') node.classList.add('is-neutral');
      if (Math.abs(segment.end - model.end) < 0.5) node.classList.add('is-last');
      var widthPx = Math.max(1, pct / 100 * (host.clientWidth || 800));
      var labelText = segment.label || '';
      if (labelText && dom().textFits(labelText, widthPx - 2, 10)) {
        var label = dom().create('span', 'flash-seg-label', labelText);
        node.appendChild(label);
      }
      node.setAttribute('aria-label', labelText + ' ' + dom().hex(segment.start) + '–' + dom().hex(segment.end));
      node.addEventListener('mousemove', function (event) {
        dom().showTip(event, segment.label, segmentTooltip(context, segment), segment.start === context.flashBase ? 'Click to filter this range' : '');
      });
      node.addEventListener('mouseleave', function () { dom().hideTip(); });
      node.addEventListener('focus', function (event) {
        var rect = node.getBoundingClientRect();
        dom().showTip({ clientX: rect.left + 4, clientY: rect.top + rect.height }, segment.label, segmentTooltip(context, segment), '');
      });
      node.addEventListener('blur', function () { dom().hideTip(); });
      node.addEventListener('click', function () {
        if (state.onSegmentClick) state.onSegmentClick(segment);
      });
      host.appendChild(node);
    });
    if (!model.segments.length) {
      var empty = dom().create('div', 'empty-hint', 'No firmware sections fall inside the configured flash range.');
      host.appendChild(empty);
    }

    renderRuler(context);
    var byCategory = {};
    model.segments.forEach(function (seg) {
      var key = seg.cat;
      if (!byCategory[key]) {
        byCategory[key] = {
          label: seg.cat === 'partition' ? 'User partitions' : (CATEGORIES[seg.cat] ? CATEGORIES[seg.cat].label : seg.label),
          color: seg.color,
          bytes: 0,
          cat: seg.cat
        };
      }
      byCategory[key].bytes += seg.end - seg.start;
    });
    var ordered = Object.keys(byCategory).map(function (k) { return byCategory[k]; });
    var rank = ['bootloader', 'code', 'ro', 'data', 'ramfunc', 'integrity', 'eeprom', 'calibration', 'ota', 'partition', 'reserved', 'free'];
    ordered.sort(function (a, b) { return rank.indexOf(a.cat) - rank.indexOf(b.cat); });
    renderLegend(legend, ordered);

    if (note) {
      var overlays = state.analyses.length > 1 ? ' · ' + state.analyses.length + ' images overlaid' : '';
      note.textContent = 'FLASH ' + dom().hex(context.flashBase, 8) + ' … ' + dom().hex(context.flashBase + context.flashTotal, 8) +
        ' · ' + dom().fmtBytes(context.flashTotal) + ' · ' + tr('Page') + ' ' + dom().fmtBytes(context.pageSize) +
        overlays + ' · ' + tr('Layout source') + ' ' + sourceText(context.source);
    }
    model.pageModel = pageModel(model, context);
    return model;
  }

  function renderPageGrid(state, model) {
    var host = dom().$('page-grid');
    var summary = dom().$('page-summary');
    if (!host) return;
    dom().clear(host);
    host.style.gridTemplateColumns = 'repeat(32, minmax(0, 1fr))';
    var pages = model.pageModel.pages;
    var pageSize = model.pageModel.pageSize;
    var filter = state.pageFilter;
    pages.forEach(function (page) {
      var node = dom().create('button', 'page-cell fill-' + page.level);
      node.type = 'button';
      node.setAttribute('data-page', String(page.index));
      if (page.reserved) node.classList.add('reserved');
      if (page.ratio === 0) node.classList.add('empty');
      if (filter && page.end > filter.start && page.start < filter.end) node.classList.add('selected');
      node.setAttribute('aria-label', 'Page ' + page.index + ', ' + dom().hex(page.start) + ' to ' + dom().hex(page.end) + ', ' + dom().fmtPct(page.ratio * 100, 0) + ' full');
      node.addEventListener('mousemove', function (event) {
        var rows = [
          { label: 'Page', value: '#' + page.index },
          { label: 'Range', value: dom().hex(page.start) + ' – ' + dom().hex(page.end) },
          { label: 'Page size', value: dom().fmtBytes(pageSize) },
          { label: 'Fill', value: dom().fmtPct(page.ratio * 100) }
        ];
        if (page.modules.length) rows.push({ label: 'Top objects', value: page.modules.map(function (m) { return m.name; }).slice(0, 3).join(', ') });
        if (page.reserved) rows.push({ label: 'Status', value: 'Fixed reservation' });
        dom().showTip(event, 'Flash page ' + page.index, rows, page.reserved ? 'Reserved slot — neutral status' : 'Click to filter modules touching this page');
      });
      node.addEventListener('mouseleave', function () { dom().hideTip(); });
      node.addEventListener('click', function () {
        if (state.onPageClick) state.onPageClick(page);
      });
      host.appendChild(node);
    });
    if (summary) {
      if (filter) {
        summary.textContent = 'Page filter: ' + dom().hex(filter.start) + ' – ' + dom().hex(filter.end) + ' · ' + (filter.label || 'selected range');
      } else if (model.pageModel.truncated) {
        summary.textContent = 'Showing the first 16,384 pages of ' + model.pageModel.count.toLocaleString('en-US') + '. Use a larger page size or filter the range.';
      } else {
        summary.textContent = tr('{count} pages · hover for details · click to filter modules touching a page.', { count: model.pageModel.count });
      }
    }
    var clear = dom().$('btn-page-filter-clear');
    if (clear) clear.hidden = !filter;
    var heat = dom().$('page-heat-legend');
    if (heat) {
      dom().clear(heat);
      heat.appendChild(dom().create('span', '', '0'));
      for (var i = 1; i <= 5; i += 1) {
        var sw = dom().create('span', 'heat-swatch fill-' + i);
        heat.appendChild(sw);
      }
      heat.appendChild(dom().create('span', '', '100%'));
    }
  }

  /* ---------------------------------------------------------------------- */
  /* SRAM                                                                   */
  /* ---------------------------------------------------------------------- */

  function buildSramSegments(analysis, context) {
    var start = context.ramBase;
    var end = start + context.ramTotal;
    var records = [];
    var sections = (analysis && analysis.sections) || [];
    sections.forEach(function (section) {
      if (section.debug || !section.execInRam) return;
      var address = section.execAddress;
      if (!Number.isFinite(address) || !section.size) return;
      var from = Math.max(start, address);
      var to = Math.min(end, address + section.size);
      if (to <= from) return;
      var cat = section.reserved ? 'reserved' : section.ramfunc ? 'ramfunc' : section.kind === 'zi' ? 'zi' : section.kind === 'rw' ? 'rw' : 'code';
      if (analysis.ramSpans && analysis.ramSpans.length) {
        var region = analysis.execRegions[section.regionIndex];
        if (!region || region.reserved || !region.size) return;
        from = Math.max(from, region.execBase);
        to = Math.min(to, region.execBase + region.size);
        if (to <= from) return;
        if (cat === 'reserved') cat = section.kind === 'zi' ? 'zi' : 'rw';
      }
      records.push({ start: from, end: to, cat: cat, section: section, module: section.object || section.name });
    });

    var spans = analysis && analysis.ramSpans || [];
    spans.forEach(function (span) {
      var from = Math.max(start, span.start), to = Math.min(end, span.end);
      if (to > from) records.push({ start: from, end: to, cat: span.reserved ? 'reserved' : 'span' });
    });
    var segments = [];
    if (records.length || spans.length) {
      var boundaries = Array.from(new Set([start, end].concat(records.map(function (r) { return r.start; }), records.map(function (r) { return r.end; })))).sort(function (a, b) { return a - b; });
      for (var i = 0; i < boundaries.length - 1; i += 1) {
        var a = boundaries[i], b = boundaries[i + 1];
        if (b <= a) continue;
        var mid = (a + b) / 2;
        var cover = records.filter(function (r) { return r.start < mid && r.end > mid; });
        var cat = cover.length ? cover[0].cat : 'free';
        var names = cover.map(function (r) { return r.module; }).filter(Boolean);
        var last = segments[segments.length - 1];
        if (last && last.cat === cat) {
          last.end = b;
          last.modules = last.modules.concat(names).filter(function (v, idx, arr) { return v && arr.indexOf(v) === idx; }).slice(0, 8);
        } else {
          segments.push({ start: a, end: b, cat: cat, modules: names.slice(0, 8) });
        }
      }
    } else if (analysis && analysis.totals) {
      var t = analysis.totals;
      var cursor = start;
      var parts = [['rw', t.rw || 0, 'RW data'], ['zi', t.zi || 0, 'ZI data'], ['ramfunc', t.ramfunc || 0, 'ramfunc']];
      if (Number.isFinite(t.physicalRam) && t.physicalRam !== t.ramWithRamfunc) {
        parts = [['span', t.physicalRam, 'Total RW']];
      }
      parts.forEach(function (entry) {
        var size = Math.min(entry[1], end - cursor);
        if (size <= 0) return;
        segments.push({ start: cursor, end: cursor + size, cat: entry[0], modules: [entry[2]] });
        cursor += size;
      });
      if (cursor < end) segments.push({ start: cursor, end: end, cat: 'free', modules: [] });
    }
    return { start: start, end: end, segments: segments };
  }

  function sramCategory(cat) {
    if (cat === 'span') return { label: tr('Padding / other'), color: 'var(--series-5)', ink: 'dark' };
    if (cat === 'rw') return { label: 'RW data', color: 'var(--series-4)', ink: 'dark' };
    if (cat === 'zi') return { label: 'ZI / BSS', color: 'var(--series-7)', ink: 'light' };
    if (cat === 'ramfunc') return { label: 'ramfunc', color: 'var(--series-2)', ink: 'dark' };
    if (cat === 'reserved') return { label: 'Reserved', color: 'var(--series-other)', ink: 'light' };
    if (cat === 'code') return { label: 'RAM code', color: 'var(--series-1)', ink: 'light' };
    return { label: 'Free', color: 'var(--surface-3)', ink: 'dark' };
  }

  function renderSram(state) {
    var context = state.context;
    var analysis = state.activeAnalysis;
    var host = dom().$('sram-bar');
    var legend = dom().$('sram-legend');
    if (!host) return;
    dom().clear(host);
    var model = buildSramSegments(analysis, context);
    var total = context.ramTotal || 1;
    var categories = {};
    model.segments.forEach(function (seg) {
      var meta = sramCategory(seg.cat);
      meta.label = tr(meta.label);
      var pct = (seg.end - seg.start) / total * 100;
      var node = dom().create('div', 'sram-seg patternable');
      node.style.left = ((seg.start - context.ramBase) / total * 100) + '%';
      node.style.width = pct + '%';
      node.style.backgroundColor = meta.color;
      if (meta.ink === 'light' && seg.cat !== 'free') node.classList.add('on-dark');
      if (seg.cat === 'free') node.style.opacity = '0.7';
      var widthPx = Math.max(1, pct / 100 * (host.clientWidth || 320));
      if (dom().textFits(meta.label, widthPx - 2, 9)) {
        node.appendChild(dom().create('span', 'sram-seg-label', meta.label));
      }
      node.addEventListener('mousemove', function (event) {
        dom().showTip(event, meta.label, [
          { label: 'Range', value: dom().hex(seg.start) + ' – ' + dom().hex(seg.end) },
          { label: 'Size', value: dom().fmtBytes(seg.end - seg.start) },
          { label: 'Share of SRAM', value: dom().fmtPct(pct) },
          { label: 'Objects', value: seg.modules.slice(0, 4).join(', ') || '—' }
        ], seg.cat === 'reserved' ? 'Fixed reservation — neutral status' : '');
      });
      node.addEventListener('mouseleave', function () { dom().hideTip(); });
      host.appendChild(node);
      if (!categories[seg.cat]) categories[seg.cat] = { label: meta.label, color: meta.color, bytes: 0, cat: seg.cat };
      categories[seg.cat].bytes += seg.end - seg.start;
    });
    if (!model.segments.length) {
      host.appendChild(dom().create('div', 'empty-hint', 'No SRAM sections are available in this map.'));
    }
    var order = ['rw', 'zi', 'ramfunc', 'span', 'reserved', 'code', 'free'];
    renderLegend(legend, Object.keys(categories).map(function (k) { return categories[k]; }).sort(function (a, b) { return order.indexOf(a.cat) - order.indexOf(b.cat); }));

    var usedBytes = model.segments.reduce(function (sum, seg) { return sum + (seg.cat === 'free' ? 0 : seg.end - seg.start); }, 0);
    var reservedBytes = model.segments.reduce(function (sum, seg) { return sum + (seg.cat === 'reserved' ? seg.end - seg.start : 0); }, 0);
    var firmware = Math.max(0, usedBytes - reservedBytes);
    var pct = firmware / total * 100;
    var outside = analysis && analysis.totals && Number.isFinite(analysis.totals.physicalRam) &&
      analysis.ramSpans && analysis.ramSpans.length && (firmware !== analysis.totals.physicalRam || reservedBytes !== analysis.totals.reservedRam);
    var meta = dom().statusMeta(pct, false);
    var badge = dom().$('sram-badge');
    if (badge) {
      badge.className = 'badge ' + meta.tone;
      badge.textContent = meta.icon + ' ' + meta.label + ' · ' + dom().fmtPct(pct, 0);
    }
    var used = dom().$('sram-used');
    var free = dom().$('sram-free');
    var ramfunc = dom().$('sram-ramfunc');
    var reserved = dom().$('sram-reserved');
    if (used) used.textContent = dom().fmtBytesExact(firmware);
    if (free) free.textContent = outside ? '—' : dom().fmtBytesExact(Math.max(0, total - usedBytes));
    if (ramfunc) ramfunc.textContent = dom().fmtBytes(analysis && analysis.totals ? analysis.totals.ramfunc || 0 : 0);
    if (reserved) reserved.textContent = dom().fmtBytes(reservedBytes);
    var sub = dom().$('sram-subtitle');
    var source = context.ramBaseSource && context.ramBaseSource !== context.ramSource
      ? context.ramBaseSource + ' / ' + context.ramSource : context.ramSource;
    if (sub) sub.textContent = dom().hex(context.ramBase, 8) + ' · ' + dom().fmtBytes(total) +
      ' · ' + tr('Layout source') + ' ' + sourceText(source) + (outside ? ' · ' + tr('Some regions fall outside this view') : '');
  }

  /* ---------------------------------------------------------------------- */
  /* Regions and composition                                                */
  /* ---------------------------------------------------------------------- */

  function findRegionAlerts(regions) {
    return regions.map(function (region, index) {
      var max = Number(region.max);
      var used = Number(region.size);
      if (region.reserved || !Number.isFinite(max) || max <= 0 ||
          !Number.isFinite(used) || used < 0) return null;
      var percent = used / max * 100;
      if (!Number.isFinite(percent) || percent < 85) return null;
      return { region: region, index: index, percent: percent, headroom: max - used };
    }).filter(Boolean).sort(function (a, b) {
      return b.percent - a.percent || a.headroom - b.headroom || a.index - b.index;
    });
  }

  function renderRegionAlert(alerts) {
    var button = dom().$('region-alert');
    if (!button) return;
    var alert = alerts[0];
    button.hidden = !alert;
    if (!alert) {
      button.onclick = null;
      button.removeAttribute('aria-controls');
      return;
    }
    var targetId = 'memory-region-' + alert.index;
    var room = dom().fmtBytes(Math.abs(alert.headroom));
    var caption = tr(alert.headroom < 0 ? '{pct} used · over by {bytes}' : '{pct} used · {free} remaining', {
      pct: dom().fmtPct(alert.percent), bytes: room, free: room
    });
    var extra = alerts.length > 1 ? tr(' · {count} more', { count: alerts.length - 1 }) : '';
    button.dataset.tone = dom().statusMeta(alert.percent, false).tone;
    button.setAttribute('aria-controls', targetId);
    dom().$('region-alert-name').textContent = alert.region.name || tr('Unnamed region');
    dom().$('region-alert-detail').textContent = caption + extra;
    button.onclick = function () {
      var card = dom().$(targetId);
      if (!card) return;
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
  }

  function renderRegions(state) {
    var host = dom().$('regions-list');
    if (!host) return;
    dom().clear(host);
    var analysis = state.activeAnalysis;
    var regions = (analysis && analysis.regions && analysis.regions.length) ? analysis.regions : [];
    if (!regions.length && analysis) {
      if (analysis.memory.flash) regions.push({ name: analysis.memory.flash.name || 'FLASH', type: 'memory', base: analysis.memory.flash.base, size: analysis.totals.rom || 0, max: analysis.memory.flash.size || 0, reserved: false, inRam: false });
      if (analysis.memory.ram) regions.push({ name: analysis.memory.ram.name || 'SRAM', type: 'memory', base: analysis.memory.ram.base, size: analysis.totals.ramWithRamfunc || 0, max: analysis.memory.ram.size || 0, reserved: false, inRam: true });
    }
    renderRegionAlert(findRegionAlerts(regions));
    if (!regions.length) {
      host.appendChild(dom().create('div', 'empty-hint', tr('No execution or load regions were found. GNU LD maps use memory regions instead.')));
      return;
    }
    regions.forEach(function (region, index) {
      var max = region.max || 0;
      var used = region.size || 0;
      var pct = max ? Math.min(999, used / max * 100) : 0;
      var reserved = !!region.reserved;
      var meta = dom().statusMeta(pct, reserved);
      var card = dom().create('div', 'region-card');
      card.id = 'memory-region-' + index;
      card.tabIndex = -1;
      var head = dom().create('div', 'region-head');
      var name = dom().create('div', 'region-name', region.name || 'region');
      var badge = dom().create('span', 'badge ' + meta.tone, meta.icon + ' ' + meta.label);
      head.appendChild(name);
      head.appendChild(badge);
      card.appendChild(head);
      var detail = dom().create('div', 'region-detail');
      detail.appendChild(dom().create('span', '', (region.type === 'load' ? 'Load' : region.type === 'exec' ? 'Exec' : 'Memory') + ' · ' + dom().hex(region.base || 0, 8)));
      detail.appendChild(dom().create('span', '', dom().fmtBytesExact(used) + ' / ' + (max ? dom().fmtBytesExact(max) : '—')));
      card.appendChild(detail);
      var meter = dom().create('div', 'region-meter');
      var fill = dom().create('div', 'region-meter-fill ' + meta.tone);
      fill.style.width = Math.min(100, pct) + '%';
      meter.appendChild(fill);
      card.appendChild(meter);
      var metaLine = dom().create('div', 'region-meta');
      if (reserved) metaLine.textContent = tr('Fixed reservation (not reported as a tight-memory alert)');
      else if (!max) metaLine.textContent = tr('No maximum size in the map');
      else metaLine.textContent = tr('{pct} used · {free} region headroom', { pct: dom().fmtPct(pct), free: dom().fmtBytes(Math.max(0, max - used)) });
      card.appendChild(metaLine);
      card.addEventListener('mousemove', function (event) {
        dom().showTip(event, region.name || 'Region', [
          { label: 'Type', value: region.type === 'load' ? 'Load region' : region.type === 'exec' ? 'Execution region' : 'Memory region' },
          { label: 'Base', value: dom().hex(region.base || 0) },
          { label: 'Load base', value: Number.isFinite(region.loadBase) ? dom().hex(region.loadBase) : '—' },
          { label: 'Used', value: dom().fmtBytes(used) },
          { label: 'Max', value: max ? dom().fmtBytes(max) : '—' },
          { label: 'Utilization', value: max ? dom().fmtPct(pct) : '—' },
          { label: 'Status', value: meta.label + (reserved ? ' (fixed reservation)' : '') }
        ]);
      });
      card.addEventListener('mouseleave', function () { dom().hideTip(); });
      host.appendChild(card);
    });
  }

  function composition(host, legendHost, totalHost, parts) {
    if (!host) return;
    dom().clear(host);
    if (legendHost) dom().clear(legendHost);
    var sum = parts.reduce(function (acc, p) { return acc + p.value; }, 0);
    if (totalHost) totalHost.textContent = sum ? dom().fmtBytesExact(sum) : '—';
    if (!sum) {
      host.appendChild(dom().create('span', 'empty-hint', 'No component totals available.'));
      return;
    }
    parts.forEach(function (part) {
      if (!part.value) return;
      var seg = dom().create('div', 'comp-seg patternable');
      seg.style.backgroundColor = part.color;
      seg.style.width = (part.value / sum * 100) + '%';
      seg.style.flex = '0 0 ' + (part.value / sum * 100) + '%';
      seg.setAttribute('aria-label', part.label + ' ' + dom().fmtBytes(part.value));
      seg.addEventListener('mousemove', function (event) {
        dom().showTip(event, part.label, [
          { label: 'Bytes', value: dom().fmtBytes(part.value) },
          { label: 'Share', value: dom().fmtPct(part.value / sum * 100) }
        ]);
      });
      seg.addEventListener('mouseleave', function () { dom().hideTip(); });
      host.appendChild(seg);
      if (legendHost) {
        var item = dom().create('span', 'legend-item');
        var sw = dom().create('span', 'legend-swatch');
        sw.style.background = part.color;
        item.appendChild(sw);
        item.appendChild(dom().create('span', '', tr(part.label)));
        item.appendChild(dom().create('span', 'legend-value', dom().fmtBytes(part.value)));
        legendHost.appendChild(item);
      }
    });
  }

  function renderComposition(state) {
    var a = state.activeAnalysis;
    var t = a && a.totals ? a.totals : {};
    composition(
      dom().$('rom-composition'), dom().$('rom-legend'), dom().$('rom-comp-total'),
      [
        { label: 'Code', value: t.code || 0, color: 'var(--series-1)' },
        { label: 'RO data', value: t.ro || 0, color: 'var(--series-3)' },
        { label: 'RW data', value: t.rw || 0, color: 'var(--series-4)' },
        { label: tr('Padding / other'), value: t.componentRom ? Math.max(0, t.rom - t.componentRom) : 0, color: 'var(--series-5)' }
      ]
    );
    var parts = [
      { label: 'RW data', value: t.rw || 0, color: 'var(--series-4)' },
      { label: 'ZI data', value: t.zi || 0, color: 'var(--series-7)' },
      { label: 'ramfunc', value: t.ramfunc || 0, color: 'var(--series-2)' },
      { label: tr('Padding / other'), value: t.ramWithRamfunc ? Math.max(0, EMV.ramUsage(t) - t.ramWithRamfunc) : 0, color: 'var(--series-5)' }
    ];
    if (Number.isFinite(t.physicalRam) && t.ramWithRamfunc > t.physicalRam) {
      // An aggregate may include reservations or overlapping contributions.
      parts = [{ label: tr('Firmware'), value: t.physicalRam, color: 'var(--series-7)' }];
    }
    composition(dom().$('ram-composition'), dom().$('ram-legend'), dom().$('ram-comp-total'), parts);
  }

  function renderSummary(state) {
    var context = state.context;
    var usage = state.usage || { flashUsed: 0, ramUsed: 0 };
    var a = state.activeAnalysis;
    var t = a && a.totals ? a.totals : {};
    var host = dom().$('summary-cards');
    if (!host) return;
    dom().clear(host);
    var flashPct = context.flashTotal ? usage.flashUsed / context.flashTotal * 100 : 0;
    var ramPct = context.ramTotal ? usage.ramUsed / context.ramTotal * 100 : 0;
    var reported = a && a.reported ? a.reported : {};
    var exact = dom().fmtBytesExact;
    var romMeta = 'Code + RO + RW';
    if (Number.isFinite(reported.ro) && Number.isFinite(reported.rom)) {
      romMeta = 'RO ' + exact(reported.ro);
      if (!t.compressed && reported.rom >= reported.ro) romMeta += ' + RW ' + exact(reported.rom - reported.ro);
    }
    var ramMeta = a && a.ramSpans && a.ramSpans.length ? tr('Execution spans incl. padding') : 'RW + ZI + ramfunc';
    if (Number.isFinite(reported.rw)) {
      ramMeta += ' · ' + tr('Raw RW') + ' ' + exact(reported.rw);
    }
    var cards = [
      { label: 'Flash used', value: dom().fmtBytes(usage.flashUsed), meta: tr('{pct} of {total}', { pct: dom().fmtPct(flashPct), total: dom().fmtBytes(context.flashTotal) }), tone: flashPct >= 95 ? 'tight' : '' },
      { label: 'SRAM used', value: dom().fmtBytes(usage.ramUsed), meta: tr('{pct} of {total}', { pct: dom().fmtPct(ramPct), total: dom().fmtBytes(context.ramTotal) }), tone: ramPct >= 95 ? 'tight' : '' },
      { label: 'ROM total', value: exact(t.rom), meta: romMeta, tone: '' },
      { label: 'RAM total', value: exact(EMV.ramUsage(t)), meta: ramMeta, tone: '' },
      { label: 'ramfunc', value: dom().fmtBytes(t.ramfunc || 0), meta: 'RAM-executed code image', tone: '' },
      t.compressed ? { label: 'Compressed image', value: exact(t.compressed), meta: 'COMPRESSED load size' } :
        { label: 'Reserved', value: Number.isFinite(t.reservedRam) ? exact(t.reservedRam) : '—', meta: tr('Excluded from firmware') }
    ];
    cards.forEach(function (card) {
      var node = dom().create('div', 'stat-card');
      node.appendChild(dom().create('div', 'stat-label', tr(card.label)));
      node.appendChild(dom().create('div', 'stat-value', card.value));
      node.appendChild(dom().create('div', 'stat-meta', tr(card.meta)));
      if (card.tone) node.classList.add('stat-' + card.tone);
      host.appendChild(node);
    });
    var badge = dom().$('overview-badge');
    if (badge) {
      var pct = Math.max(flashPct, ramPct);
      var meta = dom().statusMeta(pct, false);
      badge.className = 'badge ' + meta.tone;
      badge.textContent = tr('{icon} {label} · peak {pct}', { icon: meta.icon, label: meta.label, pct: dom().fmtPct(pct, 0) });
    }
    var sub = dom().$('overview-subtitle');
    if (sub) sub.textContent = a ? tr('{name} · {kind} · {count} objects', { name: a.name, kind: a.kind.toUpperCase(), count: a.modules ? a.modules.length : 0 }) : tr('Physical context');
    renderComposition(state);
  }

  EMV.flashMap = {
    CATEGORIES: CATEGORIES,
    buildFlashSegments: buildFlashSegments,
    buildSramSegments: buildSramSegments,
    buildPageModel: pageModel,
    renderSummary: renderSummary,
    renderFlash: renderFlash,
    renderPageGrid: renderPageGrid,
    renderSram: renderSram,
    renderRegions: renderRegions,
    findRegionAlerts: findRegionAlerts,
    renderComposition: renderComposition
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
