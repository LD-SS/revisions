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
import { math } from './rendu.js';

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
    if ((m = /^(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(r))) { t.push({ n: parseFloat(m[1].replace(',', '.')), s: m[1] }); i += m[1].length; continue; }
    if ((m = /^(sin⁻¹|cos⁻¹|tan⁻¹|arcsin|arccos|arctan|asin|acos|atan|sinus|cosinus|sin|cos|tan|sqrt|racine|cbrt|ln|log|abs|√|∛)/i.exec(r))) {
      let f = m[1].toLowerCase(); f = ALIAS[f] || ({ sinus: 'sin', cosinus: 'cos' }[f]) || f; t.push({ f }); i += m[1].length; continue;
    }
    if ((m = /^(pi|π)/i.exec(r))) { t.push({ c: 'pi' }); i += m[1].length; continue; }
    if ((m = /^ans/i.exec(r))) { t.push({ ans: true }); i += 3; continue; }
    if (/^e(?![a-z])/i.test(r)) { t.push({ c: 'e' }); i += 1; continue; }
    if (r[0] === '□') { t.push({ vide: true }); i += 1; continue; }
    if (/^[+\-*/^()%!]/.test(r)) { t.push({ o: r[0] }); i++; continue; }
    throw new Error(`Je ne comprends pas « ${r[0]} »`);
  }
  return t;
}

/* Arbre : { t: 'n', v, s } nombre · 'c' (pi, e) · 'ans' · 'vide' (case vide □) · 'op' (o : + - * / ; imp = multiplication sans signe)
   · 'neg' · 'pow' · 'f' (fonction) · 'post' (% !) · 'par' (parenthèses, gardées pour l'affichage) */
export function analyser(texte) {
  const t = jetons(String(texte || ''));
  if (!t.length) throw new Error('Rien à calculer');
  let p = 0;
  const vu = () => t[p];
  const debutValeur = (x) => x && (x.n !== undefined || x.c || x.ans || x.vide || x.f || x.o === '(');
  function expr() {
    let a = terme();
    while (vu() && (vu().o === '+' || vu().o === '-')) { const o = t[p++].o; a = { t: 'op', o, a, b: terme() }; }
    return a;
  }
  function terme() {
    let a = unaire();
    for (;;) {
      const x = vu();
      if (x && (x.o === '*' || x.o === '/')) { p++; a = { t: 'op', o: x.o, a, b: unaire() }; }
      else if (debutValeur(x)) a = { t: 'op', o: '*', imp: true, a, b: puissance() };   // 2π, 3(4+1)
      else return a;
    }
  }
  function unaire() {
    const x = vu();
    if (x && x.o === '-') { p++; return { t: 'neg', a: unaire() }; }
    if (x && x.o === '+') { p++; return unaire(); }
    return puissance();
  }
  function puissance() {
    const a = postfixe();
    if (vu() && vu().o === '^') { p++; return { t: 'pow', a, b: unaire() }; }
    return a;
  }
  function postfixe() {
    let a = primaire();
    while (vu() && (vu().o === '%' || vu().o === '!')) a = { t: 'post', o: t[p++].o, a };
    return a;
  }
  function primaire() {
    const x = t[p++];
    if (!x) throw new Error('Expression incomplète');
    if (x.n !== undefined) return { t: 'n', v: x.n, s: x.s };
    if (x.c) return { t: 'c', c: x.c };
    if (x.ans) return { t: 'ans' };
    if (x.vide) return { t: 'vide' };
    if (x.o === '(') {
      if (vu() && vu().o === ')') { p++; return { t: 'par', a: { t: 'vide' } }; }   // () = case vide de la touche fraction
      const a = expr(); if (vu() && vu().o === ')') p++;                            // ) finale facultative
      return { t: 'par', a };
    }
    if (x.f) return { t: 'f', f: x.f, a: unaire() };                                // sin 30, sin(30), √2
    throw new Error(x.o === ')' ? 'Parenthèse en trop' : `« ${x.o} » mal placé`);
  }
  const r = expr();
  if (p < t.length) throw new Error(t[p].o === ')' ? 'Parenthèse en trop' : 'Expression mal écrite');
  return r;
}

