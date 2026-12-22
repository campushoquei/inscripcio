/* API del panell. Tot demana sessió: galeta HttpOnly que el navegador no deixa llegir a cap script. */
import { json } from "./index.js";
import { ErrorApi, llegeixCampus, llegeixAjustos, validaCampus, plantilla, sentenciesSetmanes, campusPublic, comprovaObertura, AJUSTOS_BASE } from "./campus.js";
import { estatPagament, errorResposta, clau, edatDe, esc, euros, dataCurta, correuValid } from "../public/comu.js";
import { correuConfirmacio, correuRecordatori, correuRebut, posaCua, enviaCua, correuConfigurat, valorText } from "./correus.js";

const DIES = 30;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
const igual = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return d === 0; };
// La contrasenya entra a l'empremta de la sessió: si es canvia, totes les sessions obertes cauen.
const empremta = (env, tok) => sha(tok + "|" + env.CONTRASENYA);

async function sessio(req, env) {
  const tok = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)sessio=([a-f0-9]{64})/)?.[1];
  if (!tok || !env.CONTRASENYA) return null;
  const h = await empremta(env, tok);
  const s = await env.DB.prepare("SELECT hash FROM sessions WHERE hash = ? AND caduca > ?").bind(h, new Date().toISOString()).first();
  return s ? h : null;
}
export const netejaSessions = (env) => env.DB.batch(["sessions WHERE caduca", "intents WHERE fins"].map((t) => env.DB.prepare(`DELETE FROM ${t} < ?`).bind(new Date().toISOString())));

