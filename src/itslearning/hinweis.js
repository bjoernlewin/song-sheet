/* Eingebettet in Safari und auf iPhone/iPad gilt der Speicher nur, bis der Browser beendet wird (webkit.org/tracking-prevention) */
(() => {
  const root = document.documentElement, ua = navigator.userAgent, K = 'liedblatt.its.hinweis';
  const apple = /iP(ad|hone|od)/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints > 1 || (/Safari/.test(ua) && !/Chrom|Firefox|Edg/.test(ua))));
  let weg = false; try { weg = localStorage.getItem(K) === '1'; } catch (e) { }
  if (!root.classList.contains('emb') || !apple || weg) return;
  const TXT = {
    de: ['In diesem Browser können Deine Lieder hier verloren gehen, wenn Du ihn beendest.', 'Sicherung speichern', 'Hinweis schließen'],
    en: ['In this browser, your songs here may be lost when you quit it.', 'Save backup', 'Close notice'],
    es: ['En este navegador, tus canciones pueden perderse aquí al cerrarlo.', 'Guardar copia de seguridad', 'Cerrar aviso'],
    fr: ['Dans ce navigateur, tes chants peuvent être perdus ici quand tu le quittes.', 'Enregistrer une sauvegarde', 'Fermer l’avis'],
    tr: ['Bu tarayıcıda, tarayıcıyı kapattığında buradaki şarkıların kaybolabilir.', 'Yedek kaydet', 'Uyarıyı kapat'],
    pl: ['W tej przeglądarce Twoje piosenki mogą tu zniknąć po jej zamknięciu.', 'Zapisz kopię zapasową', 'Zamknij informację'],
    uk: ['У цьому браузері твої пісні тут можуть зникнути, коли ти його закриєш.', 'Зберегти резервну копію', 'Закрити повідомлення'],
    nl: ['In deze browser kunnen je liedjes hier verloren gaan als je hem afsluit.', 'Back-up opslaan', 'Melding sluiten'],
    da: ['I denne browser kan dine sange her gå tabt, når du lukker den.', 'Gem sikkerhedskopi', 'Luk besked'],
    pt: ['Neste navegador, as tuas canções podem perder-se aqui quando o fechares.', 'Guardar cópia de segurança', 'Fechar aviso'],
    sv: ['I den här webbläsaren kan dina sånger här försvinna när du avslutar den.', 'Spara säkerhetskopia', 'Stäng meddelandet']
  };
  const h = document.createElement('div'), t = document.createElement('span'), s = document.createElement('button'), x = document.createElement('button');
  h.id = 'hinweis'; h.setAttribute('role', 'note'); x.className = 'zu'; x.textContent = '✕'; h.append(t, s, x);
  const say = () => { const d = TXT[root.lang] || TXT.en; t.textContent = d[0]; s.textContent = d[1]; x.setAttribute('aria-label', d[2]); x.title = d[2]; };
  say(); new MutationObserver(say).observe(root, { attributes: true, attributeFilter: ['lang'] });
  s.onclick = () => document.getElementById('mBackup').click();
  x.onclick = () => { h.remove(); root.classList.remove('hin'); try { localStorage.setItem(K, '1'); } catch (e) { } };
  document.querySelector('header').after(h); root.classList.add('hin');
})();
