/* Pont de correu: el servidor nou li passa cada correu i surt des del Gmail del club.
   1. script.google.com → Projecte nou → enganxa aquest codi.
   2. Configuració del projecte → Propietats de l'script → afegeix CLAU amb una contrasenya llarga.
   3. Desplega → Aplicació web → Executa com: Jo · Accés: Qualsevol.
   4. La URL i la CLAU es posen al servidor com a CORREU_URL i CORREU_CLAU (vegeu README). */
function doPost(e) {
  var fi = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    var p = JSON.parse(e.postData.contents);
    var clau = PropertiesService.getScriptProperties().getProperty("CLAU");
    if (!clau || clau.length < 20 || p.clau !== clau) return fi({ ok: false, error: "clau incorrecta" });
    // Si el servidor reintenta un correu que ja havia sortit, no s'envia dues vegades.
    var cache = CacheService.getScriptCache(), k = "c" + p.id;
    if (cache.get(k)) return fi({ ok: true, repetit: true });
    if (MailApp.getRemainingDailyQuota() < 1) return fi({ ok: false, error: "s'ha arribat al límit diari de correus de Gmail" });
    MailApp.sendEmail({ to: p.per_a, subject: p.assumpte, body: p.text, htmlBody: p.html, name: p.nom, replyTo: p.respon_a || undefined });
    cache.put(k, "1", 21600);
    return fi({ ok: true });
  } catch (err) { return fi({ ok: false, error: String(err && err.message || err) }); }
}
