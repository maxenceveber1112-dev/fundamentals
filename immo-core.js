// ===================================================================
// immo-core.js — Primitives financieres PARTAGEES (briques immo)
// Source unique de verite pour les fonctions pures + constantes communes
// a brique-achat-immobilier.html et brique-immo-locatif.html.
// Charge AVANT le <script> inline de chaque brique (apres nav-avatar.js).
// NE PAS mettre ici de fonction couplee a l etat S ou au DOM.
// ===================================================================

/* --- Constantes + helpers geo/typologie --- */
var EFFORT_MAX = 0.35;
var RENT_WEIGHT = 0.70;   // part des loyers attendus retenue par les banques dans la capacite d'emprunt
var NOTARY_RATE_LOW = 0.10;
/* Le glossaire de la brique annonce « environ 7-8 % dans l'ancien » ; la
   constante calculait 7 %, le bas de la fourchette. On prend le milieu, qui
   colle aussi a la hausse des droits departementaux entree en vigueur en
   2025. Une seule constante a bouger si le bareme change encore. */
var NOTARY_RATE_ANCIEN = 0.075;
var NOTARY_RATE_NEUF = 0.025;
var PRICE_THRESHOLD_LOW = 85000;

/* ─── ASSURANCE AUTO PAR AGE ─────────────────────────────── */
var ASSURANCE_RATES = {
  '15_17': 0.0015, '18_24': 0.0015,
  '25_34': 0.0020,
  '35_54': 0.0030,
  '55_64': 0.0045,
  '65_plus': 0.0060
};

/* ─── TAUX DE CREDIT PAR DEFAUT ──────────────────────────────
   Un seul endroit pour toute la plateforme : trois taux differents
   cohabitaient (3,0, 3,3 et 3,8 %), et le plus bas gonflait la capacite
   d'emprunt. Moyennes nationales a taux fixe, hors assurance, relevees chez
   Pretto, Meilleurtaux et CAFPI. A mettre a jour avec sa date. */
var TAUX_MARCHE_DATE = 'décembre 2026';
var TAUX_MARCHE_20 = 3.8;   // 20 ans et moins
var TAUX_MARCHE_25 = 3.9;   // au-dela
function tauxMarche(dureeAnnees) { return n(dureeAnnees) > 20 || !n(dureeAnnees) ? TAUX_MARCHE_25 : TAUX_MARCHE_20; }
function fmtTaux(t) { return n(t).toFixed(1).replace('.', ',') + '\u00A0%'; }

