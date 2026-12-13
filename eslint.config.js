import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const WEB_BASE = { group: ['**/worker/**'], message: 'web/ and worker/ never import each other (use shared/).' };
const REACT = { group: ['react', 'react/*', 'react-dom', 'react-dom/*'], message: 'This folder is pure TS: no React (ADR 0003).' };
const FRAMER = { group: ['framer-motion', 'framer-motion/*'], message: 'framer-motion only in components/ and screens/.' };
const BILLING_INTERNALS = {
  group: ['**/billing/*', '!**/billing/index'],
  message: 'Use the Billing interface from billing/index.ts only, not billing internals.',
};
/**
 * Forbids importing the given web/src folders. `up` is the relative prefix from the importing file to
 * web/src ('../' or '../../'); anchoring on it keeps lib/sound.ts from matching the sound/ folder.
 */
function appFolders(up, ...folders) {
  return {
    group: folders.map((f) => `${up}${f}`),
    message: `Not allowed by the module boundaries in ADR 0003 (${folders.join(', ')}).`,
  };
}
/** The same boundary for web/src/<dir>/*.ts(x) and one level of subfolders (e.g. lib/access/). */
function layer(dir, patternsFor) {
  return [
    { files: [`web/src/${dir}/*.{ts,tsx}`], rules: { 'no-restricted-imports': webImports(...patternsFor('../')) } },
    {
      files: [`web/src/${dir}/*/**/*.{ts,tsx}`],
      rules: { 'no-restricted-imports': webImports(...patternsFor('../../')) },
    },
  ];
}
function webImports(...extra) {
  return ['error', { patterns: [WEB_BASE, ...extra] }];
}

// ---- restricted browser APIs (ADR 0003·0009; ADR 0011) ----
const STORE = 'Device storage goes through web/src/storage/ only (ADR 0009).';
const STORAGE_GLOBALS = [
  { name: 'fetch', message: 'Call the API through web/src/api/ only (ADR 0003).' },
  { name: 'localStorage', message: STORE },
  { name: 'sessionStorage', message: STORE },
  { name: 'indexedDB', message: STORE },
];
const STORAGE_PROPERTIES = [
  { object: 'window', property: 'fetch', message: 'Call the API through web/src/api/ only (ADR 0003).' },
  { object: 'window', property: 'localStorage', message: STORE },
  { object: 'globalThis', property: 'localStorage', message: STORE },
  { object: 'window', property: 'sessionStorage', message: STORE },
  { object: 'window', property: 'indexedDB', message: STORE },
];
const NO_RECOGNITION = "Speech recognition sends a child's voice to a server: never used (ADR 0011, 보안 정책).";
const SPEECH_RECOGNITION_GLOBALS = [
  { name: 'SpeechRecognition', message: NO_RECOGNITION },
  { name: 'webkitSpeechRecognition', message: NO_RECOGNITION },
];
const SPEECH_RECOGNITION_PROPERTIES = ['window', 'globalThis', 'self'].flatMap((object) => [
  { object, property: 'SpeechRecognition', message: NO_RECOGNITION },
  { object, property: 'webkitSpeechRecognition', message: NO_RECOGNITION },
]);
const MIC = 'The microphone is opened only by web/src/lib/recorder.ts (ADR 0011 8절, 보안 정책).';
const NO_DEVICES = [
  { property: 'enumerateDevices', message: 'Device lists are never read (ADR 0011 1절).' },
  { property: 'getDisplayMedia', message: 'Screen capture is never used (보안 정책).' },
];
const MEDIA_GLOBALS = [{ name: 'MediaRecorder', message: MIC }];
const MEDIA_PROPERTIES = [
  { property: 'getUserMedia', message: MIC },
  { object: 'window', property: 'MediaRecorder', message: MIC },
  { object: 'globalThis', property: 'MediaRecorder', message: MIC },
];
const LEAK = 'A recording stays in memory: no network, storage, file reading, download or share (보안 정책).';
const NO_LEAK_GLOBALS = ['caches', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'FileReader', 'Storage'].map((name) => ({
  name,
  message: LEAK,
}));
const NO_LEAK_PROPERTIES = [
  ...['sendBeacon', 'share', 'canShare', 'download', 'caches', 'serviceWorker'].map((property) => ({ property, message: LEAK })),
  ...NO_DEVICES,
];
const VOICE_FILES = ['web/src/lib/recorder.ts', 'web/src/sound/useVoicePractice.ts'];

