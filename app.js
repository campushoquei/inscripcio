/* ============================================================
   Casal d'hoquei — inscripcions (frontend)
   Formulari generat des de la config (Google Sheet).
   Per ara: un sol casal (estiu). Adjuntar fitxers + prefill local.
   ============================================================ */

// 🔧 Enganxa aquí la URL del teu Apps Script (acaba en /exec).
// Buida = MODE DEMO amb dades d'exemple.
// Si la pestanya Ajustes del full té la clau SCRIPT_URL, s'actualitzarà automàticament.
let SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzE_k_XmCIqxh_CL3spbE7-y4xyTMoQqqS29TA3clfWetIdTru7v_HqRRDBR_wRKCM3UQ/exec";

// 🔧 Quin formulari es mostra. Es llegeix de la URL: ...index.html?form=primavera
// Buit = formulari per defecte (les files del full sense columna "form").
const FORM_ID = (new URLSearchParams(location.search).get("form") || "").trim();

// ---- Mode PREVISUALITZACIÓ (per al panell d'administració) ----
// Amb ?preview=1 el formulari s'incrusta en un iframe dins del panell i rep la
// configuració EN DIRECTE per postMessage, sense xarxa ni enviaments. Així
// l'administrador veu com queda el web mentre edita, a l'instant.
const PREVIEW_MODE = new URLSearchParams(location.search).get("preview") === "1";
let PREVIEW_CONFIG = null;
if (PREVIEW_MODE) {
  document.documentElement.classList.add("is-preview");
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (!d || d.type !== "campus-preview-config") return;
    PREVIEW_CONFIG = d.config;
    SCRIPT_URL = "";                    // res de xarxa ni enviaments en preview
    if (d.formId != null) activeFormId = String(d.formId);
    const y = window.scrollY;           // conserva la posició d'scroll entre re-renders
    load().then(() => window.scrollTo(0, y));
  });
  // Avisa el pare que ja estem preparats per rebre la primera configuració.
  try { window.parent.postMessage({ type: "campus-preview-ready" }, "*"); } catch (e) {}
}

const STORAGE_KEY = "casal_hoquei_v1";
const DRAFT_KEY = "casal_hoquei_draft_v1";
const RETURNING_DISMISSED_KEY = "casal_hoquei_returning_dismissed";
const MAX_FILE_MB = 5;
const MAX_TOTAL_MB = 12;

// Anti-spam: moment de càrrega de la pàgina. Un enviament abans de MIN_SUBMIT_MS
// és impossible per a una persona (el formulari demana minuts): només un bot.
const FORM_OPENED_AT = Date.now();
const MIN_SUBMIT_MS = 5000;

// ---- Codi postal → població (llista local, sense APIs) ----
// En escriure un CP conegut, el camp "poblacio" s'omple sol. MAI trepitja res
// escrit a mà per l'usuari (només omple si és buit o si el valor anterior també
// el vam posar nosaltres). La llista no és exhaustiva: cobreix la zona del club
// (Penedès/Anoia) i les poblacions grans de Catalunya. Si un CP no hi és, no
// passa res: la família escriu la població com sempre. Afegir-ne més = una línia.
const CP_RANGES = [
  [8001, 8042, "Barcelona"],
  [8901, 8906, "L'Hospitalet de Llobregat"],
  [8910, 8918, "Badalona"],
  [8921, 8924, "Santa Coloma de Gramenet"],
  [8201, 8208, "Sabadell"],
  [8221, 8228, "Terrassa"],
  [8240, 8243, "Manresa"],
  [8301, 8304, "Mataró"],
  [8401, 8403, "Granollers"],
  [8172, 8174, "Sant Cugat del Vallès"],
  [8195, 8198, "Sant Cugat del Vallès"],
  [17001, 17007, "Girona"],
  [25001, 25008, "Lleida"],
  [43001, 43008, "Tarragona"],
  [43201, 43206, "Reus"],
];
const CP_POBLACIONS = {
  // Alt Penedès i rodalies (la zona del club)
  "08776": "Sant Pere de Riudebitlles",
  "08777": "Sant Quintí de Mediona",
  "08775": "Torrelavit",
  "08773": "Mediona",
  "08720": "Vilafranca del Penedès",
  "08770": "Sant Sadurní d'Anoia",
  "08730": "Santa Margarida i els Monjos",
  "08731": "Sant Martí Sarroca",
  "08733": "El Pla del Penedès",
  "08736": "Font-rubí",
  "08737": "Torrelles de Foix",
  "08739": "Subirats",
  "08790": "Gelida",
  "08791": "Sant Llorenç d'Hortons",
  "08792": "La Granada",
  // Anoia
  "08700": "Igualada",
  "08710": "Santa Margarida de Montbui",
  "08711": "Òdena",
  "08788": "Vilanova del Camí",
  "08786": "Capellades",
  "08784": "Piera",
  "08783": "Masquefa",
  // Baix Llobregat / Garraf
  "08760": "Martorell",
  "08740": "Sant Andreu de la Barca",
  "08750": "Molins de Rei",
  "08620": "Sant Vicenç dels Horts",
  "08630": "Abrera",
  "08640": "Olesa de Montserrat",
  "08800": "Vilanova i la Geltrú",
  "08810": "Sant Pere de Ribes",
  "08870": "Sitges",
  "08880": "Cubelles",
  "08820": "El Prat de Llobregat",
  "08830": "Sant Boi de Llobregat",
  "08840": "Viladecans",
  "08850": "Gavà",
  "08860": "Castelldefels",
  "08940": "Cornellà de Llobregat",
  "08950": "Esplugues de Llobregat",
  "08960": "Sant Just Desvern",
  "08970": "Sant Joan Despí",
  "08980": "Sant Feliu de Llobregat",
  // Vallès i Maresme
  "08100": "Mollet del Vallès",
  "08110": "Montcada i Reixac",
  "08130": "Santa Perpètua de Mogoda",
  "08150": "Parets del Vallès",
  "08160": "Montmeló",
  "08191": "Rubí",
  "08210": "Barberà del Vallès",
  "08290": "Cerdanyola del Vallès",
  "08440": "Cardedeu",
  "08450": "Llinars del Vallès",
  "08470": "Sant Celoni",
  "08340": "Vilassar de Mar",
  "08350": "Arenys de Mar",
  "08360": "Canet de Mar",
  "08370": "Calella",
  "08380": "Malgrat de Mar",
  // Resta de Catalunya (poblacions grans)
  "08930": "Sant Adrià de Besòs",
  "08500": "Vic",
  "08600": "Berga",
  "17190": "Salt",
  "17200": "Palafrugell",
  "17220": "Sant Feliu de Guíxols",
  "17230": "Palamós",
  "17300": "Blanes",
  "17310": "Lloret de Mar",
  "17500": "Ripoll",
  "17600": "Figueres",
  "17800": "Olot",
  "17820": "Banyoles",
  "25200": "Cervera",
  "25230": "Mollerussa",
  "25300": "Tàrrega",
  "25600": "Balaguer",
  "25700": "La Seu d'Urgell",
  "43700": "El Vendrell",
  "43800": "Valls",
  "43500": "Tortosa",
  "43820": "Calafell",
  "43830": "Torredembarra",
  "43840": "Salou",
  "43850": "Cambrils",
  "43870": "Amposta",
};
function cpToTown(cp) {
  if (!/^\d{5}$/.test(cp)) return "";
  if (CP_POBLACIONS[cp]) return CP_POBLACIONS[cp];
  const n = parseInt(cp, 10);
  for (const [a, b, town] of CP_RANGES) { if (n >= a && n <= b) return town; }
  return "";
}

const LOAD_HINTS = [
  "📋 Preparant la teva inscripció",
  "🏑 Buscant la millor línia de passada",
  "🛼 Fent els últims ajustos als patins",
  "✨ Donant els últims retocs",
];
let _hintTimer = null;
function startHintCycle() {
  const el = document.getElementById("load-hint");
  if (!el) return;
  const DOTS = [" .", " ..", " ..."];
  let phraseIdx = 0, dotsIdx = 0;
  const render = () => { el.textContent = LOAD_HINTS[phraseIdx] + DOTS[dotsIdx]; };
  render();
  _hintTimer = setInterval(() => {
    dotsIdx++;
    if (dotsIdx >= DOTS.length) {
      dotsIdx = 0;
      phraseIdx = (phraseIdx + 1) % LOAD_HINTS.length;
    }
    render();
  }, 600);
}
function stopHintCycle() {
  clearInterval(_hintTimer);
  _hintTimer = null;
}

// Textos llargs de les autoritzacions
const T_ACTIVITAT = "Autoritzo el meu fill/a a dur a terme les activitats programades al casal (esport, sortides, piscina, etc.), que es realitzaran del 29 de juny al 31 de juliol de 2026, tant a peu com en vehicle privat o públic. La responsabilitat de custòdia del club sobre l'infant serà exclusivament dins l'horari del casal, i passarà als tutors un cop finalitzada l'activitat.";
const T_VEHICLE = "Autoritzo a usar un vehicle privat per al desplaçament no urgent ni especialitzat en cas de necessitar atenció mèdica. També autoritzo a efectuar petites cures per part de l'equip de monitors.";
const T_IMATGE = "Autoritzo que la imatge del meu fill/a pugui aparèixer en fotografies i filmacions d'activitats del club, publicades a les pàgines oficials del club E7 i CP Riudebitlles i a Instagram, Twitter i Facebook, amb finalitats esportives i promocionals.";
const T_MEDICA = "Indica al·lèrgies, intoleràncies, medicació habitual, malalties o necessitats especials que l'equip hagi de conèixer. Si no n'hi ha cap, deixa-ho en blanc.";
const T_MEDICACIO = "Autoritzo el personal del casal a administrar la medicació indicada i a prendre les mesures necessàries, incloent-hi l'atenció mèdica, en cas d'urgència, si no s'ha pogut contactar amb la família.";
// Clàusula informativa de protecció de dades (RGPD art. 13 + LOPDGDD). Substitueix el
// [NIF] i el [domicili] pels reals del club (fes-ho també a la pestanya Ajustes del full).
const T_LOPD = "Responsable: Club Esportiu E7 / CP Riudebitlles (NIF [completar]), domicili [completar], correu coordinaciocpriudebitlles@gmail.com. Finalitat: gestionar la inscripció i la participació al casal, comunicar-nos amb les famílies i complir les obligacions legals de l'activitat. Legitimació: l'execució de la inscripció i el teu consentiment; les dades de salut (targeta sanitària, al·lèrgies, medicació) i la imatge es tracten amb el teu consentiment explícit, que pots retirar en qualsevol moment. Destinataris: no se cedeixen dades a tercers, excepte obligació legal o les entitats necessàries per a l'activitat (asseguradora o serveis mèdics en cas d'urgència). Conservació: mentre duri la relació i durant els terminis legalment exigibles; les dades de salut i imatge s'eliminen en acabar la finalitat o si retires el consentiment. Drets: pots exercir l'accés, rectificació, supressió, limitació, portabilitat i oposició, i retirar el consentiment, escrivint a coordinaciocpriudebitlles@gmail.com. També pots presentar una reclamació davant l'Agència Espanyola de Protecció de Dades (www.aepd.es). En signar aquest formulari declares que ets el pare/mare o tutor/a legal de l'infant i que les dades facilitades són certes.";

// ---- Config d'exemple (mode demo) ----
const DEMO_CONFIG = {
  settings: {
    nombre_campus: "Campus Hoquei Riudebitlles",
    club: "El plaer de jugar!",
    temporada: "2026",
    lema: "Inscripcions obertes",
    hero_titulo: "Campus d'Hoquei Riudebitlles",
    intro: "Completa la inscripció, tria les setmanes i adjunta la targeta sanitària.",
    hero_dates: "29 juny – 31 juliol",
    hero_horari: "9 – 13 h",
    hero_lloc: "Sant Pere de Riudebitlles",
    hero_edats: "De 4 a 16 anys",
    email_contacto: "coordinaciocpriudebitlles@gmail.com",
    email_asunto: "Inscripció rebuda · Casal Hoquei Estiu 2026",
    email_intro: "Hem rebut la inscripció. Aquí tens el resum:",
    texto_boton: "Enviar inscripció",
    mensaje_exito: "T'hem enviat un correu amb el resum. Si has de fer algun canvi, escriu-nos.",
    consentimiento: "He llegit i accepto la informació sobre protecció de dades i les autoritzacions d'aquest formulari del Club Esportiu E7.",
    semanas_obligatorias: true
  },
  campuses: [],  // un sol casal de moment; els campus s'implementaran després
  weeks: [
    { id: "S1", etiqueta: "Setmana 1", fechas: "29 juny – 3 juliol" },
    { id: "S2", etiqueta: "Setmana 2", fechas: "6 – 10 juliol" },
    { id: "S3", etiqueta: "Setmana 3", fechas: "13 – 17 juliol", plazas: 0, plazas_restantes: 0 },
    { id: "S4", etiqueta: "Setmana 4", fechas: "20 – 24 juliol" },
    { id: "S5", etiqueta: "Setmana 5", fechas: "27 – 31 juliol" }
  ],
  fields: [
    // Dades del jugador/a
    { id: "nom_jugador", etiqueta: "Nom i cognoms", tipo: "text", obligatorio: true, grupo: "Dades del jugador/a", orden: 1 },
    { id: "data_naixement", etiqueta: "Data de naixement", tipo: "date", obligatorio: true, ayuda: "Exemple: 18/11/2018", grupo: "Dades del jugador/a", orden: 2 },
    { id: "sap_nedar", etiqueta: "Sap nedar?", tipo: "radio", opciones: "Sí|No", obligatorio: true, grupo: "Dades del jugador/a", orden: 3 },
    { id: "info_medica", etiqueta: "Informació mèdica rellevant", tipo: "textarea", obligatorio: false, ayuda: T_MEDICA, grupo: "Dades del jugador/a", orden: 3.1 },
    { id: "aut_medicacio", etiqueta: "Autorització mèdica i de medicació", tipo: "radio", opciones: "Sí|No", obligatorio: true, ayuda: T_MEDICACIO, grupo: "Dades del jugador/a", orden: 3.2 },
    // Dades del pare/mare/tutor
    { id: "nom_tutor", etiqueta: "Nom i cognoms del tutor/a", tipo: "text", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 4 },
    { id: "nif", etiqueta: "NIF", tipo: "text", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 5 },
    { id: "adreca", etiqueta: "Adreça", tipo: "text", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 6 },
    { id: "poblacio", etiqueta: "Població", tipo: "text", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 7 },
    { id: "codi_postal", etiqueta: "Codi postal", tipo: "text", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 8 },
    { id: "telefon", etiqueta: "Telèfon", tipo: "tel", obligatorio: true, grupo: "Dades del pare/mare/tutor", orden: 9 },
    { id: "email", etiqueta: "Email", tipo: "email", obligatorio: true, ayuda: "Hi enviarem la confirmació.", grupo: "Dades del pare/mare/tutor", orden: 10 },
    // Autoritzacions
    { id: "aut_activitat", etiqueta: "Autorització de l'activitat", tipo: "radio", opciones: "Sí|No", obligatorio: true, ayuda: T_ACTIVITAT, grupo: "Autoritzacions", orden: 11 },
    { id: "aut_vehicle", etiqueta: "Autorització de vehicle i cures", tipo: "radio", opciones: "Sí|No", obligatorio: true, ayuda: T_VEHICLE, grupo: "Autoritzacions", orden: 12 },
    { id: "drets_imatge", etiqueta: "Drets d'imatge", tipo: "radio", opciones: "Sí|No", obligatorio: true, ayuda: T_IMATGE, grupo: "Autoritzacions", orden: 13 },
    // Documentació
    { id: "targeta_sanitaria", etiqueta: "Còpia de la targeta sanitària", tipo: "file", opciones: "image/*,application/pdf", obligatorio: false, ayuda: "Foto o PDF. Si ja l'has enviat altres anys, pots saltar aquest pas o enviar-la a coordinaciocpriudebitlles@gmail.com.", grupo: "Documentació", orden: 14 },
    // Protecció de dades
    { id: "nota_lopd", etiqueta: "Protecció de dades", tipo: "nota", ayuda: T_LOPD, grupo: "Protecció de dades", orden: 15 }
  ],
  form:  { id: "estiu", nombre: "Casal d'Estiu 2026",      habilitado: true, estacio: "estiu" },
  forms: [
    { id: "estiu",     nombre: "Casal d'Estiu 2026",        habilitado: true, estacio: "estiu" },
    { id: "primavera", nombre: "Casal de Primavera 2027",   habilitado: true, estacio: "primavera" },
    { id: "hivern",    nombre: "Casal de Nadal 2026",       habilitado: true, estacio: "hivern" }
  ]
};

// ---- Estat ----
let CONFIG = null;
let currentCampus = null;
let activeFormId = FORM_ID;     // pot canviar quan l'usuari alterna formularis al hero
let allForms = [];              // llista de formularis disponibles (del config)
let currentFormIdx = 0;         // índex actiu al slider del hero
let heroTouchStartX = 0;        // per al swipe tàctil
let childCount = 1;            // quants jugadors/es s'estan inscrivint alhora
let returningDismissed = false; // l'usuari ha tancat la barra "ja t'havíem vist"
let recoverAvailable = false;   // hi ha dades desades per recuperar (controla la icona de la nav)
let wizardSteps = [];          // llista de .section del wizard (buit = sense wizard)
let wizardStep  = 0;           // índex del pas actual
let draftSaveTimer = null;
const fileStore = {};
const els = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  document.body.classList.add("page--loading");
  cache();
  hideReturning();
  returningDismissed = loadReturningDismissed();
  els.retry.addEventListener("click", load);
  els.form.addEventListener("submit", onSubmit);
  // En marcar el consentiment, treu el resaltat d'error que hi pugui haver.
  const consentInput = document.getElementById("consent");
  if (consentInput) consentInput.addEventListener("change", () => {
    if (consentInput.checked) consentInput.closest(".consent")?.classList.remove("consent--invalid");
  });
  els.form.addEventListener("input", () => { scheduleDraftSave(); scheduleUiUpdate(); });
  els.form.addEventListener("change", () => { scheduleDraftSave(); scheduleUiUpdate(); });
  // Intro als camps de text = saltar al següent camp visible (no enviar el
  // formulari per accident). Al mòbil, amb enterkeyhint, la tecla diu "Següent".
  els.form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const t = e.target;
    if (!t.matches("input") || ["checkbox", "radio", "file", "hidden"].includes(t.type)) return;
    e.preventDefault();
    const focusables = [...els.form.querySelectorAll("input, select, textarea")].filter((el) =>
      !el.disabled && el.type !== "hidden" && el.type !== "file" &&
      el.offsetParent !== null && !el.closest(".hp-field")
    );
    const next = focusables[focusables.indexOf(t) + 1];
    if (next) next.focus();
    else t.blur();   // últim camp: tanca el teclat
  });
  initSignature();
  els.another.addEventListener("click", () => withViewTransition(resetForNew));
  els.returningClose.addEventListener("click", dismissReturning);
  if (els.returningToggle) els.returningToggle.addEventListener("click", toggleReturning);
  if (els.printBtn) els.printBtn.addEventListener("click", () => window.print());
  const topPrice = document.getElementById("topbar-price");
  if (topPrice) topPrice.addEventListener("click", toggleChildrenPopup);
  setupIOSBarFix();
  setupHeroParallax();
  await load();
}

// Parallax del hero (mòbil): en fer scroll, el hero baixa a mitja velocitat i
// el formulari (z-index per sobre) llisca per damunt seu, com un full que el
// va tapant. Fora del mòbil o amb reduced-motion, el transform es neteja.
function setupHeroParallax() {
  const hero = document.getElementById("hero");
  if (!hero) return;
  const mq = window.matchMedia("(max-width: 520px)");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let ticking = false;
  const update = () => {
    ticking = false;
    if (!mq.matches || reduce.matches) { hero.style.transform = ""; return; }
    const y = Math.max(0, window.scrollY);
    // Factor baix = el hero marxa més de pressa (a 0.3, surt al 70% de la
    // velocitat de l'scroll) mantenint la sensació de full que el tapa.
    hero.style.transform = `translate3d(0, ${Math.round(y * 0.3)}px, 0)`;
  };
  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  try { mq.addEventListener("change", update); } catch {}
  update();
}

// iOS Safari minimitza la seva barra inferior en fer scroll i reserva la franja del fons
// de la pantalla per fer-la reaparèixer: el primer toc als nostres botons hi "desperta" la
// barra del Safari en comptes de clicar. Detectem aquest estat (l'àrea visible creix quan
// la barra del Safari desapareix) i, via la classe a <body>, pugem els botons per sobre
// d'aquesta zona. Quan la barra del Safari torna, ja aixeca la nostra i reduïm el padding.
// Només té efecte visual a iOS (el CSS està darrere d'un @supports).
function setupIOSBarFix() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  // Alçada visible inicial = estat amb la barra del navegador PRESENT (a la càrrega sempre hi és).
  // La fem servir de referència en comptes d'assumir res: així mai marquem "amagada" de més.
  let baseH = null;
  const update = () => {
    const visible = vv ? vv.height : window.innerHeight;
    if (baseH === null) baseH = visible;
    // El creixement de l'àrea visible respecte de l'inicial = alçada REAL de la barra del
    // navegador que s'ha amagat. El teclat la fa més petita → creixement negatiu → mai amagada.
    const grew = visible - baseH;
    const toolbarHidden = grew > 30;
    if (toolbarHidden) {
      // Elevem els botons exactament l'alçada mesurada de la barra del navegador. Així s'adapta
      // sol a cada navegador (Safari, Chrome…) en comptes d'un valor fix calibrat per a un de sol.
      // Acotat a un rang raonable per si un navegador retorna una mesura estranya.
      const lift = Math.min(72, Math.max(30, Math.round(grew)));
      root.style.setProperty("--bar-lift", lift + "px");
    }
    document.body.classList.toggle("ios-toolbar-hidden", toolbarHidden);
  };
  if (vv) {
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
  }
  // En girar el dispositiu, les alçades canvien: re-establim la referència.
  window.addEventListener("orientationchange", () => { baseH = null; update(); });
  update();
}

