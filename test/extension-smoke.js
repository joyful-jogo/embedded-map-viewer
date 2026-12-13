'use strict';

/*
 * Headless host smoke test: stubs only the VS Code API surface used by
 * extension.js, activates the extension, opens the built-in demo, sends
 * "ready" and checks the generated HTML + init payload.
 * Run: node test/extension-smoke.js
 */
const assert = require('assert');
const path = require('path');
const Module = require('module');

const project = path.join(__dirname, '..');
const commands = Object.create(null);
const messages = [];
let webviewMessageHandler = null;
let statusItem = null;
let lastPanel = null;
let tabsHandler = null;

function disposable() {
  return { dispose() {} };
}

function makeUri(fsPath) {
  return {
    scheme: 'file',
    fsPath: fsPath,
    path: fsPath.replace(/\\/g, '/'),
    toString() {
      return 'file:///' + this.fsPath.replace(/\\/g, '/');
    }
  };
}

function joinPath(base, ...parts) {
  return makeUri(path.join(base.fsPath, ...parts));
}

const vscode = {
  Uri: {
    file: makeUri,
    joinPath,
    parse(value) {
      if (String(value).startsWith('file:///')) {
        return makeUri(decodeURIComponent(String(value).slice(8)));
      }
      return { scheme: String(value).split(':')[0], fsPath: '', toString: () => value };
    }
  },
  ViewColumn: { Active: -1, Beside: -2 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
  TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
  ThemeColor: function (id) { this.id = id; },
  MarkdownString: function () {
    this.value = '';
    this.appendText = function (text) { this.value += String(text); return this; };
    this.appendMarkdown = function (text) { this.value += String(text); return this; };
  },
  Position: function (line, character) { this.line = line; this.character = character; },
  Range: function (start, end) { this.start = start; this.end = end; },
  Selection: function (start, end) { this.start = start; this.end = end; },
  window: {
    activeColorTheme: { kind: 1 },
    activeTextEditor: undefined,
    tabGroups: {
      activeTabGroup: { activeTab: undefined },
      onDidChangeTabs: (handler) => { tabsHandler = handler; return disposable(); }
    },
    onDidChangeActiveTextEditor: () => disposable(),
    onDidChangeActiveColorTheme: () => disposable(),
    createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
    createStatusBarItem: () => {
      statusItem = {
        text: '', tooltip: '', command: null, backgroundColor: null, name: '',
        show() { this.visible = true; },
        hide() { this.visible = false; },
        dispose() {}
      };
      return statusItem;
    },
    registerCustomEditorProvider: () => disposable(),
    createWebviewPanel: () => {
      const panel = {
        visible: true,
        webview: {
          options: {},
          html: '',
          cspSource: 'https://webview.example',
          asWebviewUri(uri) { return { toString: () => 'https://webview.example/' + path.basename(uri.fsPath) }; },
          onDidReceiveMessage(handler) { webviewMessageHandler = handler; return disposable(); },
          postMessage(message) { messages.push(message); return Promise.resolve(true); }
        },
        onDidDispose: () => disposable(),
        onDidChangeViewState: () => disposable(),
        reveal() {},
        dispose() {}
      };
      lastPanel = panel;
      return panel;
    },
    showInformationMessage: () => Promise.resolve(),
    showWarningMessage: () => Promise.resolve(),
    showErrorMessage: () => Promise.resolve(),
    showSaveDialog: () => Promise.resolve(undefined),
    showTextDocument: () => Promise.resolve({ selection: null, revealRange() {} })
  },
  workspace: {
    workspaceFolders: [{ uri: makeUri(project), name: 'embedded-map-viewer' }],
    getConfiguration: () => ({
      get(key, fallback) { return fallback; }
    }),
    findFiles: async () => [],
    onDidChangeTextDocument: () => disposable(),
    onDidSaveTextDocument: () => disposable(),
    onDidChangeConfiguration: () => disposable(),
    createFileSystemWatcher: () => ({
      onDidChange: () => disposable(),
      onDidCreate: () => disposable(),
      onDidDelete: () => disposable(),
      dispose() {}
    }),
    openTextDocument: async (uri) => ({ uri, getText: () => '', lineCount: 1 })
  },
  commands: {
    registerCommand(id, handler) {
      commands[id] = handler;
      return disposable();
    },
    executeCommand: async () => undefined
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscode;
  return originalLoad.call(this, request, parent, isMain);
};

(async () => {
  const extension = require(path.join(project, 'extension.js'));
  const subscriptions = [];
  extension.activate({ extensionUri: makeUri(project), subscriptions });
  assert.strictEqual(typeof commands['embeddedMapViewer.openSample'], 'function');
  assert.ok(statusItem, 'status bar item should be created');

  await commands['embeddedMapViewer.openSample']();
  assert.ok(webviewMessageHandler, 'webview message handler should be registered');

  await webviewMessageHandler({ type: 'ready' });
  await new Promise((resolve) => setTimeout(resolve, 80));

  const init = messages.find((message) => message.type === 'init');
  assert.ok(init, 'init message should be posted after ready');
  assert.strictEqual(init.payload.mode, 'demo');
  assert.strictEqual(init.payload.documents.length, 2);
  assert.strictEqual(init.payload.context.flashTotal, 128 * 1024);
  assert.ok(init.payload.demoBuilds.length >= 2);

  assert.ok(lastPanel && lastPanel.webview.html.length > 1000, 'webview HTML should be generated');
  assert.ok(lastPanel.webview.html.indexOf('nonce=') !== -1, 'CSP nonce should be present');
  assert.ok(lastPanel.webview.html.indexOf('{{') === -1, 'all HTML placeholders should be replaced');
  assert.ok(lastPanel.webview.html.includes('data-host-locale="en"'));
  assert.ok(lastPanel.webview.html.includes('https://webview.example/i18n.js'));
  assert.ok(init.payload.documents[0].text.indexOf('Image component sizes') !== -1);

  messages.length = 0;
  const logUri = makeUri(path.join(project, 'samples', 'build-history.log'));
  await commands['embeddedMapViewer.open'](logUri);
  await webviewMessageHandler({ type: 'ready' });
  await new Promise((resolve) => setTimeout(resolve, 120));
  const logInit = messages.find((message) => message.type === 'init');
  assert.ok(logInit, 'build log should produce an init payload');
  assert.strictEqual(logInit.payload.documents[0].kind, 'build-log');
  assert.ok(logInit.payload.documents[0].text.indexOf('Program Size:') !== -1);

  // Opening the same file should reveal the existing panel. Opening a
  // different file of the same kind of dashboard must change its contents.
  const logPanel = lastPanel;
  await commands['embeddedMapViewer.open'](logUri);
  assert.strictEqual(lastPanel, logPanel, 'same file should reuse its panel');

  messages.length = 0;
  const linkerUri = makeUri(path.join(project, 'samples', 'generic-cortex-m.ld'));
  await commands['embeddedMapViewer.open'](linkerUri);
  await webviewMessageHandler({ type: 'ready' });
  const linkerInit = messages.find((message) => message.type === 'init');
  assert.ok(linkerInit, 'opening a different file should initialize its view');
  assert.strictEqual(linkerInit.payload.documents[0].uri, linkerUri.toString(),
    'opening a linker script after a build log must display the linker script');
  assert.notStrictEqual(lastPanel, logPanel, 'different files should not reuse a stale panel');

  const sampleUri = makeUri(path.join(project, 'samples', 'Application.map'));
  vscode.window.tabGroups.activeTabGroup.activeTab = { input: { uri: sampleUri } };
  assert.strictEqual(typeof tabsHandler, 'function');
  tabsHandler();
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.ok(statusItem.text.indexOf('Flash') !== -1, 'status bar should show flash usage: ' + statusItem.text);
  assert.ok(statusItem.text.indexOf('RAM') !== -1, 'status bar should show RAM usage');

  extension.deactivate();
  console.log('extension smoke test passed: demo payload, context, ready/init message');
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
