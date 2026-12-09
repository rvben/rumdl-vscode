const { defineConfig } = require('@vscode/test-cli');

const shared = {
  mocha: {
    ui: 'tdd',
    timeout: 20000
  },
  env: {
    VSCODE_TEST: '1'
  }
};

module.exports = defineConfig([
  {
    ...shared,
    label: 'main',
    files: 'out/test/suite/**/*.test.js',
    workspaceFolder: './src/testFixture'
  },
  {
    // A workspace no rumdl or markdownlint config applies to.
    ...shared,
    label: 'noProjectConfig',
    files: 'out/test/noProjectConfig/**/*.test.js',
    workspaceFolder: './src/testFixtureNoConfig'
  }
]);
