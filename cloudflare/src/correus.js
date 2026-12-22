/* Correus: es guarden a la cua dins la mateixa operació que la inscripció i s'envien
   tot seguit. Si el servei de correu falla, es reintenta cada 5 minuts i no se'n perd cap. */
import { esc, euros, dataCurta } from "../public/comu.js";

const BLAU = "#0E2A63";
function pagina(ajustos, titol, cos, color = "#1F5AE0") {
  return `<!DOCTYPE html><html lang="ca"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:#EEF2F8"><div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:20px 10px;color:#16233D">
<div style="background:${BLAU};border-top:5px solid ${color};border-radius:12px 12px 0 0;padding:26px 28px">
<div style="font-size:13px;color:#B9CCF2;font-weight:700;margin-bottom:6px">${esc(ajustos.nom)}</div>
<div style="font-size:24px;font-weight:800;color:#fff;line-height:1.2">${esc(titol)}</div></div>
<div style="background:#fff;border-radius:0 0 12px 12px;padding:26px 28px">${cos}
${ajustos.email_contacte ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #E3E9F3;color:#5B6B88;font-size:13px">Dubtes o canvis: <a href="mailto:${esc(ajustos.email_contacte)}" style="color:#1F5AE0">${esc(ajustos.email_contacte)}</a></p>` : ""}
</div></div></body></html>`;
}
const p = (t) => `<p style="margin:0 0 20px;color:#3F4E6B;font-size:15px;line-height:1.6">${esc(t).replace(/\n/g, "<br>")}</p>`;
const files = (l) => `<table style="border-collapse:collapse;width:100%;font-size:14px">${l.map(([k, v]) =>
  `<tr><td style="padding:6px 12px 6px 0;color:#5B6B88;vertical-align:top;width:42%">${esc(k)}</td><td style="padding:6px 0;font-weight:600;word-break:break-word">${esc(v)}</td></tr>`).join("")}</table>`;
const bloc = (titol, cos) => `<div style="border:1px solid #D6DEEC;border-radius:10px;padding:16px 18px;margin-bottom:14px"><div style="font-size:16px;font-weight:800;color:${BLAU};margin-bottom:8px">${esc(titol)}</div>${cos}</div>`;
const total = (t, v, fons = "#EEF3FB", color = "#1F5AE0") =>
  `<div style="background:${fons};border-radius:10px;padding:14px 18px;margin:0 0 18px"><table style="width:100%;border-collapse:collapse"><tr><td style="font-weight:700;color:${BLAU};font-size:15px">${esc(t)}</td><td style="text-align:right;font-weight:800;font-size:22px;color:${color}">${esc(v)}</td></tr></table></div>`;

export const valorText = (r) => r.tipus === "file" ? (r.valor ? "Document adjuntat" : "") : r.tipus === "date" ? dataCurta(r.valor) : String(r.valor ?? "");
const visibles = (respostes, bloc) => respostes.filter((r) => r.bloc === bloc && r.tipus !== "nota" && valorText(r) !== "").map((r) => [r.etiqueta, valorText(r)]);

/* fills: [{nom, respostes, setmanes:[{nom,dates}], preu, descompte}] */
export function correuConfirmacio(ajustos, campus, fills) {
  const t = campus.textos;
  const intro = t.correu_intro || "Hem rebut la inscripció correctament. Aquí tens el resum del que ens has enviat.";
  const fam = [...visibles(fills[0].respostes, "familia"), ...visibles(fills[0].respostes, "signar")];
  const set = (s) => s.nom + (s.dates ? ` (${s.dates})` : "");
  const html = pagina(ajustos, "Inscripció rebuda", p(intro) +
    fills.map((f) => bloc(f.nom, files([
      ["Campus", campus.nom], ["Setmanes", f.setmanes.map(set).join(", ") || "—"],
      ...(f.preu ? [["Preu", euros(f.preu) + (f.descompte !== "-" ? ` · ${f.descompte}` : "")]] : []),
      ["Referència", f.id], ...visibles(f.respostes, "jugador")
    ]))).join("") +
    (t.whatsapp ? `<div style="text-align:center;margin:20px 0"><p style="margin:0 0 12px;font-size:14px;color:#3F4E6B">Els avisos i canvis d'última hora els enviem pel grup de WhatsApp.</p><a href="${esc(t.whatsapp)}" style="display:inline-block;background:#128C4B;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:8px">Entrar al grup de WhatsApp</a></div>` : "") +
    (fam.length ? bloc("Dades de la família", files(fam)) : ""));
  const cos = [intro, "", ...fills.flatMap((f) => [f.nom, `  Setmanes: ${f.setmanes.map(set).join(", ") || "—"}`, ...(f.preu ? [`  Preu: ${euros(f.preu)}`] : []), `  Referència: ${f.id}`, ""]),
    ...(t.whatsapp ? [`Grup de WhatsApp: ${t.whatsapp}`] : [])].join("\n");
  return { tipus: "confirmacio", assumpte: t.correu_assumpte || `Inscripció rebuda · ${campus.nom}`, html, cos };
}

