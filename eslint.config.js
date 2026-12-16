import js from '@eslint/js'
import tseslint from 'typescript-eslint'
export default [
  { ignores: ['dist/**', 'dist-persistent/**', '.wrangler/**','test-results/**','playwright-report/**'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.ts','**/*.tsx'], rules: { ...js.configs.recommended.rules, 'no-undef': 'off', 'no-unused-vars': 'off' } }
]