const galeta = (req, v, segons) => `sessio=${v}; Path=/; Max-Age=${segons}; HttpOnly; SameSite=Strict${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;

async function entra(req, env, p) {
  if (!env.CONTRASENYA || env.CONTRASENYA.length < 10) throw new ErrorApi(503, "Encara no hi ha contrasenya del panell configurada (mínim 10 caràcters).");
  const ip = req.headers.get("CF-Connecting-IP") || "local", ara = new Date();
  if (env.LIMIT_ENTRA && !(await env.LIMIT_ENTRA.limit({ key: ip })).success) throw new ErrorApi(429, "locked");
  // El bloqueig és per connexió: ningú de fora pot deixar el panell bloquejat per a tothom.
  const i = await env.DB.prepare("SELECT n FROM intents WHERE ip = ? AND fins > ?").bind(ip, ara.toISOString()).first();
  if (i && i.n >= 8) throw new ErrorApi(429, "locked");
  if (!igual(await sha(String(p.pin || "")), await sha(env.CONTRASENYA))) {
    await env.DB.prepare("INSERT INTO intents (ip,n,fins) VALUES (?1,1,?2) ON CONFLICT (ip) DO UPDATE SET n = CASE WHEN fins > ?3 THEN n + 1 ELSE 1 END, fins = ?2")
      .bind(ip, new Date(+ara + 15 * 60e3).toISOString(), ara.toISOString()).run();
    throw new ErrorApi(401, "unauthorized");
  }
  const tok = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM intents WHERE ip = ?").bind(ip),
    env.DB.prepare("INSERT INTO sessions (hash,caduca) VALUES (?,?)").bind(await empremta(env, tok), new Date(+ara + DIES * 864e5).toISOString())
  ]);
  return json({ ok: true, ...(await inici(env)) }, 200, { "Set-Cookie": galeta(req, tok, DIES * 86400) });
}

const formularis = async (env) => (await env.DB.prepare("SELECT id, nom, estacio, obert, al_panell FROM campus ORDER BY al_panell DESC, creat DESC").all()).results
  .map((c) => ({ id: c.id, nombre: c.nom, estacio: c.estacio, habilitado: !!c.obert, dashboardActiu: !!c.al_panell }));
const inici = async (env) => ({ forms: await formularis(env), settings: { nombre_campus: (await llegeixAjustos(env)).nom } });

/* ---- Llista i resum ---- */
const diaMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });
function fila(r) {
  const weekIds = JSON.parse(r.setmanes), paidWeeks = JSON.parse(r.pagades).filter((w) => weekIds.includes(w));
  return {
    id: r.id, baseId: r.base_id, row: r.fila, ts: diaMadrid.format(new Date(r.creat)), creat: r.creat, familia: r.familia, nenClau: r.nen_clau,
    nom: r.nom, tutor: r.tutor, email: r.email, telefon: r.telefon, edat: r.edat ?? "", setmanes: weekIds.join(", "), weekIds, paidWeeks,
    preu: r.preu, descompte: r.descompte, importPagat: r.pagat, preuRestant: Math.max(0, Math.round((r.preu - r.pagat) * 100) / 100),
    estat: estatPagament(r.preu, r.pagat, paidWeeks.length, weekIds.length), observacions: r.observacions, grups: JSON.parse(r.grups),
    rebutEnviat: r.rebut_enviat || "", sapNedar: r.neda, anullada: r.anullada || "", signatura: r.signatura ? "/api/fitxer/" + r.signatura : "",
    respostes: r.respostes   // text JSON: el desplega el navegador, així el servidor no hi gasta temps
  };
}
function resum(rows, setmanes, grups) {
  const k = { jugadors: rows.length, enviaments: new Set(rows.map((r) => r.baseId)).size, families: new Set(rows.map((r) => r.familia)).size, ingressos_total: 0, ingressos_cobrats: 0, ingressos_pendents: 0, preu_mitja: 0 };
  const dies = {}, edats = {}, pag = { Pagat: 0, Parcial: 0, Pendent: 0 }, desc = { rdb: 0, fn: 0, germa: 0, cap: 0 };
  let ambPreu = 0;
  for (const r of rows) {
    k.ingressos_total += r.preu; k.ingressos_cobrats += r.importPagat; k.ingressos_pendents += r.preuRestant;
    if (r.preu > 0) ambPreu++;
    pag[r.estat]++; dies[r.ts] = (dies[r.ts] || 0) + 1;
    if (r.edat !== "") edats[r.edat] = (edats[r.edat] || 0) + 1;
    const d = r.descompte, x = [/riudebitlles|club|rdb/i.test(d) && "rdb", /nombrosa/i.test(d) && "fn", /germ/i.test(d) && "germa"].filter(Boolean);
    (x.length ? x : ["cap"]).forEach((c) => desc[c]++);
  }
  for (const c of ["ingressos_total", "ingressos_cobrats", "ingressos_pendents"]) k[c] = Math.round(k[c]);
  k.preu_mitja = ambPreu ? Math.round(k.ingressos_total / ambPreu) : 0;
  return {
    kpis: k, payments: pag, discounts: desc, groups: grups, recent: [],
    weeks: setmanes.map((s) => ({ id: s.id, etiqueta: s.nom, fechas: s.dates, plazas: s.places, inscrits: s.inscrits, preu: s.preu, preu_reduit: s.preu_reduit, preu_club: s.preu_club, preu_club_reduit: s.preu_club_reduit })),
    perDay: Object.keys(dies).sort().map((d) => ({ date: d, count: dies[d] })),
    ages: Object.keys(edats).map(Number).sort((a, b) => a - b).map((a) => ({ age: a, count: edats[a] }))
  };
}
async function dades(env, p) {
  const c = await llegeixCampus(env, p.form);
  const [ajustos, forms, tot, cor] = await Promise.all([
    llegeixAjustos(env), formularis(env),
    c ? env.DB.prepare("SELECT * FROM inscripcions WHERE campus_id = ? ORDER BY fila DESC").bind(c.id).all() : { results: [] },
    env.DB.prepare("SELECT SUM(estat='error') AS errors, SUM(estat IN ('pendent','enviant')) AS pendents, MAX(CASE WHEN estat IN ('error','pendent') THEN error END) AS motiu FROM correus").first()
  ]);
  const files = tot.results.map(fila), rows = files.filter((r) => !r.anullada);
  return {
    ok: true, forms, overview: resum(rows, c?.setmanes || [], ajustos.grups), list: rows, anullades: files.filter((r) => r.anullada),
    preguntes: c ? c.preguntes.filter((q) => q.tipus !== "nota").map((q) => ({ id: q.id, etiqueta: q.etiqueta, tipus: q.tipus, bloc: q.bloc })) : [],
    correu: { configurat: correuConfigurat(env), errors: cor.errors || 0, pendents: cor.pendents || 0, motiu: cor.motiu || "" }
  };
}

/* ---- Canvis en una inscripció ---- */
async function una(env, p) {
  const r = await env.DB.prepare("SELECT * FROM inscripcions WHERE fila = ? AND campus_id = ?").bind(Number(p.row), p.form).first();
  if (!r) throw new ErrorApi(404, "Aquesta inscripció ja no hi és. Actualitza el panell.");
  return r;
}
const surt = (r) => { const f = fila(r); return { ok: true, id: f.id, row: f.row, nom: f.nom, tutor: f.tutor, email: f.email, telefon: f.telefon, edat: f.edat, estat: f.estat, preu: f.preu, descompte: f.descompte, importPagat: f.importPagat, preuRestant: f.preuRestant, observacions: f.observacions, weekIds: f.weekIds, setmanes: f.setmanes, paidWeeks: f.paidWeeks, grups: f.grups, sapNedar: f.sapNedar, respostes: f.respostes }; };

const positiu = (v, nom) => { const n = Number(String(v).replace(",", ".")); if (!Number.isFinite(n) || n < 0 || n > 1e6) throw new ErrorApi(422, `${nom} ha de ser un número positiu.`); return Math.round(n * 100) / 100; };

const importPagat = (preu, pagades, total) => total ? Math.round(preu * pagades / total) : 0;
async function pagament(env, p) {
  const r = await una(env, p), sets = JSON.parse(r.setmanes);
  const pag = sets.filter((w) => (p.weeks || []).includes(w));
  const pagat = importPagat(r.preu, pag.length, sets.length);
  return surt(await env.DB.prepare("UPDATE inscripcions SET pagades = ?, pagat = ? WHERE fila = ? RETURNING *").bind(JSON.stringify(pag), pagat, r.fila).first());
}
async function edita(env, p) {
  const r = await una(env, p), c = await llegeixCampus(env, p.form);
  const resp = JSON.parse(r.respostes), sent = [];
  for (const [id, v] of Object.entries(p.patch || {})) {
    const x = resp.find((y) => y.id === id);
    if (!x || x.tipus === "file") continue;
    const q = c.preguntes.find((y) => y.id === id) || { ...x, obligatoria: false };
    const valor = String(v ?? "").trim();
    // Des del panell es pot deixar buit o posar una opció antiga, però no un correu o una data impossibles.
    const e = ["email", "tel", "date", "number"].includes(q.tipus) ? errorResposta({ ...q, obligatoria: false }, valor) : "";
    if (e) throw new ErrorApi(422, `${x.etiqueta}: ${e}`);
    if (["nom_jugador", "email", "data_naixement"].includes(id) && !valor) throw new ErrorApi(422, `${x.etiqueta} no pot quedar buit.`);
    x.valor = valor.slice(0, 4000);
  }
  const val = (id, abans) => resp.find((x) => x.id === id)?.valor ?? abans;
  const nom = val("nom_jugador", r.nom), naix = val("data_naixement", r.naixement), email = String(val("email", r.email)).toLowerCase();
  const nif = String(val("nif", "")).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const setmanes = Array.isArray(p.weeks) ? c.setmanes.map((s) => s.id).filter((w) => p.weeks.includes(w)) : JSON.parse(r.setmanes);
  if (Array.isArray(p.weeks) && !setmanes.length && c.setmanes_obligatories) throw new ErrorApi(422, "Cal deixar almenys una setmana.");
  const pagades = JSON.parse(r.pagades).filter((w) => setmanes.includes(w));
  // En canviar setmanes, l'import pagat torna a ser la part que toca de les setmanes pagades.
  const pagat = Array.isArray(p.weeks) ? importPagat(p.preu == null || p.preu === "" ? r.preu : Number(p.preu) || 0, pagades.length, setmanes.length) : r.pagat;
  sent.push(env.DB.prepare(`UPDATE inscripcions SET respostes=?, nom=?, tutor=?, email=?, telefon=?, naixement=?, edat=?, neda=?, familia=?, nen_clau=?, setmanes=?, pagades=?, preu=?, descompte=?, pagat=?, observacions=? WHERE fila=? RETURNING *`)
    .bind(JSON.stringify(resp), nom, val("nom_tutor", r.tutor), email, val("telefon", r.telefon), naix, naix === r.naixement ? r.edat : edatDe(naix), val("sap_nedar", r.neda),
      nif ? "nif:" + nif : "email:" + email, clau(nom) + "|" + naix, JSON.stringify(setmanes), JSON.stringify(pagades),
      p.preu == null || p.preu === "" ? r.preu : positiu(p.preu, "El preu"), p.descompte == null ? r.descompte : String(p.descompte).slice(0, 200) || "-",
      p.importPagat == null || p.importPagat === "" ? pagat : positiu(p.importPagat, "L'import pagat"),
      p.observacions == null ? r.observacions : String(p.observacions).slice(0, 4000), r.fila));
  if (Array.isArray(p.weeks) && !r.anullada) {
    sent.push(env.DB.prepare("DELETE FROM ocupacio WHERE fila = ?").bind(r.fila));
    setmanes.forEach((w) => sent.push(env.DB.prepare("INSERT INTO ocupacio (fila,campus_id,setmana_id,forcat) VALUES (?,?,?,1)").bind(r.fila, r.campus_id, w)));
  }
  return surt((await env.DB.batch(sent))[0].results[0]);
}
async function grup(env, p) {
  const r = await una(env, p), g = JSON.parse(r.grups);
  if (p.color && !AJUSTOS_BASE.grups.some((x) => x.color === p.color)) throw new ErrorApi(422, "Aquest grup no existeix.");
  if (p.color) g[p.week] = p.color; else delete g[p.week];
  await env.DB.prepare("UPDATE inscripcions SET grups = ? WHERE fila = ?").bind(JSON.stringify(g), r.fila).run();
  return { ok: true, grups: g };
}
async function anulla(env, p) {
  const r = await una(env, p);
  await env.DB.batch([
    env.DB.prepare("UPDATE inscripcions SET anullada = ? WHERE fila = ?").bind(new Date().toISOString(), r.fila),
    env.DB.prepare("DELETE FROM ocupacio WHERE fila = ?").bind(r.fila)
  ]);
  return { ok: true };
}
async function recupera(env, p) {
  const r = await una(env, p);
  if (!r.anullada) return { ok: true };
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE inscripcions SET anullada = NULL WHERE fila = ?").bind(r.fila),
      ...JSON.parse(r.setmanes).map((w) => env.DB.prepare("INSERT INTO ocupacio (fila,campus_id,setmana_id,forcat) VALUES (?,?,?,?)").bind(r.fila, r.campus_id, w, p.forca ? 1 : 0))
    ]);
  } catch (e) {
    if (/SETMANA_PLENA/.test(e.message)) throw new ErrorApi(409, "Alguna de les seves setmanes ja és plena.", { motiu: "plena" });
    throw e;
  }
  return { ok: true };
}
/* Esborrat definitiu (dret de supressió): fila, documents i signatura si ningú més els fa servir. */
async function esborra(env, p) {
  const r = await una(env, p);
  if (!r.anullada) throw new ErrorApi(409, "Primer s'ha d'anul·lar.");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM inscripcions WHERE fila = ?").bind(r.fila),
    env.DB.prepare("DELETE FROM enviaments WHERE json_extract(resultat,'$.referencia') = ?").bind(r.base_id),
    env.DB.prepare("DELETE FROM correus WHERE per_a = ?1 AND NOT EXISTS (SELECT 1 FROM inscripcions WHERE email = ?1)").bind(r.email)
  ]);
  const ids = [...r.respostes.matchAll(/\/api\/fitxer\/([a-f0-9-]{36})/g)].map((m) => m[1]).concat(r.signatura || []);
  for (const id of ids) {
    const us = await env.DB.prepare("SELECT 1 FROM inscripcions WHERE signatura = ?1 OR instr(respostes, ?1) LIMIT 1").bind(id).first();
    if (!us) { await env.FITXERS.delete(id); await env.DB.prepare("DELETE FROM fitxers WHERE id = ?").bind(id).run(); }
  }
  return { ok: true };
}

/* ---- Correus ---- */
async function triades(env, p) {
  const { results } = await env.DB.prepare("SELECT * FROM inscripcions WHERE campus_id = ? AND anullada IS NULL AND fila IN (SELECT value FROM json_each(?))").bind(p.form, JSON.stringify((p.rows || []).map(Number))).all();
  return results;
}
const perCorreu = (rows) => { const m = new Map(); rows.filter((r) => r.email).forEach((r) => m.set(r.email, [...(m.get(r.email) || []), r])); return m; };
const perAlCorreu = (c) => (r) => {
  const ids = JSON.parse(r.setmanes);
  return { id: r.id, nom: r.nom, preu: r.preu, pagat: r.pagat, descompte: r.descompte, respostes: JSON.parse(r.respostes), setmanes: ids.map((w) => c.setmanes.find((s) => s.id === w) || { nom: w, dates: "" }) };
};
function exigeixCorreu(env) { if (!correuConfigurat(env)) throw new ErrorApi(503, "encara no hi ha cap servei de correu connectat."); }
async function encua(env, ctx, p, mena) {
  exigeixCorreu(env);
  const [c, ajustos] = await Promise.all([llegeixCampus(env, p.form), llegeixAjustos(env)]);
  let rows = await triades(env, p);
  const estat = (r) => estatPagament(r.preu, r.pagat, JSON.parse(r.pagades).length, JSON.parse(r.setmanes).length);
  if (mena === "reenvia") {
    if (!rows.length) throw new ErrorApi(404, "no s'ha trobat la inscripció.");
    rows = (await env.DB.prepare("SELECT * FROM inscripcions WHERE base_id = ? AND anullada IS NULL ORDER BY fila").bind(rows[0].base_id).all()).results;
    const a = rows[0].email;
    await posaCua(env, a, correuConfirmacio(ajustos, c, rows.map(perAlCorreu(c))), ajustos).run();
    ctx.waitUntil(enviaCua(env));
    return { ok: true, to: a };
  }
  if (mena === "recordatori") rows = rows.filter((r) => estat(r) !== "Pagat");
  else {
    // El rebut és de tota la família: hi entren els germans que també ho tenen tot pagat.
    const correus = [...new Set(rows.map((r) => r.email))];
    rows = (await env.DB.prepare("SELECT * FROM inscripcions WHERE campus_id = ? AND anullada IS NULL AND email IN (SELECT value FROM json_each(?))").bind(c.id, JSON.stringify(correus)).all()).results.filter((r) => estat(r) === "Pagat");
  }
  const g = perCorreu(rows), sent = [], ara = new Date().toISOString();
  for (const [a, l] of g) sent.push(posaCua(env, a, (mena === "rebut" ? correuRebut : correuRecordatori)(ajustos, c, l.map(perAlCorreu(c))), ajustos));
  if (mena === "rebut") sent.push(env.DB.prepare("UPDATE inscripcions SET rebut_enviat = ? WHERE fila IN (SELECT value FROM json_each(?))").bind(ara, JSON.stringify(rows.map((r) => r.fila))));
  if (sent.length) await env.DB.batch(sent);
  ctx.waitUntil(enviaCua(env));
  return { ok: true, sent: g.size, rows: rows.map((r) => r.fila) };
}

/* ---- Campus ---- */
async function idLliure(env, nom) {
  const base = clau(nom).replace(/\b(campus|casal|de|d|del|la|el|hoquei|t|les)\b/g, " ").trim().replace(/\s+/g, "-").slice(0, 40) || "campus";
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!(await env.DB.prepare("SELECT 1 FROM campus WHERE id = ?").bind(id).first())) return id;
  }
}
async function insereix(env, id, v) {
  const ara = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO campus (id,nom,estacio,obert,al_panell,config,creat,modificat) VALUES (?,?,?,?,?,?,?,?)").bind(id, v.nom, v.estacio, v.obert ? 1 : 0, v.al_panell ? 1 : 0, JSON.stringify(v.config), ara, ara),
    ...sentenciesSetmanes(env, id, v.setmanes)
  ]);
}
const campusEditor = async (env, id) => {
  const c = await llegeixCampus(env, id);
  if (!c) throw new ErrorApi(404, "Aquest campus ja no existeix.");
  return { ok: true, campus: c, nom_club: (await llegeixAjustos(env)).nom_club };
};
const ACCIONS = {
  admin_session: (env) => inici(env).then((x) => ({ ok: true, ...x })),
  admin_data: dades,
  admin_set_payment: pagament,
  admin_update_fields: edita,
  admin_set_group: grup,
  admin_cancel: anulla, admin_restore: recupera, admin_delete: esborra,
  admin_resend: (env, p, ctx) => encua(env, ctx, p, "reenvia"),
  admin_reminder: (env, p, ctx) => encua(env, ctx, p, "recordatori"),
  admin_receipt: (env, p, ctx) => encua(env, ctx, p, "rebut"),
  correus_reintenta: async (env, _p, ctx) => {
    exigeixCorreu(env);
    await env.DB.prepare("UPDATE correus SET estat='pendent', intents=0, creat=? WHERE estat='error' AND html <> ''").bind(new Date().toISOString()).run();
    ctx.waitUntil(enviaCua(env));
    return { ok: true };
  },
  campus_llista: async (env) => ({
    ok: true, campus: (await env.DB.prepare(`SELECT c.id, c.nom, c.estacio, c.obert, c.al_panell, json_extract(c.config,'$.textos.dates') AS dates,
      (SELECT COUNT(*) FROM setmanes s WHERE s.campus_id = c.id) AS setmanes, (SELECT COUNT(*) FROM inscripcions i WHERE i.campus_id = c.id AND i.anullada IS NULL) AS inscrits FROM campus c ORDER BY c.creat DESC`).all()).results
  }),
  campus_llegeix: (env, p) => campusEditor(env, p.id),
  campus_crea: async (env, p) => {
    const nom = String(p.nom || "").trim().slice(0, 100);
    if (!nom) throw new ErrorApi(422, "El campus necessita un nom.");
    let e = plantilla(nom);
    if (p.copia_de) {
      const c = await llegeixCampus(env, p.copia_de);
      if (!c) throw new ErrorApi(404, "El campus que vols copiar ja no existeix.");
      // El grup de WhatsApp és de l'edició anterior: millor buit que enviar les famílies al grup vell.
      e = { ...c, nom, obert: false, al_panell: true, textos: { ...c.textos, whatsapp: "", titol: c.textos.titol === c.nom ? nom : c.textos.titol } };
    }
    const id = await idLliure(env, nom);
    await insereix(env, id, validaCampus(e));
    return { ok: true, id };
  },
  campus_desa: async (env, p) => {
    const v = validaCampus(p.campus || {});
    const [abans, us] = await env.DB.batch([
      env.DB.prepare("SELECT versio FROM campus WHERE id = ?").bind(p.id),
      env.DB.prepare("SELECT DISTINCT w.value AS id FROM inscripcions i, json_each(i.setmanes) w WHERE i.campus_id = ? AND i.anullada IS NULL").bind(p.id)
    ]);
    if (!abans.results[0]) throw new ErrorApi(404, "Aquest campus ja no existeix.");
    if (abans.results[0].versio !== p.versio) throw new ErrorApi(409, "Aquest campus s'ha canviat des d'un altre dispositiu. Torna'l a obrir per veure'n l'última versió.");
    const queden = new Set(v.setmanes.map((s) => s.id)), perdudes = us.results.filter((r) => !queden.has(r.id));
    if (perdudes.length) throw new ErrorApi(409, "No es pot treure una setmana que ja té jugadors inscrits. Si no en vols més, posa-hi 0 places.");
    const r = await env.DB.batch([
      env.DB.prepare("UPDATE campus SET nom=?, estacio=?, obert=?, al_panell=?, config=?, versio=versio+1, modificat=? WHERE id=? AND versio=?")
        .bind(v.nom, v.estacio, v.obert ? 1 : 0, v.al_panell ? 1 : 0, JSON.stringify(v.config), new Date().toISOString(), p.id, p.versio),
      ...sentenciesSetmanes(env, p.id, v.setmanes)
    ]);
    if (!r[0].meta.changes) throw new ErrorApi(409, "Aquest campus s'ha canviat des d'un altre dispositiu. Torna'l a obrir.");
    return campusEditor(env, p.id);
  },
  campus_estat: async (env, p) => {
    if (!["obert", "al_panell"].includes(p.camp)) throw new ErrorApi(400, "Canvi desconegut.");
    if (p.camp === "obert" && p.valor) { const c = await llegeixCampus(env, p.id); if (c) comprovaObertura(c); }
    await env.DB.prepare(`UPDATE campus SET ${p.camp} = ?, versio = versio + 1 WHERE id = ?`).bind(p.valor ? 1 : 0, p.id).run();
    return { ok: true };
  },
  campus_esborra: async (env, p) => {
    if (await env.DB.prepare("SELECT 1 FROM inscripcions WHERE campus_id = ? LIMIT 1").bind(p.id).first())
      throw new ErrorApi(409, "Aquest campus té inscripcions guardades i no es pot eliminar. Tanca'l i treu-lo del panell.");
    await env.DB.batch([env.DB.prepare("DELETE FROM setmanes WHERE campus_id = ?").bind(p.id), env.DB.prepare("DELETE FROM campus WHERE id = ?").bind(p.id)]);
    return { ok: true };
  },
  campus_vista: async (env, p) => {
    // Previsualització: passa pel mateix filtre que el formulari de veritat.
    const v = validaCampus({ ...p.campus, obert: false });
    return { ok: true, campus: campusPublic({ id: p.id, ...v, ...v.config, obert: true }, await llegeixAjustos(env)) };
  },
  ajustos_llegeix: async (env) => ({ ok: true, ajustos: await llegeixAjustos(env), correu: correuConfigurat(env) }),
  ajustos_desa: async (env, p) => {
    const a = p.ajustos || {}, t = (v, m) => String(v ?? "").trim().slice(0, m);
    const nou = { nom: t(a.nom, 100) || AJUSTOS_BASE.nom, lema: t(a.lema, 100), email_contacte: t(a.email_contacte, 150), nom_club: t(a.nom_club, 80) || AJUSTOS_BASE.nom_club, grups: [] };
    if (nou.email_contacte && !correuValid(nou.email_contacte)) throw new ErrorApi(422, "El correu de contacte no sembla correcte.");
    for (const g of AJUSTOS_BASE.grups) {
      const x = (a.grups || []).find((y) => y.color === g.color) || g, min = Number(x.min), max = Number(x.max);
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 99 || min > max) throw new ErrorApi(422, `Les edats del grup ${g.color} no són correctes.`);
      nou.grups.push({ color: g.color, min, max });
    }
    await env.DB.prepare("INSERT INTO ajustos (clau,valor) VALUES ('general',?) ON CONFLICT (clau) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify(nou)).run();
    return { ok: true, ajustos: nou };
  }
};

export async function apiPanell(req, env, ctx) {
  if (!/^application\/json/.test(req.headers.get("Content-Type") || "")) throw new ErrorApi(415, "Petició no permesa.");
  const p = await req.json().catch(() => ({}));
  if (p.action === "admin_login") return entra(req, env, p);
  const s = await sessio(req, env);
  if (p.action === "admin_logout") {
    if (s) await env.DB.prepare("DELETE FROM sessions WHERE hash = ?").bind(s).run();
    return json({ ok: true }, 200, { "Set-Cookie": galeta(req, "", 0) });
  }
  if (!s) throw new ErrorApi(401, "unauthorized");
  const f = Object.hasOwn(ACCIONS, p.action) && ACCIONS[p.action];
  if (!f) throw new ErrorApi(400, "Acció desconeguda.");
  return json(await f(env, p, ctx));
}

export async function serveixFitxer(req, env, id) {
  if (!(await sessio(req, env))) throw new ErrorApi(401, "Cal entrar al panell per veure aquest document.");
  const [o, f] = await Promise.all([env.FITXERS.get(id), env.DB.prepare("SELECT nom, mime FROM fitxers WHERE id = ?").bind(id).first()]);
  if (!o || !f) throw new ErrorApi(404, "Aquest document ja no hi és.");
  return new Response(o.body, { headers: {
    "Content-Type": f.mime, "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(f.nom)}`, "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; object-src 'self'; plugin-types application/pdf"
  } });
}

