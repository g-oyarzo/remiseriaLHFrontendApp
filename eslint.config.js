// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'coverage/*'],
  },
  {
    rules: {
      // Sin logs en producción: pueden filtrar tokens, coordenadas o datos de pago.
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    // En las pruebas, jest.mock() requiere require() dentro de la fábrica.
    files: ['src/__tests__/**', 'src/test-utils/**', 'jest.setup.ts'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'react-hooks/globals': 'off',
    },
  },
]);
