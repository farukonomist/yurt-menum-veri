import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CITIES, CITY_SLUGS, cityName, foldTurkish, toCitySlug } from '../lib/cities.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addDays, addMonths, daysBetween, daysInMonth, isIsoDate, mondayOf, monthNumber, monthSlug,
  monthsBetween, parseTurkishDate, slotOf, todayInTurkey,
} from '../lib/dates.mjs';
import { decide, readLastRunAt } from '../scripts/dilim.mjs';
import { cleanText, createRecordSink, makeRecord } from '../lib/record.mjs';

describe('iller', () => {
  it('81 il var, kısa adlar tekil', () => {
    assert.equal(CITIES.length, 81);
    assert.equal(CITY_SLUGS.size, 81);
    assert.equal(cityName('hakkari'), 'Hakkâri');
  });

  it('Türkçe harfleri sadeleştirir', () => {
    assert.equal(foldTurkish('Şanlıurfa'), 'sanliurfa');
    assert.equal(foldTurkish('İZMİR'), 'izmir');
    assert.equal(foldTurkish('IĞDIR'), 'igdir');
    assert.equal(foldTurkish('Hakkâri'), 'hakkari');
  });

  it('kaynakların il adlarını bizim kısa adımıza çevirir', () => {
    assert.equal(toCitySlug('Hakkari'), 'hakkari');
    assert.equal(toCitySlug('HAKKÂRİ'), 'hakkari');
    assert.equal(toCitySlug('İstanbul'), 'istanbul');
    assert.equal(toCitySlug('Kahramanmaraş'), 'kahramanmaras');
    assert.equal(toCitySlug('k-maras'), 'kahramanmaras');
    assert.equal(toCitySlug('Afyon'), 'afyonkarahisar');
    assert.equal(toCitySlug('afyonkarahisar'), 'afyonkarahisar');
    assert.equal(toCitySlug('Muş'), 'mus');
    assert.equal(toCitySlug('Atlantis'), null);
    assert.equal(toCitySlug(undefined), null);
  });
});

