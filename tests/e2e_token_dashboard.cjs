#!/usr/bin/env node
/**
 * Token Dashboard E2E (Playwright / Chrome).
 *
 * Usage:
 *   node tests/e2e_token_dashboard.cjs --file ../build1/token-dashboard.html
 *   node tests/e2e_token_dashboard.cjs --url http://127.0.0.1:8766/web/token-dashboard.html
 *   node tests/e2e_token_dashboard.cjs --file ... --shots docs/screenshots
 */
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('playwright not found. Run: npm i -D playwright  (or use the global install)');
  process.exit(2);
}

const args = process.argv.slice(2);
function arg(name, def) { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; }
const FILE = arg('--file', '');
const URL = arg('--url', '');
const SHOTS = arg('--shots', '');
const CHANNEL = process.env.PW_CHANNEL || 'chrome';
if (!FILE && !URL) { console.error('need --file <path> or --url <url>'); process.exit(2); }
const target = URL || pathToFileURL(path.resolve(FILE)).href;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function ok(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra || '' });
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (extra ? '  ' + extra : ''));
}

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push('CONSOLE: ' + m.text()); });

  await page.goto(target, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => !!window.D && document.querySelectorAll('#kpis .kpi').length === 7, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);

  /* ---------- 1. data + first paint ---------- */
  const probe = await page.evaluate(() => {
    const txt = document.body.innerText;
    const svgs = [...document.querySelectorAll('svg')];
    return {
      D: window.D ? { v: D.v, dec: D.dec, sess: (D.sess || []).length, models: (D.models || []).length } : null,
      kpis: document.querySelectorAll('#kpis .kpi').length,
      kpiText: document.querySelector('#kpis')?.innerText || '',
      sections: [...document.querySelectorAll('h2')].map((h) => h.textContent),
      heat: document.querySelectorAll('.hcell').length,
      mdRows: document.querySelectorAll('.md-row').length,
      wcards: document.querySelectorAll('.wcard').length,
      shapes: svgs.reduce((a, s) => a + s.querySelectorAll('path,rect,circle,line').length, 0),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hasFatal: document.querySelector('#fatal')?.classList.contains('on') || false,
      badTexts: /\bNaN\b|\bundefined\b|\[object Object\]/.test(txt),
      topbar: !!document.querySelector('.v2-topbar, .v2-toc, #v2-share-fab'),
      bodyLen: txt.length,
      kpiDelta: document.querySelectorAll('#kpis .kpi .d').length,
      kpiSpark: document.querySelectorAll('#kpis .kpi .kspark').length,
      insights: document.querySelectorAll('#insights .insight').length,
      costBoxes: document.querySelectorAll('#costSide .cost-box').length,
      costRects: document.querySelectorAll('#costSvg rect').length,
      modelRows: document.querySelectorAll('#mdTable .md-row').length,
    };
  });
  console.log('\n=== 数据层 / 首屏 ===');
  console.log(JSON.stringify(probe, null, 1));
  ok('数据已解码 D.v=2 / D.dec=1', probe.D && probe.D.v === 2 && probe.D.dec === 1, JSON.stringify(probe.D));
  ok('D 未被渲染脚本删除（sess>0）', probe.D && probe.D.sess > 0, 'sess=' + (probe.D && probe.D.sess));
  ok('KPI 7 张且非空', probe.kpis === 7 && probe.kpiText.length > 40);
  ok('无 NaN/undefined 文本', !probe.badTexts);
  ok('无致命错误横幅', !probe.hasFatal);
  ok('5 个图表区块', probe.sections.length === 6, 'sections=' + probe.sections.length);
  ok('KPI 含环比徽章与迷你趋势线', probe.kpiDelta === 7 && probe.kpiSpark === 7, `delta=${probe.kpiDelta} spark=${probe.kpiSpark}`);
  ok('洞察条 5 项', probe.insights === 5, 'n=' + probe.insights);
  ok('成本卡 4 个统计块 + 柱状图', probe.costBoxes === 4 && probe.costRects > 5, `boxes=${probe.costBoxes} rects=${probe.costRects}`);
  ok('热力图已渲染', probe.heat > 0, 'cells=' + probe.heat);
  ok('请求分布行已渲染', probe.mdRows > 0, 'rows=' + probe.mdRows);
  ok('工作空间列表已渲染', probe.wcards > 0, 'rows=' + probe.wcards);
  ok('SVG 图形元素 >= 50', probe.shapes >= 50, 'n=' + probe.shapes);
  ok('桌面端无横向溢出', probe.overflow <= 0, 'overflow=' + probe.overflow);
  ok('站点注入的 TOC/FAB 已清除', !probe.topbar);

  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'desktop-light.png'), fullPage: true });

  /* ---------- 2. theme toggle ---------- */
  await page.click('#themeBtn');
  await page.waitForTimeout(500);
  const dark = await page.evaluate(() => ({ body: document.body.classList.contains('dark'), theme: document.documentElement.getAttribute('data-theme'), kpis: document.querySelectorAll('#kpis .kpi').length }));
  ok('深色切换生效', dark.body && dark.theme === 'dark' && dark.kpis === 7, JSON.stringify(dark));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'desktop-dark.png'), fullPage: true });
  await page.click('#themeBtn');
  await page.waitForTimeout(300);

  /* ---------- 3. time window ---------- */
  const before = await page.locator('#kpis .kpi').first().innerText();
  await page.click('#winSeg button[data-w="7"]');
  await page.waitForTimeout(400);
  const w7 = await page.evaluate(() => ({
    pressed: document.querySelector('#winSeg button[data-w="7"]').getAttribute('aria-pressed'),
    info: document.querySelector('#rangeInfo').textContent,
    kpi: document.querySelector('#kpis .kpi').innerText,
    days: document.querySelectorAll('.hrow').length,
  }));
  ok('7 天窗口切换', w7.pressed === 'true' && /7 天/.test(w7.info) && w7.kpi !== before, JSON.stringify({ info: w7.info, days: w7.days }));
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(400);

  /* ---------- 4. workspace drill-down ---------- */
  console.log('\n=== 下钻 / 交互 ===');
  const wsCount0 = await page.locator('.wcard').count();
  await page.locator('.wcard').first().click();
  await page.waitForTimeout(300);
  const crumb = await page.evaluate(() => ({ on: document.querySelector('#crumb').classList.contains('on'), text: document.querySelector('#crumb').innerText, tools: document.querySelector('#wsTools').style.display }));
  ok('点击工作空间进入明细', crumb.on && /返回/.test(crumb.text), crumb.text.replace(/\n/g, ' '));

  await page.locator('[data-ses]').first().click();
  await page.waitForTimeout(400);
  const detail = await page.evaluate(() => ({ title: document.querySelector('.view-t')?.innerText || '', hasView: !!document.querySelector('#reqView'), svg: !!document.querySelector('#reqView svg'), table: !!document.querySelector('#reqView table') }));
  ok('点击会话进入请求明细', detail.hasView && detail.title.length > 0 && detail.svg, detail.title.slice(0, 30));

  const hasTableBtn = await page.locator('#reqView').count() > 0 && await page.locator('[data-v="tb"]').count() > 0;
  if (hasTableBtn) {
    await page.click('[data-v="tb"]');
    await page.waitForTimeout(300);
    const tb = await page.evaluate(() => ({ table: !!document.querySelector('#reqView table'), rows: document.querySelectorAll('#reqView tbody tr').length, cols: document.querySelectorAll('#reqView thead th').length, head: document.querySelector('#reqView thead')?.innerText || '' }));
    ok('明细表视图可切换（含成本列）', tb.table && tb.rows > 0 && tb.cols === 7 && /成本/.test(tb.head), 'rows=' + tb.rows + ' cols=' + tb.cols);
    await page.click('[data-v="sc"]');
    await page.waitForTimeout(200);
  }
  await page.click('[data-a="up"]');
  await page.waitForTimeout(300);
  const up = await page.evaluate(() => document.querySelector('#crumb').innerText);
  ok('返回会话列表', /返回列表/.test(up));
  await page.click('[data-a="root"]');
  await page.waitForTimeout(300);
  const root = await page.evaluate(() => ({ on: document.querySelector('#crumb').classList.contains('on'), wcards: document.querySelectorAll('.wcard').length }));
  ok('返回工作空间列表', !root.on && root.wcards > 0, 'rows=' + root.wcards);

  /* ---------- 5. search / sort / mult ---------- */
  await page.fill('#wsSearch', '2026');
  await page.waitForTimeout(450);
  const searched = await page.evaluate(() => ({ n: document.querySelectorAll('.wcard').length, foot: document.querySelector('.panel-foot')?.innerText || '' }));
  ok('搜索过滤生效', searched.n > 0 && searched.n <= wsCount0, 'rows=' + searched.n);
  await page.fill('#wsSearch', '');
  await page.waitForTimeout(450);

  await page.click('#wsSorts .chip[data-s="n"]');
  await page.waitForTimeout(250);
  ok('排序切换', await page.getAttribute('#wsSorts .chip[data-s="n"]', 'aria-pressed') === 'true');

  const cells0 = await page.locator('.wcell').count();
  await page.selectOption('#wsMult', '1');
  await page.waitForTimeout(300);
  const cells1 = await page.locator('.wcell').count();
  ok('可视化倍率改变方块数', cells1 > 0 && cells1 !== cells0, cells0 + ' -> ' + cells1);
  await page.selectOption('#wsMult', '3');
  await page.waitForTimeout(300);

  await page.click('#wsModeSeg button[data-m="ses"]');
  await page.waitForTimeout(450);
  const sesMode = await page.evaluate(() => ({ n: document.querySelectorAll('.wcard').length, first: document.querySelector('.wcard .wc-nm')?.innerText || '' }));
  ok('按会话列表可切换', sesMode.n > 0, 'rows=' + sesMode.n + ' · ' + sesMode.first.slice(0, 24));
  await page.click('#wsModeSeg button[data-m="ws"]');
  await page.waitForTimeout(300);

  /* ---------- 6. model highlight ---------- */
  await page.locator('.t5').first().click();
  await page.waitForTimeout(300);
  ok('模型卡片高亮', await page.locator('.t5').first().getAttribute('aria-pressed') === 'true');
  await page.locator('.t5').first().click();
  await page.waitForTimeout(200);
  await page.locator('[data-hrm]').first().click();
  await page.waitForTimeout(250);
  ok('山脊图例高亮', await page.locator('[data-hrm]').first().getAttribute('aria-pressed') === 'true');
  await page.locator('[data-hrm]').first().click();
  await page.waitForTimeout(200);

  /* ---------- 7. custom date range ---------- */
  const dates = await page.evaluate(() => ({ min: document.querySelector('#dStart').min, max: document.querySelector('#dStart').max }));
  await page.fill('#dStart', dates.max);
  await page.locator('#dStart').dispatchEvent('change');
  await page.waitForTimeout(450);
  const custom = await page.evaluate(() => ({ chip: getComputedStyle(document.querySelector('#rangeChip')).display, info: document.querySelector('#rangeInfo').textContent, pressed: [...document.querySelectorAll('#winSeg button')].filter((b) => b.getAttribute('aria-pressed') === 'true').length }));
  ok('自定义日期生效', custom.chip !== 'none' && custom.pressed === 0, custom.info);
  await page.click('#rangeReset');
  await page.waitForTimeout(350);
  ok('重置回 30 天', await page.locator('#winSeg button[data-w="30"]').getAttribute('aria-pressed') === 'true');

  /* ---------- 7.5 v2.1 features ---------- */
  console.log('\n=== v2.1 新功能 ===');
  // URL hash reflects window
  ok('URL 哈希记录时间范围', /(^#|&)w=30(&|$)/.test(await page.evaluate(() => location.hash)), await page.evaluate(() => location.hash));
  await page.click('#winSeg button[data-w="7"]');
  await page.waitForTimeout(350);
  ok('切换范围后哈希更新为 w=7', /(^#|&)w=7(&|$)/.test(await page.evaluate(() => location.hash)), await page.evaluate(() => location.hash));
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(350);

  // heatmap week view + metric switch
  await page.click('#heatModeSeg button[data-hv="week"]');
  await page.waitForTimeout(300);
  const week = await page.evaluate(() => ({ rows: document.querySelectorAll('#heatWrap .hrow').length, cells: document.querySelectorAll('#heatWrap .hcell').length, labels: [...document.querySelectorAll('#heatWrap .hlab')].map((x) => x.textContent) }));
  ok('热力图按星期视图（7 行 × 24 时）', week.rows === 7 && week.cells === 168 && week.labels[0] === '周一', JSON.stringify({ rows: week.rows, cells: week.cells }));
  await page.selectOption('#heatMetric', 'requests');
  await page.waitForTimeout(300);
  const reqHeat = await page.evaluate(() => ({ cells: document.querySelectorAll('#heatWrap .hcell').length, tip: document.querySelector('#heatWrap .hcell')?.dataset.tip || '', band: document.querySelector('#band4 .b4v')?.textContent || '' }));
  ok('热力图指标切到请求数', reqHeat.cells === 168 && /次请求/.test(reqHeat.tip), reqHeat.tip.split('\n')[1] || '');
  await page.selectOption('#heatMetric', 'token');
  await page.click('#heatModeSeg button[data-hv="date"]');
  await page.waitForTimeout(350);

  // model filter popover
  const kpiBefore = await page.locator('#kpis .kpi').first().innerText();
  await page.click('#modelFilterBtn');
  await page.waitForTimeout(250);
  const popOpen = await page.evaluate(() => ({ hidden: document.querySelector('#modelPop').hidden, rows: document.querySelectorAll('#mfList .mf-row').length, expanded: document.querySelector('#modelFilterBtn').getAttribute('aria-expanded') }));
  ok('模型筛选弹层可打开', !popOpen.hidden && popOpen.rows > 0 && popOpen.expanded === 'true', 'models=' + popOpen.rows);
  await page.locator('#mfList input[data-mf]').first().click();
  await page.waitForTimeout(500);
  const filtered = await page.evaluate(() => ({ label: document.querySelector('#mfLabel').textContent, kpi: document.querySelector('#kpis .kpi').innerText, pressed: document.querySelector('#modelFilterBtn').classList.contains('on'), popHidden: document.querySelector('#modelPop').hidden }));
  ok('取消勾选模型后全局筛选生效', /个模型/.test(filtered.label) && filtered.kpi !== kpiBefore && filtered.pressed && !filtered.popHidden, filtered.label + ' | ' + filtered.kpi.replace(/\n/g, ' ').slice(0, 30));
  const fhash = await page.evaluate(() => location.hash);
  ok('模型筛选写入 URL 哈希（按模型名）', /(^#|&)m=/.test(fhash) && /%|[一-龥a-z]/i.test(fhash), decodeURIComponent(fhash).slice(0, 70));
  await page.click('#mfClear');
  await page.waitForTimeout(450);
  const cleared = await page.evaluate(() => ({ label: document.querySelector('#mfLabel').textContent, kpi: document.querySelector('#kpis .kpi').innerText }));
  ok('清空筛选恢复全部模型', cleared.label === '全部模型' && cleared.kpi === kpiBefore, cleared.label);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok('Esc 关闭模型弹层', await page.evaluate(() => document.querySelector('#modelPop').hidden));

  // 90-day preset + long-range weekly rollup (when data spans >120 days)
  await page.click('#winSeg button[data-w="90"]');
  await page.waitForTimeout(500);
  const d90 = await page.evaluate(() => ({ pressed: document.querySelector('#winSeg button[data-w="90"]').getAttribute('aria-pressed'), dm: document.querySelector('#dmCap').textContent, cost: document.querySelector('#costCap').textContent, info: document.querySelector('#rangeInfo').textContent, hash: location.hash, bad: /\bNaN\b|\bundefined\b/.test(document.body.innerText) }));
  ok('近 90 天预设可用', d90.pressed === 'true' && /90 天/.test(d90.info) && /w=90/.test(d90.hash) && !d90.bad, d90.info + ' | ' + d90.dm);
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(450);
  const span = await page.evaluate(() => { const s = document.querySelector('#dStart').min, e = document.querySelector('#dStart').max; return (new Date(e) - new Date(s)) / 86400e3; });
  if (span > 125) {
    const dmin = await page.evaluate(() => document.querySelector('#dStart').min);
    const dmax = await page.evaluate(() => document.querySelector('#dStart').max);
    await page.fill('#dStart', dmin);
    await page.locator('#dStart').dispatchEvent('change');
    await page.waitForTimeout(500);
    const longr = await page.evaluate(() => ({ dm: document.querySelector('#dmCap').textContent, cost: document.querySelector('#costCap').textContent, rows: document.querySelectorAll('#heatWrap .hrow').length }));
    ok('超长自定义区间按周汇总', /按周汇总/.test(longr.dm) && /按周汇总/.test(longr.cost), `span=${span.toFixed(0)}d rows=${longr.rows} | ${longr.dm}`);
    await page.click('#rangeReset');
    await page.waitForTimeout(450);
  } else {
    console.log('  SKIP 超长区间按周汇总（当前数据仅 ' + span.toFixed(0) + ' 天）');
  }

  // cost composition + top sessions
  const comp = await page.evaluate(() => ({ legends: document.querySelectorAll('#costSide .comp-legend span').length, ts: document.querySelectorAll('#costSide .ts-row').length, unit: /有效单价/.test(document.querySelector('#costSide .cost-box')?.innerText || ''), fresh: document.querySelector('#barUpd').textContent }));
  ok('成本构成条 + 最贵会话 TOP5 + 有效单价', comp.legends === 4 && comp.ts === 5 && comp.unit, `legends=${comp.legends} topSessions=${comp.ts}`);
  ok('数据新鲜度相对时间', /(分钟|小时|天)前/.test(comp.fresh), comp.fresh);
  await page.locator('#costSide .ts-row').first().click();
  await page.waitForTimeout(500);
  const tsDrill = await page.evaluate(() => ({ crumb: document.querySelector('#crumb').classList.contains('on'), view: !!document.querySelector('#reqView') }));
  ok('最贵会话点击下钻', tsDrill.crumb && tsDrill.view, JSON.stringify(tsDrill));
  await page.click('[data-a="root"]');
  await page.waitForTimeout(350);

  // model table price column
  await page.click('#mdTabs button[data-mdt="table"]');
  await page.waitForTimeout(300);
  const priceCol = await page.evaluate(() => ({ n: document.querySelectorAll('#mdOverview .mt-price').length, txt: document.querySelector('#mdOverview .mt-price')?.innerText || '' }));
  ok('模型总览含牌价列', priceCol.n > 0 && /^¥\d/.test(priceCol.txt), priceCol.txt);
  await page.click('#mdTabs button[data-mdt="dist"]');
  await page.waitForTimeout(250);

  // command palette quick-find (models) — use the top model's family prefix
  const topName = await page.locator('.t5 .k').first().innerText();
  const mq = topName.split(/[-.\s]/)[0].toLowerCase();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(250);
  await page.fill('#cmdInput', mq);
  await page.waitForTimeout(250);
  const find = await page.evaluate(() => ({ n: document.querySelectorAll('#cmdList .cmd-item').length, txt: document.querySelector('#cmdList .cmd-item')?.innerText || '' }));
  ok('命令面板可搜索模型/会话/工作空间', find.n > 0 && /模型：/.test(find.txt), find.txt.replace(/\n/g, ' ').slice(0, 40));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  ok('命令面板选择模型即筛选', /个模型/.test(await page.locator('#mfLabel').innerText()), await page.locator('#mfLabel').innerText());
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(250);
  await page.fill('#cmdInput', '重置模型');
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  ok('命令面板重置模型筛选', (await page.locator('#mfLabel').innerText()) === '全部模型');

  // model overview tab + sort
  await page.click('#mdTabs button[data-mdt="table"]');
  await page.waitForTimeout(300);
  const mt = await page.evaluate(() => ({ hiddenDist: document.querySelector('#mdDist').hidden, rows: document.querySelectorAll('#mdOverview table.mt tbody tr').length, headers: document.querySelectorAll('#mdOverview th').length, deltas: document.querySelectorAll('#mdOverview .mt-delta').length, first: document.querySelector('#mdOverview tbody tr td')?.innerText || '' }));
  ok('模型总览表可切换（含环比列）', mt.hiddenDist && mt.rows > 0 && mt.headers >= 9 && mt.deltas > 0, 'rows=' + mt.rows + ' headers=' + mt.headers + ' first=' + mt.first.slice(0, 20));
  await page.click('#mdOverview th[data-mts="cost"]');
  await page.waitForTimeout(250);
  const sorted = await page.evaluate(() => ({ sort: document.querySelector('#mdOverview th[data-mts="cost"]')?.getAttribute('aria-sort'), first: document.querySelector('#mdOverview tbody tr td')?.innerText || '' }));
  ok('模型总览按成本排序', sorted.sort === 'descending' && sorted.first.length > 0, sorted.first.slice(0, 24));
  await page.click('#mdTabs button[data-mdt="dist"]');
  await page.waitForTimeout(250);
  ok('切回请求分布', await page.evaluate(() => !document.querySelector('#mdDist').hidden && document.querySelector('#mdOverview').hidden));

  // daily trend mode
  await page.click('#dmModeSeg button[data-dmv="cum"]');
  await page.waitForTimeout(300);
  const cum = await page.evaluate(() => ({ cap: document.querySelector('#dmCap').textContent, rects: document.querySelectorAll('#dmSvg rect').length, pressed: document.querySelector('#dmModeSeg button[data-dmv="cum"]').getAttribute('aria-pressed') }));
  ok('每日用量可切累计视图', cum.pressed === 'true' && /累计/.test(cum.cap) && cum.rects > 0, cum.cap);
  await page.click('#dmModeSeg button[data-dmv="day"]');
  await page.waitForTimeout(300);
  ok('切回每日视图并显示 7 日均值说明', /7日均值/.test(await page.locator('#dmCap').innerText()));

  // workspace cost sort + cost column
  const costSort = await page.evaluate(() => ({ meta: document.querySelector('.wcard .wc-meta')?.innerText || '', chips: document.querySelectorAll('#wsSorts .chip').length }));
  ok('工作空间行展示成本', /¥/.test(costSort.meta) && costSort.chips === 3, costSort.meta);
  await page.click('#wsSorts .chip[data-s="cost"]');
  await page.waitForTimeout(300);
  ok('工作空间按成本排序', await page.getAttribute('#wsSorts .chip[data-s="cost"]', 'aria-pressed') === 'true');
  await page.click('#wsSorts .chip[data-s="tt"]');
  await page.waitForTimeout(250);

  // insight click -> custom single day
  await page.locator('#insights .insight').first().click();
  await page.waitForTimeout(450);
  const insDay = await page.evaluate(() => ({ chip: getComputedStyle(document.querySelector('#rangeChip')).display, info: document.querySelector('#rangeInfo').textContent, pressed: [...document.querySelectorAll('#winSeg button')].filter((b) => b.getAttribute('aria-pressed') === 'true').length }));
  ok('点击洞察峰值日切到当天', insDay.chip !== 'none' && insDay.pressed === 0 && /1 天/.test(insDay.info), insDay.info);
  await page.click('#rangeReset');
  await page.waitForTimeout(400);

  // budget
  await page.fill('#budgetInput', '5000');
  await page.locator('#budgetInput').dispatchEvent('change');
  await page.waitForTimeout(400);
  const bud = await page.evaluate(() => ({ bar: !!document.querySelector('.budget-bar i'), meta: document.querySelector('.budget-meta')?.innerText || '', stored: localStorage.getItem('td_budget') }));
  ok('月度预算保存并显示进度条', bud.bar && bud.stored === '5000' && /预计月底/.test(bud.meta), bud.meta.replace(/\n/g, ' ').slice(0, 60));
  await page.evaluate(() => { try { localStorage.removeItem('td_budget'); } catch (e) {} });

  // export menu: CSV + JSON + copy summary/link
  const dlPromise = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#exportBtn');
  await page.waitForTimeout(200);
  const expMenu = await page.evaluate(() => ({ hidden: document.querySelector('#exportPop').hidden, items: document.querySelectorAll('#exportPop .menu-item').length }));
  ok('导出菜单可打开（6 项）', !expMenu.hidden && expMenu.items === 6, 'items=' + expMenu.items);
  await page.click('#exportPop [data-exp="csv"]');
  const dl = await dlPromise;
  ok('导出 CSV 触发下载', !!dl && /token-dashboard-\d+\.csv$/.test(dl.suggestedFilename()), dl ? dl.suggestedFilename() : 'no download');
  await page.waitForTimeout(200);
  ok('导出后提示 toast', await page.evaluate(() => /已导出/.test(document.querySelector('#tdToast').textContent)));
  const dlJsonP = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#exportBtn');
  await page.waitForTimeout(150);
  await page.click('#exportPop [data-exp="json"]');
  const dlj = await dlJsonP;
  ok('导出 JSON 触发下载', !!dlj && /token-dashboard-\d+\.json$/.test(dlj.suggestedFilename()), dlj ? dlj.suggestedFilename() : 'no download');
  await page.click('#exportBtn');
  await page.waitForTimeout(150);
  await page.click('#exportPop [data-exp="summary"]');
  await page.waitForTimeout(250);
  ok('复制文字摘要给出反馈', await page.evaluate(() => /复制/.test(document.querySelector('#tdToast').textContent)));
  await page.click('#exportBtn');
  await page.waitForTimeout(150);
  await page.click('#exportPop [data-exp="link"]');
  await page.waitForTimeout(250);
  ok('复制当前视图链接给出反馈', await page.evaluate(() => /复制/.test(document.querySelector('#tdToast').textContent)));

  // command palette
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(300);
  const cmdOpen = await page.evaluate(() => ({ hidden: document.querySelector('#cmdModal').hidden, n: document.querySelectorAll('#cmdList .cmd-item').length }));
  ok('Ctrl+K 打开命令面板', !cmdOpen.hidden && cmdOpen.n >= 10, 'commands=' + cmdOpen.n);
  await page.fill('#cmdInput', '主题');
  await page.waitForTimeout(200);
  const cmdF = await page.evaluate(() => document.querySelectorAll('#cmdList .cmd-item').length);
  ok('命令面板可过滤', cmdF >= 1, 'matched=' + cmdF);
  const wasDark = await page.evaluate(() => document.body.classList.contains('dark'));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const nowDark = await page.evaluate(() => document.body.classList.contains('dark'));
  ok('命令面板执行主题切换', nowDark !== wasDark && await page.evaluate(() => document.querySelector('#cmdModal').hidden), `${wasDark} -> ${nowDark}`);
  await page.evaluate(() => document.getElementById('themeBtn').click());
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(250);
  await page.fill('#cmdInput', '7 天');
  await page.waitForTimeout(200);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  ok('命令面板执行 7 天范围', await page.locator('#winSeg button[data-w="7"]').getAttribute('aria-pressed') === 'true');
  await page.keyboard.press('4');
  await page.waitForTimeout(350);

  // help modal + shortcuts
  await page.keyboard.press('?');
  await page.waitForTimeout(250);
  ok('? 打开快捷键帮助', await page.evaluate(() => !document.querySelector('#helpModal').hidden && document.querySelectorAll('#helpModal .kb-row').length >= 4));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  ok('Esc 关闭帮助', await page.evaluate(() => document.querySelector('#helpModal').hidden));
  await page.keyboard.press('2');
  await page.waitForTimeout(350);
  ok('数字键 2 切到 3 天', await page.locator('#winSeg button[data-w="3"]').getAttribute('aria-pressed') === 'true');
  await page.keyboard.press('4');
  await page.waitForTimeout(350);
  ok('数字键 4 切回 30 天', await page.locator('#winSeg button[data-w="30"]').getAttribute('aria-pressed') === 'true');

  /* ---------- 7.5 v2.2 features ---------- */
  console.log('\n=== v2.2 功能 ===');

  // workspace period comparison
  const wsd = await page.evaluate(() => document.querySelectorAll('.wcard .wc-delta').length);
  ok('工作空间环比标记', wsd >= 5, 'n=' + wsd);

  // density toggle + d shortcut
  await page.click('#densBtn');
  await page.waitForTimeout(250);
  const densOn = await page.evaluate(() => ({ on: document.body.classList.contains('dense'), ls: localStorage.getItem('td_density') }));
  ok('密度切换为紧凑', densOn.on && densOn.ls === '1', JSON.stringify(densOn));
  await page.keyboard.press('d');
  await page.waitForTimeout(200);
  const densOff = await page.evaluate(() => ({ on: document.body.classList.contains('dense'), ls: localStorage.getItem('td_density') }));
  ok('快捷键 d 恢复舒适', !densOff.on && densOff.ls === '0', JSON.stringify(densOff));

  // model family merge
  const famRaw = await page.evaluate(() => TD.RAW.models.length);
  await page.click('#famBtn');
  await page.waitForTimeout(700);
  const famOn = await page.evaluate(() => ({ n: TD.D.models.length, raw: TD.RAW.models.length, pt: !!(TD.D.priceTable && TD.D.priceTable.length), pressed: document.getElementById('famBtn').getAttribute('aria-pressed'), hash: location.hash, mode: !!TD.state.familyMode, kpis: document.querySelectorAll('#kpis .kpi').length, bad: /\bNaN\b|\bundefined\b/.test(document.body.innerText) }));
  ok('家族合并生效（派生数据集 + 状态/hash）', famOn.n <= famOn.raw && famOn.pt && famOn.pressed === 'true' && famOn.mode && /fam=1/.test(famOn.hash) && famOn.kpis === 7 && !famOn.bad, `${famOn.raw} -> ${famOn.n}`);
  await page.click('#famBtn');
  await page.waitForTimeout(700);
  const famOff = await page.evaluate(() => ({ n: TD.D.models.length, pressed: document.getElementById('famBtn').getAttribute('aria-pressed'), hash: location.hash }));
  ok('家族合并还原', famOff.n === famRaw && famOff.pressed === 'false' && !/fam=1/.test(famOff.hash), JSON.stringify(famOff));

  // brush selection on daily chart
  await page.locator('#dmSvg').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const dmBox = await page.locator('#dmSvg').boundingBox();
  const dmY = dmBox.y + dmBox.height * 0.5;
  await page.mouse.move(dmBox.x + 90, dmY);
  await page.mouse.down();
  await page.mouse.move(dmBox.x + 120, dmY, { steps: 4 });
  await page.mouse.move(dmBox.x + 300, dmY, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const brush = await page.evaluate(() => ({ win: TD.state.win, s: TD.state.customStart, e: TD.state.customEnd, hash: location.hash, info: document.querySelector('#rangeInfo').textContent, chip: getComputedStyle(document.querySelector('#rangeChip')).display }));
  ok('拖拽图表框选日期区间', brush.win === 0 && brush.e > brush.s && /s=/.test(brush.hash) && /e=/.test(brush.hash) && brush.chip !== 'none', brush.info);
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(400);

  // saved views: save -> navigate away -> apply -> delete
  await page.click('#viewsBtn');
  await page.waitForTimeout(250);
  await page.fill('#viewName', 'E2E 视图');
  await page.click('#viewSaveBtn');
  await page.waitForTimeout(250);
  const svSaved = await page.evaluate(() => ({ n: JSON.parse(localStorage.getItem('td_views') || '[]').length, name: (JSON.parse(localStorage.getItem('td_views') || '[]')[0] || {}).name }));
  await page.click('#winSeg button[data-w="7"]');
  await page.waitForTimeout(450);
  await page.click('#viewsBtn');
  await page.waitForTimeout(250);
  await page.locator('.tdx-view-main').first().click();
  await page.waitForTimeout(650);
  const svApplied = await page.evaluate(() => ({ hash: location.hash, w: TD.state.win }));
  ok('保存视图并可一键恢复', svSaved.n === 1 && svSaved.name === 'E2E 视图' && /w=30/.test(svApplied.hash) && svApplied.w === 30, JSON.stringify(svApplied));
  await page.click('#viewsBtn');
  await page.waitForTimeout(250);
  await page.locator('.tdx-view-del').first().click();
  await page.waitForTimeout(250);
  const svDel = await page.evaluate(() => JSON.parse(localStorage.getItem('td_views') || '[]').length);
  ok('删除保存的视图', svDel === 0, 'n=' + svDel);
  await page.keyboard.press('Escape');

  // editable prices: change -> cost recompute -> reset
  const costBefore = await page.evaluate(() => TD.AGG.cost);
  await page.click('#priceBtn');
  await page.waitForTimeout(350);
  const peOpen = await page.evaluate(() => ({ hidden: document.getElementById('priceModal').hidden, rows: document.querySelectorAll('#priceModal .px-row').length, badge: document.getElementById('priceBtn').getAttribute('aria-pressed') }));
  ok('牌价编辑器打开', !peOpen.hidden && peOpen.rows >= 5 && peOpen.badge === 'false', JSON.stringify(peOpen));
  await page.locator('#priceModal .px-row').first().locator('.px-in').first().fill('123.45');
  await page.click('#priceSave');
  await page.waitForTimeout(800);
  const peSaved = await page.evaluate(() => ({ cost: TD.AGG.cost, n: Object.keys(JSON.parse(localStorage.getItem('td_prices') || '{}')).length, badge: document.getElementById('priceBtn').getAttribute('aria-pressed'), modal: document.getElementById('priceModal').hidden }));
  ok('牌价修改即时生效', Math.abs(peSaved.cost - costBefore) > 1e-6 && peSaved.n === 1 && peSaved.badge === 'true' && peSaved.modal, `${costBefore.toFixed(1)} -> ${peSaved.cost.toFixed(1)}`);
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.click('#priceReset');
  await page.waitForTimeout(800);
  const peReset = await page.evaluate(() => ({ cost: TD.AGG.cost, ls: localStorage.getItem('td_prices'), badge: document.getElementById('priceBtn').getAttribute('aria-pressed') }));
  ok('牌价恢复默认', Math.abs(peReset.cost - costBefore) < 1e-6 && !peReset.ls && peReset.badge === 'false', JSON.stringify(peReset));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // price: repeated saves must preserve other models' overrides; no-op save must not clear
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.locator('#priceModal .px-row').nth(0).locator('.px-in').first().fill('31.5');
  await page.click('#priceSave');
  await page.waitForTimeout(600);
  const pmA = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('td_prices') || '{}')));
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.locator('#priceModal .px-row').nth(1).locator('.px-in').first().fill('22.5');
  await page.click('#priceSave');
  await page.waitForTimeout(600);
  const pmB = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('td_prices') || '{}')));
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.click('#priceSave');
  await page.waitForTimeout(600);
  const pmC = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('td_prices') || '{}')));
  ok('牌价分次保存互不覆盖且空保存不清空', pmA.length === 1 && pmB.length === 2 && pmC.length === 2, JSON.stringify({ pmA, pmB, pmC }));
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.click('#priceReset');
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // out-of-range custom range clamps to real data window
  await page.evaluate(() => { location.hash = 's=2020-01-01&e=2020-03-01&fam=0'; });
  await page.waitForTimeout(900);
  const clampInfo = await page.evaluate(() => {
    const ymd = (ms) => { const d = new Date(ms), p = (n) => (n < 10 ? '0' : '') + n; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
    return { info: document.getElementById('rangeInfo').textContent, hash: location.hash, min: ymd(TD.dataMin), win: TD.state.win };
  });
  ok('越界自定义区间钳制到数据范围', clampInfo.info.indexOf(clampInfo.min) === 0 && /s=/.test(clampInfo.hash) && clampInfo.win === 0, JSON.stringify(clampInfo));
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(400);

  /* ---------- v2.3 回归 ---------- */
  console.log('\n=== v2.3 排版 / 交互回归 ===');
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(450);
  const v23heads = await page.evaluate(() => [...document.querySelectorAll('.card-head')].map((x) => Math.round(x.getBoundingClientRect().height)));
  ok('卡片头部高度统一（≤32px）', v23heads.every((h) => h <= 32), JSON.stringify(v23heads));
  const v23ws = await page.evaluate(() => {
    let overlap = 0, clipped = 0;
    [...document.querySelectorAll('.wcard')].forEach((c) => {
      const meta = c.querySelector('.wc-meta'), viz = c.querySelector('.wviz'), d = c.querySelector('.wc-delta');
      if (!viz) return;
      if (meta.scrollWidth > meta.clientWidth + 1) clipped++;
      if (d) overlap = Math.max(overlap, Math.min(d.getBoundingClientRect().right, viz.getBoundingClientRect().right) - Math.max(d.getBoundingClientRect().left, viz.getBoundingClientRect().left));
    });
    return { overlap: Math.round(overlap), clipped };
  });
  ok('工作空间卡片：环比徽标不压迷你图且元信息不裁切', v23ws.overlap === 0 && v23ws.clipped === 0, JSON.stringify(v23ws));
  const v23heat = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('#hhead span')].map((x) => x.getBoundingClientRect().x);
    const cells = [...document.querySelectorAll('#heatWrap .hrow:first-child .hcell')].map((x) => x.getBoundingClientRect().x);
    const colors = new Set([...document.querySelectorAll('#heatWrap .hcell')].map((c) => c.style.background));
    let maxDiff = 0;
    labels.forEach((x, i) => { if (cells[i * 3] != null) maxDiff = Math.max(maxDiff, Math.abs(x - cells[i * 3])); });
    return { maxDiff: Math.round(maxDiff * 10) / 10, colors: colors.size };
  });
  ok('热力小时刻度与色块列对齐', v23heat.maxDiff <= 1, 'maxDiff=' + v23heat.maxDiff);
  ok('热力分级呈现多档颜色', v23heat.colors >= 5, 'colors=' + v23heat.colors);

  // 牌价：搜索无结果空态 + 非法值拦截
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.fill('#priceSearch', 'zzz-not-exist');
  await page.waitForTimeout(250);
  const pxEmpty = await page.evaluate(() => ({ rows: document.querySelectorAll('#priceRows .px-row').length, empty: (document.querySelector('#priceRows .px-empty') || {}).textContent || '', hint: document.querySelector('#priceHint').textContent }));
  ok('牌价搜索无结果空态', pxEmpty.rows === 0 && /未找到匹配的模型/.test(pxEmpty.empty), JSON.stringify(pxEmpty));
  await page.fill('#priceSearch', '');
  await page.waitForTimeout(250);
  await page.locator('#priceModal .px-row').first().locator('.px-in').first().fill('-5');
  await page.click('#priceSave');
  await page.waitForTimeout(350);
  const pxBad = await page.evaluate(() => ({ open: !document.getElementById('priceModal').hidden, warn: document.querySelector('#priceHint').textContent, toast: document.getElementById('tdToast').textContent }));
  ok('牌价负数输入被拦截且不保存', pxBad.open && /输入无效/.test(pxBad.warn) && /未保存/.test(pxBad.toast), JSON.stringify(pxBad));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 768px 平板：模型筛选弹层不得越出视口
  await page.setViewportSize({ width: 768, height: 800 });
  await page.waitForTimeout(400);
  await page.click('#modelFilterBtn');
  await page.waitForTimeout(300);
  const padPop = await page.evaluate(() => { const r = document.querySelector('#modelPop').getBoundingClientRect(); return { x: Math.round(r.x), right: Math.round(r.right), vw: innerWidth }; });
  ok('701–900px 模型筛选弹层不越界', padPop.x >= 0 && padPop.right <= padPop.vw + 1, JSON.stringify(padPop));
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.waitForTimeout(500);

  // 帮助弹窗：按键隔离 + Tab 焦点不逃逸
  const darkBefore = await page.evaluate(() => document.body.classList.contains('dark'));
  await page.keyboard.press('?');
  await page.waitForTimeout(300);
  await page.keyboard.press('t');
  await page.waitForTimeout(250);
  const helpState = await page.evaluate(() => ({ hidden: document.getElementById('helpModal').hidden, dark: document.body.classList.contains('dark'), actInModal: !!document.activeElement.closest('#helpModal') }));
  ok('帮助弹窗打开时快捷键不穿透', !helpState.hidden && helpState.dark === darkBefore, JSON.stringify(helpState));
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const helpTab = await page.evaluate(() => !!document.activeElement.closest('#helpModal'));
  ok('帮助弹窗 Tab 焦点不逃逸', helpTab);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  // Ctrl+K 在牌价弹窗上层应关闭牌价并打开命令面板
  await page.click('#priceBtn');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(400);
  const cmdOverPrice = await page.evaluate(() => ({ cmd: !document.getElementById('cmdModal').hidden, price: document.getElementById('priceModal').hidden, focus: document.activeElement.id }));
  ok('Ctrl+K 关闭牌价弹层并打开命令面板', cmdOverPrice.cmd && cmdOverPrice.price && cmdOverPrice.focus === 'cmdInput', JSON.stringify(cmdOverPrice));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  // 范围重置：回到进入自定义前的预设（90 天）
  await page.click('#winSeg button[data-w="90"]');
  await page.waitForTimeout(450);
  await page.fill('#dStart', await page.evaluate(() => document.querySelector('#dStart').max));
  await page.locator('#dStart').dispatchEvent('change');
  await page.waitForTimeout(450);
  await page.click('#rangeReset');
  await page.waitForTimeout(450);
  ok('自定义范围重置回到进入前的预设', await page.locator('#winSeg button[data-w="90"]').getAttribute('aria-pressed') === 'true');
  await page.click('#winSeg button[data-w="30"]');
  await page.waitForTimeout(400);

  // 深色打印：打印模式切换到浅色调色板
  await page.click('#themeBtn');
  await page.waitForTimeout(400);
  const printPal = await page.evaluate(() => {
    TD.setPrintMode(true);
    const bgs = [...document.querySelectorAll('#heatWrap .hcell')].map((c) => c.style.background);
    const bg = bgs.find((x) => x && x !== 'var(--empty)') || '';
    TD.setPrintMode(false);
    return { bg };
  });
  ok('深色打印使用浅色调色板', /220, 230, 243|237, 241, 247|198, 216, 236|170, 197, 226|137, 172, 213|103, 145, 196|71, 116, 172|42, 87, 142/i.test(printPal.bg), printPal.bg);
  await page.click('#themeBtn');
  await page.waitForTimeout(400);

  // print report
  await page.click('#exportBtn');
  await page.waitForTimeout(250);
  const rpMenu = await page.evaluate(() => ({ items: document.querySelectorAll('#exportPop .menu-item').length, has: !!document.querySelector('#exportPop [data-exp="report"]') }));
  ok('导出菜单含打印报告版', rpMenu.items === 6 && rpMenu.has, 'items=' + rpMenu.items);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.TDX_PRINT.build());
  await page.waitForTimeout(300);
  const rpHead = await page.evaluate(() => ({ kpis: document.querySelectorAll('#printHead .tdx-pr-kpi').length, tables: document.querySelectorAll('#printHead table.tdx-pr-tbl').length, title: (document.querySelector('#printHead .tdx-pr-title') || {}).textContent || '' }));
  ok('打印报告头生成', rpHead.kpis === 7 && rpHead.tables === 2 && /Token 消耗报告/.test(rpHead.title), JSON.stringify(rpHead));
  await page.emulateMedia({ media: 'print' });
  const printHidden = await page.evaluate(() => ({ tip: getComputedStyle(document.getElementById('tip')).display, crumb: getComputedStyle(document.getElementById('crumb')).display }));
  await page.emulateMedia({ media: 'screen' });
  ok('打印隐藏悬浮 tooltip 与面包屑', printHidden.tip === 'none' && printHidden.crumb === 'none', JSON.stringify(printHidden));

  // popover mutual exclusion + Esc scoping
  await page.click('#viewsBtn');
  await page.waitForTimeout(200);
  await page.click('#exportBtn');
  await page.waitForTimeout(200);
  const mutex = await page.evaluate(() => ({ views: document.getElementById('viewsPop').hidden, exp: !document.getElementById('exportPop').hidden }));
  ok('弹层互斥（打开导出关闭视图弹层）', mutex.views && mutex.exp, JSON.stringify(mutex));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  ok('Esc 仅关闭导出弹层', await page.evaluate(() => document.getElementById('exportPop').hidden));

  await page.locator('.wcard').first().click();
  await page.waitForTimeout(300);
  await page.click('#viewsBtn');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const escState = await page.evaluate(() => ({ views: document.getElementById('viewsPop').hidden, crumb: document.getElementById('crumb').classList.contains('on'), ws: TD.state.ws }));
  ok('Esc 关闭视图弹层且保留工作空间下钻', escState.views && escState.crumb && escState.ws !== null, JSON.stringify(escState));
  await page.click('#crumb [data-a="root"]');
  await page.waitForTimeout(300);

  /* ---------- 8. mobile ---------- */
  console.log('\n=== 移动端 ===');
  const mctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const merr = [];
  mp.on('pageerror', (e) => merr.push(e.message));
  await mp.goto(target, { waitUntil: 'load', timeout: 120000 });
  await mp.waitForFunction(() => document.querySelectorAll('#kpis .kpi').length === 7, null, { timeout: 60000 }).catch(() => {});
  await mp.waitForTimeout(1000);
  const mobile = await mp.evaluate(() => ({
    ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    kpis: document.querySelectorAll('#kpis .kpi').length,
    heat: document.querySelectorAll('.hcell').length,
    heatPerRow: document.querySelector('.hrow .hcells')?.children.length || 0,
    dateW: document.querySelector('#dStart').getBoundingClientRect().width,
    errs: 0,
  }));
  ok('移动端无横向溢出', mobile.ov <= 0, 'overflow=' + mobile.ov);
  ok('移动端 KPI 7 张', mobile.kpis === 7);
  ok('移动端热力图按小时（24 格/行）', mobile.heat > 0 && mobile.heatPerRow === 24, 'cells=' + mobile.heatPerRow);
  ok('移动端日期输入可读宽度', mobile.dateW >= 110, 'w=' + mobile.dateW.toFixed(0));
  await mp.click('#exportBtn');
  await mp.waitForTimeout(250);
  const mobPop = await mp.evaluate(() => { const r = document.querySelector('#exportPop').getBoundingClientRect(); return { x: Math.round(r.x), right: Math.round(r.right), w: innerWidth, items: document.querySelectorAll('#exportPop .menu-item').length }; });
  ok('移动端导出弹层不越界', mobPop.items === 6 && mobPop.x >= 0 && mobPop.right <= mobPop.w + 1, JSON.stringify(mobPop));
  await mp.keyboard.press('Escape');
  await mp.waitForTimeout(200);
  if (SHOTS) await mp.screenshot({ path: path.join(SHOTS, 'mobile-light.png'), fullPage: true });
  // touch tooltip
  await mp.locator('.hcell').nth(20).tap();
  await mp.waitForTimeout(200);
  const tip = await mp.evaluate(() => ({ opacity: getComputedStyle(document.querySelector('#tip')).opacity, text: document.querySelector('#tip').textContent }));
  ok('触屏可读取 tooltip', tip.opacity === '1' && tip.text.length > 0, tip.text.split('\n')[0]);
  if (SHOTS) {
    await mp.evaluate(() => document.getElementById('themeBtn').click());
    await mp.waitForTimeout(500);
    await mp.screenshot({ path: path.join(SHOTS, 'mobile-dark.png'), fullPage: true });
  }
  ok('移动端无 JS 异常', merr.length === 0, merr.slice(0, 3).join(' | '));

  // ultra-narrow 320px: topbar must not overflow
  const nctx = await browser.newContext({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true });
  const np = await nctx.newPage();
  await np.goto(target, { waitUntil: 'load', timeout: 120000 });
  await np.waitForFunction(() => document.querySelectorAll('#kpis .kpi').length === 7, null, { timeout: 60000 }).catch(() => {});
  await np.waitForTimeout(800);
  const narrow = await np.evaluate(() => ({
    ov: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    barRight: document.querySelector('.macos-trailing').getBoundingClientRect().right,
    vw: innerWidth,
  }));
  ok('超窄屏 320px 无横向溢出', narrow.ov <= 0 && narrow.barRight <= narrow.vw + 1, JSON.stringify(narrow));
  await nctx.close();

  ok('桌面端无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  const pass = results.filter((r) => r.pass).length;
  console.log('\n结果: ' + pass + '/' + results.length + ' 通过');
  if (pass !== results.length) results.filter((r) => !r.pass).forEach((r) => console.log('  FAILED:', r.name, r.extra));
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exit(2); });
