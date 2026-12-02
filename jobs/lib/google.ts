import { OAuth2Client } from 'google-auth-library';
import { requireEnv } from './supabaseAdmin';

/** Chỉ quyền trên file do chính app tạo; không đọc được phần còn lại của Drive. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export type DriveFile = { id: string; name: string };

export interface DriveApi {
  createFolder(name: string): Promise<string>;
  listFiles(folderId: string): Promise<DriveFile[]>;
  uploadFile(folderId: string, name: string, bytes: Uint8Array, mimeType: string): Promise<string>;
  deleteFile(id: string): Promise<void>;
}

export type SheetValues = (string | number)[][];

export interface SheetsApi {
  createSpreadsheet(title: string, tabs: string[]): Promise<string>;
  /** Tạo tab nếu thiếu, xoá nội dung cũ rồi ghi `values` (RAW, không diễn giải công thức). */
  writeTab(spreadsheetId: string, tab: string, values: SheetValues): Promise<void>;
}

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const CHUNK_ROWS = 5000;

export function createOAuthClient(env: NodeJS.ProcessEnv): OAuth2Client {
  requireEnv(env, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN']);
  const client = new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  });
  client.setCredentials({ refresh_token: env.GOOGLE_REFRESH_TOKEN });
  return client;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Gọi REST của Google bằng access token; lỗi chỉ mang trạng thái + thông điệp, không mang nội dung dữ liệu. */
function authedFetch(auth: OAuth2Client, doFetch: Fetch = fetch) {
  return async (url: string, init: RequestInit = {}): Promise<Response> => {
    const { token } = await auth.getAccessToken();
    if (!token) throw new Error('Không lấy được access token Google');
    const res = await doFetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      let msg = '';
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        msg = body.error?.message ?? '';
      } catch {
        /* thân phản hồi không phải JSON */
      }
      throw new Error(`Google API ${res.status} ${init.method ?? 'GET'} ${new URL(url).pathname}: ${msg}`.trim());
    }
    return res;
  };
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** File tạo ra mặc định ở chế độ riêng tư; tuyệt đối không thêm quyền chia sẻ nào. */
export function createDrive(auth: OAuth2Client, doFetch?: Fetch): DriveApi {
  const call = authedFetch(auth, doFetch);
  return {
    async createFolder(name) {
      const res = await call(`${FILES}?fields=id`, {
        method: 'POST',
        ...json({ name, mimeType: 'application/vnd.google-apps.folder' }),
      });
      return ((await res.json()) as { id: string }).id;
    },
    async listFiles(folderId) {
      const out: DriveFile[] = [];
      let pageToken: string | undefined;
      do {
        const q = new URLSearchParams({
          q: `'${folderId}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id, name)',
          pageSize: '1000',
        });
        if (pageToken) q.set('pageToken', pageToken);
        const res = await call(`${FILES}?${q}`);
        const body = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
        out.push(...(body.files ?? []));
        pageToken = body.nextPageToken;
      } while (pageToken);
      return out;
    },
    async uploadFile(folderId, name, bytes, mimeType) {
      const boundary = 'pfs-' + Math.random().toString(36).slice(2);
      const meta = JSON.stringify({ name, parents: [folderId] });
      const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
      const tail = `\r\n--${boundary}--`;
      const body = Buffer.concat([Buffer.from(head), Buffer.from(bytes), Buffer.from(tail)]);
      const res = await call(`${UPLOAD}?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      return ((await res.json()) as { id: string }).id;
    },
    async deleteFile(id) {
      await call(`${FILES}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
  };
}

export function createSheets(auth: OAuth2Client, doFetch?: Fetch): SheetsApi {
  const call = authedFetch(auth, doFetch);
  const quote = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

  async function tabs(id: string): Promise<Map<string, number>> {
    const res = await call(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
    const body = (await res.json()) as { sheets?: { properties: { sheetId: number; title: string } }[] };
    return new Map((body.sheets ?? []).map((s) => [s.properties.title, s.properties.sheetId]));
  }

  return {
    async createSpreadsheet(title, tabNames) {
      const res = await call(`${SHEETS}?fields=spreadsheetId`, {
        method: 'POST',
        ...json({ properties: { title }, sheets: tabNames.map((t) => ({ properties: { title: t } })) }),
      });
      return ((await res.json()) as { spreadsheetId: string }).spreadsheetId;
    },
    async writeTab(id, tab, values) {
      const rows = Math.max(values.length, 1);
      const cols = Math.max(...values.map((r) => r.length), 1);
      const grid = { rowCount: rows, columnCount: cols };
      const existing = (await tabs(id)).get(tab);
      const requests =
        existing === undefined
          ? [{ addSheet: { properties: { title: tab, gridProperties: grid } } }]
          : [
              {
                updateSheetProperties: {
                  properties: { sheetId: existing, gridProperties: grid },
                  fields: 'gridProperties(rowCount,columnCount)',
                },
              },
            ];
      await call(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', ...json({ requests }) });
      await call(`${SHEETS}/${id}/values/${encodeURIComponent(quote(tab))}:clear`, { method: 'POST', ...json({}) });
      for (let i = 0; i < values.length; i += CHUNK_ROWS) {
        const range = `${quote(tab)}!A${i + 1}`;
        await call(`${SHEETS}/${id}/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
          method: 'PUT',
          ...json({ values: values.slice(i, i + CHUNK_ROWS) }),
        });
      }
    },
  };
}
