'use strict';

/*
 * Embedded Map Viewer
 * Zero-dependency VS Code extension host.
 *
 * Only Node.js built-ins and the vscode API are used. All file content is
 * treated as untrusted text and is only ever rendered by the webview with
 * textContent/createTextNode.
 */

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { TextDecoder } = require('util');

const EMV = require('./media/parsers.js');
require('./media/sample-data.js');

const VIEW_TYPE = 'embeddedMapViewer.map';
const PANEL_VIEW_TYPE = 'embeddedMapViewer.dashboard';
const EXTENSION_ID = 'embeddedMapViewer';
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_CSV_BYTES = 32 * 1024 * 1024;
const MAX_SIBLING_MAPS = 5;
const MAX_WORKSPACE_MAPS = 50;
const MAP_EXTENSIONS = ['.map'];
const LINKER_EXTENSIONS = ['.ld', '.sct'];
const DASHBOARD_EXTENSIONS = ['.ld', '.sct', '.log', '.csv', '.txt'];

let extensionUri = null;
let statusBarItem = null;
let lastMapUri = null;
let statusTimer = null;
let statusGeneration = 0;
let output = null;
const controllers = new Set();
const mapCache = new Map();
const linkerCache = new Map();

/* -------------------------------------------------------------------------- */
/* File reading: UTF-8 first, GBK fallback when replacement characters appear  */
/* -------------------------------------------------------------------------- */

async function readTextFile(uri) {
  if (!uri || uri.scheme !== 'file') throw new Error('Only local files can be read.');
  const stat = await fs.promises.stat(uri.fsPath);
  if (!stat.isFile()) throw new Error('Not a regular file.');
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error('File is larger than ' + humanBytes(MAX_FILE_BYTES) + '; refusing to parse it.');
  }
  const buffer = await fs.promises.readFile(uri.fsPath);
  let text = buffer.toString('utf8');
  let encoding = 'utf-8';
  if (text.indexOf('\uFFFD') !== -1) {
    try {
      const decoder = new TextDecoder('gbk', { fatal: false });
      const decoded = decoder.decode(buffer);
      if (decoded.indexOf('\uFFFD') === -1 || (decoded.match(/\uFFFD/g) || []).length < (text.match(/\uFFFD/g) || []).length) {
        text = decoded;
        encoding = 'gbk';
      }
    } catch (error) {
      output.appendLine('[decode] GBK decoder unavailable: ' + error.message);
    }
  }
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  return { text, encoding, mtimeMs: stat.mtimeMs, size: stat.size };
}

async function readMapCached(uri, options) {
  options = options || {};
  if (!uri || uri.scheme !== 'file') throw new Error('Map files must be local files.');
  const key = uri.fsPath;
  let stat;
  try {
    stat = await fs.promises.stat(uri.fsPath);
  } catch (error) {
    throw new Error('Cannot read ' + path.basename(uri.fsPath) + ': ' + error.message);
  }
  if (stat.size > MAX_FILE_BYTES) throw new Error('Map file is too large to analyze.');
  const cached = mapCache.get(key);
  if (!options.force && cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached;
  }
  const read = await readTextFile(uri);
  const analysis = analyzeText(read.text, uri, path.basename(uri.fsPath));
  const entry = { text: read.text, encoding: read.encoding, analysis, mtimeMs: read.mtimeMs, size: read.size, uri };
  mapCache.set(key, entry);
  return entry;
}

function analyzeText(text, uri, name) {
  let analysis;
  const ext = path.extname(name || (uri && uri.fsPath) || '').toLowerCase();
  if (ext === '.ld') {
    analysis = EMV.parseLinkerScript(text, name || 'linker script');
    analysis.name = name || '';
    analysis.uri = uri ? uri.toString() : '';
  } else if (ext === '.sct') {
    analysis = EMV.parseScatterFile(text, name || 'scatter file');
    analysis.name = name || '';
    analysis.uri = uri ? uri.toString() : '';
  } else {
    analysis = EMV.parseMap(text, { name: name || '', uri: uri ? uri.toString() : '' });
  }
  return analysis;
}

function invalidateMapCache(uri) {
  if (uri && uri.fsPath) mapCache.delete(uri.fsPath);
}

/* -------------------------------------------------------------------------- */
/* Settings, docs, sibling maps and linker scripts                            */
/* -------------------------------------------------------------------------- */

function getSettings() {
  const config = vscode.workspace.getConfiguration(EXTENSION_ID);
  const configured = (key) => {
    const info = config.inspect && config.inspect(key);
    return !!info && [info.workspaceFolderValue, info.workspaceValue, info.globalValue].some(Number.isFinite);
  };
  return {
    forceFlashSize: configured('flashTotalKB'),
    forceRamSize: configured('ramTotalKB'),
    flashTotalKB: config.get('flashTotalKB', 128),
    flashBaseHex: config.get('flashBaseHex', 'auto'),
    flashPageSizeBytes: config.get('flashPageSizeBytes', 1024),
    ramTotalKB: config.get('ramTotalKB', 32),
    ramBaseHex: config.get('ramBaseHex', 'auto'),
    customPartitions: config.get('customPartitions', []),
    autoDetectLinkerScripts: config.get('autoDetectLinkerScripts', true),
    statusBarEnabled: config.get('statusBarEnabled', true),
    mergeSiblingMaps: config.get('mergeSiblingMaps', true)
  };
}

function getVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(extensionUri.fsPath, 'package.json'), 'utf8')).version;
  } catch (error) {
    return '0.0.0';
  }
}

