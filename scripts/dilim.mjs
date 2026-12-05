// Toplama kapısı: iş akışı saatte bir uyanır, bu betik toplamanın gerekip gerekmediğine karar verir.
// Neden: GitHub zamanlanmış çalışmaların bir kısmını hiç başlatmıyor ya da saatlerce geciktiriyor
// (3–5 Aralık 2026: günde 4 yerine ~2 çalışma geldi). Saatte bir uyanınca her dilimde birkaç şans olur.
//
// Kurallar:
//   - Zamanlanmış çalışma değilse (kod değişikliği, elle başlatma) her zaman toplanır.
//   - Türkiye saatiyle aynı 6 saatlik dilimde (00–06, 06–12, 12–18, 18–24) zaten bir çalışma olduysa
//     (data/status.json → generatedAt) toplanmaz: sitelere hiç istek atılmaz. Böylece günde en fazla
//     4 tam çalışma olur; sitelere giden istek sayısı eskisinden fazla değildir.
//   - Durum dosyası yoksa ya da okunamıyorsa toplanır.
//
// Sonucu GitHub'a "run=true" ya da "run=false" diye yazar ($GITHUB_OUTPUT); iş akışının sonraki adımları
// buna bakar. Bilgisayarda denemek için: node scripts/dilim.mjs (olay adı yoksa "elle" sayılır, hep true).
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { slotOf } from '../lib/dates.mjs';

const STATUS_FILE = new URL('../data/status.json', import.meta.url);

/** Son çalışmanın zamanı (data/status.json → generatedAt); dosya yoksa ya da bozuksa null. */
export function readLastRunAt(file = STATUS_FILE) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8')).generatedAt;
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ event?: string, lastRunAt?: string | null, now?: Date }} input
 * @returns {{ run: boolean, reason: string }}
 */
export function decide({ event, lastRunAt, now = new Date() }) {
  if (event !== 'schedule') {
    return { run: true, reason: `zamanlanmış çalışma değil (${event || 'elle'}), toplanıyor` };
  }
  const last = lastRunAt ? new Date(lastRunAt) : null;
  if (!last || Number.isNaN(last.getTime())) {
    return { run: true, reason: 'son çalışmanın zamanı bilinmiyor, toplanıyor' };
  }
  const current = slotOf(now);
  const previous = slotOf(last);
  if (current === previous) {
    return { run: false, reason: `bu dilimde (${current}) zaten çalışıldı (${last.toISOString()}), sitelere istek atılmıyor` };
  }
  return { run: true, reason: `bu dilimde (${current}) henüz çalışılmadı (son çalışma: ${previous}), toplanıyor` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { run, reason } = decide({ event: process.env.GITHUB_EVENT_NAME, lastRunAt: readLastRunAt() });
  console.log(`Toplama kapısı: ${reason}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\n`);
}
