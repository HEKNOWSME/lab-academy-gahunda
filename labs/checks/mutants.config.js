/** Plain object, so this folder needs no packages of its own. Gives the tests the version of weekly.ts in MUTANT. */
export default {
  plugins: [{ name: 'mutant', enforce: 'pre', transform: (_, id) => (/[\\/]weekly\.ts$/.test(id.split('?')[0]) ? { code: process.env.MUTANT, map: null } : undefined) }],
  // Without this, Vitest would remember the healthy weekly.ts and give that to every test run.
  test: { bail: 1, fsModuleCache: false },
};
