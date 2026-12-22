/* Formularis: llista de campus i editor. Cada campus té el seu formulari sencer
   (textos, setmanes, preus i preguntes); canviar-ne un no en toca cap altre. */
import { $, esc, api, toast, confirmModal, loadAll, state, setMobileView } from "/admin.js";
import { TIPUS, AMB_OPCIONS, BLOCS, BASIQUES, clau } from "/comu.js";

const COLOR = { estiu: "#E0A100", tardor: "#D96A1C", hivern: "#3B93D0", primavera: "#2F9E52" };
const ESTACIO = { estiu: "Estiu", tardor: "Tardor", hivern: "Hivern", primavera: "Primavera" };
let E = null;            // campus que s'està editant
let original = "", pestanya = "general", obertes = new Set(), vistaLlesta = false, haCanviatAlgo = false;
const brut = () => !!E && JSON.stringify(E) !== original;
const cos = () => $("cfg-body");

export async function mostraConfig(mostra) {
  if (!mostra && !(await potSortir())) return;
  $("dash").hidden = mostra; $("config-view").hidden = !mostra;
  $("tabbar").hidden = mostra; $("config-btn").classList.toggle("is-active", mostra);
  scrollTo(0, 0);
  if (mostra) return llista();
  E = null; previa(false);
  if (haCanviatAlgo) { haCanviatAlgo = false; loadAll(); }
}
export async function obreCampus(id) {
  if (!id) return mostraConfig(true);
  $("dash").hidden = true; $("config-view").hidden = false; $("tabbar").hidden = true; $("config-btn").classList.add("is-active");
  await edita(id);
}
async function potSortir() {
  if (!brut()) return true;
  return confirmModal({ title: "Hi ha canvis sense desar", message: "Si surts ara, es perdran.", confirmLabel: "Surt sense desar", danger: true });
}
addEventListener("beforeunload", (e) => { if (brut()) e.preventDefault(); });
const falla = (err) => toast("No s'ha pogut: " + err.message, true);

/* ---------- Llista ---------- */
async function llista() {
  E = null; previa(false); $("cfg-titol").textContent = "Formularis";
  let l;
  try { l = (await api("campus_llista")).campus; } catch (err) { return falla(err); }
  cos().innerHTML = `<p class="cfg-hint">Cada campus té el seu formulari. El més ràpid per fer-ne un de nou és duplicar el de l'any passat i canviar-ne les dates i els preus.</p>
    <div class="cfg-actions cfg-actions--dalt"><button class="btn btn--primary" data-c="nou">Crea un campus nou</button><button class="btn btn--ghost" data-c="ajustos">Dades del club i grups d'edat</button></div>
    <div class="fcards">${l.map((c) => `<article class="fcard${c.obert ? "" : " is-off"}" style="--fc:${COLOR[c.estacio]}">
      <div class="fcard__linia"></div><div class="fcard__cos">
        <h3>${esc(c.nom)}</h3>
        <p>${esc([ESTACIO[c.estacio], c.dates, c.setmanes === 1 ? "1 setmana" : `${c.setmanes} setmanes`].filter(Boolean).join(" · "))}</p>
        <p><b>${c.inscrits}</b> ${c.inscrits === 1 ? "inscrit" : "inscrits"}</p>
        <div class="fcard__tgls">
          <label class="tgl"><input type="checkbox" data-estat="obert" data-id="${esc(c.id)}" ${c.obert ? "checked" : ""}><span class="tgl__track"></span>Inscripcions obertes</label>
          <label class="tgl"><input type="checkbox" data-estat="al_panell" data-id="${esc(c.id)}" ${c.al_panell ? "checked" : ""}><span class="tgl__track"></span>Es veu a «Actius» al panell</label>
        </div>
        <div class="fcard__peu"><button class="btn btn--primary btn--sm" data-c="edita" data-id="${esc(c.id)}">Edita el formulari</button>
          <button class="btn btn--ghost btn--sm" data-c="duplica" data-id="${esc(c.id)}" data-nom="${esc(c.nom)}">Duplica</button>
          <button class="btn btn--ghost btn--sm" data-c="enllac" data-id="${esc(c.id)}">Copia l'enllaç</button>
          ${c.inscrits ? "" : `<button class="btn btn--ghost btn--sm btn--anulla" data-c="elimina" data-id="${esc(c.id)}" data-nom="${esc(c.nom)}">Elimina</button>`}</div>
      </div></article>`).join("") || "<p>Encara no hi ha cap campus.</p>"}</div>`;
}

