/* Respostes: el que ha contestat cada família, pregunta per pregunta, tal com ho va enviar. */
import { $, esc, norm, api, state, toast, confirmModal, downloadBlob, fmtDate, renderDetailValue, openDrawer, setMobileView, loadAll } from "/admin.js";
import { xlsx } from "/xlsx.js";

const f = { q: "", setmana: "", anullades: false, mode: matchMedia("(max-width:760px)").matches ? "fitxes" : "taula" };

/* Columnes: les preguntes d'ara i, al final, les d'abans que ja no hi són però tenen respostes. */
function columnes(files) {
  const m = new Map(state.preguntes.map((p) => [p.id, { id: p.id, etiqueta: p.etiqueta, bloc: p.bloc }]));
  files.forEach((r) => r.detall.forEach((d) => { if (!m.has(d.id)) m.set(d.id, { id: d.id, etiqueta: d.label, bloc: d.bloc }); }));
  const usades = new Set(files.flatMap((r) => r.detall.map((d) => d.id))), ordre = { jugador: 0, familia: 1, signar: 2 };
  return [...m.values()].filter((c) => usades.has(c.id) && c.id !== "nom_jugador").sort((a, b) => (ordre[a.bloc] ?? 3) - (ordre[b.bloc] ?? 3));
}
const setmana = (id) => state.overview.weeks.find((w) => w.id === id)?.etiqueta || id;
const valor = (r, id) => r.detall.find((d) => d.id === id)?.value ?? "";
function files() {
  const q = norm(f.q);
  return (f.anullades ? state.anullades : state.list).filter((r) => (!f.setmana || r.weekIds.includes(f.setmana)) && (!q || norm([r.id, r.nom, r.email, ...r.detall.map((d) => d.value)].join(" ")).includes(q)))
    .slice().sort((a, b) => b.row - a.row);
}

export function pintaRespostes() {
  const e = $("respostes");
  e.innerHTML = `<div class="resp-eines">
      <input class="cfg-in resp-cerca" id="resp-q" type="search" placeholder="Cerca en qualsevol resposta" aria-label="Cerca" value="${esc(f.q)}">
      <select class="cfg-in" id="resp-setmana" aria-label="Setmana"><option value="">Totes les setmanes</option>${state.overview.weeks.map((w) => `<option value="${esc(w.id)}"${w.id === f.setmana ? " selected" : ""}>${esc(w.etiqueta)}</option>`).join("")}</select>
      <div class="form-scope" role="group" aria-label="Com es veu"><button class="form-scope__btn${f.mode === "taula" ? " is-active" : ""}" data-mode="taula">Taula</button><button class="form-scope__btn${f.mode === "fitxes" ? " is-active" : ""}" data-mode="fitxes">Fitxes</button></div>
      <button class="btn btn--primary btn--sm" id="resp-excel">Baixa l'Excel</button></div>
    <label class="tgl resp-anul"><input type="checkbox" id="resp-anul" ${f.anullades ? "checked" : ""}><span class="tgl__track"></span>Mostra les anul·lades (${state.anullades.length})</label>
    <div id="resp-cos"></div>`;
  $("resp-q").addEventListener("input", (x) => { f.q = x.target.value; cos(); });
  $("resp-setmana").addEventListener("change", (x) => { f.setmana = x.target.value; cos(); });
  $("resp-anul").addEventListener("change", (x) => { f.anullades = x.target.checked; cos(); });
  $("resp-excel").addEventListener("click", baixa);
  e.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { f.mode = b.dataset.mode; pintaRespostes(); }));
  cos();
}
const accions = (r) => f.anullades
  ? `<button class="btn btn--ghost btn--sm" data-recupera="${r.row}">Recupera</button><button class="btn btn--ghost btn--sm btn--anulla" data-esborra="${r.row}">Esborra del tot</button>`
  : `<button class="btn btn--ghost btn--sm" data-obre="${r.row}">Obre</button>`;

