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

const minimal = fixture('m0/minimal.map');
const scatter = EMV.parseScatterFile(fixture('m0/minimal.sct'), 'minimal.sct');
function sramCounts(a) {
  const model = EMV.flashMap.buildSramSegments(a, EMV.buildMemoryContext([a]));
  const result = { firmware: 0, reserved: 0, free: 0 };
  for (const seg of model.segments) {
    const key = ['reserved', 'free'].includes(seg.cat) ? seg.cat : 'firmware';
    result[key] += seg.end - seg.start;
  }
  return result;
}

test('M0: no config header, address zero and 4 KiB from map, including page zero', () => {
  const a = EMV.parseMap(minimal);
  const ctx = EMV.buildMemoryContext([a], {flashBaseHex: 'auto', ramTotalKB: 16});
  assert.strictEqual(ctx.flashBase, 0);
  assert.strictEqual(ctx.flashTotal, 32768);
  assert.strictEqual(ctx.ramTotal, 4096);
  assert.strictEqual(ctx.ramSource, 'map execution region');
  const flash = EMV.flashMap.buildFlashSegments([{name:'minimal.map', analysis:a}], ctx);
  const pages = EMV.flashMap.buildPageModel(flash, ctx);
  assert.strictEqual(pages.pages[0].ratio, 1);
  assert.strictEqual(pages.pages[15].ratio, (15980 - 15 * 1024) / 1024);
  assert.strictEqual(EMV.resolveMemory(a).flashTotal, 32768);
});

test('M0: ROM follows reported RO + initialized RW without inferring compression', () => {
  const a = EMV.parseMap(minimal);
  assert.deepStrictEqual(a.reported, {ro:15940, rw:3440, rom:15980});
  assert.strictEqual(a.totals.rom, 15980);
  assert.strictEqual(a.totals.compressed, 0);
  const b = EMV.parseMap(minimal.replace('ABSOLUTE)', 'ABSOLUTE, COMPRESSED [0x3e50])'));
  assert.strictEqual(b.totals.compressed, 0x3e50);
});

test('M0: actual span includes 15 bytes of padding and excludes EMPTY + UNINIT', () => {
  const a = EMV.parseMap(minimal);
  assert.strictEqual(a.totals.ram, 3169);
  assert.strictEqual(a.paddingBytes, 15);
  assert.strictEqual(EMV.ramUsage(a.totals), 3184);
  assert.strictEqual(EMV.summarize(a).totals.ram, 3184);
  assert.strictEqual(a.totals.reservedRam, 260);
  assert.deepStrictEqual(sramCounts(a), {firmware:3184, reserved:260, free:652});
  assert.deepStrictEqual(a.modules.map(m => m.name), ['main.o']);
  assert.deepStrictEqual(EMV.flashMap.findRegionAlerts(a.regions), []);
  assert.deepStrictEqual(a.regions.filter(r => r.reserved).map(r=>r.size), [0,0]);
});

test('M0: RAM without reservations leaves 912 bytes, without double counting padding', () => {
  const a = EMV.parseMap(minimal.split('Execution Region RW_SHARED')[0]);
  assert.deepStrictEqual(sramCounts(a), {firmware:3184, reserved:0, free:912});
  assert.strictEqual(EMV.ramUsage(a.totals),3184);
});

test('Scatter EMPTY can supply a missing attribute, only at the matching name and address', () => {
  const other = minimal.replaceAll('anon$$obj.o', 'custom.o');
  assert.strictEqual(EMV.parseMap(other).regions[3].reserved, false);
  assert.strictEqual(EMV.parseMap(other, {scatter:scatter.memory}).regions[3].reserved, true);
  assert.strictEqual(EMV.parseMap(other.replaceAll('0x20000ec4','0x20000ec0'),
    {scatter:scatter.memory}).regions[3].reserved, false);
  assert.strictEqual(scatter.regions[3].reserved, true);
  assert.strictEqual(scatter.memory.flash.base, 0);
  assert.strictEqual(scatter.memory.ram.size, 4096);
  assert.strictEqual(EMV.parseScatterFile('POOL 0x20001000 EMPTY -0x100 { }').memory.flash, null);
});

test('A genuine full region, a mixed region and another anonymous section still warn', () => {
  for (const txt of [minimal.replace('RW_SHARED.bss', 'real.bss'),
    minimal.replace('anon$$obj.o', 'real.o'),
    minimal.replace('Execution Region RW_FLAG', '0x20000ec4 - 0x1 Zero RW 5 .bss real.o\nExecution Region RW_FLAG')]) {
    const a = EMV.parseMap(txt);
    assert.ok(EMV.flashMap.findRegionAlerts(a.regions).some(entry => entry.region.name === 'RW_SHARED'));
    assert.strictEqual(EMV.ramUsage(a.totals),3440);
  }
});

test('Reservation alone in pasted map excerpt has no active RAM or tight warning', () => {
  const a = EMV.parseMap(minimal.slice(minimal.indexOf('Execution Region RW_SHARED')).split('Image component')[0]);
  assert.strictEqual(a.kind,'armcc');
  assert.strictEqual(EMV.ramUsage(a.totals),0);
  assert.strictEqual(a.totals.reservedRam,260);
  assert.deepStrictEqual(EMV.flashMap.findRegionAlerts(a.regions),[]);
});