function cache() {
  const id = (x) => document.getElementById(x);
  ["loading","load-error","load-error-hint","closed","retry","form","form-sections",
   "submit-btn","submit-note","done","done-text","done-summary","another",
   "returning","returning-text","returning-actions","returning-close","returning-toggle","consent-text","print-btn"]
    .forEach((k) => (els[k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = id(k)));
  els.sections = id("form-sections");
}

// ---- Helpers ----
function revealHero() {
  document.body.classList.remove("page--loading");
  requestAnimationFrame(function() {
    var hero = document.getElementById("hero");
    if (hero) hero.classList.remove("hero--init");
  });
}

// ---- Skeleton de càrrega ----
function renderSkeleton() {
  const prev = document.getElementById("form-skeleton");
  if (prev) prev.remove();
  const sk = document.createElement("div");
  sk.id = "form-skeleton";
  sk.className = "form-skeleton";
  [[4, true], [5, true], [3, false]].forEach(([n, inputs]) => {
    const card = document.createElement("div"); card.className = "skeleton-card";
    const fields = Array.from({ length: n }, (_, i) => inputs
      ? `<div class="skeleton-field"><span class="skeleton-line skeleton-label"></span><span class="skeleton-line skeleton-input"></span></div>`
      : `<div class="skeleton-field"><span class="skeleton-line skeleton-label" style="width:${[60,45,72,55][i]}%"></span></div>`
    ).join("");
    card.innerHTML = `<div class="skeleton-head"><span class="skeleton-line skeleton-num"></span><span class="skeleton-line skeleton-title"></span></div>${fields}`;
    sk.appendChild(card);
  });
  els.loading.appendChild(sk);
}

// ---- Càrrega ----
async function load() {
  // En preview, esperem la primera config del pare abans de renderitzar res.
  if (PREVIEW_MODE && !PREVIEW_CONFIG) { els.loading.hidden = false; els.form.hidden = true; return; }
  document.body.classList.remove("page--no-forms");
  els.loading.hidden = false; els.loadError.hidden = true; els.closed.hidden = true;
  els.form.hidden = true; els.done.hidden = true;
  hideSendError();
  hideReturning();
  startHintCycle();
  try {
    CONFIG = await fetchConfig();
    if (CONFIG.settings && CONFIG.settings.SCRIPT_URL) SCRIPT_URL = CONFIG.settings.SCRIPT_URL.trim();
    // Sense ?form= a la URL, el backend resol el formulari per defecte (el primer
    // habilitat): adoptem el seu id perquè pujades i enviament el portin explícit.
    if (!activeFormId && CONFIG.form && CONFIG.form.id) {
      activeFormId = CONFIG.form.id;
      if (!CONFIG_CACHE[activeFormId]) CONFIG_CACHE[activeFormId] = structuredClone(CONFIG);
    }
    applySettings(CONFIG.settings || {});
    initHeroSlider();
    // Tancat si: el formulari actiu està deshabilitat, o bé —quan hi ha llista de
    // formularis— cap d'ells està habilitat. Així, si tots són FALSE, es mostra la
    // pantalla de "no hi ha formularis" encara que el backend n'hagi resolt un per defecte.
    const formsList = CONFIG.forms || [];
    const anyFormEnabled = formsList.some(function (f) { return f.id && f.habilitado !== false; });
    const allFormsDisabled = formsList.length > 0 && !anyFormEnabled;
    if ((CONFIG.form && CONFIG.form.habilitado === false) || allFormsDisabled) {
      document.body.classList.add("page--no-forms");
      stopHintCycle(); els.loading.hidden = true; els.closed.hidden = false;
      revealHero(); return;
    }
    const open = enabledCampuses();
    if (CONFIG.campuses && CONFIG.campuses.length && open.length === 0) {
      document.body.classList.add("page--no-forms");
      stopHintCycle(); els.loading.hidden = true; els.closed.hidden = false;
      revealHero(); return;
    }
    currentCampus = open.length ? open[0].id : null;
    renderForm();
    stopHintCycle(); els.loading.hidden = true; els.form.hidden = false;
    signature._resize?.();   // el canvas ja té mida real: ajusta'l a la densitat de píxels
    revealHero();
    updateProgress();
    updateAllPrices();
    maybeShowReturning();
  } catch (err) {
    console.error(err);
    stopHintCycle(); els.loading.hidden = true; els.loadError.hidden = false;
    revealHero();
    if (!SCRIPT_URL) els.loadErrorHint.textContent = "Encara no has configurat la URL del servidor (SCRIPT_URL a app.js).";
  }
}

// Cache en memòria de les configs per formulari: tornar a un formulari ja
// visitat (pills/swipe del hero) és instantani en lloc de repetir el fetch.
// Les places poden quedar antigues, però checkPlacesBeforeSend() les reverifica
// amb `fresh: true` just abans d'enviar.
const CONFIG_CACHE = {};
async function fetchConfig(fresh) {
  if (PREVIEW_MODE) return structuredClone(PREVIEW_CONFIG || DEMO_CONFIG);
  if (!SCRIPT_URL) return structuredClone(DEMO_CONFIG);
  const key = activeFormId || "__default";
  if (!fresh && CONFIG_CACHE[key]) return structuredClone(CONFIG_CACHE[key]);
  const res = await fetch(`${SCRIPT_URL}?action=config&form=${encodeURIComponent(activeFormId)}`, { method: "GET" });
  if (!res.ok) throw new Error("config HTTP " + res.status);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  CONFIG_CACHE[key] = structuredClone(data);
  return data;
}
function enabledCampuses() { return (CONFIG.campuses || []).filter((c) => c.habilitado !== false); }

// ---- Settings ----
function applySettings(s) {
  const setText = (sel, val) => document.querySelectorAll(sel).forEach((n) => { if (val != null) n.textContent = val; });
  setText("[data-camp-name]", s.nombre_campus);
  setText("[data-club]", s.club);
  setText("[data-season]", s.temporada);
  setText("[data-tagline]", s.lema);
  setText("[data-hero-title]", s.hero_titulo || (CONFIG && CONFIG.form && CONFIG.form.nombre));
  setText("[data-intro]", s.intro);
  setText("[data-submit-text]", s.texto_boton);
  if (s.consentimiento) els.consentText.textContent = s.consentimiento;
  if (s.nombre_campus) {
    document.title = `Inscripcions · ${s.nombre_campus}`;
    const ogTitle = document.getElementById("og-title");
    if (ogTitle) ogTitle.setAttribute("content", `Inscripcions · ${s.nombre_campus}`);
  }
  if (s.intro) {
    const ogDesc = document.getElementById("og-desc");
    if (ogDesc) ogDesc.setAttribute("content", s.intro);
  }
  renderHeroFacts(s);
}

// ---- Fitxa de convocatòria (xips de dades del hero) ----
// Cada xip surt d'una clau de Settings (totes opcionals; només es pinten les que
// tenen valor). Amb la columna `form` es personalitzen per formulari, com la resta:
//   hero_dates · hero_horari · hero_lloc · hero_edats
const HERO_FACTS = [
  { key: "hero_dates", label: "Dates", icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>' },
  { key: "hero_horari", label: "Horari", icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
  { key: "hero_edats", label: "Edats", icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
  { key: "hero_lloc", label: "Lloc", icon: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>' }
];
function renderHeroFacts(s) {
  const box = document.getElementById("hero-facts");
  if (!box) return;
  const facts = HERO_FACTS.filter((f) => s[f.key] != null && String(s[f.key]).trim() !== "");
  box.hidden = !facts.length;
  box.innerHTML =
    `<div class="hero-facts__track">` +
      facts.map((f) =>
        `<span class="hero-fact">` +
          `<span class="hero-fact__icon" aria-hidden="true">` +
            `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${f.icon}</svg>` +
          `</span>` +
          `<span class="hero-fact__body">` +
            `<span class="hero-fact__label">${escapeHtml(f.label)}</span>` +
            `<span class="hero-fact__value">${escapeHtml(String(s[f.key]))}</span>` +
          `</span>` +
        `</span>`
      ).join("") +
    `</div>`;
}

// ---- Hero Slider ----
function initHeroSlider() {
  const forms = (CONFIG.forms || []).filter(function(f) { return f.habilitado !== false && f.id; });
  allForms = forms;

  const curId = (CONFIG.form && CONFIG.form.id) || activeFormId;
  currentFormIdx = Math.max(0, forms.findIndex(function(f) { return f.id === curId; }));

  const estacio = (CONFIG.form && CONFIG.form.estacio)
    || (forms[currentFormIdx] && forms[currentFormIdx].estacio)
    || inferSeason(curId);
  applyHeroTheme(estacio);

  const hero = document.getElementById("hero");
  const nav  = document.getElementById("hero-nav");

  if (!hero || !nav) return;

  if (forms.length < 2) {
    nav.hidden = true;
    hero.classList.remove("has-slider");
    return;
  }
  nav.hidden = false;
  hero.classList.add("has-slider");

  // Pills amb el nom de cada formulari
  const SEASON_ICONS = { estiu: "☀", hivern: "❄", primavera: "🌿", tardor: "⚡️" };
  nav.innerHTML = "";
  forms.forEach(function(f, i) {
    const season = f.estacio || inferSeason(f.id);
    const icon = SEASON_ICONS[season] || "";
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "hero-pill" + (i === currentFormIdx ? " is-active" : "");
    pill.innerHTML = (icon ? "<span class=\"hero-pill__icon\" aria-hidden=\"true\">" + icon + "</span>" : "")
      + "<span>" + escapeHtml(f.nombre || f.id) + "</span>";
    pill.setAttribute("aria-pressed", String(i === currentFormIdx));
    pill.addEventListener("click", function() {
      // Si l'usuari ha lliscat per fer scroll dels pills, no ho considerem un clic
      if (nav._dragged) return;
      switchHeroForm(i);
    });
    nav.appendChild(pill);
  });

  // Detecció de drag dins de la barra de pills: distingeix scroll horitzontal d'un clic (init once)
  if (!nav.dataset.dragInit) {
    nav.dataset.dragInit = "1";
    let startX = 0, startY = 0;
    nav.addEventListener("touchstart", function(e) {
      nav._dragged = false;
      startX = e.touches[0].clientX; startY = e.touches[0].clientY;
    }, { passive: true });
    nav.addEventListener("touchmove", function(e) {
      if (Math.abs(e.touches[0].clientX - startX) > 8 || Math.abs(e.touches[0].clientY - startY) > 8) {
        nav._dragged = true;
      }
    }, { passive: true });
    // Anul·la el clic sintètic que el navegador dispara just després d'un drag
    nav.addEventListener("click", function(e) {
      if (nav._dragged) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  }

  // Swipe tàctil del hero per canviar de formulari (init once)
  if (!hero.dataset.swipeInit) {
    hero.dataset.swipeInit = "1";
    let startY = 0;
    hero.addEventListener("touchstart", function(e) {
      // Si el toc comença dins de la barra de pills (scroll propi) o de la fitxa
      // de dades (text pla, sense comportament), ignorem el swipe del hero
      if (e.target.closest("#hero-nav") || e.target.closest("#hero-facts")) { heroTouchStartX = null; return; }
      heroTouchStartX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });
    hero.addEventListener("touchend", function(e) {
      if (heroTouchStartX == null) return;
      const dx = e.changedTouches[0].clientX - heroTouchStartX;
      const dy = e.changedTouches[0].clientY - startY;
      // Només swipe clarament horitzontal (un scroll vertical no ha de canviar de formulari)
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      switchHeroForm(dx < 0
        ? (currentFormIdx + 1) % allForms.length
        : (currentFormIdx - 1 + allForms.length) % allForms.length);
    }, { passive: true });
  }
}

function inferSeason(formId) {
  const id = String(formId || "").toLowerCase();
  if (/estiu|verano|summer/.test(id))       return "estiu";
  if (/hivern|invierno|winter|nadal/.test(id)) return "hivern";
  if (/primavera|spring/.test(id))           return "primavera";
  // "posa't les piles" (pretemporada de final d'agost/setembre) és de tardor
  if (/tardor|otono|autumn|fall|piles|pretemporada|setembre/.test(id)) return "tardor";
  return "estiu"; // per defecte
}

function applyHeroTheme(estacio) {
  const hero = document.getElementById("hero");
  if (!hero) return;
  const s = String(estacio || "").toLowerCase().trim();
  ["estiu", "hivern", "primavera", "tardor"].forEach(function(x) { hero.classList.remove("season-" + x); });
  if (s) hero.classList.add("season-" + s);
  applySeasonBrand(s);
}

// Tenyeix la barra del navegador (meta theme-color) i el favicon amb l'accent de
// l'estació activa: a Android/Chrome el marc del navegador fa joc amb el hero.
const SEASON_BRAND = { estiu: "#C28A00", primavera: "#15A349", tardor: "#D97706", hivern: "#1F5AE0" };
function applySeasonBrand(estacio) {
  const accent = SEASON_BRAND[estacio] || "#0E2A63";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", accent);
  // Favicon: el logo amb un punt de l'accent a la cantonada (dibuixat en canvas).
  // El número de seqüència evita que, canviant ràpid de formulari, una càrrega
  // antiga que arriba tard pinti el color de l'estació equivocada.
  const seq = (applySeasonBrand._seq = (applySeasonBrand._seq || 0) + 1);
  try {
    const img = new Image();
    img.onload = () => {
      if (seq !== applySeasonBrand._seq) return;
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 64;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, 64, 64);
        ctx.beginPath(); ctx.arc(49, 49, 13, 0, Math.PI * 2);
        ctx.fillStyle = accent; ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = "#fff"; ctx.stroke();
        const link = document.querySelector('link[rel="icon"]');
        if (link) link.href = c.toDataURL("image/png");
      } catch {}
    };
    img.src = "logo.png";
  } catch {}
}

// Executa un canvi de vista amb la View Transitions API (fosa suau) si el
// navegador la suporta i l'usuari no prefereix menys moviment; si no, directe.
function withViewTransition(fn) {
  if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(fn);
  } else {
    fn();
  }
}

async function switchHeroForm(idx) {
  if (idx === currentFormIdx || !allForms[idx]) return;
  currentFormIdx = idx;
  activeFormId = allForms[idx].id;

  const hero = document.getElementById("hero");
  if (hero) hero.classList.add("hero--init");

  // Amb la config en cache el canvi és instantani → val la pena la fosa (morph).
  // Sense cache hi ha fetch pel mig: la transició congelaria la pàgina, millor no.
  const cached = !SCRIPT_URL || !!CONFIG_CACHE[activeFormId || "__default"];
  if (cached && document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(() => load());
  } else {
    await load();
  }
}

// ---- Render ----
function renderForm() {
  // Si el bloc de consentiment estava dins de les seccions (re-render), el recuperem primer.
  // IMPORTANT: l'identifiquem pel #consent real, no per .consent: el camp "drets d'imatge"
  // també fa servir la classe .consent i, en ser el primer del DOM, abans es rescatava per
  // error i s'esborrava el consentiment de protecció de dades (getElementById("consent") = null).
  const consentEl = document.getElementById("consent")?.closest(".consent");
  if (consentEl && consentEl.closest("#form-sections")) {
    document.getElementById("price-total-card").insertAdjacentElement("beforebegin", consentEl);
  }
  // Igual que el consentiment: rescata la signatura de dins de les seccions (re-render)
  // perquè no s'esborri en buidar #form-sections.
  const signatureEl = document.getElementById("signature-field");
  if (signatureEl && signatureEl.closest("#form-sections")) {
    els.form.querySelector(".submit-row").insertAdjacentElement("beforebegin", signatureEl);
  }

  els.sections.innerHTML = "";
  childCount = Math.max(1, childCount || 1);
  let n = 0;
  const open = enabledCampuses();
  if (open.length > 1) { n++; els.sections.appendChild(sectionEl(n, "Tria el casal", [campusPickerEl(open)])); }

  const allFields = [...(CONFIG.fields || [])].sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const fileFields = allFields.filter((f) => f.tipo === "file");
  const nonFileFields = allFields.filter((f) => f.tipo !== "file");

  const groups = []; const byName = {};
  for (const f of nonFileFields) {
    const g = f.grupo || "Inscripció";
    if (!byName[g]) { byName[g] = { name: g, fields: [] }; groups.push(byName[g]); }
    byName[g].fields.push(f);
  }
  const childGroup = detectChildGroup(groups);
  for (const g of groups) {
    if (g.name === childGroup) { n++; els.sections.appendChild(childrenSectionEl(n, g, fileFields)); }
    else if (g.fields.length) { n++; els.sections.appendChild(sectionEl(n, g.name, g.fields.map((f) => fieldEl(f)))); }
  }

  // Mou el consentiment i la signatura dins de l'última secció (Protecció de dades),
  // així al wizard (mòbil) surten al pas final i no a tots els passos.
  const lastSection = els.sections.querySelector(".section:last-child");
  if (lastSection && consentEl) lastSection.appendChild(consentEl);
  if (lastSection && signatureEl) { lastSection.appendChild(signatureEl); signature._resize?.(); }

  initWizard();
  setupSectionReveal();
}

// ---- Aparició de seccions amb l'scroll (PC, sense wizard) ----
// El JS afegeix .sec-reveal (estat ocult) i l'observer la converteix en .sec-inview
// en entrar al viewport. Com que l'estat ocult només el posa el JS, si alguna cosa
// falla o l'usuari prefereix menys moviment, les seccions es veuen amb normalitat.
let sectionRevealIO = null;
function setupSectionReveal() {
  if (wizardSteps.length) return;   // al wizard les seccions van per passos
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!sectionRevealIO) {
    sectionRevealIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("sec-inview");
          sectionRevealIO.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  }
  els.sections.querySelectorAll(".section").forEach((sec) => {
    sec.classList.add("sec-reveal");
    sectionRevealIO.observe(sec);
  });
}

// ---- Wizard de passos ----
function initWizard() {
  // Elimina wizard anterior (re-render)
  const oldNav = document.getElementById("wizard-nav");
  if (oldNav) oldNav.remove();
  document.body.classList.remove("has-wizard", "wizard-inner");
  // El xip de resum del topbar és exclusiu del wizard: amagat fins que
  // renderWizardNav decideixi mostrar-lo (passos ≥ 2)
  const topChip = document.getElementById("topbar-price");
  if (topChip) topChip.hidden = true;

  // Restaura visibilitat per defecte
  const priceCard  = document.getElementById("price-total-card");
  const submitRow  = els.form.querySelector(".submit-row");
  if (priceCard) priceCard.hidden = false;
  if (submitRow) submitRow.hidden = false;
  // (res a netejar — el padding ja no s'aplica)

  wizardSteps = [...els.sections.querySelectorAll(".section")];
  wizardStep  = 0;

  // Al PC (pointer: fine) mostrem el formulari complet sense wizard
  if (!window.matchMedia("(pointer: coarse)").matches) {
    wizardSteps = [];
    // Assegura que totes les seccions siguin visibles
    els.sections.querySelectorAll(".section").forEach((s) => { s.hidden = false; });
    return;
  }

  if (wizardSteps.length <= 1) { wizardSteps = []; return; }

  // Amaga el botó d'enviament original; en creem un al wizard nav
  if (submitRow) submitRow.hidden = true;

  // scroll-padding-bottom al CSS fa que scrollIntoView respecti la barra sense afegir espai visual

  // Barra de navegació inferior (sticky)
  const nav = document.createElement("div");
  nav.id = "wizard-nav";
  nav.className = "wizard-nav";
  const submitLabel = (CONFIG && CONFIG.settings && CONFIG.settings.texto_boton)
    || (els.submitBtn && els.submitBtn.querySelector(".btn__label") && els.submitBtn.querySelector(".btn__label").textContent)
    || "Enviar inscripció";
  const CHEV_LEFT =
    `<svg class="wz-chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
  const CHEV_RIGHT =
    `<svg class="wz-chev" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;
  const HIST_SVG =
    `<span class="wizard-nav__recover-icon"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l3 2"/></svg></span>`;
  nav.innerHTML =
    // Popup de fills (s'obre cap amunt)
    `<div class="wizard-children-popup" id="wizard-children-popup" hidden>` +
      `<div class="wcp__list" id="wcp-list"></div>` +
    `</div>` +
    // Popup de recuperació de dades (s'obre cap amunt)
    `<div class="wizard-children-popup wizard-recover-popup" id="wizard-recover-popup" hidden>` +
      `<p class="wcp__title">Recupera dades d'una inscripció anterior</p>` +
      `<div id="wizard-recover-list"></div>` +
    `</div>` +
    `<div class="wizard-nav__row">` +
      `<div class="wizard-nav__left">` +
        `<button type="button" class="btn btn--ghost wizard-nav__back" id="wizard-back">` + CHEV_LEFT + `<span>Enrere</span></button>` +
        `<button type="button" class="wizard-nav__recover" id="wizard-recover" hidden aria-label="Recupera dades d'una inscripció anterior">` +
          HIST_SVG +
          `<span class="wizard-nav__recover-text">Historial</span>` +
        `</button>` +
      `</div>` +
      `<span class="wizard-nav__indicator" id="wizard-indicator"></span>` +
      `<div class="wizard-nav__action">` +
        `<button type="button" class="btn btn--primary wizard-nav__next" id="wizard-next"><span>Següent</span>` + CHEV_RIGHT + `</button>` +
        `<button type="submit" form="form" class="btn btn--primary wizard-nav__submit" id="wizard-submit" hidden>` +
          `<span class="btn__label">${escapeHtml(submitLabel)}</span>` +
          `<span class="btn__spinner" aria-hidden="true"></span>` +
        `</button>` +
      `</div>` +
    `</div>` +
    // El text d'error es reserva al fons de la barra (sobre la franja inferior): així no
    // creix per dalt tapant el formulari, i aprofita l'espai que ja deixem lliure a baix.
    `<p class="wizard-nav__note" id="wizard-note" aria-live="polite" role="alert"></p>`;
  document.body.appendChild(nav);
  document.body.classList.add("has-wizard");

  document.getElementById("wizard-back").addEventListener("click", wizardBack);
  document.getElementById("wizard-next").addEventListener("click", wizardNext);
  document.getElementById("wizard-recover").addEventListener("click", toggleRecoverPopup);

  // Actualitza el comptador de fills en temps real quan l'usuari escriu el nom
  if (!els.sections.dataset.childInputWatch) {
    els.sections.dataset.childInputWatch = "1";
    els.sections.addEventListener("input", (e) => {
      if (wizardSteps.length && e.target.closest(".child-block")) renderWizardNav();
    });
  }

  renderWizardStep(false);   // càrrega inicial: no fem scroll (deixem veure el hero)
}

function renderWizardStep(scrollTop, dir) {
  const isLast = wizardStep === wizardSteps.length - 1;

  // Mostra només el pas actiu
  wizardSteps.forEach((s, i) => { s.hidden = i !== wizardStep; });

  // El pas amb la signatura acaba de fer-se visible: el canvas ja té mida real.
  if (wizardSteps[wizardStep]?.contains(signature.pad)) signature._resize?.();

  // El hero només acompanya el primer pas: als següents s'amaga (via CSS) i el
  // formulari ocupa tota la pantalla sota el topbar.
  document.body.classList.toggle("wizard-inner", wizardSteps.length > 0 && wizardStep > 0);

  // La targeta "Preu final" NO es mostra al wizard: el total viu ja és a la
  // barra inferior (o al xip del topbar) i el desglossament surt al pas de
  // revisió abans d'enviar. Al PC (sense wizard) es continua mostrant.
  const priceCard = document.getElementById("price-total-card");
  if (priceCard) priceCard.hidden = true;

  // Animació d'entrada direccional del pas actiu (endavant → des de la dreta, enrere → des de l'esquerra)
  const active = wizardSteps[wizardStep];
  if (active && dir) {
    active.classList.remove("section--enter-next", "section--enter-prev");
    void active.offsetWidth; // força el reinici de l'animació
    active.classList.add(dir < 0 ? "section--enter-prev" : "section--enter-next");
    // Accessibilitat: focus al títol del pas nou, perquè el lector de pantalla
    // anunciï on som (si no, el focus es queda al botó Següent/Enrere de la barra).
    const heading = active.querySelector(".section__title");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      try { heading.focus({ preventScroll: true }); } catch {}
    }
  }

  renderWizardNav();
  if (scrollTop) scrollToFormTop();
}

// Posiciona la vista amb el capdamunt del formulari just sota el topbar sticky.
// S'ancora al #form (no al hero): el hero es mou amb el parallax i la seva
// posició aparent no serveix de referència.
function scrollToFormTop() {
  const topbar = document.querySelector(".topbar");
  const tbH = topbar ? topbar.offsetHeight : 66;
  const anchor = els.form || els.sections;
  const y = anchor ? anchor.getBoundingClientRect().top + window.scrollY - tbH : 0;
  // Math.ceil evita deixar un píxel subpíxel per sota del topbar.
  window.scrollTo({ top: Math.max(0, Math.ceil(y)), behavior: "smooth" });
}

function renderWizardNav() {
  const isLast    = wizardStep === wizardSteps.length - 1;
  const backBtn   = document.getElementById("wizard-back");
  const nextBtn   = document.getElementById("wizard-next");
  const submitBtn = document.getElementById("wizard-submit");
  const indicator = document.getElementById("wizard-indicator");
  const nChildren       = document.querySelectorAll(".child-block").length;
  // Comptador: només fills amb el nom omplert
  const nFilled         = [...document.querySelectorAll(".child-block")].filter(getChildName).length;
  // Preu total viu (es mostra al xip del topbar)
  const priceSummary    = computePriceSummary();
  const grandTotal      = priceSummary ? priceSummary.grandTotal : 0;
  const recoverBtn      = document.getElementById("wizard-recover");

  // Botó de recuperació de dades: només al pas 1, si hi ha dades desades i no
  // s'ha descartat. Ocupa el lloc del botó "Enrere" (invisible al pas 1).
  const showRecover = !!recoverBtn && recoverAvailable && wizardStep === 0 && !returningDismissed;
  if (recoverBtn) recoverBtn.hidden = !showRecover;

  if (backBtn) {
    if (showRecover && wizardStep === 0) {
      backBtn.hidden = true;
    } else {
      backBtn.hidden = false;
      backBtn.style.visibility = wizardStep === 0 ? "hidden" : "visible";
    }
  }

  // Xip de resum al topbar (jugadors + total): sempre visible durant el wizard
  // tan aviat com hi ha alguna cosa a ensenyar, a qualsevol pas.
  const topChip = document.getElementById("topbar-price");
  if (topChip) {
    const showTop = wizardSteps.length > 0 && (nFilled >= 1 || grandTotal > 0);
    topChip.hidden = !showTop;
    if (showTop) {
      const countEl = document.getElementById("topbar-price-count");
      const amtEl   = document.getElementById("topbar-price-amount");
      if (countEl) countEl.textContent = String(nFilled || nChildren);
      if (amtEl) {
        if (grandTotal > 0) {
          const prev = parseInt(amtEl.dataset.value || "", 10);
          amtEl.hidden = false;
          amtEl.dataset.value = String(grandTotal);
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (!reduce && Number.isFinite(prev) && prev !== grandTotal) animateCount(amtEl, prev, grandTotal);
          else amtEl.textContent = `${grandTotal} €`;
        } else {
          amtEl.hidden = true;
          amtEl.textContent = "";
          delete amtEl.dataset.value;
        }
      }
    }
  }

  // next i submit comparteixen la mateixa cel·la (.wizard-nav__action): un a la vegada
  if (nextBtn)   nextBtn.hidden   = isLast;
  if (submitBtn) submitBtn.hidden = !isLast;
  // Indicador de progrés: nom del pas actual + punts (el pas actiu s'allarga).
  if (indicator) {
    const n = wizardSteps.length;
    const titleEl = wizardSteps[wizardStep] && wizardSteps[wizardStep].querySelector(".section__title");
    const stepTitle = titleEl ? titleEl.textContent.trim() : "";
    const dots = Array.from({ length: n }, (_, i) =>
      `<span class="wzdot${i < wizardStep ? " is-done" : i === wizardStep ? " is-active" : ""}"></span>`
    ).join("");
    indicator.innerHTML =
      (stepTitle ? `<span class="wzstep">${escapeHtml(stepTitle)}</span>` : "") +
      `<span class="wzdots">${dots}</span>`;
    indicator.setAttribute("aria-label", `Pas ${wizardStep + 1} de ${n}${stepTitle ? ": " + stepTitle : ""}`);
  }
}

// ---- Children popup ----
function getChildName(block) {
  const inp = block.querySelector(
    'input[data-field*="nom"], input[data-field*="name"], input[data-field*="nombre"]'
  );
  if (inp && inp.value.trim()) return inp.value.trim();
  const first = block.querySelector('input[type="text"]');
  return first && first.value.trim() ? first.value.trim() : null;
}

function renderChildrenPopup() {
  const list = document.getElementById("wcp-list");
  if (!list) return;
  list.innerHTML = "";

  // Dades de preu per fill (subtotal + desglossament de setmanes)
  const summary   = computePriceSummary();
  const dataByIdx = {};
  if (summary) summary.children.forEach((c) => { dataByIdx[c.childIdx] = c; });

  const blocks = [...document.querySelectorAll(".child-block")];

  blocks.forEach((block, idx) => {
    const name   = getChildName(block);
    const label  = name || `Jugador/a ${idx + 1}`;
    const filled = !!name;
    const data   = dataByIdx[idx] || { total: 0, weekBreakdown: [] };
    const amount = data.total || 0;

    const item = document.createElement("div");
    item.className = "wcp__item";

    // Fila principal: avatar + nom (+ subtotal) i botó d'eliminar
    const row = document.createElement("div");
    row.className = "wcp__row";

    const scrollBtn = document.createElement("button");
    scrollBtn.type = "button";
    scrollBtn.className = "wcp__scroll-btn";
    scrollBtn.innerHTML =
      `<span class="wcp__avatar">${escapeHtml(label.charAt(0).toUpperCase())}</span>` +
      `<span class="wcp__name">${escapeHtml(label)}</span>` +
      (!filled ? `<span class="wcp__incomplete">Incomplet</span>` : "") +
      (amount > 0 ? `<span class="wcp__amount">${amount} €</span>` : "");
    scrollBtn.addEventListener("click", () => {
      closeChildrenPopup();
      // Al wizard, els blocs de jugador viuen al pas "Dades del jugador/a": si
      // som en un altre pas (p. ex. obert des del xip del topbar), hi saltem
      // primer perquè el bloc sigui visible i editable.
      if (wizardSteps.length) {
        const section = block.closest(".section");
        const stepIdx = section ? wizardSteps.indexOf(section) : -1;
        if (stepIdx >= 0 && stepIdx !== wizardStep) {
          wizardStep = stepIdx;
          renderWizardStep(false);
          if (wizardStep === 0) maybeShowReturning();   // com fer "Enrere" fins aquí
          updateProgress();
        }
      }
      expandChild(block);
      block.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    row.appendChild(scrollBtn);
    // El popup és només informatiu: eliminar fills es fa des del botó "Treure" de
    // cada bloc. Tocar una fila porta al nen corresponent.
    item.appendChild(row);

    // Desglossament: cada setmana triada amb el seu preu (la "suma" del subtotal)
    if (data.weekBreakdown.length) {
      const weeks = document.createElement("div");
      weeks.className = "wcp__weeks";
      weeks.innerHTML = data.weekBreakdown.map((w) =>
        `<div class="wcp__week">` +
          `<span class="wcp__week-label">${escapeHtml(w.label)}</span>` +
          `<span class="wcp__week-price">${w.price} €</span>` +
        `</div>`
      ).join("");
      item.appendChild(weeks);
    }

    list.appendChild(item);
  });

  // Peu amb el total general (només quan hi ha més d'un fill amb preu)
  const popup = document.getElementById("wizard-children-popup");
  const oldFoot = popup && popup.querySelector(".wcp__total");
  if (oldFoot) oldFoot.remove();
  if (popup && summary && summary.hasMulti) {
    const foot = document.createElement("div");
    foot.className = "wcp__total";
    foot.innerHTML =
      `<span class="wcp__total-label">Total</span>` +
      `<span class="wcp__total-amount">${summary.grandTotal} €</span>`;
    popup.appendChild(foot);
  }
}

// El popup del desglossament s'obre sempre des del xip del topbar i es
// desplega sota la capçalera (classe is-top).
function openChildrenPopup() {
  const popup = document.getElementById("wizard-children-popup");
  if (!popup) return;
  closeRecoverPopup();   // mai dos popups oberts alhora
  renderChildrenPopup();
  popup.classList.add("is-top");
  popup.hidden = false;
  document.getElementById("topbar-price")?.classList.add("is-open");
  // pointerdown (no click): a iOS Safari un toc en una zona no interactiva no dispara
  // "click" cap al document, i el popup no es tancava. pointerdown sí que es dispara.
  document.addEventListener("pointerdown", onOutsidePopupClick);
}

function closeChildrenPopup() {
  const popup = document.getElementById("wizard-children-popup");
  if (!popup || popup.hidden) return;
  popup.hidden = true;
  document.getElementById("topbar-price")?.classList.remove("is-open");
  document.removeEventListener("pointerdown", onOutsidePopupClick);
}

function onOutsidePopupClick(e) {
  const popup      = document.getElementById("wizard-children-popup");
  const topTrigger = document.getElementById("topbar-price");
  if (!popup || popup.contains(e.target)) return;
  if (topTrigger && topTrigger.contains(e.target)) return;
  closeChildrenPopup();
}

function toggleChildrenPopup() {
  const popup = document.getElementById("wizard-children-popup");
  if (!popup) return;
  if (!popup.hidden) closeChildrenPopup();
  else openChildrenPopup();
}

async function validateWizardStep() {
  const step = wizardSteps[wizardStep];
  if (!step) return true;
  // Com a l'enviament final: espera la comprovació (asíncrona) de si cal la targeta
  // sanitària abans de validar, perquè "Següent" no deixi passar un pas amb el camp
  // encara marcat com opcional només perquè la consulta al servidor no ha arribat.
  const healthChecks = [...step.querySelectorAll(".child-block")]
    .map((b) => (typeof b._checkHealthCard === "function" ? b._checkHealthCard() : null))
    .filter(Boolean);
  if (healthChecks.length) await Promise.allSettled(healthChecks);
  let ok = true, firstBad = null;
  step.querySelectorAll(".field[data-required='1']").forEach((wrap) => {
    const valid = validateSingleField(wrap);
    if (!valid) { ok = false; if (!firstBad) firstBad = wrap; }
  });
  if (CONFIG && CONFIG.settings && CONFIG.settings.semanas_obligatorias && weeksForCampus().length) {
    step.querySelectorAll("[data-weeks]").forEach((wrap) => {
      const none = !wrap.querySelector('input[type="checkbox"]:checked');
      wrap.classList.toggle("field--invalid", none);
      if (none) { ok = false; if (!firstBad) firstBad = wrap; }
    });
  }
  if (firstBad) firstBad.scrollIntoView({ behavior: "smooth", block: "center" });
  return ok;
}

async function wizardNext() {
  if (!(await validateWizardStep())) { haptic([10, 45, 10]); flashNote("Revisa els camps marcats."); return; }
  clearNote();
  haptic(8);
  wizardStep = Math.min(wizardStep + 1, wizardSteps.length - 1);
  // A partir del pas 2, el banner "returning" ja no cal
  if (wizardStep > 0) hideReturning();
  renderWizardStep(true, 1);
  updateProgress();
}

function wizardBack() {
  clearNote();
  haptic(6);
  wizardStep = Math.max(wizardStep - 1, 0);
  // Torna al pas 1 → re-avalua el banner (maybeShowReturning ja comprova dismissed i neteja inline styles)
  if (wizardStep === 0) maybeShowReturning();
  renderWizardStep(true, -1);
}

// El grup "per jugador/a" es repeteix per cada fill. Detectem-lo pel nom; si no,
// agafem el primer grup del formulari.
function detectChildGroup(groups) {
  const m = groups.find((g) => /jugador|alumn|fill|nen|infant|nin/i.test(g.name));
  return m ? m.name : (groups[0] && groups[0].name);
}

// Secció que conté N blocs de jugador/a + el botó "Afegir un altre fill/a".
function childrenSectionEl(num, group, fileFields) {
  const sec = sectionEl(num, group.name, []);
  sec.id = "children-section";
  const wrap = document.createElement("div"); wrap.className = "children";
  sec.appendChild(wrap);
  const add = document.createElement("button");
  add.type = "button"; add.className = "btn btn--ghost add-child";
  add.innerHTML =
    `<span class="add-child__icon" aria-hidden="true">` +
      `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>` +
    `</span>` +
    `<span class="add-child__text">Afegir un germà o germana</span>`;
  add.addEventListener("click", () => {
    // No es pot afegir un germà mentre els jugadors ja creats tinguin camps
    // obligatoris pendents: validem (marcant els errors) i portem al primer.
    let firstBad = null;
    wrap.querySelectorAll(".child-block").forEach((b) => {
      const res = validateChildBlock(b);
      if (!res.ok && !firstBad) firstBad = res.firstBad;
    });
    if (firstBad) {
      haptic([10, 45, 10]);
      revealField(firstBad);
      flashNote("Completa les dades d'aquest jugador/a abans d'afegir-ne un altre.");
      return;
    }
    addChildBlock(wrap, group, fileFields);
  });
  sec.appendChild(add);
  for (let i = 0; i < childCount; i++) wrap.appendChild(childBlockEl(group, i, fileFields));
  renumberChildren(wrap);
  return sec;
}
// Validació d'un bloc de jugador/a concret: camps obligatoris + setmanes (si en
// calen). Marca els errors com onSubmit i retorna el primer camp que falla.
function validateChildBlock(block) {
  let ok = true, firstBad = null;
  block.querySelectorAll(".field[data-required='1']").forEach((wrap) => {
    if (!validateSingleField(wrap)) { ok = false; if (!firstBad) firstBad = wrap; }
  });
  if (CONFIG && CONFIG.settings && CONFIG.settings.semanas_obligatorias && weeksForCampus().length) {
    block.querySelectorAll("[data-weeks]").forEach((wrap) => {
      const none = !wrap.querySelector('input[type="checkbox"]:checked');
      wrap.classList.toggle("field--invalid", none);
      if (none) { ok = false; if (!firstBad) firstBad = wrap; }
    });
  }
  return { ok, firstBad };
}

// Versió silenciosa (sense marcar errors): un bloc té tot l'obligatori omplert?
// S'usa per pintar l'estat del botó "Afegir un germà" mentre l'usuari escriu.
function childBlockComplete(block) {
  let ok = true;
  block.querySelectorAll(".field[data-required='1']").forEach((wrap) => {
    const c = wrap.querySelector("[data-field]");
    if (!c || !ok) return;
    if (c.dataset.type === "file") {
      const key = (c.dataset.scope != null && c.dataset.scope !== "")
        ? `c${c.dataset.scope}__${c.dataset.field}` : c.dataset.field;
      if (!(fileStore[key] && fileStore[key].length)) ok = false;
    } else if (c.dataset.type === "checkbox" || c.dataset.type === "radio") {
      if (!wrap.querySelector("input:checked")) ok = false;
    } else if (!c.value.trim()) {
      ok = false;
    }
  });
  if (ok && CONFIG && CONFIG.settings && CONFIG.settings.semanas_obligatorias && weeksForCampus().length) {
    block.querySelectorAll("[data-weeks]").forEach((wrap) => {
      if (!wrap.querySelector('input[type="checkbox"]:checked')) ok = false;
    });
  }
  return ok;
}

// Esmorteeix el botó "Afegir un germà" mentre algun jugador/a té camps pendents
// (segueix sent clicable: en clicar-lo s'expliquen els camps que falten).
function updateAddChildState() {
  const btn = document.querySelector(".add-child");
  if (!btn) return;
  const blocks = [...document.querySelectorAll(".child-block")];
  const ready = blocks.every(childBlockComplete);
  btn.classList.toggle("is-blocked", !ready);
  btn.setAttribute("aria-disabled", ready ? "false" : "true");
}

function childBlockEl(group, i, fileFields) {
  const block = document.createElement("div"); block.className = "child-block"; block.dataset.child = String(i);
  const head = document.createElement("div"); head.className = "child-block__head";
  head.innerHTML =
    `<span class="child-block__title"></span>` +
    `<span class="child-block__summary" aria-hidden="true"></span>` +
    `<svg class="child-block__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;
  const rm = document.createElement("button");
  rm.type = "button"; rm.className = "child-block__remove"; rm.setAttribute("aria-label", "Treure aquest jugador/a");
  rm.innerHTML =
    `<svg class="child-block__remove-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>` +
    `</svg>` +
    `<span>Treure</span>`;
  rm.addEventListener("click", () => removeChildBlock(block));
  head.appendChild(rm);
  // Toggle col·laps en clicar el cap (quan hi ha >1 fills)
  head.addEventListener("click", (e) => {
    if (e.target.closest(".child-block__remove")) return;
    if (document.querySelectorAll(".child-block").length <= 1) return;
    toggleCollapseChild(block);
  });
  block.appendChild(head);
  group.fields.forEach((f) => block.appendChild(fieldEl(f, i)));
  // Camps de fitxer: un per fill, amb clau de magatzem única (c0__fieldId, c1__fieldId…)
  if (fileFields && fileFields.length) fileFields.forEach((f) => block.appendChild(fieldEl(f, i)));
  block.appendChild(discountsHeadingEl());
  block.appendChild(rdbCheckboxEl(i));
  block.appendChild(familiaNombrosaCheckboxEl(i));
  block.appendChild(childWeeksEl(i));
  wireHealthCardCheck(block);
  return block;
}

// Mentre s'omple el nom (i la data de naixement) d'un jugador/a, consulta el backend per saber
// si ja hi ha una inscripció anterior d'aquest nen amb la targeta sanitària adjuntada. Si no en
// trobem cap, la fem obligatòria per a aquesta inscripció (així ens assegurem de tenir-la sempre
// d'algú nou); si en trobem una, l'expliquem i deixem el camp opcional com fins ara.
function wireHealthCardCheck(block) {
  const fileWrap = block.querySelector('.field[data-id="targeta_sanitaria"]');
  const nomInput = block.querySelector('[data-field="nom_jugador"]');
  if (!fileWrap || !nomInput) return;
  const naixInput = block.querySelector('[data-field="data_naixement"]');

  const note = document.createElement("p");
  note.className = "field__help field__help--check-child";
  fileWrap.appendChild(note);

  let lastKey = null;
  let pending = null;
  // Retorna una promesa (perquè, a més dels esdeveniments normals, l'enviament final la pugui
  // esperar com a xarxa de seguretat: vegeu block._checkHealthCard a onSubmit).
  const run = () => {
    const nom = nomInput.value.trim();
    if (nom.split(/\s+/).filter(Boolean).length < 2) {
      lastKey = null; pending = null; note.textContent = ""; note.style.color = "";
      return Promise.resolve();
    }
    const naix = naixInput ? naixInput.value.trim() : "";
    const key = nom.toLowerCase() + "|" + naix;
    if (key === lastKey && pending) return pending;   // ja consultat (o en curs) amb aquest valor
    lastKey = key;
    if (!SCRIPT_URL) return Promise.resolve();   // mode demo: no hi ha backend a consultar
    pending = (async () => {
      try {
        const res = await fetch(`${SCRIPT_URL}?action=check_child&form=${encodeURIComponent(activeFormId)}&nom=${encodeURIComponent(nom)}&naixement=${encodeURIComponent(naix)}`);
        const d = await res.json();
        if (key === lastKey) applyHealthCardCheck(fileWrap, note, d, nomInput);
      } catch (e) {}
    })();
    return pending;
  };
  // Esdeveniments normals mentre s'escriu a mà (blur/change de sempre, més "input" amb
  // esmorteïment perquè no calgui sortir del camp per veure el resultat).
  let debounceT = null;
  const debouncedRun = () => { clearTimeout(debounceT); debounceT = setTimeout(run, 450); };
  nomInput.addEventListener("blur", run);
  nomInput.addEventListener("input", debouncedRun);
  nomInput.addEventListener("change", run);
  if (naixInput) {
    naixInput.addEventListener("blur", run);
    naixInput.addEventListener("change", run);
  }
  // Xarxa de seguretat per a l'autocompletat del navegador: quan el navegador omple diversos
  // camps de cop en triar un suggeriment, sovint NOMÉS dispara "input"/"change" en el camp on
  // l'usuari ha clicat — la resta de camps queden omplerts sense disparar cap esdeveniment. Per
  // no dependre'n, onSubmit crida explícitament aquesta funció (i espera la resposta) just
  // abans de validar, per a tots els jugadors/es, sigui com sigui que s'hagi omplert el nom.
  block._checkHealthCard = run;
}
function updateFieldReqAsterisk(wrap) {
  const label = wrap.querySelector(".field__label");
  if (!label) return;
  const has = label.querySelector(".field__req");
  if (wrap.dataset.required === "1" && !has) {
    label.insertAdjacentHTML("beforeend", ' <span class="field__req">*</span>');
  } else if (wrap.dataset.required !== "1" && has) {
    has.remove();
  }
}
function applyHealthCardCheck(fileWrap, note, d, nomInput) {
  if (!d || !d.ok) return;
  if (d.found && d.hasFile) {
    fileWrap.dataset.required = "";
    fileWrap.classList.remove("field--invalid");
    note.textContent = "✓ Ja tenim la targeta sanitària d'aquest nen/a d'una inscripció anterior. No cal tornar-la a adjuntar (però la pots substituir si ha canviat).";
    note.style.color = "var(--ok, #1a8f4c)";
  } else {
    fileWrap.dataset.required = "1";
    note.style.color = "var(--warn, #b45309)";
    if (d.suggestion) {
      note.textContent = "";
      note.append(`No trobem cap inscripció anterior amb aquest nom exacte. Volies dir «${d.suggestion}»? `);
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "linklike"; btn.textContent = "Fes servir aquest nom";
      btn.style.cssText = "text-decoration:underline;font:inherit;color:inherit;background:none;border:none;padding:0;cursor:pointer";
      btn.addEventListener("click", () => {
        nomInput.value = d.suggestion;
        nomInput.dispatchEvent(new Event("input", { bubbles: true }));
        nomInput.dispatchEvent(new Event("blur", { bubbles: true }));
      });
      note.appendChild(btn);
    } else {
      note.textContent = "No trobem cap inscripció anterior amb aquest nom: cal adjuntar la targeta sanitària.";
    }
  }
  updateFieldReqAsterisk(fileWrap);
}
function collapseChild(block) {
  if (!block) return;
  const summary = block.querySelector(".child-block__summary");
  if (summary) summary.textContent = getChildName(block) || "";
  block.classList.add("child-block--collapsed");
}
function expandChild(block) {
  if (!block) return;
  block.classList.remove("child-block--collapsed");
}
function toggleCollapseChild(block) {
  block.classList.contains("child-block--collapsed") ? expandChild(block) : collapseChild(block);
}

function addChildBlock(wrap, group, fileFields) {
  wrap.querySelectorAll(".child-block").forEach(collapseChild);
  const i = wrap.querySelectorAll(".child-block").length;
  wrap.appendChild(childBlockEl(group, i, fileFields));
  childCount = wrap.querySelectorAll(".child-block").length;
  renumberChildren(wrap);
  const scrollTarget = wrap.children.length >= 2 ? wrap.children[wrap.children.length - 2] : wrap.lastElementChild;
  const scrollTop = scrollTarget.getBoundingClientRect().top + window.scrollY - 140;
  window.scrollTo({ top: Math.max(0, scrollTop), behavior: "smooth" });
  renderWizardNav();
  updateProgress();
  updateAllPrices();
}
function removeChildBlock(block) {
  const wrap = block.parentElement;
  block.remove();
  // reindexa els blocs restants perquè els noms d'inputs segueixin sent únics
  [...wrap.querySelectorAll(".child-block")].forEach((b, idx) => reindexChildBlock(b, idx));
  childCount = wrap.querySelectorAll(".child-block").length || 1;
  renumberChildren(wrap);
  const remaining = wrap.querySelectorAll(".child-block");
  if (remaining.length === 1) expandChild(remaining[0]);
  scheduleDraftSave();
  renderWizardNav();
  updateProgress();
  updateAllPrices();
}
function reindexChildBlock(block, idx) {
  block.dataset.child = String(idx);
  block.querySelectorAll("[data-scope]").forEach((c) => (c.dataset.scope = String(idx)));
  // refà els noms (radio/checkbox/setmanes) que depenen de l'índex
  block.querySelectorAll("[data-field]").forEach((c) => {
    if (!("field" in c.dataset)) return;
    const nm = `c${idx}__${c.dataset.field}`;
    c.dataset.name = nm;
    c.querySelectorAll(`input`).forEach((inp) => { if (inp.name) inp.name = nm; });
  });
  block.querySelectorAll('.weeks input[type="checkbox"]').forEach((inp) => (inp.name = `c${idx}__weeks`));
}
function renumberChildren(wrap) {
  const blocks = [...wrap.querySelectorAll(".child-block")];
  const multi = blocks.length > 1;
  blocks.forEach((b, idx) => {
    b.querySelector(".child-block__title").textContent = multi ? `Jugador/a ${idx + 1}` : "Dades del jugador/a";
    const rm = b.querySelector(".child-block__remove");
    if (rm) rm.style.display = multi ? "" : "none";
    // Quan hi ha múltiples fills, el primer rep caixa igual que els altres
    b.classList.toggle("child-block--multiple", multi);
  });
}
function refreshChildWeeks() {
  document.querySelectorAll(".child-block").forEach((block) => {
    const i = Number(block.dataset.child);
    const old = block.querySelector(".child-weeks");
    if (old) old.replaceWith(childWeeksEl(i));
  });
}
function weeksTitle() { return ((CONFIG && CONFIG.settings) || {}).setmanes_titulo || "Setmanes del casal"; }
// Mostrar o no el comptador "X places disponibles" d'una setmana.
// Es controla amb la columna "mostrar_plazas" del full Semanas: només s'amaga
// si val FALSE/no/0/off. Buida o no definida → es mostra.
function showPlacesLeft(w) {
  const v = w && w.mostrar_plazas;
  if (v == null || String(v).trim() === "") return true;
  return !/^(false|no|0|off)$/i.test(String(v).trim());
}
function sectionEl(num, title, children) {
  const sec = document.createElement("section"); sec.className = "section";
  const head = document.createElement("div"); head.className = "section__head";
  head.innerHTML = `<span class="section__num">${String(num).padStart(2, "0")}</span><h2 class="section__title"></h2>`;
  head.querySelector(".section__title").textContent = title;
  sec.appendChild(head); children.forEach((c) => sec.appendChild(c));
  return sec;
}
function campusPickerEl(open) {
  const wrap = document.createElement("div"); wrap.className = "campus-pick";
  open.forEach((c) => {
    const card = document.createElement("button");
    card.type = "button"; card.className = "campus-card" + (c.id === currentCampus ? " is-selected" : "");
    card.dataset.campus = c.id;
    card.innerHTML = `<span class="campus-card__name"></span><span class="campus-card__meta"></span><span class="campus-card__check">✓</span>`;
    card.querySelector(".campus-card__name").textContent = c.nombre || c.id;
    card.querySelector(".campus-card__meta").textContent = c.fechas || "";
    card.addEventListener("click", () => {
      currentCampus = c.id;
      wrap.querySelectorAll(".campus-card").forEach((x) => x.classList.toggle("is-selected", x.dataset.campus === c.id));
      refreshChildWeeks();
      updateAllPrices();   // repinta els preus a les targetes de les noves setmanes
      scheduleDraftSave();
    });
    wrap.appendChild(card);
  });
  return wrap;
}

// Rang d'edats del campus, llegit de la clau hero_edats de Settings (la mateixa
// que pinta la fitxa del hero: "De 4 a 16 anys" → { min: 4, max: 16 }).
function campusAgeRange() {
  const s = (CONFIG && CONFIG.settings && CONFIG.settings.hero_edats) || "";
  const m = String(s).match(/(\d+)\D+(\d+)/);
  if (!m) return null;
  const min = Number(m[1]), max = Number(m[2]);
  return min < max ? { min, max } : null;
}

function fieldEl(f, scope) {
  // nota: bloc de text sense input
  if (f.tipo === "nota") {
    const note = document.createElement("div"); note.className = "field note";
    note.dataset.id = f.id;
    if (f.etiqueta) { const t = document.createElement("p"); t.className = "note__title"; t.textContent = f.etiqueta; note.appendChild(t); }
    if (f.ayuda) { const b = document.createElement("p"); b.className = "note__body"; b.textContent = f.ayuda; note.appendChild(b); }

    // Drets d'imatge: a més del text, una casella d'acceptació obligatòria,
    // amb el mateix mecanisme que el consentiment de protecció de dades.
    if (f.id === "drets_imatge") {
      const scoped = scope != null;
      const sfx = scoped ? `_c${scope}` : "";
      const nm = scoped ? `c${scope}__${f.id}` : f.id;
      note.dataset.required = "1";
      if (scoped) note.dataset.scope = String(scope);
      const labId = `f_${f.id}${sfx}`;
      // Mateix embolcall que el consentiment de protecció de dades (.consent dins .section):
      // així hereta el mateix divisor superior i l'espaiat.
      const consent = document.createElement("div"); consent.className = "consent";
      const lab = document.createElement("label"); lab.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox"; input.id = labId; input.name = nm; input.value = "Sí";
      input.dataset.field = f.id; input.dataset.type = "checkbox"; input.dataset.name = nm;
      if (scoped) input.dataset.scope = String(scope);
      const box = document.createElement("span"); box.className = "check__box"; box.setAttribute("aria-hidden", "true");
      const span = document.createElement("span"); span.className = "check__label";
      span.textContent = "Accepto els drets d'imatge.";
      lab.append(input, box, span); consent.appendChild(lab);
      const err = document.createElement("p"); err.className = "field__error";
      err.textContent = "Cal acceptar els drets d'imatge per continuar."; consent.appendChild(err);
      note.appendChild(consent);
    }
    return note;
  }

  // Quan el camp pertany a un jugador/a concret, l'identifiquem amb un sufix
  // d'àmbit (scope) perquè els noms d'input (radio/checkbox) i els ids siguin únics.
  const scoped = scope != null;
  const sfx = scoped ? `_c${scope}` : "";
  const nm = scoped ? `c${scope}__${f.id}` : f.id;

  const wrap = document.createElement("div");
  wrap.className = "field"; wrap.dataset.id = f.id; wrap.dataset.required = f.obligatorio ? "1" : "";
  if (scoped) wrap.dataset.scope = String(scope);

  const labId = `f_${f.id}${sfx}`;
  const req = f.obligatorio ? ` <span class="field__req">*</span>` : "";
  const label = document.createElement("label");
  label.className = "field__label"; label.setAttribute("for", labId);
  label.innerHTML = escapeHtml(f.etiqueta) + req;
  wrap.appendChild(label);

  const choiceLike = ["radio", "checkbox", "file"].includes(f.tipo);
  // ajuda a sobre per a opcions/fitxers (text contextual abans del control)
  if (f.ayuda && choiceLike) {
    const help = document.createElement("p"); help.className = "field__help field__help--above";
    help.textContent = f.ayuda; wrap.appendChild(help);
  }

  let control;
  const opts = (f.opciones || "").split("|").map((o) => o.trim()).filter(Boolean);
  switch (f.tipo) {
    case "file": control = fileControl(f, labId, scope); break;
    case "textarea": control = el("textarea", "textarea"); break;
    case "select":
      control = el("select", "select");
      control.appendChild(opt("", "Tria una opció…"));
      opts.forEach((o) => control.appendChild(opt(o, o)));
      break;
    case "radio":
    case "checkbox": {
      control = document.createElement("div");
      control.className = "choices" + (f.tipo === "radio" && opts.length <= 3 ? " choices--inline" : "");
      opts.forEach((o, i) => {
        const c = document.createElement("label"); c.className = "choice";
        const input = document.createElement("input");
        input.type = f.tipo === "radio" ? "radio" : "checkbox";
        input.name = nm; input.value = o; if (i === 0) input.id = labId;
        const span = document.createElement("span"); span.textContent = o;
        c.append(input, span); control.appendChild(c);
      });
      break;
    }
    default:
      control = el("input", "input");
      control.type = ["email", "tel", "number", "date"].includes(f.tipo) ? f.tipo : "text";
      if (f.placeholder) control.placeholder = f.placeholder;
  }
  if (!control.id) control.id = labId;
  control.dataset.field = f.id; control.dataset.type = f.tipo || "text";
  control.dataset.name = nm;
  if (scoped) control.dataset.scope = String(scope);

  if (!choiceLike && control.tagName === "INPUT") {
    const AC = { nom_tutor: "name", email: "email", telefon: "tel", adreca: "street-address", codi_postal: "postal-code", poblacio: "address-level2" };
    if (AC[f.id]) control.autocomplete = AC[f.id];
    if (f.id === "codi_postal") control.inputMode = "numeric";
    if (new Set(["nom_jugador", "nom_tutor", "adreca", "poblacio"]).has(f.id)) control.setAttribute("autocapitalize", "words");
    if (f.id === "nif") control.setAttribute("autocapitalize", "characters");
    // Al teclat del mòbil, la tecla Intro diu "Següent" (el salt el gestiona el form)
    control.enterKeyHint = "next";
    // Endreça automàtica en sortir del camp: NIF compacte en majúscules i telèfon
    // amb espais (612 345 678). La validació ja ignora espais: això és estètic.
    if (f.id === "nif") {
      control.addEventListener("blur", () => {
        const v = control.value.trim().toUpperCase().replace(/[\s.\-]/g, "");
        if (v && v !== control.value) { control.value = v; control.dispatchEvent(new Event("input", { bubbles: true })); }
      });
    }
    if (f.tipo === "tel" || f.id === "telefon") {
      control.addEventListener("blur", () => {
        const raw = control.value.replace(/[\s.\-()]/g, "");
        const m = raw.match(/^(\+34|0034)?([6789]\d{8})$/);
        if (!m) return;
        const formatted = (m[1] ? "+34 " : "") + m[2].replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3");
        if (formatted !== control.value) { control.value = formatted; control.dispatchEvent(new Event("input", { bubbles: true })); }
      });
    }
    // CP → població: en tenir 5 dígits d'un CP conegut, omple la població del
    // mateix àmbit si és buida (o si el valor anterior també era autocompletat).
    if (f.id === "codi_postal") {
      const fillTown = () => {
        const town = cpToTown(control.value.trim());
        if (!town) return;
        const sel = scoped
          ? `[data-field="poblacio"][data-scope="${scope}"]`
          : `[data-field="poblacio"]:not([data-scope])`;
        const pobl = els.form.querySelector(sel);
        if (!pobl || pobl.value === town) return;
        if (pobl.value.trim() && pobl.dataset.cpAutofill !== "1") return;   // escrit a mà: no es toca
        pobl.value = town;
        pobl.dataset.cpAutofill = "1";
        pobl.dispatchEvent(new Event("input", { bubbles: true }));   // marca vàlid + esborrany + progrés
      };
      control.addEventListener("input", fillTown);
      control.addEventListener("blur", fillTown);
    }
    // Si l'usuari corregeix la població a mà, deixa de ser "nostra": el CP ja
    // no la tornarà a canviar encara que es reescrigui.
    if (f.id === "poblacio") {
      control.addEventListener("input", (e) => { if (e.isTrusted) delete control.dataset.cpAutofill; });
    }
  }

  wrap.appendChild(control);

  if (!choiceLike) {
    control.addEventListener("blur", () => {
      if (wrap.dataset.required !== "1") return;
      const ok = validateSingleField(wrap);
      // Marca suau de "tot bé": només si hi ha valor i valida (mai en camps buits)
      wrap.classList.toggle("field--valid", ok && !!control.value.trim());
    });
    control.addEventListener("input", () => wrap.classList.remove("field--valid"));
  }

  if (f.ayuda && !choiceLike) {
    const help = document.createElement("p"); help.className = "field__help"; help.textContent = f.ayuda; wrap.appendChild(help);
  }
  const err = document.createElement("p"); err.className = "field__error"; err.textContent = "Aquest camp és obligatori.";
  wrap.appendChild(err);

  // Data de naixement: mostra l'edat calculada en viu ("7 anys") i avisa —sense
  // bloquejar— si cau fora del rang del campus (llegit de hero_edats a Settings).
  // El typo d'any als selectors de data del mòbil és l'error més comú i així es veu.
  if (control.type === "date" && /naix|nacim|birth/i.test(f.id)) {
    const ageEl = document.createElement("p");
    ageEl.className = "field__age"; ageEl.hidden = true;
    wrap.appendChild(ageEl);
    const refresh = () => {
      const v = control.value;
      const d = v ? new Date(v + "T00:00:00") : null;
      if (!d || isNaN(d)) { ageEl.hidden = true; return; }
      const now = new Date();
      if (d > now) {
        ageEl.textContent = "La data és en el futur: revisa l'any.";
        ageEl.classList.add("is-warn"); ageEl.hidden = false;
        return;
      }
      let age = now.getFullYear() - d.getFullYear();
      const m = now.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
      let txt = age === 1 ? "1 any" : `${age} anys`;
      const range = campusAgeRange();
      const off = range && (age < range.min || age > range.max);
      if (off) txt += ` — el campus és de ${range.min} a ${range.max} anys`;
      ageEl.classList.toggle("is-warn", !!off);
      ageEl.textContent = txt; ageEl.hidden = false;
    };
    control.addEventListener("input", refresh);
    control.addEventListener("change", refresh);
  }

  if (f.id === "email") {
    // Suggeriment de typo de domini (gmal.com → gmail.com). No bloqueja; es pot aplicar amb un clic.
    const sug = document.createElement("button");
    sug.type = "button"; sug.className = "field__suggest"; sug.hidden = true;
    wrap.appendChild(sug);
    const refreshSug = () => {
      const s = emailSuggestion(control.value);
      if (s) { sug.textContent = "Volies dir " + s + "?"; sug.dataset.fix = s; sug.hidden = false; }
      else { sug.hidden = true; }
    };
    control.addEventListener("blur", refreshSug);
    // Si el correu canvia (teclejat o autocompletat) i la confirmació ja té valor,
    // la revalidem a l'instant: si ara coincideixen, l'avís "no coincideixen" marxa
    // sol (abans quedava enganxat fins a un altre blur, un fals error molest).
    const syncConfirm = () => {
      const sc = control.dataset.scope;
      const sel = (sc != null && sc !== "")
        ? `[data-field="email_confirm"][data-scope="${sc}"]`
        : '[data-field="email_confirm"]:not([data-scope])';
      const confirmEl = document.querySelector(sel);
      if (!confirmEl || !confirmEl.value.trim()) return;
      const cw = confirmEl.closest(".field");
      if (!cw) return;
      const ok = validateSingleField(cw);
      cw.classList.toggle("field--valid", ok);
    };
    control.addEventListener("input", () => { if (!sug.hidden) sug.hidden = true; syncConfirm(); });
    control.addEventListener("change", syncConfirm);
    sug.addEventListener("click", () => {
      control.value = sug.dataset.fix; sug.hidden = true;
      control.dispatchEvent(new Event("input", { bubbles: true }));
      validateSingleField(wrap);
    });
    const frag = document.createDocumentFragment();
    frag.appendChild(wrap);
    frag.appendChild(buildEmailConfirmField(scope, sfx));
    return frag;
  }
  return wrap;
}

function fileControl(f, labId, scope) {
  // Clau única per fill: "c0__targeta_sanitaria", "c1__targeta_sanitaria"…
  const storeKey = scope != null ? `c${scope}__${f.id}` : f.id;
  fileStore[storeKey] = fileStore[storeKey] || [];
  const box = document.createElement("div");
  box.className = "filebox-wrap"; box.dataset.field = f.id; box.dataset.type = "file"; box.id = labId;
  const accept = f.opciones || "image/*,application/pdf";
  const isTouch = window.matchMedia("(pointer: coarse)").matches;

  // Al mòbil: dos botons separats (càmera / arxiu). A l'escriptori: zona de drag-and-drop.
  let drop, input;
  if (isTouch) {
    drop = document.createElement("div"); drop.className = "filebox filebox--mobile";
    const btnCam = document.createElement("label"); btnCam.className = "filebox__mobile-btn";
    const inputCam = document.createElement("input");
    inputCam.type = "file"; inputCam.accept = "image/*"; inputCam.capture = "environment";
    btnCam.innerHTML = `<span class="filebox__mobile-icon" aria-hidden="true">📷</span><span>Fes una foto</span>`;
    btnCam.prepend(inputCam);

    const btnFile = document.createElement("label"); btnFile.className = "filebox__mobile-btn";
    const inputFile = document.createElement("input");
    inputFile.type = "file"; inputFile.accept = escapeHtml(accept); inputFile.multiple = true;
    btnFile.innerHTML = `<span class="filebox__mobile-icon" aria-hidden="true">📁</span><span>Tria un arxiu</span>`;
    btnFile.prepend(inputFile);

    const hint = document.createElement("p"); hint.className = "filebox__hint filebox__hint--mobile";
    hint.textContent = `Fins a ${MAX_FILE_MB} MB · Fotos i PDF`;

    drop.append(btnCam, btnFile, hint);
    // input principal = el d'arxius (el de càmera afegirà fitxers per separat)
    input = inputFile;
    // també enganxem addFiles al botó de càmera
    inputCam.addEventListener("change", (e) => addFiles(e.target.files, e.target));
  } else {
    drop = document.createElement("label"); drop.className = "filebox";
    drop.innerHTML = `<input type="file" accept="${escapeHtml(accept)}" multiple />
      <div class="filebox__icon" aria-hidden="true">📎</div>
      <div class="filebox__text">Tria fitxers o arrossega'ls aquí</div>
      <div class="filebox__hint">Fins a ${MAX_FILE_MB} MB per fitxer</div>`;
    input = drop.querySelector("input");
  }
  const chips = document.createElement("div"); chips.className = "file-chips";

  const renderChips = () => {
    chips.innerHTML = "";
    fileStore[storeKey].forEach((fl, idx) => {
      const chip = document.createElement("div"); chip.className = "file-chip";
      const isImg = (fl.mimeType || "").startsWith("image/");
      const statusHtml =
        fl.status === "uploading" ? `<span class="file-chip__status is-uploading" aria-label="Preparant…" title="Preparant…"></span>` :
        fl.status === "done"      ? `<span class="file-chip__status is-done" aria-label="A punt" title="A punt">✓</span>` : "";
      chip.innerHTML = `${isImg ? `<img class="file-chip__thumb" alt="" src="data:${fl.mimeType};base64,${fl.dataBase64}" />` : `<span class="file-chip__thumb">PDF</span>`}
        <span class="file-chip__name"></span><span class="file-chip__size">${fmtSize(fl.size)}</span>
        ${statusHtml}
        <button type="button" class="file-chip__remove" aria-label="Treure">✕</button>`;
      chip.querySelector(".file-chip__name").textContent = fl.name;
      chip.querySelector(".file-chip__remove").addEventListener("click", () => {
        removeStagedFile(fileStore[storeKey][idx]);   // aborta pujada en curs / esborra del servidor si ja s'havia pujat
        fileStore[storeKey].splice(idx, 1); renderChips();
      });
      chips.appendChild(chip);
    });
  };
  const addFiles = async (list, srcInput) => {
    for (const file of list) {
      if (file.size > MAX_FILE_MB * 1024 * 1024) { flashNote(`"${file.name}" supera els ${MAX_FILE_MB} MB.`); continue; }
      try {
        const stored = await processFileForUpload(file);
        fileStore[storeKey].push(stored); renderChips();
        // Pujada en segon pla: aprofitem el temps mentre l'usuari acaba el formulari.
        uploadStagedFile(stored, renderChips);
      }
      catch { flashNote(`No s'ha pogut llegir "${file.name}".`); }
    }
    // Reseta l'input que ha disparat l'event (per poder repetir la mateixa foto/arxiu)
    if (srcInput) srcInput.value = ""; else input.value = "";
  };
  input.addEventListener("change", (e) => addFiles(e.target.files, e.target));
  ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("is-drag"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("is-drag"); }));
  drop.addEventListener("drop", (e) => { if (e.dataTransfer?.files) addFiles(e.dataTransfer.files); });
  box.append(drop, chips);
  return box;
}

function weeksForCampus() {
  const all = CONFIG.weeks || [];
  if (!currentCampus) return all.filter((w) => !w.campus).length ? all.filter((w) => !w.campus) : all;
  if (!all.some((w) => w.campus)) return all;
  return all.filter((w) => w.campus === currentCampus);
}
function childWeeksEl(i) {
  const wrap = document.createElement("div"); wrap.className = "field child-weeks"; wrap.dataset.weeks = "1"; wrap.dataset.child = String(i);
  const head = document.createElement("div"); head.className = "child-weeks__head";
  head.innerHTML =
    `<span class="child-weeks__icon" aria-hidden="true">` +
      `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
        `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>` +
      `</svg>` +
    `</span>` +
    `<span class="child-weeks__titles">` +
      `<span class="child-weeks__eyebrow">Tria</span>` +
      `<span class="child-weeks__title">${escapeHtml(weeksTitle())}</span>` +
    `</span>`;
  wrap.appendChild(head);
  const list = document.createElement("div"); list.className = "weeks";
  const weeks = weeksForCampus();
  if (!weeks.length) { const p = document.createElement("p"); p.className = "field__help"; p.textContent = "Aquest casal encara no té setmanes definides."; wrap.appendChild(p); return wrap; }

  weeks.forEach((w) => {
    const full = w.plazas_restantes != null && Number(w.plazas_restantes) <= 0;
    const lab = document.createElement("label"); lab.className = "week" + (full ? " is-full" : ""); lab.dataset.week = w.id;
    const input = document.createElement("input");
    input.type = "checkbox"; input.value = w.id; input.name = `c${i}__weeks`; input.disabled = full;
    input.addEventListener("change", () => { lab.classList.toggle("is-selected", input.checked); if (navigator.vibrate) navigator.vibrate(10); });
    // Poques places (≤5) → pastilla àmbar d'urgència en lloc de la verda
    const nLeft = Number(w.plazas_restantes);
    const low = !full && w.plazas_restantes != null && nLeft <= 5;
    const placesPill = (!full && w.plazas_restantes != null && showPlacesLeft(w))
      ? `<span class="week__places${low ? " week__places--low" : ""}">${
          low ? (nLeft === 1 ? "Última plaça!" : `Últimes ${nLeft} places!`) : `${nLeft} places`
        }</span>` : "";
    const fullTag = full ? `<span class="week__tag">Complet</span>` : "";
    lab.innerHTML =
      `<span class="week__body">` +
        `<span class="week__label">${escapeHtml(w.etiqueta)}</span>` +
        (w.fechas ? `<span class="week__meta">${escapeHtml(w.fechas)}</span>` : "") +
        placesPill +
      `</span>` +
      `<span class="week__price" hidden></span>` +
      fullTag +
      `<span class="week__check">✓</span>`;
    lab.prepend(input); list.appendChild(lab);
  });
  wrap.appendChild(list);
  const err = document.createElement("p"); err.className = "field__error"; err.textContent = "Tria almenys una setmana.";
  wrap.appendChild(err);
  const priceEl = document.createElement("div"); priceEl.className = "child-price"; priceEl.hidden = true;
  priceEl.innerHTML =
    '<span class="child-price__icon" aria-hidden="true">€</span>' +
    '<div class="child-price__body">' +
      '<span class="child-price__label">Subtotal d\'aquest jugador/a</span>' +
      '<span class="child-price__breakdown"></span>' +
    '</div>' +
    '<span class="child-price__amount"></span>';
  wrap.appendChild(priceEl);
  return wrap;
}

// ---- Recollida + validació ----
/* ---------- Validació intel·ligent (punt 5) ---------- */
// NIF (DNI) i NIE amb lletra de control correcta (mòdul 23), no només el format.
const NIF_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
function nifIsValid(value) {
  const v = String(value || "").trim().toUpperCase().replace(/[\s-]/g, "");
  if (/^[XYZ]\d{7}[A-Z]$/.test(v)) {
    const num = ({ X: "0", Y: "1", Z: "2" })[v[0]] + v.slice(1, 8);
    return v[8] === NIF_LETTERS[Number(num) % 23];
  }
  if (/^\d{8}[A-Z]$/.test(v)) return v[8] === NIF_LETTERS[Number(v.slice(0, 8)) % 23];
  return false;
}
function nifLooksComplete(value) {
  const v = String(value || "").trim().toUpperCase().replace(/[\s-]/g, "");
  return /^\d{8}[A-Z]$/.test(v) || /^[XYZ]\d{7}[A-Z]$/.test(v);
}
// Telèfon espanyol: 9 dígits que comencen per 6/7/8/9 (accepta prefix +34 o 0034 i separadors).
function phoneIsValid(value) {
  const v = String(value || "").replace(/[\s.\-()]/g, "").replace(/^(\+34|0034)/, "");
  return /^[6789]\d{8}$/.test(v);
}
// Suggeriment de typo de domini d'email (gmal.com → gmail.com), sense bloquejar.
const EMAIL_DOMAINS = ["gmail.com", "hotmail.com", "hotmail.es", "outlook.com", "outlook.es", "yahoo.com", "yahoo.es", "icloud.com", "live.com", "telefonica.net"];
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => { const r = new Array(n + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[m][n];
}
function emailSuggestion(value) {
  const v = String(value || "").trim().toLowerCase();
  const m = v.match(/^([^@\s]+)@([^@\s]+)$/);
  if (!m) return null;
  const domain = m[2];
  if (EMAIL_DOMAINS.indexOf(domain) !== -1) return null;   // ja és un domini conegut
  let best = null, bestD = 3;                              // tolerància de 2 errors
  for (const d of EMAIL_DOMAINS) {
    const dist = levenshtein(domain, d);
    if (dist > 0 && dist < bestD) { bestD = dist; best = d; }
  }
  return best ? m[1] + "@" + best : null;
}

function validateSingleField(wrap) {
  const c = wrap.querySelector("[data-field]");
  if (!c) return true;
  const errEl = wrap.querySelector(".field__error");
  let empty = false;
  if (c.dataset.type === "file") {
    const key = (c.dataset.scope != null && c.dataset.scope !== "")
      ? `c${c.dataset.scope}__${c.dataset.field}` : c.dataset.field;
    empty = !(fileStore[key] && fileStore[key].length);
  } else if (c.dataset.type === "checkbox" || c.dataset.type === "radio") {
    empty = !wrap.querySelector("input:checked");
    // Drets d'imatge: casella d'acceptació obligatòria, com el consentiment de protecció de dades.
    if (empty && c.dataset.field === "drets_imatge" && errEl) errEl.textContent = "Cal acceptar els drets d'imatge per continuar.";
  } else {
    const val = c.value.trim();
    empty = !val;
    if (!empty) {
      if ((c.dataset.type === "email" || c.dataset.field === "email") && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) {
        empty = true; if (errEl) errEl.textContent = "Introdueix un correu vàlid.";
      } else if (c.dataset.field === "email_confirm") {
        const sc = c.dataset.scope;
        const emailSel = (sc != null && sc !== "")
          ? `.child-block[data-child="${sc}"] [data-field="email"]`
          : `[data-field="email"]:not([data-scope])`;
        const ref = document.querySelector(emailSel);
        if (!ref || ref.value.trim() !== val) {
          empty = true; if (errEl) errEl.textContent = "Els correus no coincideixen.";
        }
      } else if (c.dataset.field === "nif" && !nifIsValid(val)) {
        empty = true;
        // Si té el format correcte però falla el control, és que la lletra no quadra.
        if (errEl) errEl.textContent = nifLooksComplete(val)
          ? "La lletra del NIF/NIE no és correcta."
          : "Format de NIF no vàlid (p. ex. 12345678A).";
      } else if (c.dataset.field === "codi_postal" && !/^\d{5}$/.test(val)) {
        empty = true; if (errEl) errEl.textContent = "El codi postal ha de tenir 5 dígits.";
      } else if (c.dataset.field === "telefon" && !phoneIsValid(val)) {
        empty = true; if (errEl) errEl.textContent = "Introdueix un telèfon vàlid de 9 dígits (p. ex. 612345678).";
      } else {
        if (errEl) errEl.textContent = "Aquest camp és obligatori.";
      }
    }
  }
  wrap.classList.toggle("field--invalid", empty);
  return !empty;
}
function buildEmailConfirmField(scope, sfx) {
  const scoped = scope != null;
  const labId = `f_email_confirm${sfx || ""}`;
  const nm = scoped ? `c${scope}__email_confirm` : "email_confirm";
  const wrap = document.createElement("div");
  wrap.className = "field"; wrap.dataset.id = "email_confirm"; wrap.dataset.required = "1";
  if (scoped) wrap.dataset.scope = String(scope);
  const label = document.createElement("label");
  label.className = "field__label"; label.setAttribute("for", labId);
  label.innerHTML = `Confirma el correu electrònic <span class="field__req">*</span>`;
  wrap.appendChild(label);
  const input = document.createElement("input");
  input.type = "email"; input.id = labId; input.className = "input";
  input.autocomplete = "off";
  input.enterKeyHint = "next";
  input.dataset.field = "email_confirm"; input.dataset.type = "email_confirm";
  input.dataset.name = nm;
  if (scoped) input.dataset.scope = String(scope);
  input.addEventListener("blur", () => {
    const ok = validateSingleField(wrap);
    wrap.classList.toggle("field--valid", ok && !!input.value.trim());
  });
  input.addEventListener("input", () => {
    wrap.classList.remove("field--valid");
    // Si estava marcat com a "no coincideixen" i ara ja quadra (p. ex. en
    // autocompletar), treu l'avís a l'instant sense esperar el blur.
    if (wrap.classList.contains("field--invalid")) validateSingleField(wrap);
  });
  // L'autocompletar del navegador dispara "change" sense blur: validem igualment
  input.addEventListener("change", () => {
    if (!input.value.trim()) return;
    const ok = validateSingleField(wrap);
    wrap.classList.toggle("field--valid", ok);
  });
  wrap.appendChild(input);
  const err = document.createElement("p"); err.className = "field__error"; err.textContent = "Els correus no coincideixen.";
  wrap.appendChild(err);
  return wrap;
}
function syncEmailConfirmIn(root) {
  root.querySelectorAll('[data-field="email"]').forEach((emailEl) => {
    if (!emailEl.value) return;
    const scope = emailEl.dataset.scope;
    const sel = (scope != null && scope !== "")
      ? `[data-field="email_confirm"][data-scope="${scope}"]`
      : '[data-field="email_confirm"]:not([data-scope])';
    const confirmEl = root.querySelector(sel);
    if (confirmEl) confirmEl.value = emailEl.value;
  });
}
// Llegeix el valor d'un control (input/select/choices) dins d'una arrel donada.
function readControl(c, root) {
  if (c.dataset.type === "checkbox") return [...root.querySelectorAll(`input[name="${c.dataset.name}"]:checked`)].map((i) => i.value).join(", ");
  if (c.dataset.type === "radio") { const sel = root.querySelector(`input[name="${c.dataset.name}"]:checked`); return sel ? sel.value : ""; }
  return c.value.trim();
}
function collect() {
  // Camps compartits (tutor, autoritzacions…): tots els que NO pertanyen a un bloc de fill.
  const shared = {};
  els.sections.querySelectorAll("[data-field]").forEach((c) => {
    if (c.dataset.scope != null && c.dataset.scope !== "") return; // és d'un fill → s'agafa a sota
    if (c.dataset.type === "file") return; // fitxers sempre van dins dels blocs de fill
    if (c.dataset.field === "email_confirm") return;
    shared[c.dataset.field] = readControl(c, els.sections);
  });

  // Un bloc per cada jugador/a: dades pròpies + fitxers propis + setmanes pròpies.
  const children = [];
  document.querySelectorAll(".child-block").forEach((block) => {
    const blockIdx = Number(block.dataset.child);
    const data = {};
    block.querySelectorAll("[data-field]").forEach((c) => {
      if (c.dataset.type === "file") return;
      if (c.dataset.field === "email_confirm") return;
      data[c.dataset.field] = readControl(c, block);
    });
    const weeks = [...block.querySelectorAll(".weeks input:checked")].map((i) => i.value);
    // Fitxers d'aquest fill concret (clau: c0__fieldId, c1__fieldId…)
    const files = [];
    Object.keys(fileStore).forEach((key) => {
      if (!key.startsWith(`c${blockIdx}__`)) return;
      const fieldId = key.slice(`c${blockIdx}__`.length);
      fileStore[key].forEach((fl) => {
        // Si la foto ja s'ha pujat en segon pla, enviem només la referència (ràpid);
        // si no (sense servidor, error o encara local), s'envia inline en base64.
        if (fl.status === "done" && fl.ref) files.push({ field: fieldId, name: fl.name, mimeType: fl.mimeType, ref: fl.ref });
        else files.push({ field: fieldId, name: fl.name, mimeType: fl.mimeType, dataBase64: fl.dataBase64 });
      });
    });
    children.push({ data, weeks, files });
  });
  return { shared, children };
}
function validate() {
  let ok = true, firstBad = null;
  els.sections.querySelectorAll(".field[data-required='1']").forEach((wrap) => {
    const valid = validateSingleField(wrap);
    if (!valid) { ok = false; if (!firstBad) firstBad = wrap; }
  });
  // Setmanes obligatòries: cada jugador/a n'ha de tenir almenys una.
  if (CONFIG.settings && CONFIG.settings.semanas_obligatorias && weeksForCampus().length) {
    els.sections.querySelectorAll("[data-weeks]").forEach((wrap) => {
      const none = !wrap.querySelector('input[type="checkbox"]:checked');
      wrap.classList.toggle("field--invalid", none);
      if (none && !firstBad) firstBad = wrap; if (none) ok = false;
    });
  }
  return { ok, firstBad };
}

// Etiqueta llegible d'un camp obligatori (per dir a l'usuari QUIN falla).
function fieldLabel(wrap) {
  if (!wrap) return "aquest camp";
  if (wrap.id === "consent" || wrap.querySelector?.("#consent")) return "la política de protecció de dades";
  const el = wrap.querySelector?.(".field__label, .note__title, .child-weeks__title, .check__label");
  const t = ((el ? el.textContent : wrap.textContent) || "").replace(/\*/g, "").trim();
  return t || "aquest camp";
}

// Porta el camp a la vista: desplega el bloc de fill plegat, salta al pas del wizard
// que el conté i hi fa scroll + focus. Així clicar "Enviar" sempre porta on falta.
function revealField(wrap) {
  if (!wrap) return;
  const block = wrap.closest(".child-block");
  if (block && block.classList.contains("child-block--collapsed")) expandChild(block);
  let switchedStep = false;
  if (wizardSteps.length) {
    const section = wrap.closest(".section");
    const stepIdx = section ? wizardSteps.indexOf(section) : -1;
    if (stepIdx >= 0 && stepIdx !== wizardStep) { wizardStep = stepIdx; renderWizardStep(false); switchedStep = true; }
  }
  const scrollAndFocus = () => {
    wrap.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = wrap.querySelector("input:not([type=hidden]), select, textarea");
    if (focusable && focusable.focus) { try { focusable.focus({ preventScroll: true }); } catch {} }
  };
  // Si acabem de canviar de pas del wizard (un pas amagat passa a visible), el
  // navegador encara no ha fet el layout del nou pas: fer scrollIntoView en el
  // mateix tick calcula malament la posició (típic amb camps com la targeta
  // sanitària, que només es revelen des d'un altre pas). Esperem un frame.
  if (switchedStep) requestAnimationFrame(() => requestAnimationFrame(scrollAndFocus));
  else scrollAndFocus();
}

// ---- Modal de confirmació (substitueix window.confirm, que trenca el disseny) ----
// Retorna una promesa amb true (confirmar) o false (cancel·lar). Es tanca amb els
// botons, la tecla Escape o clicant fora de la targeta.
function showConfirmModal({ title, body, html, icon, confirmLabel, cancelLabel }) {
  return new Promise((resolve) => {
    const ICONS = {
      history: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l3 2"/></svg>`,
      review:  `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l2 2 4-4"/></svg>`,
      warn:    `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
    };
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML =
      `<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-body">` +
        `<div class="modal__icon" aria-hidden="true">${ICONS[icon] || ICONS.history}</div>` +
        `<h3 class="modal__title" id="modal-title"></h3>` +
        `<p class="modal__body" id="modal-body"></p>` +
        `<div class="modal__extra" id="modal-extra" hidden></div>` +
        `<div class="modal__actions">` +
          `<button type="button" class="btn btn--ghost modal__cancel"></button>` +
          `<button type="button" class="btn btn--primary modal__confirm"></button>` +
        `</div>` +
      `</div>`;
    overlay.querySelector(".modal__title").textContent = title;
    const bodyEl = overlay.querySelector(".modal__body");
    if (body) bodyEl.textContent = body; else bodyEl.hidden = true;
    // Contingut ric opcional (p. ex. el resum de revisió). El construeix el
    // codi que crida, sempre amb escapeHtml als valors de l'usuari.
    if (html) {
      const extra = overlay.querySelector(".modal__extra");
      extra.innerHTML = html; extra.hidden = false;
    }
    const confirmBtn = overlay.querySelector(".modal__confirm");
    const cancelBtn  = overlay.querySelector(".modal__cancel");
    confirmBtn.textContent = confirmLabel || "Continuar";
    if (cancelLabel === null) cancelBtn.hidden = true;   // modal només informatiu
    else cancelBtn.textContent = cancelLabel || "Cancel·lar";

    let done = false;
    const close = (val) => {
      if (done) return; done = true;
      document.removeEventListener("keydown", onKey);
      overlay.classList.add("is-closing");
      setTimeout(() => overlay.remove(), 180);
      resolve(val);
    };
    const onKey = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); close(false); } };
    confirmBtn.addEventListener("click", () => close(true));
    cancelBtn.addEventListener("click", () => close(false));
    overlay.addEventListener("pointerdown", (ev) => { if (ev.target === overlay) close(false); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(overlay);
    (cancelLabel === null ? confirmBtn : cancelBtn).focus();   // per defecte, la sortida segura
  });
}

