/* Presentation-only labels. Never translate input paths, symbols or map data. */
(function (root) {
  'use strict';
  var EMV = root.EMV || (root.EMV = {});
  var zh = {
  "Layout source": "来源",
  "{pct} used · {free} region headroom": "已用 {pct} · 区域余量 {free}",
  "Some regions fall outside this view": "有区域超出所选范围",
  "{count} pages · hover for details · click to filter modules touching a page.": "共 {count} 页 · 悬停查看详情，点击筛选关联模块。",
  "Feedback": "意见反馈",
  "Open a public GitHub issue draft. No project data is attached.": "打开公开的 GitHub 反馈草稿，不附带工程数据",
  "Open Feedback in VS Code.": "请在 VS Code 中打开意见反馈。",
  "Override SRAM capacity for this view": "手动设置当前视图的 SRAM 容量",
  "Execution spans incl. padding": "执行区含对齐填充",
  "Raw RW": "链接器原始 RW",
  "Padding / other": "填充及其他",
  "Excluded from firmware": "不计入固件占用",
  "map load region": ".map 加载区",
  "map execution region": ".map 执行区",
  "manual": "手动选择",
  "settings": "扩展设置",
  "Waiting for a map file…": "等待打开 Map 文件…",
  "View options": "视图选项",
  "Layout mode": "布局模式",
  "Integrated view": "综合视图",
  "Integrated": "综合",
  "Space-first view": "空间优先视图",
  "Space first": "空间优先",
  "Compact split view": "紧凑布局",
  "Compact": "紧凑",
  "Cycle theme: auto / light / dark": "切换主题：跟随系统 / 浅色 / 深色",
  "Cycle theme": "切换主题",
  "Color-vision pattern: off / 45° / 135°": "色觉辅助纹理：关闭 / 45° / 135°",
  "Color-vision pattern": "色觉辅助纹理",
  "Reparse this map": "重新解析此 Map",
  "Refresh": "刷新",
  "View original text": "查看原始文本",
  "Open extension settings": "打开扩展设置",
  "Open settings": "打开设置",
  "Export the current table as UTF-8 BOM CSV": "以 UTF-8 BOM 格式导出当前表格",
  "Export CSV": "导出 CSV",
  "Global filters": "全局筛选",
  "Active map": "当前 Map",
  "Map": "Map 文件",
  "Spatial hierarchy shape": "空间层级的图形展示",
  "Shape": "图形",
  "Hierarchy shape": "层级图形",
  "Treemap": "矩形树图",
  "Icicle": "冰柱图",
  "Tree list": "树形列表",
  "Tree": "树形",
  "Group modules by logical layer, source directory, execution region or object": "按逻辑层、源码目录、执行区或目标文件分组",
  "Group": "分组",
  "Logical layer": "逻辑层",
  "logical layer": "逻辑层",
  "Source directory": "源码目录",
  "source directory": "源码目录",
  "Execution region": "执行区",
  "execution region": "执行区",
  "All .o files": "全部 .o 文件",
  "all objects": "全部目标文件",
  "Sort every ranking and list": "排序排行和列表",
  "Sort": "排序",
  "Current metric ↓": "当前指标 ↓",
  "Current metric ↑": "当前指标 ↑",
  "Physical address ↑": "物理地址 ↑",
  "Name A→Z": "名称 A→Z",
  "Sections ↓": "段数量 ↓",
  "Removed bytes ↓": "移除字节数 ↓",
  "Δ vs baseline ↓": "相对基线变化 ↓",
  "Metric used by ranking, treemap and line chart": "排行、树图和折线图使用的指标",
  "Metric": "指标",
  "Flash only": "只看 Flash",
  "Removed": "已移除",
  "Number of ranked modules": "排行显示的模块数",
  "Top": "前几项",
  "All": "全部",
  "Search modules, paths, symbols and section names": "搜索模块、路径、符号和段名",
  "Search": "搜索",
  "Filter  /  to focus": "筛选，按 / 聚焦",
  "Clear search": "清空搜索",
  "Jump to a dashboard section": "跳转到分析区块",
  "Jump to": "跳转",
  "Overview": "概览",
  "Ranking": "排行",
  "Details": "明细",
  "Memory snapshot": "内存概览",
  "Physical flash and SRAM context": "物理 Flash 和 SRAM 概况",
  "Memory region warning": "内存区余量提醒",
  "View region": "定位区域",
  "ROM composition": "ROM 构成",
  "RAM composition": "RAM 构成",
  "Whole-chip flash": "整片 Flash",
  "Physical address panorama and page fill": "物理地址分布和页占用",
  "Override flash capacity for this view": "修改当前视图的 Flash 容量",
  "Override flash page size for this view": "修改当前视图的 Flash 页大小",
  "Page": "页",
  "Physical flash map": "Flash 物理分布",
  "Page / sector grid": "页 / 扇区网格",
  "Hover a page for details; click to filter modules.": "悬停查看详情，点击筛选相关模块。",
  "Clear page filter": "清除页筛选",
  "Page fill legend": "页占用率图例",
  "Execution-region footprint": "执行区占用",
  "SRAM physical map": "SRAM 物理分布",
  "Firmware": "固件",
  "Free": "空闲",
  "Reserved": "预留",
  "Region water levels": "区域占用率",
  "Execution and load regions, with reserved slots kept neutral": "执行区和加载区，固定预留区不计入告警",
  "Space hierarchy": "空间层级",
  "Group → module → section / symbol": "分组 → 模块 → 段 / 符号",
  "Go up one level": "返回上一级",
  "↑ Up": "↑ 上一级",
  "Reset drill-down": "重置下钻",
  "Reset": "重置",
  "Expand or collapse every tree node": "展开或折叠所有树节点",
  "Expand all": "全部展开",
  "Collapse all": "全部折叠",
  "Horizontal stacked bars": "横向堆叠条形图",
  "Zoom out": "缩小",
  "Zoom in": "放大",
  "Reset zoom": "重置缩放",
  "Toggle table view": "切换表格视图",
  "Table view": "表格视图",
  "Chart view": "图表视图",
  "Single-axis chart": "单轴图表",
  "Pareto, ranking or build trend — never a second Y axis": "帕累托、排行或构建趋势，统一单纵轴",
  "Chart mode": "图表模式",
  "Mode": "模式",
  "Pareto cumulative %": "帕累托累计百分比",
  "Module bytes": "模块字节数",
  "Build trend": "构建趋势",
  "Reset chart zoom": "重置图表缩放",
  "Sortable tables and source navigation": "可排序的表格与源码跳转",
  "Export the visible table as UTF-8 BOM CSV": "以 UTF-8 BOM 格式导出当前可见表格",
  "Export table": "导出表格",
  "Detail tables": "详细表格",
  "Modules": "模块",
  "Symbols": "符号",
  "Sections": "段",
  "Diff / workspace": "差异 / 工作区",
  "Ready.": "就绪。",
  "Waiting for the extension host…": "等待扩展启动…",
  "Language": "界面语言",
  "Follow VS Code": "跟随 VS Code",
  "Flash used": "Flash 已用",
  "SRAM used": "SRAM 已用",
  "ROM total": "ROM 总量",
  "RAM total": "RAM 总量",
  "Compressed image": "压缩镜像",
  "RAM-executed code image": "在 RAM 中执行的代码镜像",
  "COMPRESSED load size": "压缩加载大小",
  "No compressed load region": "没有压缩加载区",
  "{pct} of {total}": "占 {pct}，总量 {total}",
  "{pct} used · {free} remaining": "已用 {pct} · 剩余 {free}",
  "{pct} used · {free} headroom": "已用 {pct} · 余量 {free}",
  "{pct} used · over by {bytes}": "已用 {pct} · 超出 {bytes}",
  " · {count} more": " · 另有 {count} 个",
  "Unnamed region": "未命名区域",
  "No maximum size in the map": "Map 中没有容量上限",
  "No execution or load regions were found. GNU LD maps use memory regions instead.": "没有找到执行区或加载区。GNU LD Map 使用内存区域。",
  "Fixed reservation (not reported as a tight-memory alert)": "固定预留，不计入余量告警",
  "{icon} {label} · peak {pct}": "{icon} {label} · 整体最高 {pct}",
  "Reserved / fixed": "固定预留",
  "Critical": "紧张",
  "High": "偏高",
  "Watch": "关注",
  "Healthy": "充裕",
  "Type": "类型",
  "Load region": "加载区",
  "Memory region": "内存区",
  "Load": "加载",
  "Exec": "执行",
  "Memory": "内存",
  "Base": "起始地址",
  "Load base": "加载起始地址",
  "Used": "已用",
  "Max": "上限",
  "Utilization": "占用率",
  "Status": "状态",
  "Partitions": "分区",
  "Images": "镜像",
  "Built-in demo": "内置演示",
  "Context": "硬件参数",
  "auto-detected": "自动识别",
  "Linker": "链接脚本",
  "Baseline": "基线",
  "previous build": "上次构建",
  "Page filter": "页筛选",
  "Parser warnings": "解析警告",
  "Auto": "自动",
  "{shown}/{total} objects · {group} · {metric}": "显示 {shown}/{total} 个目标文件 · {group} · {metric}",
  "Cumulative ROM% and RAM% on one percent axis": "在同一百分比轴上比较 ROM 和 RAM 的累计占比",
  "Module size ranking on one bytes axis": "在同一字节数轴上排列模块大小",
  "ROM and RAM across builds on one bytes axis": "在同一字节数轴上比较各次构建的 ROM 和 RAM",
  "Module": "模块",
  "Code": "代码",
  "Address": "地址",
  "Secs": "段数",
  "Δ baseline": "对比基线 Δ",
  "Functions & symbols": "函数与符号",
  "Symbol": "符号",
  "Scope": "作用域",
  "Size": "大小",
  "Object": "目标文件",
  "Section": "段",
  "Source": "源码",
  "Sections & regions": "段与区域",
  "Region": "区域",
  "Attr": "属性",
  "Removed unused sections": "移除的未使用段",
  "Bytes": "字节数",
  "Reason": "原因",
  "Delta": "差值",
  "Current": "当前",
  "Name": "名称",
  "Parser error: ": "解析错误：",
  "Analysis failed.": "分析失败。",
  "No rows match the current filter.": "没有符合当前筛选的记录。",
  "{count} rows": "{count} 行",
  "No rows match the current search or page filter.": "没有符合搜索条件或页筛选的记录。",
  "{count} images": "{count} 个镜像",
  "{count} image": "{count} 个镜像",
  "parsed {time}": "解析于 {time}",
  "{count} scanned": "已扫描 {count} 份",
  "{count} warnings": "{count} 条警告",
  "{count} warning": "{count} 条警告",
  " · demo": " · 演示",
  "Theme: {mode} (click to cycle auto / light / dark)": "主题：{mode}（点击切换跟随系统 / 浅色 / 深色）",
  "Color-vision pattern: {mode} (click to cycle off / 45° / 135°)": "色觉辅助纹理：{mode}（点击切换关闭 / 45° / 135°）",
  "auto": "跟随系统",
  "light": "浅色",
  "dark": "深色",
  "none": "关闭",
  "{name} · {kind} · {count} objects": "{name} · {kind} · {count} 个目标文件",
  "Physical context": "物理地址概况",
  "Stacked ranking": "堆叠排行",
  "All modules": "全部模块",
  "Page {index}, {start} to {end}, {pct}% full": "第 {index} 页，{start} 至 {end}，占用 {pct}%",
  "FLASH": "Flash",
  "RO data": "只读数据",
  "RW data": "读写数据",
  "ZI data": "零初始化数据",
  "Free / unallocated": "空闲 / 未分配",
  "Bootloader": "引导程序",
  ".data load image": ".data 加载镜像",
  "ramfunc image": "RAM 执行函数镜像",
  "CRC / signature": "CRC / 签名",
  "Calibration": "校准",
  "User partition": "自定义分区",
  "region": "区域",
  "Region detail": "区域详情",
  "Memory region status": "内存区状态"
};
  var own = Object.prototype.hasOwnProperty;
  var current = 'en';
  var staticBindings = [];
  var collected = false;

  function resolve(setting, hostLocale) {
    if (setting === 'en' || setting === 'zh-cn') return setting;
    return /^zh(?:[-_]|$)/i.test(hostLocale || '') ? 'zh-cn' : 'en';
  }

  function t(key, params) {
    var value = current === 'zh-cn' && own.call(zh, key) ? zh[key] : key;
    if (!params) return value;
    return value.replace(/\{([a-z][a-z0-9]*)\}/gi, function (match, name) {
      return own.call(params, name) ? String(params[name]) : match;
    });
  }

  function collect(document) {
    var walker = document.createTreeWalker(document.body, 4);
    var n;
    while ((n = walker.nextNode())) {
      var key = n.nodeValue.trim();
      if (!own.call(zh, key)) continue;
      staticBindings.push({ node: n, key: key, source: n.nodeValue });
    }
    document.querySelectorAll('[title], [aria-label], [placeholder]').forEach(function (node) {
      ['title', 'aria-label', 'placeholder'].forEach(function (attr) {
        var key = node.getAttribute(attr);
        if (key && own.call(zh, key)) staticBindings.push({ node: node, key: key, attr: attr });
      });
    });
  }

  function setLanguage(setting, hostLocale, document) {
    current = resolve(setting, hostLocale);
    if (document) {
      if (!collected) {
        collect(document);
        collected = true;
      }
      document.documentElement.lang = current === 'zh-cn' ? 'zh-CN' : 'en';
      staticBindings.forEach(function (entry) {
        if (entry.attr) entry.node.setAttribute(entry.attr, t(entry.key));
        else if (entry.node.parentNode) entry.node.nodeValue = entry.source.replace(entry.key, function () {
          return t(entry.key);
        });
      });
    }
    return current;
  }

  EMV.i18n = { resolve: resolve, setLanguage: setLanguage, t: t };
  if (typeof module !== 'undefined' && module.exports) module.exports = EMV.i18n;
})(typeof globalThis !== 'undefined' ? globalThis : this);