function docPayload(doc) {
  return {
    uri: doc.uri,
    name: doc.name,
    text: doc.text,
    demo: !!doc.demo,
    encoding: doc.encoding || 'utf-8',
    readOnly: doc.readOnly !== false,
    scatter: doc.scatter,
    linker: doc.linker,
    kind: doc.analysis ? doc.analysis.kind : 'unknown'
  };
}

async function collectDocument(uri, options) {
  options = options || {};
  if (options.demo) {
    return options.demoDocument;
  }
  let entry;
  if (options.textOverride !== undefined) {
    const analysis = analyzeText(options.textOverride, uri, path.basename(uri.fsPath));
    entry = { text: options.textOverride, encoding: 'utf-8', analysis, uri };
  } else {
    entry = await readMapCached(uri, { force: options.force });
  }
  return {
    uri: uri.toString(),
    fsPath: uri.fsPath,
    name: path.basename(uri.fsPath),
    text: entry.text,
    analysis: entry.analysis,
    demo: false,
    encoding: entry.encoding,
    readOnly: true
  };
}

async function collectSiblingDocuments(activeUri, settings) {
  if (!settings.mergeSiblingMaps || !activeUri || activeUri.scheme !== 'file') return [];
  const dir = path.dirname(activeUri.fsPath);
  let names;
  try {
    names = await fs.promises.readdir(dir);
  } catch (error) {
    return [];
  }
  const candidates = names
    .filter((name) => MAP_EXTENSIONS.indexOf(path.extname(name).toLowerCase()) !== -1)
    .filter((name) => path.resolve(dir, name) !== path.resolve(activeUri.fsPath))
    .sort((a, b) => {
      const bootScore = (n) => /boot|bl_|iap|loader/i.test(n) ? 0 : 1;
      return bootScore(a) - bootScore(b) || a.localeCompare(b);
    })
    .slice(0, MAX_SIBLING_MAPS);
  const docs = [];
  for (const name of candidates) {
    const uri = vscode.Uri.file(path.join(dir, name));
    try {
      const stat = await fs.promises.stat(uri.fsPath);
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
      const entry = await readMapCached(uri);
      docs.push({
        uri: uri.toString(),
        fsPath: uri.fsPath,
        name,
        text: entry.text,
        analysis: entry.analysis,
        demo: false,
        encoding: entry.encoding,
        readOnly: true
      });
    } catch (error) {
      output.appendLine('[siblings] skipped ' + name + ': ' + error.message);
    }
  }
  return docs;
}

async function findLinkerScripts(activeUri) {
  if (!activeUri || activeUri.scheme !== 'file') return [];
  const settings = getSettings();
  if (!settings.autoDetectLinkerScripts) return [];
  const dir = path.dirname(activeUri.fsPath);
  const seen = new Set();
  const candidates = [];
  try {
    const names = await fs.promises.readdir(dir);
    for (const name of names) {
      if (LINKER_EXTENSIONS.indexOf(path.extname(name).toLowerCase()) === -1) continue;
      candidates.push(vscode.Uri.file(path.join(dir, name)));
      seen.add(path.join(dir, name).toLowerCase());
    }
  } catch (error) {
    /* no directory listing */
  }
  try {
    const found = await vscode.workspace.findFiles('**/*.{ld,sct}', '**/{node_modules,.git,out,dist,build}/**', 24);
    for (const uri of found) {
      if (seen.has(uri.fsPath.toLowerCase())) continue;
      candidates.push(uri);
      seen.add(uri.fsPath.toLowerCase());
    }
  } catch (error) {
    output.appendLine('[linker] workspace scan failed: ' + error.message);
  }

  const result = [];
  for (const uri of candidates.slice(0, 24)) {
    try {
      const stat = await fs.promises.stat(uri.fsPath);
      if (!stat.isFile() || stat.size > 4 * 1024 * 1024) continue;
      const key = uri.fsPath + ':' + stat.mtimeMs;
      let parsed = linkerCache.get(key);
      if (!parsed) {
        const read = await readTextFile(uri);
        const ext = path.extname(uri.fsPath).toLowerCase();
        parsed = ext === '.sct' ? EMV.parseScatterFile(read.text, path.basename(uri.fsPath)) : EMV.parseLinkerScript(read.text, path.basename(uri.fsPath));
        linkerCache.set(key, parsed);
      }
      if (parsed.memory && (parsed.memory.flash || parsed.memory.ram)) {
        result.push({
          uri: uri.toString(),
          name: path.basename(uri.fsPath),
          sameDirectory: path.dirname(uri.fsPath) === dir,
          memory: parsed.memory,
          regions: parsed.memory.regions || []
        });
      }
    } catch (error) {
      output.appendLine('[linker] skipped ' + path.basename(uri.fsPath) + ': ' + error.message);
    }
  }
  return result;
}

// Prefer the matching script. Ambiguous workspace scans must never silence a warning.
function applyCompanion(doc, linkers) {
  const arm = doc.analysis.kind === 'armcc';
  if (!arm && doc.analysis.kind !== 'gcc') return;
  const stem = (name) => path.parse(name).name.toLowerCase();
  const candidates = linkers.filter((l) => (arm ? /\.sct$/i : /\.ld$/i).test(l.name));
  const sameName = candidates.filter((l) => stem(l.name) === stem(doc.name));
  const local = candidates.filter((l) => l.sameDirectory);
  const match = sameName.find((l) => l.sameDirectory) ||
    (sameName.length === 1 ? sameName[0] : local.length === 1 ? local[0] : null);
  if (!match) return;
  if (arm) {
    doc.scatter = match.memory;
    // Rebuild from the original text so a deleted or edited .sct never
    // changes the cached, map-only result.
    doc.analysis = EMV.parseMap(doc.text, { name: doc.name, uri: doc.uri, scatter: doc.scatter });
  } else if (!doc.analysis.memory.flash) {
    doc.linker = match.memory;
    doc.analysis = Object.assign({}, doc.analysis, { memory: match.memory });
  }
}

