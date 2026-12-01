/* =====================================================================
   CALCULATRICE SCIENTIFIQUE — fenêtre flottante, ouverte par un bouton
   [data-calc] placé dans chaque exercice / question à réponse chiffrée.
   ---------------------------------------------------------------------
   - On tape au clavier ou avec les touches : 2pi/3, sin(30), √2, 3², 1,5×10^3…
     (virgule ou point ; « pi » ou π ; multiplication implicite : 2π, 3(4+1)).
   - Mode DEG / RAD pour sin, cos, tan et leurs inverses (DEG par défaut, gardé).
   - « Insérer » met le résultat dans la case de réponse de l'encadré
     (la dernière case cliquée, sinon la première).
   - Pas d'eval : petit analyseur maison.
   ===================================================================== */

import { esc, stockage } from './utils.js';
import { icone } from './icones.js';

/** Bouton à placer dans un encadré d'exercice. */
export const boutonCalc = (cls = '') =>
  `<button type="button" class="btn calc-ouvrir ${cls}" data-calc title="Calculatrice scientifique (π, sin, cos, √, ^…)">${icone('calculatrice')} Calculatrice</button>`;

/* ---------- analyseur ---------- */
const FONCS = {
  sin: (x, d) => Math.sin(d ? x * Math.PI / 180 : x),
  cos: (x, d) => Math.cos(d ? x * Math.PI / 180 : x),
  tan: (x, d) => {
    if (d && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-9) throw new Error('tan 90° n\'existe pas');
    return Math.tan(d ? x * Math.PI / 180 : x);
  },
  asin: (x, d) => { if (x < -1 || x > 1) throw new Error('sin⁻¹ : nombre entre −1 et 1'); return d ? Math.asin(x) * 180 / Math.PI : Math.asin(x); },
  acos: (x, d) => { if (x < -1 || x > 1) throw new Error('cos⁻¹ : nombre entre −1 et 1'); return d ? Math.acos(x) * 180 / Math.PI : Math.acos(x); },
  atan: (x, d) => (d ? Math.atan(x) * 180 / Math.PI : Math.atan(x)),
  sqrt: (x) => { if (x < 0) throw new Error('racine d\'un nombre négatif'); return Math.sqrt(x); },
  cbrt: (x) => Math.cbrt(x),
  ln: (x) => { if (x <= 0) throw new Error('ln : nombre positif'); return Math.log(x); },
  log: (x) => { if (x <= 0) throw new Error('log : nombre positif'); return Math.log10(x); },
  abs: (x) => Math.abs(x),
};
const ALIAS = { 'sin⁻¹': 'asin', 'cos⁻¹': 'acos', 'tan⁻¹': 'atan', arcsin: 'asin', arccos: 'acos', arctan: 'atan', racine: 'sqrt', '√': 'sqrt', '∛': 'cbrt' };

function jetons(s) {
  s = s.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/[×·*]/g, '*').replace(/[÷:]/g, '/').replace(/²/g, '^2').replace(/³/g, '^3');
  const t = []; let i = 0;
  while (i < s.length) {
    const r = s.slice(i);
    let m;
    if ((m = /^(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(r))) { t.push({ n: parseFloat(m[1].replace(',', '.')) }); i += m[1].length; continue; }
    if ((m = /^(sin⁻¹|cos⁻¹|tan⁻¹|arcsin|arccos|arctan|asin|acos|atan|sinus|cosinus|sin|cos|tan|sqrt|racine|cbrt|ln|log|abs|√|∛)/i.exec(r))) {
      let f = m[1].toLowerCase(); f = ALIAS[f] || ({ sinus: 'sin', cosinus: 'cos' }[f]) || f; t.push({ f }); i += m[1].length; continue;
    }
    if ((m = /^(pi|π)/i.exec(r))) { t.push({ n: Math.PI }); i += m[1].length; continue; }
    if ((m = /^ans/i.exec(r))) { t.push({ ans: true }); i += 3; continue; }
    if (/^e(?![a-z])/i.test(r)) { t.push({ n: Math.E }); i += 1; continue; }
    if (/^[+\-*/^()%!]/.test(r)) { t.push({ o: r[0] }); i++; continue; }
    throw new Error(`Je ne comprends pas « ${r[0]} »`);
  }
  return t;
}