/* ─── PRIX M² PAR DÉPARTEMENT (DVF 2024 data.gouv + sources notaires Alsace-Moselle) ───── */
var PRIX_M2 = {
  '01':2900,'02':1400,'03':1400,'04':2400,'05':3000,'06':5200,'07':2100,'08':1300,
  '09':1600,'10':1600,'11':2200,'12':1700,'13':3900,'14':3000,'15':1400,'16':1500,
  '17':3200,'18':1300,'19':1600,'21':2400,'22':2200,'23':1100,'24':1700,'25':2100,
  '26':2300,'27':2000,'28':2000,'29':2300,'2A':4500,'2B':3300,'30':2700,'31':2900,
  '32':1700,'33':3700,'34':3400,'35':3000,'36':1200,'37':2400,'38':2800,'39':1800,
  '40':3200,'41':1700,'42':1800,'43':1600,'44':3300,'45':2100,'46':1700,'47':1600,
  '48':1800,'49':2300,'50':2100,'51':2200,'52':1100,'53':1600,'54':1900,'55':1200,
  '56':3000,'57':2200,'58':1200,'59':2300,'60':2300,'61':1500,'62':2100,'63':2000,
  '64':3600,'65':1900,'66':2600,'67':3000,'68':2400,'69':3800,'70':1300,'71':1600,
  '72':1700,'73':4300,'74':4800,'75':9700,'76':2300,'77':3100,'78':4300,'79':1500,
  '80':2000,'81':1800,'82':1900,'83':4400,'84':2800,'85':2800,'86':1700,'87':1600,
  '88':1600,'89':1500,'90':1600,'91':3300,'92':6700,'93':4200,'94':5200,'95':3500,
  '971':2400,'972':2500,'973':1900,'974':2900,'976':1800,
  'default':2300
};
var DEPT_NAMES = {
  '01':'Ain','02':'Aisne','03':'Allier','04':'Alpes-de-Haute-Provence','05':'Hautes-Alpes',
  '06':'Alpes-Maritimes','07':'Ardèche','08':'Ardennes','09':'Ariège','10':'Aube',
  '11':'Aude','12':'Aveyron','13':'Bouches-du-Rhône','14':'Calvados','15':'Cantal',
  '16':'Charente','17':'Charente-Maritime','18':'Cher','19':'Corrèze','21':"Côte-d'Or",
  '22':"Côtes-d'Armor",'23':'Creuse','24':'Dordogne','25':'Doubs','26':'Drôme',
  '27':'Eure','28':'Eure-et-Loir','29':'Finistère','2A':'Corse-du-Sud','2B':'Haute-Corse',
  '30':'Gard','31':'Haute-Garonne','32':'Gers','33':'Gironde','34':'Hérault',
  '35':'Ille-et-Vilaine','36':'Indre','37':'Indre-et-Loire','38':'Isère','39':'Jura',
  '40':'Landes','41':'Loir-et-Cher','42':'Loire','43':'Haute-Loire','44':'Loire-Atlantique',
  '45':'Loiret','46':'Lot','47':'Lot-et-Garonne','48':'Lozère','49':'Maine-et-Loire',
  '50':'Manche','51':'Marne','52':'Haute-Marne','53':'Mayenne','54':'Meurthe-et-Moselle',
  '55':'Meuse','56':'Morbihan','57':'Moselle','58':'Nièvre','59':'Nord',
  '60':'Oise','61':'Orne','62':'Pas-de-Calais','63':'Puy-de-Dôme','64':'Pyrénées-Atlantiques',
  '65':'Hautes-Pyrénées','66':'Pyrénées-Orientales','67':'Bas-Rhin','68':'Haut-Rhin','69':'Rhône',
  '70':'Haute-Saône','71':'Saône-et-Loire','72':'Sarthe','73':'Savoie','74':'Haute-Savoie',
  '75':'Paris','76':'Seine-Maritime','77':'Seine-et-Marne','78':'Yvelines','79':'Deux-Sèvres',
  '80':'Somme','81':'Tarn','82':'Tarn-et-Garonne','83':'Var','84':'Vaucluse',
  '85':'Vendée','86':'Vienne','87':'Haute-Vienne','88':'Vosges','89':'Yonne',
  '90':'Territoire de Belfort','91':'Essonne','92':'Hauts-de-Seine','93':'Seine-Saint-Denis','94':'Val-de-Marne',
  '95':"Val-d'Oise",'971':'Guadeloupe','972':'Martinique','973':'Guyane','974':'La Réunion','976':'Mayotte'
};
function getDeptFromPostal(cp) {
  if (!cp || cp.length < 2) return null;
  if (['971','972','973','974','976'].includes(cp.substring(0,3))) return cp.substring(0,3);
  /* La Corse n'a pas de departement « 20 » : les codes postaux existent en
     20xxx mais les departements s'appellent 2A et 2B. getDeptFromPostal
     renvoyait donc '20', absent de PRIX_M2 comme de DEPT_NAMES — Ajaccio et
     Bastia retombaient sur le prix national par defaut (2 300 EUR/m² au lieu
     de 4 500 et 3 300) et affichaient un departement vide.
     Repartition usuelle : 200xx-201xx en Corse-du-Sud, 202xx-206xx en
     Haute-Corse. Quelques communes font exception ; l'ecart reste sans
     commune mesure avec le repli national. */
  if (cp.substring(0,2) === '20') {
    var c3 = cp.substring(0,3);
    return (c3 === '200' || c3 === '201') ? '2A' : '2B';
  }
  return cp.substring(0,2);
}
function getPrixM2(cp) {
  var dept = getDeptFromPostal(cp);
  return PRIX_M2[dept] || PRIX_M2['default'];
}

