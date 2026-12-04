// Karşılaştırma motoru: bir il, bir gün, bir öğün için kaynakların söylediklerinden tek bir menü seçer.
//
// 1. Aynı menüyü veren kaynaklar bir gruba toplanır (benzerlik ≥ SAME_MENU).
// 2. Çoğunluk kazanır: en çok "bağımsız oy" alan grup seçilir. Başka bir sitenin verisini aktaran
//    kaynak (ör. kyk-yemek-api → kykyemek.com) o sitenin oyunu kullanır; aynı köken iki kez sayılmaz.
// 3. Eşitlikte güven puanı karar verir (kaynağın geçmişte çoğunlukla ne sıklıkla uyuştuğu).
// 4. Kazanan gruptan, yazımı en düzgün kaynağın listesi gösterilir; diğerleri "doğrulayan" olarak sayılır.
import { mealTokens, similarity, SAME_MENU } from './normalize.mjs';

/**
 * Başlangıç güven puanları (oy veren kimliğe göre). Kullanıcıyla kararlaştırılan sıra:
 * kykyemek → kepce → kykyurtmenu → diğerleri. Geçmiş veri biriktikçe gerçek uyuşma oranına yaklaşır.
 */
export const TRUST_PRIORS = Object.freeze({
  kykyemek: 0.92,
  kepce: 0.9,
  kykyurtmenu: 0.85,
  tokat: 0.85,
  ogrenci: 0.85, // öğrenci gönderimleri: Tokat gibi yurt panosundan aktarılır, eklemeden önce elle kontrol edilir
  kykyemekNet: 0.8,
  kykyemekliste: 0.8,
  kykmenu: 0.8,
  kykyemekmenu: 0.6,
});
export const DEFAULT_TRUST = 0.75;

/**
 * Gösterim sırası (küçük = daha düzgün yazım). kepce alternatifleri "A / B" diye gruplar ve su/ekmeği
 * ayrı yazar; kykmenu virgüllü yemekleri böler, kykyurtmenu bazı adları kısaltır.
 */
export const DISPLAY_RANK = Object.freeze({
  kepce: 1,
  kykyemek: 2,
  kykyemekNet: 3,
  kykyemekliste: 4,
  tokat: 5,
  ogrenci: 6,
  kykYemekApi: 7,
  kykyurtmenu: 8,
  kykmenu: 9,
  kykyemekmenu: 10,
  yurtmenu: 11, // kykyemek.com'un kopyası: asıl sitenin kaydı varken gösterilmez
  kykgunlukyemek: 12, // kykyemekliste.com'un kopyası: asıl sitenin kaydı varken gösterilmez
  isparta: 13,
  manisaKula: 14, // Manisa'nın iki deposundan yazımı düzgün olanı ("Tarhana Çorba"; diğeri "Tarhana çorba")
  manisa: 15,
});

/** Kalorisi en güvenilir kaynaklar önce (kykyemek'in tahmini, sonra kepce'nin aralığının üst sınırı). */
const CALORIE_ORDER = ['kykYemekApi', 'kepce', 'kykyemekliste', 'kykmenu', 'kykyemekmenu'];

/** Gözlemin kimin oyu sayılacağı: başka siteden aktarıyorsa o site. */
export function voterOf(observation) {
  return observation.origin ?? observation.source;
}

function rankOf(observation) {
  return DISPLAY_RANK[observation.source] ?? 50;
}

/**
 * @param {Array<{ source: string, items: string[], kcal?: number|null, origin?: string|null }>} observations
 * @param {Record<string, number>} [trust] oy veren → güven puanı (yoksa başlangıç puanı)
 * @returns {null | {
 *   chosen: object, calories: number|null, voters: string[], confirmedBy: string[],
 *   disagreeing: string[], conflict: boolean, clusters: Array<{ voters: string[], members: object[] }>
 * }}
 */