// ---- Avís d'error d'enviament (persistent, amb reintent) ----
// A diferència del toast (3 s), aquest avís es queda fins que l'usuari reintenta o
// l'enviament acaba bé: en el moment més crític no pot passar desapercebut.
function showSendError() {
  hideSendError();
  const offline = navigator.onLine === false;
  const box = document.createElement("div");
  box.id = "send-error"; box.className = "send-error";
  box.setAttribute("role", "alert");
  box.innerHTML =
    `<div class="send-error__head">` +
      `<span class="send-error__icon" aria-hidden="true">` +
        `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>` +
      `</span>` +
      `<span class="send-error__title">${offline ? "Sembla que no tens connexió" : "No s'ha pogut enviar la inscripció"}</span>` +
    `</div>` +
    `<p class="send-error__body">${offline
      ? "Comprova la connexió a internet i torna-ho a provar."
      : "El servidor no ha respost. Espera uns segons i torna-ho a provar."} ` +
      `Tranquil·litat: tot el que has escrit queda desat en aquest dispositiu i no es perdrà.</p>` +
    `<button type="button" class="btn btn--ghost send-error__retry">` +
      `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/></svg>` +
      `<span>Torna-ho a provar</span>` +
    `</button>`;
  const resubmit = () => {
    if (els.form.requestSubmit) els.form.requestSubmit();
    else els.form.dispatchEvent(new Event("submit", { cancelable: true }));
  };
  box.querySelector(".send-error__retry").addEventListener("click", resubmit);
  // Si l'error era per manca de connexió, en recuperar-la reintenta sol: al mòbil
  // perdre cobertura un moment és habitual i així l'usuari no ha de fer res.
  if (offline) {
    const onOnline = () => {
      window.removeEventListener("online", onOnline);
      const b = document.getElementById("send-error");
      if (!b || b !== box) return;   // l'avís ja no hi és (reintent manual, èxit…)
      box._onOnline = null;
      const title = box.querySelector(".send-error__title");
      const bodyEl = box.querySelector(".send-error__body");
      if (title) title.textContent = "Connexió recuperada";
      if (bodyEl) bodyEl.textContent = "Tornant a enviar la inscripció…";
      setTimeout(resubmit, 900);   // petit marge perquè la xarxa s'estabilitzi
    };
    box._onOnline = onOnline;
    window.addEventListener("online", onOnline);
  }
  const submitRow = els.form.querySelector(".submit-row");
  if (submitRow) submitRow.insertAdjacentElement("beforebegin", box);
  else els.form.appendChild(box);
  box.scrollIntoView({ behavior: "smooth", block: "center" });
}
function hideSendError() {
  const box = document.getElementById("send-error");
  if (!box) return;
  if (box._onOnline) window.removeEventListener("online", box._onOnline);
  box.remove();
}

