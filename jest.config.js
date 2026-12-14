/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  setupFiles: ['./jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  moduleNameMapper: {
    // Mirrors tsconfig: assets live outside src/.
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
  },
};
