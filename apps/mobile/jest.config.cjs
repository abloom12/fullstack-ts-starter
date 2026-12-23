// Compile Better Auth’s ESM client with the same Babel transform as Expo.
function project(expo) {
  const {
    watchPlugins: _watchPlugins,
    maxWorkers: _maxWorkers,
    passWithNoTests: _passWithNoTests,
    ...preset
  } = expo;
  return {
    ...preset,
    // The customization check selects the live suite after starting Fastify.
    testMatch: [...preset.testMatch, '!**/*.integration.test.tsx'],
    transform: { ...expo.transform, '\\.mjs$': expo.transform['\\.[jt]sx?$'] },
    transformIgnorePatterns: expo.transformIgnorePatterns.map((pattern) =>
      pattern.replace('?!(', '?!(@better-|better-auth|nanostores|'),
    ),
  };
}
module.exports = {
  projects: [
    project(require('jest-expo/ios/jest-preset')),
    project(require('jest-expo/android/jest-preset')),
  ],
};
