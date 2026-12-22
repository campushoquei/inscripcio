/* Proves de punta a punta contra el servidor real (wrangler dev) amb una base de dades buida.
   Els correus van a un pont de mentida: no surt res a l'exterior. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { unzipSync, strFromU8 } from "fflate";
import { preuJugador, nifValid, telefonValid, errorResposta, edatDe } from "../public/comu.js";
import { xlsx } from "../public/xlsx.js";

const PORT = 8791, U = `http://localhost:${PORT}`, PONT = 8792, CONTRASENYA = "prova-prova-prova";
const dir = mkdtempSync(join(tmpdir(), "campus-")), correus = [];
let srv, pont, galeta = "", falla = false, nIp = 1;

const crida = async (cami, cos, cap = {}) => {
  const r = await fetch(U + cami, { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": `10.0.0.${nIp++ % 250}`, ...cap }, body: typeof cos === "string" || cos instanceof Uint8Array ? cos : JSON.stringify(cos) });
  return { estat: r.status, cap: r.headers, ...(await r.json()) };
};
const panell = (action, o = {}) => crida("/api/panell", { action, form: "prova", ...o }, { Cookie: galeta });
const espera = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };

// PNG petit però vàlid i prou gran per passar per signatura
const png = (() => { const b = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), deflateSync(Buffer.from(Array.from({ length: 900 }, (_, i) => (i * 7919) % 251)))]); return "data:image/png;base64," + b.toString("base64"); })();
let n = 0;
const familia = (o = {}) => ({ nom_tutor: "Marta Prova", nif: "12345678Z", telefon: "600 123 123", email: "marta@example.com", adreca: "C/ Major 1", codi_postal: "08776", poblacio: "Sant Pere", aut_activitat: "Sí", aut_vehicle: "Sí", drets_imatge: "No", ...o });
const nen = (o = {}, r = {}) => ({ respostes: { nom_jugador: `Nen Prova ${++n}`, data_naixement: "2017-05-04", sap_nedar: "Sí", aut_medicacio: "Sí", ...r }, setmanes: ["S1"], club: false, nombrosa: false, fitxers: {}, ja_entregat: {}, ...o });
const envia = (jugadors, o = {}) => crida("/api/inscripcio", { enviament: crypto.randomUUID(), campus: "prova", familia: familia(o.fam), jugadors, consentiment: true, signatura: png, total: 9999, temps: 9000, web: "", ...o });
const llista = async () => (await panell("admin_data")).list;
async function configura(canvi) {
  const { campus } = await panell("campus_llegeix", { id: "prova" });
  canvi(campus);
  return panell("campus_desa", { id: "prova", versio: campus.versio, campus });
}

before(async () => {
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", dir], { stdio: "pipe" });
  pont = createServer((q, s) => { let b = ""; q.on("data", (x) => (b += x)).on("end", () => { if (!falla) correus.push(JSON.parse(b)); s.end(JSON.stringify(falla ? { ok: false, error: "fora de servei" } : { ok: true })); }); }).listen(PONT);
  srv = spawn("npx", ["wrangler", "dev", "--port", PORT, "--persist-to", dir, "--test-scheduled", "--var", `CONTRASENYA:${CONTRASENYA}`, "--var", `CORREU_URL:http://localhost:${PONT}`, "--var", "CORREU_CLAU:x"], { stdio: "ignore", detached: true });
  assert.ok(await espera(() => fetch(U + "/comu.js").then((r) => r.ok, () => false), 60000), "el servidor no arrenca");
});
after(() => { try { process.kill(-srv.pid); } catch {} pont.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

test("regles de preu", () => {
  const s = [1, 2, 3].map((id) => ({ id, preu: 100, preu_reduit: 80, preu_club: 70, preu_club_reduit: 60 })), p = (o) => preuJugador({ setmanes: s, ...o }).total;
  assert.equal(p({}), 260); assert.equal(p({ germa: true }), 240); assert.equal(p({ nombrosa: true }), 240);
  assert.equal(p({ club: true }), 190); assert.equal(p({ club: true, nombrosa: true, germa: true }), 180);
  const buit = [{ id: 1, preu: 90, preu_reduit: null, preu_club: null, preu_club_reduit: null }];
  for (const o of [{}, { germa: true }, { club: true }, { nombrosa: true }]) assert.equal(preuJugador({ setmanes: buit, ...o }).total, 90);
  assert.equal(preuJugador({ setmanes: [{ id: 1, preu: 90, preu_reduit: null, preu_club: 0, preu_club_reduit: null }], club: true }).total, 0, "0 € vol dir gratis, no buit");
});
test("NIF, telèfon i dates", () => {
  assert.ok(nifValid("12345678z")); assert.ok(nifValid("X1234567L")); assert.ok(!nifValid("12345678A")); assert.ok(!nifValid("1234567Z"));
  assert.ok(telefonValid("+34 600 12 31 23")); assert.ok(telefonValid("+33 612345678")); assert.ok(!telefonValid("60012312"));
  const d = { id: "x", tipus: "date", obligatoria: true };
  assert.ok(errorResposta(d, "2017-02-30")); assert.equal(errorResposta(d, "2017-02-28"), "");
  assert.equal(edatDe("2017-07-10", new Date(2027, 6, 9)), 9); assert.equal(edatDe("2017-07-10", new Date(2027, 6, 10)), 10);
});
test("Excel: es pot obrir i el text no s'executa", async () => {
  const z = unzipSync(new Uint8Array(await xlsx([["A", "B"], ["=1+1", 5], ["<&\"", ""]]).arrayBuffer()));
  const full = strFromU8(z["xl/worksheets/sheet1.xml"]);
  assert.match(full, /inlineStr" s="2"><is><t xml:space="preserve">=1\+1/); assert.ok(!full.includes("<f>")); assert.match(full, /&lt;&amp;/);
});

test("sense sessió no es veu res", async () => {
  assert.equal((await panell("admin_data")).estat, 401);
  assert.equal((await fetch(U + "/api/fitxer/" + crypto.randomUUID())).status, 401);
  assert.equal((await fetch(U + "/comprovant/1", { redirect: "manual" })).status, 302);
  assert.equal((await crida("/api/panell", { action: "admin_login", pin: "dolenta" })).estat, 401);
  assert.equal((await crida("/api/panell", { action: "admin_login", pin: CONTRASENYA }, { Origin: "https://altra.example" })).estat, 403);
  const r = await crida("/api/panell", { action: "admin_login", pin: CONTRASENYA });
  assert.equal(r.estat, 200);
  const g = r.cap.get("set-cookie"); assert.match(g, /HttpOnly/); assert.match(g, /SameSite=Strict/);
  galeta = g.split(";")[0];
});
test("bloqueig per connexió després de 8 errors, sense afectar els altres", async () => {
  const ip = { "CF-Connecting-IP": "10.9.9.9" }; let u;
  for (let i = 0; i < 9; i++) u = await crida("/api/panell", { action: "admin_login", pin: "x" }, ip);
  assert.equal(u.estat, 429);
  assert.equal((await panell("admin_session")).estat, 200);
});

test("crear i configurar un campus; el formulari públic en surt", async () => {
  const c = await panell("campus_crea", { nom: "Campus Prova" });
  assert.equal(c.id, "prova");
  assert.match(await (await fetch(U + "/")).text(), /"tancat"/);
  assert.equal((await configura((c) => { c.obert = true; })).estat, 422, "no s'obre amb el text legal a mig fer");
  assert.equal((await panell("campus_estat", { id: "prova", camp: "obert", valor: true })).estat, 422);
  const r = await configura((c) => {
    c.obert = true; c.preguntes.find((p) => p.id === "nota_lopd").ajuda = "Text legal de prova";
    c.preguntes.find((p) => p.id === "targeta_sanitaria").activa = false;
    c.setmanes = [1, 2].map((i) => ({ id: "S" + i, nom: "Setmana " + i, dates: "", places: i === 1 ? 50 : 3, mostra_places: true, preu: 100, preu_reduit: 80, preu_club: 70, preu_club_reduit: 60 }));
  });
  assert.equal(r.estat, 200, r.error);
  const h = await (await fetch(U + "/")).text();
  assert.match(h, /Campus Prova/); assert.ok(!h.includes("targeta_sanitaria"), "una pregunta apagada no surt"); assert.ok(!h.includes("{{"));
});
test("dos canvis alhora: el segon no trepitja el primer", async () => {
  const { campus } = await panell("campus_llegeix", { id: "prova" });
  assert.equal((await panell("campus_desa", { id: "prova", versio: campus.versio, campus })).estat, 200);
  assert.equal((await panell("campus_desa", { id: "prova", versio: campus.versio, campus })).estat, 409);
});

test("inscripció de dos germans: preu, correu i resposta tal com s'ha escrit", async () => {
  const r = await envia([nen({ setmanes: ["S2", "S1"] }, { info_medica: "=cmd|' /C calc'!A0" }), nen({ club: true })]);
  assert.equal(r.estat, 200, JSON.stringify(r)); assert.equal(r.total, 180 + 60);
  const l = await llista(); assert.equal(l.length, 2);
  const a = l.find((x) => x.id === r.referencia); assert.deepEqual(a.weekIds, ["S1", "S2"]); assert.equal(a.preu, 180);
  assert.equal(JSON.parse(a.respostes).find((x) => x.id === "info_medica").valor, "=cmd|' /C calc'!A0");
  assert.match(l.find((x) => x !== a).descompte, /Riudebitlles, Germà/);
  assert.ok(await espera(() => correus.length === 1)); assert.equal(correus[0].per_a, "marta@example.com"); assert.match(correus[0].text, /Preu: 180\s€[^]*Preu: 60\s€/);
});
test("una segona inscripció de la mateixa família no esborra la primera i compta com a germà", async () => {
  const r = await envia([nen()]);
  assert.equal(r.total, 80); assert.equal((await llista()).length, 3);
});
test("el mateix nen no s'inscriu dues vegades i el reintent no duplica", async () => {
  const x = nen(), id = crypto.randomUUID();
  const a = await envia([x], { enviament: id }), b = await envia([x], { enviament: id });
  assert.equal(a.referencia, b.referencia);
  const c = await envia([x]); assert.equal(c.estat, 422); assert.match(c.errors[0].missatge, /Ja tenim/);
});
test("el servidor torna a comprovar-ho tot", async () => {
  const dolent = async (j, o, camp) => { const r = await envia([j], o); assert.equal(r.estat, 422); assert.ok(r.errors.some((e) => e.camp === camp), camp + JSON.stringify(r.errors)); };
  await dolent(nen({}, { nom_jugador: "" }), {}, "nom_jugador");
  await dolent(nen({ setmanes: [] }), {}, "setmanes"); await dolent(nen({ setmanes: ["S9"] }), {}, "setmanes");
  await dolent(nen(), { fam: { nif: "12345678A" } }, "nif"); await dolent(nen(), { fam: { drets_imatge: "potser" } }, "drets_imatge");
  await dolent(nen(), { consentiment: false }, "consentiment"); await dolent(nen(), { signatura: "" }, "signatura");
  assert.equal((await envia([nen()], { web: "soc un robot" })).estat, 400); assert.equal((await envia([nen()], { temps: 100 })).estat, 400);
  const p = await envia([nen()], { total: 10, fam: { nif: "", email: "x@example.com" } }); assert.equal(p.estat, 422);
});
test("l'última plaça: vuit famílies alhora i no se'n passa cap", async () => {
  const nifs = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => String(i).padStart(8, "0") + "TRWAGMYFPDXBNJZSQVHLCKE"[i % 23]);
  const r = await Promise.all(nifs.map((nif, i) => envia([nen({ setmanes: ["S2"] })], { fam: { nif, email: `f${i}@example.com` } })));
  assert.equal(r.filter((x) => x.estat === 200).length, 2);   // 3 places i ja n'hi havia una d'ocupada
  assert.ok(r.filter((x) => x.estat !== 200).every((x) => x.estat === 409 && x.motiu === "places"));
  assert.equal((await llista()).filter((x) => x.weekIds.includes("S2")).length, 3);
});

test("fitxers: només fotos i PDF, privats, i la targeta es reaprofita només amb les dades bones", async () => {
  await configura((c) => { c.preguntes.find((p) => p.id === "targeta_sanitaria").activa = true; });
  assert.equal((await crida("/api/fitxer?campus=prova&nom=x.html", "<script>alert(1)</script>")).estat, 415);
  const f = await crida("/api/fitxer?campus=prova&nom=targeta.pdf", "%PDF-1.4 prova"); assert.equal(f.estat, 200);
  const x = nen({ fitxers: { targeta_sanitaria: [f.id] } }), r = await envia([x]); assert.equal(r.estat, 200, JSON.stringify(r));
  assert.equal((await fetch(U + "/api/fitxer/" + f.id)).status, 401);
  const v = await fetch(U + "/api/fitxer/" + f.id, { headers: { Cookie: galeta } }); assert.equal(await v.text(), "%PDF-1.4 prova");
  await fetch(U + "/api/fitxer/" + f.id, { method: "DELETE" });
  assert.equal((await fetch(U + "/api/fitxer/" + f.id, { headers: { Cookie: galeta } })).status, 200, "un fitxer enviat no el pot esborrar ningú de fora");
  await panell("campus_crea", { nom: "Hivern", copia_de: "prova" });
  await panell("campus_estat", { id: "hivern", camp: "obert", valor: true });
  const ja = { ...x, fitxers: {}, ja_entregat: { targeta_sanitaria: true } };
  // Només amb el nom i el naixement exactes, i la resposta és sí o no: res més de l'infant.
  const demana = (nom, naixement) => crida("/api/document", { campus: "hivern", nom, naixement });
  const { nom_jugador, data_naixement } = x.respostes, { estat, cap, ...resposta } = await demana(nom_jugador.toUpperCase(), data_naixement);
  assert.deepEqual(resposta, { ok: true, hi_es: true });
  assert.equal((await demana(nom_jugador, "2011-01-01")).hi_es, false); assert.equal((await demana(nom_jugador.split(" ")[0], data_naixement)).hi_es, false);
  assert.equal((await envia([{ ...ja, respostes: { ...ja.respostes, data_naixement: "2011-01-01" } }], { campus: "hivern" })).estat, 422);
  const b = await envia([ja], { campus: "hivern" }); assert.equal(b.estat, 200, JSON.stringify(b));
});

test("pagaments, edició i setmanes", async () => {
  const f = (await llista()).find((x) => x.weekIds.length === 2);
  let r = await panell("admin_set_payment", { row: f.row, weeks: ["S1"] }); assert.equal(r.estat, "Parcial"); assert.equal(r.importPagat, 90);
  r = await panell("admin_update_fields", { row: f.row, weeks: ["S1"], preu: 100, patch: { nom_jugador: "Nom Nou", telefon: "611222333" } });
  assert.equal(r.nom, "Nom Nou"); assert.equal(r.importPagat, 100, "es recalcula per setmanes pagades"); assert.equal(r.preuRestant, 0);
  r = await crida("/api/panell", { action: "admin_update_fields", form: "prova", row: f.row, patch: { email: "malament" } }, { Cookie: galeta }); assert.equal(r.ok, false);
  r = await panell("admin_set_payment", { row: f.row, weeks: ["S1"] }); assert.equal(r.estat, "Pagat"); assert.equal(r.importPagat, 100);
});
test("recordatori: un per família; rebut: només els que han pagat", async () => {
  const l = (await llista()).filter((x) => x.email === "marta@example.com"), abans = correus.length;
  const rec = await panell("admin_reminder", { rows: l.map((x) => x.row) }); assert.equal(rec.sent, 1);
  const reb = await panell("admin_receipt", { rows: l.map((x) => x.row) }); assert.equal(reb.rows.length, 1);
  assert.ok(await espera(() => correus.length === abans + 2)); assert.match(correus.at(-1).text, /100/);
});
test("anul·lar allibera la plaça, recuperar la torna a ocupar i esborrar ho elimina tot", async () => {
  const enS2 = (await llista()).filter((x) => x.weekIds.includes("S2")).length;
  await configura((c) => { c.setmanes[1].places = enS2; });
  const f = (await llista()).find((x) => x.weekIds.includes("S2")), quants = (await llista()).length;
  await panell("admin_cancel", { row: f.row }); assert.equal((await llista()).length, quants - 1);
  const altre = await envia([nen({ setmanes: ["S2"], ja_entregat: {}, fitxers: { targeta_sanitaria: [(await crida("/api/fitxer?campus=prova&nom=a.pdf", "%PDF-1")).id] } })], { fam: { nif: "00000009D", email: "nou@example.com" } }); assert.equal(altre.estat, 200, JSON.stringify(altre));
  assert.equal((await panell("admin_restore", { row: f.row })).motiu, "plena");
  assert.equal((await panell("admin_delete", { row: f.row })).estat, 200);
  assert.ok(!(await panell("admin_data")).anullades.some((x) => x.row === f.row));
  const sig = f.signatura; assert.equal((await fetch(U + sig, { headers: { Cookie: galeta } })).status, 404);
  assert.equal((await panell("admin_delete", { row: (await llista())[0].row })).estat, 409, "una d'activa no es pot esborrar directament");
});
test("no es pot treure una setmana amb inscrits ni un campus amb inscripcions", async () => {
  assert.equal((await configura((c) => c.setmanes.shift())).estat, 409);
  assert.equal((await panell("campus_esborra", { id: "prova" })).estat, 409);
});
test("si el correu falla la inscripció es guarda i el correu surt més tard", async () => {
  falla = true; const abans = correus.length;
  const r = await envia([nen({ fitxers: { targeta_sanitaria: [(await crida("/api/fitxer?campus=prova&nom=a.pdf", "%PDF-1")).id] } })]); assert.equal(r.estat, 200, JSON.stringify(r));
  assert.ok(await espera(async () => (await panell("admin_data")).correu.motiu === "fora de servei"));
  falla = false; await fetch(U + "/__scheduled?cron=*/5+*+*+*+*");
  assert.ok(await espera(() => correus.length === abans + 1)); assert.equal((await panell("admin_data")).correu.pendents, 0);
});
test("comprovant i sortida", async () => {
  const f = (await llista())[0], h = await (await fetch(`${U}/comprovant/${f.row}`, { headers: { Cookie: galeta } })).text();
  assert.ok(h.includes(f.id)); await panell("admin_logout"); assert.equal((await panell("admin_session")).estat, 401);
});