/* Demana un text amb la mateixa finestra de confirmació del panell. */
function demana(titol, valor, boto) {
  const p = confirmModal({ title: titol, message: "", confirmLabel: boto });
  $("confirm-msg").innerHTML = `<label class="qp-field"><span>Nom del campus</span><input class="dedit" id="demana" maxlength="100" value="${esc(valor)}" placeholder="Campus d'Estiu 2027"></label>`;
  const x = $("demana"); let v = valor; x.addEventListener("input", () => (v = x.value)); x.focus(); x.select();
  return p.then((ok) => (ok ? v.trim() : null));
}
const anySeguent = (nom) => /\b20\d\d\b/.test(nom) ? nom.replace(/\b20\d\d\b/g, (a) => String(+a + 1)) : nom + " (còpia)";

async function crea(copia_de, nomBase) {
  const nom = await demana(copia_de ? "Duplicar el formulari" : "Campus nou", copia_de ? anySeguent(nomBase) : "", copia_de ? "Duplica" : "Crea");
  if (nom === null) return;
  if (!nom) return toast("Cal posar-hi un nom.", true);
  try { const r = await api("campus_crea", { nom, copia_de }); haCanviatAlgo = true; await edita(r.id); toast(copia_de ? "Copiat. Està tancat fins que l'obris." : "Creat. Està tancat fins que l'obris."); } catch (err) { falla(err); }
}

/* ---------- Editor ---------- */
async function edita(id) {
  let r;
  try { r = await api("campus_llegeix", { id }); } catch (err) { falla(err); return llista(); }
  carrega(r.campus, r.nom_club); pestanya = "general"; obertes.clear();
  pintaEditor(); previa(true);
}
let nomClub = "";
function carrega(c, club) {
  if (club) nomClub = club;
  E = { id: c.id, versio: c.versio, nom: c.nom, estacio: c.estacio, obert: c.obert, al_panell: c.al_panell, setmanes_obligatories: c.setmanes_obligatories !== false,
    descomptes: { ...c.descomptes }, textos: { ...c.textos }, setmanes: c.setmanes.map((s) => ({ ...s, mostra_places: !!s.mostra_places })), preguntes: c.preguntes.map((p) => ({ ...p })) };
  original = JSON.stringify(E);
}
const PESTANYES = { general: "General i textos", setmanes: "Setmanes i preus", preguntes: "Preguntes", correus: "Correus" };
function pintaEditor(manten) {
  const y = scrollY;
  $("cfg-titol").textContent = E.nom;
  cos().innerHTML = `<div class="ed-cap"><button class="btn btn--ghost btn--sm" data-c="torna">Tots els formularis</button>
      <label class="tgl"><input type="checkbox" data-p="obert" ${E.obert ? "checked" : ""}><span class="tgl__track"></span>Inscripcions obertes</label></div>
    <div class="week-tabs">${Object.entries(PESTANYES).map(([k, t]) => `<button class="week-tab${k === pestanya ? " is-active" : ""}" data-pest="${k}">${t}</button>`).join("")}</div>
    <div class="cfg-panel">${{ general, setmanes, preguntes, correus }[pestanya]()}</div>
    <div class="ed-barra"><span id="ed-estat" role="status"></span><button class="btn btn--ghost btn--sm nomes-estret" data-c="mira">Mira com queda</button><button class="btn btn--ghost btn--sm" data-c="descarta" id="ed-descarta">Desfés els canvis</button><button class="btn btn--primary" data-c="desa" id="ed-desa">Desa</button></div>`;
  estat();
  scrollTo(0, manten ? y : 0);
}
function estat() {
  const b = brut();
  $("ed-estat").textContent = b ? "Hi ha canvis sense desar" : "Tot desat"; $("ed-estat").className = b ? "es-brut" : "";
  $("ed-desa").disabled = !b; $("ed-descarta").hidden = !b;
  if (b) programaVista();
}
const val = (p) => p.split(".").reduce((o, k) => o?.[k], E);
function posa(p, v) { const k = p.split("."), u = k.pop(); k.reduce((o, x) => o[x], E)[u] = v; }