function themeName() {
  const kind = vscode.window.activeColorTheme.kind;
  if (kind === vscode.ColorThemeKind.HighContrast || kind === vscode.ColorThemeKind.HighContrastLight) return 'high-contrast';
  return kind === vscode.ColorThemeKind.Light ? 'light' : 'dark';
}

async function buildFilePayload(activeUri, options) {
  options = options || {};
  const settings = getSettings();
  const active = await collectDocument(activeUri, { textOverride: options.textOverride, force: options.force });
  const siblings = await collectSiblingDocuments(activeUri, settings);
  const docs = [active].concat(siblings);
  const linkers = await findLinkerScripts(activeUri);
  docs.forEach((doc) => applyCompanion(doc, linkers));
  const context = EMV.buildMemoryContext(docs.map((d) => d.analysis), settings);
  const usage = EMV.estimateUsage(docs.map((d) => d.analysis), context);
  return {
    mode: 'file',
    activeUri: active.uri,
    documentName: active.name,
    documents: docs.map(docPayload),
    settings,
    context,
    usage,
    linkers: linkers.map((l) => ({ name: l.name, uri: l.uri, sameDirectory: l.sameDirectory, memory: l.memory, regions: l.regions })),
    theme: themeName(),
    version: getVersion(),
    reason: options.reason || 'initial',
    workspaceCompare: options.workspaceCompare || null,
    demoBuilds: null
  };
}

function demoDocuments() {
  const app = EMV.getSampleMap();
  const boot = EMV.getSampleBootloaderMap();
  const appAnalysis = EMV.parseMap(app.text, { name: 'Application.map', uri: 'demo:application' });
  const bootAnalysis = EMV.parseMap(boot.text, { name: 'Bootloader.map', uri: 'demo:bootloader' });
  const appDoc = {
    uri: 'demo:application',
    name: 'Application.map',
    text: app.text,
    analysis: appAnalysis,
    demo: true,
    encoding: 'utf-8',
    readOnly: true
  };
  const bootDoc = {
    uri: 'demo:bootloader',
    name: 'Bootloader.map',
    text: boot.text,
    analysis: bootAnalysis,
    demo: true,
    encoding: 'utf-8',
    readOnly: true
  };
  return { docs: [appDoc, bootDoc], analyses: [appAnalysis, bootAnalysis] };
}

function buildDemoPayload() {
  const demo = demoDocuments();
  const settings = EMV.getSampleSettings();
  const context = EMV.buildMemoryContext(demo.analyses, settings);
  const usage = EMV.estimateUsage(demo.analyses, context);
  return {
    mode: 'demo',
    activeUri: 'demo:application',
    documentName: 'Application.map',
    documents: demo.docs.map(docPayload),
    settings,
    context,
    usage,
    linkers: [],
    theme: themeName(),
    version: getVersion(),
    reason: 'demo',
    workspaceCompare: null,
    demoBuilds: EMV.parseBuildLog(EMV.getSampleBuildLog()).builds
  };
}

/* -------------------------------------------------------------------------- */
/* Usage estimation and formatting                                           */
/* -------------------------------------------------------------------------- */

function humanBytes(bytes) {
  const n = Number(bytes) || 0;
  if (Math.abs(n) >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
  if (Math.abs(n) >= 1024) return (n / 1024).toFixed(n >= 10240 ? 1 : 2) + ' KB';
  return Math.round(n) + ' B';
}

function percent(used, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(999, used / total * 100));
}

function partitionUsage(partitions, analyses) {
  return partitions.map((part) => {
    let used = 0;
    for (const analysis of analyses) {
      for (const section of analysis.sections || []) {
        if (section.debug) continue;
        const start = section.loadAddress !== undefined ? section.loadAddress : section.execAddress;
        if (!Number.isFinite(start)) continue;
        const from = Math.max(start, part.start);
        const to = Math.min(start + section.size, part.end);
        if (to > from) used += to - from;
      }
    }
    return { partition: part, used };
  });
}

/* -------------------------------------------------------------------------- */
/* Status bar                                                                 */
/* -------------------------------------------------------------------------- */

function getActiveMapUri() {
  const editor = vscode.window.activeTextEditor;
  if (editor && isSupportedUri(editor.document.uri)) return editor.document.uri;
  const tab = vscode.window.tabGroups.activeTabGroup && vscode.window.tabGroups.activeTabGroup.activeTab;
  if (tab && tab.input) {
    if (tab.input.uri && isSupportedUri(tab.input.uri)) return tab.input.uri;
    if (tab.input.modified && isSupportedUri(tab.input.modified)) return tab.input.modified;
    if (tab.input.original && isSupportedUri(tab.input.original)) return tab.input.original;
  }
  return lastMapUri;
}

function isMapUri(uri) {
  return !!uri && uri.scheme === 'file' && MAP_EXTENSIONS.indexOf(path.extname(uri.fsPath).toLowerCase()) !== -1;
}

function isSupportedUri(uri) {
  if (!uri || uri.scheme !== 'file') return false;
  const ext = path.extname(uri.fsPath).toLowerCase();
  return MAP_EXTENSIONS.concat(DASHBOARD_EXTENSIONS).indexOf(ext) !== -1;
}