function valeur(n, deg, ans) {
  const V = (x) => valeur(x, deg, ans);
  switch (n.t) {
    case 'n': return n.v;
    case 'c': return n.c === 'pi' ? Math.PI : Math.E;
    case 'ans': return ans;
    case 'vide': throw new Error('Une case est vide');
    case 'par': return V(n.a);
    case 'neg': return -V(n.a);
    case 'f': return FONCS[n.f](V(n.a), deg);
    case 'post': {
      const v = V(n.a);
      if (n.o === '%') return v / 100;
      if (v < 0 || v > 170 || !Number.isInteger(v)) throw new Error('n! : entier positif');
      let f = 1; for (let k = 2; k <= v; k++) f *= k; return f;
    }
    case 'pow': { const r = Math.pow(V(n.a), V(n.b)); if (Number.isNaN(r)) throw new Error('Puissance impossible'); return r; }
    case 'op': {
      const a = V(n.a); const b = V(n.b);
      if (n.o === '+') return a + b;
      if (n.o === '-') return a - b;
      if (n.o === '*') return a * b;
      if (b === 0) throw new Error('Division par 0');
      return a / b;
    }
    default: throw new Error('Expression mal écrite');
  }
}

/** Calcule une expression. deg = angles en degrés. */
export function calculer(texte, deg = true, ans = 0) {
  const v = valeur(analyser(texte), deg, ans);
  if (!Number.isFinite(v)) throw new Error('Résultat impossible');
  return v;
}

/* ---------- affichage « comme dans le cahier » (LaTeX → KaTeX) ---------- */
const NOMS = { sin: '\\sin', cos: '\\cos', tan: '\\tan', asin: '\\sin^{-1}', acos: '\\cos^{-1}', atan: '\\tan^{-1}', ln: '\\ln', log: '\\log' };
const sansPar = (n) => (n.t === 'par' ? n.a : n);
const nbTex = (s) => String(s).replace(/[.,]/, '{,}');
export function enLatex(n) {
  const L = enLatex;
  switch (n.t) {
    case 'n': return nbTex(n.s ?? n.v);
    case 'c': return n.c === 'pi' ? '\\pi' : '\\mathrm{e}';
    case 'ans': return '\\text{Ans}';
    case 'vide': return '\\boxed{\\phantom{0}}';
    case 'par': return `\\left(${L(n.a)}\\right)`;
    case 'neg': return `-${L(n.a)}`;
    case 'post': return `${L(n.a)}${n.o === '%' ? '\\%' : '!'}`;
    case 'pow': return `{${L(n.a)}}^{${L(sansPar(n.b))}}`;
    case 'f':
      if (n.f === 'sqrt') return `\\sqrt{${L(sansPar(n.a))}}`;
      if (n.f === 'cbrt') return `\\sqrt[3]{${L(sansPar(n.a))}}`;
      if (n.f === 'abs') return `\\left|${L(sansPar(n.a))}\\right|`;
      return `${NOMS[n.f]}${n.a.t === 'par' ? '' : '\\,'}${L(n.a)}`;
    case 'op':
      if (n.o === '/') return `\\dfrac{${L(sansPar(n.a))}}{${L(sansPar(n.b))}}`;
      if (n.o === '*') return n.imp && n.b.t !== 'n' ? `${L(n.a)}\\,${L(n.b)}` : `${L(n.a)} \\times ${L(n.b)}`;
      return `${L(n.a)} ${n.o === '+' ? '+' : '-'} ${L(n.b)}`;
    default: return '';
  }
}

