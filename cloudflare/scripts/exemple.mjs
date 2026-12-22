/* Omple el servidor LOCAL amb dos campus i famílies inventades, per provar el panell.
   Ús:  npm run dev   (en una finestra)   i   npm run exemple   (en una altra)          */
const U = process.env.URL_LOCAL || "http://localhost:8787";
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(U)) throw new Error("Aquest guió només funciona en local.");
const { readFileSync } = await import("node:fs");
const pin = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/CONTRASENYA=(.+)/)[1].trim();
let galeta = "", ip = 1;
const crida = async (cami, cos) => {
  const r = await fetch(U + cami, { method: "POST", headers: { "Content-Type": "application/json", Cookie: galeta, "CF-Connecting-IP": `10.1.0.${ip++ % 250}` }, body: cos instanceof Uint8Array ? cos : JSON.stringify(cos) });
  const d = await r.json(); if (!d.ok) throw new Error(cami + ": " + JSON.stringify(d));
  const g = r.headers.get("set-cookie"); if (g) galeta = g.split(";")[0];
  return d;
};
const p = (action, o) => crida("/api/panell", { action, ...o });
await p("admin_login", { pin });

async function campus(nom, canvi) {
  const { id } = await p("campus_crea", { nom }), { campus } = await p("campus_llegeix", { id });
  campus.preguntes.find((q) => q.id === "nota_lopd").ajuda = "Text d'exemple: aquí hi va la informació legal del club.";
  canvi(campus); await p("campus_desa", { id, versio: campus.versio, campus }); return id;
}
const set = (id, nom, dates, places, preus) => ({ id, nom, dates, places, mostra_places: true, preu: preus[0], preu_reduit: preus[1], preu_club: preus[2], preu_club_reduit: preus[3] });
const estiu = await campus("Campus d'Estiu 2027", (c) => {
  c.obert = true;
  Object.assign(c.textos, { titol: "Campus d'Estiu 2027", intro: "Hoquei sobre patins, piscina i jocs cada matí d'estiu.", dates: "Del 28 de juny al 30 de juliol" });
  c.setmanes = ["28 juny – 2 juliol", "5 – 9 juliol", "12 – 16 juliol", "19 – 23 juliol", "26 – 30 juliol"].map((d, i) => set("S" + (i + 1), `Setmana ${i + 1}`, d, i === 1 ? 14 : 30, [95, 80, 80, 70]));
});
const hivern = await campus("Campus de Nadal 2026", (c) => {
  c.obert = true; c.estacio = "hivern";
  Object.assign(c.textos, { titol: "Campus de Nadal 2026", intro: "Tres matins d'hoquei a pavelló durant les vacances de Nadal.", dates: "28, 29 i 30 de desembre", setmanes_titol: "Dies del campus" });
  c.preguntes = c.preguntes.filter((q) => q.id !== "sap_nedar"); c.descomptes.nombrosa = false;
  c.setmanes = [set("S1", "Tots tres dies", "28 – 30 desembre", 40, [60, 50, null, null])];
});

const NOMS = "Jan Biel Nil Pol Martí Arnau Roc Quim Laia Ona Júlia Mar Abril Bruna Aina Clara".split(" "), COG = "Exemple Mostra Prova Fictici Inventat Model Assaig Simulat".split(" ");
const LL = "TRWAGMYFPDXBNJZSQVHLCKE", az = (l) => l[Math.floor(Math.random() * l.length)], dni = (n) => String(n).padStart(8, "0") + LL[n % 23];
const sig = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==".padEnd(320, "=").replace(/=+$/, "") + "A".repeat(240);
for (let i = 0; i < 26; i++) {
  const c = i % 4 === 3 ? hivern : estiu, cog = `${az(COG)} ${az(COG)}`, club = Math.random() < 0.5, jugadors = [];
  for (let k = 0; k < (i % 5 === 0 ? 2 : 1); k++) {
    const f = await crida(`/api/fitxer?campus=${c}&nom=targeta.pdf`, new TextEncoder().encode("%PDF-1.4 exemple"));
    const sets = c === hivern ? ["S1"] : ["S1", "S2", "S3", "S4", "S5"].filter(() => Math.random() < 0.45);
    if (!sets.length) sets.push("S3");
    jugadors.push({ respostes: { nom_jugador: `${NOMS[(i * 2 + k * 5) % 16]} ${cog}`, data_naixement: `${2013 + ((i + k) % 9)}-0${1 + (i % 9)}-1${i % 9}`, sap_nedar: i % 4 ? "Sí" : "No", info_medica: i % 6 ? "" : "Al·lèrgia als fruits secs", aut_medicacio: "Sí" }, setmanes: sets, club, nombrosa: i % 7 === 0, fitxers: { targeta_sanitaria: [f.id] } });
  }
  await crida("/api/inscripcio", { enviament: crypto.randomUUID(), campus: c, jugadors, consentiment: true, signatura: sig, total: 9999, temps: 9999, web: "", familia: { nom_tutor: `${az(NOMS)} ${cog}`, nif: dni(1000 + i), telefon: "6000000" + String(10 + i), email: `familia${i}@example.com`, adreca: "Carrer d'Exemple, 1", codi_postal: "08776", poblacio: "Sant Pere de Riudebitlles", aut_activitat: "Sí", aut_vehicle: "Sí", drets_imatge: i % 5 ? "Sí" : "No" } })
    .catch((e) => { if (!/places/.test(e.message)) throw e; });
}
for (const f of [estiu, hivern]) for (const r of (await p("admin_data", { form: f })).list) if (Math.random() < 0.6) await p("admin_set_payment", { form: f, row: r.row, weeks: Math.random() < 0.7 ? r.weekIds : r.weekIds.slice(0, 1) });
console.log("Fet. Entra a " + U + "/admin amb la contrasenya de .dev.vars");
