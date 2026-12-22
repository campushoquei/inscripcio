import { ErrorApi } from "./campus.js";
import { paginaInici, paginaCampus, dadesCampus, pujaFitxer, esborraFitxer, teDocument, enviaInscripcio } from "./public.js";
import { apiPanell, serveixFitxer, comprovant, netejaSessions } from "./panell.js";
import { enviaCua } from "./correus.js";

export const json = (o, estat = 200, cap = {}) => new Response(JSON.stringify(o), {
  status: estat, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...cap }
});

async function encamina(req, env, ctx) {
  const url = new URL(req.url), cami = url.pathname, m = req.method;
  if (m === "POST" || m === "DELETE") {
    // Cap altra web pot enviar res en nom d'un visitant.
    const origen = req.headers.get("Origin");
    if (origen && origen !== url.origin) throw new ErrorApi(403, "Petició no permesa.");
  }
  if (m === "GET" || m === "HEAD") {
    if (cami === "/") return paginaInici(req, env, url);
    let x = cami.match(/^\/c\/([a-z0-9-]+)\/?$/);
    if (x) return paginaCampus(req, env, x[1]);
    x = cami.match(/^\/api\/campus\/([a-z0-9-]+)$/);
    if (x) return json(await dadesCampus(env, x[1]));
    x = cami.match(/^\/api\/fitxer\/([a-f0-9-]{36})$/);
    if (x) return serveixFitxer(req, env, x[1]);
    x = cami.match(/^\/comprovant\/(\d+)$/);
    if (x) return comprovant(req, env, Number(x[1]));
  }
  if (m === "POST" && cami === "/api/fitxer") return json(await pujaFitxer(req, env, url));
  if (m === "POST" && cami === "/api/document") return json(await teDocument(req, env));
  if (m === "POST" && cami === "/api/inscripcio") return json(await enviaInscripcio(req, env, ctx));
  if (m === "POST" && cami === "/api/panell") return apiPanell(req, env, ctx);
  const d = cami.match(/^\/api\/fitxer\/([a-f0-9-]{36})$/);
  if (m === "DELETE" && d) return json(await esborraFitxer(env, d[1]));
  throw new ErrorApi(404, "Aquesta pàgina no existeix.");
}

export default {
  async fetch(req, env, ctx) {
    try {
      return await encamina(req, env, ctx);
    } catch (e) {
      const conegut = e instanceof ErrorApi;
      if (!conegut) console.error(new URL(req.url).pathname, e.stack || e);
      const missatge = conegut ? e.message : "Hi ha hagut un problema al servidor. Torna-ho a provar d'aquí a un moment.";
      const estat = conegut ? e.codi : 500;
      if (new URL(req.url).pathname.startsWith("/api/")) return json({ ok: false, error: missatge, ...(e.extra || {}) }, estat);
      return new Response(missatge, { status: estat, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  },

  // Cada 5 minuts: correus pendents i neteja del que ja no fa falta.
  async scheduled(_ev, env) {
    await enviaCua(env, 20);
    const ara = Date.now(), fa = (h) => new Date(ara - h * 3600e3).toISOString();
    const { results } = await env.DB.prepare("SELECT id FROM fitxers WHERE base_id IS NULL AND creat < ? LIMIT 100").bind(fa(24)).all();
    if (results.length) {
      await env.FITXERS.delete(results.map((r) => r.id));
      await env.DB.prepare("DELETE FROM fitxers WHERE base_id IS NULL AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(results.map((r) => r.id))).run();
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM correus WHERE estat='enviat' AND creat < ?").bind(fa(24 * 90)),
      // Un correu que no ha pogut sortir en 3 dies ja no s'envia sol: es mostra com a error al panell.
      env.DB.prepare("UPDATE correus SET estat='error', error=COALESCE(error,'el correu no estava configurat') WHERE estat='pendent' AND creat < ?").bind(fa(72))
    ]);
    await netejaSessions(env);
  }
};