/* ─── TYPOLOGIES (surface moyenne + multiplicateur prix/m²) ────────────── */
/* Source : ordres de grandeur DVF 2024 + Notaires de France. */
/* Multiplicateur appliqué au prix/m² départemental moyen. */
var TYPOLOGIES = [
  { id:'studio', label:'Studio',  surface:22, mult:1.15, short:'≤ 30 m², 1 pièce' },
  { id:'t2',     label:'T2',      surface:42, mult:1.05, short:'40–50 m², 2 pièces' },
  { id:'t3',     label:'T3',      surface:62, mult:1.00, short:'60–75 m², 3 pièces' },
  { id:'t4',     label:'T4 +',    surface:85, mult:0.97, short:'≥ 80 m², 4 pièces +' },
  { id:'maison', label:'Maison',  surface:105,mult:0.93, short:'Avec terrain' }
];
function getTypoById(id) { for (var i=0;i<TYPOLOGIES.length;i++){ if (TYPOLOGIES[i].id===id) return TYPOLOGIES[i]; } return TYPOLOGIES[2]; }
function estimateTypoPrice(typo, prixM2Base) {
  return Math.round(typo.surface * prixM2Base * typo.mult);
}

/* ─── HORIZON SLIDER DATA ───────────────────────────────── */
var HORIZON_LABELS = ['< 3 mois', '3–6 mois', '6–12 mois', '> 1 an', 'Simple curiosité'];
var HORIZON_VALUES = ['3m', '6m', '12m', '1y+', 'curiosite'];

/* ─── DURATION BY AGE GROUP ─────────────────────────────── */
var DUREE_PAR_AGE = { '25_34': 25, '25-34': 25, '35_44': 20, '35-44': 20, '45_54': 15, '45-54': 15, '55_plus': 10, '55+': 10 };

/* --- Fonctions de calcul (pures) --- */
/* ─── CALCULATION FUNCTIONS ──────────────────────────────── */
function calculateMonthlyPayment(loanAmount, annualRate, months) {
  if (!loanAmount || !months || months <= 0) return 0;
  if (!annualRate || annualRate <= 0) return loanAmount / months;
  var r = annualRate / 100 / 12;
  return loanAmount * r / (1 - Math.pow(1 + r, -months));
}

function calculateBorrowingCapacity(monthlyPayment, annualRate, months) {
  if (!monthlyPayment || !months || months <= 0) return 0;
  if (!annualRate || annualRate <= 0) return monthlyPayment * months;
  var r = annualRate / 100 / 12;
  return monthlyPayment * (1 - Math.pow(1 + r, -months)) / r;
}

function calculateDebtRatio(existingCredits, futurePaymentWithInsurance, monthlyIncome) {
  if (!monthlyIncome || monthlyIncome <= 0) return 0;
  return (n(existingCredits) + n(futurePaymentWithInsurance)) / monthlyIncome;
}

function calculateMobilizableDownPayment(availableSavings, familyHelp, protectedEmergency, blockedSavings, minReserve) {
  var result = n(availableSavings) + n(familyHelp) - n(protectedEmergency) - n(blockedSavings) - n(minReserve);
  return Math.max(0, result);
}

function estimateAcquisitionFees(price, propertyType) {
  if (!price || price <= 0) return 0;
  /* Le neuf est en TVA : ses frais restent reduits quel que soit le prix.
     Le seuil bas, lui, corrige le poids des frais fixes sur un petit prix —
     ce qui ne concerne que l'ancien. Teste avant le type, il facturait 10 %
     a un neuf a 60 000 EUR au lieu de 2,5 %.
     Bareme retenu : 7,5 % dans l'ancien, 10 % en dessous de 85 000 EUR,
     2,5 % dans le neuf. */
  if (propertyType === 'neuf' || propertyType === 'vefa') return Math.round(price * NOTARY_RATE_NEUF);
  if (price < PRICE_THRESHOLD_LOW) return Math.round(price * NOTARY_RATE_LOW);
  return Math.round(price * NOTARY_RATE_ANCIEN);
}