/** Fraction simple proche de v (dénominateur ≤ max), sinon null. Essaie aussi v / π. */
export function enFraction(v, max = 1000) {
  const essai = (x) => {
    if (!Number.isFinite(x) || Math.abs(x) > 1e7) return null;
    let h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = x;
    for (let i = 0; i < 30; i++) {
      const a = Math.floor(b);
      [h1, h0] = [a * h1 + h0, h1]; [k1, k0] = [a * k1 + k0, k1];
      if (k1 > max) return null;
      if (Math.abs(x - h1 / k1) < 1e-10 * Math.max(1, Math.abs(x))) return [h1, k1];
      b = 1 / (b - a); if (!Number.isFinite(b)) break;
    }
    return null;
  };
  const f = essai(v);
  if (f && f[1] !== 1) return { num: f[0], den: f[1], pi: false };
  if (f) return null;                                   // entier : rien à convertir
  const g = essai(v / Math.PI);
  if (g && g[1] <= 12 && Math.abs(g[0]) <= 24) return { num: g[0], den: g[1], pi: true };
  return null;
}
export function fractionLatex({ num, den, pi }) {
  const sg = num < 0 ? '-' : ''; const a = Math.abs(num);
  const haut = pi ? (a === 1 ? '\\pi' : `${a}\\pi`) : String(a);
  return den === 1 ? `${sg}${haut}` : `${sg}\\dfrac{${haut}}{${den}}`;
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
  [':frac', '▭⁄▭', 'frac', 'Fraction : numérateur en haut, dénominateur en bas (▶ pour passer en bas)'], [':g', '◀', '', 'Curseur à gauche'], [':d', '▶', '', 'Curseur à droite (passe au dénominateur)'],
  [':sd', 'S⇔D', 'sd', 'Résultat en fraction ou en décimal'], ['abs(', '|x|'], ['e', 'e'],
  ['sin(', 'sin'], ['cos(', 'cos'], ['tan(', 'tan'], ['π', 'π'], ['(', '('], [')', ')'],
  ['sin⁻¹(', 'sin⁻¹'], ['cos⁻¹(', 'cos⁻¹'], ['tan⁻¹(', 'tan⁻¹'], ['√(', '√'], ['²', 'x²'], ['^', 'xʸ'],
  ['ln(', 'ln'], ['log(', 'log'], ['×10^', '×10ˣ'], ['Ans', 'Ans'], ['%', '%'], ['!', 'n!'],
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '÷'], [':del', '⌫'], [':ac', 'C'],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×'], ['∛(', '∛'], [':neg', '(−)'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', '−'], [':egal', '=', 'egal'],
  ['0', '0', 'chiffre zero'], [',', ','], ['+', '+'],
];
let fen = null; let bouton = null; let ans = 0; let formeFrac = true;
const lireMode = () => (stockage.lire('calc.mode', 'deg') === 'rad' ? 'rad' : 'deg');

