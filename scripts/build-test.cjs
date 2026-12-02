const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  throw new Error('Expected a three-part release version in extension/manifest.json');
}

const tempRoot = fs.realpathSync(os.tmpdir());
const staging = fs.mkdtempSync(path.join(tempRoot, 'suno-workspace-test-'));
try {
  fs.cpSync(source, staging, { recursive: true });
  manifest.name += ' (Test)';
  manifest.version += '.1';
  fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const cli = path.join(root, 'node_modules', 'web-ext', 'bin', 'web-ext.js');
  const result = spawnSync(process.execPath, [cli, 'build', '--source-dir', staging,
    '--artifacts-dir', path.join(root, 'dist', 'test'),
    '--filename', 'suno_workspace_dialog_test-{version}.zip', '--overwrite-dest'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  const target = fs.realpathSync(staging);
  if (path.dirname(target) !== tempRoot || !path.basename(target).startsWith('suno-workspace-test-')) {
    throw new Error('Unexpected temporary build directory');
  }
  fs.rmSync(target, { recursive: true, force: true });
}