/** lib/: pure TS. No React, no animation library, no other app folder except the data schema files (types). */
const LIB_PATTERNS = (up) => [
    REACT,
    FRAMER,
    appFolders(up, 'components', 'hooks', 'screens', 'sound', 'billing', 'api', 'storage', 'test', 'styles', 'assets'),
    {
      group: [`${up}data/*`, `!${up}data/companion`, `!${up}data/schema`, `!${up}data/talkSchema`, `!${up}data/stickerSchema`, `!${up}data/decorSchema`, `!${up}data/dictationSchema`, `!${up}data/seasonSchema`, `!${up}data/courseSchema`],
      message:
        'lib/ may only import data/schema.ts, data/talkSchema.ts, data/stickerSchema.ts, data/decorSchema.ts, data/dictationSchema.ts and data/seasonSchema.ts and data/courseSchema.ts and data/companion/companionSchema.ts (types and constants, ADR 0008·0010, ADR 0009 T16, ADR 0014, ADR 0016, ADR 0017, ADR 0021, ADR 0023).',
    },
    {
      group: [`${up}data/companion/*`, `!${up}data/companion/companionSchema`],
      message: 'lib/ may import only data/companion/companionSchema.ts from data/companion (ADR 0023: the loaders stay behind the age gate in screens).',
    },
    { group: [`${up}App`, `${up}dev/*`, `${up}main`], message: 'lib/ must not import app entry points or dev-only code.' },
];

// ---- handwriting (ADR 0018 4절, 보안 정책): strokes stay in memory; no image export, no logs, no JSON, no leaking imports ----
const INK = "A child's handwriting stays in screen memory: no image export, storage, sending or logging (ADR 0018 4절).";
const CANVAS_EXPORT_GLOBALS = ['createImageBitmap', 'OffscreenCanvas', 'ImageCapture'].map((name) => ({ name, message: INK }));
const CANVAS_EXPORT_PROPERTIES = [
  ...['toDataURL', 'toBlob', 'getImageData', 'convertToBlob', 'transferToImageBitmap', 'captureStream'].map((property) => ({ property, message: INK })),
  ...['window', 'globalThis', 'self'].flatMap((object) =>
    ['createImageBitmap', 'OffscreenCanvas', 'ImageCapture'].map((property) => ({ object, property, message: INK })),
  ),
];
const INK_FILES = ['web/src/lib/ink/**/*.{ts,tsx}', 'web/src/components/notebook/**/*.{ts,tsx}', 'web/src/screens/**/Dictation*.{ts,tsx}'];
/** storage/, api/, billing/, sound/ and hooks/ never import the handwriting modules (ADR 0018 1절). */
const NO_INK_IMPORTS = (up) => ({
  group: [`${up}lib/ink`, `${up}lib/ink/*`, `${up}components/notebook`, `${up}components/notebook/*`],
  message: 'Handwriting modules are imported only by the dictation screen (ADR 0018 1·4절).',
});

