// ESLint: confere o código procurando erros comuns (variável não usada, hook do React no lugar errado…).
// Rode com: npm run lint   (o GitHub também roda a cada push, no CI)
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'supabase/functions/**',
      'public/sw.js',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, __VERSAO__: 'readonly' },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // import ou variável sem uso = erro (inclusive componentes, ex.: um <Modal> que não é mais usado).
      // Para deixar de propósito, comece o nome com _ .
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // Telas e componentes não falam direto com o banco: as consultas ficam em src/lib/api/ (ver GUIA-DO-CODIGO).
    files: ['src/App.jsx', 'src/pages/**', 'src/components/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: 'lib/supabase\\.js$',
              importNames: ['supabase', 'buscarTudo'],
              message: 'Coloque a consulta numa função de src/lib/api/ e chame a função aqui.',
            },
          ],
        },
      ],
    },
  },
  { files: ['public/sw.js'], languageOptions: { globals: { ...globals.serviceworker } } },
  {
    files: ['src/testes/**', 'e2e/**', 'scripts/**', '*.config.js'],
    languageOptions: { globals: { ...globals.node } },
  },
]