function construire() {
  fen = document.createElement('div');
  fen.className = 'calc-fen'; fen.setAttribute('role', 'dialog'); fen.setAttribute('aria-label', 'Calculatrice scientifique'); fen.hidden = true;
  fen.innerHTML = `
    <div class="calc-tete" data-glisser>${icone('calculatrice')} <b>Calculatrice</b>
      <button type="button" class="calc-mode" data-k=":mode" title="Angles en degrés ou en radians"></button>
      <button type="button" class="calc-x" data-k=":fermer" aria-label="Fermer">${icone('croix')}</button></div>
    <div class="calc-ecran">
      <div class="calc-joli" aria-hidden="true"></div>
      <input class="calc-expr" type="text" autocomplete="off" spellcheck="false" inputmode="text" placeholder="ex. 2pi/3 ou sin(30)" aria-label="Calcul">
      <div class="calc-res" aria-live="polite">0</div>
    </div>
    <div class="calc-grille">${TOUCHES.map(([k, l, c, ti]) => `<button type="button" class="calc-t ${c || (/^[\d,]$/.test(k) ? 'chiffre' : '')}" data-k="${esc(k)}"${ti ? ` title="${esc(ti)}"` : ''}>${esc(l)}</button>`).join('')}</div>
    <button type="button" class="btn primary calc-ins" data-k=":inserer">Insérer dans ma réponse</button>
    <p class="calc-aide muted">Au clavier : <b>/</b> pour une fraction, <b>pi</b> pour π, <b>^</b> pour une puissance. Entrée = calculer.</p>`;
  document.body.appendChild(fen);
  const inp = fen.querySelector('.calc-expr');
  const joliEl = fen.querySelector('.calc-joli');
  const majMode = () => { fen.querySelector('.calc-mode').textContent = lireMode() === 'deg' ? 'DEG' : 'RAD'; apercu(); };
  const res = fen.querySelector('.calc-res');
  const deg = () => lireMode() === 'deg';
  // résultat : fraction (comme une Casio en mode « naturel ») ou décimal, selon S⇔D
  const afficherRes = (v, final) => {
    const f = formeFrac ? enFraction(v) : null;
    res.innerHTML = f ? `${math(`= ${fractionLatex(f)}`)} <span class="calc-approx">≈ ${esc(joli(v))}</span>` : `${final ? '= ' : '= '}${esc(joli(v))}`;
    res.classList.remove('err');
  };
  function dessiner() {
    const t = inp.value.trim();
    if (!t) { joliEl.innerHTML = ''; return; }
    let arbre = null;
    for (const essai of [t, `${t}□`, `${t}□)`]) { try { arbre = analyser(essai); break; } catch { /* encore incomplet */ } }
    joliEl.innerHTML = arbre ? math(enLatex(arbre), true) : `<span class="muted">${esc(t)}</span>`;
  }
  function apercu() {
    dessiner();
    if (!inp.value.trim()) { afficherRes(ans); return; }
    try { afficherRes(calculer(inp.value, deg(), ans)); } catch { /* pendant la frappe : pas d'erreur */ }
  }
  function egal() {
    if (!inp.value.trim()) return;
    try { ans = calculer(inp.value, deg(), ans); afficherRes(ans, true); }
    catch (e) { res.textContent = e.message; res.classList.add('err'); }
  }
  const cur = () => [inp.selectionStart ?? inp.value.length, inp.selectionEnd ?? inp.value.length];
  const placer = (i) => { inp.selectionStart = inp.selectionEnd = Math.max(0, Math.min(inp.value.length, i)); };
  function ecrire(s, recul = 0) {
    const [a, b] = cur();
    inp.value = inp.value.slice(0, a) + s + inp.value.slice(b);
    placer(a + s.length - recul); apercu();
  }
  function fraction() {
    const [a, b] = cur();
    if (a !== b) { const sel = inp.value.slice(a, b); inp.value = `${inp.value.slice(0, a)}(${sel})/()${inp.value.slice(b)}`; placer(a + sel.length + 4); apercu(); return; }
    // comme une Casio : le nombre juste avant le curseur devient le numérateur
    const avant = /(\d+(?:[.,]\d*)?|π|pi|Ans|\))$/i.exec(inp.value.slice(0, a));
    if (avant && avant[1] !== ')') { const d = a - avant[1].length; inp.value = `${inp.value.slice(0, d)}(${avant[1]})/()${inp.value.slice(a)}`; placer(d + avant[1].length + 4); apercu(); return; }
    ecrire('()/()', 4);                                   // curseur dans la case du haut
  }
  function droite() {
    const [a] = cur(); const v = inp.value;
    const j = v.indexOf(')', a);
    if (j < 0) { placer(v.length); return; }
    placer(v.slice(j + 1, j + 3) === '/(' ? j + 3 : j + 1);   // du numérateur on saute dans le dénominateur
  }
  fen.addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === ':fermer') { fen.hidden = true; return; }
    if (k === ':mode') { stockage.ecrire('calc.mode', lireMode() === 'deg' ? 'rad' : 'deg'); majMode(); return; }
    if (k === ':sd') { formeFrac = !formeFrac; apercu(); return; }
    if (k === ':ac') { inp.value = ''; apercu(); }
    else if (k === ':del') {
      const [a, z] = cur();
      if (a !== z) { inp.value = inp.value.slice(0, a) + inp.value.slice(z); placer(a); }
      else if (a > 0) { inp.value = inp.value.slice(0, a - 1) + inp.value.slice(a); placer(a - 1); }
      apercu();
    } else if (k === ':neg') ecrire('-');
    else if (k === ':frac') fraction();
    else if (k === ':g') placer(cur()[0] - 1);
    else if (k === ':d') droite();
    else if (k === ':egal') egal();
    else if (k === ':inserer') { inserer(); return; }
    else if (/\($/.test(k)) ecrire(`${k})`, 1);         // sin( → sin(▮)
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
  res.innerHTML = `= ${esc(joli(v))} <span class="calc-approx">→ inséré</span>`; res.classList.remove('err');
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