/* --- Rendement locatif et cash-flow (fonctions pures) ------------------
   Extraites de recalcLocatif() : elles y etaient melees a des lectures de
   champs et a des animations, donc intestables sans monter un DOM entier.

   Deux notions a ne pas confondre, et c'est tout l'interet de les nommer :
   - le RENDEMENT mesure l'actif. Il ignore le financement (ni mensualite ni
     assurance emprunteur) et se rapporte au cout TOTAL d'acquisition ;
   - le CASH-FLOW mesure ce qui entre et sort du compte chaque mois. Lui
     inclut la mensualite et l'assurance emprunteur.
   Les melanger donne un chiffre credible et faux. */

/* La vacance s'exprime en MOIS de loyer perdus par an. */
function loyerEffectifMensuel(loyerMensuel, vacanceMois) {
  var l = n(loyerMensuel);
  if (l <= 0) return 0;
  var v = Math.min(12, Math.max(0, n(vacanceMois)));
  return l - (l * v / 12);
}

function rendementBrut(loyerMensuel, prixBien) {
  var p = n(prixBien);
  if (p <= 0) return 0;
  return (n(loyerMensuel) * 12) / p * 100;
}

/* Le denominateur est le cout TOTAL : payer 10 000 EUR de frais ne rapporte
   pas un euro de loyer de plus, mais immobilise bien 10 000 EUR. */
function rendementNet(loyerMensuel, chargesExploitMensuelles, coutTotalAcquisition) {
  var c = n(coutTotalAcquisition);
  if (c <= 0) return 0;
  return ((n(loyerMensuel) * 12) - (n(chargesExploitMensuelles) * 12)) / c * 100;
}

function cashFlowMensuel(loyerEffectif, mensualiteCredit, assuranceEmprunteur, chargesExploitMensuelles) {
  return n(loyerEffectif) - (n(mensualiteCredit) + n(assuranceEmprunteur) + n(chargesExploitMensuelles));
}

/* --- Patrimoine a 10 ans : acheter ou placer (fonctions pures) ----------
   Les deux cotes partent de la MEME somme sortie de la poche au jour 1 :
   l'apport. Le credit finance le reste, frais compris. A l'arrivee :
     bien       = valeur du bien - capital restant du
     placement  = apport place
   et celui des deux qui depense le moins chaque mois place la difference.

   Les anciennes versions retiraient l'apport ET les frais du cote du bien,
   puis les creditaient tous les deux au placement : les frais, deja dans le
   credit, comptaient donc trois fois et la conclusion s'inversait. */
function capitalRestantDu(emprunt, tauxAnnuel, dureeAnnees, moisEcoules) {
  var e = n(emprunt), N = n(dureeAnnees) * 12, k = n(moisEcoules);
  if (e <= 0 || N <= 0 || k >= N) return 0;
  var r = n(tauxAnnuel) / 100 / 12;
  if (r <= 0) return e * (1 - k / N);
  var f = Math.pow(1 + r, k);
  return Math.max(0, e * f - calculateMonthlyPayment(e, tauxAnnuel, N) * (f - 1) / r);
}

/* p.prix, p.frais, p.apport, p.taux, p.duree (ans)
   p.assurance, p.charges : par mois, cote proprietaire
   p.loyer(annee)   loyer mensuel de l'annee 0, 1, 2...
   p.sens  'habiter' : ne pas acheter coute un loyer ;
           'louer'   : le bien rapporte ce loyer.                          */