export function correuRecordatori(ajustos, campus, fills) {
  const noms = fills.map((f) => f.nom).join(" i ");
  const pendent = fills.reduce((s, f) => s + Math.max(0, f.preu - f.pagat), 0);
  const intro = campus.textos.recordatori_intro || `Et recordem que la inscripció de ${noms} al ${campus.nom} encara té un pagament pendent. Si ja l'has fet, no facis cas d'aquest correu.`;
  const html = pagina(ajustos, "Recordatori de pagament", p(intro) + (pendent ? total("Pendent de pagar", euros(pendent), "#FEF3C7", "#A34A06") : "") +
    (fills.length > 1 ? bloc("Detall", files(fills.map((f) => [f.nom, euros(Math.max(0, f.preu - f.pagat))]))) : ""), "#D97706");
  return { tipus: "recordatori", assumpte: `Recordatori de pagament · ${campus.nom}`, html, cos: `${intro}\n\n${pendent ? `Pendent de pagar: ${euros(pendent)}` : ""}` };
}

export function correuRebut(ajustos, campus, fills) {
  const suma = fills.reduce((s, f) => s + f.pagat, 0);
  const intro = campus.textos.rebut_intro || `Hem rebut el pagament de ${fills.map((f) => f.nom).join(" i ")} per al ${campus.nom}. Moltes gràcies!`;
  const avui = new Intl.DateTimeFormat("ca-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
  const html = pagina(ajustos, "Rebut de pagament", p(intro) + total("Import pagat", euros(suma), "#DCFCE7", "#15803D") +
    fills.map((f) => bloc(f.nom, files([["Import", euros(f.pagat)], ["Setmanes", f.setmanes.map((s) => s.nom).join(", ")], ["Referència", f.id]]))).join("") +
    `<p style="margin:14px 0 0;color:#5B6B88;font-size:13px">Rebut fet el ${avui}.</p>`, "#16A34A");
  return { tipus: "rebut", assumpte: `Rebut de pagament · ${campus.nom}`, html, cos: `${intro}\n\nImport pagat: ${euros(suma)}\nRebut fet el ${avui}.` };
}

export function posaCua(env, perA, c, ajustos) {
  return env.DB.prepare("INSERT INTO correus (tipus,per_a,assumpte,html,cos,respon_a,remitent,creat) VALUES (?,?,?,?,?,?,?,?)")
    .bind(c.tipus, perA, c.assumpte.replace(/[\r\n]+/g, " "), c.html, c.cos, ajustos.email_contacte || "", ajustos.nom, new Date().toISOString());
}

export const correuConfigurat = (env) => !!((env.CORREU_URL && env.CORREU_CLAU) || (env.EMAIL && env.CORREU_DE));

async function enviaUn(env, m) {
  if (env.CORREU_URL && env.CORREU_CLAU) {
    // Pont amb el Gmail del club (carpeta correu-gmail/): surten des del mateix compte d'ara.
    const r = await fetch(env.CORREU_URL, {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "follow",
      body: JSON.stringify({ clau: env.CORREU_CLAU, id: m.id, per_a: m.per_a, assumpte: m.assumpte, html: m.html, text: m.cos, nom: m.remitent, respon_a: m.respon_a })
    });
    const o = await r.json().catch(() => null);
    if (!o?.ok) throw new Error(o?.error || `el pont de Gmail ha respost ${r.status}`);
    return;
  }
  await env.EMAIL.send({ to: m.per_a, from: { email: env.CORREU_DE, name: m.remitent }, replyTo: m.respon_a || undefined, subject: m.assumpte, html: m.html, text: m.cos });
}

export async function enviaCua(env, maxim = 12) {
  if (!correuConfigurat(env)) return 0;
  const ara = new Date(), fa10 = new Date(ara - 10 * 60e3).toISOString();
  // Es reserven abans d'enviar: dues execucions alhora no envien mai el mateix correu.
  const { results } = await env.DB.prepare(
    `UPDATE correus SET estat='enviant', intents=intents+1, reclamat=? WHERE id IN
     (SELECT id FROM correus WHERE estat='pendent' OR (estat='enviant' AND reclamat < ?) ORDER BY id LIMIT ?) RETURNING *`
  ).bind(ara.toISOString(), fa10, maxim).all();
  let n = 0;
  for (const m of results) {
    try {
      await enviaUn(env, m);
      await env.DB.prepare("UPDATE correus SET estat='enviat', enviat=?, error=NULL, html='', cos='' WHERE id=?").bind(new Date().toISOString(), m.id).run();
      n++;
    } catch (e) {
      await env.DB.prepare("UPDATE correus SET estat=?, error=? WHERE id=?").bind(m.intents >= 6 ? "error" : "pendent", String(e.message || e).slice(0, 300), m.id).run();
    }
  }
  return n;
}