const camp = (p, etiqueta, o = {}) => `<label class="ed-camp${o.curt ? " ed-camp--curt" : ""}"><span>${esc(etiqueta)}</span>${o.ajuda ? `<small>${esc(o.ajuda)}</small>` : ""}${o.area
  ? `<textarea class="cfg-in" rows="${o.area}" data-p="${p}" placeholder="${esc(o.exemple || "")}">${esc(val(p))}</textarea>`
  : `<input class="cfg-in" data-p="${p}" value="${esc(val(p) ?? "")}" placeholder="${esc(o.exemple || "")}" ${o.num ? 'inputmode="decimal" data-num' : ""}>`}</label>`;
const inter = (p, t, extra = "") => `<label class="tgl"><input type="checkbox" data-p="${p}" ${val(p) ? "checked" : ""} ${extra}><span class="tgl__track"></span>${esc(t)}</label>`;

function general() {
  return `<div class="ed-graella">${camp("nom", "Nom del campus", { ajuda: "Surt al panell i als correus." })}
    <label class="ed-camp ed-camp--curt"><span>Època</span><small>Canvia el color del formulari.</small><select class="cfg-in" data-p="estacio">${Object.entries(ESTACIO).map(([k, t]) => `<option value="${k}"${k === E.estacio ? " selected" : ""}>${t}</option>`).join("")}</select></label>
    ${camp("textos.titol", "Títol gran del formulari", { exemple: E.nom })}
    ${camp("textos.intro", "Text de presentació", { area: 3 })}
    ${camp("textos.dates", "Dates", { curt: 1, exemple: "Del 28 de juny al 30 de juliol" })}${camp("textos.horari", "Horari", { curt: 1, exemple: "9 – 13 h" })}
    ${camp("textos.edats", "Edats", { curt: 1, exemple: "De 4 a 16 anys" })}${camp("textos.lloc", "Lloc", { curt: 1 })}
    ${camp("textos.exit", "Missatge quan ja s'han inscrit", { area: 2 })}
    ${camp("textos.tancat", "Missatge quan les inscripcions estan tancades", { area: 2, exemple: "Les inscripcions d'aquest campus ja s'han tancat." })}
    ${camp("textos.consentiment", "Text que accepten abans de signar", { area: 3 })}</div>`;
}