function comparerPatrimoine(p) {
  var ANS = 10, REVALO = 0.01, PLACEMENT = 0.03;
  var prix = n(p.prix), cout = prix + n(p.frais);
  var apport = Math.min(Math.max(0, n(p.apport)), cout);
  var emprunt = cout - apport, N = n(p.duree) * 12;
  var mensualite = calculateMonthlyPayment(emprunt, p.taux, N);
  var rp = Math.pow(1 + PLACEMENT, 1 / 12) - 1;
  var totalMens = 0, totalLoyers = 0, placeBien = 0, placeAutre = 0;

  for (var m = 0; m < ANS * 12; m++) {
    var credit = m < N ? mensualite + n(p.assurance) : 0;
    var loyer = n(p.loyer(Math.floor(m / 12)));
    // Ce que le bien coute de plus par mois que l'autre choix (peut etre < 0).
    var surcout = credit + n(p.charges) - loyer;
    var fin = Math.pow(1 + rp, ANS * 12 - m - 1);
    if (surcout >= 0) placeAutre += surcout * fin; else placeBien += -surcout * fin;
    totalMens += credit; totalLoyers += loyer;
  }

  var valeur = prix * Math.pow(1 + REVALO, ANS);
  var crd = capitalRestantDu(emprunt, p.taux, p.duree, ANS * 12);
  var apportPlace = apport * Math.pow(1 + PLACEMENT, ANS);
  var bien = valeur - crd + placeBien;
  var autre = apportPlace + placeAutre;
  return { apport: apport, emprunt: emprunt, mensualite: mensualite,
           valeur: valeur, crd: crd, placeBien: placeBien, bien: bien,
           apportPlace: apportPlace, placeAutre: placeAutre, autre: autre,
           ecart: bien - autre,
           // Sous 5 % du prix, une hypothese qui bouge d'un demi-point suffit
           // a renverser le resultat : on ne designe pas de gagnant.
           serre: Math.abs(bien - autre) < prix * 0.05,
           totalCredit: totalMens, totalCharges: n(p.charges) * ANS * 12, totalLoyers: totalLoyers };
}

/* --- Reperes d'un projet (fonction pure) --------------------------------
   Remplace un score sur 100 qui donnait des points pour des ecrans existants
   et ne disait a personne quoi faire. Ici, chaque repere est une limite connue,
   comparee au chiffre de la personne :
   - endettement : 35 % des revenus, assurance comprise (regle du HCSF) ;
     en locatif, 70 % du loyer attendu s'ajoutent aux revenus ;
   - duree : 25 ans (meme regle) ;
   - apport : il paie au moins les frais de notaire, que les banques financent rarement ;
   - reserve : l'epargne de precaution fixee dans sa brique reste entiere apres l'achat ;
   - loyer (locatif, a la place de la duree) : il couvre credit et charges.
   ok vaut true, false, ou null quand il manque la donnee.                */
