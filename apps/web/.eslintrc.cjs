module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint','react-refresh'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended'
  ],
  env: { browser: true, es2021: true, node: true },
  rules: {
    'react-refresh/only-export-components': 'warn'
  },
  ignorePatterns: ['dist','build','node_modules']
};