function setmanes() {
  const club = E.descomptes.club;
  const eur = (i, k, ph) => `<span class="cfg-eur"><input class="cfg-in" inputmode="decimal" data-num data-p="setmanes.${i}.${k}" value="${E.setmanes[i][k] ?? ""}" placeholder="${ph ?? "—"}" aria-label="Preu"></span>`;
  return `<div class="ed-graella">${camp("textos.setmanes_titol", "Títol de les setmanes", { exemple: "Setmanes del casal" })}${camp("textos.setmanes_nota", "Aclariment (opcional)", { area: 2, exemple: "Es pot venir una setmana o més." })}</div>
    <div class="ed-tgls">${inter("setmanes_obligatories", "Han de triar almenys una setmana")}${inter("descomptes.club", `Preu especial per a jugadors del ${nomClub}`, "data-repinta")}${inter("descomptes.nombrosa", "Preu reduït per a famílies nombroses")}</div>
    <p class="cfg-hint">El preu normal és el de la primera setmana del primer fill. La resta de setmanes i els germans paguen el reduït. Si deixes el reduït buit, es cobra el normal.</p>
    <div class="cfg-cards">${E.setmanes.map((s, i) => `<div class="cfg-card">
      <div class="cfg-card__head"><b class="ed-num">${i + 1}</b><input class="cfg-in cfg-in--title" data-p="setmanes.${i}.nom" value="${esc(s.nom)}" aria-label="Nom de la setmana">
        <div class="cfg-rowtools">${eines("setmanes", i, E.setmanes.length)}<button class="iconbtn iconbtn--text btn--anulla" data-c="treu-setmana" data-i="${i}">Treu</button></div></div>
      <div class="ed-graella">${camp(`setmanes.${i}.dates`, "Dates", { exemple: "28 juny – 2 juliol" })}
        ${camp(`setmanes.${i}.places`, "Places", { curt: 1, num: 1, exemple: "Sense límit" })}<div class="ed-camp ed-camp--curt ed-camp--baix">${inter(`setmanes.${i}.mostra_places`, "Ensenya les places que queden")}</div></div>
      <div class="cfg-ptable"><span></span><span class="cfg-ptable__h">Preu normal</span><span class="cfg-ptable__h">Preu reduït</span>
        <span class="cfg-ptable__r">General</span>${eur(i, "preu")}${eur(i, "preu_reduit", s.preu)}
        ${club ? `<span class="cfg-ptable__r">Jugadors del club</span>${eur(i, "preu_club", s.preu)}${eur(i, "preu_club_reduit", s.preu_club ?? s.preu_reduit ?? s.preu)}` : ""}</div>
      ${s.inscrits ? `<p class="ed-nota">${s.inscrits} ${s.inscrits === 1 ? "inscrit" : "inscrits"} en aquesta setmana. Els canvis de preu només afecten les inscripcions noves.</p>` : ""}
      ${E.setmanes.length > 1 ? `<button class="enllac-btn" data-c="copia-preus" data-i="${i}">Posa aquests preus i places a totes les setmanes</button>` : ""}
    </div>`).join("")}</div>
    <div class="cfg-actions"><button class="btn btn--ghost" data-c="afegeix-setmana">Afegeix una setmana</button></div>`;
}
const eines = (llista, i, n) => `<button class="iconbtn cfg-tool" data-c="mou" data-l="${llista}" data-i="${i}" data-d="-1" ${i ? "" : "disabled"} aria-label="Puja" title="Puja">↑</button><button class="iconbtn cfg-tool" data-c="mou" data-l="${llista}" data-i="${i}" data-d="1" ${i < n - 1 ? "" : "disabled"} aria-label="Baixa" title="Baixa">↓</button>`;