// ---- Pas de revisió: resum per al modal de confirmació ----
function buildReviewHtml(shared, children) {
  const summary = computePriceSummary();
  const byIdx = {};
  if (summary) summary.children.forEach((c) => { byIdx[c.childIdx] = c; });
  const all = weeksForCampus();
  const blocks = children.map((ch, i) => {
    const name = pickName(ch.data) || `Jugador/a ${i + 1}`;
    const d = byIdx[i];
    let weeksHtml = "";
    if (d && d.weekBreakdown.length) {
      weeksHtml = d.weekBreakdown.map((w) =>
        `<div class="rev__week"><span>${escapeHtml(w.label)}</span><span class="rev__wprice">${w.price} €</span></div>`
      ).join("");
    } else {
      weeksHtml = (ch.weeks || []).map((id) => {
        const w = all.find((x) => x.id === id);
        const label = w ? (w.fechas ? `${w.etiqueta} · ${w.fechas}` : w.etiqueta) : id;
        return `<div class="rev__week"><span>${escapeHtml(label)}</span></div>`;
      }).join("");
    }
    const amount = d && d.total > 0 ? `<span class="rev__amount">${d.total} €</span>` : "";
    return `<div class="rev__child">` +
        `<div class="rev__head"><span class="rev__name">${escapeHtml(name)}</span>${amount}</div>` +
        weeksHtml +
      `</div>`;
  }).join("");
  const total = (summary && summary.grandTotal > 0 && summary.priced.length > 1)
    ? `<div class="rev__total"><span>Total</span><span class="rev__amount">${summary.grandTotal} €</span></div>`
    : "";
  const email = findEmail(shared);
  const emailHtml = email
    ? `<p class="rev__email">Enviarem la confirmació a <strong>${escapeHtml(email)}</strong></p>`
    : "";
  return `<div class="rev">${blocks}${total}</div>${emailHtml}`;
}

