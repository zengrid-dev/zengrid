/* eslint-disable */
export default {
  displayName: 'angular',
  preset: '../../jest.preset.js',
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  transform: {
    '^.+\\.[tj]s$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.spec.json',
      },
    ],
    '^.+\\.mjs$': '<rootDir>/jest-mjs-transformer.cjs',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!.*(@angular|@preact/signals-core|rxjs)/)',
  ],
  moduleNameMapper: {
    '^@angular/core/testing$': '<rootDir>/../../node_modules/@angular/core/fesm2022/testing.mjs',
    '^@angular/core$': '<rootDir>/../../node_modules/@angular/core/fesm2022/core.mjs',
    '^@angular/common$': '<rootDir>/../../node_modules/@angular/common/fesm2022/common.mjs',
    '^@angular/forms$': '<rootDir>/../../node_modules/@angular/forms/fesm2022/forms.mjs',
    '^@angular/platform-browser/testing$': '<rootDir>/../../node_modules/@angular/platform-browser/fesm2022/testing.mjs',
    '^@angular/platform-browser$': '<rootDir>/../../node_modules/@angular/platform-browser/fesm2022/platform-browser.mjs',
    '^@zengrid/core$': '<rootDir>/../core/src/index.ts',
    '^@zengrid/shared$': '<rootDir>/../shared/src/index.ts',
    '^@zengrid/engine$': '<rootDir>/../engine/src/index.ts',
  },
  moduleFileExtensions: ['ts', 'js', 'mjs', 'html'],
};