// Preguntes habituals que es poden afegir amb un clic.
const HABITUALS = [
  ["sap_nedar", "Sap nedar?", "radio", "jugador", ["Sí", "No"]], ["talla_samarreta", "Talla de samarreta", "select", "jugador", ["4 anys", "6 anys", "8 anys", "10 anys", "12 anys", "S", "M", "L"]],
  ["porta_material", "Porta el seu material d'hoquei?", "radio", "jugador", ["Sí", "No"]], ["posicio", "Posició", "radio", "jugador", ["Jugador/a", "Porter/a"]], ["menjador", "Es queda a dinar?", "radio", "jugador", ["Sí", "No"]],
  ["info_medica", "Informació mèdica rellevant", "textarea", "jugador"], ["targeta_sanitaria", "Còpia de la targeta sanitària", "file", "jugador"],
  ["nif", "NIF", "text", "familia"], ["telefon_2", "Segon telèfon de contacte", "tel", "familia"], ["qui_recull", "Qui el pot venir a recollir?", "textarea", "familia"],
  ["aut_sortir_sol", "Autoritzo que marxi sol/a", "radio", "signar", ["Sí", "No"]], ["aut_piscina", "Autorització per anar a la piscina", "radio", "signar", ["Sí", "No"]], ["drets_imatge", "Drets d'imatge", "radio", "signar", ["Sí", "No"]]
];
const falten = (b) => HABITUALS.filter((h) => h[3] === b && !E.preguntes.some((p) => p.id === h[0]));
function preguntes() {
  return `<p class="cfg-hint">Apaga una pregunta si aquest campus no la necessita (per exemple, si no hi ha piscina). Es guarda i la pots tornar a encendre.</p>` + Object.entries(BLOCS).map(([b, nom]) => {
    const l = E.preguntes.map((p, i) => [p, i]).filter(([p]) => p.bloc === b);
    return `<section class="ed-bloc"><h3>${nom}</h3>${l.map(([p, i], k) => {
      const bas = !!BASIQUES[p.id], ob = obertes.has(p.id);
      return `<div class="qcard${ob ? " is-open" : ""}${p.activa ? "" : " qcard--off"}"><div class="qcard__head">
          <label class="tgl" title="${bas ? "Aquesta pregunta sempre hi és" : "Mostra-la al formulari"}"><input type="checkbox" data-p="preguntes.${i}.activa" data-repinta ${p.activa ? "checked" : ""} ${bas ? "disabled" : ""} aria-label="Mostra «${esc(p.etiqueta)}»"><span class="tgl__track"></span></label>
          <button class="qcard__obre" data-c="obre" data-id="${p.id}" aria-expanded="${ob}"><span class="qcard__title">${esc(p.etiqueta) || "<i>Sense text</i>"}</span><small>${TIPUS[p.tipus]}${p.tipus === "nota" ? "" : p.obligatoria ? " · obligatòria" : " · opcional"}</small></button>
          <div class="cfg-rowtools">${`<button class="iconbtn cfg-tool" data-c="mou-p" data-i="${i}" data-a="${k ? l[k - 1][1] : ""}" ${k ? "" : "disabled"} aria-label="Puja">↑</button><button class="iconbtn cfg-tool" data-c="mou-p" data-i="${i}" data-a="${k < l.length - 1 ? l[k + 1][1] : ""}" ${k < l.length - 1 ? "" : "disabled"} aria-label="Baixa">↓</button>`}</div></div>
        ${ob ? `<div class="qcard__body"><div class="ed-graella">${camp(`preguntes.${i}.etiqueta`, p.tipus === "nota" || p.tipus === "accepta" ? "Títol" : "Pregunta")}
          ${bas ? "" : `<label class="ed-camp ed-camp--curt"><span>Tipus de resposta</span><select class="cfg-in" data-p="preguntes.${i}.tipus" data-repinta>${Object.entries(TIPUS).filter(([t]) => t !== "file" || b === "jugador").map(([t, n]) => `<option value="${t}"${t === p.tipus ? " selected" : ""}>${n}</option>`).join("")}</select></label>`}
          ${bas || p.tipus === "nota" ? "" : `<div class="ed-camp ed-camp--curt ed-camp--baix">${inter(`preguntes.${i}.obligatoria`, "Obligatòria", "data-repinta")}</div>`}
          ${AMB_OPCIONS.includes(p.tipus) ? `<label class="ed-camp"><span>Opcions</span><small>Una a cada línia.</small><textarea class="cfg-in" rows="${Math.max(2, p.opcions.length + 1)}" data-opcions="${i}">${esc(p.opcions.join("\n"))}</textarea></label>` : ""}
          ${b === "jugador" ? "" : camp(`preguntes.${i}.apartat`, "Apartat (opcional)", { ajuda: "Títol de la secció on surt. Buit: el de sempre." })}
          ${camp(`preguntes.${i}.ajuda`, ["nota", "accepta"].includes(p.tipus) ? "Text" : "Aclariment (opcional)", { area: Math.min(10, Math.max(2, Math.ceil((p.ajuda || "").length / 90))) })}</div>
          ${bas ? '<p class="ed-nota">El panell necessita aquesta pregunta: en pots canviar el text, però no treure-la.</p>' : `<button class="enllac-btn btn--anulla" data-c="treu-pregunta" data-i="${i}">Elimina la pregunta</button>`}</div>` : ""}</div>`;
    }).join("")}
      <div class="ed-afegeix"><select class="cfg-in" data-afegeix="${b}" aria-label="Afegeix una pregunta a ${nom}"><option value="">Afegeix una pregunta…</option><option value="*">Pregunta nova en blanc</option>${falten(b).length ? `<optgroup label="Habituals">${falten(b).map((h) => `<option value="${h[0]}">${esc(h[1])}</option>`).join("")}</optgroup>` : ""}</select></div></section>`;
  }).join("");
}