// ---- Places d'última hora ----
// Entre començar el formulari i enviar-lo poden passar molts minuts: refem el
// fetch de config (saltant la cache) i comprovem que les setmanes triades encara
// tinguin plaça. Retorna les etiquetes de les que s'han omplert, o null si tot bé.
async function checkPlacesBeforeSend(children) {
  if (!SCRIPT_URL) return null;   // mode demo
  let fresh;
  try { fresh = await fetchConfig(true); } catch { return null; }   // si falla, no bloquegem l'enviament
  if (!fresh || !Array.isArray(fresh.weeks) || !fresh.weeks.length) return null;
  CONFIG.weeks = fresh.weeks;
  const fullIds = new Set(fresh.weeks
    .filter((w) => w.plazas_restantes != null && Number(w.plazas_restantes) <= 0)
    .map((w) => w.id));
  const conflicts = [...new Set(children.flatMap((ch) => (ch.weeks || []).filter((id) => fullIds.has(id))))];
  syncWeeksAvailability();   // repinta disponibilitat i desmarca les plenes
  if (!conflicts.length) return null;
  return conflicts.map((id) => {
    const w = fresh.weeks.find((x) => x.id === id);
    return w ? w.etiqueta : id;
  });
}

// Actualitza l'estat de disponibilitat de les targetes de setmana amb el
// CONFIG.weeks vigent, sense refer el DOM (les seleccions vàlides es conserven).
function syncWeeksAvailability() {
  document.querySelectorAll(".child-block .weeks .week").forEach((lab) => {
    const input = lab.querySelector("input");
    if (!input) return;
    const w = (CONFIG.weeks || []).find((x) => x.id === input.value);
    if (!w) return;
    const n = w.plazas_restantes != null ? Number(w.plazas_restantes) : null;
    const full = n != null && n <= 0;
    lab.classList.toggle("is-full", full);
    input.disabled = full;
    if (full && input.checked) { input.checked = false; lab.classList.remove("is-selected"); }
    if (full && !lab.querySelector(".week__tag")) {
      const t = document.createElement("span");
      t.className = "week__tag"; t.textContent = "Complet";
      const check = lab.querySelector(".week__check");
      if (check) lab.insertBefore(t, check); else lab.appendChild(t);
    }
    const pill = lab.querySelector(".week__places");
    if (pill) {
      if (full || n == null || !showPlacesLeft(w)) { pill.remove(); return; }
      const low = n <= 5;
      pill.classList.toggle("week__places--low", low);
      pill.textContent = low ? (n === 1 ? "Última plaça!" : `Últimes ${n} places!`) : `${n} places`;
    }
  });
}