function scheduleStatusUpdate() {
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusTimer = null;
    updateStatusBar().catch((error) => output.appendLine('[status] ' + error.message));
  }, 180);
}

async function updateStatusBar() {
  if (!statusBarItem) return;
  const settings = getSettings();
  if (!settings.statusBarEnabled) {
    statusBarItem.hide();
    return;
  }
  const uri = getActiveMapUri();
  if (!uri) {
    statusBarItem.hide();
    return;
  }
  const generation = ++statusGeneration;
  try {
    const active = await collectDocument(uri);
    const siblings = await collectSiblingDocuments(uri, settings);
    const docs = [active].concat(siblings);
    const linkers = await findLinkerScripts(uri);
    docs.forEach((doc) => applyCompanion(doc, linkers));
    const analyses = docs.map((d) => d.analysis);
    const context = EMV.buildMemoryContext(analyses, settings);
    const usage = EMV.estimateUsage(analyses, context);
    if (generation !== statusGeneration) return;
    if (!context.flashTotal) {
      statusBarItem.hide();
      return;
    }
    const flashPct = percent(usage.flashUsed, context.flashTotal);
    const ramPct = percent(usage.ramUsed, context.ramTotal);
    const tight = flashPct >= 95 || ramPct >= 95;
    statusBarItem.text = (tight ? '$(warning) ' : '$(chip) ') +
      'Flash ' + (usage.flashUsed / 1024).toFixed(1) + '/' + (context.flashTotal / 1024).toFixed(0) + ' KB (' + flashPct.toFixed(0) + '%)' +
      ' | RAM ' + (usage.ramUsed / 1024).toFixed(1) + '/' + (context.ramTotal / 1024).toFixed(0) + ' KB';
    statusBarItem.tooltip = buildStatusTooltip(active, docs, context, usage, flashPct, ramPct);
    statusBarItem.backgroundColor = tight ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    statusBarItem.command = { command: 'embeddedMapViewer.open', arguments: [uri], title: 'Open Embedded Map Viewer' };
    statusBarItem.show();
  } catch (error) {
    if (generation !== statusGeneration) return;
    statusBarItem.text = '$(warning) Map: ' + path.basename(uri.fsPath);
    statusBarItem.tooltip = 'Embedded Map Viewer could not parse this map.\n' + error.message;
    statusBarItem.command = { command: 'embeddedMapViewer.open', arguments: [uri], title: 'Open Embedded Map Viewer' };
    statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    statusBarItem.show();
  }
}

function buildStatusTooltip(active, docs, context, usage, flashPct, ramPct) {
  const md = new vscode.MarkdownString();
  md.appendText('Embedded Map Viewer');
  md.appendMarkdown('\n\n');
  md.appendText('Flash: ' + humanBytes(usage.flashUsed) + ' / ' + humanBytes(context.flashTotal) + ' (' + flashPct.toFixed(1) + '%)');
  md.appendText('\nFree: ' + humanBytes(Math.max(0, context.flashTotal - usage.flashUsed)));
  md.appendText('\nSRAM: ' + humanBytes(usage.ramUsed) + ' / ' + humanBytes(context.ramTotal) + ' (' + ramPct.toFixed(1) + '%)');
  md.appendText(' · ' + usage.ramUsed.toLocaleString('en-US') + ' B');
  if (active.analysis.totals.reservedRam) {
    md.appendText('\nReserved SRAM: ' + humanBytes(active.analysis.totals.reservedRam));
  }
  md.appendText('\nActive: ' + active.name);
  if (docs.length > 1) {
    md.appendText('\nOverlaid images: ' + docs.slice(1).map((d) => d.name).join(', '));
  }
  if (context.partitions && context.partitions.length) {
    md.appendText('\n\nPartitions');
    const pUsage = partitionUsage(context.partitions, docs.map((d) => d.analysis));
    for (const item of pUsage) {
      const kind = item.partition.kind;
      const reserve = kind === 'reserved' || kind === 'eeprom' || kind === 'calibration' || kind === 'ota' || kind === 'crc';
      const pct = percent(item.used, item.partition.size);
      md.appendText('\n• ' + item.partition.name + ': ' + humanBytes(item.partition.size) +
        (reserve ? ' — fixed reserve' : ' — ' + pct.toFixed(0) + '% used'));
    }
  }
  md.appendText('\n\nClick to open the visual analysis.');
  return md;
}

/* -------------------------------------------------------------------------- */
/* Source navigation                                                         */
/* -------------------------------------------------------------------------- */

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findSymbolLine(text, symbol, kind) {
  if (!symbol) return 0;
  const lines = text.split(/\r?\n/);
  const re = new RegExp('\\b' + escapeRegExp(symbol) + '\\b');
  let fallback = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!re.test(line)) continue;
    if (/^\s*extern\b/.test(line)) continue;
    if (fallback === -1) fallback = i;
    if (kind === 'data') {
      if (/\b(=|;|\[)/.test(line) && !/\)\s*;/.test(line)) return i;
    } else if (line.indexOf('(') !== -1 && !/;\s*$/.test(line) && !/^\s*#/.test(line)) {
      return i;
    }
  }
  return fallback === -1 ? 0 : fallback;
}