function correus() {
  return `<p class="cfg-hint">El resum de la inscripció, els noms i els imports s'hi afegeixen sols. Si deixes un text buit, se n'envia un de general.</p><div class="ed-graella">
    ${camp("textos.whatsapp", "Enllaç del grup de WhatsApp", { exemple: "https://chat.whatsapp.com/…" })}
    ${camp("textos.correu_assumpte", "Assumpte de la confirmació", { exemple: `Inscripció rebuda · ${E.nom}` })}
    ${camp("textos.correu_intro", "Text de la confirmació", { area: 3 })}${camp("textos.recordatori_intro", "Text del recordatori de pagament", { area: 3 })}${camp("textos.rebut_intro", "Text del rebut", { area: 3 })}</div>`;
}

async function desa() {
  const b = $("ed-desa"); b.disabled = true;
  try {
    const r = await api("campus_desa", { id: E.id, versio: E.versio, campus: E });
    haCanviatAlgo = true; carrega(r.campus, r.nom_club); pintaEditor(true); vista(); toast(E.obert ? "Desat. El formulari ja està al dia." : "Desat.");
  } catch (err) { b.disabled = false; toast(err.message, true); }
}

/* ---------- Dades del club ---------- */
async function ajustos() {
  let a;
  try { a = (await api("ajustos_llegeix")).ajustos; } catch (err) { return falla(err); }
  $("cfg-titol").textContent = "Dades del club";
  const c = (id, t, v, h) => `<label class="ed-camp"><span>${t}</span>${h ? `<small>${h}</small>` : ""}<input class="cfg-in" id="aj-${id}" value="${esc(v)}"></label>`;
  const N = { blau: "Blau", vermell: "Vermell", taronja: "Taronja", verd: "Verd" };
  cos().innerHTML = `<div class="ed-cap"><button class="btn btn--ghost btn--sm" data-c="torna">Tots els formularis</button></div><div class="cfg-panel"><div class="ed-graella">
    ${c("nom", "Nom", a.nom, "Surt a la capçalera dels formularis, als correus i al panell.")}${c("lema", "Lema", a.lema)}
    ${c("email_contacte", "Correu de contacte", a.email_contacte, "Les famílies hi responen i hi demanen canvis.")}${c("nom_club", "Nom del club", a.nom_club, "Per al preu especial dels seus jugadors.")}</div>
    <h3>Grups per edat</h3><div class="ed-grups">${a.grups.map((g) => `<div><b>${N[g.color]}</b><input class="cfg-in" inputmode="numeric" data-g="${g.color}" data-k="min" value="${g.min}" aria-label="${N[g.color]}, edat mínima"><span>a</span><input class="cfg-in" inputmode="numeric" data-g="${g.color}" data-k="max" value="${g.max}" aria-label="${N[g.color]}, edat màxima"><span>anys</span></div>`).join("")}</div>
    <div class="cfg-actions"><button class="btn btn--primary" data-c="desa-ajustos">Desa</button></div></div>`;
}
async function desaAjustos() {
  const g = {}; cos().querySelectorAll("[data-g]").forEach((x) => ((g[x.dataset.g] ||= { color: x.dataset.g })[x.dataset.k] = x.value.trim() === "" ? NaN : Number(x.value)));
  try {
    const { ajustos: a } = await api("ajustos_desa", { ajustos: { nom: $("aj-nom").value, lema: $("aj-lema").value, email_contacte: $("aj-email_contacte").value, nom_club: $("aj-nom_club").value, grups: Object.values(g) } });
    haCanviatAlgo = true; document.querySelectorAll("[data-camp-name]").forEach((n) => (n.textContent = a.nom)); toast("Desat."); llista();
  } catch (err) { toast(err.message, true); }
}

