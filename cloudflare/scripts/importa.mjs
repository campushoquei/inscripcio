/* Passa l'Excel actual (Google Sheets → Fitxer → Baixa → .xlsx) a la base de dades nova.
     node scripts/importa.mjs dades/inscripcions.xlsx
   Escriu dades/importacio.sql (no toca cap base de dades) i ensenya un resum per comparar.
   Es pot carregar més d'una vegada: substitueix els campus que porta i no en duplica cap fila.
   La carpeta dades/ no es puja mai a GitHub: hi ha dades de menors. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { clau } from "../public/comu.js";
import { plantilla, validaCampus, AJUSTOS_BASE } from "../src/campus.js";

const fitxer = process.argv[2];
if (!fitxer) { console.error("Falta el fitxer: node scripts/importa.mjs dades/inscripcions.xlsx"); process.exit(1); }

/* ---- Lectura de l'xlsx ---- */
const zip = unzipSync(new Uint8Array(readFileSync(fitxer))), xml = (p) => (zip[p] ? strFromU8(zip[p]) : "");
const des = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (t, c) => c[0] === "#" ? String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[c] ?? t);
const textos = (s) => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => des(m[1])).join("");
const compartits = [...xml("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));
const rels = Object.fromEntries([...xml("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s[^>]*>/g)].map(([t]) => [t.match(/\sId="([^"]+)"/)[1], t.match(/Target="([^"]+)"/)[1]]));
const fulls = {};
for (const [t] of xml("xl/workbook.xml").matchAll(/<sheet\s[^>]*>/g)) {
  const files = [], s = xml("xl/" + rels[t.match(/r:id="([^"]+)"/)[1]].replace(/^\/?(xl\/)?/, ""));
  for (const [, r, cos] of s.matchAll(/<row\s[^>]*?r="(\d+)"[^>]*?>([\s\S]*?)<\/row>/g)) {
    const f = (files[r - 1] = []);
    for (const [, at, c] of cos.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...at.match(/r="([A-Z]+)/)[1]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1, tip = at.match(/\bt="(\w+)"/)?.[1], v = c?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      f[col] = tip === "s" ? compartits[+v] : tip === "inlineStr" ? textos(c) : v == null ? "" : tip === "b" ? v === "1" : tip === "str" || tip === "e" ? des(v) : Number(v);
    }
  }
  fulls[des(t.match(/\sname="([^"]+)"/)[1])] = files;
}
const taula = (nom) => { const [cap, ...f] = fulls[nom] || [[]], h = Array.from(cap || [], (x) => String(x ?? "").trim()); return { cap: h, files: f.filter((r) => r?.some((x) => x !== "" && x != null)).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ""]).filter(([k]) => k))) }; };

/* ---- Conversions ---- */
const str = (v) => String(v ?? "").trim(), cert = (v) => /^(true|sí|si|x|1|yes)$/i.test(str(v));
const num = (v) => { if (typeof v === "number") return v; const m = str(v).replace(/[€\s]/g, "").replace(",", "."); return m && Number.isFinite(+m) ? +m : null; };
const avisos = [];
function data(v) {
  // A l'Excel una data és un número de dies des del 30/12/1899.
  if (typeof v === "number" && v > 1000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5)).toISOString();
  const s = str(v); let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T12:00:00.000Z`;
  m = s.match(/^\d{4}-\d\d-\d\d/); return m ? m[0] + "T12:00:00.000Z" : "";
}
const dia = (v) => data(v).slice(0, 10);
// La data i hora de l'Excel és hora d'aquí; es desa en hora universal.
function hora(v) {
  const l = data(v); if (!l) return "";
  const h = +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date(l)) - new Date(l).getUTCHours();
  return new Date(+new Date(l) - ((h + 24) % 24) * 36e5).toISOString();
}
const deForm = (r, id) => { const f = str(r.form || r.Form); return !f || f === id; };
const slug = (s) => clau(s).replace(/ /g, "-").slice(0, 40) || "campus";
const q = (v) => v == null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/\0/g, "").replace(/'/g, "''")}'`;

/* ---- Campus ---- */
const formularis = taula("Formularios").files.filter((r) => str(r.id || r.vs)).map((r) => {
  const id = str(r.id || r.vs), hab = str(r.habilitado) === "" || cert(r.habilitado);
  return { id, nom: str(r.nombre) || id, estacio: str(r.estacio).toLowerCase(), panell: str(r.dashboard_activo) === "" ? hab : cert(r.dashboard_activo), full: str(r.hoja) || "Inscripciones_" + id.replace(/[^\w-]+/g, "_") };
});
const usats = new Set(formularis.map((f) => f.full));
// Pestanyes d'anys anteriors que ja no són a "Formularios": també es conserven.
for (const [nom] of Object.entries(fulls)) {
  const { cap, files } = taula(nom);
  if (!cap.includes("ID") || !cap.includes("Timestamp") || /_Historial$/.test(nom) || usats.has(nom) || !files.length) continue;
  formularis.push({ id: slug(nom.replace(/^Inscripciones_?/, "") || "inscripcions-antigues"), nom: nom.replace(/^Inscripciones_?/, "").replace(/_/g, " ") || "Inscripcions antigues", panell: false, full: nom, antic: true });
}
const ajust = (id) => { const o = {}, p = {}; taula("Ajustes").files.forEach((r) => { const k = str(r.Clave || r.clave), f = str(r.form || r.Form); if (!k || k === "admin_pin") return; if (!f) o[k] = r.Valor ?? r.valor; else if (f === id) p[k] = r.Valor ?? r.valor; }); return { ...o, ...p }; };
const blocDe = (f) => /^(aut_|drets_|nota_lopd)/i.test(f.id) || /autoritz|protecci/i.test(f.grupo) ? "signar" : f.tipo === "file" || /jugador|nen|infant|document/i.test(f.grupo) ? "jugador" : "familia";

const sql = [], resum = [], refs = new Set(), idsCampus = new Set();
for (const f of formularis) {
  let id = slug(f.id); while (idsCampus.has(id)) id += "-2"; idsCampus.add(id);
  const a = ajust(f.id), t = (k) => str(a[k]), base = plantilla(f.nom);
  const setmanes = taula("Semanas").files.filter((r) => str(r.id) && !f.antic && deForm(r, f.id)).map((r) => ({
    id: str(r.id), nom: str(r.etiqueta) || str(r.id), dates: str(r.fechas), places: num(r.plazas), mostra_places: !/^(no|false|0)$/i.test(str(r.mostrar_plazas)),
    preu: num(r.precio), preu_reduit: num(r.precio_dto), preu_club: num(r.precio_rdb), preu_club_reduit: num(r.precio_rdb_dto)
  }));
  const { cap, files } = taula(f.full), hist = taula(f.full + "_Historial").files;
  if (!setmanes.length) cap.filter((c) => /^S\d+$/i.test(c)).forEach((c) => setmanes.push({ id: c, nom: c.replace(/^S/i, "Setmana "), dates: "", places: null, mostra_places: true }));
  let preguntes = taula("Campos").files.filter((r) => str(r.id) && deForm(r, f.id)).sort((x, y) => (num(x.orden) || 0) - (num(y.orden) || 0)).map((r) => {
    const vell = str(r.tipo) || "text", tipus = vell === "nota" && str(r.id) === "drets_imatge" ? "accepta" : vell, x = { id: str(r.id), grupo: str(r.grupo), tipo: tipus };
    return { id: x.id, etiqueta: str(r.etiqueta) || x.id, tipus, bloc: blocDe(x), opcions: tipus === "file" ? [] : str(r.opciones).split("|").map((o) => o.trim()).filter(Boolean), obligatoria: cert(r.obligatorio) || tipus === "accepta" || str(r.id) === "targeta_sanitaria", activa: true, apartat: str(r.grupo), ajuda: str(r.ayuda), exemple: str(r.placeholder) };
  }).filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i);
  if (!preguntes.length) preguntes = base.preguntes;
  for (const b of base.preguntes) if (["nom_jugador", "data_naixement", "nom_tutor", "telefon", "email"].includes(b.id)) {
    const e = preguntes.find((p) => p.id === b.id);
    if (!e) { preguntes.unshift(b); avisos.push(`${f.nom}: s'hi ha afegit la pregunta «${b.etiqueta}».`); } else e.tipus = b.tipus;
  }
  const origen = new Map(preguntes.map((p) => { const vell = p.id; p.id = p.id.toLowerCase().replace(/[^a-z0-9_]+/g, "_"); return [p.id, vell]; }));
  const c = {
    ...base, nom: f.nom, estacio: f.estacio || "estiu", obert: false, al_panell: f.panell, setmanes, preguntes, setmanes_obligatories: str(a.semanas_obligatorias) === "" || cert(a.semanas_obligatorias),
    textos: { ...base.textos, etiqueta: t("lema"), titol: t("hero_titulo") || f.nom, intro: t("intro"), dates: t("hero_dates"), horari: t("hero_horari"), edats: t("hero_edats"), lloc: t("hero_lloc"), setmanes_titol: t("setmanes_titulo") || base.textos.setmanes_titol, setmanes_nota: t("setmanes_info"),
      boto: t("texto_boton") || base.textos.boto, consentiment: t("consentimiento") || base.textos.consentiment, exit: t("mensaje_exito") || base.textos.exit, whatsapp: t("whatsapp_link"), correu_assumpte: t("email_asunto"), correu_intro: t("email_intro"), recordatori_intro: t("email_recordatori_intro"), rebut_intro: t("email_rebut_intro") }
  };
  let v;
  for (;;) try { v = validaCampus(c); break; } catch (e) {
    // Un enllaç mal escrit no ha d'aturar tota la importació.
    if (/WhatsApp/.test(e.message) && c.textos.whatsapp) { avisos.push(`${f.nom}: l'enllaç de WhatsApp no és correcte i s'ha deixat buit.`); c.textos.whatsapp = ""; continue; }
    console.error(`No es pot importar «${f.nom}»: ${e.message}`); process.exit(1);
  }
  const ara = new Date().toISOString();
  for (const x of ["ocupacio", "inscripcions", "setmanes"]) sql.push(`DELETE FROM ${x} WHERE campus_id=${q(id)};`);
  sql.push(`INSERT OR REPLACE INTO campus (id,nom,estacio,obert,al_panell,config,creat,modificat) VALUES (${[id, v.nom, v.estacio, 0, v.al_panell ? 1 : 0, JSON.stringify(v.config), ara, ara].map(q)});`);
  v.setmanes.forEach((s) => sql.push(`INSERT INTO setmanes (campus_id,id,ordre,nom,dates,places,mostra_places,preu,preu_reduit,preu_club,preu_club_reduit) VALUES (${[id, s.id, s.ordre, s.nom, s.dates, s.places, s.mostra_places, s.preu, s.preu_reduit, s.preu_club, s.preu_club_reduit].map(q)});`));

  /* ---- Inscripcions (i l'historial, com a anul·lades) ---- */
  const internes = new Set(["Timestamp", "ID", "Formulario", "Edat", "Setmanes", "Preu", "Descompte", "Estat", "Setmanes pagades", "Import pagat", "Preu restant", "Observacions", "Grups", "Signatura", "Rebut enviat", "Arxivada", "", ...v.setmanes.map((s) => s.id)]);
  const r = { Campus: f.nom, inscrits: 0, anullades: 0, preu: 0, pagat: 0 };
  for (const [row, arx] of [...files.map((x) => [x, false]), ...hist.map((x) => [x, true])]) {
    if (!str(row.ID)) continue;
    const vistes = new Set(), resp = [];
    for (const p of v.config.preguntes) {
      if (p.tipus === "nota") continue;
      const k = [origen.get(p.id), p.etiqueta].find((x) => x in row); if (k) vistes.add(k);
      const x = k ? row[k] : ""; resp.push({ id: p.id, etiqueta: p.etiqueta, tipus: p.tipus, opcions: p.opcions, bloc: p.bloc, valor: p.tipus === "date" ? dia(x) || str(x) : p.tipus === "file" ? str(x).split(/\s+/).join("\n") : x === true ? "Sí" : x === false ? "No" : str(x) });
    }
    // Columnes que ja no són al formulari però tenen contingut: es conserven igualment.
    for (const [k, x] of Object.entries(row)) if (!internes.has(k) && !vistes.has(k) && str(x)) resp.push({ id: "antic_" + clau(k).replace(/ /g, "_"), etiqueta: k, tipus: /^https?:/.test(str(x)) ? "file" : "text", opcions: [], bloc: "jugador", valor: x === true ? "Sí" : str(x) });
    const val = (i) => resp.find((y) => y.id === i)?.valor || "", nif = val("nif").toUpperCase().replace(/[^A-Z0-9]/g, ""), email = val("email").toLowerCase();
    const sets = v.setmanes.map((s) => s.id).filter((s) => num(row[s]) === 1 || row[s] === true), pag = str(row["Setmanes pagades"]).split(",").map((s) => s.trim()).filter((s) => sets.includes(s));
    const grups = Object.fromEntries(str(row.Grups).split(/[;,]/).map((p) => p.split(":").map((s) => s.trim())).filter((p) => p.length === 2 && AJUSTOS_BASE.grups.some((g) => g.color === p[1].toLowerCase())).map(([w, g]) => [w, g.toLowerCase()]));
    let ref = str(row.ID); const bas = ref.replace(/-\d+$/, "");
    if (refs.has(ref)) { let n = 2; while (refs.has(`${ref}-r${n}`)) n++; avisos.push(`La referència ${ref} estava repetida; una passa a dir-se ${ref}-r${n}.`); ref += `-r${n}`; }
    refs.add(ref);
    const preu = num(row.Preu) || 0, imp = num(row["Import pagat"]), pagat = imp ?? (sets.length ? Math.round(preu * pag.length / sets.length) : 0), creat = hora(row.Timestamp) || ara, sig = str(row.Signatura);
    if (sig) resp.push({ id: "signatura_antiga", etiqueta: "Signatura", tipus: "file", opcions: [], bloc: "signar", valor: sig });
    if (!val("nom_jugador")) avisos.push(`${f.nom}: la inscripció ${ref} no té nom.`);
    const edat = num(row.Edat);
    sql.push(`INSERT INTO inscripcions (id,base_id,campus_id,creat,familia,nen_clau,nom,tutor,email,telefon,naixement,edat,neda,respostes,setmanes,pagades,preu,descompte,pagat,observacions,grups,rebut_enviat,anullada) VALUES (${[ref, bas, id, creat, nif ? "nif:" + nif : email ? "email:" + email : "ref:" + bas, clau(val("nom_jugador")) + "|" + val("data_naixement"), val("nom_jugador"), val("nom_tutor"), email, val("telefon"), val("data_naixement"), edat, val("sap_nedar"),
      JSON.stringify(resp), JSON.stringify(sets), JSON.stringify(pag), preu, str(row.Descompte) || "-", pagat, str(row.Observacions), JSON.stringify(grups), hora(row["Rebut enviat"]) || str(row["Rebut enviat"]) || null, arx ? hora(row.Arxivada) || ara : null].map(q)});`);
    if (!arx) sets.forEach((s) => sql.push(`INSERT INTO ocupacio (fila,campus_id,setmana_id,forcat) SELECT fila,${q(id)},${q(s)},1 FROM inscripcions WHERE id=${q(ref)};`));
    if (arx) r.anullades++; else { r.inscrits++; r.preu += preu; r.pagat += pagat; }
  }
  resum.push(r);
}
const g = ajust(""), grups = str(g.grups_edats).split(/[;,]/).map((p) => p.match(/(\w+)\s*:\s*(\d+)\s*-\s*(\d+)/)).filter(Boolean).map((m) => ({ color: m[1].toLowerCase(), min: +m[2], max: +m[3] }));
sql.push(`INSERT OR REPLACE INTO ajustos (clau,valor) VALUES ('general',${q(JSON.stringify({ ...AJUSTOS_BASE, nom: str(g.nombre_campus) || AJUSTOS_BASE.nom, lema: str(g.club) || AJUSTOS_BASE.lema, email_contacte: str(g.email_contacto), grups: AJUSTOS_BASE.grups.map((b) => grups.find((x) => x.color === b.color) || b) }))});`);
mkdirSync("dades", { recursive: true });
writeFileSync("dades/importacio.sql", sql.join("\n") + "\n");
console.table(resum); avisos.forEach((x) => console.log("Avís: " + x));
console.log("\nCompara aquests números amb el panell actual. Si quadren, carrega dades/importacio.sql (vegeu README). Tots els campus entren tancats.");