/* Comprovant per imprimir o desar com a PDF des del navegador. */
export async function comprovant(req, env, fila_) {
  if (!(await sessio(req, env))) return Response.redirect(new URL("/admin", req.url).href, 302);
  const r = await env.DB.prepare("SELECT i.*, c.nom AS campus FROM inscripcions i JOIN campus c ON c.id = i.campus_id WHERE fila = ?").bind(fila_).first();
  if (!r) throw new ErrorApi(404, "Aquesta inscripció ja no hi és.");
  const [c, a] = await Promise.all([llegeixCampus(env, r.campus_id), llegeixAjustos(env)]);
  const f = fila(r), resp = JSON.parse(r.respostes);
  const taula = (l) => `<table>${l.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
  const sec = (t, b) => { const l = resp.filter((x) => x.bloc === b && x.tipus !== "nota").map((x) => [x.etiqueta, valorText(x) || "—"]); return l.length ? `<h2>${t}</h2>${taula(l)}` : ""; };
  const sets = f.weekIds.map((w) => { const s = c.setmanes.find((x) => x.id === w); return s ? s.nom + (s.dates ? ` (${s.dates})` : "") : w; }).join(", ");
  return new Response(`<!DOCTYPE html><html lang="ca"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.nom)} · ${esc(r.campus)}</title><link rel="stylesheet" href="/comprovant.css"></head><body>
<button id="imprimeix">Imprimeix o desa com a PDF</button>
<header><p>${esc(a.nom)}</p><h1>${esc(r.nom)}</h1><p>${esc(r.campus)} · Ref. ${esc(r.id)} · ${dataCurta(f.ts)}</p></header>
<h2>Inscripció</h2>${taula([["Setmanes", sets || "—"], ["Preu", euros(r.preu)], ["Descompte", r.descompte], ["Pagat", euros(r.pagat)], ["Pendent", euros(f.preuRestant)]])}
${sec("Jugador/a", "jugador")}${sec("Família", "familia")}${sec("Autoritzacions", "signar")}
${r.signatura ? `<h2>Signatura</h2><img src="/api/fitxer/${esc(r.signatura)}" alt="Signatura">` : ""}
<script src="/comprovant.js"></script></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'" } });
}
