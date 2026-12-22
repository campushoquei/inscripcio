/* Regles compartides: les fa servir el formulari (per ajudar la família mentre
   escriu) i el servidor (que és qui mana). Un sol lloc = mai diuen coses diferents. */

export const TIPUS = {
  text: "Text curt", textarea: "Text llarg", email: "Correu electrònic", tel: "Telèfon",
  number: "Número", date: "Data", select: "Desplegable", radio: "Triar una opció",
  checkbox: "Triar-ne vàries", file: "Adjuntar un fitxer", accepta: "Casella d'acceptar", nota: "Text informatiu"
};
export const AMB_OPCIONS = ["select", "radio", "checkbox"];
export const BLOCS = { jugador: "Jugador/a", familia: "Família", signar: "Autoritzacions" };
// Sense aquestes el panell no pot funcionar: es pot canviar el text però no treure-les.
export const BASIQUES = { nom_jugador: "text", data_naixement: "date", nom_tutor: "text", telefon: "tel", email: "email" };

export const senseAccents = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const clau = (s) => senseAccents(s).replace(/[^a-z0-9]+/g, " ").trim();
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const euros = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(".", ",")) + "\u00a0€";
};
export const dataCurta = (iso) => {
  const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso ?? "");
};

export function edatDe(naixement, avui = new Date()) {
  const m = String(naixement ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  let e = avui.getFullYear() - Number(m[1]);
  if (avui.getMonth() + 1 < Number(m[2]) || (avui.getMonth() + 1 === Number(m[2]) && avui.getDate() < Number(m[3]))) e--;
  return e;
}

const LLETRES = "TRWAGMYFPDXBNJZSQVHLCKE";
export function nifValid(v) {
  const s = String(v ?? "").toUpperCase().replace(/[\s.-]/g, "");
  const m = s.match(/^([XYZ]?)(\d{7,8})([A-Z])$/);
  if (!m || (m[1] ? m[2].length !== 7 : m[2].length !== 8)) return false;
  return LLETRES[Number((m[1] ? "XYZ".indexOf(m[1]) : "") + m[2]) % 23] === m[3];
}
// Espanyol de 9 xifres, o estranger amb el prefix davant.
export function telefonValid(v) {
  const s = String(v ?? "").replace(/[\s.\-()]/g, "");
  return /^(?:\+34|0034)?[6789]\d{8}$/.test(s) || /^(?:\+|00)(?!34)\d{8,14}$/.test(s);
}
export const correuValid = (v) => /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]{2,}$/.test(String(v ?? "").trim());

/* Comprova una resposta. Retorna "" si és bona o el text de l'error. */
export function errorResposta(p, valor, avui = new Date()) {
  if (p.tipus === "nota") return "";
  const buit = Array.isArray(valor) ? !valor.length : !String(valor ?? "").trim();
  if (p.tipus === "accepta") return p.obligatoria && valor !== "Sí" ? "Cal acceptar-ho per continuar." : "";
  if (buit) {
    if (!p.obligatoria) return "";
    if (p.tipus === "file") return "Cal adjuntar el document.";
    return AMB_OPCIONS.includes(p.tipus) ? "Tria una opció." : "Falta omplir aquest camp.";
  }
  const v = Array.isArray(valor) ? "" : String(valor).trim();
  if (p.tipus === "email" && !correuValid(v)) return "Aquest correu no sembla correcte.";
  if (p.tipus === "tel" && !telefonValid(v)) return "El telèfon ha de tenir 9 xifres (o el prefix del país).";
  if (p.tipus === "number" && !Number.isFinite(Number(v.replace(",", ".")))) return "Ha de ser un número.";
  if (p.id === "nif" && !nifValid(v)) return "Revisa el número i la lletra del NIF/NIE.";
  if (p.id === "codi_postal" && !/^\d{5}$/.test(v)) return "El codi postal té 5 xifres.";
  if (p.tipus === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) return "Aquesta data no és correcta.";
    if (p.id === "data_naixement") {
      const e = edatDe(v, avui);
      if (e < 0) return "La data és al futur: revisa l'any.";
      if (e < 2 || e > 25) return "Revisa l'any de naixement.";
    }
  }
  if (p.tipus === "select" || p.tipus === "radio") { if (!p.opcions.includes(v)) return "Tria una de les opcions."; }
  if (p.tipus === "checkbox") {
    const l = Array.isArray(valor) ? valor : [valor];
    if (l.some((x) => !p.opcions.includes(x))) return "Tria una de les opcions.";
  }
  if (v.length > 2000) return "El text és massa llarg.";
  return "";
}

/* Preu d'un jugador/a.
   - Primera setmana del primer fill: preu normal. La resta (més setmanes i germans): reduït.
   - Jugadors del club: la seva pròpia tarifa. Família nombrosa: sempre el reduït general.
   - Un preu reduït buit vol dir "el mateix que el normal". */
export function preuJugador({ setmanes, germa = false, club = false, nombrosa = false }) {
  const linies = setmanes.map((s, i) => {
    const primera = i === 0 && !germa;
    const general = s.preu ?? 0, reduit = s.preu_reduit ?? general;
    const c1 = s.preu_club ?? general, c2 = s.preu_club_reduit ?? s.preu_club ?? reduit;
    const preu = club ? (primera ? c1 : c2) : nombrosa ? reduit : primera ? general : reduit;
    return { id: s.id, preu };
  });
  return { linies, total: Math.round(linies.reduce((t, l) => t + l.preu, 0) * 100) / 100 };
}
export function textDescompte({ germa, club, nombrosa, nomClub = "C.P. Riudebitlles" }) {
  return [club && nomClub, nombrosa && "Família nombrosa", germa && "Germà/na"].filter(Boolean).join(", ") || "-";
}

export function estatPagament(preu, pagat, nPagades, nSetmanes) {
  if (preu > 0) return pagat >= preu ? "Pagat" : pagat > 0 || nPagades > 0 ? "Parcial" : "Pendent";
  return nSetmanes > 0 && nPagades >= nSetmanes ? "Pagat" : nPagades > 0 ? "Parcial" : "Pendent";
}