describe('tarihler', () => {
  it('geçerli tarihleri tanır', () => {
    assert.ok(isIsoDate('2026-12-01'));
    assert.ok(isIsoDate('2028-02-29'));
    assert.ok(!isIsoDate('2026-02-29'));
    assert.ok(!isIsoDate('2026-13-01'));
    assert.ok(!isIsoDate('1 Aralık'));
  });

  it('gün ve ay ekler, ay sınırlarını doğru geçer', () => {
    assert.equal(addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-12-01', -3), '2026-11-28');
    assert.equal(addMonths('2026-12', 1), '2027-01');
    assert.equal(daysInMonth('2026-02'), 28);
    assert.deepEqual(monthsBetween('2026-11-28', '2027-01-02'), ['2026-11', '2026-12', '2027-01']);
    assert.deepEqual(daysBetween('2026-11-29', '2026-12-01'), ['2026-11-29', '2026-11-30', '2026-12-01']);
  });

  it('haftanın pazartesisini bulur', () => {
    assert.equal(mondayOf('2026-12-03'), '2026-11-30'); // perşembe
    assert.equal(mondayOf('2026-11-30'), '2026-11-30'); // pazartesi
    assert.equal(mondayOf('2026-12-06'), '2026-11-30'); // pazar
  });

  it('Türkiye saatine göre bugünü verir', () => {
    // UTC 30 Kasım 22:30 = Türkiye'de 1 Aralık 01:30
    assert.equal(todayInTurkey(new Date('2026-11-30T22:30:00Z')), '2026-12-01');
    assert.equal(todayInTurkey(new Date('2026-11-30T20:59:00Z')), '2026-11-30');
  });

  it('Türkçe tarih yazılarını okur', () => {
    assert.equal(parseTurkishDate('1 Aralık 2026 Salı'), '2026-12-01');
    assert.equal(parseTurkishDate('Günün Menüsü Kayseri 1 Aralık 2026 Salı'), '2026-12-01');
    assert.equal(parseTurkishDate('📅 14 Eylül 2026 Pazartesi'), '2026-09-14');
    assert.equal(parseTurkishDate('14 EYLÜL 2026'), '2026-09-14');
    assert.equal(parseTurkishDate('3 Kasım — Salı', 2026), '2026-11-03');
    assert.equal(parseTurkishDate('31 Şubat 2026'), null);
    assert.equal(parseTurkishDate('Menü Bulunamadı'), null);
  });

  it('ay adlarını çevirir', () => {
    assert.equal(monthSlug(11), 'kasim');
    assert.equal(monthSlug(12), 'aralik');
    assert.equal(monthSlug(8), 'agustos');
    assert.equal(monthNumber('ŞUBAT'), 2);
  });
});

describe('çalışma dilimi ve toplama kapısı', () => {
  it('Türkiye saatiyle 6 saatlik dilimleri verir', () => {
    assert.equal(slotOf(new Date('2026-12-05T02:59:00Z')), '2026-12-05#0'); // Türkiye 05:59
    assert.equal(slotOf(new Date('2026-12-05T03:00:00Z')), '2026-12-05#1'); // 06:00
    assert.equal(slotOf(new Date('2026-12-05T09:17:00Z')), '2026-12-05#2'); // 12:17
    assert.equal(slotOf(new Date('2026-12-05T20:59:00Z')), '2026-12-05#3'); // 23:59
    assert.equal(slotOf(new Date('2026-12-05T21:00:00Z')), '2026-12-06#0'); // gece yarısı: ertesi gün
    assert.equal(slotOf(new Date('2026-12-31T21:30:00Z')), '2027-01-01#0'); // yıl geçişi
  });

  const now = new Date('2026-12-05T10:17:00Z'); // Türkiye 13:17 → 12–18 dilimi

  it('zamanlanmış çalışma değilse her zaman toplar', () => {
    const lastRunAt = '2026-12-05T10:00:00Z';
    assert.equal(decide({ event: 'push', lastRunAt, now }).run, true);
    assert.equal(decide({ event: 'workflow_dispatch', lastRunAt, now }).run, true);
    assert.equal(decide({ event: undefined, lastRunAt, now }).run, true);
  });

  it('aynı dilimde çalışıldıysa toplamaz, önceki dilimdeyse toplar', () => {
    assert.equal(decide({ event: 'schedule', lastRunAt: '2026-12-05T09:05:00Z', now }).run, false); // 12:05
    assert.equal(decide({ event: 'schedule', lastRunAt: '2026-12-05T08:59:00Z', now }).run, true); // 11:59
    assert.equal(decide({ event: 'schedule', lastRunAt: '2026-12-04T10:00:00Z', now }).run, true); // dün aynı saat
  });

  it('son çalışma bilinmiyorsa toplar', () => {
    assert.equal(decide({ event: 'schedule', lastRunAt: null, now }).run, true);
    assert.equal(decide({ event: 'schedule', lastRunAt: 'bozuk', now }).run, true);
  });

  it('durum dosyası yoksa ya da bozuksa son çalışma bilinmez', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dilim-'));
    try {
      assert.equal(readLastRunAt(join(dir, 'yok.json')), null);
      writeFileSync(join(dir, 'bozuk.json'), '{ yarım');
      assert.equal(readLastRunAt(join(dir, 'bozuk.json')), null);
      writeFileSync(join(dir, 'iyi.json'), JSON.stringify({ generatedAt: '2026-12-05T09:05:00Z' }));
      assert.equal(readLastRunAt(join(dir, 'iyi.json')), '2026-12-05T09:05:00Z');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('kayıt kontrolü', () => {
  const good = { source: 'test', citySlug: 'ankara', date: '2026-12-01', meal: 'breakfast', items: ['Simit', '  Beyaz  Peynir '] };

  it('geçerli kaydı temizleyerek kabul eder', () => {
    const { record } = makeRecord({ ...good, calories: '850' });
    assert.deepEqual(record.items, ['Simit', 'Beyaz Peynir']);
    assert.equal(record.calories, 850);
    assert.equal(record.origin, null);
  });

  it('bozuk kayıtları reddeder', () => {
    assert.match(makeRecord({ ...good, citySlug: 'atlantis' }).error, /il/);
    assert.match(makeRecord({ ...good, date: '2026-02-30' }).error, /tarih/);
    assert.match(makeRecord({ ...good, meal: 'lunch' }).error, /öğün/);
    assert.match(makeRecord({ ...good, items: ['', '  '] }).error, /boş/);
    assert.match(makeRecord({ ...good, items: Array.from({ length: 40 }, (_, i) => `Yemek ${i}`) }).error, /fazla/);
    assert.equal(makeRecord({ ...good, calories: -5 }).record.calories, null);
  });

  it('metni temizler', () => {
    assert.equal(cleanText('​ Mercimek \n Çorbası '), 'Mercimek Çorbası');
  });

  it('aynı il, gün ve öğün için tek kayıt tutar (sonuncusu geçerli)', () => {
    const sink = createRecordSink('test');
    sink.add({ ...good, items: ['Eski'] });
    sink.add({ ...good, meal: 'dinner', items: ['Akşam'] });
    sink.add({ ...good, items: ['Yeni'] });
    sink.add({ ...good, citySlug: 'yok' });
    assert.deepEqual(sink.records.map((r) => r.items[0]), ['Yeni', 'Akşam']);
    assert.equal(sink.rejected, 1);
    assert.equal(sink.problems.length, 1);
  });
});
