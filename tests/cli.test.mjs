import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../dist/run.js', import.meta.url));
const video = {
  title: 'Tidal chart', slug: 'chart', handle: 'artist', model: 'Gemini',
  pageUrl: 'https://example.com/videos/chart', video: 'https://example.com/chart.mp4',
  promptShared: true, prompt: 'Animate a rising line.', neighbours: { next: 'sky' }, similar: [],
};
const category = { id: 'charts', title: 'Charts', count: 4, description: 'Graphs', url: 'https://example.com/charts' };
const server = createServer((req, res) => {
  const { pathname, searchParams: q } = new URL(req.url, 'http://localhost');
  function send(data, status = 200) {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }
  switch (pathname) {
    case '/api/catalog/search': {
      if (q.get('sort') === 'invalid') return send({ parameter: 'sort', message: 'Invalid sort', allowed: ['newest', 'oldest'] }, 400);
      const hits = q.get('q') !== 'none';
      return send({ videos: hits ? [video] : [], total: hits ? 4 : 0, offset: Number(q.get('offset')), resolved: { creators: [] }, query: [...q] });
    }
    case '/api/catalog/videos/chart': return send(video);
    case '/api/catalog/videos/sky': return send({ ...video, slug: 'sky', prompt: undefined, promptShared: false });
    case '/api/catalog/videos/old': return send({ duplicateOf: 'chart' }, 404);
    case '/api/catalog/facets': return send({
      videos: { total: 10, creators: 3, types: [{ id: 'prompt', count: 7 }], categories: [category], models: [], colors: [] },
      directories: [{ section: 'tools', total: 11, filters: [], categories: [] }], moves: { total: 22, families: [] },
    });
    case '/api/catalog/directories/search': return send({ section: q.get('section'), entries: [], total: 0, offset: 0, query: Object.fromEntries(q) });
    case '/invalid/api/catalog/facets': return res.end('<html>');
    default: return send({}, 503);
  }
});
let base;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function run(args, status = 0, site = base) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], { env: { ...process.env, MOTIONVIDEO_SITE_URL: site }, timeout: 5000 });
    let stdout = '', stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== status || (status ? stdout : stderr)) return reject(new Error(`${args} exited ${code}: ${stderr} ${stdout}`));
      resolve((status ? stderr : stdout).trim());
    });
  });
}

test('search keeps list filters, special characters and paging on the request', async () => {
  const result = JSON.parse(await run(['search', 'a & b', '-c', 'charts', '--creator', '@name', '--color', 'red', '--color', 'blue', '--color-match', 'all', '--model', 'Opus 5.5', '-n', '1', '--offset', '2', '--json']));
  assert.deepEqual(result.query, [['q', 'a & b'], ['category', 'charts'], ['creator', '@name'], ['color', 'red'], ['color', 'blue'], ['colorMatch', 'all'], ['model', 'Opus 5.5'], ['limit', '1'], ['offset', '2']]);
  assert.equal(result.shown, 1);
  assert.equal(result.total, 4);
  assert.match(await run(['search', '--offset', '2']), /Next: --offset 3[\s\S]*@artist/);
  assert.deepEqual(JSON.parse(await run(['search', 'none', '--fields', 'total,videos'])), { total: 0, videos: [] });
});

test('get and remix preserve provenance and distinguish unavailable prompts', async () => {
  assert.equal(await run(['get', 'chart', '--prompt']), video.prompt);
  assert.deepEqual(JSON.parse(await run(['get', 'chart', '--fields', 'neighbours,pageUrl'])), { neighbours: video.neighbours, pageUrl: video.pageUrl });
  const brief = await run(['remix', 'chart', '-d', 'Use teal']);
  for (const text of [video.prompt, '@artist', video.pageUrl, 'Use teal']) assert.ok(brief.includes(text));
  const missing = JSON.parse(await run(['remix', 'sky', '--json']));
  assert.equal(missing.promptShared, false);
  assert.match(missing.brief, /did not share the prompt[\s\S]*Ask for the brand/);
  assert.match(await run(['get', 'sky', '--prompt'], 1), /did not share/);
  assert.match(await run(['get', 'old'], 1), /Duplicate of chart/);
});

test('directory defaults, studios and section-specific filters', async () => {
  assert.equal(JSON.parse(await run(['directory', '--json'])).section, 'tools');
  assert.deepEqual(JSON.parse(await run(['directory', '-s', 'studios', '--json'])).query, { section: 'creatives', category: 'Studio' });
  assert.deepEqual(JSON.parse(await run(['directory', '-s', 'skills', '--filter', 'remotion', '--sort', 'stars', '-n', '100', '--json'])).query,
    { section: 'skills', filter: 'remotion', sort: 'stars', limit: '100' });
});

test('facets power counts, human-readable filters and categories', async () => {
  assert.deepEqual(JSON.parse(await run(['overview', '--fields', 'totalVideos,videosWithPrompt'])), { totalVideos: 10, videosWithPrompt: 7 });
  assert.match(await run(['categories']), /Charts \(4\)/);
  assert.match(await run(['filters']), /charts \(4\)/);
});

test('help and usage errors do not require the network', async () => {
  assert.match(await run(['--help'], 0, 'invalid'), /search[\s\S]*remix/);
  assert.match(await run(['search', '-h'], 0, 'invalid'), /--color-match/);
  for (const args of [['get'], ['get', '..'], ['remix', 'a', 'b'], ['get', 'a', '--prompt', '--json'], ['search', '--bad'], ['search', '-n', '51'], ['search', '-n', '0'], ['search', '--offset', '2.5'], ['directory', '-n', '101'], ['overview', '--server', 'url']]) {
    assert.match(await run(args, 2, `${base}/offline`), /motionvideo:/);
  }
});

test('rejected filters, invalid fields and server errors go only to stderr', async () => {
  assert.match(await run(['search', '--sort', 'invalid'], 2), /newest, oldest/);
  assert.match(await run(['get', 'chart', '--fields', 'unknown'], 2), /unknown/);
  assert.match(await run(['overview'], 1, `${base}/offline`), /HTTP 503/);
  assert.match(await run(['overview'], 1, `${base}/invalid`), /invalid JSON/);
});