/* ---------- Previsualització ---------- */
let tVista, nVista = 0;
function previa(mostra) {
  const p = $("cfg-preview-pane"), f = $("cfg-preview-frame");
  p.hidden = !mostra; p.classList.remove("is-gran"); $("config-view").classList.toggle("has-preview", mostra);
  vistaLlesta = false;
  f.src = mostra ? `/c/${E.id}?preview=1` : "about:blank";
  if (mostra) ajusta();
}
addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.tipus === "previa-llesta") { vistaLlesta = true; vista(); } });
function programaVista() { clearTimeout(tVista); tVista = setTimeout(vista, 500); }
async function vista() {
  if (!E || !vistaLlesta) return;
  const n = ++nVista;
  // Petició a part, sense la pantalla de "Un moment…": no ha de tallar qui escriu.
  const r = await fetch("/api/panell", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "campus_vista", id: E.id, campus: E }) }).then((x) => x.json()).catch(() => null);
  if (!r || n !== nVista) return;
  if (!r.ok) { if (brut()) { $("ed-estat").textContent = r.error; } return; }
  if (brut()) $("ed-estat").textContent = "Hi ha canvis sense desar";
  $("cfg-preview-frame").contentWindow.postMessage({ tipus: "previa", campus: r.campus }, location.origin);
}
function ajusta() {
  const st = $("cfg-preview-stage"), d = st.querySelector(".cfg-preview__device"), sc = $("cfg-preview-scaler"), f = $("cfg-preview-frame");
  const mob = st.dataset.dev === "mobile"; $("config-view").dataset.previewDev = st.dataset.dev;
  const w = mob ? 400 : 1200, aw = d.clientWidth, ah = d.clientHeight; if (!aw) return;
  const k = aw / w; for (const x of [f, sc]) { x.style.width = w + "px"; x.style.height = Math.ceil(ah / k) + "px"; } sc.style.transform = `scale(${k})`;
}
addEventListener("resize", () => { if (E) ajusta(); });
document.querySelectorAll("#cfg-preview-pane .cfg-dev").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("#cfg-preview-pane .cfg-dev").forEach((x) => x.classList.toggle("is-active", x === b));
  $("cfg-preview-stage").dataset.dev = b.dataset.dev; ajusta();
}));
$("cfg-preview-tanca").addEventListener("click", () => $("cfg-preview-pane").classList.remove("is-gran"));