function reperesImmo(p) {
  var L = [];
  function repere(cle, nom, ok, valeur, limite, conseil) {
    L.push({ cle: cle, nom: nom, ok: ok, valeur: ok === null ? 'À renseigner' : valeur, limite: limite, conseil: ok === true ? '' : conseil });
  }
  var revenus = n(p.revenus) + (p.locatif ? n(p.loyer) * 0.7 : 0);
  var taux = revenus > 0 ? Math.round((n(p.credits) + n(p.mensualite) + n(p.assurance)) / revenus * 1000) / 10 : 0;
  var tauxConnu = revenus > 0 && n(p.mensualite) > 0;
  repere('endettement', 'Endettement', tauxConnu ? taux <= 35 : null, fmtPct(taux / 100), '35\u00A0% au plus',
    tauxConnu ? 'Tes crédits prendraient ' + fmtPct(taux / 100) + ' de tes revenus, au-dessus des 35\u00A0% que les banques acceptent.'
              : 'Il manque tes revenus ou le prix du bien pour calculer ton endettement.');
  if (p.locatif) {
    var cf = Math.round(n(p.cashflow)), loue = n(p.loyer) > 0;
    repere('loyer', 'Loyer', loue ? cf >= 0 : null, (cf < 0 ? '– ' : '+ ') + fmt(Math.abs(cf)) + '/mois', 'il couvre tout',
      loue ? 'Le loyer ne couvre pas le crédit et les charges : tu ajouterais ' + fmt(-cf) + ' par mois.' : 'Il manque le loyer attendu.');
  } else {
    repere('duree', 'Durée', n(p.duree) > 0 ? n(p.duree) <= 25 : null, n(p.duree) + ' ans', '25 ans au plus',
      n(p.duree) > 0 ? 'Un prêt de ' + n(p.duree) + ' ans dépasse la limite habituelle de 25 ans.' : 'Il manque la durée du prêt.');
  }
  var frais = n(p.frais), apport = n(p.apport);
  repere('apport', 'Apport', frais > 0 ? apport >= frais : null, fmt(apport), frais > 0 ? 'frais : ' + fmt(frais) : 'il paie les frais',
    frais > 0 ? 'Il te manque ' + fmt(frais - apport) + ' pour payer les frais de notaire avec ton apport.' : 'Il manque le prix du bien pour estimer les frais.');
  var cible = n(p.reserveCible), reserve = n(p.reserve);
  repere('reserve', 'Réserve', cible > 0 ? reserve >= cible : null, fmt(reserve), cible > 0 ? 'objectif : ' + fmt(cible) : 'trois mois de charges',
    cible > 0 ? 'Il manque ' + fmt(cible - reserve) + ' à ton épargne de précaution.' : 'Ton épargne de précaution n’est pas encore calculée.');
  var atteints = L.filter(function (r) { return r.ok === true; }).length;
  return { liste: L, atteints: atteints, total: L.length,
           verdict: ['Le projet ne tient pas encore.', 'Trois points à régler.', 'Deux points à régler.', 'Un seul point à régler.', 'Ton projet passe les quatre repères.'][atteints],
           statut: atteints + ' repère' + (atteints > 1 ? 's' : '') + ' sur ' + L.length };
}

/* Ecran de diagnostic, commun aux deux briques immobilieres. */
function afficherReperes(r) {
  var el = function (id) { return document.getElementById(id); };
  el('s8-score-num').textContent = r.atteints;
  el('s8-score-base').textContent = 'sur ' + r.total;
  el('s8-score-ring-wrap').setAttribute('aria-label', r.statut);
  var tour = 2 * Math.PI * 60;
  requestAnimationFrame(function () { el('s8-score-ring-fill').style.strokeDashoffset = tour * (1 - r.atteints / r.total); });
  el('s8-score-verdict').textContent = r.verdict;
  el('s8-score-desc').textContent = r.atteints === r.total
    ? 'Tu peux commencer les visites et demander un accord de principe à ta banque.'
    : r.liste.map(function (x) { return x.conseil; }).filter(Boolean).join(' ');
  var hote = el('s8-subscores');
  hote.innerHTML = '';
  r.liste.forEach(function (x) {
    var d = document.createElement('div');
    d.className = 's8-subscore ' + (x.ok === true ? 'ok' : x.ok === false ? 'low' : 'mid');
    [['label', x.nom], ['val', x.valeur], ['repere', x.limite]].forEach(function (c) {
      var e = document.createElement('div'); e.className = 's8-subscore-' + c[0]; e.textContent = c[1]; d.appendChild(e);
    });
    hote.appendChild(d);
  });
}

/* --- Helpers numeriques / formatage --- */
function n(v) { var x = parseFloat(v); return isNaN(x) ? 0 : x; }
function fmt(v) {
  if (v === null || v === undefined || isNaN(v)) return '--';
  /* Substitution volontaire de l'espace fine (U+202F) par l'insecable
     ordinaire : la fine mesure 0,108 em en Fraunces et disparait sous
     20 px. Fait ici et non via shared.js : ce module est aussi charge seul
     par sa suite de tests. */
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 })
    .format(v).replace(/\u202F/g, '\u00A0');
}
function fmtPct(v) { return String(Math.round(v * 1000) / 10).replace('.', ',') + '\u00A0%'; }
