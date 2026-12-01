// Şu an isteklerimizi kabul etmeyen siteler için "yoklama" okuyucusu.
// Her çalışmada tek bir adrese bakar: hâlâ kapalıysa durumu "blocked" yazar.
// Bir gün açılırsa "needs-reader" der; o zaman o site için gerçek okuyucu yazılır.
// Engeli aşmaya çalışmaz (tarayıcı taklidi, gizli anahtar vb. yok).
import { failureNote, failureStatus, startCollecting } from '../lib/source.mjs';

export function probeSource({ id, name, homepage, probeUrl, accept = 'text/html', delays, note }) {
  return {
    id,
    name,
    homepage,
    delays,
    async collect(ctx) {
      const run = startCollecting(id);
      const res = await ctx.http.get(probeUrl, { accept });
      if (res.ok) {
        run.note('Site isteklerimize artık cevap veriyor; bu site için okuyucu yazılmalı.');
        return run.finish('needs-reader');
      }
      run.note(failureNote(res));
      if (note) run.note(note);
      return run.finish(res.notFound ? 'error' : failureStatus(res));
    },
  };
}