/* ---------- Esdeveniments ---------- */
cos().addEventListener("input", (e) => {
  const x = e.target;
  if (!E) return;
  if (x.dataset.p) {
    let v = x.type === "checkbox" ? x.checked : x.value;
    if ("num" in x.dataset) v = v.trim() === "" ? null : /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(",", ".")) : v;   // un valor estrany el rebutja el servidor amb un missatge
    posa(x.dataset.p, v);
    if (x.dataset.p === "nom") $("cfg-titol").textContent = v;
    if ("repinta" in x.dataset && x.tagName !== "SELECT") pintaEditor(true);
  } else if (x.dataset.opcions) E.preguntes[+x.dataset.opcions].opcions = x.value.split("\n").map((o) => o.trim()).filter(Boolean);
  else return;
  estat();
});
cos().addEventListener("change", async (e) => {
  const x = e.target;
  if (x.dataset.estat) {
    try { await api("campus_estat", { id: x.dataset.id, camp: x.dataset.estat, valor: x.checked }); haCanviatAlgo = true; toast(x.dataset.estat === "obert" ? (x.checked ? "Inscripcions obertes." : "Inscripcions tancades.") : "Fet."); llista(); }
    catch (err) { x.checked = !x.checked; falla(err); }
  } else if (x.dataset.p?.endsWith(".tipus")) {
    const p = E.preguntes[+x.dataset.p.split(".")[1]];
    if (AMB_OPCIONS.includes(p.tipus) && !p.opcions.length) p.opcions = ["Sí", "No"];
    pintaEditor(true);
  } else if (x.dataset.afegeix && x.value) {
    const b = x.dataset.afegeix, h = HABITUALS.find((y) => y[0] === x.value);
    let id = h ? h[0] : "p_" + crypto.randomUUID().slice(0, 8);
    const nova = { id, etiqueta: h ? h[1] : "", tipus: h ? h[2] : "text", bloc: b, opcions: h?.[4] ? [...h[4]] : [], obligatoria: !!h && !["info_medica", "telefon_2"].includes(id), activa: true, ajuda: "", exemple: "" };
    const ult = E.preguntes.map((p) => p.bloc).lastIndexOf(b);
    E.preguntes.splice(ult + 1, 0, nova); obertes.add(id); pintaEditor(true);
    const i = E.preguntes.indexOf(nova); cos().querySelector(`[data-p="preguntes.${i}.etiqueta"]`)?.focus();
  }
});
cos().addEventListener("click", async (e) => {
  const t = e.target.closest("[data-pest]");
  if (t) { pestanya = t.dataset.pest; return pintaEditor(); }
  const b = e.target.closest("[data-c]"); if (!b) return;
  const i = +b.dataset.i, id = b.dataset.id;
  const A = {
    nou: () => crea(), duplica: () => crea(id, b.dataset.nom), edita: () => edita(id), ajustos, "desa-ajustos": desaAjustos, desa,
    enllac: async () => { const u = `${location.origin}/c/${id}`; try { await navigator.clipboard.writeText(u); toast("Enllaç copiat: ja el pots enganxar al WhatsApp."); } catch { toast(u); } },
    elimina: async () => { if (await confirmModal({ title: "Eliminar el formulari?", message: `«${b.dataset.nom}» s'eliminarà del tot. No té cap inscripció.`, confirmLabel: "Elimina", danger: true })) try { await api("campus_esborra", { id }); haCanviatAlgo = true; llista(); } catch (err) { toast(err.message, true); } },
    torna: async () => { if (await potSortir()) llista(); },
    descarta: async () => { if (await confirmModal({ title: "Desfer els canvis?", message: "El formulari tornarà a quedar com l'última vegada que es va desar.", confirmLabel: "Desfés", danger: true })) { E = JSON.parse(original); pintaEditor(true); vista(); } },
    mira: () => { $("cfg-preview-pane").classList.add("is-gran"); ajusta(); vista(); },
    obre: () => { obertes.has(id) ? obertes.delete(id) : obertes.add(id); pintaEditor(true); },
    mou: () => { const l = E[b.dataset.l], j = i + +b.dataset.d; [l[i], l[j]] = [l[j], l[i]]; pintaEditor(true); },
    "mou-p": () => { const j = +b.dataset.a; [E.preguntes[i], E.preguntes[j]] = [E.preguntes[j], E.preguntes[i]]; pintaEditor(true); },
    "afegeix-setmana": () => {
      const u = E.setmanes.at(-1) || { places: null, mostra_places: true, preu: null, preu_reduit: null, preu_club: null, preu_club_reduit: null };
      let n = E.setmanes.length + 1; while (E.setmanes.some((s) => s.id === "S" + n)) n++;
      E.setmanes.push({ ...u, id: "S" + n, nom: `Setmana ${E.setmanes.length + 1}`, dates: "", inscrits: 0 }); pintaEditor(true);
    },
    "treu-setmana": () => { if (E.setmanes[i].inscrits) return toast("Aquesta setmana ja té inscrits i no es pot treure. Si no en vols més, posa-hi 0 places.", true); E.setmanes.splice(i, 1); pintaEditor(true); },
    "copia-preus": () => { const { preu, preu_reduit, preu_club, preu_club_reduit, places } = E.setmanes[i]; E.setmanes.forEach((s) => Object.assign(s, { preu, preu_reduit, preu_club, preu_club_reduit, places })); pintaEditor(true); toast("Copiat a totes les setmanes. Recorda desar."); },
    "treu-pregunta": async () => { if (await confirmModal({ title: "Eliminar la pregunta?", message: `«${E.preguntes[i].etiqueta || "Sense text"}» desapareixerà d'aquest formulari. Les respostes que ja tens es conserven.`, confirmLabel: "Elimina", danger: true })) { E.preguntes.splice(i, 1); pintaEditor(true); } }
  };
  A[b.dataset.c]?.();
});