async function resolveSourcePath(file, mapUri, object) {
  const candidates = [];
  const sourceMap = new Map();
  if (mapUri && mapUri.scheme === 'file') {
    try {
      const entry = await readMapCached(mapUri);
      for (const source of entry.analysis.sourceFiles || []) {
        sourceMap.set(source.object, source.path);
      }
    } catch (error) {
      output.appendLine('[source] cannot read map for source lookup: ' + error.message);
    }
  }
  let requested = file || '';
  if (!requested && object && sourceMap.has(object)) requested = sourceMap.get(object);
  if (!requested) {
    const base = path.basename(String(object || '')).replace(/\.(o|obj)$/i, '');
    if (base) {
      for (const [obj, source] of sourceMap) {
        if (path.basename(obj).replace(/\.(o|obj)$/i, '') === base) { requested = source; break; }
      }
    }
  }
  if (!requested && object) requested = String(object);
  if (!requested) return null;
  const normalized = String(requested).replace(/\\/g, '/');
  if (path.isAbsolute(normalized)) candidates.push(normalized);
  if (mapUri && mapUri.scheme === 'file') {
    const mapDir = path.dirname(mapUri.fsPath);
    candidates.push(path.resolve(mapDir, normalized));
    for (const folder of vscode.workspace.workspaceFolders || []) {
      candidates.push(path.resolve(folder.uri.fsPath, normalized));
    }
  }
  for (const candidate of candidates) {
    if (/\.(o|obj)$/i.test(candidate)) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch (error) {
      /* keep looking */
    }
  }

  /* GNU maps usually only name an object file. Try a same-stem source file. */
  if (/\\.(o|obj)$/i.test(normalized)) {
    const stem = path.basename(normalized).replace(/\\.(o|obj)$/i, '').replace(/[\\[\\]{}*?]/g, '');
    if (stem) {
      try {
        const sourceHits = await vscode.workspace.findFiles('**/' + stem + '.{c,cc,cpp,cxx,s,S}', '**/{node_modules,.git,out,dist}/**', 4);
        if (sourceHits.length) return sourceHits[0].fsPath;
      } catch (error) {
        /* ignore */
      }
    }
  }

  const baseName = path.basename(normalized);
  if (baseName) {
    try {
      const safe = baseName.replace(/[\[\]{}*?]/g, '');
      const found = await vscode.workspace.findFiles('**/' + safe, '**/{node_modules,.git,out,dist}/**', 4);
      if (found.length) return found[0].fsPath;
    } catch (error) {
      /* ignore */
    }
  }
  return null;
}

async function openSource(message) {
  if (!message || typeof message !== 'object') return;
  if (!message.file && !message.object) {
    vscode.window.showInformationMessage('No source file information is available for this symbol.');
    return;
  }
  if (message.demo || (message.mapUri && message.mapUri.indexOf('demo:') === 0)) {
    vscode.window.showInformationMessage('This is the built-in demo. Its source paths are illustrative and do not exist on disk.');
    return;
  }
  const mapUri = message.mapUri && message.mapUri.indexOf('file:') === 0 ? vscode.Uri.parse(message.mapUri) : null;
  const resolved = await resolveSourcePath(message.file, mapUri, message.object);
  if (!resolved) {
    const base = message.file ? path.basename(message.file) : String(message.object || '');
    vscode.window.showWarningMessage('Source file not found for ' + base + '. The map path may be relative to a different build machine.');
    return;
  }
  try {
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(resolved));
    let line = Number(message.line);
    if (!Number.isFinite(line) || line <= 0) {
      line = findSymbolLine(doc.getText(), message.symbol || message.name || '', message.kind || 'code') + 1;
    }
    line = Math.max(1, Math.min(line, doc.lineCount));
    const editor = await vscode.window.showTextDocument(doc, { preview: false, preserveFocus: false });
    const position = new vscode.Position(line - 1, 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  } catch (error) {
    vscode.window.showErrorMessage('Could not open source file: ' + error.message);
  }
}

/* -------------------------------------------------------------------------- */
/* CSV export                                                                */
/* -------------------------------------------------------------------------- */

function csvDefaultName(name) {
  const raw = String(name || 'embedded-map.csv').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  return raw.toLowerCase().endsWith('.csv') ? raw : raw.replace(/\.[^.]+$/, '') + '.csv';
}

async function saveCsv(message) {
  let content = message && typeof message.content === 'string' ? message.content : '';
  if (!content) {
    vscode.window.showWarningMessage('There is no data to export.');
    return;
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_CSV_BYTES) {
    vscode.window.showErrorMessage('CSV export is too large (limit ' + humanBytes(MAX_CSV_BYTES) + ').');
    return;
  }
  if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
  const name = csvDefaultName(message.name);
  const baseDir = message.mapUri && message.mapUri.indexOf('file:') === 0
    ? path.dirname(vscode.Uri.parse(message.mapUri).fsPath)
    : (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length ? vscode.workspace.workspaceFolders[0].uri.fsPath : undefined);
  const defaultUri = baseDir ? vscode.Uri.file(path.join(baseDir, name)) : vscode.Uri.file(name);
  const target = await vscode.window.showSaveDialog({ defaultUri, filters: { 'CSV (UTF-8 BOM)': ['csv'] }, saveLabel: 'Export CSV' });
  if (!target) return;
  try {
    await fs.promises.writeFile(target.fsPath, '\uFEFF' + content, 'utf8');
    vscode.window.showInformationMessage('CSV exported: ' + path.basename(target.fsPath) + ' (UTF-8 with BOM).');
  } catch (error) {
    vscode.window.showErrorMessage('Could not write CSV: ' + error.message);
  }
}

/* -------------------------------------------------------------------------- */
/* Webview HTML                                                              */
/* -------------------------------------------------------------------------- */

let cachedHtml = null;