export default tseslint.config(
  { ignores: [
      'dist',
      'dist-open',
      'dist-e2e',
      'dist-*',
      'test-results-*',
      'node_modules',
      'playwright-report',
      'test-results',
      '.wrangler',
      '.claude',
      'worker/worker-configuration.d.ts',
    ] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser },
      parserOptions: {
        project: [
          './web/tsconfig.test.json',
          './web/tsconfig.node.json',
          './worker/tsconfig.json',
          './shared/tsconfig.json',
          './tsconfig.node.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['web/vite.config.ts', 'web/playwright*.config.ts', 'web/e2e/**/*.ts', 'vitest.config.ts', 'worker/vitest.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Worker runtime globals come from worker/worker-configuration.d.ts (wrangler types), not the browser.
    files: ['worker/**/*.ts', 'shared/**/*.ts'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    // shared/ is imported by both sides: types and constants only, no runtime dependencies (ADR 0007).
    files: ['shared/**/*.ts'],
    ignores: ['shared/**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['*'] }] },
  },
  {
    // web/ and worker/ never import each other (web -> shared <- worker).
    files: ['worker/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/web/**'] }] },
  },
  // web/src module boundaries (ADR 0003, docs/architecture.md 3장). In flat config a later block replaces
  // the rule options of an earlier one, so every block repeats the base web rule via webImports().
  { files: ['web/**/*.{ts,tsx}'], rules: { 'no-restricted-imports': webImports() } },
  // lib/: pure TS. No React, no animation library, no other app folder except data/schema.ts (types).
  ...layer('lib', LIB_PATTERNS),
  {
    // lib/ink/: the handwriting model stays apart from the games (ADR 0018 1절).
    files: ['web/src/lib/ink/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': webImports(...LIB_PATTERNS('../../'), { group: ['../game', '../game/*'], message: 'lib/ink never imports lib/game (ADR 0018 1절).' }),
    },
  },
  {
    // data/schema.ts and data/validate.ts: pure (validate runs in Vitest/Node, schema is imported by lib/).
    files: [
      'web/src/data/schema.ts',
      'web/src/data/validate.ts',
      'web/src/data/validate.test.ts',
      'web/src/data/talkSchema.ts',
      'web/src/data/validateTalk.ts',
      'web/src/data/validateTalk.test.ts',
      'web/src/data/dictationSchema.ts',
      'web/src/data/validateDictation.ts',
      'web/src/data/validateDictation.test.ts',
    ],
    rules: {
      'no-restricted-imports': webImports(
        REACT,
        FRAMER,
        appFolders('../', 'components', 'hooks', 'screens', 'sound', 'billing', 'api', 'storage'),
        { group: ['./source', './talkSource', './dictationSource'], message: 'source.ts / talkSource.ts / dictationSource.ts are Vite-only; schema/validate stay pure.' },
      ),
    },
  },
  // hooks/: React hooks over lib/. No UI, no animation, no data access layers.
  ...layer('hooks', (up) => [FRAMER, appFolders(up, 'components', 'screens', 'billing', 'api', 'storage'), NO_INK_IMPORTS(up)]),
  // components/: data comes in via props, never from api/, storage/ or billing/.
  ...layer('components', (up) => [appFolders(up, 'screens', 'api', 'storage', 'billing')]),
  // billing/: no React. api/ and storage/: plain TS adapters, no React.
  ...['billing', 'api', 'storage'].flatMap((dir) =>
    layer(dir, (up) => [
      REACT,
      FRAMER,
      appFolders(up, 'components', 'hooks', 'screens'),
      { group: [`${up}lib/recorder`, `${up}sound/*`], message: 'storage/, api/ and billing/ never touch the recorder (ADR 0011 8절).' },
      NO_INK_IMPORTS(up),
    ]),
  ),
  {
    // Outside billing/, only the public interface billing/index.ts may be imported.
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/billing/**', 'web/src/lib/**', 'web/src/data/schema.ts', 'web/src/data/talkSchema.ts', 'web/src/data/validate*.ts',
      'web/src/hooks/**', 'web/src/components/**', 'web/src/api/**', 'web/src/storage/**'],
    rules: { 'no-restricted-imports': webImports(BILLING_INTERNALS) },
  },
  // sound/: the billing rule above plus no handwriting modules (ADR 0018 1절).
  ...layer('sound', (up) => [BILLING_INTERNALS, NO_INK_IMPORTS(up)]),
  {
    // fetch('/api/...') only in api/; localStorage only in storage/ (existing exception: lib/mute.ts).
    // Speech recognition is banned everywhere; the microphone only through lib/recorder.ts (보안 정책, ADR 0011).
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/api/**', 'web/src/storage/**', 'web/src/lib/mute.ts', 'web/src/**/*.test.{ts,tsx}', ...VOICE_FILES],
    rules: {
      'no-restricted-globals': ['error', ...STORAGE_GLOBALS, ...SPEECH_RECOGNITION_GLOBALS, ...MEDIA_GLOBALS, ...CANVAS_EXPORT_GLOBALS],
      'no-restricted-properties': [
        'error',
        ...STORAGE_PROPERTIES,
        ...SPEECH_RECOGNITION_PROPERTIES,
        ...MEDIA_PROPERTIES,
        ...NO_DEVICES,
        ...CANVAS_EXPORT_PROPERTIES,
      ],
    },
  },
  {
    // The rest of web/ (the exceptions above, tests, E2E, configs): still no speech recognition, no exceptions.
    files: [
      'web/src/api/**/*.{ts,tsx}',
      'web/src/storage/**/*.{ts,tsx}',
      'web/src/lib/mute.ts',
      'web/src/**/*.test.{ts,tsx}',
      'web/e2e/**/*.ts',
      'web/*.ts',
    ],
    rules: {
      'no-restricted-globals': ['error', ...SPEECH_RECOGNITION_GLOBALS, ...CANVAS_EXPORT_GLOBALS],
      'no-restricted-properties': ['error', ...SPEECH_RECOGNITION_PROPERTIES, ...CANVAS_EXPORT_PROPERTIES],
    },
  },
  {
    // lib/recorder.ts and sound/useVoicePractice.ts: memory only, nothing leaves the device (보안 정책).
    files: VOICE_FILES,
    rules: {
      'no-console': 'error',
      'no-restricted-globals': ['error', ...STORAGE_GLOBALS, ...SPEECH_RECOGNITION_GLOBALS, ...NO_LEAK_GLOBALS, ...CANVAS_EXPORT_GLOBALS],
      'no-restricted-properties': [
        'error',
        ...STORAGE_PROPERTIES,
        ...SPEECH_RECOGNITION_PROPERTIES,
        ...NO_LEAK_PROPERTIES,
        ...CANVAS_EXPORT_PROPERTIES,
      ],
    },
  },
  {
    // Only the recorder adapter may open the microphone or build a MediaRecorder.
    files: ['web/src/sound/useVoicePractice.ts'],
    rules: {
      'no-restricted-globals': ['error', ...STORAGE_GLOBALS, ...SPEECH_RECOGNITION_GLOBALS, ...NO_LEAK_GLOBALS, ...MEDIA_GLOBALS, ...CANVAS_EXPORT_GLOBALS],
      'no-restricted-properties': [
        'error',
        ...STORAGE_PROPERTIES,
        ...SPEECH_RECOGNITION_PROPERTIES,
        ...NO_LEAK_PROPERTIES,
        ...MEDIA_PROPERTIES,
        ...CANVAS_EXPORT_PROPERTIES,
      ],
    },
  },
  {
    // Handwriting files (ADR 0018 4절): on top of the web rules, no console and no JSON (a stroke can never become text).
    files: INK_FILES,
    rules: {
      'no-console': 'error',
      'no-restricted-globals': [
        'error',
        ...STORAGE_GLOBALS,
        ...SPEECH_RECOGNITION_GLOBALS,
        ...MEDIA_GLOBALS,
        ...CANVAS_EXPORT_GLOBALS,
        { name: 'JSON', message: INK },
      ],
      'no-restricted-properties': [
        'error',
        ...STORAGE_PROPERTIES,
        ...SPEECH_RECOGNITION_PROPERTIES,
        ...MEDIA_PROPERTIES,
        ...NO_DEVICES,
        ...CANVAS_EXPORT_PROPERTIES,
        ...['window', 'globalThis', 'self'].map((object) => ({ object, property: 'JSON', message: INK })),
      ],
    },
  },
  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
  },
);
