import { execFileSync } from 'node:child_process';
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const outDir = join(root, '.test-dist');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

try {
  // Compile the pure core modules under test using the installed TypeScript compiler (CommonJS for Node 20+).
  const filesToCompile = [
    'src/lib/quiz-shuffler.ts',
    'src/lib/text-chunker.ts',
    'src/lib/ssrf-guard.ts',
    'src/lib/map-preferences.ts',
    'src/lib/languages.ts',
  ].map((file) => resolve(root, file));

  const tempConfig = {
    compilerOptions: {
      target: 'ES2022',
      module: 'CommonJS',
      moduleResolution: 'node',
      esModuleInterop: true,
      skipLibCheck: true,
      strict: false,
      outDir,
      rootDir: root,
      baseUrl: root,
      paths: {
        '@/*': ['src/*'],
      },
    },
    files: filesToCompile,
  };

  const configPath = join(outDir, 'tsconfig.test.json');
  writeFileSync(configPath, JSON.stringify(tempConfig, null, 2));

  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsc', '-p', configPath],
    { cwd: root, stdio: 'inherit' }
  );

  // Rewrite "@/lib/..." requires in compiled CommonJS output so Node resolves them locally.
  const mapPrefsPath = join(outDir, 'src/lib/map-preferences.js');
  if (!existsSync(mapPrefsPath)) {
    throw new Error('Expected compiled output at ' + mapPrefsPath);
  }
  const mapPrefsCode = readFileSync(mapPrefsPath, 'utf8')
    .replaceAll('require("@/lib/', 'require("./')
    .replaceAll("require('@/lib/", "require('./");
  writeFileSync(mapPrefsPath, mapPrefsCode);

  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);

  const { shuffleQuestionOptions } = require(join(outDir, 'src/lib/quiz-shuffler.js'));
  const { chunkText } = require(join(outDir, 'src/lib/text-chunker.js'));
  const { isPrivateIp } = require(join(outDir, 'src/lib/ssrf-guard.js'));
  const { readMapPreferences, normalizeMapPersona } = require(join(outDir, 'src/lib/map-preferences.js'));

  let passed = 0;
  function test(name, fn) {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  }

  console.log('Running MindScape core unit tests...\n');

  // 1. quiz-shuffler tests
  test('shuffleQuestionOptions preserves correct answer mapping', () => {
    const q = {
      question: 'Capital of France?',
      options: [
        { id: 'A', text: 'London' },
        { id: 'B', text: 'Paris' },
        { id: 'C', text: 'Berlin' },
        { id: 'D', text: 'Madrid' },
      ],
      correctOptionId: 'B',
    };
    for (let i = 0; i < 20; i++) {
      const shuffled = shuffleQuestionOptions(q);
      const correct = shuffled.options.find((o) => o.id === shuffled.correctOptionId);
      assert.equal(correct?.text, 'Paris');
      assert.equal(shuffled.options.length, 4);
    }
  });

  test('shuffleQuestionOptions leaves question unshuffled when answer key matches no option', () => {
    const q = {
      question: 'Broken key?',
      options: [
        { id: 'A', text: 'One' },
        { id: 'B', text: 'Two' },
      ],
      correctOptionId: 'Z',
    };
    const result = shuffleQuestionOptions(q);
    assert.deepEqual(result, q);
  });

  // 2. text-chunker tests
  test('chunkText does not emit a duplicate final chunk when text fits cleanly', () => {
    const text = Array.from({ length: 200 }, (_, i) => `Paragraph ${i + 1} with unique content.`).join(' ');
    const chunks = chunkText(text, 2000, 200);
    assert.ok(chunks.length >= 2);
    if (chunks.length >= 2) {
      const last = chunks[chunks.length - 1].text;
      const prev = chunks[chunks.length - 2].text;
      assert.notEqual(last, prev, 'Last chunk must not duplicate previous chunk');
      assert.ok(!prev.endsWith(last), 'Last chunk must not be a pure duplicate suffix of previous chunk');
    }
  });

  test('chunkText returns single chunk for short text', () => {
    const short = 'Hello world! This is a short note.';
    const chunks = chunkText(short, 1000, 100);
    assert.equal(chunks.length, 1);
    assert.equal(chunks[0].text, short);
  });

  // 3. ssrf-guard tests
  test('isPrivateIp blocks loopback, RFC1918, link-local, and mapped IPv6', () => {
    assert.equal(isPrivateIp('127.0.0.1'), true);
    assert.equal(isPrivateIp('10.0.0.5'), true);
    assert.equal(isPrivateIp('169.254.169.254'), true);
    assert.equal(isPrivateIp('192.168.1.1'), true);
    assert.equal(isPrivateIp('172.16.0.1'), true);
    assert.equal(isPrivateIp('::1'), true);
    assert.equal(isPrivateIp('::ffff:127.0.0.1'), true);
    assert.equal(isPrivateIp('::ffff:7f00:1'), true);
    assert.equal(isPrivateIp('fe80::1'), true);
    assert.equal(isPrivateIp('fc00::1'), true);
  });

  test('isPrivateIp allows public IPv4 addresses', () => {
    assert.equal(isPrivateIp('8.8.8.8'), false);
    assert.equal(isPrivateIp('1.1.1.1'), false);
    assert.equal(isPrivateIp('93.184.216.34'), false);
  });

  // 4. map-preferences tests
  test('readMapPreferences reads defaultMapAgentId and defaultMapAgentName', () => {
    const prefs = readMapPreferences({
      preferred_language: 'en',
      default_depth: 'balanced',
      default_map_view: 'branch',
      default_map_agent_id: 'agent-123',
      default_map_agent_name: 'Exam Coach',
    });
    assert.equal(prefs.defaultDepth, 'balanced');
    assert.equal(prefs.defaultMapView, 'branch');
    assert.equal(prefs.defaultMapAgentId, 'agent-123');
    assert.equal(prefs.defaultMapAgentName, 'Exam Coach');
  });

  test('readMapPreferences drops name when agent id is absent', () => {
    const prefs = readMapPreferences({
      default_map_agent_name: 'Orphan Name',
    });
    assert.equal(prefs.defaultMapAgentId, undefined);
    assert.equal(prefs.defaultMapAgentName, undefined);
    assert.equal(normalizeMapPersona('cognitive sage'), 'sage');
    assert.equal(normalizeMapPersona('unknown'), 'teacher');
  });

  console.log(`\n${passed} tests passed.`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