export function decide(observations, trust = {}) {
  if (!observations || observations.length === 0) return null;
  const trustOf = (voter) => trust[voter] ?? TRUST_PRIORS[voter] ?? DEFAULT_TRUST;
  const byTrust = (a, b) =>
    trustOf(voterOf(b)) - trustOf(voterOf(a)) || rankOf(a) - rankOf(b) || a.source.localeCompare(b.source);

  // 1) Gruplar: en güvenilir kaynaktan başlayarak, her gözlem en çok benzediği gruba girer.
  const clusters = [];
  for (const observation of [...observations].sort(byTrust)) {
    const tokens = mealTokens(observation.items);
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      const score = similarity(tokens, cluster.tokens);
      if (score >= SAME_MENU && score > bestScore) {
        best = cluster;
        bestScore = score;
      }
    }
    if (best) best.members.push(observation);
    else clusters.push({ tokens, members: [observation] });
  }
  for (const cluster of clusters) {
    cluster.voters = [...new Set(cluster.members.map(voterOf))];
    cluster.weight = cluster.voters.reduce((sum, voter) => sum + trustOf(voter), 0);
    cluster.bestRank = Math.min(...cluster.members.map(rankOf));
  }

  // 2–3) Çoğunluk, eşitlikte güven, o da eşitse yazım.
  clusters.sort((a, b) => b.voters.length - a.voters.length || b.weight - a.weight || a.bestRank - b.bestRank);
  const winner = clusters[0];

  // 4) Gösterilecek liste ve doğrulayanlar.
  const members = [...winner.members].sort((a, b) => rankOf(a) - rankOf(b) || byTrust(a, b));
  const chosen = members[0];
  const confirmedBy = winner.voters.filter((voter) => voter !== voterOf(chosen));
  const withCalories = [...winner.members]
    .filter((m) => Number.isFinite(m.kcal) && m.kcal > 0)
    .sort((a, b) => {
      const ia = CALORIE_ORDER.indexOf(a.source);
      const ib = CALORIE_ORDER.indexOf(b.source);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

  return {
    chosen,
    calories: Number.isFinite(chosen.kcal) && chosen.kcal > 0 ? chosen.kcal : (withCalories[0]?.kcal ?? null),
    voters: winner.voters,
    confirmedBy,
    disagreeing: [...new Set(clusters.slice(1).flatMap((cluster) => cluster.voters))],
    conflict: clusters.length > 1 && clusters[1].voters.length === winner.voters.length,
    clusters: clusters.map(({ voters, members: list }) => ({ voters, members: list })),
  };
}

/**
 * Güven puanları: her kaynağın, en az iki bağımsız oyun olduğu öğünlerde kazanan grupta olma oranı.
 * Az veriyle uçmasın diye başlangıç puanına doğru çekilir (10 öğünlük ağırlık).
 * @param {Array<ReturnType<typeof decide>>} decisions
 * @returns {Record<string, { score: number, agree: number, total: number }>}
 */
export function computeTrust(decisions) {
  const stats = {};
  for (const decision of decisions) {
    if (!decision) continue;
    const all = new Set(decision.clusters.flatMap((cluster) => cluster.voters));
    if (all.size < 2) continue;
    const winners = new Set(decision.voters);
    for (const voter of all) {
      stats[voter] ??= { agree: 0, total: 0 };
      stats[voter].total += 1;
      if (winners.has(voter)) stats[voter].agree += 1;
    }
  }
  const WEIGHT = 10;
  const trust = {};
  for (const [voter, { agree, total }] of Object.entries(stats)) {
    const prior = TRUST_PRIORS[voter] ?? DEFAULT_TRUST;
    trust[voter] = { score: Math.round(((agree + prior * WEIGHT) / (total + WEIGHT)) * 1000) / 1000, agree, total };
  }
  return trust;
}

/** computeTrust sonucundan decide'ın beklediği sade puan tablosu. */
export function trustScores(trust) {
  return Object.fromEntries(Object.entries(trust).map(([voter, { score }]) => [voter, score]));
}