test('Execution-only map can populate Flash at zero without any section rows', () => {
  const a = EMV.parseMap('Execution Region CODE (Exec base: 0x0, Size: 0x100, Max: 0x4000)');
  const ctx = EMV.buildMemoryContext([a]);
  const model = EMV.flashMap.buildFlashSegments([{analysis:a}],ctx);
  assert.strictEqual(ctx.flashBase,0);
  assert.strictEqual(ctx.flashTotal,16384);
  assert.strictEqual(model.segments[0].cat,'code');
  assert.strictEqual(model.segments[0].end,256);
});

test('Overlaid RAM regions and RAM code are counted only once', () => {
  const a = EMV.parseMap(minimal + '\nExecution Region FUNC (Exec base: 0x20000000, Size: 0x20, Max: 0x80)\n 0x20000000 0x100 0x20 Code RO 9 .ramfunc main.o');
  assert.strictEqual(a.totals.ramfunc,32);
  assert.strictEqual(EMV.ramUsage(a.totals),3184);
  assert.deepStrictEqual(sramCounts(a), {firmware:3184, reserved:260, free:652});
});

test('Manual overrides win and unrelated siblings cannot expand a zero-based device', () => {
  const inputs = [EMV.parseMap(minimal),EMV.parseMap(fixture('armcc-edge.map'))];
  const ctx = EMV.buildMemoryContext(inputs);
  assert.strictEqual(ctx.flashTotal,32768);
  assert.strictEqual(ctx.ramTotal,4096);
  const manual = EMV.buildMemoryContext(inputs, {forceRamSize:true, ramTotalKB:8, flashBaseHex:'0x00000000'});
  assert.strictEqual(manual.ramTotal,8192);
  assert.strictEqual(manual.ramSource,'settings');
  const panel = EMV.buildMemoryContext(inputs, {forceRamSize:true,ramTotalKB:8}, {ramTotalKB:4});
  assert.strictEqual(panel.ramTotal,4096);
  assert.strictEqual(panel.ramSource,'manual');
});

test('No summary keeps object totals. Missing map bounds can use the selected scatter file', () => {
  const a = EMV.parseMap(minimal.split('  Total RO')[0]);
  assert.strictEqual(a.totals.rom,15979);
  const b = EMV.parseMap('Memory Map of the image\nTotal ROM Size 100\nTotal RW Size 40',{scatter:scatter.memory});
  assert.strictEqual(EMV.ramUsage(b.totals),40);
  assert.strictEqual(EMV.buildMemoryContext([b]).flashBase,0);
  assert.strictEqual(EMV.buildMemoryContext([b]).ramSource,'minimal.sct');
});

test('A module starting at address zero retains that address across later data sections', () => {
  const a = EMV.parseMap(minimal);
  assert.strictEqual(a.modules[0].address, 0);
  assert.deepStrictEqual(EMV.estimateUsage([a], EMV.buildMemoryContext([a])), {flashUsed:15980, ramUsed:3184});
});

test('Missing bounds and the unbounded Max sentinel use scatter limits or labeled settings', () => {
  const a = EMV.parseMap('Execution Region FLASH (Base: 0x0, Size: 0x40, Max: 0xffffffff)');
  const ctx = EMV.buildMemoryContext([a], {flashTotalKB:16});
  assert.strictEqual(ctx.flashTotal,16384);
  assert.strictEqual(ctx.flashBase,0);
  assert.ok(ctx.source.includes('settings'));
  const b = EMV.parseMap('Execution Region RW_IRAM1 (Exec base: 0x20000000, Size: 0x40, Max: 0xffffffff)',
    {scatter:scatter.memory});
  assert.strictEqual(EMV.buildMemoryContext([b]).ramTotal,4096);
  assert.strictEqual(EMV.buildMemoryContext([b]).ramSource,'minimal.sct');
});

test('Changing only the scatter file does not mutate a cached map or mask later real use', () => {
  const text = minimal.replaceAll('anon$$obj.o','other.o');
  const cached = EMV.parseMap(text);
  const reserved = EMV.parseMap(text, {scatter:scatter.memory});
  assert.strictEqual(EMV.ramUsage(reserved.totals),3184);
  assert.strictEqual(EMV.ramUsage(cached.totals),3440);
  assert.strictEqual(EMV.ramUsage(EMV.parseMap(text).totals),3440);
});

test('Removing the synthetic BSS keeps other bytes belonging to the same anonymous object', () => {
  const a = EMV.parseMap(minimal.replace('0 0 0 0 256 0 anon', '0 0 0 0 264 0 anon'));
  assert.strictEqual(a.modules.find(m => m.name === 'anon$$obj.o').zi,8);
});

if (failed) {
  console.error('\n' + failed + ' test(s) failed, ' + passed + ' passed.');
  process.exit(1);
}
console.log('\nAll ' + passed + ' tests passed.');
