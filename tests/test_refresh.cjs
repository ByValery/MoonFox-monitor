const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');
const part = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
let requests = 0, renders = 0;
const context = vm.createContext({
  AbortController, console: {error() {}},
  setTimeout: (fn, ms) => setTimeout(fn, ms === 30000 ? 10 : ms), clearTimeout,
  fetch: async (url, options) => {
    requests++;
    if (requests === 1) return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('timeout')), {once:true});
    });
    return {ok:true, text:async () => '{"settings":{}}'};
  },
  loadInFlight:false, loadQueued:false, state:{},
  keepLocalTopology:x=>x, keepLocalOverviewSettings:x=>x,
  render:()=>renders++, graphHistoryCache:{}, graphHistoryLoading:{},
  normalizeObjectIds:x=>x, graphHistoryCacheKey:()=> 'key',
  graphMaxPoints:()=>1200, historyKindForGraph:()=> 'site',
  pruneGraphHistoryCache:()=>{}, activePageId:()=> 'overview', renderGraphs:()=>{}
});
vm.runInContext(part('async function api(', 'function esc(') +
  part('async function load(', 'async function checkNow(') +
  part('function ensureGraphHistory(', 'function datasetFor('), context);
(async () => {
  await context.load();
  assert.equal(context.loadInFlight, false, 'timeout must release refresh lock');
  await context.load();
  assert.equal(renders, 1, 'refresh must recover without restarting');
  requests = 0;
  context.ensureGraphHistory('site_response', 60, []);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(context.graphHistoryLoading.key, undefined, 'history timeout must release its lock');
  context.ensureGraphHistory('site_response', 60, []);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(context.graphHistoryCache.key, 'history must recover on retry');
  console.log('PASS: state and graph refresh recover after stalled requests');
})().catch(error => { console.error(error); process.exitCode = 1; });