// ---- Enviament ----
async function onSubmit(e) {
  e.preventDefault();
  if (PREVIEW_MODE) return;   // el preview no envia res
  clearNote();
  hideSendError();
  const consentInput = document.getElementById("consent");
  if (consentInput && !consentInput.checked) {
    haptic([10, 45, 10]);
    const consentWrap = consentInput.closest(".consent");
    if (consentWrap) consentWrap.classList.add("consent--invalid");
    revealField(consentWrap || consentInput);
    return flashNote("Cal acceptar la política de protecció de dades.");
  }
  // Xarxa de seguretat abans de validar: si el navegador ha autocompletat el nom (i no s'ha
  // disparat cap esdeveniment al camp), aquí forcem i esperem la comprovació de "ja tenim la
  // targeta sanitària d'aquest nen?" per a cada jugador/a, perquè validate() vegi sempre
  // l'obligatorietat correcta i mai deixi enviar sense targeta un nen que no hi és a la base.
  const healthChecks = [...document.querySelectorAll(".child-block")]
    .map((b) => (typeof b._checkHealthCard === "function" ? b._checkHealthCard() : null))
    .filter(Boolean);
  if (healthChecks.length) await Promise.allSettled(healthChecks);
  const { ok: formOk, firstBad } = validate();
  if (!formOk) {
    haptic([10, 45, 10]);
    revealField(firstBad);
    return flashNote(`Falta un camp: ${fieldLabel(firstBad)}.`);
  }
  // Signatura obligatòria: valida la inscripció.
  if (!signature.hasInk) {
    haptic([10, 45, 10]);
    const sigField = document.getElementById("signature-field");
    sigField?.classList.add("signature--invalid");
    revealField(sigField);
    signature._resize?.();   // per si el pad estava amagat en un pas del wizard
    return flashNote("Cal signar per validar la inscripció.");
  }
  // Anti-spam: el honeypot (camp invisible) ple o un enviament impossiblement
  // ràpid delaten un bot. Cap dels dos casos pot passar a una persona real.
  const hp = document.getElementById("hp-extra");
  if (hp && hp.value.trim()) { console.warn("Enviament descartat (honeypot)."); return flashNote("No s'ha pogut enviar. Torna-ho a provar."); }
  if (Date.now() - FORM_OPENED_AT < MIN_SUBMIT_MS) return flashNote("Espera uns segons i torna-ho a provar.");
  const preview = collect();
  // Dos germans amb el mateix nom i naixement al MATEIX enviament: gairebé
  // segur que és un despiste amb el botó "Afegir un germà".
  const seenIds = new Set();
  for (const ch of preview.children) {
    const id = childIdentityKey(ch.data);
    if (!id) continue;
    if (seenIds.has(id)) {
      haptic([10, 45, 10]);
      return flashNote(`Hi ha dos jugadors amb el mateix nom i naixement (${pickName(ch.data)}). Revisa els germans.`);
    }
    seenIds.add(id);
  }
  // Guàrdia anti-duplicats: ho preguntem ABANS d'engegar l'enviament (així el botó
  // no queda girant mentre el modal està obert). El servidor substituirà la fila
  // anterior de la mateixa família, no en crearà una de nova.
  const dup = findLocalDuplicate(preview.children);
  if (dup) {
    const when = new Date(dup.ts).toLocaleDateString("ca-ES", { day: "numeric", month: "long" });
    const proceed = await showConfirmModal({
      title: "Ja tenim aquesta inscripció",
      body: `Ja vas enviar una inscripció de ${dup.name} el ${when}. Si continues, la nova inscripció substituirà l'anterior.`,
      confirmLabel: "Substituir l'anterior",
      cancelLabel: "Cancel·lar"
    });
    if (!proceed) return;
  }
  // Pas de revisió: resum del que s'enviarà (jugadors, setmanes, imports i correu).
  // L'última oportunitat de veure-ho tot junt abans que arribi al full de càlcul.
  const okReview = await showConfirmModal({
    title: "Revisa la inscripció",
    icon: "review",
    html: buildReviewHtml(preview.shared, preview.children),
    confirmLabel: "Confirmar i enviar",
    cancelLabel: "Tornar a revisar"
  });
  if (!okReview) return;
  setLoading(true);
  try {
    // Espera les pujades en segon pla que encara estiguin en curs (normalment ja fetes,
    // perquè s'han anat pujant mentre l'usuari omplia el formulari).
    const pendingUploads = [];
    Object.keys(fileStore).forEach((k) => (fileStore[k] || []).forEach((fl) => {
      if (fl && fl.status === "uploading" && fl._promise) pendingUploads.push(fl._promise);
    }));
    if (pendingUploads.length) await Promise.allSettled(pendingUploads);

    const { shared, children } = collect();

    // Places d'última hora: si una setmana triada s'ha omplert mentre l'usuari
    // omplia el formulari, avisem i no enviem (les plenes queden desmarcades).
    const fullNow = await checkPlacesBeforeSend(children);
    if (fullNow) {
      setLoading(false);
      updateAllPrices(); updateProgress();
      await showConfirmModal({
        title: "Una setmana s'ha omplert",
        icon: "warn",
        body: `Mentre omplies el formulari s'han acabat les places de: ${fullNow.join(", ")}. ` +
          `L'hem desmarcat de la selecció; revisa les setmanes i torna a enviar.`,
        confirmLabel: "D'acord",
        cancelLabel: null
      });
      return;
    }

    // Mida total només dels fitxers que s'envien inline (els ja pujats no compten).
    const totalBytes = children.reduce((sum, ch) =>
      sum + (ch.files || []).reduce((s, f) => s + (f.dataBase64 ? f.dataBase64.length * 0.75 : 0), 0), 0);
    if (totalBytes > MAX_TOTAL_MB * 1024 * 1024) { flashNote(`Els fitxers sumen massa (màx ${MAX_TOTAL_MB} MB).`); return; }
    const campus = (CONFIG.campuses || []).find((c) => c.id === currentCampus);
    const all = weeksForCampus();
    const childrenPayload = children.map((ch, chIdx) => {
      const isRDB = ch.data.is_rdb === "Sí";
      const isFN = ch.data.familia_nombrosa === "Sí";
      let preu = null, descompte = "";
      if (hasPriceConfig() && ch.weeks.length > 0) {
        preu = ch.weeks.reduce((sum, weekId, weekIdx) => sum + calcWeekPrice(chIdx, weekIdx, isRDB, isFN, getWeekPrices(weekId)), 0);
        const d = [];
        if (isRDB) d.push("C.P. Riudebitlles");
        if (isFN) d.push("Família nombrosa");
        if (chIdx > 0) d.push("Germà/na");
        descompte = d.join(", ") || "-";
      }
      return {
        data: ch.data,
        weeks: ch.weeks,
        files: ch.files || [],
        weekLabels: all.filter((w) => ch.weeks.includes(w.id)).map((w) => `${w.id} (${w.fechas || w.etiqueta})`),
        preu,
        descompte
      };
    });
    const campusName = campus ? campus.nombre : "";
    // Signatura de qui fa la inscripció: PNG compartit per a tota la família (viatja
    // com un fitxer inline; el servidor el desa a Drive i l'enllaça al full).
    const sigUrl = signatureDataUrl();
    const signaturePayload = sigUrl
      ? { name: "signatura.png", mimeType: "image/png", dataBase64: sigUrl.split(",")[1] }
      : null;

    const payload = {
      form: activeFormId, formName: (CONFIG.form && CONFIG.form.nombre) || (CONFIG.settings && CONFIG.settings.hero_titulo) || activeFormId,
      campusId: currentCampus || "", campusName,
      shared, children: childrenPayload, signature: signaturePayload, ts: new Date().toISOString()
    };

    const result = await send(payload);
    submissionDone = true;   // ja no esborrarem les fotos pujades en abandonar
    saveLocal(shared, childrenPayload, campusName);
    withViewTransition(() => showDone(shared, childrenPayload, campusName, result));
  } catch (err) { console.error(err); haptic([10, 45, 10]); showSendError(); }
  finally { setLoading(false); }
}
async function send(payload) {
  if (!SCRIPT_URL) { await new Promise((r) => setTimeout(r, 700)); return { ok: true, demo: true, id: "DEMO-" + Date.now() }; }
  const res = await fetch(SCRIPT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || "error servidor");
  return out;
}
let noteTimer = null;
function clearNote() {
  if (noteTimer) { clearTimeout(noteTimer); noteTimer = null; }
  [els.submitNote, document.getElementById("wizard-note")].forEach((n) => {
    if (!n) return; n.textContent = ""; n.classList.remove("is-error");
  });
}
function setLoading(on) {
  [els.submitBtn, document.getElementById("wizard-submit")].forEach((btn) => {
    if (!btn) return;
    btn.disabled = on; btn.classList.toggle("is-loading", on);
  });
}
function flashNote(msg) {
  const target = document.getElementById("wizard-note") || els.submitNote;
  target.textContent = msg; target.classList.add("is-error");
  // El missatge (toast) marxa sol als 3 segons; un nou flashNote reinicia el compte.
  if (noteTimer) clearTimeout(noteTimer);
  noteTimer = setTimeout(clearNote, 3000);
}
// Vibració tàctil (només mòbils que ho suporten). Patró: ms o [vibra, pausa, vibra…].
function haptic(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch {}
}

// ---- Èxit ----
function showDone(shared, children, campusName, result) {
  hideSendError();
  closeChildrenPopup();
  const topChip = document.getElementById("topbar-price");
  if (topChip) topChip.hidden = true;
  els.form.hidden = true; els.returning.hidden = true; els.done.hidden = false;
  document.body.classList.add("page--done");
  document.body.classList.remove("wizard-inner");   // a l'èxit el hero torna a veure's
  haptic([14, 60, 14, 60, 26]); // petita celebració tàctil
  launchConfetti();
  const s = CONFIG.settings || {};
  els.doneText.textContent = (s.mensaje_exito || "Inscripció rebuda correctament.") + (result && result.demo ? "  (mode demo: encara no s'ha guardat enlloc)" : "");
  const refEl = document.getElementById("done-ref");
  if (refEl) {
    if (result && result.id && !result.demo) {
      refEl.textContent = `Ref. ${result.id}`;
      refEl.hidden = false;
    } else {
      refEl.hidden = true;
    }
  }
  const items = [];
  if (campusName) items.push(["Casal", campusName]);
  children.forEach((ch, i) => {
    const name = ch.data.nom_jugador || pickName(ch.data);
    if (!name && !(ch.weekLabels || []).length) return;
    const key = children.length > 1 ? `Jugador/a ${i + 1}` : "Jugador/a";
    const parts = [name, (ch.weekLabels || []).join(", ")];
    // Import del jugador/a (el mateix que s'envia al servidor i surt al correu)
    if (ch.preu != null) parts.push(`${ch.preu} €`);
    items.push([key, parts.filter(Boolean).join(" · ")]);
  });
  const email = findEmail(shared);
  if (email) items.push(["Correu", email]);
  // Total de la inscripció, destacat al final del resum
  const hasPreu = children.some((ch) => ch.preu != null);
  const totalPreu = children.reduce((sum, ch) => sum + (ch.preu || 0), 0);
  const totalHtml = hasPreu
    ? `<div class="done__grand"><span>Total</span><span class="done__grand-amount">${totalPreu} €</span></div>`
    : "";
  els.doneSummary.innerHTML = "<dl>" + items.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join("") + "</dl>" + totalHtml;
  renderDonePayment(s);
  renderDoneWhatsapp(s);
  window.scrollTo({ top: 0, behavior: "smooth" });
  updateAllPrices();
  updateProgress();
}
// Grup de WhatsApp de les famílies a la pantalla d'èxit: com que el formulari
// es fa sobretot des del mòbil, molta gent no arriba a obrir el correu de
// confirmació. Mostrem el mateix avís i botó verd aquí, si hi ha enllaç configurat.
function renderDoneWhatsapp(s) {
  let wa = document.getElementById("done-whatsapp");
  const link = String(s.whatsapp_link || "").trim();
  if (!link) { if (wa) wa.hidden = true; return; }
  if (!wa) {
    wa = document.createElement("div");
    wa.id = "done-whatsapp"; wa.className = "done__whatsapp";
    const pay = document.getElementById("done-pay");
    (pay || els.doneSummary).insertAdjacentElement("afterend", wa);
  }
  wa.hidden = false;
  wa.innerHTML =
    `<p class="done__whatsapp-title">Uneix-te al grup de WhatsApp del casal</p>` +
    `<p class="done__whatsapp-text">Hi enviarem avisos i canvis d'última hora durant les setmanes.</p>` +
    `<a class="done__whatsapp-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener">💬 Entrar al grup de WhatsApp</a>`;
}
// Instruccions de pagament a la pantalla d'èxit. Surten de la clau de Settings
// `instruccions_pagament` (personalitzable per formulari amb la columna `form`);
// si és buida, el bloc no apareix.
function renderDonePayment(s) {
  let pay = document.getElementById("done-pay");
  const txt = String(s.instruccions_pagament || "").trim();
  if (!txt) { if (pay) pay.hidden = true; return; }
  if (!pay) {
    pay = document.createElement("div");
    pay.id = "done-pay"; pay.className = "done__pay";
    els.doneSummary.insertAdjacentElement("afterend", pay);
  }
  pay.hidden = false;
  pay.innerHTML =
    `<span class="done__pay-icon" aria-hidden="true">` +
      `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>` +
    `</span>` +
    `<span class="done__pay-body">` +
      `<span class="done__pay-title">Com fer el pagament</span>` +
      `<span class="done__pay-text"></span>` +
    `</span>`;
  pay.querySelector(".done__pay-text").textContent = txt;
}

function resetForNew() {
  els.done.hidden = true; els.form.hidden = false; els.form.reset();
  document.body.classList.remove("page--done");
  submissionDone = false;   // nova inscripció: torna a netejar fotos si s'abandona
  Object.keys(fileStore).forEach((k) => (fileStore[k] = []));
  clearSignature();   // esborra la signatura de la inscripció anterior
  document.getElementById("signature-field")?.classList.remove("signature--invalid");
  childCount = 1;
  returningDismissed = false;
  try { sessionStorage.removeItem(RETURNING_DISMISSED_KEY); } catch {}
  renderForm(); els.submitNote.textContent = ""; maybeShowReturning();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---- localStorage ----
function loadLocal() {
  try {
    const store = JSON.parse(localStorage.getItem(STORAGE_KEY)) || { families: [] };
    const draft = loadDraft();
    const families = [...(store.families || [])].filter((entry) => shouldKeepLocalEntry(entry));
    if (draft && familyLabel(draft)) {
      const draftKey = familyKey(draft);
      const duplicate = families.find((f) => familyKey(f) === draftKey);
      if (!duplicate) families.unshift(draft);
    }
    return { families };
  } catch {
    const draft = loadDraft();
    return { families: draft ? [draft] : [] };
  }
}
function loadDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY)) || null;
    return shouldKeepLocalEntry(draft) ? draft : null;
  }
  catch { return null; }
}
function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch {}
}
function currentCampusName() {
  const campus = (CONFIG && CONFIG.campuses || []).find((c) => c.id === currentCampus);
  return campus ? campus.nombre : "";
}
function buildLocalEntry(shared, children, campusName, source) {
  const email = findEmail(shared);
  return {
    email,
    shared,
    campusName,
    form: activeFormId,   // per detectar reenviaments del mateix formulari
    ts: Date.now(),
    source: source || "saved",
    children: (children || []).map((ch) => ({ data: ch.data, weeks: ch.weeks, weekLabels: ch.weekLabels || [] }))
  };
}

// Identitat d'un jugador/a: nom + data de naixement normalitzats. La fan servir
// la guàrdia de reenviaments i la de germans duplicats al mateix enviament.
function childIdentityKey(data) {
  const name = normalizeKey(pickName(data || {}));
  const birthKey = Object.keys(data || {}).find((k) => /naixement|nacimiento|birth/i.test(k));
  const birth = normalizeKey(birthKey ? data[birthKey] : "");
  return name && birth ? name + "|" + birth : "";
}

