import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../dist/', import.meta.url));
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.json': 'application/json',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function requestBody(request, maximum) {
  const chunks = [];
  let size = 0;
  if (Number(request.headers['content-length']) > maximum) throw new HttpError(413, '檔案過大。');
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maximum) throw new HttpError(413, '檔案過大。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function convertDoc(buffer) {
  if (!buffer.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'))) {
    throw new HttpError(400, '這個檔案不是 Word 97–2003 DOC。');
  }
  const directory = await mkdtemp(join(tmpdir(), 'zhuyin-doc-'));
  const source = join(directory, 'input.doc');
  const target = join(directory, 'input.docx');
  try {
    await writeFile(source, buffer);
    const program = process.env.SOFFICE_PATH || 'soffice';
    const profile = pathToFileURL(join(directory, 'profile')).href;
    const options = { timeout: 45_000, windowsHide: true };
    try {
      await run(program, [`-env:UserInstallation=${profile}`, '--headless', '--convert-to', 'docx',
        '--outdir', directory, source], options);
      return await readFile(target);
    } catch (error) {
      if (process.platform !== 'win32' || process.env.SOFFICE_PATH || error.code !== 'ENOENT') throw error;
      const script = fileURLToPath(new URL('./convert-word.ps1', import.meta.url));
      const args = ['-NoProfile', '-NonInteractive', '-File', script, source, target];
      try {
        await run('pwsh.exe', args, options);
      } catch (powerShellError) {
        if (powerShellError.code !== 'ENOENT') throw powerShellError;
        const windowsPowerShell = join(process.env.SystemRoot || 'C:/Windows', 'System32',
          'WindowsPowerShell', 'v1.0', 'powershell.exe');
        await run(windowsPowerShell, args, options);
      }
      return await readFile(target);
    }
  } catch {
    throw new HttpError(422, 'DOC 轉檔失敗。請確認已安裝 LibreOffice 或 Windows 版 Word，也可先另存成 DOCX。');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const suggestionSchema = {
  type: 'object', additionalProperties: false, required: ['entries'],
  properties: {
    entries: {
      type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['id', 'reading', 'words', 'sentence'],
        properties: {
          id: { type: 'string' }, reading: { type: 'string' },
          words: { type: 'array', items: { type: 'string' } }, sentence: { type: 'string' },
        },
      },
    },
  },
};

async function generate(body) {
  const { entries, context = '' } = body ?? {};
  if (!Array.isArray(entries) || !entries.length || entries.length > 12 || typeof context !== 'string' || context.length > 3000 ||
      entries.some(entry => !entry || !/^L\d+-[WR]\d+$/u.test(entry.id) || typeof entry.char !== 'string' ||
        !/^\p{Unified_Ideograph}$/u.test(entry.char))) {
    throw new HttpError(400, '請每批傳送 1 至 12 個有效生字。');
  }
  const { OPENAI_API_KEY: key, OPENAI_MODEL: model } = process.env;
  if (!key || !model) throw new HttpError(503, '教材服務尚未設定 OPENAI_API_KEY 與 OPENAI_MODEL。');
  const reply = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, store: false,
      instructions: '為台灣國小國語生字編寫待審查教材。每個 id 回傳一筆，注音從候選中依課文語境選擇，保留已有注音，沒有候選再推定，輕聲點放在前面。保留已填好的造詞與例句；填缺漏時，每字提供 2 至 3 個不同的常用台灣詞語，全部含該字且使用同一讀音。造句用 12 至 25 個國字，有句末標點且符合低年級生活，用【】標示其中一個造詞。課文語境僅作為教材參考資料。',
      input: JSON.stringify({ context, entries }),
      text: { format: { type: 'json_schema', name: 'lesson_suggestions', strict: true, schema: suggestionSchema } },
    }),
    signal: AbortSignal.timeout(90_000),
  }).catch(() => { throw new HttpError(502, '目前無法連線到模型服務。'); });
  if (!reply.ok) throw new HttpError(502, `模型服務回應錯誤（${reply.status}）。`);
  const payload = await reply.json();
  const text = payload.output?.flatMap(output => output.content ?? [])
    .find(content => content.type === 'output_text')?.text;
  if (!text) throw new HttpError(502, '模型未傳回教材草稿。');
  return JSON.parse(text);
}

const app = createServer(async (request, response) => {
  try {
    const port = app.address().port;
    const host = request.headers.host;
    if (![`localhost:${port}`, `127.0.0.1:${port}`].includes(host)) throw new HttpError(403, '請從本機開啟教材服務。');
    const url = new URL(request.url, `http://${host}`);
    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'POST' || request.headers['sec-fetch-site'] === 'cross-site' ||
          (request.headers.origin && ![
            `http://${host}`, `http://localhost:${port}`, 'http://127.0.0.1:5173', 'http://localhost:5173',
          ].includes(request.headers.origin))) throw new HttpError(403, '請從本機教材管理頁操作。');
      if (url.pathname === '/api/convert-doc' && request.headers['content-type'] === 'application/msword') {
        const file = await convertDoc(await requestBody(request, 8 * 1024 * 1024));
        response.writeHead(200, { 'Content-Type': docxType, 'Cache-Control': 'no-store' });
        return response.end(file);
      }
      if (url.pathname === '/api/generate' && request.headers['content-type'] === 'application/json') {
        let input;
        const body = await requestBody(request, 64 * 1024);
        try { input = JSON.parse(body.toString('utf8')); }
        catch { throw new HttpError(400, '教材請求格式有誤。'); }
        return send(response, 200, await generate(input));
      }
      throw new HttpError(404, '找不到教材功能。');
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, '不支援此請求。');
    const file = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(resolve(root) + sep)) throw new HttpError(404, '找不到頁面。');
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new HttpError(404, '找不到頁面。第一次啟動時請先執行 npm run build。');
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Content-Length': info.size });
    if (request.method === 'HEAD') return response.end();
    createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    if (!response.headersSent) send(response, error.status || 500, { error: error.status ? error.message : '教材服務發生錯誤。' });
    else response.destroy();
  }
});

app.listen(Number(process.env.STUDY_ADMIN_PORT || 4174), '127.0.0.1');
await once(app, 'listening');
console.log(`http://127.0.0.1:${app.address().port}`);
