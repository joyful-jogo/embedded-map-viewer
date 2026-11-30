/*
 * Built-in, generic Cortex-M4 demo data.
 * No vendor, board, company or private project names are used.
 * The map is generated deterministically so totals and sections always agree.
 */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});

  var APP_BASE = 0x08004000;
  var APP_MAX = 0x00010000;
  var RAM_BASE = 0x20000000;

  var objects = [
    { name: 'startup_cm4.o', path: '..\\Startup\\startup_cm4.s', code: 432, inc: 48, ro: 416, rw: 0, zi: 1536, debug: 820, funcs: ['Reset_Handler', 'SystemInit'], data: ['g_pfnVectors'] },
    { name: 'main.o', path: '..\\App\\Src\\main.c', code: 520, inc: 72, ro: 64, rw: 4, zi: 1024, debug: 940, funcs: ['main', 'Error_Handler'], data: ['g_boot_reason'] },
    { name: 'app_main.o', path: '..\\App\\Src\\app_main.c', code: 1800, inc: 116, ro: 320, rw: 0, zi: 256, debug: 1680, funcs: ['app_init', 'app_run', 'app_shutdown'], data: ['g_app_state'] },
    { name: 'app_shell.o', path: '..\\App\\Src\\app_shell.c', code: 3200, inc: 240, ro: 640, rw: 0, zi: 4096, debug: 2100, funcs: ['shell_execute', 'shell_parse', 'shell_help'], data: ['g_shell_buffer'] },
    { name: 'app_console.o', path: '..\\App\\Src\\app_console.c', code: 2200, inc: 180, ro: 512, rw: 68, zi: 512, debug: 1440, funcs: ['console_write', 'console_flush'], data: ['g_console_cfg'] },
    { name: 'app_protocol.o', path: '..\\App\\Src\\app_protocol.c', code: 2700, inc: 210, ro: 768, rw: 0, zi: 768, debug: 1900, funcs: ['proto_decode', 'proto_encode', 'proto_checksum'], data: [] },
    { name: 'ctrl_motor.o', path: '..\\Control\\Src\\ctrl_motor.c', code: 4600, inc: 360, ro: 160, rw: 16, zi: 128, debug: 2600, funcs: ['motor_control_task', 'motor_set_speed', 'motor_stop'], data: ['g_motor_cfg'] },
    { name: 'ctrl_pid.o', path: '..\\Control\\Src\\ctrl_pid.c', code: 1600, inc: 120, ro: 32, rw: 0, zi: 32, debug: 980, funcs: ['pid_update', 'pid_reset'], data: [] },
    { name: 'ctrl_traj.o', path: '..\\Control\\Src\\ctrl_traj.c', code: 1800, inc: 140, ro: 192, rw: 0, zi: 96, debug: 1100, funcs: ['traj_plan', 'traj_next'], data: [] },
    { name: 'motor_fast.o', path: '..\\Control\\Src\\motor_fast.c', code: 1600, inc: 128, ro: 0, rw: 0, zi: 64, debug: 700, funcs: ['foc_current_loop', 'foc_pwm_update'], data: [], ramfunc: 768, ramfuncSection: '.ramfunc.motor_fast' },
    { name: 'drv_uart.o', path: '..\\Drivers\\Src\\drv_uart.c', code: 1200, inc: 96, ro: 128, rw: 24, zi: 512, debug: 760, funcs: ['uart_init', 'uart_send', 'uart_irq'], data: ['g_uart_handle'] },
    { name: 'drv_spi.o', path: '..\\Drivers\\Src\\drv_spi.c', code: 900, inc: 64, ro: 64, rw: 12, zi: 128, debug: 520, funcs: ['spi_transfer', 'spi_init'], data: ['g_spi_state'] },
    { name: 'drv_adc.o', path: '..\\Drivers\\Src\\drv_adc.c', code: 1100, inc: 96, ro: 96, rw: 8, zi: 256, debug: 640, funcs: ['adc_start', 'adc_read'], data: ['g_adc_dma'] },
    { name: 'drv_can.o', path: '..\\Drivers\\Src\\drv_can.c', code: 1500, inc: 128, ro: 128, rw: 32, zi: 384, debug: 880, funcs: ['can_init', 'can_send', 'can_rx_irq'], data: ['g_can_cfg'] },
    { name: 'drv_flash.o', path: '..\\Drivers\\Src\\drv_flash.c', code: 1100, inc: 80, ro: 64, rw: 0, zi: 64, debug: 600, funcs: ['flash_read', 'flash_write'], data: [] },
    { name: 'hal_gpio.o', path: '..\\HAL\\Src\\hal_gpio.c', code: 600, inc: 40, ro: 32, rw: 0, zi: 64, debug: 380, funcs: ['gpio_config', 'gpio_write'], data: [] },
    { name: 'hal_rcc.o', path: '..\\HAL\\Src\\hal_rcc.c', code: 700, inc: 48, ro: 48, rw: 0, zi: 32, debug: 400, funcs: ['clock_init', 'clock_get_hz'], data: [] },
    { name: 'hal_tim.o', path: '..\\HAL\\Src\\hal_tim.c', code: 800, inc: 56, ro: 32, rw: 0, zi: 48, debug: 450, funcs: ['tim_start', 'tim_stop'], data: [] },
    { name: 'mw_ringbuf.o', path: '..\\Middleware\\Src\\mw_ringbuf.c', code: 500, inc: 32, ro: 32, rw: 0, zi: 2048, debug: 300, funcs: ['rb_push', 'rb_pop'], data: ['g_rb'] },
    { name: 'mw_crc.o', path: '..\\Middleware\\Src\\mw_crc.c', code: 300, inc: 16, ro: 32, rw: 0, zi: 0, debug: 220, funcs: ['crc32_update'], data: [] },
    { name: 'mw_sched.o', path: '..\\Middleware\\Src\\mw_sched.c', code: 3200, inc: 260, ro: 256, rw: 24, zi: 6144, debug: 1900, funcs: ['sched_init', 'sched_run', 'sched_add'], data: ['g_sched'] },
    { name: 'mw_log.o', path: '..\\Middleware\\Src\\mw_log.c', code: 600, inc: 40, ro: 128, rw: 0, zi: 256, debug: 340, funcs: ['log_write', 'log_dump'], data: [] },
    { name: 'mw_ota.o', path: '..\\Middleware\\Src\\mw_ota.c', code: 1500, inc: 120, ro: 256, rw: 16, zi: 256, debug: 900, funcs: ['ota_begin', 'ota_commit', 'ota_rollback'], data: ['g_ota_ctx'] },
    { name: 'bsp_board.o', path: '..\\BSP\\Src\\bsp_board.c', code: 1200, inc: 88, ro: 256, rw: 8, zi: 256, debug: 700, funcs: ['board_init', 'board_selftest'], data: ['g_board_cfg'] },
    { name: 'stdlib_port.o', path: '..\\Platform\\Src\\stdlib_port.c', code: 1000, inc: 80, ro: 64, rw: 0, zi: 128, debug: 520, funcs: ['_write', '_sbrk'], data: [] },
    { name: 'integrity.o', path: '..\\App\\Src\\integrity.c', code: 40, inc: 0, ro: 4, rw: 0, zi: 0, debug: 60, funcs: ['firmware_crc32'], data: [], crcSection: true }
  ];

  var libraryMembers = [
    { name: 'libc.a(memcpy.o)', library: 'libc.a', member: 'memcpy.o', code: 280, inc: 20, ro: 0, rw: 0, zi: 0, debug: 120, funcs: ['memcpy'] },
    { name: 'libc.a(sprintf.o)', library: 'libc.a', member: 'sprintf.o', code: 1600, inc: 180, ro: 800, rw: 0, zi: 0, debug: 620, funcs: ['sprintf', '_sprintf'] },
    { name: 'libm.a(sqrt.o)', library: 'libm.a', member: 'sqrt.o', code: 420, inc: 40, ro: 0, rw: 0, zi: 0, debug: 160, funcs: ['sqrt'] },
    { name: 'libdsp.a(fft.o)', library: 'libdsp.a', member: 'fft.o', code: 2800, inc: 256, ro: 2048, rw: 0, zi: 0, debug: 900, funcs: ['fft_radix2', 'fft_window'] }
  ];

  var fields = [
    { key: 'code', sectionPrefix: '.text.', type: 'Code', attr: 'RO' },
    { key: 'ro', sectionPrefix: '.rodata.', type: 'Data', attr: 'RO' },
    { key: 'rw', sectionPrefix: '.data.', type: 'Data', attr: 'RW' },
    { key: 'zi', sectionPrefix: '.bss.', type: 'Zero', attr: 'ZI' }
  ];

  function pad(value, width) {
    var s = String(value);
    while (s.length < width) s = ' ' + s;
    return s;
  }

  function padRight(value, width) {
    var s = String(value);
    while (s.length < width) s += ' ';
    return s;
  }

  function align(value, boundary) {
    return Math.ceil(value / boundary) * boundary;
  }

  function displayName(obj) {
    return obj.name.replace(/^lib[^.]+\.a\(|\)$/g, '').replace(/\.o$/i, '');
  }

  function sectionsFor(obj, sectionIndex) {
    var cursor = sectionIndex.flash;
    var result = [];
    var textSize = obj.code - (obj.ramfunc || 0);
    if (obj.ramfunc) {
      result.push({
        name: obj.ramfuncSection || '.ramfunc.' + displayName(obj),
        size: obj.ramfunc,
        type: 'Code',
        attr: 'RO',
        execAddress: sectionIndex.ramfunc + sectionIndex.ramfuncOffset,
        loadAddress: sectionIndex.loadTail + sectionIndex.ramfuncOffset,
        execRegion: 'ER_RAMFUNC',
        ramfunc: true
      });
      sectionIndex.ramfuncOffset += obj.ramfunc;
      sectionIndex.loadTail += obj.ramfunc;
    }
    if (textSize > 0) {
      result.push({
        name: '.text.' + displayName(obj),
        size: textSize,
        type: 'Code',
        attr: 'RO',
        execAddress: cursor,
        loadAddress: cursor,
        execRegion: 'ER_IROM1',
        ramfunc: false
      });
      cursor += textSize;
      sectionIndex.flash = cursor;
    }
    if (obj.ro > 0) {
      result.push({
        name: obj.crcSection ? '.firmware_crc' : '.rodata.' + displayName(obj),
        size: obj.ro,
        type: obj.crcSection ? 'Data' : 'Data',
        attr: 'RO',
        execAddress: align(cursor, 4),
        loadAddress: align(cursor, 4),
        execRegion: 'ER_IROM1',
        ramfunc: false
      });
      cursor = align(cursor, 4) + obj.ro;
      sectionIndex.flash = cursor;
    }
    if (obj.rw > 0) {
      result.push({
        name: '.data.' + displayName(obj),
        size: obj.rw,
        type: 'Data',
        attr: 'RW',
        execAddress: sectionIndex.rw + sectionIndex.rwOffset,
        loadAddress: sectionIndex.dataLoad + sectionIndex.rwOffset,
        execRegion: 'ER_RW',
        ramfunc: false
      });
      sectionIndex.rwOffset += obj.rw;
    }
    if (obj.zi > 0) {
      result.push({
        name: '.bss.' + displayName(obj),
        size: obj.zi,
        type: 'Zero',
        attr: 'ZI',
        execAddress: sectionIndex.zi + sectionIndex.ziOffset,
        loadAddress: sectionIndex.zi + sectionIndex.ziOffset,
        execRegion: 'ER_ZI',
        ramfunc: false
      });
      sectionIndex.ziOffset += obj.zi;
    }
    return result;
  }

  function makeObjectRecord(obj) {
    return {
      name: obj.name,
      componentType: 'object',
      library: '',
      member: '',
      code: obj.code,
      inc: obj.inc,
      ro: obj.ro,
      rw: obj.rw,
      zi: obj.zi,
      debug: obj.debug,
      path: obj.path,
      funcs: obj.funcs.slice(),
      data: obj.data.slice(),
      ramfunc: obj.ramfunc || 0
    };
  }

  function makeLibraryRecord(obj) {
    return {
      name: obj.name,
      componentType: 'libraryMember',
      library: obj.library,
      member: obj.member,
      code: obj.code,
      inc: obj.inc,
      ro: obj.ro,
      rw: obj.rw,
      zi: obj.zi,
      debug: obj.debug,
      path: '',
      funcs: obj.funcs.slice(),
      data: [],
      ramfunc: 0
    };
  }

  function generateAppMap() {
    var records = objects.map(makeObjectRecord).concat(libraryMembers.map(makeLibraryRecord));
    var sectionIndex = {
      flash: APP_BASE,
      dataLoad: 0,
      ramfunc: 0x20001000,
      ramfuncOffset: 0,
      loadTail: 0,
      rw: 0x20000000,
      rwOffset: 0,
      zi: 0x20002000,
      ziOffset: 0
    };

    var totalCode = 0, totalInc = 0, totalRo = 0, totalRw = 0, totalZi = 0, totalDebug = 0;
    records.forEach(function (r) {
      totalCode += r.code; totalInc += r.inc; totalRo += r.ro; totalRw += r.rw; totalZi += r.zi; totalDebug += r.debug;
    });

    var flashSections = [];
    var ramSections = [];
    records.forEach(function (r) {
      r.sections = sectionsFor(r, sectionIndex);
      r.sections.forEach(function (s) {
        if (s.execRegion === 'ER_IROM1') flashSections.push({ record: r, section: s });
        else ramSections.push({ record: r, section: s });
      });
    });

    flashSections.sort(function (a, b) { return a.section.loadAddress - b.section.loadAddress || a.record.name.localeCompare(b.record.name); });
    var flashEnd = sectionIndex.flash;
    var flashUsed = flashEnd - APP_BASE;
    var dataLoadBase = flashEnd;
    var dataCursor = dataLoadBase;
    ramSections.filter(function (s) { return s.section.execRegion === 'ER_RW'; }).forEach(function (item) {
      item.section.loadAddress = dataCursor;
      dataCursor += item.section.size;
    });
    var ramfuncLoadBase = dataCursor;
    var ramfuncCursor = ramfuncLoadBase;
    ramSections.filter(function (s) { return s.section.execRegion === 'ER_RAMFUNC'; }).forEach(function (item) {
      item.section.loadAddress = ramfuncCursor;
      ramfuncCursor += item.section.size;
    });
    var loadSize = flashUsed + totalRw + sumRamfunc(records);
    if (loadSize > APP_MAX) throw new Error('Sample map exceeds its configured flash region.');

    var lines = [];
    lines.push('Component: ARM Compiler 6.21 Tool: armlink');
    lines.push('');
    lines.push('Image component sizes');
    lines.push('');
    lines.push('      Code (inc. data)   RO Data    RW Data    ZI Data      Debug   Object Name');
    lines.push('');
    objects.map(makeObjectRecord).forEach(function (r) {
      lines.push(componentRow(r));
    });
    lines.push('    ----------------------------------------------------------------------');
    lines.push(componentRow({ name: 'Object Totals', code: sum(objects, 'code'), inc: sum(objects, 'inc'), ro: sum(objects, 'ro'), rw: sum(objects, 'rw'), zi: sum(objects, 'zi'), debug: sum(objects, 'debug') }));
    lines.push(componentRow({ name: '(incl. Generated)', code: 0, inc: 0, ro: 0, rw: 0, zi: 0, debug: 0 }));
    lines.push('');
    lines.push('       Code (inc. data)   RO Data    RW Data    ZI Data      Debug   Library Member Name');
    lines.push('');
    libraryMembers.map(makeLibraryRecord).forEach(function (r) {
      lines.push(componentRow(r));
    });
    lines.push('    ----------------------------------------------------------------------');
    lines.push(componentRow({ name: 'Library Totals', code: sum(libraryMembers, 'code'), inc: sum(libraryMembers, 'inc'), ro: sum(libraryMembers, 'ro'), rw: sum(libraryMembers, 'rw'), zi: sum(libraryMembers, 'zi'), debug: sum(libraryMembers, 'debug') }));
    lines.push('');
    lines.push('       Code (inc. data)   RO Data    RW Data    ZI Data      Debug   Library Name');
    lines.push('');
    ['libc.a', 'libm.a', 'libdsp.a'].forEach(function (lib) {
      var members = libraryMembers.filter(function (m) { return m.library === lib; });
      lines.push(componentRow({ name: lib, code: sum(members, 'code'), inc: sum(members, 'inc'), ro: sum(members, 'ro'), rw: sum(members, 'rw'), zi: sum(members, 'zi'), debug: sum(members, 'debug') }));
    });
    lines.push('    ----------------------------------------------------------------------');
    lines.push(componentRow({ name: 'Grand Totals', code: totalCode, inc: totalInc, ro: totalRo, rw: totalRw, zi: totalZi, debug: totalDebug }));
    lines.push('');
    lines.push('');
    lines.push('Memory Map of the image');
    lines.push('');
    lines.push('  Image Entry point : 0x080041c5');
    lines.push('');
    lines.push('  Load Region LR_IROM1 (Base: ' + hex(APP_BASE) + ', Size: ' + hex(loadSize, 8) + ', Max: ' + hex(APP_MAX, 8) + ', ABSOLUTE)');
    lines.push('');
    lines.push('    Execution Region ER_IROM1 (Exec base: ' + hex(APP_BASE) + ', Load base: ' + hex(APP_BASE) + ', Size: ' + hex(flashUsed, 8) + ', Max: ' + hex(APP_MAX, 8) + ', ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    var idx = 1;
    flashSections.forEach(function (item) {
      lines.push(sectionRow(item.section, idx, item.record.name)); idx += 1;
    });
    lines.push('');
    lines.push('    Execution Region ER_RW (Exec base: ' + hex(RAM_BASE) + ', Load base: ' + hex(dataLoadBase) + ', Size: ' + hex(totalRw, 8) + ', Max: 0x00001000, ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    ramSections.filter(function (s) { return s.section.execRegion === 'ER_RW'; }).forEach(function (item) {
      lines.push(sectionRow(item.section, idx, item.record.name)); idx += 1;
    });
    lines.push('');
    var ramfuncBytes = sumRamfunc(records);
    lines.push('    Execution Region ER_RAMFUNC (Exec base: 0x20001000, Load base: ' + hex(ramfuncLoadBase) + ', Size: ' + hex(ramfuncBytes, 8) + ', Max: 0x00001000, ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    ramSections.filter(function (s) { return s.section.execRegion === 'ER_RAMFUNC'; }).forEach(function (item) {
      lines.push(sectionRow(item.section, idx, item.record.name)); idx += 1;
    });
    lines.push('');
    lines.push('    Execution Region ER_ZI (Exec base: ' + hex(0x20002000) + ', Load base: ' + hex(0x20002000) + ', Size: ' + hex(totalZi, 8) + ', Max: 0x00005000, ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    ramSections.filter(function (s) { return s.section.execRegion === 'ER_ZI'; }).forEach(function (item) {
      lines.push(sectionRow(item.section, idx, item.record.name)); idx += 1;
    });
    lines.push('');
    lines.push('    Execution Region ER_UNINIT (Exec base: 0x20007000, Load base: 0x20007000, Size: 0x00001000, Max: 0x00001000, UNINIT)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    lines.push('    0x20007000   0x20007000   0x00001000   Zero   ZI        ' + pad(idx, 3) + '    .noinit.ipc_slot     bsp_board.o');
    lines.push('');
    lines.push('');
    lines.push('Image Symbol Table');
    lines.push('');
    lines.push('    Local Symbols');
    lines.push('');
    lines.push('    Symbol Name                              Value     Ov Type        Size  Object(Section)');
    lines.push('');
    records.forEach(function (r) {
      if (!r.path) return;
      lines.push('    ' + padRight(r.path, 48) + '  0x00000000   Number         0  ' + r.name + ' ABSOLUTE');
    });
    lines.push('');
    records.forEach(function (r) {
      var first = r.sections.find(function (s) { return s.execRegion === 'ER_IROM1'; });
      if (!first) return;
      var funcs = r.funcs.length ? r.funcs : [r.name.replace(/\.o$/, '')];
      funcs.forEach(function (fn, i) {
        var size = i === 0 ? Math.min(first.size, Math.max(16, Math.floor(first.size / 2))) : Math.max(8, Math.floor(first.size / (funcs.length + 2)));
        lines.push('    ' + padRight(fn, 48) + '  ' + hex(first.execAddress + i * 8) + '   Thumb Code  ' + pad(size, 4) + '  ' + r.name + '(' + first.name + ')');
      });
      r.data.forEach(function (dn) {
        var dataSection = r.sections.find(function (s) { return s.execRegion === 'ER_RW' || s.execRegion === 'ER_ZI'; });
        if (!dataSection) return;
        lines.push('    ' + padRight(dn, 48) + '  ' + hex(dataSection.execAddress) + '   Data        ' + pad(Math.min(16, dataSection.size), 4) + '  ' + r.name + '(' + dataSection.name + ')');
      });
    });
    lines.push('');
    lines.push('    Global Symbols');
    lines.push('');
    lines.push('    Symbol Name                              Value     Ov Type        Size  Object(Section)');
    lines.push('');
    var globalNames = [
      ['main', 'main.o'],
      ['app_init', 'app_main.o'],
      ['motor_control_task', 'ctrl_motor.o'],
      ['sched_run', 'mw_sched.o'],
      ['ota_commit', 'mw_ota.o'],
      ['firmware_crc32', 'integrity.o'],
      ['memcpy', 'libc.a(memcpy.o)'],
      ['fft_radix2', 'libdsp.a(fft.o)']
    ];
    globalNames.forEach(function (entry) {
      var rec = records.find(function (r) { return r.name === entry[1]; });
      if (!rec) return;
      var sec = rec.sections.find(function (s) { return s.execRegion === 'ER_IROM1'; });
      if (!sec) return;
      lines.push('    ' + padRight(entry[0], 48) + '  ' + hex(sec.execAddress) + '   Thumb Code  ' + pad(Math.min(48, sec.size), 4) + '  ' + rec.name + '(' + sec.name + ')');
    });
    lines.push('');
    lines.push('');
    lines.push('Removing Unused input sections from the image.');
    lines.push('');
    var unused = [
      ['app_console.o', '.text.console_legacy', 148],
      ['app_console.o', '.rodata.console_banner', 64],
      ['app_protocol.o', '.text.proto_debug_dump', 220],
      ['ctrl_motor.o', '.text.motor_open_loop', 180],
      ['drv_can.o', '.text.can_filter_dump', 96],
      ['drv_spi.o', '.text.spi_dma_fallback', 72],
      ['drv_uart.o', '.text.uart_old_api', 88],
      ['mw_log.o', '.text.log_hexdump', 132],
      ['mw_ota.o', '.text.ota_legacy_mode', 160],
      ['stdlib_port.o', '.text.port_unused', 52],
      ['bsp_board.o', '.rodata.board_rev_table', 40],
      ['libc.a(sprintf.o)', '.text.sprintf_float', 320],
      ['libdsp.a(fft.o)', '.text.fft_radix4', 512]
    ];
    var unusedTotal = 0;
    unused.forEach(function (u) {
      unusedTotal += u[2];
      lines.push('    Removing ' + u[0] + '(' + u[1] + '), (' + u[2] + ' bytes).');
    });
    lines.push('    ' + unused.length + ' unused section(s) (total ' + unusedTotal + ' bytes).');
    lines.push('');
    lines.push('    ----------------------------------------------------------------------');
    lines.push('      Total RO  Size (Code + RO Data)               ' + pad(formatBytes(totalCode + totalRo), 8) + ' (' + pad(kb(totalCode + totalRo), 7) + 'kB)');
    lines.push('      Total RW  Size (RW Data + ZI Data)            ' + pad(formatBytes(totalRw + totalZi), 8) + ' (' + pad(kb(totalRw + totalZi), 7) + 'kB)');
    lines.push('      Total ROM Size (Code + RO Data + RW Data)     ' + pad(formatBytes(totalCode + totalRo + totalRw), 8) + ' (' + pad(kb(totalCode + totalRo + totalRw), 7) + 'kB)');
    lines.push('');

    return {
      text: lines.join('\n'),
      totals: {
        code: totalCode, inc: totalInc, ro: totalRo, rw: totalRw, zi: totalZi,
        rom: totalCode + totalRo + totalRw, ram: totalRw + totalZi,
        ramfunc: ramfuncBytes, flashUsed: loadSize
      },
      sections: flashSections,
      records: records
    };
  }

  function generateBootloaderMap() {
    var bootBase = 0x08000000;
    var flashMax = 0x00004000;
    var modules = [
      { name: 'boot_startup.o', code: 256, inc: 24, ro: 320, rw: 0, zi: 512, path: '..\\Boot\\Src\\boot_startup.s' },
      { name: 'boot_main.o', code: 1800, inc: 128, ro: 192, rw: 8, zi: 1024, path: '..\\Boot\\Src\\boot_main.c' },
      { name: 'boot_port.o', code: 2400, inc: 180, ro: 128, rw: 16, zi: 512, path: '..\\Boot\\Src\\boot_port.c' },
      { name: 'boot_update.o', code: 2080, inc: 144, ro: 96, rw: 0, zi: 256, path: '..\\Boot\\Src\\boot_update.c' },
      { name: 'boot_verify.o', code: 1400, inc: 96, ro: 64, rw: 0, zi: 128, path: '..\\Boot\\Src\\boot_verify.c' }
    ];
    var totalCode = sum(modules, 'code');
    var totalInc = sum(modules, 'inc');
    var totalRo = sum(modules, 'ro');
    var totalRw = sum(modules, 'rw');
    var totalZi = sum(modules, 'zi');
    var cursor = bootBase;
    var lines = [];
    lines.push('Component: ARM Compiler 6.21 Tool: armlink');
    lines.push('');
    lines.push('Image component sizes');
    lines.push('');
    lines.push('      Code (inc. data)   RO Data    RW Data    ZI Data      Debug   Object Name');
    lines.push('');
    modules.forEach(function (m) { lines.push(componentRow(m)); });
    lines.push('    ----------------------------------------------------------------------');
    lines.push(componentRow({ name: 'Object Totals', code: totalCode, inc: totalInc, ro: totalRo, rw: totalRw, zi: totalZi, debug: 0 }));
    lines.push(componentRow({ name: 'Grand Totals', code: totalCode, inc: totalInc, ro: totalRo, rw: totalRw, zi: totalZi, debug: 0 }));
    lines.push('');
    lines.push('Memory Map of the image');
    lines.push('');
    lines.push('  Load Region LR_BOOT (Base: ' + hex(bootBase) + ', Size: ' + hex(totalCode + totalRo + totalRw, 8) + ', Max: ' + hex(flashMax, 8) + ', ABSOLUTE)');
    lines.push('');
    lines.push('    Execution Region ER_BOOT (Exec base: ' + hex(bootBase) + ', Load base: ' + hex(bootBase) + ', Size: ' + hex(totalCode + totalRo, 8) + ', Max: ' + hex(flashMax, 8) + ', ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    var idx = 1;
    var bootSections = [];
    modules.forEach(function (m) {
      var text = align(cursor, 4);
      var textSection = { name: '.text.' + m.name.replace('.o', ''), size: m.code, type: 'Code', attr: 'RO', execAddress: text, loadAddress: text, execRegion: 'ER_BOOT' };
      bootSections.push({ record: m, section: textSection });
      lines.push(sectionRow(textSection, idx, m.name)); idx += 1;
      cursor = text + m.code;
      if (m.ro > 0) {
        var roAddr = align(cursor, 4);
        var roSection = { name: '.rodata.' + m.name.replace('.o', ''), size: m.ro, type: 'Data', attr: 'RO', execAddress: roAddr, loadAddress: roAddr, execRegion: 'ER_BOOT' };
        bootSections.push({ record: m, section: roSection });
        lines.push(sectionRow(roSection, idx, m.name)); idx += 1;
        cursor = roAddr + m.ro;
      }
    });
    var flashEnd = align(cursor, 4);
    lines.push('');
    lines.push('    Execution Region ER_BOOT_RW (Exec base: 0x20000000, Load base: ' + hex(flashEnd) + ', Size: ' + hex(totalRw, 8) + ', Max: 0x00001000, ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    var dataAddr = 0x20000000;
    modules.forEach(function (m) {
      if (!m.rw) return;
      var sec = { name: '.data.' + m.name.replace('.o', ''), size: m.rw, type: 'Data', attr: 'RW', execAddress: dataAddr, loadAddress: flashEnd + (dataAddr - 0x20000000), execRegion: 'ER_BOOT_RW' };
      bootSections.push({ record: m, section: sec });
      lines.push(sectionRow(sec, idx, m.name)); idx += 1;
      dataAddr += m.rw;
    });
    lines.push('');
    lines.push('    Execution Region ER_BOOT_ZI (Exec base: 0x20000100, Load base: 0x20000100, Size: ' + hex(totalZi, 8) + ', Max: 0x00002000, ABSOLUTE)');
    lines.push('');
    lines.push('    Exec Addr    Load Addr    Size         Type   Attr      Idx    E Section Name        Object');
    lines.push('');
    var ziAddr = 0x20000100;
    modules.forEach(function (m) {
      if (!m.zi) return;
      var sec = { name: '.bss.' + m.name.replace('.o', ''), size: m.zi, type: 'Zero', attr: 'ZI', execAddress: ziAddr, loadAddress: ziAddr, execRegion: 'ER_BOOT_ZI' };
      bootSections.push({ record: m, section: sec });
      lines.push(sectionRow(sec, idx, m.name)); idx += 1;
      ziAddr += m.zi;
    });
    lines.push('');
    lines.push('Image Symbol Table');
    lines.push('');
    lines.push('    Local Symbols');
    lines.push('');
    lines.push('    Symbol Name                              Value     Ov Type        Size  Object(Section)');
    lines.push('');
    modules.forEach(function (m) {
      lines.push('    ' + padRight(m.path, 48) + '  0x00000000   Number         0  ' + m.name + ' ABSOLUTE');
    });
    lines.push('');
    modules.forEach(function (m) {
      var sec = bootSections.find(function (x) { return x.record.name === m.name && x.section.execRegion === 'ER_BOOT'; });
      if (!sec) return;
      lines.push('    ' + padRight('boot_' + m.name.replace('.o', ''), 48) + '  ' + hex(sec.section.execAddress) + '   Thumb Code  ' + pad(Math.min(32, sec.section.size), 4) + '  ' + m.name + '(' + sec.section.name + ')');
    });
    lines.push('');
    lines.push('    Global Symbols');
    lines.push('');
    lines.push('    Symbol Name                              Value     Ov Type        Size  Object(Section)');
    lines.push('');
    lines.push('    ' + padRight('boot_main', 48) + '  ' + hex(bootSections[0].section.execAddress) + '   Thumb Code    48  boot_main.o(.text.boot_main)');
    lines.push('');
    lines.push('Removing Unused input sections from the image.');
    lines.push('');
    lines.push('    Removing boot_port.o(.text.boot_port_legacy), (116 bytes).');
    lines.push('');
    lines.push('      Total RO  Size (Code + RO Data)               ' + pad(totalCode + totalRo, 8));
    lines.push('      Total RW  Size (RW Data + ZI Data)            ' + pad(totalRw + totalZi, 8));
    lines.push('      Total ROM Size (Code + RO Data + RW Data)     ' + pad(totalCode + totalRo + totalRw, 8));
    lines.push('');
    return {
      text: lines.join('\n'),
      totals: { code: totalCode, ro: totalRo, rw: totalRw, zi: totalZi, rom: totalCode + totalRo + totalRw, ram: totalRw + totalZi, flashUsed: totalCode + totalRo + totalRw },
      records: modules
    };
  }

  function sectionRow(section, idx, objectName) {
    return '    ' + hex(section.execAddress) + '   ' + hex(section.loadAddress) + '   ' + hex(section.size, 8) + '   ' +
      padRight(section.type, 6) + ' ' + padRight(section.attr, 5) + ' ' + pad(idx, 4) + '    ' +
      padRight(section.name, 20) + ' ' + (objectName || 'startup_cm4.o');
  }

  function componentRow(r) {
    return pad(r.code || 0, 8) + pad(r.inc || 0, 9) + pad(r.ro || 0, 11) + pad(r.rw || 0, 11) + pad(r.zi || 0, 11) + pad(r.debug || 0, 11) + '   ' + (r.name || '');
  }

  function sum(list, key) {
    return list.reduce(function (s, item) { return s + (item[key] || 0); }, 0);
  }

  function sumRamfunc(records) {
    return records.reduce(function (s, r) { return s + (r.ramfunc || 0); }, 0);
  }

  function hex(value, width) {
    var s = (value >>> 0).toString(16).toUpperCase();
    if (width && s.length < width) s = '00000000'.slice(s.length) + s;
    return '0x' + s;
  }

  function formatBytes(n) { return String(Math.round(n)); }

  function kb(n) { return (n / 1024).toFixed(2); }

  var appCache = null;
  var bootCache = null;

  EMV.getSampleMap = function () {
    if (!appCache) appCache = generateAppMap();
    return appCache;
  };
  EMV.getSampleBootloaderMap = function () {
    if (!bootCache) bootCache = generateBootloaderMap();
    return bootCache;
  };
  EMV.getSampleBuildLog = function () {
    return [
      'Build 2026-11-20 09:14:02',
      'Program Size: Code=36420 RO-data=4512 RW-data=2148 ZI-data=18224',
      'Build 2026-11-22 17:08:41',
      'Program Size: Code=37112 RO-data=4588 RW-data=2180 ZI-data=18312',
      'Build 2026-11-25 11:26:15',
      'Program Size: Code=38040 RO-data=4612 RW-data=2204 ZI-data=18400',
      'Build 2026-11-28 16:42:07',
      'Program Size: Code=38872 RO-data=4704 RW-data=2216 ZI-data=18544',
      'Build 2026-11-30 10:05:19',
      'Program Size: Code=39620 RO-data=4760 RW-data=2248 ZI-data=18680'
    ].join('\n');
  };
  EMV.getSampleSettings = function () {
    return {
      flashTotalKB: 128,
      flashBaseHex: '0x08000000',
      flashPageSizeBytes: 1024,
      ramTotalKB: 32,
      ramBaseHex: '0x20000000',
      autoDetectLinkerScripts: true,
      statusBarEnabled: true,
      mergeSiblingMaps: true,
      customPartitions: [
        { name: 'Bootloader slot', start: '0x08000000', size: '16K', kind: 'bootloader' },
        { name: 'FEE / EEPROM', start: '0x0801C000', size: '8K', kind: 'eeprom' },
        { name: 'OTA metadata', start: '0x0801E000', size: '4K', kind: 'ota' },
        { name: 'Calibration', start: '0x0801F000', size: '4K', kind: 'calibration' }
      ]
    };
  };

  if (typeof module === 'object' && module.exports) module.exports = EMV;
})(typeof globalThis !== 'undefined' ? globalThis : this);