/** Calcule une expression. deg = angles en degrés. */
export function calculer(texte, deg = true, ans = 0) {
  const t = jetons(String(texte || ''));
  if (!t.length) throw new Error('Rien à calculer');
  let p = 0;
  const vu = () => t[p];
  const debutValeur = (x) => x && (x.n !== undefined || x.ans || x.f || x.o === '(');
  // expr := terme (('+'|'-') terme)*
  function expr() {
    let v = terme();
    while (vu() && (vu().o === '+' || vu().o === '-')) { const o = t[p++].o; const w = terme(); v = o === '+' ? v + w : v - w; }
    return v;
  }
  // terme := unaire (('*'|'/') unaire | unaire implicite)*
  function terme() {
    let v = unaire();
    for (;;) {
      const x = vu();
      if (x && (x.o === '*' || x.o === '/')) { p++; const w = unaire(); if (x.o === '/' && w === 0) throw new Error('Division par 0'); v = x.o === '*' ? v * w : v / w; }
      else if (debutValeur(x)) v *= puissance();          // 2π, 3(4+1), (2)(3)
      else return v;
    }
  }
  function unaire() {
    const x = vu();
    if (x && x.o === '-') { p++; return -unaire(); }
    if (x && x.o === '+') { p++; return unaire(); }
    return puissance();
  }
  // puissance := postfixe ('^' unaire)?   (associative à droite, −2^2 = −4)
  function puissance() {
    const b = postfixe();
    if (vu() && vu().o === '^') { p++; const e = unaire(); const r = Math.pow(b, e); if (Number.isNaN(r)) throw new Error('Puissance impossible'); return r; }
    return b;
  }
  function postfixe() {
    let v = primaire();
    while (vu() && (vu().o === '%' || vu().o === '!')) {
      const o = t[p++].o;
      if (o === '%') v /= 100;
      else { if (v < 0 || v > 170 || !Number.isInteger(v)) throw new Error('n! : entier positif'); let f = 1; for (let k = 2; k <= v; k++) f *= k; v = f; }
    }
    return v;
  }
  function primaire() {
    const x = t[p++];
    if (!x) throw new Error('Expression incomplète');
    if (x.n !== undefined) return x.n;
    if (x.ans) return ans;
    if (x.o === '(') { const v = expr(); if (vu() && vu().o === ')') p++; return v; }   // parenthèse fermante facultative en fin
    if (x.f) {
      // sin 30, sin(30), √2 : l'argument est un facteur (avec puissance) ou une parenthèse
      const a = unaire();
      return FONCS[x.f](a, deg);
    }
    throw new Error(x.o === ')' ? 'Parenthèse en trop' : `« ${x.o} » mal placé`);
  }
  const v = expr();
  if (p < t.length) throw new Error(t[p].o === ')' ? 'Parenthèse en trop' : 'Expression mal écrite');
  if (!Number.isFinite(v)) throw new Error('Résultat impossible');
  return v;
}

/** Affichage « français » : 10 chiffres significatifs, virgule. */
export function joli(v) {
  if (Math.abs(v) < 1e-12) return '0';
  const a = Math.abs(v);
  let s = (a >= 1e10 || a < 1e-6) ? v.toExponential(6).replace(/\.?0+e/, 'e') : String(+v.toPrecision(10));
  if (s.includes('e')) { const [m, e] = s.split('e'); s = `${m}×10^${+e}`; }
  return s.replace('.', ',');
}

