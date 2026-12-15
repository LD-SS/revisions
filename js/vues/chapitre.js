/* =====================================================================
   VUE CHAPITRE — en-tête + onglets, toujours dans le même ordre :
   Cours (apprendre) → Synthèse (réviser) → Formulaire (si le chapitre en a un) → Exercices (s'entraîner)
   ---------------------------------------------------------------------
   Adresse : #/m/<matière>/<chapitre>/<onglet>   (par défaut : Cours s'il existe, sinon Synthèse)
   Les exercices sur schéma (fichier « schemas » de la matière) sont rangés dans leur chapitre
   d'origine (origine.chap) ; leur clé de progression reste « <matière>/schemas/<id> ».
   Pour ajouter un onglet : une entrée dans ONGLETS + son affichage dans afficherOnglet().
   ===================================================================== */

import { esc, stockage } from '../utils.js';
import { icone } from '../icones.js';
import { styleMatiere } from '../matieres.js';
import { matiere, infoChapitre, chargerChapitre, chargerSchemas, voisins } from '../store.js';
import { rendreSynthese, activerSynthese, sourcesDe, rendreBloc } from '../synthese.js';
import { lecteurExercices } from '../exercices.js';
import { memoriserVisite } from '../suivi.js';

const ONGLETS = [
  { id: 'cours', libelle: 'Cours', icone: 'livre', siCours: true },   // seulement si le chapitre a un cours interactif
  { id: 'synthese', libelle: 'Synthèse', icone: 'synthese' },
  { id: 'formulaire', libelle: 'Formulaire', icone: 'calculatrice', siFormulaire: true },   // formulaire : { intro?, sections } (même format que la synthèse)
  { id: 'exercices', libelle: 'Exercices', icone: 'exercices' },
];

/** Chapitre où ranger un exercice sur schéma : origine.chap, ou le chapitre qui a le même numéro (ch09-labo → ch09-…). */
export function chapitreDe(m, e) {
  const c = e.origine?.chap || ''; if (!c) return null;
  if (m.chapitres.some((x) => x.id === c)) return c;
  const num = c.match(/^ch\d+/)?.[0];
  return (num && m.chapitres.find((x) => x.id.startsWith(`${num}-`))?.id) || null;
}
/** Exercices sur schéma d'un chapitre (+ la méthode commune), ou rien. */
async function schemasDu(m, cid) {
  if (!m.schemas) return { exos: [], d: null };
  try {
    const d = await chargerSchemas(m.id); const docs = sourcesDe(d);
    const exos = d.exercices.filter((e) => chapitreDe(m, e) === cid).map((e) => ({ ...e, _cle: `${m.id}/schemas/${e.id}`, _docs: docs }));
    return { exos, d };
  } catch { return { exos: [], d: null }; }
}

export async function vueChapitre(el, mid, cid, onglet = '', extra = '') {
  const m = matiere(mid);
  const info = infoChapitre(mid, cid);
  if (!m || !info) throw new Error(`Chapitre introuvable : « ${mid}/${cid} ».`);
  const ch = await chargerChapitre(mid, cid);
  const onglets = ONGLETS.filter((o) => (!o.siCours || ch.cours?.lecons?.length) && (!o.siFormulaire || ch.formulaire?.sections?.length));
  if (!onglets.some((o) => o.id === onglet)) onglet = onglets[0].id;
  const sch = await schemasDu(m, cid);

  const base = `#/m/${esc(m.id)}/${esc(info.id)}`;
  const num = m.chapitres.indexOf(info) + 1;
  const compte = { cours: ch.cours?.lecons?.length || 0, synthese: ch.synthese.sections.length, formulaire: ch.formulaire?.sections?.length || 0, exercices: ch.exercices.length + sch.exos.length };
  memoriserVisite(`${base}/${onglet}`, ch.titre || info.titre, `${m.court || m.nom} · ${onglets.find((o) => o.id === onglet).libelle}`);
  const { precedent, suivant } = voisins(mid, cid);

  el.innerHTML = `
    <div class="mc" ${styleMatiere(m)}>
      <div class="crumb">
        <a href="#/">Accueil</a><span class="crumb-sep">›</span>
        <a href="#/m/${esc(m.id)}">${esc(m.nom)}</a><span class="crumb-sep">›</span>
        <span>Chapitre ${num}</span>
      </div>
      <div class="page-head chap-head">
        <span class="m-ic">${icone(m.icone)}</span>
        <div><h2>${esc(ch.titre || info.titre)}</h2><p class="muted">${esc(m.nom)} · chapitre ${num}</p></div>
      </div>
      ${ch.exemple || info.exemple ? `<div class="notice">${icone('info')}<div><b>Contenu d'exemple.</b>
        Ce chapitre a été rédigé pour tester l'appli : il ne provient pas d'un PDF de cours. Les numéros de page sont fictifs.</div></div>` : ''}
      <nav class="seg" aria-label="Contenu du chapitre">
        ${onglets.map((o) => `<a href="${base}/${o.id}" class="${o.id === onglet ? 'active' : ''}" ${o.id === onglet ? 'aria-current="page"' : ''}>
          ${icone(o.icone)}<span class="seg-t">${o.libelle}</span><span class="count">${compte[o.id]}</span></a>`).join('')}
      </nav>
      <div id="onglet"></div>
      <div class="chap-nav">
        ${precedent ? `<a class="btn" href="#/m/${esc(m.id)}/${esc(precedent.id)}/${onglet}">${icone('fleche-g')} ${esc(precedent.titre)}</a>` : '<span></span>'}
        ${suivant ? `<a class="btn" href="#/m/${esc(m.id)}/${esc(suivant.id)}/${onglet}">${esc(suivant.titre)} ${icone('fleche-d')}</a>` : ''}
      </div>
    </div>`;

  const zone = el.querySelector('#onglet');
  if (onglet === 'cours' || onglet === 'exercices') ongletFormules(el.querySelector('.mc'), ch);
  return afficherOnglet(zone, onglet, ch, `${base}/${onglet}`, extra, sch);
}

