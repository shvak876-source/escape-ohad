/* טבלת המובילים המשותפת. הכול בקובץ JSON אחד ב-Vercel Blob: [{ name, times: { שלב: שניות } }]
   כל כתיבה מותנית בגרסה שנקראה (ifMatch). אם מישהו אחר שמר בינתיים קוראים שוב, ולכן אף תוצאה לא נדרסת. */
import { get, put } from '@vercel/blob';

const FILE = 'board.json', LEVELS = 12, MIN = 5, MAX = 36000, PLAYERS = 500;
// גם קובץ ה-HTML שנשלח לחברים מתחבר לכאן, לכן מותר מכל מקור
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'content-type', 'Cache-Control': 'no-store' };
const json = (body, status = 200) => Response.json(body, { status, headers });

async function read() {
  const r = await get(FILE, { access: 'private', useCache: false });
  return r ? { board: await new Response(r.stream).json(), etag: r.blob.etag } : { board: [], etag: null };
}

export const OPTIONS = () => new Response(null, { status: 204, headers });
export const GET = async () => json((await read()).board);

export async function POST(req) {
  let body; try { body = JSON.parse((await req.text()).slice(0, 4000)); } catch { return json({ error: 'bad json' }, 400); }
  const name = typeof body?.name === 'string' ? body.name.normalize('NFC').replace(/\p{C}/gu, '').trim() : '';
  if (!name || name.length > 14) return json({ error: 'bad name' }, 400);
  const times = Object.entries(body.times && typeof body.times === 'object' ? body.times : {})
    .filter(([l, t]) => /^\d{1,2}$/.test(l) && +l < LEVELS && typeof t === 'number' && t >= MIN && t <= MAX);
  if (!times.length) return json({ error: 'no times' }, 400);

  for (let tries = 0; ; tries++) {
    const { board, etag } = await read();
    let me = board.find(e => e.name === name), changed = false;
    if (!me) { if (board.length >= PLAYERS) return json({ error: 'full' }, 400); board.push(me = { name, times: {} }); }
    for (const [l, t] of times) if (!(me.times[+l] <= t)) { me.times[+l] = Math.round(t * 1000) / 1000; changed = true; }
    if (!changed) return json(board);
    try {
      await put(FILE, JSON.stringify(board), { access: 'private', contentType: 'application/json', cacheControlMaxAge: 60, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}) });
      return json(board);
    } catch (e) {
      if (tries >= 7) throw e;                               // מישהו שמר באותו רגע: לחכות קצת ולנסות שוב
      await new Promise(r => setTimeout(r, 60 + Math.random() * 200 * (tries + 1)));
    }
  }
}