/* ---------- fenêtre ---------- */
const TOUCHES = [
  ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['π', 'π'], ['(', '('], [')', ')'],
  ['sin⁻¹(', 'sin⁻¹'], ['cos⁻¹(', 'cos⁻¹'], ['tan⁻¹(', 'tan⁻¹'], ['√(', '√'], ['²', 'x²'], ['^', 'xʸ'],
  ['ln(', 'ln'], ['log(', 'log'], ['×10^', '×10ˣ'], ['Ans', 'Ans'], ['%', '%'], ['!', 'n!'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '÷'], [':del', '⌫'], [':ac', 'C'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×'], ['∛(', '∛'], [':neg', '(−)'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', '−'], [':egal', '=', 'egal'],
  ['0', '0', 'chiffre zero'], [',', ','], ['+', '+'],
];
let fen = null; let bouton = null; let ans = 0;
const lireMode = () => (stockage.lire('calc.mode', 'deg') === 'rad' ? 'rad' : 'deg');

function construire() {
  fen = document.createElement('div');
  fen.className = 'calc-fen'; fen.setAttribute('role', 'dialog'); fen.setAttribute('aria-label', 'Calculatrice scientifique'); fen.hidden = true;
  fen.innerHTML = `
    <div class="calc-tete" data-glisser>${icone('calculatrice')} <b>Calculatrice</b>
      <button type="button" class="calc-mode" data-k=":mode" title="Angles en degrés ou en radians"></button>
      <button type="button" class="calc-x" data-k=":fermer" aria-label="Fermer">${icone('croix')}</button></div>
    <input class="calc-expr" type="text" autocomplete="off" spellcheck="false" inputmode="text" placeholder="ex. 2pi/3 ou sin(30)" aria-label="Calcul">
    <div class="calc-res" aria-live="polite">0</div>
    <div class="calc-grille">${TOUCHES.map(([k, l, c]) => `<button type="button" class="calc-t ${c || (/^[\d,]$/.test(k) ? 'chiffre' : '')}" data-k="${esc(k)}">${esc(l)}</button>`).join('')}</div>
    <button type="button" class="btn primary calc-ins" data-k=":inserer">Insérer dans ma réponse</button>
    <p class="calc-aide muted">Au clavier : <b>pi</b> pour π, <b>^</b> pour une puissance, <b>sqrt(</b> pour √. Entrée = calculer.</p>`;
  document.body.appendChild(fen);
  const inp = fen.querySelector('.calc-expr');
  const majMode = () => { fen.querySelector('.calc-mode').textContent = lireMode() === 'deg' ? 'DEG' : 'RAD'; apercu(); };
  const res = fen.querySelector('.calc-res');
  function apercu() {
    if (!inp.value.trim()) { res.textContent = joli(ans); res.classList.remove('err'); return; }
    try { res.textContent = '= ' + joli(calculer(inp.value, lireMode() === 'deg', ans)); res.classList.remove('err'); } catch { /* pendant la frappe : pas d'erreur */ }
  }
  function egal() {
    if (!inp.value.trim()) return;
    try { ans = calculer(inp.value, lireMode() === 'deg', ans); res.textContent = '= ' + joli(ans); res.classList.remove('err'); }
    catch (e) { res.textContent = e.message; res.classList.add('err'); }
  }
  function ecrire(s) {
    const a = inp.selectionStart ?? inp.value.length; const b = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + s + inp.value.slice(b);
    inp.selectionStart = inp.selectionEnd = a + s.length; apercu();
  }
  fen.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === ':fermer') { fen.hidden = true; return; }
    if (k === ':mode') { stockage.ecrire('calc.mode', lireMode() === 'deg' ? 'rad' : 'deg'); majMode(); return; }
    if (k === ':ac') { inp.value = ''; apercu(); }
    else if (k === ':del') {
      const a = inp.selectionStart ?? inp.value.length; const z = inp.selectionEnd ?? a;
      if (a !== z) { inp.value = inp.value.slice(0, a) + inp.value.slice(z); inp.selectionStart = inp.selectionEnd = a; }
      else if (a > 0) { inp.value = inp.value.slice(0, a - 1) + inp.value.slice(a); inp.selectionStart = inp.selectionEnd = a - 1; }
      apercu();
    } else if (k === ':neg') ecrire('-');
    else if (k === ':egal') egal();
    else if (k === ':inserer') { inserer(); return; }
    else ecrire(k);
    if (!matchMedia('(pointer: coarse)').matches) inp.focus();   // sur téléphone : pas de clavier qui surgit
  });
  inp.addEventListener('input', apercu);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); egal(); }
    if (e.key === 'Escape') fen.hidden = true;
  });
  // déplacer la fenêtre par sa barre de titre
  const tete = fen.querySelector('[data-glisser]');
  tete.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || matchMedia('(max-width: 640px)').matches) return;
    const r = fen.getBoundingClientRect(); const dx = e.clientX - r.left; const dy = e.clientY - r.top;
    tete.setPointerCapture(e.pointerId);
    const bouge = (ev) => {
      fen.style.left = `${Math.max(0, Math.min(innerWidth - r.width, ev.clientX - dx))}px`;
      fen.style.top = `${Math.max(0, Math.min(innerHeight - 60, ev.clientY - dy))}px`;
      fen.style.right = 'auto'; fen.style.bottom = 'auto';
    };
    const fin = () => { tete.removeEventListener('pointermove', bouge); tete.removeEventListener('pointerup', fin); };
    tete.addEventListener('pointermove', bouge); tete.addEventListener('pointerup', fin);
  });
  majMode();
}

function inserer() {
  const inp = fen.querySelector('.calc-expr'); const res = fen.querySelector('.calc-res');
  let v = ans;
  if (inp.value.trim()) {
    try { v = calculer(inp.value, lireMode() === 'deg', ans); ans = v; } catch (e) { res.textContent = e.message; res.classList.add('err'); return; }
  }
  const cible = bouton && document.contains(bouton) ? caseDe(bouton) : null;
  if (!cible) { res.textContent = 'Clique d\'abord dans une case de réponse.'; res.classList.add('err'); return; }
  const s = joli(v).includes('×10^') ? String(+v.toPrecision(10)).replace('.', ',') : joli(v);
  cible.value = s;
  cible.dispatchEvent(new Event('input', { bubbles: true }));
  cible.focus();
  res.textContent = `= ${joli(v)} → inséré`; res.classList.remove('err');
}

/** Case de réponse de l'encadré d'un bouton (la dernière cliquée, sinon la première). */
function caseDe(bouton) {
  const boite = bouton.closest('.crs-q, .ex-carte, .ex-etape, .card, .panel') || document;
  const cases = [...boite.querySelectorAll('input[type=text]:not(.calc-expr)')].filter((i) => !i.disabled && !i.readOnly);
  const recente = derniere && boite.contains(derniere) ? derniere : null;
  return recente || cases[0] || null;
}
let derniere = null;

let installe = false;
/** À appeler une fois : écoute les boutons [data-calc] de toute l'appli. */
export function installerCalc() {
  if (installe) return; installe = true;
  document.addEventListener('focusin', (e) => {
    const i = e.target;
    if (i?.matches?.('input[type=text]') && !i.classList.contains('calc-expr')) derniere = i;
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-calc]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (!fen) construire();
    bouton = b;
    fen.querySelector('.calc-ins').hidden = !caseDe(b);
    fen.hidden = false;
    const inp = fen.querySelector('.calc-expr');
    if (!matchMedia('(pointer: coarse)').matches) inp.focus();
  }, true);
}
