// Okuyucuların ortak parçaları.
//
// Her okuyucu (sources/*.mjs) şunu dışa verir:
//   export const source = { id, name, homepage, delayMs?, attribution?, collect(ctx) }
// collect(ctx) bir sonuç döndürür:
//   { status, records, rejected, problems, notes }
// ctx: { http, from, to, months, today, log }
//   from/to: istenen tarih aralığı ("YYYY-MM-DD", ikisi dahil), months: bu aralıktaki aylar.
import { createRecordSink } from './record.mjs';

/**
 * Okuyucunun durumu:
 *  ok           → menü okundu
 *  empty        → siteye ulaşıldı ama istenen günlerde menü yok
 *  stale        → sitedeki menüler eski tarihli (güncellenmiyor)
 *  blocked      → site isteklerimizi kabul etmiyor (401/403/429); engel aşılmaz
 *  disallowed   → robots.txt izin vermiyor
 *  needs-reader → site açıldı ama bu site için okuyucu henüz yazılmadı
 *  disabled     → bilerek kullanılmıyor (nedeni notlarda)
 *  error        → beklenmeyen hata (ağ, sayfa yapısı değişmiş olabilir)
 */
export const STATUSES = Object.freeze(['ok', 'empty', 'stale', 'blocked', 'disallowed', 'needs-reader', 'disabled', 'error']);

export function startCollecting(sourceId) {
  const sink = createRecordSink(sourceId);
  const notes = [];
  return {
    sink,
    notes,
    note(message) {
      if (!notes.includes(message)) notes.push(message);
    },
    /** Sonucu hazırlar. Durum verilmezse kayıt sayısına göre ok/empty seçilir. */
    finish(status = sink.records.length > 0 ? 'ok' : 'empty') {
      return { status, records: sink.records, rejected: sink.rejected, problems: sink.problems, notes };
    },
  };
}

/** Başarısız bir isteğin okuyucu durumuna karşılığı. */
export function failureStatus(response) {
  if (response.blocked) return 'blocked';
  if (response.disallowed) return 'disallowed';
  return 'error';
}

/** Başarısız bir isteğin kısa açıklaması. */
export function failureNote(response) {
  return `${response.url}: ${response.reason ?? `HTTP ${response.status}`}`;
}

export function inRange(date, ctx) {
  return date >= ctx.from && date <= ctx.to;
}

/**
 * Siteyi yormamak için bir çalışmada en fazla `perRun` iş (sayfa) seçer.
 * Her çalışma listenin farklı bir dilimini alır (ctx.runSlot her 6 saatte bir artar),
 * böylece birkaç çalışmada bütün liste dolaşılır. ctx.full ise (elle tam tarama) hepsi seçilir.
 * @template T
 * @param {T[]} items
 * @param {{ runSlot?: number, full?: boolean }} ctx
 * @param {number} perRun
 * @returns {T[]}
 */
export function pickForThisRun(items, ctx, perRun) {
  if (ctx.full || items.length <= perRun) return items;
  const start = ((ctx.runSlot ?? 0) * perRun) % items.length;
  return Array.from({ length: perRun }, (_, i) => items[(start + i) % items.length]);
}