function cos() {
  const l = files(), c = columnes(f.anullades ? state.anullades : state.list), e = $("resp-cos");
  if (!l.length) { e.innerHTML = `<p class="table-empty">${f.q || f.setmana ? "Cap resposta coincideix amb la cerca." : f.anullades ? "No hi ha cap inscripció anul·lada." : "Encara no hi ha cap inscripció."}</p>`; return; }
  const n = `<p class="resp-n">${l.length} ${l.length === 1 ? "inscripció" : "inscripcions"}</p>`;
  if (f.mode === "taula") e.innerHTML = `${n}<div class="resp-scroll" tabindex="0"><table class="resp-taula"><thead><tr><th>Jugador/a</th><th>Data</th><th>Setmanes</th>${c.map((x) => `<th>${esc(x.etiqueta)}</th>`).join("")}<th>Signatura</th><th></th></tr></thead><tbody>${l.map((r) =>
    `<tr><th scope="row">${esc(r.nom)}</th><td>${fmtDate(r.ts)}</td><td>${esc(r.weekIds.map(setmana).join(", "))}</td>${c.map((x) => `<td>${renderDetailValue(valor(r, x.id)) || '<span class="buit">—</span>'}</td>`).join("")}<td>${r.signatura ? `<a href="${esc(r.signatura)}" target="_blank" rel="noopener">Veure</a>` : '<span class="buit">—</span>'}</td><td class="resp-acc">${accions(r)}</td></tr>`).join("")}</tbody></table></div>`;
  else e.innerHTML = `${n}<div class="resp-fitxes">${l.map((r) => `<details class="resp-fitxa"><summary><b>${esc(r.nom)}</b><span>${fmtDate(r.ts)} · ${esc(r.weekIds.map(setmana).join(", ") || "sense setmanes")}</span></summary>
    <dl>${r.detall.map((d) => `<div><dt>${esc(d.label)}</dt><dd>${renderDetailValue(d.value) || '<span class="buit">Sense resposta</span>'}</dd></div>`).join("")}${r.signatura ? `<div><dt>Signatura</dt><dd><img class="signatura" loading="lazy" src="${esc(r.signatura)}" alt="Signatura"></dd></div>` : ""}</dl><div class="resp-peu">${accions(r)}</div></details>`).join("")}</div>`;
}

$("respostes").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-obre],[data-recupera],[data-esborra]"); if (!b) return;
  if (b.dataset.obre) return openDrawer(state.list.find((r) => r.row === +b.dataset.obre));
  const row = +(b.dataset.recupera || b.dataset.esborra), r = state.anullades.find((x) => x.row === row);
  try {
    if (b.dataset.recupera) {
      try { await api("admin_restore", { row }); }
      catch (err) {
        if (err.motiu !== "plena") throw err;
        if (!(await confirmModal({ title: "Setmana plena", message: `${err.message} Vols recuperar ${r.nom} igualment?`, confirmLabel: "Recupera igualment" }))) return;
        await api("admin_restore", { row, forca: true });
      }
      toast("Inscripció recuperada.");
    } else {
      if (!(await confirmModal({ title: "Esborrar del tot?", message: `Les dades de ${r.nom}, els documents i la signatura s'eliminaran per sempre. Això no es pot desfer.`, confirmLabel: "Esborra per sempre", danger: true }))) return;
      await api("admin_delete", { row }); toast("Dades esborrades.");
    }
    loadAll();
  } catch (err) { toast("No s'ha pogut: " + err.message, true); }
});

function baixa() {
  const l = files(), c = columnes(l);
  if (!l.length) return toast("No hi ha res per baixar.", true);
  const net = (v) => { v = String(v ?? ""); return /^\/api\/fitxer\//.test(v) ? v.split(/\s+/).map((u) => location.origin + u).join("\n") : /^\d{4}-\d\d-\d\d$/.test(v) ? fmtDate(v) : v; };
  const cap = ["Referència", "Data", "Jugador/a", "Edat", "Setmanes", ...c.map((x) => x.etiqueta), "Preu", "Descompte", "Pagat", "Pendent", "Estat", "Observacions"];
  const taula = [cap, ...l.map((r) => [r.id, fmtDate(r.ts), r.nom, r.edat, r.weekIds.map(setmana).join(", "), ...c.map((x) => net(valor(r, x.id))), r.preu, r.descompte, r.importPagat, r.preuRestant, r.estat, r.observacions])];
  downloadBlob(xlsx(taula), `respostes_${state.form}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  toast(`Excel amb ${l.length} ${l.length === 1 ? "inscripció" : "inscripcions"}.`);
}
