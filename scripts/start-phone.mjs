/**
 * L3 — GEB
 * Input: ローカル環境設定、PC の LAN アドレス、任意の --clear。
 * Output: iPhone・Android の Expo Go 向け QR と、到達可能な ENISHI API。
 * Pos: [L2](../client/L2.md) 実機でのローカル起動入口。
 * Effects/Dependencies: LAN 用の子プロセス環境を設定し、必要な API と Metro を起動・終了する。設定ファイルや認証情報は書き換えない。
 */
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { isIP } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
config({ path: [path.join(root, '.env.local'), path.join(root, '.env')], quiet: true });
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--clear')) throw new Error('使い方: npm run phone [-- --clear]');
const interfaces = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
  (addresses ?? []).filter(item => item.family === 'IPv4' && !item.internal).map(item => ({ name, address: item.address })));
const preferred = interfaces.filter(item => !/virtual|vEthernet|WSL|docker|vmware|loopback|vpn|tailscale|zerotier/i.test(item.name));
const host = process.env.ENISHI_DEV_HOST || process.env.REACT_NATIVE_PACKAGER_HOSTNAME || (preferred[0] ?? interfaces[0])?.address;
if (!host || isIP(host) !== 4 || host.startsWith('127.') || host === '0.0.0.0') {
  throw new Error('PC を Wi-Fi に接続してください。必要なら ENISHI_DEV_HOST に PC の LAN IPv4 アドレスを指定できます。');
}
const apiPort = Number(process.env.PORT || 4000);
const metroPort = Number(process.env.ENISHI_METRO_PORT || 8081);
for (const port of [apiPort, metroPort]) if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ポート番号が無効です。');
if (apiPort === metroPort) throw new Error('API と Metro には別のポート番号を指定してください。');
const configuredApi = process.env.EXPO_PUBLIC_API_URL?.trim();
const configuredHost = configuredApi ? new URL(configuredApi).hostname : '';
const useLocalApi = !configuredApi || ['localhost', '127.0.0.1', '::1', '[::1]'].includes(configuredHost);
const apiUrl = useLocalApi ? `http://${host}:${apiPort}` : configuredApi;
const env = { ...process.env, EXPO_PUBLIC_API_URL: apiUrl, REACT_NATIVE_PACKAGER_HOSTNAME: host };
const children = new Set();
let stopping = false;

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
process.once('exit', stop);
function launch(parameters, childEnv) {
  const child = spawn(process.execPath, parameters, { cwd: root, env: childEnv, stdio: 'inherit' });
  children.add(child);
  child.once('error', error => { console.error(error.message); process.exitCode = 1; stop(); });
  child.once('exit', code => {
    children.delete(child);
    if (!stopping) { process.exitCode = code ?? 1; stop(); }
  });
  return child;
}
async function healthy(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return false;
    const body = await response.json();
    return body.ok === true && ['local', 'supabase'].includes(body.mode);
  } catch { return false; }
}
async function main() {
  if (useLocalApi) {
    const healthUrl = `http://127.0.0.1:${apiPort}/health`;
    if (!await healthy(healthUrl)) {
      launch(['--import', 'tsx', 'server/index.ts'], { ...env, HOST: '0.0.0.0', PORT: String(apiPort) });
      const deadline = Date.now() + 30000;
      while (!stopping && Date.now() < deadline && !await healthy(healthUrl)) await new Promise(resolve => setTimeout(resolve, 400));
      if (stopping || !await healthy(healthUrl)) throw new Error('API の起動に失敗しました。上のエラーを確認してください。');
    }
    if (!await healthy(`${apiUrl}/health`)) {
      throw new Error('API に LAN アドレスで接続できません。既存の API を終了し、このコマンドから起動し直してください。');
    }
  }
  console.log(`\nENISHI / Expo Go\nAPI: ${apiUrl}\nExpo Go: exp://${host}:${metroPort}\n`);
  console.log('iPhone は PC と同じ Wi-Fi に接続し、Expo Go と PC の Expo アカウントをそろえてください。');
  console.log('QR 読み込み後もこのコマンドは起動したままにしてください。終了: Ctrl+C\n');
  launch(['node_modules/expo/bin/cli', 'start', '--go', '--lan', '--port', String(metroPort), ...args], env);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; stop(); });
