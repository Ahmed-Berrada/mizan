module.exports = {
  preset: 'jest-expo',
  // The first screen of a file can take several seconds to load on a slow CI machine.
  testTimeout: 20_000,
  setupFiles: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/pipeline/'],
};
