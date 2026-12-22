/* Lectura, plantilla i validació dels campus (cada campus és un formulari complet). */
import { TIPUS, AMB_OPCIONS, BLOCS, BASIQUES } from "../public/comu.js";

export class ErrorApi extends Error {
  constructor(codi, missatge, extra) { super(missatge); this.codi = codi; this.extra = extra; }
}

export const ESTACIONS = ["estiu", "tardor", "hivern", "primavera"];
export const AJUSTOS_BASE = {
  nom: "Campus Hoquei Riudebitlles",
  lema: "El plaer de jugar!",
  email_contacte: "",
  nom_club: "C.P. Riudebitlles",
  grups: [
    { color: "blau", min: 4, max: 6 }, { color: "vermell", min: 7, max: 9 },
    { color: "taronja", min: 10, max: 11 }, { color: "verd", min: 12, max: 14 }
  ]
};
// Textos d'un campus: [clau, llargada màxima]
const TEXTOS = {
  etiqueta: 80, titol: 120, intro: 600, dates: 80, horari: 80, edats: 80, lloc: 120,
  setmanes_titol: 80, setmanes_nota: 600, boto: 40, consentiment: 1500, exit: 600,
  whatsapp: 300, correu_assumpte: 150, correu_intro: 1000, recordatori_intro: 1000, rebut_intro: 1000, tancat: 400
};

export async function llegeixAjustos(env) {
  const r = await env.DB.prepare("SELECT valor FROM ajustos WHERE clau = 'general'").first();
  return { ...AJUSTOS_BASE, ...(r ? JSON.parse(r.valor) : {}) };
}

export async function llegeixCampus(env, id) {
  const [c, s] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM campus WHERE id = ?").bind(id),
    env.DB.prepare(`SELECT s.*, (SELECT COUNT(*) FROM ocupacio o WHERE o.campus_id = s.campus_id AND o.setmana_id = s.id) AS inscrits
                    FROM setmanes s WHERE s.campus_id = ? ORDER BY s.ordre`).bind(id)
  ]);
  const f = c.results[0];
  if (!f) return null;
  return { ...f, obert: !!f.obert, al_panell: !!f.al_panell, ...JSON.parse(f.config), config: undefined, setmanes: s.results };
}

/* El que veu el públic: res de preguntes amagades, ni ajustos interns. */
export function campusPublic(c, ajustos) {
  const t = c.textos;
  return {
    id: c.id, nom: c.nom, estacio: c.estacio, obert: c.obert,
    textos: {
      etiqueta: t.etiqueta, titol: t.titol || c.nom, intro: t.intro, dates: t.dates, horari: t.horari, edats: t.edats, lloc: t.lloc,
      setmanes_titol: t.setmanes_titol, setmanes_nota: t.setmanes_nota, boto: t.boto, consentiment: t.consentiment,
      exit: t.exit
    },
    setmanes_obligatories: c.setmanes_obligatories, descomptes: c.descomptes, nom_club: ajustos.nom_club,
    preguntes: c.preguntes.filter((p) => p.activa),
    setmanes: c.setmanes.map((s) => {
      const queden = s.places == null ? null : Math.max(0, s.places - (s.inscrits || 0));
      return {
        id: s.id, nom: s.nom, dates: s.dates, plena: queden === 0,
        queden: s.mostra_places && queden ? queden : null,
        preu: s.preu, preu_reduit: s.preu_reduit, preu_club: s.preu_club, preu_club_reduit: s.preu_club_reduit
      };
    })
  };
}

const text = (v, max) => String(v ?? "").replace(/\r\n?/g, "\n").trim().slice(0, max);
const numero = (v, nom) => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new ErrorApi(422, `${nom}: ha de ser un número positiu.`);
  return Math.round(n * 100) / 100;
};
export const enllacWhatsapp = (v) => /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com|www\.whatsapp\.com)\//.test(v);

