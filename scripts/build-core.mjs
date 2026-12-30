// Junta src/core num arquivo só pra API (ver src/core/server.ts). Rode depois de mexer nas
// regras; um teste acusa se o arquivo gerado ficou pra trás.
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
export const OUT = 'api/_lib/core.generated.js';

export async function bundleCore() {
  const r = await build({
    absWorkingDir: root, entryPoints: ['src/core/server.ts'], bundle: true, write: false, charset: 'utf8',
    format: 'esm', platform: 'neutral', target: 'es2022', tsconfig: 'tsconfig.app.json', logLevel: 'silent',
    banner: { js: '// GERADO por `npm run build:core` a partir de src/core/server.ts. Não edite aqui.' },
  });
  return r.outputFiles[0].text;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await writeFile(new URL(`../${OUT}`, import.meta.url), await bundleCore());
  console.log(`${OUT} atualizado`);
}