/** Onglet « Formules » (sur le bord droit) dans le cours et les exercices : le formulaire du chapitre,
 *  ou à défaut les formules et tableaux de la synthèse, rangés par partie. */
function ongletFormules(racine, ch) {
  const nettoie = (b) => ({ ...b, pages: null, doc: null });
  const sections = ch.formulaire?.sections?.length
    ? ch.formulaire.sections.map((s) => ({ titre: s.titre, blocs: s.blocs || [] }))
    : (ch.synthese?.sections || []).map((s) => ({ titre: s.titre, blocs: (s.blocs || []).filter((b) => b.type === 'formule' || (b.type === 'tableau' && /formule|←|→|=/i.test(JSON.stringify(b.lignes || '')))) }))
      .filter((s) => s.blocs.length);
  if (!sections.length) return;
  const volet = document.createElement('div');
  volet.className = 'fo-zone';
  volet.innerHTML = `<button class="fo-onglet" type="button" aria-expanded="false" title="Les formules du chapitre">${icone('calculatrice')}<span>Formules</span></button>
    <aside class="fo-volet" hidden aria-label="Formules du chapitre">
      <div class="fo-poignee" title="Glisse pour élargir ou rétrécir" aria-hidden="true"></div>
      <div class="fo-tete"><b>${icone('calculatrice')} Formules · ${esc(ch.titre || '')}</b><button class="btn icon fo-fermer" type="button" title="Fermer">${icone('croix')}</button></div>
      <div class="fo-corps">${sections.map((s) => `<h4>${esc(s.titre)}</h4>${s.blocs.map((b) => rendreBloc(nettoie(b))).join('')}`).join('')}</div>
    </aside>`;
  racine.appendChild(volet);
  // Le volet ne cache pas l'exercice : sur ordinateur la page se pousse à gauche (largeur réglable avec la poignée),
  // sur téléphone il s'ouvre en bas et l'exercice reste au-dessus. L'état ouvert/fermé est retenu.
  const v = volet.querySelector('.fo-volet'); const bt = volet.querySelector('.fo-onglet');
  const largeur = (px) => document.body.style.setProperty('--fo-w', `${Math.round(Math.max(300, Math.min(window.innerWidth * 0.6, px)))}px`);
  largeur(stockage.lire('formules.largeur', 440));
  const basculer = (ouvert) => {
    v.hidden = !ouvert; bt.setAttribute('aria-expanded', String(ouvert)); volet.classList.toggle('ouvert', ouvert);
    document.body.classList.toggle('fo-ouvert', ouvert); stockage.ecrire('formules.ouvert', ouvert);
    const tb = document.querySelector('.topbar'); v.style.setProperty('--fo-haut', `${tb ? Math.max(0, tb.getBoundingClientRect().bottom) : 0}px`);
  };
  bt.addEventListener('click', () => basculer(v.hidden));
  volet.querySelector('.fo-fermer').addEventListener('click', () => basculer(false));
  volet.querySelector('.fo-poignee').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const bouge = (ev) => largeur(window.innerWidth - ev.clientX);
    const fin = () => { window.removeEventListener('pointermove', bouge); window.removeEventListener('pointerup', fin);
      stockage.ecrire('formules.largeur', parseInt(getComputedStyle(document.body).getPropertyValue('--fo-w'), 10) || 440); };
    window.addEventListener('pointermove', bouge); window.addEventListener('pointerup', fin);
  });
  document.addEventListener('keydown', function esc_(e) { if (!volet.isConnected) { document.removeEventListener('keydown', esc_); return; } if (e.key === 'Escape') basculer(false); });
  if (stockage.lire('formules.ouvert', false)) basculer(true);
}

/** Affiche le contenu de l'onglet ; renvoie une fonction de nettoyage. */
function afficherOnglet(zone, onglet, ch, adresse, extra, sch) {
  const prefixe = `${ch.matiere}/${ch.id}`;
  switch (onglet) {
    case 'cours':
      return import('../cours.js').then(({ lecteurCours }) => lecteurCours(zone, ch.cours, { docs: sourcesDe(ch), prefixe }));
    case 'exercices': {
      const debut = extra?.startsWith('sch-') ? `${ch.matiere}/schemas/${extra.slice(4)}` : (extra || undefined);
      const methode = sch.exos.length && sch.d?.synthese?.length
        ? `<details class="panel sch-methode"><summary><b>${icone('ampoule')} Méthode et conventions</b> <span class="muted">(appareils de mesure, sens des flèches)</span></summary>
          ${sch.d.synthese.map((s) => `<h4>${esc(s.titre)}</h4>${(s.blocs || []).map((b) => rendreBloc({ ...b, pages: null, doc: null })).join('')}`).join('')}</details>` : '';
      zone.innerHTML = `${methode}<div></div>`;
      return lecteurExercices(zone.lastElementChild, [...ch.exercices, ...sch.exos], { docs: sourcesDe(ch), prefixe, debut });
    }
    case 'formulaire':
      zone.innerHTML = rendreSynthese({ ...ch, synthese: { intro: ch.formulaire.intro || '', sections: ch.formulaire.sections } }, adresse);
      return activerSynthese(zone);
    default:
      zone.innerHTML = rendreSynthese(ch, adresse);
      return activerSynthese(zone);
  }
}
