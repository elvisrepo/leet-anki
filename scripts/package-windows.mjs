import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, cp, mkdir, readdir, readFile, rm, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build as bundle } from 'esbuild';
import { build, Platform, Arch } from 'electron-builder';

const require = createRequire(import.meta.url);
const execute = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const base = path.resolve('.windows-build');
const distDir = path.join(base, 'next');
const app = path.join(base, 'app');
const workspace = path.join(base, 'workspace');
const postgres = path.join(base, 'postgresql');
const node = path.join(base, 'node');
const archiveName = 'postgresql-16.16-2-windows-x64-binaries.zip';
const archive = path.join(base, archiveName);
const archiveSha256 = 'add1de261b150e6923266abee293f05050795e73f5356158aee4221a2170c073';
const version = process.env.LEETANKI_WINDOWS_PREVIEW_VERSION || pkg.version;
const feed = process.env.LEETANKI_WINDOWS_UPDATE_URL?.trim();
const publisher = process.env.LEETANKI_WINDOWS_PUBLISHER?.trim();
const output = path.join(base, 'installers', version);

function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited with code ${code}.`)));
  });
}

async function validArchive(file) {
  const hash = createHash('sha256');
  try { for await (const chunk of createReadStream(file)) hash.update(chunk); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  return hash.digest('hex') === archiveSha256;
}

async function stagePostgres() {
  if (!await validArchive(archive)) {
    const response = await fetch(`https://get.enterprisedb.com/postgresql/${archiveName}`, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok || !response.body) throw new Error(`PostgreSQL download failed (${response.status}).`);
    const temp = `${archive}.download`;
    try {
      await pipeline(response.body, createWriteStream(temp));
      if (!await validArchive(temp)) throw new Error('PostgreSQL download did not match its pinned SHA-256.');
      await rename(temp, archive);
    } finally { await rm(temp, { force: true }); }
  }
  const extracted = path.join(base, 'extract');
  await mkdir(extracted, { recursive: true });
  try {
    await run('tar.exe', ['-xf', archive, '-C', extracted, 'pgsql/bin', 'pgsql/lib', 'pgsql/share', 'pgsql/server_license.txt', 'pgsql/commandlinetools_3rd_party_licenses.txt']);
    const source = path.join(extracted, 'pgsql');
    const tools = new Set(['initdb.exe', 'postgres.exe', 'pg_ctl.exe', 'pg_dump.exe', 'pg_restore.exe']);
    await cp(source, postgres, { recursive: true, filter: file => {
      if (path.dirname(file) === path.join(source, 'bin')) {
        const name = path.basename(file);
        return tools.has(name) || (name.endsWith('.dll') && !/^(?:wx|testplug)/.test(name));
      }
      return !file.endsWith('.lib');
    } });
  } finally { await rm(extracted, { recursive: true, force: true }); }

  let crt = process.env.LEETANKI_WINDOWS_CRT_DIR && path.resolve(process.env.LEETANKI_WINDOWS_CRT_DIR);
  if (!crt) {
    const vswhere = path.join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
    const { stdout } = await execute(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-find', 'VC\\Redist\\MSVC\\**\\x64\\Microsoft.VC143.CRT\\vcruntime140.dll']);
    const found = stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
    if (!found) throw new Error('Install Visual Studio C++ build tools or set LEETANKI_WINDOWS_CRT_DIR.');
    crt = path.dirname(found);
  }
  await access(path.join(crt, 'vcruntime140.dll'));
  await cp(crt, path.join(postgres, 'bin'), { recursive: true, filter: file => file === crt || file.endsWith('.dll') });
}

async function stageWorkspace() {
  const env = { ...process.env, DATABASE_URL: 'postgres://build:build@127.0.0.1:1/build', LEETANKI_WINDOWS_BUILD: '1' };
  for (const name of ['LEETANKI_DESKTOP_BUILD', 'CSC_LINK', 'CSC_KEY_PASSWORD', 'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD']) delete env[name];
  for (const script of ['prepare-python-language', 'prepare-pdf-reader', 'prepare-excalidraw']) await run(process.execPath, [`scripts/${script}.mjs`], env);
  await writeFile(path.join(base, 'tsconfig.json'), JSON.stringify({
    extends: '../tsconfig.json', include: ['../next-env.d.ts', '../**/*.ts', '../**/*.tsx', '../**/*.mts'],
    exclude: ['../node_modules', '../.next', '../.desktop-builds', '../.windows-build'],
  }));
  await run(process.execPath, [require.resolve('next/dist/bin/next'), 'build', '--webpack'], env);
  const standalone = path.join(distDir, 'standalone');
  await access(path.join(standalone, 'server.js'));
  await access(path.join(standalone, 'node_modules', 'next', 'package.json'));
  // Hoisted dependencies avoid non-relocatable NTFS junctions in the traced server.
  const entries = await readdir(standalone, { recursive: true, withFileTypes: true });
  if (entries.some(entry => entry.isSymbolicLink())) throw new Error('The standalone server contains links. Reinstall build dependencies with pnpm install --node-linker=hoisted.');
  await cp(standalone, workspace, { recursive: true, filter: file => !path.basename(file).startsWith('.env') });
  await cp(path.join(distDir, 'static'), path.join(workspace, path.relative(root, distDir), 'static'), { recursive: true });
  for (const directory of ['public', 'docs/user-guide', 'seed', 'drizzle']) await cp(directory, path.join(workspace, directory), { recursive: true });
  await cp('scripts/anki-package.py', path.join(workspace, 'scripts', 'anki-package.py'));
  await bundle({
    entryPoints: Object.fromEntries(['ai-insights-worker', 'daily-journal-worker', 'windows-migrate'].map(name => [name, `scripts/${name}.ts`]).concat([['seed', 'seed/seed.ts']])),
    outdir: workspace, outExtension: { '.js': '.cjs' }, platform: 'node', target: 'node24', format: 'cjs', bundle: true,
  });
}

