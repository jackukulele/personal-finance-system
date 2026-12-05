/**
 * Chạy MỘT LẦN trên máy cá nhân để lấy refresh token Google (OAuth client loại Desktop).
 *   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run job:google-auth
 * Token chỉ được in ra terminal để bạn chép vào GitHub Secrets (GOOGLE_REFRESH_TOKEN);
 * script không ghi token vào bất kỳ file nào.
 */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { OAuth2Client } from 'google-auth-library';
import { DRIVE_SCOPE } from './lib/google';
import { requireEnv } from './lib/supabaseAdmin';

async function main(): Promise<void> {
  requireEnv(process.env, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);
  const state = randomBytes(16).toString('hex');

  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const client = new OAuth2Client({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri,
  });
  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [DRIVE_SCOPE],
    state,
  });
  console.log('Mở đường dẫn sau trong trình duyệt và đồng ý:\n\n' + url + '\n');

  const code = await new Promise<string>((resolve, reject) => {
    server.on('request', (req, res) => {
      const u = new URL(req.url ?? '/', redirectUri);
      const got = u.searchParams.get('code');
      if (u.searchParams.get('state') !== state || !got) {
        res.writeHead(400).end('Yêu cầu không hợp lệ.');
        if (u.pathname === '/' && u.searchParams.has('error')) reject(new Error('Bạn đã từ chối cấp quyền.'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Xong. Quay lại terminal.');
      resolve(got);
    });
  });
  server.close();

  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error('Google không trả refresh token; thu hồi quyền của app rồi chạy lại.');
  if (process.env.TOKEN_TO_CLIPBOARD === '1' && process.platform === 'win32') {
    // Chép thẳng vào clipboard để token không nằm trên màn hình hay lịch sử terminal.
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync('clip', { input: tokens.refresh_token });
    if (r.status === 0) {
      console.log('Đã chép GOOGLE_REFRESH_TOKEN vào clipboard. Dán (Ctrl+V) vào GitHub Secrets ngay.');
      return;
    }
  }
  console.log('GOOGLE_REFRESH_TOKEN (chép vào GitHub Secrets, đừng lưu vào file):\n\n' + tokens.refresh_token + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    () => process.exit(0),
    (e) => {
      console.error(e instanceof Error ? e.message : 'Lỗi không xác định');
      process.exit(1);
    },
  );
}