function getWebviewHtml(webview, extensionRoot) {
  if (!cachedHtml) {
    cachedHtml = fs.readFileSync(path.join(extensionRoot.fsPath, 'media', 'index.html'), 'utf8');
  }
  const nonce = crypto.randomBytes(24).toString('base64');
  const media = (name) => webview.asWebviewUri(vscode.Uri.joinPath(extensionRoot, 'media', name)).toString();
  const replacements = {
    cspSource: webview.cspSource,
    nonce,
    styleUri: media('style.css'),
    locale: /^zh(?:[-_]|$)/i.test(vscode.env && vscode.env.language || '') ? 'zh-cn' : 'en',
    languageScriptUri: media('i18n.js'),
    domUri: media('dom.js'),
    parsersUri: media('parsers.js'),
    sampleUri: media('sample-data.js'),
    flashMapUri: media('flash-map.js'),
    hierarchyUri: media('hierarchy.js'),
    chartsUri: media('charts.js'),
    tableUri: media('table.js'),
    appUri: media('app.js'),
    iconUri: webview.asWebviewUri(vscode.Uri.joinPath(extensionRoot, 'resources', 'icon.png')).toString()
  };
  return cachedHtml.replace(/\{\{([a-zA-Z]+)\}\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key] : match;
  });
}

/* -------------------------------------------------------------------------- */
/* Webview controller                                                        */
/* -------------------------------------------------------------------------- */

class ViewerController {
  constructor(panel, rootUri, uri, options) {
    this.panel = panel;
    this.rootUri = rootUri;
    this.uri = uri || null;
    this.options = options || {};
    this.demo = !!this.options.demo;
    this.ready = false;
    this.loading = false;
    this.disposed = false;
    this.payload = null;
    this.lastText = null;
    this.refreshTimer = null;
    this.editTimer = null;
    this.msgDisposable = panel.webview.onDidReceiveMessage((message) => this.onMessage(message).catch((error) => {
      output.appendLine('[webview] ' + (error && error.stack ? error.stack : error));
    }));
    this.disposeDisposable = panel.onDidDispose(() => this.dispose());
    this.viewStateDisposable = panel.onDidChangeViewState ? panel.onDidChangeViewState(() => {
      if (this.panel.visible) {
        lastMapUri = this.uri;
        scheduleStatusUpdate();
      }
    }) : null;
    controllers.add(this);
  }

  async start() {
    this.panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.rootUri, 'media'),
        vscode.Uri.joinPath(this.rootUri, 'resources')
      ]
    };
    this.panel.iconPath = vscode.Uri.joinPath(this.rootUri, 'resources', 'icon.png');
    this.panel.webview.html = getWebviewHtml(this.panel.webview, this.rootUri);
    await this.load('initial');
  }

  async load(reason, textOverride) {
    if (this.loading || this.disposed) return;
    this.loading = true;
    try {
      let payload;
      if (this.demo) {
        payload = buildDemoPayload();
      } else {
        payload = await buildFilePayload(this.uri, {
          textOverride,
          reason: reason || 'refresh',
          workspaceCompare: reason === 'initial' || reason === 'workspace-compare' ? this.options.workspaceCompare : null
        });
      }
      if (this.disposed) return;
      payload.reason = reason || payload.reason;
      if ((reason === 'save' || reason === 'edit') && this.lastText !== null &&
          payload.documents[0] && payload.documents[0].text === this.lastText) {
        return;
      }
      this.payload = payload;
      this.lastText = payload.documents[0] ? payload.documents[0].text : null;
      if (this.ready) this.panel.webview.postMessage({ type: 'init', payload });
      scheduleStatusUpdate();
    } catch (error) {
      if (this.disposed) return;
      output.appendLine('[load] ' + error.message);
      if (this.ready) this.panel.webview.postMessage({ type: 'fatal', message: error.message });
      if (reason === 'initial') vscode.window.showErrorMessage('Embedded Map Viewer: ' + error.message);
    } finally {
      this.loading = false;
    }
  }

  async onMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ready') {
      this.ready = true;
      if (this.payload) this.panel.webview.postMessage({ type: 'init', payload: this.payload });
      this.panel.webview.postMessage({ type: 'hostReady' });
      return;
    }
    if (message.type === 'activate') {
      lastMapUri = this.uri;
      scheduleStatusUpdate();
      return;
    }
    if (message.type === 'openSource') {
      await openSource(Object.assign({}, message, { demo: this.demo, mapUri: this.uri ? this.uri.toString() : '' }));
      return;
    }
    if (message.type === 'viewText') {
      await showOriginalText(this.uri, this.demo);
      return;
    }
    if (message.type === 'saveCsv') {
      await saveCsv(message);
      return;
    }
    if (message.type === 'refresh') {
      await this.load('manual');
      return;
    }
    if (message.type === 'feedback') {
      await openFeedback();
      return;
    }
    if (message.type === 'openSettings') {
      await vscode.commands.executeCommand('workbench.action.openSettings', EXTENSION_ID);
      return;
    }
    if (message.type === 'compareWorkspace') {
      await compareWorkspace(this);
      return;
    }
    if (message.type === 'log') {
      if (typeof message.message === 'string') output.appendLine('[webview] ' + message.message.slice(0, 2000));
    }
  }

  refreshFromSave(uri, text) {
    if (this.disposed) return;
    if (this.uri && uri && this.uri.toString() !== uri.toString()) return;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.load(!uri ? 'linker' : text === undefined ? 'save' : 'edit', text).catch((error) => output.appendLine('[refresh] ' + error.message));
    }, 350);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (this.editTimer) clearTimeout(this.editTimer);
    controllers.delete(this);
    try { this.msgDisposable.dispose(); } catch (error) { /* ignore */ }
    try { this.disposeDisposable.dispose(); } catch (error) { /* ignore */ }
    try { if (this.viewStateDisposable) this.viewStateDisposable.dispose(); } catch (error) { /* ignore */ }
    if (DashboardPanel.current === this) DashboardPanel.current = null;
  }
}