/* Un formulari amb "[completar]" al text legal no es pot obrir al públic. */
export function comprovaObertura({ textos, preguntes }) {
  const p = preguntes.find((q) => q.activa && /\[completar/i.test(q.ajuda + q.etiqueta));
  if (p || /\[completar/i.test(textos.consentiment)) throw new ErrorApi(422, `Abans d'obrir les inscripcions, omple els «[completar]» del text «${p ? p.etiqueta : "que accepten abans de signar"}».`);
}

/* Neteja i comprova el que arriba de l'editor. Si alguna cosa no quadra, ho diu clar. */
export function validaCampus(e) {
  const nom = text(e.nom, 100);
  if (!nom) throw new ErrorApi(422, "El campus necessita un nom.");
  const textos = {};
  for (const [k, max] of Object.entries(TEXTOS)) textos[k] = text(e.textos?.[k], max);
  if (textos.whatsapp && !enllacWhatsapp(textos.whatsapp)) throw new ErrorApi(422, "L'enllaç de WhatsApp ha de començar per https://chat.whatsapp.com/");
  if (!textos.consentiment) throw new ErrorApi(422, "Falta el text de protecció de dades que accepta la família.");

  const vist = new Set();
  const setmanes = (e.setmanes || []).slice(0, 60).map((s, i) => {
    const id = text(s.id, 20);
    if (!/^[A-Za-z0-9_-]+$/.test(id) || vist.has(id)) throw new ErrorApi(422, `La setmana ${i + 1} té un identificador repetit o incorrecte.`);
    vist.add(id);
    const n = text(s.nom, 80);
    if (!n) throw new ErrorApi(422, `La setmana ${i + 1} no té nom.`);
    const places = numero(s.places, `Places de «${n}»`);
    if (places != null && !Number.isInteger(places)) throw new ErrorApi(422, `Places de «${n}»: ha de ser un número sencer.`);
    return {
      id, ordre: i, nom: n, dates: text(s.dates, 80), places, mostra_places: s.mostra_places ? 1 : 0,
      preu: numero(s.preu, `Preu de «${n}»`), preu_reduit: numero(s.preu_reduit, `Preu reduït de «${n}»`),
      preu_club: numero(s.preu_club, `Preu club de «${n}»`), preu_club_reduit: numero(s.preu_club_reduit, `Preu club reduït de «${n}»`)
    };
  });
  const setmanes_obligatories = !!e.setmanes_obligatories;

  const ids = new Set();
  const preguntes = (e.preguntes || []).slice(0, 80).map((p, i) => {
    const id = text(p.id, 40);
    if (!/^[a-z0-9_]+$/.test(id) || ids.has(id)) throw new ErrorApi(422, `La pregunta ${i + 1} té un identificador repetit o incorrecte.`);
    ids.add(id);
    const etiqueta = text(p.etiqueta, 200);
    if (!etiqueta) throw new ErrorApi(422, `La pregunta ${i + 1} no té text.`);
    if (!TIPUS[p.tipus] || !BLOCS[p.bloc]) throw new ErrorApi(422, `La pregunta «${etiqueta}» té un tipus que no existeix.`);
    if (p.tipus === "file" && p.bloc !== "jugador") throw new ErrorApi(422, `«${etiqueta}»: els fitxers s'han de demanar a la part del jugador/a.`);
    const opcions = AMB_OPCIONS.includes(p.tipus) ? [...new Set((p.opcions || []).map((o) => text(o, 120)).filter(Boolean))].slice(0, 40) : [];
    if (AMB_OPCIONS.includes(p.tipus) && !opcions.length) throw new ErrorApi(422, `La pregunta «${etiqueta}» necessita almenys una opció.`);
    const basica = !!BASIQUES[id];
    if (basica && p.tipus !== BASIQUES[id]) throw new ErrorApi(422, `A «${etiqueta}» no se li pot canviar el tipus.`);
    return {
      id, etiqueta, tipus: p.tipus, opcions, bloc: basica ? (/jugador|naixement/.test(id) ? "jugador" : "familia") : p.bloc,
      obligatoria: basica ? true : p.tipus !== "nota" && !!p.obligatoria, activa: basica ? true : p.activa !== false,
      apartat: text(p.apartat, 80), ajuda: text(p.ajuda, 4000), exemple: text(p.exemple, 120)
    };
  });
  for (const b of Object.keys(BASIQUES)) if (!ids.has(b)) throw new ErrorApi(422, "Falta una de les preguntes bàsiques (nom, naixement, tutor/a, telèfon o correu).");

  if (e.obert) comprovaObertura({ textos, preguntes });
  return {
    nom, estacio: ESTACIONS.includes(e.estacio) ? e.estacio : "estiu", obert: !!e.obert, al_panell: e.al_panell !== false,
    config: { textos, setmanes_obligatories, descomptes: { club: !!e.descomptes?.club, nombrosa: !!e.descomptes?.nombrosa }, preguntes },
    setmanes
  };
}

/* Campus nou de zero: les mateixes preguntes que es fan ara, amb textos neutres. */
export function plantilla(nom) {
  const p = (id, etiqueta, tipus, bloc, o = {}) => ({ id, etiqueta, tipus, bloc, obligatoria: true, activa: true, opcions: [], ajuda: "", exemple: "", ...o });
  const siNo = { opcions: ["Sí", "No"] };
  return {
    nom, estacio: "estiu", obert: false, al_panell: true, setmanes_obligatories: true,
    descomptes: { club: true, nombrosa: true },
    textos: {
      etiqueta: "Inscripcions obertes", titol: nom, intro: "", dates: "", horari: "9 – 13 h", edats: "De 4 a 16 anys", lloc: "Sant Pere de Riudebitlles",
      setmanes_titol: "Setmanes del casal", setmanes_nota: "", boto: "Enviar inscripció",
      consentiment: "He llegit i accepto la informació sobre protecció de dades i les autoritzacions d'aquest formulari.",
      exit: "T'hem enviat un correu amb el resum. Si has de fer algun canvi, escriu-nos.", whatsapp: "",
      correu_assumpte: "", correu_intro: "", recordatori_intro: "", rebut_intro: "", tancat: ""
    },
    setmanes: [{ id: "S1", nom: "Setmana 1", dates: "", places: null, mostra_places: 1, preu: null, preu_reduit: null, preu_club: null, preu_club_reduit: null }],
    preguntes: [
      p("nom_jugador", "Nom i cognoms", "text", "jugador"),
      p("data_naixement", "Data de naixement", "date", "jugador", { ajuda: "Exemple: 18/11/2018" }),
      p("sap_nedar", "Sap nedar?", "radio", "jugador", siNo),
      p("info_medica", "Informació mèdica rellevant", "textarea", "jugador", { obligatoria: false, ajuda: "Indica al·lèrgies, intoleràncies, medicació habitual, malalties o necessitats especials que l'equip hagi de conèixer. Si no n'hi ha cap, deixa-ho en blanc." }),
      p("aut_medicacio", "Autorització mèdica i de medicació", "radio", "jugador", { ...siNo, ajuda: "Autoritzo el personal del casal a administrar la medicació indicada i a prendre les mesures necessàries, incloent-hi l'atenció mèdica, en cas d'urgència, si no s'ha pogut contactar amb la família." }),
      p("targeta_sanitaria", "Còpia de la targeta sanitària", "file", "jugador", { ajuda: "Foto o PDF. Si ja l'has enviat altres anys, pots saltar aquest pas o enviar-la a coordinaciocpriudebitlles@gmail.com." }),
      p("nom_tutor", "Nom i cognoms del tutor/a", "text", "familia"),
      p("nif", "NIF", "text", "familia"),
      p("adreca", "Adreça", "text", "familia"),
      p("poblacio", "Població", "text", "familia"),
      p("codi_postal", "Codi postal", "text", "familia"),
      p("telefon", "Telèfon", "tel", "familia"),
      p("email", "Email", "email", "familia", { ajuda: "Hi enviarem la confirmació." }),
      p("aut_activitat", "Autorització de l'activitat", "radio", "signar", { ...siNo, ajuda: "Autoritzo el meu fill/a a dur a terme les activitats programades al casal (esport, sortides, piscina, etc.), tant a peu com en vehicle privat o públic. La responsabilitat de custòdia del club sobre l'infant serà exclusivament dins l'horari del casal, i passarà als tutors un cop finalitzada l'activitat." }),
      p("aut_vehicle", "Autorització de vehicle i cures", "radio", "signar", { ...siNo, ajuda: "Autoritzo a usar un vehicle privat per al desplaçament no urgent ni especialitzat en cas de necessitar atenció mèdica. També autoritzo a efectuar petites cures per part de l'equip de monitors." }),
      p("drets_imatge", "Drets d'imatge", "radio", "signar", { ...siNo, ajuda: "Autoritzo que la imatge del meu fill/a pugui aparèixer en fotografies i filmacions d'activitats del club, publicades a les pàgines oficials del club E7 i CP Riudebitlles i a Instagram, Twitter i Facebook, amb finalitats esportives i promocionals." }),
      p("nota_lopd", "Protecció de dades", "nota", "signar", { obligatoria: false, ajuda: "Responsable: Club Esportiu E7 / CP Riudebitlles (NIF [completar]), domicili [completar], correu [completar]. Finalitat: gestionar la inscripció i la participació al casal, comunicar-nos amb les famílies i complir les obligacions legals de l'activitat. Legitimació: l'execució de la inscripció i el teu consentiment; les dades de salut (targeta sanitària, al·lèrgies, medicació) i la imatge es tracten amb el teu consentiment explícit, que pots retirar en qualsevol moment. Destinataris: no se cedeixen dades a tercers, excepte obligació legal o les entitats necessàries per a l'activitat (asseguradora o serveis mèdics en cas d'urgència). Conservació: mentre duri la relació i durant els terminis legalment exigibles; les dades de salut i imatge s'eliminen en acabar la finalitat o si retires el consentiment. Drets: pots exercir l'accés, rectificació, supressió, limitació, portabilitat i oposició, i retirar el consentiment, escrivint a coordinaciocpriudebitlles@gmail.com. També pots presentar una reclamació davant l'Agència Espanyola de Protecció de Dades (www.aepd.es). En signar aquest formulari declares que ets el pare/mare o tutor/a legal de l'infant i que les dades facilitades són certes." })
    ]
  };
}

/* Sentències per desar un campus sencer (tot o res). */
export function sentenciesSetmanes(env, id, setmanes) {
  const ids = setmanes.map((s) => s.id);
  return [
    env.DB.prepare("DELETE FROM setmanes WHERE campus_id = ? AND id NOT IN (SELECT value FROM json_each(?))").bind(id, JSON.stringify(ids)),
    ...setmanes.map((s) => env.DB.prepare(
      `INSERT INTO setmanes (campus_id,id,ordre,nom,dates,places,mostra_places,preu,preu_reduit,preu_club,preu_club_reduit) VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT (campus_id,id) DO UPDATE SET ordre=excluded.ordre, nom=excluded.nom, dates=excluded.dates, places=excluded.places, mostra_places=excluded.mostra_places,
       preu=excluded.preu, preu_reduit=excluded.preu_reduit, preu_club=excluded.preu_club, preu_club_reduit=excluded.preu_club_reduit`
    ).bind(id, s.id, s.ordre, s.nom, s.dates, s.places, s.mostra_places, s.preu, s.preu_reduit, s.preu_club, s.preu_club_reduit))
  ];
}
