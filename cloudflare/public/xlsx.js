/* Escriu un fitxer .xlsx senzill (un full, capçalera en negreta i fixada). Sense llibreries. */
const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
const col = (n) => { let s = ""; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

export function xlsx(files, nomFull = "Respostes") {
  const amples = files[0].map((_, c) => Math.min(50, Math.max(9, ...files.slice(0, 200).map((f) => String(f[c] ?? "").length + 2))));
  // El text va sempre com a text: una resposta que comenci per "=" no s'executa mai.
  const cella = (v, r, c) => v === "" || v == null ? "" : typeof v === "number" ? `<c r="${col(c)}${r}" s="2"><v>${v}</v></c>` : `<c r="${col(c)}${r}" t="inlineStr" s="${r === 1 ? 1 : 2}"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
  const cap = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', ns = "http://schemas.openxmlformats.org/", ultim = `${col(files[0].length - 1)}${files.length}`;
  const parts = {
    "[Content_Types].xml": `${cap}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `${cap}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${cap}<workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets><sheet name="${X(nomFull.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${cap}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${cap}<styleSheet xmlns="${ns}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${cap}<worksheet xmlns="${ns}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${amples.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${files.map((f, r) => `<row r="${r + 1}">${f.map((v, c) => cella(v, r + 1, c)).join("")}</row>`).join("")}</sheetData><autoFilter ref="A1:${ultim}"/></worksheet>`
  };
  // Contenidor ZIP sense compressió
  const enc = new TextEncoder(), trossos = [], central = []; let pos = 0;
  const bin = (...p) => { const b = new Uint8Array(p.reduce((n, [, m]) => n + m, 0)), d = new DataView(b.buffer); let o = 0; for (const [v, m] of p) { m === 2 ? d.setUint16(o, v, true) : d.setUint32(o, v, true); o += m; } return b; };
  for (const [nom, t] of Object.entries(parts)) {
    const n = enc.encode(nom), b = enc.encode(t), c = crc(b);
    const comu = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [c, 4], [b.length, 4], [b.length, 4], [n.length, 2], [0, 2]];
    trossos.push(bin([0x04034b50, 4], ...comu), n, b);
    central.push(bin([0x02014b50, 4], [20, 2], ...comu, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]), n);
    pos += 30 + n.length + b.length;
  }
  const mida = central.reduce((s, x) => s + x.length, 0), k = Object.keys(parts).length;
  return new Blob([...trossos, ...central, bin([0x06054b50, 4], [0, 2], [0, 2], [k, 2], [k, 2], [mida, 4], [pos, 4], [0, 2])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