class MapEditorProvider {
  constructor(rootUri) {
    this.rootUri = rootUri;
  }

  openCustomDocument(uri, openContext, token) {
    return { uri, dispose() {} };
  }

  resolveCustomEditor(document, webviewPanel, token) {
    const controller = new ViewerController(webviewPanel, this.rootUri, document.uri, { demo: false, editor: true });
    lastMapUri = document.uri;
    return controller.start();
  }
}

class DashboardPanel {
  static current = null;

  static async show(rootUri, uri, options) {
    options = options || {};
    if (DashboardPanel.current) {
      const existing = DashboardPanel.current;
      const sameUri = uri ? existing.uri && existing.uri.toString() === uri.toString() : !existing.uri;
      if (!!options.demo !== !!existing.demo || !sameUri) {
        existing.panel.dispose();
        DashboardPanel.current = null;
      } else {
        if (options.workspaceCompare && existing.ready) {
          existing.panel.webview.postMessage({ type: 'workspaceCompare', payload: options.workspaceCompare });
          existing.panel.reveal(vscode.ViewColumn.Active);
          return existing;
        }
        existing.panel.reveal(vscode.ViewColumn.Active);
        return existing;
      }
    }
    const panel = vscode.window.createWebviewPanel(
      PANEL_VIEW_TYPE,
      options.demo ? 'Embedded Map Viewer — Demo' : 'Embedded Map Viewer',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        enableFindWidget: true,
        localResourceRoots: [
          vscode.Uri.joinPath(rootUri, 'media'),
          vscode.Uri.joinPath(rootUri, 'resources')
        ]
      }
    );
    const controller = new ViewerController(panel, rootUri, uri, {
      demo: !!options.demo,
      workspaceCompare: options.workspaceCompare || null
    });
    DashboardPanel.current = controller;
    lastMapUri = uri;
    await controller.start();
    return controller;
  }
}

async function showOriginalText(uri, demo) {
  if (demo) {
    vscode.window.showInformationMessage('The built-in demo has no file on disk. Open a real .map file to view its source text.');
    return;
  }
  if (!uri || uri.scheme !== 'file') return;
  try {
    await vscode.commands.executeCommand('vscode.openWith', uri, 'default');
  } catch (error) {
    await vscode.window.showTextDocument(uri, { preview: false });
  }
}

/* -------------------------------------------------------------------------- */
/* Commands                                                                  */
/* -------------------------------------------------------------------------- */

function normalizeUri(value) {
  if (!value) return null;
  if (value && value.scheme && value.fsPath) return value;
  if (value.resourceUri && value.resourceUri.scheme && value.resourceUri.fsPath) return value.resourceUri;
  if (typeof value === 'string' && value.indexOf('file:') === 0) {
    try { return vscode.Uri.parse(value); } catch (error) { return null; }
  }
  return null;
}

async function openVisualization(argument) {
  let uri = normalizeUri(argument);
  if (!uri) {
    const active = getActiveMapUri();
    if (active) uri = active;
  }
  if (!uri) {
    const maps = await vscode.workspace.findFiles('**/*.map', '**/{node_modules,.git,out,dist}/**', 1);
    if (maps.length) uri = maps[0];
  }
  if (!uri) {
    await openDemo();
    return;
  }
  const ext = path.extname(uri.fsPath).toLowerCase();
  if (ext === '.map') {
    lastMapUri = uri;
    await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
    return;
  }
  if (DASHBOARD_EXTENSIONS.indexOf(ext) !== -1) {
    await DashboardPanel.show(extensionUri, uri, { demo: false });
    return;
  }
  vscode.window.showInformationMessage('Embedded Map Viewer supports .map, .ld, .sct, .log, .csv and .txt files.');
}

async function openDemo() {
  await DashboardPanel.show(extensionUri, null, { demo: true });
}

async function refreshActive() {
  const uri = getActiveMapUri();
  for (const controller of controllers) {
    if (controller.demo) continue;
    if (uri && controller.uri && controller.uri.toString() === uri.toString()) {
      await controller.load('manual');
      return;
    }
  }
  if (DashboardPanel.current && DashboardPanel.current.uri) {
    await DashboardPanel.current.load('manual');
    return;
  }
  scheduleStatusUpdate();
}

async function collectWorkspaceSummaries() {
  const maps = await vscode.workspace.findFiles('**/*.map', '**/{node_modules,.git,out,dist}/**', MAX_WORKSPACE_MAPS);
  const summaries = [];
  const scripts = new Map();
  for (const uri of maps) {
    try {
      const doc = await collectDocument(uri);
      const dir = path.dirname(uri.fsPath);
      if (!scripts.has(dir)) scripts.set(dir, await findLinkerScripts(uri));
      applyCompanion(doc, scripts.get(dir));
      summaries.push(EMV.summarize(doc.analysis, { top: 8 }));
    } catch (error) {
      output.appendLine('[compare] skipped ' + uri.fsPath + ': ' + error.message);
    }
  }
  summaries.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return summaries;
}