async function stageApp() {
  await cp('desktop', path.join(app, 'desktop'), { recursive: true });
  await mkdir(path.join(app, 'lib'));
  for (const name of ['capture-selection', 'selection-code', 'study-selection', 'project-file-path']) await cp(`lib/${name}.mjs`, path.join(app, 'lib', `${name}.mjs`));
  await writeFile(path.join(app, 'package.json'), JSON.stringify({
    name: pkg.name, version, description: 'Local study workspace for coding practice and spaced recall',
    author: 'LeetAnki', main: 'desktop/main.mjs', private: true,
  }));
  await writeFile(path.join(app, 'windows-release.json'), JSON.stringify({ updates: Boolean(feed) }));
  if (feed) await bundle({
    entryPoints: [require.resolve('electron-updater')], outfile: path.join(app, 'desktop', 'windows-update-engine.cjs'),
    platform: 'node', target: 'node24', format: 'cjs', bundle: true, external: ['electron'],
  });
}

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build the installer on Windows x64 with Node 24 and Visual Studio C++ build tools.');
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Windows releases require a stable major.minor.patch version.');
if (feed) {
  const parsed = new URL(feed);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Use an HTTPS update directory URL without credentials, query or fragment.');
  }
  if (!publisher || !(process.env.WIN_CSC_LINK || process.env.CSC_LINK) || process.env.LEETANKI_WINDOWS_PREVIEW_VERSION) {
    throw new Error('An update-enabled build requires a publisher, Windows code-signing certificate, and the version in package.json.');
  }
}
await mkdir(base, { recursive: true });
for (const dir of [app, workspace, postgres, node, output]) await rm(dir, { recursive: true, force: true });
await cp(process.execPath, path.join(node, 'node.exe'));
await cp(path.join(path.dirname(process.execPath), 'LICENSE'), path.join(node, 'LICENSE'));
await stageApp();
await Promise.all([stageWorkspace(), stagePostgres()]);
await build({
  targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64), publish: 'never', projectDir: app,
  config: {
    appId: 'com.leetanki.desktop', productName: 'LeetAnki', electronVersion: pkg.devDependencies.electron,
    directories: { app, output }, npmRebuild: false, asar: true,
    electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false },
    artifactName: 'LeetAnki-Setup-${version}-${arch}.${ext}',
    compression: feed ? 'normal' : 'store',
    extraResources: [{ from: postgres, to: 'postgresql' }, { from: node, to: 'node' }],
    // electron-builder's file collector filters nested node_modules. The
    // standalone server needs its own complete, traced dependency tree.
    afterPack: async ({ appOutDir }) => {
      const destination = path.join(appOutDir, 'resources', 'workspace');
      await cp(workspace, destination, { recursive: true });
      await access(path.join(destination, 'node_modules', 'next', 'package.json'));
    },
    win: {
      icon: path.join(root, 'desktop', 'assets', 'leetanki.png'),
      verifyUpdateCodeSignature: true,
      ...(feed ? { signtoolOptions: { publisherName: [publisher] } } : {}),
    },
    nsis: { oneClick: true, perMachine: false, shortcutName: 'LeetAnki', deleteAppDataOnUninstall: false,
      differentialPackage: Boolean(feed), useZip: !feed },
    forceCodeSigning: Boolean(feed),
    publish: feed ? { provider: 'generic', url: feed.endsWith('/') ? feed : `${feed}/` } : null,
  },
});
if (feed) {
  const installer = path.join(output, `LeetAnki-Setup-${version}-x64.exe`);
  const env = { ...process.env, LEETANKI_SIGNED_INSTALLER: installer, LEETANKI_SIGNED_APP: path.join(output, 'win-unpacked', 'LeetAnki.exe') };
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'foreach ($file in @($env:LEETANKI_SIGNED_INSTALLER, $env:LEETANKI_SIGNED_APP)) { $sig = Get-AuthenticodeSignature -LiteralPath $file; if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -ne $env:LEETANKI_WINDOWS_PUBLISHER.Trim()) { throw "Invalid Windows signature or unexpected publisher: $file" } }',
  ], env);
  await access(path.join(output, 'latest.yml'));
  const updaterRequire = createRequire(require.resolve('electron-updater'));
  const { load } = updaterRequire('js-yaml');
  const config = load(await readFile(path.join(output, 'win-unpacked', 'resources', 'app-update.yml'), 'utf8'));
  if (!Array.isArray(config.publisherName) || !config.publisherName.includes(publisher)) {
    throw new Error('The desktop update configuration did not pin the signing publisher.');
  }
}
console.log(`Windows installer output: ${output}`);
