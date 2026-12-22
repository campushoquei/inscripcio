# Inscripcions Campus Hoquei (versió Cloudflare)

Un sol programa a Cloudflare: el formulari de les famílies, el panell i la base de dades.
La web antiga (la resta d'aquest repositori + Google Sheets) continua funcionant igual fins que es faci el canvi.

- `/` formulari (si hi ha més d'un campus obert, es canvia amb les pestanyes de dalt) · `/c/<campus>` enllaç directe a un campus
- `/admin.html` panell

## Provar-ho a l'ordinador

```bash
cd cloudflare
npm install
echo "CONTRASENYA=contrasenya-de-proves" > .dev.vars
npm run db:local
npm run dev            # ensenya l'adreça local
npm run exemple        # en una altra finestra: dos campus i famílies inventades
npm test               # totes les comprovacions
```

`npm run exemple` només funciona contra el servidor local.

## Publicar-ho per primer cop

1. `npx wrangler login`
2. `npx wrangler d1 create campus-hoquei` i copiar el `database_id` que surt a `wrangler.jsonc`.
3. `npx wrangler r2 bucket create campus-hoquei-fitxers` (privat; no s'ha d'activar mai l'accés públic: hi ha targetes sanitàries).
4. `npm run db:remot`
5. `npm run deploy`
6. `npx wrangler secret put CONTRASENYA`: la contrasenya del panell, mínim 10 caràcters. Fins que no hi és, no hi pot entrar ningú.

Canviar la contrasenya tanca totes les sessions obertes. Per publicar canvis després n'hi ha prou amb `npm run db:remot && npm run deploy`.

## Correus

Sense configurar res, les inscripcions es guarden i els correus queden en cua; el panell ho avisa. Cal triar una opció:

- **Gmail del club**: seguir les instruccions de `correu-gmail/pont.gs` i després `npx wrangler secret put CORREU_URL` i `npx wrangler secret put CORREU_CLAU`.
- **Domini propi a Cloudflare**: afegir a `wrangler.jsonc` `"send_email": [{ "name": "EMAIL" }]` i la variable `CORREU_DE` amb l'adreça que envia.

Si un correu falla es torna a provar sol, i el panell mostra els que no han pogut sortir.

## Portar les dades de l'Excel actual

1. Google Sheets → Fitxer → Baixa → Microsoft Excel, i desar-lo a `cloudflare/dades/` (no es puja mai a GitHub).
2. `node scripts/importa.mjs dades/inscripcions.xlsx` escriu `dades/importacio.sql` i ensenya inscrits, preu i cobrat per campus. **Comparar-ho amb el panell antic.**
3. Prova local: `npx wrangler d1 execute DB --local --file dades/importacio.sql`
4. De veritat: el mateix amb `--remote`.

Tornar-lo a carregar substitueix les inscripcions dels campus que porta: només s'ha de fer **abans** d'obrir la web nova.
Els campus entren tancats. Els fitxers antics continuen al Drive, i el panell hi enllaça.

## Fer el canvi

1. Tancar les inscripcions a la web antiga.
2. Baixar l'Excel, importar-lo i comparar els totals.
3. Omplir els «[completar]» del text de protecció de dades (el panell no deixa obrir un campus mentre n'hi hagi).
4. Fer una inscripció de prova i esborrar-la.
5. Obrir el campus i canviar l'enllaç que tenen les famílies.

## Què hi ha a cada lloc

| | |
|---|---|
| `src/` | servidor: `public.js` formulari, `panell.js` panell, `campus.js` formularis, `correus.js` correus |
| `public/comu.js` | preus i validacions, compartits entre el formulari, el panell i el servidor |
| `public/formulari.*` | el que veuen les famílies |
| `public/admin.*`, `config.js`, `respostes.js` | panell, editor de formularis i pestanya de respostes |
| `migrations/` | estructura de la base de dades (els canvis van en un fitxer nou, no s'edita l'antic) |
