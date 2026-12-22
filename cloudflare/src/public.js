/* La part que veuen les famílies. El servidor no es refia de res del que envia el navegador:
   torna a comprovar respostes, places i preu abans de guardar. */
import { ErrorApi, llegeixCampus, llegeixAjustos, campusPublic } from "./campus.js";
import { clau, errorResposta, preuJugador, textDescompte, edatDe } from "../public/comu.js";
import { correuConfirmacio, posaCua, enviaCua } from "./correus.js";

const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
const ip = (req) => req.headers.get("CF-Connecting-IP") || "local";
async function limita(l, req) {
  if (l && !(await l.limit({ key: ip(req) })).success) throw new ErrorApi(429, "Massa peticions seguides. Espera un minut i torna-ho a provar.");
}

async function pinta(req, env, dades, estat = 200) {
  const r = await env.ASSETS.fetch(new URL("/formulari", req.url));
  const html = await r.text();
  const segur = JSON.stringify(dades).replace(/</g, "\\u003c");
  const titol = dades.campus ? `${dades.campus.nom} · Inscripció` : `Inscripcions · ${dades.club.nom}`;
  const net = (s) => String(s || "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\s+/g, " ");
  return new Response(html
    .replace("{{DADES}}", () => segur)
    .replaceAll("{{TITOL}}", () => net(titol))
    .replaceAll("{{DESCRIPCIO}}", () => net(dades.campus?.textos.intro || "Inscripcions als campus d'hoquei."))
    .replaceAll("{{ESTACIO}}", () => dades.campus?.estacio || "estiu"), {
    status: estat,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" }
  });
}
const club = (a) => ({ nom: a.nom, lema: a.lema, email: a.email_contacte });

async function oberts(env) {
  const { results } = await env.DB.prepare("SELECT id, nom, estacio FROM campus WHERE obert = 1 ORDER BY creat DESC").all();
  return results;
}
export async function paginaInici(req, env, url) {
  const antic = url.searchParams.get("form");
  if (antic && /^[a-z0-9-]+$/i.test(antic)) return Response.redirect(new URL(`/c/${antic.toLowerCase()}`, url).href, 302);
  const llista = await oberts(env);
  if (llista.length) return paginaCampus(req, env, llista[0].id);
  return pinta(req, env, { club: club(await llegeixAjustos(env)), tancat: {}, oberts: [] });
}
export async function paginaCampus(req, env, id) {
  const [c, a, llista] = await Promise.all([llegeixCampus(env, id), llegeixAjustos(env), oberts(env)]);
  const comu = { club: club(a), oberts: llista };
  if (!c) return pinta(req, env, { ...comu, tancat: {} }, 404);
  if (!c.obert) return pinta(req, env, { ...comu, tancat: { nom: c.nom, text: c.textos.tancat } });
  return pinta(req, env, { ...comu, campus: campusPublic(c, a) });
}
/* "Ja tenim la targeta sanitària d'aquest nen/a?" Cal el nom complet i la data de
   naixement exactes, i la resposta és només sí o no. */
export async function teDocument(req, env) {
  await limita(env.LIMIT_PUJA, req);
  const d = await req.json().catch(() => null);
  const nom = clau(d?.nom).slice(0, 200), naix = String(d?.naixement || "");
  const obert = await env.DB.prepare("SELECT 1 FROM campus WHERE id = ? AND obert = 1").bind(String(d?.campus || "")).first();
  if (!obert || !nom || !/^\d{4}-\d{2}-\d{2}$/.test(naix)) return { ok: true, hi_es: false };
  const { results } = await env.DB.prepare("SELECT respostes FROM inscripcions WHERE nen_clau = ? ORDER BY fila DESC LIMIT 20").bind(`${nom}|${naix}`).all();
  return { ok: true, hi_es: results.some((r) => JSON.parse(r.respostes).some((x) => x.id === "targeta_sanitaria" && x.valor)) };
}
export async function dadesCampus(env, id) {
  const [c, a] = await Promise.all([llegeixCampus(env, id), llegeixAjustos(env)]);
  if (!c || !c.obert) throw new ErrorApi(404, "Aquest campus no té les inscripcions obertes.");
  return { ok: true, campus: campusPublic(c, a) };
}

/* ---- Fitxers: van a un magatzem privat; només es poden veure des del panell ---- */
export const MAX_FITXER = 8 * 1024 * 1024;
function tipusReal(b) {
  const h = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (h(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (h(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (h(0, 0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (h(0, 0x52, 0x49, 0x46, 0x46) && h(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (h(4, 0x66, 0x74, 0x79, 0x70) && /hei[cx]|mif1|hevc/.test(String.fromCharCode(...b.slice(8, 12)))) return "image/heic";
  return null;
}
async function desaFitxer(env, dades, nom, mime) {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO fitxers (id,nom,mime,mida,creat) VALUES (?,?,?,?,?)").bind(id, nom, mime, dades.byteLength, new Date().toISOString()).run();
  await env.FITXERS.put(id, dades, { httpMetadata: { contentType: mime } });
  return id;
}
export async function pujaFitxer(req, env, url) {
  await limita(env.LIMIT_PUJA, req);
  if (Number(req.headers.get("Content-Length") || 0) > MAX_FITXER) throw new ErrorApi(413, "El fitxer passa de 8 MB.");
  const [obert, solts] = await env.DB.batch([
    env.DB.prepare("SELECT 1 FROM campus WHERE id = ? AND obert = 1").bind(url.searchParams.get("campus") || ""),
    env.DB.prepare("SELECT COUNT(*) AS n FROM fitxers WHERE base_id IS NULL")
  ]);
  if (!obert.results.length) throw new ErrorApi(403, "Les inscripcions d'aquest campus estan tancades.");
  if (solts.results[0].n > 1000) throw new ErrorApi(503, "Ara mateix no es poden pujar més fitxers. Torna-ho a provar més tard.");
  const dades = await req.arrayBuffer();
  if (!dades.byteLength) throw new ErrorApi(422, "El fitxer és buit.");
  if (dades.byteLength > MAX_FITXER) throw new ErrorApi(413, "El fitxer passa de 8 MB.");
  const mime = tipusReal(new Uint8Array(dades, 0, Math.min(16, dades.byteLength)));
  if (!mime) throw new ErrorApi(415, "Només s'accepten fotos i PDF.");
  const nom = (url.searchParams.get("nom") || "document").replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120);
  return { ok: true, id: await desaFitxer(env, dades, nom, mime) };
}
export async function esborraFitxer(env, id) {
  const r = await env.DB.prepare("DELETE FROM fitxers WHERE id = ? AND base_id IS NULL RETURNING id").bind(id).first();
  if (r) await env.FITXERS.delete(id);
  return { ok: true };
}

/* ---- Inscripció ---- */
const ALFABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function novaReferencia() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return "INS-" + [...b].map((x) => ALFABET[x % 32]).join("");
}
function llegeixSignatura(s) {
  const m = String(s || "").match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[1].length < 200 || m[1].length > 400000) return null;
  let bin; try { bin = atob(m[1]); } catch { return null; }
  const b = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return tipusReal(b) === "image/png" ? b : null;
}

export async function enviaInscripcio(req, env, ctx) {
  await limita(env.LIMIT_ENVIA, req);
  if (Number(req.headers.get("Content-Length") || 0) > 600000) throw new ErrorApi(413, "L'enviament és massa gran.");
  const d = await req.json().catch(() => null);
  if (!d || typeof d !== "object") throw new ErrorApi(400, "No s'ha entès l'enviament.");
  // Camp trampa i temps mínim: els robots omplen el camp amagat o envien a l'instant.
  if (d.web || !(Number(d.temps) > 4000)) throw new ErrorApi(400, "No s'ha pogut enviar. Espera uns segons i torna-ho a provar.");
  if (!/^[a-f0-9-]{36}$/.test(d.enviament || "")) throw new ErrorApi(400, "No s'ha entès l'enviament.");

  const jaFet = await env.DB.prepare("SELECT resultat FROM enviaments WHERE id = ?").bind(d.enviament).first();
  if (jaFet) return JSON.parse(jaFet.resultat);

  const [c, ajustos] = await Promise.all([llegeixCampus(env, String(d.campus || "")), llegeixAjustos(env)]);
  if (!c || !c.obert) throw new ErrorApi(403, "Les inscripcions d'aquest campus s'han tancat.");
  const jugadors = Array.isArray(d.jugadors) ? d.jugadors : [];
  if (!jugadors.length || jugadors.length > 8) throw new ErrorApi(422, "Cal inscriure entre 1 i 8 jugadors/es.");

  const actives = c.preguntes.filter((p) => p.activa);
  const errors = [];
  const pren = (v) => Array.isArray(v) ? v.map((x) => String(x).trim()) : typeof v === "string" ? v.trim() : "";
  const resposta = (p, v) => ({ id: p.id, etiqueta: p.etiqueta, tipus: p.tipus, opcions: p.opcions, bloc: p.bloc, valor: Array.isArray(v) ? v.join(", ") : v });

  // Família i autoritzacions
  const fam = {}, respFamilia = [];
  for (const p of actives.filter((p) => p.bloc !== "jugador" && p.tipus !== "nota")) {
    const v = pren(d.familia?.[p.id]);
    const e = errorResposta(p, v);
    if (e) errors.push({ jugador: null, camp: p.id, missatge: e });
    fam[p.id] = v; respFamilia.push(resposta(p, v));
  }
  if (d.consentiment !== true) errors.push({ jugador: null, camp: "consentiment", missatge: "Cal acceptar-ho per continuar." });
  const signatura = llegeixSignatura(d.signatura);
  if (!signatura) errors.push({ jugador: null, camp: "signatura", missatge: "Falta la signatura." });

  const email = String(fam.email || "").toLowerCase();
  const nif = String(fam.nif || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const familia = nif ? "nif:" + nif : "email:" + email;

  // Fitxers pujats que es fan servir en aquest enviament
  const idsFitxers = [...new Set(jugadors.flatMap((j) => Object.values(j?.fitxers || {}).flat()).filter((x) => /^[a-f0-9-]{36}$/.test(x)))].slice(0, 40);
  const claus = jugadors.map((j) => clau(j?.respostes?.nom_jugador) + "|" + pren(j?.respostes?.data_naixement));
  const [fitx, previs, mateixos] = await env.DB.batch([
    env.DB.prepare("SELECT id FROM fitxers WHERE base_id IS NULL AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(idsFitxers)),
    env.DB.prepare("SELECT nen_clau FROM inscripcions WHERE campus_id = ? AND anullada IS NULL AND familia = ?").bind(c.id, familia),
    env.DB.prepare("SELECT nen_clau, respostes FROM inscripcions WHERE nen_clau IN (SELECT value FROM json_each(?)) ORDER BY fila DESC LIMIT 60").bind(JSON.stringify(claus))
  ]);
  const valids = new Set(fitx.results.map((r) => r.id));
  const jaInscrits = new Set(previs.results.map((r) => r.nen_clau));
  const base = novaReferencia(), ara = new Date().toISOString();
  const perSetmana = {};

  const fills = jugadors.map((j, i) => {
    const err = (camp, missatge) => errors.push({ jugador: i, camp, missatge });
    const r = {}, resp = [];
    for (const p of actives.filter((p) => p.bloc === "jugador" && p.tipus !== "nota")) {
      let v = pren(j?.respostes?.[p.id]);
      if (p.tipus === "file") {
        const l = [].concat(j?.fitxers?.[p.id] || []).filter((x) => valids.has(x)).slice(0, 5);
        v = l.map((x) => "/api/fitxer/" + x).join("\n");
        if (!v && j?.ja_entregat?.[p.id]) {
          // "Ja el tenim": es recupera de l'última inscripció d'aquest nen/a.
          for (const m of mateixos.results) {
            if (m.nen_clau !== claus[i]) continue;
            v = JSON.parse(m.respostes).find((x) => x.id === p.id && x.valor)?.valor || "";
            if (v) break;
          }
          if (!v) { err(p.id, "No hem trobat aquest document amb aquest nom i data de naixement. Adjunta'l, si us plau."); resp.push(resposta(p, "")); continue; }
        }
      }
      const e = errorResposta(p, v);
      if (e) err(p.id, e);
      r[p.id] = v; resp.push(resposta(p, v));
    }
    if (jaInscrits.has(claus[i]) || claus.indexOf(claus[i]) !== i) {
      err("nom_jugador", claus.indexOf(claus[i]) !== i ? "Aquest jugador/a surt dues vegades." :
        `Ja tenim la seva inscripció a aquest campus. Per canviar-la${ajustos.email_contacte ? `, escriu a ${ajustos.email_contacte}` : " contacta amb el club"}.`);
    }
    // Sempre en l'ordre del campus: la "primera setmana" no depèn de l'ordre dels clics.
    const tria = new Set(Array.isArray(j?.setmanes) ? j.setmanes.map(String) : []);
    const setmanes = c.setmanes.filter((s) => tria.has(s.id));
    if (setmanes.length !== tria.size) err("setmanes", "Una de les setmanes ja no existeix. Torna a triar-les.");
    if (!setmanes.length && c.setmanes_obligatories && c.setmanes.length) err("setmanes", "Tria almenys una setmana.");
    setmanes.forEach((s) => (perSetmana[s.id] = (perSetmana[s.id] || 0) + 1));
    const germa = jaInscrits.size + i > 0, esClub = c.descomptes.club && j?.club === true, nombrosa = c.descomptes.nombrosa && j?.nombrosa === true;
    const preu = preuJugador({ setmanes, germa, club: esClub, nombrosa }).total;
    if (c.descomptes.club) resp.push({ id: "is_rdb", etiqueta: `Jugador/a del ${ajustos.nom_club}`, tipus: "radio", opcions: ["Sí", "No"], bloc: "jugador", valor: esClub ? "Sí" : "No" });
    if (c.descomptes.nombrosa) resp.push({ id: "familia_nombrosa", etiqueta: "Família nombrosa", tipus: "radio", opcions: ["Sí", "No"], bloc: "jugador", valor: nombrosa ? "Sí" : "No" });
    return {
      id: i ? `${base}-${i + 1}` : base, nom: r.nom_jugador || "", naixement: r.data_naixement || "", clau: claus[i], neda: r.sap_nedar || "",
      respostes: [...resp, ...respFamilia], setmanes, preu, descompte: preu ? textDescompte({ germa, club: esClub, nombrosa, nomClub: ajustos.nom_club }) : "-"
    };
  });
  if (errors.length) throw new ErrorApi(422, "Hi ha camps per revisar.", { errors });

  const plenes = c.setmanes.filter((s) => s.places != null && perSetmana[s.id] && s.inscrits + perSetmana[s.id] > s.places);
  const avisaPlenes = async () => {
    const fresc = await llegeixCampus(env, c.id);
    const l = fresc.setmanes.filter((s) => s.places != null && perSetmana[s.id] && s.inscrits + perSetmana[s.id] > s.places);
    throw new ErrorApi(409, l.length ? `No queden prou places a: ${l.map((s) => s.nom).join(", ")}. Tria una altra setmana.` : "S'acaba d'ocupar una plaça. Revisa les setmanes.", { motiu: "places", campus: campusPublic(fresc, ajustos) });
  };
  if (plenes.length) await avisaPlenes();
  const total = Math.round(fills.reduce((s, f) => s + f.preu, 0) * 100) / 100;

  const idSig = await desaFitxer(env, signatura, "signatura.png", "image/png");
  const resultat = { ok: true, referencia: base, total, email, jugadors: fills.map((f) => ({ id: f.id, nom: f.nom, preu: f.preu, descompte: f.descompte, setmanes: f.setmanes.map((s) => s.nom) })), whatsapp: c.textos.whatsapp || "" };
  const correu = correuConfirmacio(ajustos, c, fills);
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO enviaments (id,campus_id,creat,consentiment,resultat) VALUES (?,?,?,?,?)").bind(d.enviament, c.id, ara, c.textos.consentiment, JSON.stringify(resultat)),
      ...fills.flatMap((f) => [
        env.DB.prepare(`INSERT INTO inscripcions (id,base_id,campus_id,creat,familia,nen_clau,nom,tutor,email,telefon,naixement,edat,neda,respostes,setmanes,preu,descompte,signatura)
                        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .bind(f.id, base, c.id, ara, familia, f.clau, f.nom, fam.nom_tutor || "", email, fam.telefon || "", f.naixement, edatDe(f.naixement), f.neda,
            JSON.stringify(f.respostes), JSON.stringify(f.setmanes.map((s) => s.id)), f.preu, f.descompte, idSig),
        ...f.setmanes.map((s) => env.DB.prepare("INSERT INTO ocupacio (fila,campus_id,setmana_id) VALUES ((SELECT fila FROM inscripcions WHERE id = ?),?,?)").bind(f.id, c.id, s.id))
      ]),
      env.DB.prepare("UPDATE fitxers SET base_id = ? WHERE id IN (SELECT value FROM json_each(?))").bind(base, JSON.stringify([idSig, ...valids])),
      posaCua(env, email, correu, ajustos)
    ]);
  } catch (e) {
    if (/SETMANA_PLENA/.test(e.message)) await avisaPlenes();
    const doble = await env.DB.prepare("SELECT resultat FROM enviaments WHERE id = ?").bind(d.enviament).first();
    if (doble) return JSON.parse(doble.resultat);
    throw e;
  }
  ctx.waitUntil(enviaCua(env, 5));
  return resultat;
}
