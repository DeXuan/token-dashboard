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
  ok('导出菜单可打开（5 项）', !expMenu.hidden && expMenu.items === 5, 'items=' + expMenu.items);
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

  ok('桌面端无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  const pass = results.filter((r) => r.pass).length;
  console.log('\n结果: ' + pass + '/' + results.length + ' 通过');
  if (pass !== results.length) results.filter((r) => !r.pass).forEach((r) => console.log('  FAILED:', r.name, r.extra));
  await browser.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exit(2); });