// Guàrdia anti-duplicats: busca si des d'aquest dispositiu ja es va ENVIAR (source
// "saved") una inscripció del mateix jugador/a (nom + naixement) per a aquest
// formulari. Les entrades antigues sense .form no es consideren (no podem saber-ho).
function findLocalDuplicate(children) {
  let store;
  try { store = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch { return null; }
  const sent = (store.families || []).filter((f) => f && f.source === "saved" && f.form === activeFormId);
  if (!sent.length) return null;
  for (const ch of children) {
    const id = childIdentityKey(ch.data);
    if (!id) continue;
    for (const f of sent) {
      if ((f.children || []).some((c) => childIdentityKey(c.data) === id)) {
        return { name: pickName(ch.data), ts: f.ts };
      }
    }
  }
  return null;
}
function scheduleDraftSave() {
  if (PREVIEW_MODE || !CONFIG || els.form.hidden) return;
  if (draftSaveTimer) clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(saveDraftFromForm, 250);
}
// Coalesça progrés + preus en una sola actualització per frame: així escriure ràpid
// (o un checkbox que dispara input+change alhora) no recalcula tot el formulari N cops.
let uiUpdateScheduled = false;
function scheduleUiUpdate() {
  if (uiUpdateScheduled) return;
  uiUpdateScheduled = true;
  requestAnimationFrame(() => {
    uiUpdateScheduled = false;
    updateProgress();
    updateAllPrices();
  });
}
function saveDraftFromForm() {
  draftSaveTimer = null;
  if (!CONFIG || els.form.hidden) return;
  const { shared, children } = collect();
  const entry = buildLocalEntry(shared, children, currentCampusName(), "draft");
  if (!shouldKeepLocalEntry(entry)) { clearDraft(); return; }
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(entry)); } catch {}
}
function loadReturningDismissed() {
  try { return sessionStorage.getItem(RETURNING_DISMISSED_KEY) === "1"; }
  catch { return false; }
}
function dismissReturning(e) {
  e?.preventDefault?.();
  e?.stopPropagation?.();
  returningDismissed = true;
  try { sessionStorage.setItem(RETURNING_DISMISSED_KEY, "1"); } catch {}
  hideReturning();
}
function setReturningOpen(open) {
  if (!els.returning) return;
  els.returning.toggleAttribute("data-open", !!open);
  if (els.returningToggle) els.returningToggle.setAttribute("aria-expanded", open ? "true" : "false");
}
function toggleReturning() {
  setReturningOpen(!els.returning?.hasAttribute("data-open"));
}
function childDisplayName(child, idx) {
  return (child && child.data && (child.data.nom_jugador || pickName(child.data))) || `Jugador/a ${idx + 1}`;
}
function familyNames(entry) {
  return (entry.children || []).map((ch, idx) => childDisplayName(ch, idx)).filter(Boolean);
}
function familyLabel(entry) {
  const names = familyNames(entry);
  return names.join(" + ") || entry.email || "";
}
function shouldKeepLocalEntry(entry) {
  if (!entry) return false;
  if (entry.source === "draft" && !familyIdentityKey(entry)) return false;
  return !!familyLabel(entry);
}
function familyIdentityKey(entry) {
  const shared = (entry && entry.shared) || {};
  const nif = firstMatchingValue(shared, [/^nif$/i, /document/i, /dni/i]);
  if (nif) return `nif:${normalizeKey(nif)}`;

  const email = findEmail(shared) || entry.email;
  if (email) return `email:${normalizeKey(email)}`;

  const tutor = firstMatchingValue(shared, [/tutor/i, /pare/i, /mare/i, /padre/i, /madre/i]);
  const phone = firstMatchingValue(shared, [/telefon/i, /telefono/i, /mobil/i, /movil/i, /phone/i]);
  if (tutor || phone) return `contacte:${normalizeKey(tutor)}|${normalizeKey(phone)}`;

  return "";
}
function familyKey(entry) {
  return familyIdentityKey(entry) || familyLabel(entry).toLowerCase();
}
function firstMatchingValue(data, patterns) {
  if (!data) return "";
  for (const key of Object.keys(data)) {
    if (patterns.some((pattern) => pattern.test(key)) && String(data[key] || "").trim()) return String(data[key]).trim();
  }
  return "";
}
function normalizeKey(v) {
  return String(v || "").trim().toLowerCase().replace(/\s+/g, "");
}
function saveLocal(shared, children, campusName) {
  const entry = buildLocalEntry(shared, children, campusName, "saved");
  clearDraft();
  const store = loadLocal();
  const key = familyKey(entry);
  store.families = (store.families || []).filter((f) => familyKey(f) !== key);
  store.families.unshift(entry); store.families = store.families.slice(0, 8);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch {}
}
function maybeShowReturning() {
  if (PREVIEW_MODE) { hideReturning(); return; }
  if (returningDismissed) { hideReturning(); return; }
  const store = loadLocal();
  // Només mostrem inscripcions anteriors amb dades útils (nom o correu).
  const fams = mergeFamiliesByKey((store.families || []).filter((f) => familyLabel(f)));
  if (!fams.length) { recoverAvailable = false; hideReturning(); return; }
  recoverAvailable = true;

  // Mòbil amb wizard actiu: la recuperació viu a la barra de navegació, no al banner.
  // (Si no hi ha barra —p. ex. formulari d'un sol pas— caiem al banner.)
  const list = document.getElementById("wizard-recover-list");
  if (window.matchMedia("(pointer: coarse)").matches && list) {
    if (els.returning) { els.returning.hidden = true; els.returning.style.display = "none"; }
    renderRecoverChips(list, fams);
    renderWizardNav();   // decideix si es mostra la icona (pas 1, no descartat…)
    return;
  }

  // Escriptori: banner desplegable. Amb el rail actiu (PC ample) viu a la columna
  // dreta, sobre el resum; si no, fa de banner superior com sempre.
  els.returningText.textContent = "Recupera dades d'una inscripció anterior:";
  renderRecoverChips(els.returningActions, fams);
  setReturningOpen(false);
  els.returning.hidden = false;
  els.returning.style.display = "";
  renderPcSummary();   // recalcula l'alineació de la columna dreta
}

// Construeix els grups de família + chips de fill dins d'un contenidor donat.
function renderRecoverChips(container, fams) {
  container.innerHTML = "";
  fams.forEach((f) => {
    const group = document.createElement("div"); group.className = "returning-family";

    const groupLabel = fams.length > 1 ? familyLabel(f) : (f.email || "");
    if (groupLabel) {
      const titleEl = document.createElement("p"); titleEl.className = "returning-family__title";
      titleEl.textContent = groupLabel;
      group.appendChild(titleEl);
    }

    const actions = document.createElement("div"); actions.className = "returning-family__actions";
    if ((f.children || []).length > 1) {
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "chip chip--all";
      allBtn.textContent = `Tots dos fills`;
      if (f.children.length !== 2) allBtn.textContent = `Tots ${f.children.length} fills`;
      allBtn.addEventListener("click", () => {
        returningDismissed = true;
        prefillFamilySelection(f, f.children.map((_, idx) => idx));
        hideReturning();
      });
      actions.appendChild(allBtn);
    }

    (f.children || []).forEach((child, idx) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "chip chip--with-delete";
      const dispName = childDisplayName(child, idx);
      const avatar = document.createElement("span");
      avatar.className = "chip__avatar"; avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = (dispName.trim()[0] || "?").toUpperCase();
      const nameSpan = document.createElement("span"); nameSpan.textContent = dispName;
      const delSpan = document.createElement("span");
      delSpan.className = "chip__del";
      delSpan.setAttribute("aria-label", `Esborrar ${dispName} de la memòria`);
      delSpan.textContent = "×";
      delSpan.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeCachedChild(f, idx);
      });
      b.append(avatar, nameSpan, delSpan);
      b.addEventListener("click", () => {
        returningDismissed = true;
        prefillFamilySelection(f, [idx]);
        hideReturning();
      });
      actions.appendChild(b);
    });

    group.appendChild(actions);
    container.appendChild(group);
  });
}
function mergeFamiliesByKey(families) {
  const grouped = new Map();
  (families || []).forEach((entry) => {
    const key = familyKey(entry);
    if (!key) return;
    if (!grouped.has(key)) {
      grouped.set(key, { ...entry, children: [...(entry.children || [])] });
      return;
    }
    const current = grouped.get(key);
    const mergedChildren = [...(current.children || [])];
    (entry.children || []).forEach((child) => mergeChildIntoList(mergedChildren, child));
    if ((entry.ts || 0) > (current.ts || 0)) {
      current.shared = entry.shared || current.shared;
      current.email = entry.email || current.email;
      current.campusName = entry.campusName || current.campusName;
      current.ts = entry.ts;
      current.source = entry.source || current.source;
    }
    current.children = mergedChildren;
  });
  return [...grouped.values()].sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
function mergeChildIntoList(children, child) {
  const idx = children.findIndex((existing) => sameCachedChild(existing, child));
  if (idx === -1) {
    children.push(child);
    return;
  }
  children[idx] = mergeChildRecords(children[idx], child);
}
function sameCachedChild(a, b) {
  const aName = normalizeKey(a && a.data && (a.data.nom_jugador || pickName(a.data)));
  const bName = normalizeKey(b && b.data && (b.data.nom_jugador || pickName(b.data)));
  const aBirth = normalizeKey(findChildBirthdate(a && a.data));
  const bBirth = normalizeKey(findChildBirthdate(b && b.data));
  if (aName && bName && aName === bName) return !aBirth || !bBirth || aBirth === bBirth;
  return !!aBirth && aBirth === bBirth;
}
function mergeChildRecords(base, incoming) {
  const mergedData = { ...((base && base.data) || {}) };
  Object.keys((incoming && incoming.data) || {}).forEach((key) => {
    const next = incoming.data[key];
    if (next != null && String(next).trim() !== "") mergedData[key] = next;
  });
  return {
    data: mergedData,
    weeks: ((incoming && incoming.weeks) || (base && base.weeks) || []).slice(),
    weekLabels: ((incoming && incoming.weekLabels) || (base && base.weekLabels) || []).slice()
  };
}
function childCacheKey(child) {
  if (!child || !child.data) return "";
  const name = normalizeKey(child.data.nom_jugador || pickName(child.data));
  const birth = normalizeKey(findChildBirthdate(child.data));
  return `${name}|${birth}`;
}
function findChildBirthdate(data) {
  if (!data) return "";
  for (const key of Object.keys(data)) {
    if (/naix|nacim|birth/i.test(key) && String(data[key] || "").trim()) return String(data[key]).trim();
  }
  return "";
}
function hideReturning() {
  if (els.returning) {
    els.returning.hidden = true;
    els.returning.setAttribute("hidden", "");
    els.returning.style.display = "none";
  }
  // També amaga la icona de recuperació de la barra (mòbil) i tanca el seu popup.
  const recoverBtn = document.getElementById("wizard-recover");
  if (recoverBtn) recoverBtn.hidden = true;
  closeRecoverPopup();
  // Al PC, en amagar-se el "ja t'havíem vist" cal recalcular l'alineació del rail.
  renderPcSummary();
}

// ---- Popup de recuperació (barra del wizard, mòbil) ----
function openRecoverPopup() {
  const popup   = document.getElementById("wizard-recover-popup");
  const trigger = document.getElementById("wizard-recover");
  if (!popup) return;
  closeChildrenPopup();   // mai dos popups oberts alhora
  popup.hidden = false;
  trigger && trigger.classList.add("is-open");
  document.addEventListener("pointerdown", onOutsideRecoverClick);  // pointerdown: fiable amb el toc a iOS
}
function closeRecoverPopup() {
  document.removeEventListener("pointerdown", onOutsideRecoverClick);  // sempre, encara que el popup ja no existeixi
  const popup   = document.getElementById("wizard-recover-popup");
  const trigger = document.getElementById("wizard-recover");
  if (!popup || popup.hidden) return;
  popup.hidden = true;
  trigger && trigger.classList.remove("is-open");
}
function onOutsideRecoverClick(e) {
  const popup   = document.getElementById("wizard-recover-popup");
  const trigger = document.getElementById("wizard-recover");
  if (popup && trigger && !popup.contains(e.target) && !trigger.contains(e.target)) {
    closeRecoverPopup();
  }
}
function toggleRecoverPopup() {
  const popup = document.getElementById("wizard-recover-popup");
  if (!popup || popup.hidden) openRecoverPopup();
  else closeRecoverPopup();
}
function removeCachedChild(entry, childIdx) {
  const key = familyKey(entry);
  const child = entry && entry.children && entry.children[childIdx];
  if (!key || !child) return;
  const rawStore = readRawStore();
  const matching = (rawStore.families || []).filter((f) => familyKey(f) === key);
  if (!matching.length) return;

  const merged = mergeFamiliesByKey(matching)[0];
  if (!merged) return;
  merged.children = (merged.children || []).filter((_, idx) => idx !== childIdx);

  rawStore.families = (rawStore.families || []).filter((f) => familyKey(f) !== key);
  if (merged.children.length) {
    merged.ts = Date.now();
    rawStore.families.unshift(merged);
  }
  rawStore.families = rawStore.families.slice(0, 8);
  writeRawStore(rawStore);

  const draft = loadDraft();
  if (draft && familyKey(draft) === key) {
    draft.children = (draft.children || []).filter((candidate) => !sameCachedChild(candidate, child));
    if (draft.children.length && shouldKeepLocalEntry(draft)) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch {}
    } else {
      clearDraft();
    }
  }
  maybeShowReturning();
}
function readRawStore() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { families: [] }; }
  catch { return { families: [] }; }
}
function writeRawStore(store) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store || { families: [] })); } catch {}
}
// Omple els controls (no-fitxer) d'una arrel amb les dades d'un objecte.
function fillControlsIn(root, data, skipScoped) {
  root.querySelectorAll("[data-field]").forEach((c) => {
    if (skipScoped && c.dataset.scope != null && c.dataset.scope !== "") return;
    const id = c.dataset.field;
    if (c.dataset.type === "file" || !data || !(id in data)) return;
    const val = data[id];
    if (c.dataset.type === "checkbox") { const set = new Set(String(val).split(",").map((x) => x.trim())); root.querySelectorAll(`input[name="${c.dataset.name}"]`).forEach((i) => (i.checked = set.has(i.value))); }
    else if (c.dataset.type === "radio") { root.querySelectorAll(`input[name="${c.dataset.name}"]`).forEach((i) => { i.checked = i.value === val; i.closest(".choice")?.classList.toggle("is-on", i.checked); }); }
    else c.value = val;
  });
}
function prefillFamilySelection(entry, selectedIdxs) {
  const selected = (selectedIdxs || [])
    .map((idx) => entry.children && entry.children[idx])
    .filter(Boolean);
  if (!selected.length) return;

  // Recrea tants blocs de fill com s'hagin seleccionat.
  childCount = Math.max(1, selected.length);
  renderForm();
  fillControlsIn(els.sections, entry.shared, true); // camps compartits
  syncEmailConfirmIn(els.sections);
  const blocks = [...document.querySelectorAll(".child-block")];
  selected.forEach((ch, i) => {
    const block = blocks[i]; if (!block) return;
    fillControlsIn(block, ch.data, false);
    syncEmailConfirmIn(block);
    // NO restaurem les setmanes triades altres vegades: cada formulari/campus té les
    // seves pròpies setmanes i dates, i deixar-les marcades porta a confusions (marcar
    // setmanes que no es volen). L'usuari les ha de triar sempre de nou.
    // El nom ja el tenim: llancem ja la comprovació de la targeta sanitària (en lloc
    // d'esperar a "Següent"/"Enviar"), així la consulta al servidor va per davant
    // mentre l'usuari continua omplint la resta del formulari.
    if (typeof block._checkHealthCard === "function") block._checkHealthCard();
  });
  updateAllPrices();
  updateProgress();
  // La nav del wizard s'havia pintat buida dins de renderForm(), abans d'omplir les
  // dades: la refresquem perquè mostri el preu i l'indicador de fills restaurats.
  if (wizardSteps.length) renderWizardNav();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---- Signatura ----
// Un pad de dibuix (canvas) al final del formulari. Valida la inscripció: en enviar,
// el traç es converteix a PNG i viatja com un fitxer compartit més (payload.signature),
// que el servidor desa a Drive i enllaça a la columna "Signatura" del full.
const signature = { canvas: null, ctx: null, pad: null, drawing: false, hasInk: false, last: null };

function initSignature() {
  const canvas = document.getElementById("signature-canvas");
  const pad = document.getElementById("signature-pad");
  if (!canvas || !pad) return;
  signature.canvas = canvas;
  signature.ctx = canvas.getContext("2d");
  signature.pad = pad;
  const clearBtn = document.getElementById("signature-clear");

  // Ajusta el canvas a la mida CSS real i a la densitat de píxels (traç net a mòbil).
  // En canviar de mida (rotar el mòbil), preserva el que ja s'hagi dibuixat.
  const resize = () => {
    const rect = pad.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const prev = signature.hasInk ? canvas.toDataURL() : null;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    canvas.style.width = rect.width + "px";
    canvas.style.height = rect.height + "px";
    const ctx = signature.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round";
    // Tinta fosca fixa (no del tema): la imatge PNG té fons transparent i s'ha de
    // veure sempre sobre blanc (Drive, correu, comprovant imprès).
    ctx.strokeStyle = "#0E2A63";
    if (prev) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height); img.src = prev; }
  };
  signature._resize = resize;

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const start = (e) => {
    e.preventDefault();
    signature.drawing = true;
    signature.last = pos(e);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const move = (e) => {
    if (!signature.drawing) return;
    e.preventDefault();
    const p = pos(e), ctx = signature.ctx;
    ctx.beginPath(); ctx.moveTo(signature.last.x, signature.last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    signature.last = p;
    if (!signature.hasInk) {
      signature.hasInk = true;
      pad.classList.add("has-ink");
      document.getElementById("signature-field")?.classList.remove("signature--invalid");
      if (clearBtn) clearBtn.hidden = false;
      scheduleDraftSave();
    }
  };
  const end = () => { signature.drawing = false; signature.last = null; };

  canvas.addEventListener("pointerdown", start);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  // El "long-press" al mòbil dispara menú contextual / lupa / selecció: ho bloquegem
  // al pad perquè signar sigui net (touchmove passiu:false evita també el scroll).
  pad.addEventListener("contextmenu", (e) => e.preventDefault());
  pad.addEventListener("selectstart", (e) => e.preventDefault());
  pad.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  clearBtn?.addEventListener("click", clearSignature);
  window.addEventListener("resize", resize);
  // Mida inicial (i re-mida quan el formulari passa de hidden a visible).
  resize();
}

function clearSignature() {
  const { ctx, canvas, pad } = signature;
  if (!ctx || !canvas) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  signature.hasInk = false;
  pad?.classList.remove("has-ink");
  const clearBtn = document.getElementById("signature-clear");
  if (clearBtn) clearBtn.hidden = true;
}

// PNG del traç (dataURL) o "" si encara no s'ha signat.
function signatureDataUrl() {
  return signature.hasInk && signature.canvas ? signature.canvas.toDataURL("image/png") : "";
}

// ---- Helpers ----
function readFileBase64(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(new Error("read")); r.readAsDataURL(file); });
}
// Objecte de fitxer tal qual (sense comprimir): per a PDFs i imatges petites.
function readFileObj(file) {
  return readFileBase64(file).then((dataBase64) => ({ name: file.name, mimeType: file.type, dataBase64, size: file.size }));
}
// Reescala/comprimeix imatges abans d'enviar: una foto de mòbil (uns quants MB)
// passa a centenars de KB mantenint-se ben llegible. Així el payload és molt més
// petit i l'enviament (i el processat al servidor) és molt més ràpid.
const IMAGE_MAX_DIM = 1600;   // px del costat llarg
const IMAGE_QUALITY = 0.82;   // qualitat JPEG
function processFileForUpload(file) {
  const t = file.type || "";
  // Només imatges rasteritzables; GIF (pot ser animat) i no-imatges es deixen igual.
  if (!t.startsWith("image/") || t === "image/gif") return readFileObj(file);
  return compressImage(file).catch(() => readFileObj(file)); // si el navegador no la pot descodificar (p.ex. HEIC), s'envia original
}
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, IMAGE_MAX_DIM / Math.max(img.width, img.height));
      // Ja és petita i lleugera: no cal recomprimir.
      if (scale === 1 && file.size <= 600 * 1024) return readFileObj(file).then(resolve, reject);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataBase64 = canvas.toDataURL("image/jpeg", IMAGE_QUALITY).split(",")[1];
      const size = Math.round(dataBase64.length * 0.75);
      // Si comprimir no ha reduït (imatge ja òptima), conserva l'original.
      if (size >= file.size) return readFileObj(file).then(resolve, reject);
      resolve({
        name: file.name.replace(/\.(png|webp|heic|heif|bmp|tiff?)$/i, ".jpg"),
        mimeType: "image/jpeg", dataBase64, size
      });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("img")); };
    img.src = url;
  });
}

