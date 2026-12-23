import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import JavaScriptObfuscator from 'javascript-obfuscator';

const root = path.dirname(fileURLToPath(import.meta.url));
const sharedRoot = path.resolve(root, 'shared');

/** Obfuscates built web chunks in place; set MGT_SKIP_OBFUSCATE=1 to debug. */
function obfuscateBuiltAssets(): Plugin {
  let outDir = '';
  return {
    name: 'mgt-obfuscate-assets',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (process.env.MGT_SKIP_OBFUSCATE === '1') return;
      const assetsDir = path.join(outDir, 'assets');
      if (!fs.existsSync(assetsDir)) return;
      for (const name of fs.readdirSync(assetsDir)) {
        if (!name.endsWith('.js')) continue;
        const file = path.join(assetsDir, name);
        const code = fs.readFileSync(file, 'utf8');
        const result = JavaScriptObfuscator.obfuscate(code, {
          compact: true,
          controlFlowFlattening: false,
          deadCodeInjection: false,
          debugProtection: false,
          disableConsoleOutput: false,
          identifierNamesGenerator: 'hexadecimal',
          ignoreImports: true,
          numbersToExpressions: false,
          renameGlobals: false,
          renameProperties: false,
          selfDefending: false,
          simplify: true,
          splitStrings: false,
          stringArray: true,
          stringArrayCallsTransform: false,
          stringArrayChunks: false,
          stringArrayEncoding: ['base64'],
          stringArrayIndexShift: true,
          stringArrayRotate: true,
          stringArrayShuffle: true,
          stringArrayThreshold: 0.7,
          stringArrayWrappersChainedCalls: true,
          stringArrayWrappersCount: 2,
          stringArrayWrappersParametersMaxCount: 4,
          stringArrayWrappersType: 'variable',
          transformObjectKeys: false,
          unicodeEscapeSequence: false,
          sourceMap: false,
          target: 'browser',
        });
        fs.writeFileSync(file, result.getObfuscatedCode(), 'utf8');
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), obfuscateBuiltAssets()],
  root,
  publicDir: path.resolve(sharedRoot, 'public'),
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^@\//, replacement: `${sharedRoot}/` },
      { find: 'next/link', replacement: path.resolve(root, 'src/next-link.tsx') },
      { find: 'next/navigation', replacement: path.resolve(root, 'src/next-navigation.ts') },
    ],
  },
  build: {
    outDir: path.resolve(root, 'www'),
    emptyOutDir: true,
    target: 'es2020',
  },
});
