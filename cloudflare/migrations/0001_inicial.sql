-- Un campus = un formulari complet i independent (textos, preguntes i descomptes a "config").
CREATE TABLE campus (
  id TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  estacio TEXT NOT NULL DEFAULT 'estiu',
  obert INTEGER NOT NULL DEFAULT 0,
  al_panell INTEGER NOT NULL DEFAULT 1,
  config TEXT NOT NULL,
  versio INTEGER NOT NULL DEFAULT 1,
  creat TEXT NOT NULL,
  modificat TEXT NOT NULL
);

CREATE TABLE setmanes (
  campus_id TEXT NOT NULL REFERENCES campus(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  ordre INTEGER NOT NULL,
  nom TEXT NOT NULL,
  dates TEXT NOT NULL DEFAULT '',
  places INTEGER,                         -- NULL = sense límit
  mostra_places INTEGER NOT NULL DEFAULT 1,
  preu REAL, preu_reduit REAL, preu_club REAL, preu_club_reduit REAL,
  PRIMARY KEY (campus_id, id)
);

CREATE TABLE ajustos (clau TEXT PRIMARY KEY, valor TEXT NOT NULL);

-- Un enviament = una família que prem "Enviar" una vegada. L'id el posa el navegador:
-- si la connexió falla i es reintenta, no es duplica res.
CREATE TABLE enviaments (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL,
  creat TEXT NOT NULL,
  consentiment TEXT NOT NULL,
  resultat TEXT NOT NULL
);

CREATE TABLE inscripcions (
  fila INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  base_id TEXT NOT NULL,
  campus_id TEXT NOT NULL REFERENCES campus(id),
  creat TEXT NOT NULL,
  familia TEXT NOT NULL,
  nen_clau TEXT NOT NULL,
  nom TEXT NOT NULL,
  tutor TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  telefon TEXT NOT NULL DEFAULT '',
  naixement TEXT NOT NULL DEFAULT '',
  edat INTEGER,
  neda TEXT NOT NULL DEFAULT '',
  respostes TEXT NOT NULL,                -- totes les preguntes i respostes, tal com es van enviar
  setmanes TEXT NOT NULL,                 -- JSON ["S1","S2"]
  pagades TEXT NOT NULL DEFAULT '[]',
  preu REAL NOT NULL DEFAULT 0,
  descompte TEXT NOT NULL DEFAULT '-',
  pagat REAL NOT NULL DEFAULT 0,
  observacions TEXT NOT NULL DEFAULT '',
  grups TEXT NOT NULL DEFAULT '{}',
  signatura TEXT,
  rebut_enviat TEXT,
  anullada TEXT
);
CREATE INDEX i_insc_campus ON inscripcions (campus_id, anullada);
CREATE INDEX i_insc_nen ON inscripcions (nen_clau);
CREATE INDEX i_insc_familia ON inscripcions (campus_id, familia);
CREATE INDEX i_insc_base ON inscripcions (base_id);

-- Places ocupades. El límit el fa complir la base de dades, encara que dues
-- famílies enviïn l'última plaça en el mateix instant.
CREATE TABLE ocupacio (
  fila INTEGER NOT NULL,
  campus_id TEXT NOT NULL,
  setmana_id TEXT NOT NULL,
  forcat INTEGER NOT NULL DEFAULT 0,      -- 1 = afegida des del panell encara que sigui plena
  PRIMARY KEY (fila, setmana_id)
);
CREATE INDEX i_ocup ON ocupacio (campus_id, setmana_id);
CREATE TRIGGER t_places BEFORE INSERT ON ocupacio WHEN NEW.forcat = 0
BEGIN
  SELECT RAISE(ABORT, 'SETMANA_PLENA')
  WHERE (SELECT places FROM setmanes WHERE campus_id = NEW.campus_id AND id = NEW.setmana_id)
     <= (SELECT COUNT(*) FROM ocupacio WHERE campus_id = NEW.campus_id AND setmana_id = NEW.setmana_id);
END;

CREATE TABLE fitxers (
  id TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  mime TEXT NOT NULL,
  mida INTEGER NOT NULL,
  creat TEXT NOT NULL,
  base_id TEXT                            -- NULL = pujat però encara no enviat
);
CREATE INDEX i_fitx ON fitxers (base_id, creat);

CREATE TABLE correus (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipus TEXT NOT NULL,
  per_a TEXT NOT NULL,
  assumpte TEXT NOT NULL,
  html TEXT NOT NULL,
  cos TEXT NOT NULL,
  respon_a TEXT NOT NULL DEFAULT '',
  remitent TEXT NOT NULL DEFAULT '',
  estat TEXT NOT NULL DEFAULT 'pendent',  -- pendent | enviant | enviat | error
  intents INTEGER NOT NULL DEFAULT 0,
  reclamat TEXT,
  error TEXT,
  creat TEXT NOT NULL,
  enviat TEXT
);
CREATE INDEX i_correus ON correus (estat, creat);

CREATE TABLE sessions (hash TEXT PRIMARY KEY, caduca TEXT NOT NULL);
CREATE TABLE intents (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, fins TEXT NOT NULL);