// ---- Pujada en segon pla (staging) ----
// En adjuntar una foto, la pugem ja al servidor (carpeta temporal) mentre l'usuari
// acaba el formulari. En enviar, només passem la referència → enviament instantani.
// Si no s'acaba enviant (treure foto / abandonar) s'esborra; i el servidor té TTL.
let submissionDone = false;
function uploadStagedFile(stored, onChange) {
  if (!SCRIPT_URL || !stored || !stored.dataBase64) return; // sense servidor → es queda local (s'enviarà inline)
  stored.status = "uploading";
  if (onChange) onChange();
  const xhr = new XMLHttpRequest();
  stored._xhr = xhr;
  stored._promise = new Promise((resolve) => {
    xhr.open("POST", SCRIPT_URL, true);
    xhr.setRequestHeader("Content-Type", "text/plain;charset=utf-8");
    xhr.onload = () => {
      stored._xhr = null;
      let out = null; try { out = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status >= 200 && xhr.status < 300 && out && out.ok && out.fileId) {
        stored.ref = out.fileId; stored.status = "done";
      } else {
        stored.status = "error"; // fallback: s'enviarà inline (base64)
      }
      if (onChange) onChange();
      resolve();
    };
    xhr.onerror = () => { stored._xhr = null; stored.status = "error"; if (onChange) onChange(); resolve(); };
    xhr.onabort = () => { stored._xhr = null; resolve(); };
    xhr.send(JSON.stringify({ action: "upload", form: activeFormId, name: stored.name, mimeType: stored.mimeType, dataBase64: stored.dataBase64 }));
  });
}
function removeStagedFile(stored) {
  if (!stored) return;
  if (stored._xhr) { try { stored._xhr.abort(); } catch (e) {} stored._xhr = null; }
  if (stored.status === "done" && stored.ref) deleteStagedRef(stored.ref);
}
function deleteStagedRef(ref, beacon) {
  if (!SCRIPT_URL || !ref) return;
  const body = JSON.stringify({ action: "delete", form: activeFormId, fileId: ref });
  if (beacon && navigator.sendBeacon) {
    try { navigator.sendBeacon(SCRIPT_URL, new Blob([body], { type: "text/plain;charset=utf-8" })); return; } catch (e) {}
  }
  try { fetch(SCRIPT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body, keepalive: true }); } catch (e) {}
}
// Si s'abandona la pàgina sense enviar, esborra les fotos ja pujades (best-effort).
function cleanupStagedOnUnload() {
  if (submissionDone) return;
  Object.keys(fileStore).forEach((k) => (fileStore[k] || []).forEach((fl) => {
    if (fl && fl.status === "done" && fl.ref) deleteStagedRef(fl.ref, true);
  }));
}
// e.persisted = la pàgina va a bfcache (es pot restaurar) → no esborrem; només
// en tancar o navegar de debò (quan ja no es podrà recuperar el formulari).
window.addEventListener("pagehide", (e) => { if (!e.persisted) cleanupStagedOnUnload(); });
function fmtSize(b) { return b < 1024 * 1024 ? Math.round(b / 1024) + " KB" : (b / 1024 / 1024).toFixed(1) + " MB"; }
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }
function opt(v, t) { const o = document.createElement("option"); o.value = v; o.textContent = t; return o; }
function escapeHtml(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function findEmail(data) { if (data.email) return data.email; for (const k in data) if (/email|correu|correo/i.test(k) && /@/.test(data[k])) return data[k]; return ""; }
function pickName(data) {
  const keys = Object.keys(data);
  const nameKey = keys.find((k) => /nom|nombre/i.test(k) && !/tutor|pare|mare|padre|madre/i.test(k));
  const surKey = keys.find((k) => /cognom|apellido/i.test(k));
  return [data[nameKey], data[surKey]].filter(Boolean).join(" ").trim();
}

// ============================================================
// Punts 1–6: progrés · preus en temps real · confetti
// ============================================================

// ---- 1. Indicador de progrés ----
function updateProgress() {
  const progressEl = document.getElementById("form-progress");
  const bar = document.getElementById("form-progress-bar");
  const label = document.getElementById("form-progress-label");
  if (!progressEl || !bar || !label || els.form.hidden) return;

  // La línia inferior només es mostra quan la barra queda enganxada sota el topbar.
  // rootMargin top = -alçada del topbar; quan està fixada, l'IntersectionRatio baixa de 1.
  if (!progressEl.dataset.stickyWatch) {
    progressEl.dataset.stickyWatch = "1";
    new IntersectionObserver(
      ([e]) => progressEl.classList.toggle("is-stuck", e.intersectionRatio < 1),
      { threshold: [1], rootMargin: "-67px 0px 0px 0px" }
    ).observe(progressEl);
  }

  let total = 0, filled = 0;

  els.sections.querySelectorAll(".field[data-required='1']").forEach((wrap) => {
    const c = wrap.querySelector("[data-field]");
    if (!c) return;
    total++;
    if (c.dataset.type === "file") {
      const key = (c.dataset.scope != null && c.dataset.scope !== "")
        ? `c${c.dataset.scope}__${c.dataset.field}` : c.dataset.field;
      if (fileStore[key] && fileStore[key].length) filled++;
    } else if (c.dataset.type === "checkbox" || c.dataset.type === "radio") {
      if (wrap.querySelector("input:checked")) filled++;
    } else {
      if (c.value.trim()) filled++;
    }
  });

  const consentEl = document.getElementById("consent");
  total++;
  if (consentEl && consentEl.checked) filled++;

  if (CONFIG && CONFIG.settings && CONFIG.settings.semanas_obligatorias && weeksForCampus().length) {
    els.sections.querySelectorAll("[data-weeks]").forEach((wrap) => {
      total++;
      if (wrap.querySelector('input[type="checkbox"]:checked')) filled++;
    });
  }

  const pct = total > 0 ? Math.round((filled / total) * 100) : 0;
  progressEl.hidden = filled === 0;
  bar.style.width = pct + "%";
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuenow", String(pct));
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", "100");

  if (pct === 100) {
    progressEl.classList.add("is-complete");
    label.textContent = "Tot completat!";
  } else {
    progressEl.classList.remove("is-complete");
    label.textContent = `${filled} de ${total} camps completats`;
  }
  // El botó d'enviar NO es bloqueja: així clicar sempre dona resposta. onSubmit valida,
  // marca els camps que falten i salta al pas del wizard corresponent.
  updateAddChildState();
}

// ---- 2. Preus en temps real ----

// Retorna { general1, general2, rdb1, rdb2 } per a una setmana concreta llegint p1/p2/p1_rdb/p2_rdb.
function getWeekPrices(weekId) {
  const w = (CONFIG.weeks || []).find((wk) => wk.id === weekId);
  if (!w || w.p1 == null) return null;
  return { general1: w.p1, general2: w.p2 != null ? w.p2 : w.p1, rdb1: w.p1_rdb != null ? w.p1_rdb : w.p1, rdb2: w.p2_rdb != null ? w.p2_rdb : (w.p2 != null ? w.p2 : w.p1) };
}

function hasPriceConfig() {
  return (CONFIG.weeks || []).some((w) => w.p1 != null);
}

function isChildRDB(childIdx) {
  const block = document.querySelector(`.child-block[data-child="${childIdx}"]`);
  if (!block) return false;
  const cb = block.querySelector("[data-is-rdb]");
  return cb ? cb.checked : false;
}

function isChildFamiliaNombrosa(childIdx) {
  const block = document.querySelector(`.child-block[data-child="${childIdx}"]`);
  if (!block) return false;
  const cb = block.querySelector("[data-is-fn]");
  return cb ? cb.checked : false;
}

// Preu d'una setmana concreta per a un fill concret
// Regles: fill 0 + setmana 0 = preu base; tot la resta = preu reduït
// Família nombrosa: sempre preu reduït (general2), fins i tot la primera setmana
// RDB: escala pròpia (rdb1/rdb2), independent de família nombrosa
function calcWeekPrice(childIdx, weekIdx, isRDB, isFN, prices) {
  const isFirst = childIdx === 0 && weekIdx === 0;
  if (isRDB) {
    return isFirst ? prices.rdb1 : prices.rdb2;
  } else if (isFN) {
    return prices.general2;
  } else {
    return isFirst ? prices.general1 : prices.general2;
  }
}

// Checkbox "Membre de família nombrosa"
// Títol per al grup de descomptes/preus especials (les dues caselles)
function discountsHeadingEl() {
  const wrap = document.createElement("div");
  wrap.className = "field rdb-heading";
  const lab = document.createElement("p");
  lab.className = "field__label";
  lab.textContent = "Descomptes i preus especials";
  const help = document.createElement("p");
  help.className = "field__help";
  help.textContent = "Marca les opcions que us corresponguin per aplicar la tarifa reduïda.";
  wrap.append(lab, help);
  return wrap;
}
function familiaNombrosaCheckboxEl(i) {
  const wrap = document.createElement("div");
  wrap.className = "field rdb-field";
  wrap.dataset.field = "familia_nombrosa"; wrap.dataset.type = "checkbox";
  wrap.dataset.name = `c${i}__familia_nombrosa`; wrap.dataset.scope = String(i);
  const label = document.createElement("label");
  label.className = "rdb-toggle";
  const input = document.createElement("input");
  input.type = "checkbox"; input.id = `fn_c${i}`;
  input.name = `c${i}__familia_nombrosa`; input.value = "Sí"; input.dataset.isFn = "1";
  const box = document.createElement("span");
  box.className = "rdb-toggle__box"; box.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "rdb-toggle__text";
  text.innerHTML = "Membre de <strong>família nombrosa</strong>";
  const badge = document.createElement("span");
  badge.className = "rdb-toggle__badge"; badge.textContent = "Preu especial";
  label.append(input, box, text, badge);
  wrap.appendChild(label);
  return wrap;
}

// Checkbox "Jugador/a del C.P. Riudebitlles" per a cada fill
function rdbCheckboxEl(i) {
  const wrap = document.createElement("div");
  wrap.className = "field rdb-field";
  wrap.dataset.field = "is_rdb"; wrap.dataset.type = "checkbox";
  wrap.dataset.name = `c${i}__is_rdb`; wrap.dataset.scope = String(i);
  const label = document.createElement("label");
  label.className = "rdb-toggle";
  const input = document.createElement("input");
  input.type = "checkbox"; input.id = `rdb_c${i}`;
  input.name = `c${i}__is_rdb`; input.value = "Sí"; input.dataset.isRdb = "1";
  const box = document.createElement("span");
  box.className = "rdb-toggle__box"; box.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "rdb-toggle__text";
  text.innerHTML = "Jugador/a del <strong>C.P. Riudebitlles</strong>";
  const badge = document.createElement("span");
  badge.className = "rdb-toggle__badge"; badge.textContent = "Preu especial";
  label.append(input, box, text, badge);
  wrap.appendChild(label);
  return wrap;
}

// Actualitza el display de preu per a un fill concret
function updateChildPriceDisplay(childIdx) {
  const block = document.querySelector(`.child-block[data-child="${childIdx}"]`);
  const display = block && block.querySelector(".child-price");
  if (!display) return;
  if (!hasPriceConfig()) { display.hidden = true; return; }

  const isRDB = isChildRDB(childIdx);
  const isFN = isChildFamiliaNombrosa(childIdx);
  const selectedWeeks = [...block.querySelectorAll(".weeks input[type='checkbox']:checked")];

  if (!selectedWeeks.length) { display.hidden = true; return; }

  const breakdown = selectedWeeks.map((inp, weekIdx) => calcWeekPrice(childIdx, weekIdx, isRDB, isFN, getWeekPrices(inp.value)));

  const total = breakdown.reduce((s, p) => s + p, 0);
  display.hidden = false;
  display.querySelector(".child-price__amount").textContent = `${total} €`;
  display.querySelector(".child-price__breakdown").textContent =
    breakdown.length > 1 ? `(${breakdown.map((p) => p + " €").join(" + ")})` : "";
}

// Preu orientatiu a cada targeta de setmana. La tarifa d'una setmana depèn de la
// posició dins de la selecció (1a setmana = preu base, la resta = reduït), així que
// per a les no marcades mostrem el que costaria AFEGIR-LA a la selecció actual, i
// per a les marcades el preu real que ja tenen al desglossament. S'actualitza en
// cada canvi (setmanes, RDB, família nombrosa) via updateAllPrices.
function updateWeekCardPrices(childIdx) {
  const block = document.querySelector(`.child-block[data-child="${childIdx}"]`);
  if (!block) return;
  const cards = [...block.querySelectorAll(".weeks .week")];
  if (!cards.length) return;
  const priced = hasPriceConfig();
  const isRDB = isChildRDB(childIdx);
  const isFN = isChildFamiliaNombrosa(childIdx);
  cards.forEach((lab) => {
    const el = lab.querySelector(".week__price");
    const input = lab.querySelector("input");
    if (!el || !input) return;
    const prices = priced ? getWeekPrices(input.value) : null;
    if (!prices || lab.classList.contains("is-full")) { el.hidden = true; return; }
    // Selecció hipotètica: les marcades + aquesta, en ordre del DOM (com collect()).
    const hyp = cards
      .filter((l) => l === lab || (l.querySelector("input") && l.querySelector("input").checked))
      .map((l) => l.querySelector("input").value);
    const weekIdx = hyp.indexOf(input.value);
    el.hidden = false;
    el.textContent = `${calcWeekPrice(childIdx, weekIdx, isRDB, isFN, prices)} €`;
  });
}

// Calcula el resum de preus de tots els fills una sola vegada (reutilitzat per la
// targeta del final, el resum de la barra del wizard i el popup de fills).
// Retorna null si no hi ha configuració de preus. `children` inclou tots els blocs
// (amb el seu total individual), `priced` només els que tenen setmanes triades.
function computePriceSummary() {
  if (!hasPriceConfig()) return null;

  const weekConfig = {};
  (CONFIG.weeks || []).forEach((w) => { weekConfig[w.id] = w; });

  const blocks = [...document.querySelectorAll(".child-block")];
  const children = blocks.map((block, childIdx) => {
    const isRDB = isChildRDB(childIdx);
    const isFN = isChildFamiliaNombrosa(childIdx);
    const selectedWeeks = [...block.querySelectorAll(".weeks input[type='checkbox']:checked")];
    const weekBreakdown = selectedWeeks.map((inp, weekIdx) => {
      const wk = weekConfig[inp.value];
      const label = wk ? (wk.fechas ? `${wk.etiqueta} · ${wk.fechas}` : wk.etiqueta) : inp.value;
      return { label, price: calcWeekPrice(childIdx, weekIdx, isRDB, isFN, getWeekPrices(inp.value)) };
    });
    const total = weekBreakdown.reduce((s, w) => s + w.price, 0);
    const titleEl = block.querySelector(".child-block__title");
    const blockTitle = (titleEl && titleEl.textContent.trim()) || `Jugador/a ${childIdx + 1}`;
    const firstTextInput = block.querySelector('input[type="text"]');
    const childName = firstTextInput ? firstTextInput.value.trim() : "";
    const name = childName ? `${blockTitle} · ${childName}` : blockTitle;
    return { name, isRDB, isFN, weekBreakdown, total, childIdx };
  });

  const priced = children.filter((c) => c.weekBreakdown.length > 0);
  const grandTotal = priced.reduce((s, c) => s + c.total, 0);
  return { children, priced, grandTotal, hasMulti: priced.length > 1 };
}

// Actualitza la targeta de resum total de preus
function updateTotalPriceCard() {
  const card = document.getElementById("price-total-card");
  if (!card) return;
  const summary = computePriceSummary();
  if (!summary || !summary.priced.length) { if (card._lastHtml !== "") { card.innerHTML = ""; card._lastHtml = ""; } return; }

  const children = summary.priced;
  const grandTotal = summary.grandTotal;
  const hasMulti = summary.hasMulti;

  const childrenHtml = children.map((c) => {
    const weeksHtml = c.weekBreakdown.map((w) => `
      <div class="price-total__week-row">
        <span class="price-total__week-label">${escapeHtml(w.label)}</span>
        <span class="price-total__week-price">${w.price} €</span>
      </div>`).join("");
    const tags = [];
    if (c.isRDB) tags.push("C.P. Riudebitlles");
    if (c.isFN) tags.push("Família nombrosa");
    if (c.childIdx > 0) tags.push("Germà/na");
    const tagsHtml = tags.length
      ? `<div class="price-total__tags">${tags.map((t) => `<span class="price-total__tag">${escapeHtml(t)}</span>`).join("")}</div>`
      : "";
    return `
      <div class="price-total__child">
        <div class="price-total__child-hd">
          <span class="price-total__name">${escapeHtml(c.name)}</span>
          <span class="price-total__amount">${c.total} €</span>
        </div>
        ${weeksHtml}
        ${tagsHtml}
      </div>`;
  }).join("");

  const grandHtml = hasMulti ? `
    <div class="price-total__row price-total__row--grand">
      <span class="price-total__name">Total</span>
      <span class="price-total__amount">${grandTotal} €</span>
    </div>` : "";

  const html = `<div class="price-total-card">
    <div class="price-total__header">
      <span class="price-total__icon" aria-hidden="true">€</span>
      <span class="price-total__title">Preu final</span>
    </div>
    ${childrenHtml}${grandHtml}
  </div>`;
  // Evita reparsejar el DOM si el resultat és idèntic (p. ex. en escriure camps que no afecten el preu)
  if (card._lastHtml !== html) {
    // Captura els imports actuals per animar-los cap als nous (comptador premium)
    const prevAmounts = [...card.querySelectorAll(".price-total__amount")]
      .map((el) => parseInt(el.textContent, 10) || 0);
    card.innerHTML = html; card._lastHtml = html;
    const newEls = [...card.querySelectorAll(".price-total__amount")];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Només animem si l'estructura no ha canviat (mateix nombre de files): així evitem salts en afegir/treure fills
    if (!reduce && prevAmounts.length === newEls.length) {
      newEls.forEach((el, i) => {
        const to = parseInt(el.textContent, 10) || 0;
        if (prevAmounts[i] !== to) animateCount(el, prevAmounts[i], to);
      });
    }
  }
}

// Compta suaument un import (€) d'un valor a un altre.
function animateCount(el, from, to) {
  const dur = 440, t0 = performance.now();
  const step = (t) => {
    if (!el.isConnected) return;            // s'ha re-renderitzat: aturem
    const p = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);   // ease-out
    el.textContent = `${Math.round(from + (to - from) * eased)} €`;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function updateAllPrices() {
  const blocks = [...document.querySelectorAll(".child-block")];
  blocks.forEach((_, idx) => { updateChildPriceDisplay(idx); updateWeekCardPrices(idx); });
  updateTotalPriceCard();
  renderPcSummary();
}

// ---- Resum lateral d'inscripció (només PC ample, sense wizard) ----
// Equivalent al popup de fills del wizard mòbil: nens apuntats + import detallat,
// però com a panell enganxat (sticky) al costat del formulari.
let _pcSummaryMqlBound = false;
function isPcSummaryLayout() {
  return window.matchMedia("(pointer: fine) and (min-width: 1080px)").matches
    && els.form && !els.form.hidden;
}
// Contenidor de la columna dreta al PC: hi van el "ja t'havíem vist" (a dalt) i el
// rail de resum (sota), com un sol element de la graella → evita repartir l'alçada
// del formulari entre files (que abans empenyia el rail molt avall).
function ensurePcAside() {
  let aside = document.getElementById("pc-aside");
  if (aside) return aside;
  aside = document.createElement("div");
  aside.id = "pc-aside"; aside.className = "pc-aside";
  // El col·loquem on és el "ja t'havíem vist" i l'hi fiquem a dins, perquè al mòbil
  // (sense graella) el banner segueixi sortint a dalt, com sempre.
  if (els.returning && els.returning.parentElement) {
    els.returning.parentElement.insertBefore(aside, els.returning);
    aside.appendChild(els.returning);
  } else if (els.form && els.form.parentElement) {
    els.form.parentElement.insertBefore(aside, els.form);
  }
  return aside;
}
function ensurePcSummaryEl() {
  let el = document.getElementById("pc-summary");
  if (el) return el;
  const aside = ensurePcAside();
  if (!aside) return null;
  el = document.createElement("aside");
  el.id = "pc-summary";
  el.className = "pc-summary";
  el.setAttribute("aria-label", "Resum de la inscripció");
  // Clicar una fila porta al nen corresponent (com al popup del mòbil).
  el.addEventListener("click", (e) => {
    const item = e.target.closest(".pcsum__item");
    if (!item) return;
    const idx = [...el.querySelectorAll(".pcsum__item")].indexOf(item);
    const block = document.querySelectorAll(".child-block")[idx];
    if (block) { expandChild(block); block.scrollIntoView({ behavior: "smooth", block: "start" }); }
  });
  aside.appendChild(el);
  return el;
}
function renderPcSummary() {
  if (!_pcSummaryMqlBound) {
    _pcSummaryMqlBound = true;
    try { window.matchMedia("(pointer: fine) and (min-width: 1080px)").addEventListener("change", renderPcSummary); } catch (e) {}
  }
  const show = isPcSummaryLayout();
  document.body.classList.toggle("pc-summary-on", show);
  const aside = document.getElementById("pc-aside");
  if (!show) {
    // Fora del mode PC: neteja el marge superior que haguéssim aplicat (p.ex. en
    // reduir la finestra), perquè no afecti el layout mòbil.
    if (aside) aside.style.marginTop = "";
    return;
  }
  const el = ensurePcSummaryEl();
  if (!el) return;

  // Alinea el top de la columna dreta amb la primera targeta de secció (no amb la
  // barra de progrés, que viu al capdamunt del formulari i té alçada variable).
  // Mesurem respecte del #form (no sticky) → independent de l'scroll.
  const firstSection = els.form.querySelector(".section");
  const asideEl = document.getElementById("pc-aside");
  if (firstSection && asideEl) {
    const delta = Math.max(0, Math.round(firstSection.getBoundingClientRect().top - els.form.getBoundingClientRect().top));
    asideEl.style.marginTop = delta + "px";
  }

  const summary   = computePriceSummary();
  const dataByIdx = {};
  if (summary) summary.children.forEach((c) => { dataByIdx[c.childIdx] = c; });
  const blocks     = [...document.querySelectorAll(".child-block")];
  const nFilled    = blocks.filter(getChildName).length;
  const grandTotal = summary ? summary.grandTotal : 0;

  const PEOPLE =
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">` +
    `<path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>`;

  const itemsHtml = blocks.map((block, idx) => {
    const name    = getChildName(block);
    const label   = name || `Jugador/a ${idx + 1}`;
    const filled  = !!name;
    const data    = dataByIdx[idx] || { total: 0, weekBreakdown: [] };
    const amount  = data.total || 0;
    const weeksHtml = data.weekBreakdown.map((w) =>
      `<div class="pcsum__week"><span class="pcsum__week-label">${escapeHtml(w.label)}</span>` +
      `<span class="pcsum__week-price">${w.price} €</span></div>`
    ).join("");
    return `<div class="pcsum__item${filled ? "" : " is-incomplete"}">` +
        `<div class="pcsum__row">` +
          `<span class="pcsum__avatar">${escapeHtml(label.charAt(0).toUpperCase())}</span>` +
          `<span class="pcsum__name">${escapeHtml(label)}</span>` +
          (!filled ? `<span class="pcsum__badge">Incomplet</span>` : "") +
          (amount > 0 ? `<span class="pcsum__amount">${amount} €</span>` : "") +
        `</div>` +
        (weeksHtml ? `<div class="pcsum__weeks">${weeksHtml}</div>` : "") +
      `</div>`;
  }).join("");

  const footHtml = grandTotal > 0
    ? `<div class="pcsum__total"><span class="pcsum__total-label">Total</span>` +
      `<span class="pcsum__amount pcsum__total-amount">${grandTotal} €</span></div>`
    : `<p class="pcsum__hint">Tria les setmanes per veure l'import.</p>`;

  const html =
    `<div class="pcsum__head">` +
      `<span class="pcsum__head-icon" aria-hidden="true">${PEOPLE}</span>` +
      `<span class="pcsum__head-title">La teva inscripció</span>` +
      `<span class="pcsum__count">${nFilled || blocks.length}</span>` +
    `</div>` +
    `<div class="pcsum__body">${itemsHtml}</div>` +
    footHtml;

  if (el._lastHtml === html) return;
  // Anima els imports cap als nous valors (comptador premium), com a la targeta de preus.
  const prev = [...el.querySelectorAll(".pcsum__amount")].map((e) => parseInt(e.textContent, 10) || 0);
  el.innerHTML = html; el._lastHtml = html;
  const next = [...el.querySelectorAll(".pcsum__amount")];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && prev.length === next.length) {
    next.forEach((e, i) => {
      const to = parseInt(e.textContent, 10) || 0;
      if (prev[i] !== to) animateCount(e, prev[i], to);
    });
  }
}

// ---- 3. Confetti (punt 3) ----
function launchConfetti() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const COLORS = ["#1F5AE0", "#22c55e", "#FFD600", "#FF6B6B", "#A855F7", "#0EA5E9"];
  const container = document.createElement("div");
  container.className = "confetti-container";
  document.body.appendChild(container);
  for (let i = 0; i < 56; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    const isRect = Math.random() > 0.4;
    piece.style.cssText = [
      `left:${(Math.random() * 100).toFixed(1)}%`,
      `background:${COLORS[Math.floor(Math.random() * COLORS.length)]}`,
      `animation-delay:${(Math.random() * 0.9).toFixed(2)}s`,
      `animation-duration:${(1.4 + Math.random() * 1.4).toFixed(2)}s`,
      `width:${((isRect ? 8 : 7) + Math.random() * 5).toFixed(1)}px`,
      `height:${((isRect ? 4 : 7) + Math.random() * 4).toFixed(1)}px`,
      `border-radius:${isRect ? "2px" : "50%"}`
    ].join(";");
    container.appendChild(piece);
  }
  setTimeout(() => { if (container.parentNode) container.remove(); }, 4000);
}
