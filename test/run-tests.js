'use strict';

/* Zero-dependency parser regression suite: node test/run-tests.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const EMV = require(path.join(__dirname, '..', 'media', 'parsers.js'));
require(path.join(__dirname, '..', 'media', 'sample-data.js'));
require(path.join(__dirname, '..', 'media', 'flash-map.js'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('ok ' + passed + ' - ' + name);
  } catch (error) {
    failed += 1;
    console.error('not ok - ' + name);
    console.error(error && error.stack ? error.stack : error);
  }
}

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
}

test('ARMCC: six numeric columns map to Code/inc/RO/RW/ZI/Debug without adding inc.data to Code', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'), { name: 'armcc-edge.map' });
  assert.strictEqual(analysis.kind, 'armcc');
  assert.strictEqual(analysis.activeComponents.length, 2);
  assert.strictEqual(analysis.totals.code, 110);
  assert.strictEqual(analysis.totals.incData, 22);
  assert.strictEqual(analysis.totals.ro, 33);
  assert.strictEqual(analysis.totals.rw, 11);
  assert.strictEqual(analysis.totals.zi, 42);
  assert.strictEqual(analysis.totals.rom, 154);
  assert.strictEqual(analysis.totals.ram, 53);
});

test('ARMCC: library aggregate rows are parsed but do not inflate the object totals', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.strictEqual(analysis.components.length, 3);
  assert.strictEqual(analysis.modules.length, 2);
  assert.ok(analysis.modules.some((module) => module.componentType === 'libraryMember'));
  assert.strictEqual(analysis.reported.rom, 154);
});

test('ARMCC: ramfunc is precise, startup Code RW and .bss.fast are not ramfunc', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.strictEqual(analysis.totals.ramfunc, 16);
  const startup = analysis.sections.find((section) => section.name === '.text.startup');
  const bssFast = analysis.sections.find((section) => section.name === '.bss.fast');
  const ramfunc = analysis.sections.find((section) => section.name === '.ramfunc.foo');
  assert.ok(startup);
  assert.strictEqual(startup.ramfunc, false);
  assert.ok(bssFast);
  assert.strictEqual(bssFast.ramfunc, false);
  assert.ok(ramfunc);
  assert.strictEqual(ramfunc.ramfunc, true);
  assert.strictEqual(analysis.totals.ramWithRamfunc, 69);
});

test('ARMCC: PAD rows are skipped and * kept markers do not break section parsing', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.ok(!analysis.sections.some((section) => section.type === 'PAD'));
  const foo = analysis.sections.find((section) => section.name === '.text.foo');
  assert.ok(foo);
  assert.strictEqual(foo.keep, true);
  assert.ok(analysis.paddingBytes > 0);
});

test('ARMCC: UNINIT execution region is marked reserved and remains neutral data', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  const uninit = analysis.execRegions.find((region) => region.name === 'ER_UNINIT');
  assert.ok(uninit);
  assert.strictEqual(uninit.uninit, true);
  const region = analysis.regions.find((item) => item.name === 'ER_UNINIT');
  assert.ok(region);
  assert.strictEqual(region.reserved, true);
  const section = analysis.sections.find((item) => item.name === '.noinit.ipc_slot');
  assert.ok(section);
  assert.strictEqual(section.reserved, true);
});

test('ARMCC: source-file records are normalized to forward slashes', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.strictEqual(analysis.sourceFilesByObject['foo.o'], '../Src/foo.c');
  const foo = analysis.sections.find((section) => section.name === '.text.foo');
  assert.strictEqual(foo.sourceFile, '../Src/foo.c');
  assert.strictEqual(analysis.symbols.find((symbol) => symbol.name === 'foo').sourceFile, '../Src/foo.c');
});

test('ARMCC: removed unused sections and their advertised total are exposed', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.strictEqual(analysis.removed.length, 2);
  assert.strictEqual(analysis.removedTotal, 32);
  assert.strictEqual(analysis.removedDeclaredTotal, 32);
  assert.strictEqual(analysis.removedByObject['foo.o'].bytes, 24);
});

test('ARMCC: flash and SRAM context is inferred from load / execution regions', () => {
  const analysis = EMV.parseMap(fixture('armcc-edge.map'));
  assert.strictEqual(analysis.memory.flash.base, 0x08000000);
  assert.strictEqual(analysis.memory.flash.size, 0x20000);
  assert.strictEqual(analysis.memory.ram.base, 0x20000000);
  assert.strictEqual(analysis.memory.ram.size, 0x8000);
});

test('GNU LD: memory configuration and input sections aggregate per object', () => {
  const analysis = EMV.parseMap(fixture('gcc-basic.map'), { name: 'gcc-basic.map' });
  assert.strictEqual(analysis.kind, 'gcc');
  assert.strictEqual(analysis.memory.flash.base, 0x08000000);
  assert.strictEqual(analysis.memory.flash.size, 0x20000);
  assert.strictEqual(analysis.memory.ram.size, 0x8000);
  assert.strictEqual(analysis.modules.length, 2);
  assert.strictEqual(analysis.totals.code, 0x110);
  assert.strictEqual(analysis.totals.ro, 0x40);
  assert.strictEqual(analysis.totals.rw, 0x20);
  assert.strictEqual(analysis.totals.zi, 0x40);
  assert.strictEqual(analysis.totals.rom, 0x170);
  assert.strictEqual(analysis.totals.ram, 0x60);
  assert.strictEqual(analysis.totals.ramfunc, 0x10);
});

test('GNU LD: .ramfunc input section is detected from a RAM address', () => {
  const analysis = EMV.parseMap(fixture('gcc-basic.map'));
  const section = analysis.sections.find((item) => item.name === '.ramfunc.uart');
  assert.ok(section);
  assert.strictEqual(section.ramfunc, true);
  assert.strictEqual(section.execInRam, true);
});

test('Linker script: 128K / 1M suffix and hexadecimal values are parsed', () => {
  const analysis = EMV.parseLinkerScript(fixture('generic.ld'), 'generic.ld');
  assert.strictEqual(analysis.kind, 'linker');
  assert.strictEqual(analysis.memory.flash.base, 0x08000000);
  assert.strictEqual(analysis.memory.flash.size, 128 * 1024);
  assert.strictEqual(analysis.memory.ram.base, 0x20000000);
  assert.strictEqual(analysis.memory.ram.size, 32 * 1024);
  assert.strictEqual(analysis.memory.regions.length, 3);
  const ccm = analysis.memory.regions.find((region) => region.name === 'CCM');
  assert.ok(ccm);
  assert.strictEqual(ccm.size, 8 * 1024);
});

test('Scatter file: load/execution regions and UNINIT are recognized', () => {
  const text = [
    'LR_IROM1 0x08000000 0x00020000 {',
    '  ER_IROM1 0x08000000 0x00020000 { }',
    '  RW_IRAM1 0x20000000 0x00008000 { }',
    '  RW_UNINIT 0x20008000 UNINIT 0x00001000 { }',
    '}'
  ].join('\n');
  const analysis = EMV.parseScatterFile(text, 'demo.sct');
  assert.strictEqual(analysis.kind, 'scatter');
  assert.strictEqual(analysis.memory.flash.size, 0x20000);
  assert.ok(analysis.memory.ram);
  assert.strictEqual(analysis.memory.ram.size, 0x8000);
  assert.ok(analysis.scatterRegions.some((region) => region.reserved));
});

test('Build log: multiple Program Size lines become a trend series', () => {
  const analysis = EMV.parseBuildLog(fixture('build-history.log'));
  assert.ok(analysis);
  assert.strictEqual(analysis.kind, 'build-log');
  assert.strictEqual(analysis.builds.length, 3);
  assert.strictEqual(analysis.builds[0].code, 1000);
  assert.strictEqual(analysis.builds[2].rom, 1150 + 240 + 24);
  assert.strictEqual(analysis.builds[2].ram, 24 + 340);
});

test('CSV fallback: quoted values and a simple module table are accepted', () => {
  const text = 'Module,Code,RO Data,RW Data,ZI Data\n"main, core",100,20,10,30\nuart,80,16,4,20\n';
  const analysis = EMV.parseMap(text);
  assert.strictEqual(analysis.kind, 'csv');
  assert.strictEqual(analysis.modules.length, 2);
  assert.strictEqual(analysis.modules.find((module) => module.name === 'main, core').zi, 30);
});

test('Whitespace six-column table fallback is recognized without a full map', () => {
  const text = [
    'Code (inc. data) RO Data RW Data ZI Data Debug Object Name',
    '100 20 30 10 40 5 alpha.o',
    '50 4 8 2 16 3 beta.o'
  ].join('\n');
  const analysis = EMV.parseMap(text);
  assert.strictEqual(analysis.kind, 'table');
  assert.strictEqual(analysis.modules.length, 2);
  assert.strictEqual(analysis.totals.code, 150);
  assert.strictEqual(analysis.totals.rom, 150 + 38 + 12);
});

test('Safe numeric expression parser supports arithmetic and rejects identifiers', () => {
  assert.strictEqual(EMV.evaluateExpression('128K'), 131072);
  assert.strictEqual(EMV.evaluateExpression('0x1000 + 4 * 16'), 4160);
  assert.strictEqual(EMV.evaluateExpression('1M - 4'), 1048572);
  assert.strictEqual(EMV.evaluateExpression('ORIGIN(FLASH)'), null);
});

test('CSV sanitization prevents formula injection but preserves negative numbers', () => {
  assert.strictEqual(EMV.sanitizeCsvCell(-5), '-5');
  assert.strictEqual(EMV.sanitizeCsvCell(12.5), '12.5');
  assert.ok(EMV.sanitizeCsvCell('=cmd|calc').startsWith("'="));
  assert.ok(EMV.sanitizeCsvCell('@SUM(A1)').startsWith("'@"));
  assert.strictEqual(EMV.sanitizeCsvCell('normal'), 'normal');
  assert.strictEqual(EMV.sanitizeCsvCell('a,b'), '"a,b"');
});

test('Sample map is generic, realistic and internally consistent', () => {
  const sample = EMV.getSampleMap();
  const analysis = EMV.parseMap(sample.text, { name: 'Application.map' });
  assert.strictEqual(analysis.kind, 'armcc');
  assert.strictEqual(analysis.modules.length, 30);
  assert.strictEqual(analysis.removedTotal, 2084);
  assert.strictEqual(analysis.totals.rom, analysis.totals.code + analysis.totals.ro + analysis.totals.rw);
  assert.strictEqual(analysis.totals.ram, analysis.totals.rw + analysis.totals.zi);
  assert.strictEqual(analysis.totals.ramfunc, 768);
  assert.ok(analysis.warnings.length === 0);
  const flashSectionBytes = analysis.sections.reduce((sum, section) => {
    if (section.debug) return sum;
    let address = section.loadAddress;
    if (!Number.isFinite(address)) address = section.execAddress;
    return address >= 0x08000000 && address < 0x08020000 ? sum + section.size : sum;
  }, 0);
  assert.strictEqual(flashSectionBytes, analysis.totals.rom);
});

test('Chip context combines bootloader and application maps and honors custom partitions', () => {
  const app = EMV.parseMap(EMV.getSampleMap().text, { name: 'Application.map' });
  const boot = EMV.parseMap(EMV.getSampleBootloaderMap().text, { name: 'Bootloader.map' });
  const settings = EMV.getSampleSettings();
  const context = EMV.buildMemoryContext([app, boot], settings);
  assert.strictEqual(context.flashBase, 0x08000000);
  assert.strictEqual(context.flashTotal, 128 * 1024);
  assert.strictEqual(context.pageSize, 1024);
  assert.strictEqual(context.ramTotal, 32 * 1024);
  assert.strictEqual(context.partitions.length, 4);
});

test('In-page overrides beat auto-detected flash capacity', () => {
  const app = EMV.parseMap(EMV.getSampleMap().text, { name: 'Application.map' });
  const settings = EMV.getSampleSettings();
  const context = EMV.buildMemoryContext([app], settings, { flashTotalKB: 256, flashPageSizeBytes: 2048 });
  assert.strictEqual(context.flashTotal, 256 * 1024);
  assert.strictEqual(context.pageSize, 2048);
});

test('Flash segments: app code is labelled Code, not inherited Unallocated text', () => {
  const app = EMV.parseMap(EMV.getSampleMap().text, { name: 'Application.map' });
  const boot = EMV.parseMap(EMV.getSampleBootloaderMap().text, { name: 'Bootloader.map' });
  const context = EMV.buildMemoryContext([app, boot], EMV.getSampleSettings());
  const model = EMV.flashMap.buildFlashSegments([
    { name: 'Bootloader.map', analysis: boot },
    { name: 'Application.map', analysis: app }
  ], context);
  const code = model.segments.find((segment) => segment.cat === 'code');
  assert.ok(code);
  assert.strictEqual(code.label, 'Code');
  assert.ok(model.segments.some((segment) => segment.cat === 'bootloader' && segment.label === 'Bootloader'));
  assert.ok(model.segments.some((segment) => segment.label === 'Free in Bootloader slot'));
});

test('Flash segments: CRC object code is not mistaken for the firmware integrity tail', () => {
  const app = EMV.parseMap(EMV.getSampleMap().text, { name: 'Application.map' });
  const context = EMV.buildMemoryContext([app], EMV.getSampleSettings());
  const model = EMV.flashMap.buildFlashSegments([{ name: 'Application.map', analysis: app }], context);
  const integrity = model.segments.filter((segment) => segment.cat === 'integrity');
  assert.ok(integrity.length);
  const integrityBytes = integrity.reduce((sum, segment) => sum + (segment.end - segment.start), 0);
  assert.strictEqual(integrityBytes, 44);
  const mwCrc = model.sections.filter((section) => section.module === 'mw_crc.o');
  assert.ok(mwCrc.length);
  assert.ok(mwCrc.every((section) => section.cat !== 'integrity'));
});

test('Text fallback does not throw on arbitrary notes', () => {
  const analysis = EMV.parseMap('This is just a note about a build.\nNothing structured here.');
  assert.strictEqual(analysis.kind, 'text');
  assert.ok(analysis.warnings.length > 0);
});

test('Region alerts: exclude fixed reservations, missing limits, and healthy regions', () => {
  const regions = [
    { name: 'fixed', reserved: true, size: 100, max: 100 },
    { name: 'unknown', size: 100, max: 0 },
    { name: 'healthy', size: 84, max: 100 },
    { name: 'at threshold', size: 85, max: 100 },
    { name: 'full', size: 100, max: 100 },
    { name: 'over', size: 110, max: 100 }
  ];
  const alerts = EMV.flashMap.findRegionAlerts(regions);
  assert.deepStrictEqual(alerts.map((entry) => entry.region.name), ['over', 'full', 'at threshold']);
  assert.deepStrictEqual(alerts.map((entry) => entry.headroom), [-10, 0, 15]);
  assert.strictEqual(alerts[0].index, 5);
  assert.deepStrictEqual(EMV.flashMap.findRegionAlerts(regions.slice(0, 3)), []);
});

test('Region alerts: the demo flags ER_ZI without counting UNINIT', () => {
  const analysis = EMV.parseMap(EMV.getSampleMap().text, { name: 'Application.map' });
  const alerts = EMV.flashMap.findRegionAlerts(analysis.regions);
  assert.strictEqual(alerts[0].region.name, 'ER_ZI');
  assert.ok(Math.abs(alerts[0].percent - 93.2) < 0.1);
  assert.ok(alerts.every((entry) => !entry.region.reserved));
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed, ' + passed + ' passed.');
  process.exit(1);
}
console.log('\nAll ' + passed + ' tests passed.');
