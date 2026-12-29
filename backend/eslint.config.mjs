import tseslint from 'typescript-eslint';
export default [
  { ignores: ['src/generated/**', 'dist/**'] },
  ...tseslint.configs.recommended,
];