async function compareWorkspace(preferredController) {
  const summaries = await collectWorkspaceSummaries();
  if (!summaries.length) {
    vscode.window.showInformationMessage('No .map files were found in this workspace.');
    return;
  }
  if (preferredController && preferredController.demo) preferredController = null;
  if (DashboardPanel.current && DashboardPanel.current.demo) {
    DashboardPanel.current.panel.dispose();
    DashboardPanel.current = null;
  }
  const controller = preferredController || DashboardPanel.current;
  if (controller && controller.ready) {
    controller.panel.webview.postMessage({ type: 'workspaceCompare', payload: summaries });
    controller.panel.reveal(vscode.ViewColumn.Active);
    return;
  }
  const firstUri = getActiveMapUri() || normalizeUri(summaries[0].uri);
  await DashboardPanel.show(extensionUri, firstUri, { demo: false, workspaceCompare: summaries });
}

/* -------------------------------------------------------------------------- */
/* Activation                                                                */
/* -------------------------------------------------------------------------- */

async function openFeedback() {
  const zh = /^zh/i.test(vscode.env.language || '');
  const template = zh
    ? '此反馈将公开。请删除公司、路径、文件名和符号名，仅使用自造的最小示例。\n\n问题或建议\n\n复现步骤（可附脱敏的 .map / .sct 片段）\n\n实际结果\n\n期望结果'
    : 'Public issue. Remove company, path, file and symbol names. Use a synthetic minimal example.\n\nProblem or suggestion\n\nSteps (optional sanitized .map / .sct excerpt)\n\nActual result\n\nExpected result';
  const body = template + '\n\nEmbedded Map Viewer ' + getVersion();
  // The destination and content are independent of the current document and webview message.
  const url = require('./package.json').bugs.url + '/new?body=' + encodeURIComponent(body);
  try {
    if (await vscode.env.openExternal(vscode.Uri.parse(url))) return;
  } catch (error) {
    output.appendLine('[feedback] Unable to open the browser.');
  }
  vscode.window.showWarningMessage((zh ? '无法打开浏览器，请访问 ' : 'Open in your browser: ') + require('./package.json').bugs.url);
}

function activate(context) {
  extensionUri = context.extensionUri;
  output = vscode.window.createOutputChannel('Embedded Map Viewer');
  context.subscriptions.push(output);
  output.appendLine('Embedded Map Viewer ' + getVersion() + ' activated.');

  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.name = 'Embedded Map Viewer';
  context.subscriptions.push(statusBarItem);

  const provider = new MapEditorProvider(context.extensionUri);
  context.subscriptions.push(vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
    webviewOptions: { retainContextWhenHidden: true },
    supportsMultipleEditorsPerDocument: true
  }));

  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.open', (argument) => openVisualization(argument)));
  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.feedback', openFeedback));
  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.openSample', () => openDemo()));
  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.openText', (argument) => showOriginalText(normalizeUri(argument) || lastMapUri, false)));
  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.refresh', () => refreshActive()));
  context.subscriptions.push(vscode.commands.registerCommand('embeddedMapViewer.compareWorkspace', () => compareWorkspace(null)));

  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => scheduleStatusUpdate()));
  context.subscriptions.push(vscode.window.onDidChangeActiveColorTheme(() => {
    const theme = themeName();
    for (const controller of controllers) {
      if (controller.ready) controller.panel.webview.postMessage({ type: 'theme', theme });
    }
  }));
  context.subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(() => scheduleStatusUpdate()));
  context.subscriptions.push(vscode.workspace.onDidChangeTextDocument((event) => {
    if (!isMapUri(event.document.uri)) return;
    const text = event.document.getText();
    for (const controller of controllers) {
      if (controller.uri && controller.uri.toString() === event.document.uri.toString()) {
        controller.refreshFromSave(event.document.uri, text);
      }
    }
  }));
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument((document) => {
    if (!isSupportedUri(document.uri)) return;
    invalidateMapCache(document.uri);
    const text = document.getText();
    for (const controller of controllers) {
      if (controller.uri && controller.uri.toString() === document.uri.toString()) {
        controller.refreshFromSave(document.uri, text);
      }
    }
    scheduleStatusUpdate();
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (!event.affectsConfiguration(EXTENSION_ID)) return;
    scheduleStatusUpdate();
    for (const controller of controllers) {
      if (controller.demo) continue;
      controller.load('settings').catch((error) => output.appendLine('[settings] ' + error.message));
    }
  }));

  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{map,ld,sct}');
  context.subscriptions.push(watcher);
  const onExternalChange = (uri) => {
    invalidateMapCache(uri);
    if (/\.(ld|sct)$/i.test(uri.fsPath)) {
      linkerCache.clear();
      for (const controller of controllers) {
        if (controller.uri && isMapUri(controller.uri)) controller.refreshFromSave();
      }
    }
    for (const controller of controllers) {
      if (controller.uri && controller.uri.toString() === uri.toString()) {
        controller.refreshFromSave(uri);
      }
    }
    scheduleStatusUpdate();
  };
  context.subscriptions.push(watcher.onDidChange(onExternalChange));
  context.subscriptions.push(watcher.onDidCreate(onExternalChange));
  context.subscriptions.push(watcher.onDidDelete(onExternalChange));

  scheduleStatusUpdate();
}

function deactivate() {
  if (statusTimer) clearTimeout(statusTimer);
  for (const controller of controllers) {
    try { controller.dispose(); } catch (error) { /* ignore */ }
  }
  controllers.clear();
  if (statusBarItem) statusBarItem.dispose();
  if (output) output.dispose();
}

module.exports = { activate, deactivate };
