/* Llistes de vestidor: s'executa dins l'iframe que obre el panell. */
var MM = 3.7795;   // 1 mm en px (referència 96dpi)
// Treu tot l'escalat i deixa la maquetació natural.
function resetFit(){
  var wrap = document.querySelector('.wrap');
  document.querySelectorAll('.wk').forEach(function(s){ s.style.transform=''; s.style.margin=''; });
  wrap.style.height=''; wrap.style.overflow=''; wrap.style.width=''; wrap.style.maxWidth='';
  wrap.style.paddingTop=''; wrap.style.paddingBottom='';
  document.body.style.overflow='';
}
// Encaixa la setmana visible en una caixa d'alçada 'boxH'. Si 'boxW' ve donat, també hi
// ajusta l'amplada (mode impressió: la caixa és una pàgina). Compta marges i padding perquè
// la foto càpiga SENCERA, sense tall ni scroll.
function applyFit(boxH, boxW){
  var wrap = document.querySelector('.wrap');
  resetFit();
  if (document.body.dataset.show==='all'){ return; }   // "Totes": maquetació normal
  var wk = document.querySelector('.wk:not([hidden])');
  if (!wk){ return; }
  // mesura net: sense marge de la targeta ni padding vertical del contenidor
  document.querySelectorAll('.wk').forEach(function(s){ s.style.margin='0'; });
  wrap.style.paddingTop='0'; wrap.style.paddingBottom='0';
  if (boxW){ wrap.style.width=boxW+'px'; wrap.style.maxWidth=boxW+'px'; }
  else { window.scrollTo(0,0); }
  // Alçada de referència = la setmana MÉS ALTA (mesurem totes, encara que estiguin amagades).
  // Així totes fan servir la MATEIXA escala i, per tant, la mateixa amplada.
  var ref = 0;
  document.querySelectorAll('.wk').forEach(function(s){
    var wasHidden = s.hidden; s.hidden = false;
    var h = s.offsetHeight; if (h > ref) ref = h;
    s.hidden = wasHidden;
  });
  var nw = wk.offsetWidth;
  if (ref<=0 || boxH<=0) return;
  var scale = Math.min(1, (boxH-4)/ref);
  if (boxW){ scale = Math.min(scale, boxW/nw); }
  wk.style.transformOrigin = boxW ? 'top left' : 'top center';
  wk.style.transform = scale<1 ? 'scale('+scale+')' : '';
  wrap.style.height = boxH+'px';
  wrap.style.overflow='hidden';
  if (!boxW) document.body.style.overflow='hidden';
}
// Pantalla: NO escalem. Cada setmana individual es mostra exactament a la mateixa amplada
// que la vista "Totes" (amplada completa); si és molt alta, la pàgina fa scroll amb normalitat.
// L'encaix a una pàgina només s'aplica en imprimir (fitPrint).
function fit(){ resetFit(); }
// Impressió: encaixa la setmana en UNA pàgina A4 vertical (marges 8mm) → mai es parteix.
function fitPrint(){
  if (document.body.dataset.show==='all'){ resetFit(); return; }
  applyFit((297-16)*MM, (210-16)*MM);
}
function pick(w){
  document.body.dataset.show=w;
  document.querySelectorAll('.wk').forEach(function(s){ s.hidden = (w!=='all' && s.dataset.week!==w); });
  document.querySelectorAll('.chip').forEach(function(c){ c.classList.toggle('on', c.dataset.week===w); });
  fit();
}
document.querySelectorAll('.chip').forEach(function(c){ c.addEventListener('click', function(){ pick(c.dataset.week); }); });
window.addEventListener('resize', fit);
window.addEventListener('load', fit);
window.addEventListener('beforeprint', fitPrint);
window.addEventListener('afterprint', fit);
// En obrir, mostra la primera setmana ja encaixada (foto completa sense scroll).
var firstChip = document.querySelector('.chip[data-week]:not([data-week="all"])');
if (firstChip){ pick(firstChip.dataset.week); } else { fit(); }
// Botó per mostrar/amagar les marques de "no sap nedar" (per defecte, mostrades).
var nsBtn = document.getElementById('toggle-ns');
function renderNs(){
  var shown = !document.body.classList.contains('hide-noswim');
  nsBtn.classList.toggle('is-on', shown);
  nsBtn.setAttribute('aria-pressed', shown ? 'true' : 'false');
  nsBtn.title = shown ? 'Amaga les marques de "no sap nedar"' : 'Mostra les marques de "no sap nedar"';
}
nsBtn.addEventListener('click', function(){ document.body.classList.toggle('hide-noswim'); renderNs(); fit(); });
renderNs();
// Botó per mostrar/amagar l'edat dels nens i nenes (per defecte, mostrada).
var ageBtn = document.getElementById('toggle-age');
function renderAge(){
  var shown = !document.body.classList.contains('hide-age');
  ageBtn.classList.toggle('is-on', shown);
  ageBtn.setAttribute('aria-pressed', shown ? 'true' : 'false');
  ageBtn.title = shown ? "Amaga l'edat dels nens i nenes" : "Mostra l'edat dels nens i nenes";
}
ageBtn.addEventListener('click', function(){ document.body.classList.toggle('hide-age'); renderAge(); fit(); });
renderAge();
// Refit després de carregar fonts/imatges (poden canviar l'alçada mesurada).
setTimeout(fit, 350);
if (document.fonts && document.fonts.ready){ document.fonts.ready.then(fit); }
document.getElementById("imprimeix").addEventListener("click", function () { window.print(); });
