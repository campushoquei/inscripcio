/* L'importador, amb un Excel inventat que té la mateixa forma que l'actual. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { zipSync, strToU8 } from "fflate";

const X = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const llibre = (fulls) => {
  const n = Object.keys(fulls), z = {
    "xl/workbook.xml": strToU8(`<workbook><sheets>${n.map((k, i) => `<sheet name="${X(k)}" sheetId="${i + 1}" r:id="r${i}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${n.map((_, i) => `<Relationship Id="r${i}" Type="x" Target="worksheets/s${i}.xml"/>`).join("")}</Relationships>`)
  };
  n.forEach((k, i) => (z[`xl/worksheets/s${i}.xml`] = strToU8(`<worksheet><sheetData>${fulls[k].map((f, r) => `<row r="${r + 1}">${f.map((v, c) => v === "" ? "" : `<c r="${String.fromCharCode(65 + c)}${r + 1}"${typeof v === "number" ? `><v>${v}</v>` : ` t="inlineStr"><is><t>${X(v)}</t></is>`}</c>`).join("")}</row>`).join("")}</sheetData></worksheet>`)));
  return zipSync(z);
};
test("importa formularis, inscripcions, historial i pestanyes antigues sense perdre res", () => {
  const cap = ["Timestamp", "ID", "nom_jugador", "data_naixement", "Edat", "email", "nif", "S1", "S2", "Preu", "Descompte", "Setmanes pagades", "Import pagat", "Observacions", "Grups", "Signatura", "Camp retirat"];
  const fila = (id, nom, p, i, o = {}) => [46204.5, id, nom, 42859, 9, "a@example.com", "12345678Z", 1, 0, p, "-", "S1", i, "nota d'ell", "S1:verd", "https://drive.google.com/x", o.antic || ""];
  const d = mkdtempSync(join(tmpdir(), "imp-")), f = join(d, "a.xlsx");
  try {
    writeFileSync(f, llibre({
      Formularios: [["id", "nombre", "habilitado", "dashboard_activo", "hoja", "estacio"], ["estiu", "Casal d'Estiu", "TRUE", "TRUE", "", "estiu"], ["hivern", "Hivern", "TRUE", "", "", "hivern"]],
      Ajustes: [["Clave", "Valor", "form"], ["admin_pin", "SECRET99"], ["nombre_campus", "Prova"], ["intro", "general"], ["intro", "de l'hivern", "hivern"], ["grups_edats", "blau:3-6; verd:12-16"]],
      Semanas: [["id", "etiqueta", "fechas", "plazas", "precio", "precio_dto", "form"], ["S1", "Setmana 1", "juliol", 20, 95, 80, "estiu"], ["S2", "Setmana 2", "juliol", "", 95, 80, "estiu"], ["S1", "Nadal", "desembre", 30, 60, "", "hivern"]],
      Campos: [["id", "etiqueta", "tipo", "opciones", "obligatorio", "grupo", "orden", "form"], ["nom_jugador", "Nom", "text", "", "TRUE", "Dades del jugador/a", 1], ["data_naixement", "Naixement", "date", "", "TRUE", "Dades del jugador/a", 2], ["sap_nedar", "Neda?", "radio", "Sí|No", "TRUE", "Dades del jugador/a", 3, "estiu"], ["nif", "NIF", "text", "", "TRUE", "Tutor", 4], ["email", "Email", "email", "", "TRUE", "Tutor", 5], ["drets_imatge", "Drets", "nota", "", "", "Permisos", 6]],
      Inscripciones_estiu: [cap, fila("INS-A", "Nen U", 95, 95), fila("INS-A", "Nen Dos", 80, 40, { antic: "valor vell" })],
      Inscripciones_estiu_Historial: [[...cap, "Arxivada"], [...fila("INS-B", "Nen Tres", 95, 0), 46210]],
      Inscripciones_2024: [cap, fila("INS-C", "Nen Quatre", 70, 70)]
    }));
    const guio = resolve("scripts/importa.mjs");
    const run = () => execFileSync("node", [guio, f], { cwd: d, encoding: "utf8" });
    run(); const sql = readFileSync(join(d, "dades/importacio.sql"), "utf8");
    assert.ok(!sql.includes("SECRET99"), "el PIN antic no s'importa");
    const db = new DatabaseSync(":memory:"); db.exec(readFileSync("migrations/0001_inicial.sql", "utf8")); db.exec(sql); db.exec(sql);
    const t = (s) => db.prepare(s).all();
    assert.equal(t("SELECT * FROM inscripcions").length, 4, "carregar-ho dues vegades no duplica");
    const e = t("SELECT * FROM inscripcions WHERE campus_id='estiu' AND anullada IS NULL ORDER BY id");
    assert.deepEqual(e.map((x) => [x.id, x.preu, x.pagat, x.setmanes, x.naixement]), [["INS-A", 95, 95, '["S1"]', "2017-05-04"], ["INS-A-r2", 80, 40, '["S1"]', "2017-05-04"]]);
    assert.equal(e[0].creat, "2026-07-01T10:00:00.000Z"); assert.equal(e[0].grups, '{"S1":"verd"}'); assert.equal(e[0].observacions, "nota d'ell");
    assert.ok(e[1].respostes.includes("valor vell")); assert.ok(e[0].respostes.includes("drive.google.com"));
    assert.equal(t("SELECT * FROM inscripcions WHERE anullada IS NOT NULL").length, 1); assert.equal(t("SELECT * FROM ocupacio WHERE campus_id='estiu'").length, 2);
    const h = JSON.parse(t("SELECT config FROM campus WHERE id='hivern'")[0].config);
    const dret = h.preguntes.find((p) => p.id === "drets_imatge"); assert.deepEqual([dret.tipus, dret.obligatoria, dret.apartat], ["accepta", true, "Permisos"]);
    assert.equal(h.textos.intro, "de l'hivern"); assert.ok(!h.preguntes.some((p) => p.id === "sap_nedar"), "cada campus amb les seves preguntes");
    assert.ok(t("SELECT * FROM campus").every((c) => c.obert === 0)); assert.equal(t("SELECT * FROM inscripcions WHERE campus_id='2024'").length, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
