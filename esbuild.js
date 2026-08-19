const esbuild = require('esbuild');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const buildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  format: 'cjs',
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  platform: 'node',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  logLevel: 'info',
  plugins: [
    {
      name: 'watch-log',
      setup(build) {
        let count = 0;
        build.onStart(() => {
          console.log('[watch] build started');
        });
        build.onEnd(result => {
          count++;
          if (result.errors.length > 0) {
            console.error(`Build ${count} failed with ${result.errors.length} errors`);
          } else {
            console.log(`Build ${count} succeeded`);
          }
        });
      }
    }
  ]
};

async function main() {
  if (watch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log('Watching for changes...');
  } else {
    await esbuild.build(buildOptions);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
