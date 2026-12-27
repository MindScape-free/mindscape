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
    'src/ai/vercel-agent-config.ts',
    'src/ai/tools/mind-map-read-tools.ts',
    'src/lib/mind-map-proposals.ts',
    'src/ai/tools/study-coach-tools.ts',
    'src/lib/app-url.ts',
    'src/server/ai/free-map-quota.ts',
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
  const {
    isVercelAiSdkEnabled,
    resolveVercelProviderBaseUrl,
    resolveVercelProviderTarget,
  } = require(join(outDir, 'src/ai/vercel-agent-config.js'));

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

  // 5. vercel-agent-config tests
  test('isVercelAiSdkEnabled only activates on explicit true', () => {
    assert.equal(isVercelAiSdkEnabled(undefined), false);
    assert.equal(isVercelAiSdkEnabled('false'), false);
    assert.equal(isVercelAiSdkEnabled('1'), false);
    assert.equal(isVercelAiSdkEnabled('true'), true);
    assert.equal(isVercelAiSdkEnabled(' TRUE '), true);
  });

  test('resolveVercelProviderBaseUrl maps built-in providers and trims trailing slashes', () => {
    assert.equal(resolveVercelProviderBaseUrl('pollinations'), 'https://gen.pollinations.ai/v1');
    assert.equal(resolveVercelProviderBaseUrl('openrouter'), 'https://openrouter.ai/api/v1');
    assert.equal(resolveVercelProviderBaseUrl('nvidia'), 'https://integrate.api.nvidia.com/v1');
    assert.equal(resolveVercelProviderBaseUrl('freellmapi', 'https://router.example.com/v1///'), 'https://router.example.com/v1');
  });

  test('resolveVercelProviderTarget respects override and skips unconfigured providers', () => {
    const target = resolveVercelProviderTarget({
      providerOverride: 'openrouter',
      apiKeys: { pollinations: 'pol-key', openrouter: 'sk-or-key' },
      requestedModel: 'openrouter/free',
    });
    assert.deepEqual(target, {
      providerName: 'openrouter',
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: 'sk-or-key',
      model: 'openrouter/free',
    });
    assert.equal(resolveVercelProviderTarget({ apiKeys: {} }), null);
  });

  // 6. mind-map-read-tools tests
  const {
    searchMindMapNodes,
    getMindMapBranchDetails,
    getMindMapOverview,
  } = require(join(outDir, 'src/ai/tools/mind-map-read-tools.js'));

  const sampleMap = {
    topic: 'Operating Systems',
    mode: 'single',
    subTopics: [
      {
        name: 'Memory Management',
        categories: [
          {
            name: 'Virtual Memory',
            subCategories: [
              { name: 'Paging', description: 'Divides memory into fixed-size pages.' },
              { name: 'TLB', description: 'Cache for page table lookups.' },
            ],
          },
        ],
      },
      {
        name: 'Scheduling',
        categories: [],
      },
    ],
    explanations: {
      'Paging': 'Paging eliminates external fragmentation.',
    },
  };

  test('getMindMapOverview reports branch and leaf counts accurately', () => {
    const overview = getMindMapOverview(sampleMap);
    assert.equal(overview.topic, 'Operating Systems');
    assert.equal(overview.totalSubTopics, 2);
    assert.equal(overview.totalCategories, 1);
    assert.equal(overview.totalLeaves, 2);
    assert.deepEqual(overview.branches[1], { name: 'Scheduling', categoryCount: 0, leafCount: 0 });
  });

  test('searchMindMapNodes matches names, descriptions, and explanations', () => {
    const matches = searchMindMapNodes(sampleMap, 'paging');
    assert.ok(matches.length >= 2);
    assert.equal(matches[0].level, 'subCategory');
    assert.equal(matches[0].path, 'Memory Management > Virtual Memory > Paging');
    assert.ok(matches.some((m) => m.level === 'explanation'));
  });

  test('getMindMapBranchDetails finds exact subTopic/category and handles missing branch', () => {
    const sub = getMindMapBranchDetails(sampleMap, 'memory management');
    assert.equal(sub.found, true);
    assert.equal(sub.level, 'subTopic');
    assert.equal(sub.leafCount, 2);

    const cat = getMindMapBranchDetails(sampleMap, 'Virtual Memory');
    assert.equal(cat.found, true);
    assert.equal(cat.level, 'category');
    assert.equal(cat.path, 'Memory Management > Virtual Memory');

    assert.equal(getMindMapBranchDetails(sampleMap, 'nonexistent').found, false);
  });

  // 7. mind-map-proposals tests
  const { applyMindMapProposal } = require(join(outDir, 'src/lib/mind-map-proposals.js'));

  test('applyMindMapProposal adds branches at root, subTopic, and category without mutating input', () => {
    const addRoot = applyMindMapProposal(sampleMap, {
      id: 'p1',
      type: 'add_branch',
      parentPath: 'root',
      name: 'File Systems',
      categories: [{ name: 'Storage', subCategories: [{ name: 'Files', description: 'Organizes data.' }] }],
      reason: 'Covers disk storage.',
    });
    assert.equal(addRoot.applied, true);
    assert.equal(addRoot.data.subTopics.length, 3);
    assert.equal(addRoot.data.subTopics[2].categories[0].subCategories[0].name, 'Files');
    assert.equal(sampleMap.subTopics.length, 2, 'Original map must not be mutated');

    const addCat = applyMindMapProposal(sampleMap, {
      id: 'p2',
      type: 'add_branch',
      parentPath: 'Scheduling',
      name: 'CPU Scheduling',
      subCategories: [{ name: 'Round Robin', description: 'Rotates runnable tasks.' }],
      reason: 'Adds core topic.',
    });
    assert.equal(addCat.applied, true);
    assert.equal(addCat.data.subTopics[1].categories.length, 1);
    assert.equal(addCat.data.subTopics[1].categories[0].subCategories[0].name, 'Round Robin');

    const addLeaf = applyMindMapProposal(sampleMap, {
      id: 'p3',
      type: 'add_branch',
      parentPath: 'Memory Management > Virtual Memory',
      name: 'Segmentation',
      description: 'Variable-sized memory segments.',
      reason: 'Completes virtual memory.',
    });
    assert.equal(addLeaf.applied, true);
    assert.equal(addLeaf.data.subTopics[0].categories[0].subCategories.length, 3);
  });

  test('applyMindMapProposal rejects unpopulated nested additions without changing the map', () => {
    const base = { id: 'p-empty', type: 'add_branch', name: 'New', reason: 'Adds a branch.' };
    for (const fields of [
      { parentPath: 'root' },
      { parentPath: 'Scheduling' },
      { parentPath: 'root', categories: [{ name: 'Category', subCategories: [{ name: ' ', description: ' ' }] }] },
      { parentPath: 'Scheduling', subCategories: [{ name: 'Item', description: ' ' }] },
      { parentPath: 'Memory Management > Virtual Memory > TLB' },
    ]) {
      const result = applyMindMapProposal(sampleMap, { ...base, ...fields });
      assert.equal(result.applied, false);
      assert.equal(result.data, sampleMap);
      assert.ok(result.error);
    }
  });

  test('applyMindMapProposal renames nodes and expands branches safely', () => {
    const renamed = applyMindMapProposal(sampleMap, {
      id: 'p4',
      type: 'rename_node',
      targetPath: 'Memory Management > Virtual Memory > TLB',
      currentName: 'TLB',
      newName: 'Translation Lookaside Buffer',
      reason: 'Clearer label.',
    });
    assert.equal(renamed.applied, true);
    assert.equal(
      renamed.data.subTopics[0].categories[0].subCategories[1].name,
      'Translation Lookaside Buffer',
    );

    const expanded = applyMindMapProposal(sampleMap, {
      id: 'p5',
      type: 'expand_node',
      targetPath: 'Scheduling',
      nodeName: 'Scheduling',
      suggestedItems: [
        { name: 'Round Robin', description: 'Time-slice scheduling.' },
        { name: 'SJF', description: 'Shortest Job First.' },
      ],
      reason: 'Fills thin branch.',
    });
    assert.equal(expanded.applied, true);
    assert.equal(expanded.data.subTopics[1].categories.length, 2);

    const invalid = applyMindMapProposal(sampleMap, {
      id: 'p6',
      type: 'rename_node',
      targetPath: 'Does Not Exist',
      currentName: 'Does Not Exist',
      newName: 'New',
      reason: 'Invalid path check.',
    });
    assert.equal(invalid.applied, false);
    assert.ok(invalid.error);
  });

  // 8. study-coach-tools tests
  const {
    findThinBranches,
    suggestStudyPlan,
    buildStudyCoachPrompt,
  } = require(join(outDir, 'src/ai/tools/study-coach-tools.js'));

  test('findThinBranches orders weakest branches first', () => {
    const thin = findThinBranches(sampleMap, 2);
    assert.equal(thin.length, 2);
    assert.equal(thin[0].name, 'Scheduling');
    assert.equal(thin[0].leafCount, 0);
    assert.equal(thin[1].name, 'Memory Management');
    assert.equal(thin[1].leafCount, 2);
  });

  test('suggestStudyPlan generates ordered foundation and deepen steps', () => {
    const plan = suggestStudyPlan(sampleMap, 3);
    assert.equal(plan.topic, 'Operating Systems');
    assert.equal(plan.totalSteps, 2);
    assert.equal(plan.steps[0].order, 1);
    assert.equal(plan.steps[0].branchName, 'Scheduling');
    assert.equal(plan.steps[0].focus, 'foundation');
    assert.equal(plan.steps[1].order, 2);
    assert.equal(plan.steps[1].branchName, 'Memory Management');
    assert.equal(plan.steps[1].focus, 'deepen');
  });

  test('buildStudyCoachPrompt includes missed concepts when provided', () => {
    const prompt = buildStudyCoachPrompt({
      topic: 'Operating Systems',
      missedConcepts: ['TLB', 'Paging'],
    });
    assert.ok(prompt.includes('Operating Systems'));
    assert.ok(prompt.includes('TLB, Paging'));
  });

  // 9. app-url tests
  const { getPublicAppUrl } = require(join(outDir, 'src/lib/app-url.js'));

  test('getPublicAppUrl ignores localhost in production and uses Vercel or default URL', () => {
    assert.equal(
      getPublicAppUrl({ nextPublicAppUrl: 'http://localhost:3000', vercelProductionUrl: 'mindscape-free.vercel.app', nodeEnv: 'production' }),
      'https://mindscape-free.vercel.app',
    );
    assert.equal(
      getPublicAppUrl({ nextPublicAppUrl: 'http://localhost:3000', nodeEnv: 'production' }),
      'https://mindscape-free.vercel.app',
    );
    assert.equal(
      getPublicAppUrl({ nextPublicAppUrl: 'https://custom.mindscape.app/', nodeEnv: 'production' }),
      'https://custom.mindscape.app',
    );
    assert.equal(
      getPublicAppUrl({ nextPublicAppUrl: 'http://localhost:3000', nodeEnv: 'development' }),
      'http://localhost:3000',
    );
  });

  // 10. free-map-quota tests (pure evaluator)
  const quotaPath = join(outDir, 'src/server/ai/free-map-quota.js');
  writeFileSync(quotaPath, readFileSync(quotaPath, 'utf8').replaceAll('require("server-only");', ''));
  const { evaluateFreeMapQuota, FREE_STARTER_MAPS_LIMIT } = require(quotaPath);

  test('evaluateFreeMapQuota allows first 5 starter maps and computes remaining', () => {
    assert.equal(FREE_STARTER_MAPS_LIMIT, 5);
    assert.deepEqual(evaluateFreeMapQuota(0), { limit: 5, used: 0, remaining: 5, allowed: true });
    assert.deepEqual(evaluateFreeMapQuota(4), { limit: 5, used: 4, remaining: 1, allowed: true });
  });

  test('evaluateFreeMapQuota blocks at 5+ maps and clamps invalid inputs', () => {
    assert.deepEqual(evaluateFreeMapQuota(5), { limit: 5, used: 5, remaining: 0, allowed: false });
    assert.deepEqual(evaluateFreeMapQuota(9), { limit: 5, used: 9, remaining: 0, allowed: false });
    assert.deepEqual(evaluateFreeMapQuota(-3), { limit: 5, used: 0, remaining: 5, allowed: true });
  });

  console.log(`\n${passed} tests passed.`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
