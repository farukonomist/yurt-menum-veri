// robots.txt okuyucu: bir sitenin "botlar şu sayfalara girmesin" kurallarını uygular.
// Kurallar RFC 9309'a göre yorumlanır:
//  - Önce bizim adımıza (YurtMenumBot) yazılmış gruplara bakılır, yoksa "*" gruplarına.
//  - Aynı ada yazılmış birden fazla grup birleştirilir.
//  - Adrese uyan en uzun kural kazanır; eşitlikte "Allow" kazanır.
//  - "*" herhangi bir metin, sondaki "$" adresin sonu demektir.

/**
 * @param {string} text robots.txt içeriği
 * @returns {{ groups: Array<{ agents: string[], rules: Array<{ allow: boolean, pattern: string }> }> }}
 */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === 'user-agent') {
      if (!lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') {
      // Boş "Disallow:" hiçbir şeyi yasaklamaz.
      if (value === '') continue;
      current.rules.push({ allow: key === 'allow', pattern: value });
    }
    // Sitemap, Crawl-delay, Content-Signal vb. kural değildir; atlanır.
  }
  return { groups };
}

function patternToRegExp(pattern) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${anchored ? '$' : ''}`);
}

/**
 * Bu bot bu adrese girebilir mi?
 * @param {ReturnType<typeof parseRobots>} robots
 * @param {string} botName ör. "YurtMenumBot"
 * @param {string} pathAndQuery ör. "/ankara/arsiv/kasim-2026" ya da "/ankara?date=2026-11-01"
 */
export function isAllowed(robots, botName, pathAndQuery) {
  const name = botName.toLowerCase();
  const own = robots.groups.filter((group) => group.agents.some((agent) => agent !== '*' && name.startsWith(agent)));
  const chosen = own.length > 0 ? own : robots.groups.filter((group) => group.agents.includes('*'));
  const rules = chosen.flatMap((group) => group.rules);

  let best = null;
  for (const rule of rules) {
    if (!patternToRegExp(rule.pattern).test(pathAndQuery)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow && !best.allow)) {
      best = { length, allow: rule.allow };
    }
  }
  return best ? best.allow : true;
}
