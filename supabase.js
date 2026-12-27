// ═══════════════════════════════════════════════════════════════════
// FUNDAMENTALS — Supabase data layer
// Remplace l'ancien _STORE / localStorage / hash-encoding
// ═══════════════════════════════════════════════════════════════════

const SUPABASE_URL = 'https://neosldggtcaqbumzpwes.supabase.co';
// Cle publique : faite pour etre visible, elle n'ouvre que ce que schema.sql autorise.
const SUPABASE_KEY = 'sb_publishable_4BDKcXuRUXJldCrVgi-B3w_8xpTcIUA';

// SDK Supabase v2 (chargé via CDN dans chaque page HTML)
// window.supabase doit être disponible avant ce script
let _sb = null;

function getClient() {
  if (_sb) return _sb;
  if (!window.supabase) {
    console.error('[Fund] Supabase SDK non chargé');
    return null;
  }
  _sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'fund_auth'
    }
  });
  return _sb;
}

// ─── AUTH ──────────────────────────────────────────────────────────

let _session = null;   // derniere session lue, pour envoyerAvantSortie()

async function getSession() {
  const sb = getClient(); if (!sb) return null;
  const { data } = await sb.auth.getSession();
  _session = data?.session || null;
  return _session;
}

async function getCurrentUser() {
  const session = await getSession();
  return session?.user || null;
}

async function signInWithEmail(email, password) {
  const sb = getClient(); if (!sb) return { error: 'SDK manquant' };
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return { user: data?.user, session: data?.session, error: error?.message };
}

async function signUpWithEmail(email, password) {
  const sb = getClient(); if (!sb) return { error: 'SDK manquant' };
  const { data, error } = await sb.auth.signUp({ email, password });
  return { user: data?.user, error: error?.message };
}

async function signInWithGoogle() {
  const sb = getClient(); if (!sb) return;
  await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + '/index.html' }
  });
}

// Envoie le lien de reinitialisation. Il ramene sur auth.html, qui affiche
// alors le formulaire de nouveau mot de passe.
async function sendPasswordReset(email) {
  const sb = getClient(); if (!sb) return { error: 'SDK manquant' };
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + '/auth.html'
  });
  return { error: error?.message };
}

async function updatePassword(password) {
  const sb = getClient(); if (!sb) return { error: 'SDK manquant' };
  const { error } = await sb.auth.updateUser({ password });
  return { error: error?.message };
}

async function signOut() {
  const sb = getClient(); if (!sb) return;
  await ecrituresTerminees();   // rien de ce qui vient d'etre saisi ne se perd
  await sb.auth.signOut();
  clearAnonDraft();   // navigateur partagé : aucun résidu d'essai
  window.location.href = 'auth.html';
}

// Redirige vers auth.html si non connecté (à appeler en haut de chaque page protégée)
async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    window.location.href = 'auth.html?next=' + encodeURIComponent(window.location.pathname + window.location.search);
    return null;
  }
  return user;
}

// ─── ÉCRITURES : UNE SEULE FILE ────────────────────────────────────
// Toutes les ecritures passent ici, l'une apres l'autre. Trois raisons :
//   - l'ordre : une sauvegarde d'ecran partie avant la fin d'une brique ne
//     peut plus arriver apres elle et remettre l'ancien etat ;
//   - la frappe : dix saisies d'affilee ne font qu'un envoi, le dernier ;
//   - la sortie : une page peut attendre ecrituresTerminees() avant de
//     changer d'adresse, au lieu d'esperer que 300 ms suffiront.
let _file = Promise.resolve();
const _enAttente = {};          // cle -> { valeur, promesse } pas encore partie
const _aConfirmer = {};         // cle -> derniere valeur dont la base n'a pas encore accuse reception
const DELAI_ECRITURE = 12000;   // un appel qui ne repond jamais ne bloque pas la file

function _enFile(cle, valeur, ecrire) {
  // L'objet recu continue de vivre dans la page : on en garde une copie.
  const copie = JSON.parse(JSON.stringify(valeur === undefined ? null : valeur));
  const deja = _enAttente[cle];
  if (deja) { _aConfirmer[cle] = deja.valeur = Object.assign({}, deja.valeur, copie); return deja.promesse; }
  const lot = { valeur: copie, promesse: null };
  _aConfirmer[cle] = copie;
  _enAttente[cle] = lot;
  lot.promesse = _file.then(function () {
    delete _enAttente[cle];
    return Promise.race([
      Promise.resolve().then(function () { return ecrire(lot.valeur); }),
      new Promise(function (r) { setTimeout(function () { r({ error: 'délai dépassé' }); }, DELAI_ECRITURE); })
    ]);
  }).catch(function (e) { return { error: (e && e.message) || String(e) }; })
    .then(function (r) {
      if (_aConfirmer[cle] === lot.valeur) delete _aConfirmer[cle];
      _signalerEcriture(r && r.error);
      return r || {};
    });
  _file = lot.promesse;
  return lot.promesse;
}

// Resolue quand tout ce qui etait en file est parti (ou apres `ms`).
function ecrituresTerminees(ms) {
  return Promise.race([
    _file.then(function () { return true; }),
    new Promise(function (r) { setTimeout(function () { r(false); }, ms || 8000); })
  ]);
}

// La page se ferme : le navigateur n'attend ni la file, ni le SDK. On envoie
// donc tout de suite, sans intermediaire, la derniere saisie des briques.
// keepalive laisse la requete aller au bout une fois la page fermee. Si la
// page survit, la file renverra la meme ligne : sans effet.
function envoyerAvantSortie() {
  if (!_session) return;
  Object.keys(_aConfirmer).forEach(function (cle) {
    if (cle.indexOf('brique:') !== 0) return;
    const corps = JSON.stringify({ ..._aConfirmer[cle], user_id: _session.user.id, brick_id: cle.slice(7) });
    fetch(SUPABASE_URL + '/rest/v1/brick_data?on_conflict=user_id,brick_id', {
      method: 'POST',
      keepalive: corps.length < 20000,   // au-dela, le navigateur refuserait l'envoi
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + _session.access_token,
                 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: corps
    }).catch(function () {});
  });
}

// Une sauvegarde qui echoue se dit. shared.js affiche le message, et le
// retire des qu'une ecriture repasse.
function _signalerEcriture(erreur) {
  if (erreur) console.warn('[Fund] enregistrement refusé :', erreur);
  try {
    if (_hasSession() && typeof avertirEnregistrement === 'function') avertirEnregistrement(!!erreur);
  } catch (e) {}
}

// Ce qui a ete relu depuis le compte sur cette page. On n'ecrit jamais
// par-dessus un parcours ou une brique qu'on n'a pas reussi a relire.
const _lu = { dashboard: false, complement: false, briques: {} };

// ─── PROFIL ────────────────────────────────────────────────────────
// Colonnes reelles de public.profiles (schema.sql).
// PostgREST refuse la ligne ENTIERE des qu'un champ est inconnu ou qu'une
// valeur n'a pas le bon type : un « mars 2027 » dans une colonne date
// suffisait a perdre tout le profil. Ce qui ne rentre pas dans une colonne
// est donc range a part, dans brick_data sous l'identifiant « _profil ».
// sauvegarde.test.html verifie que cette liste suit schema.sql.
const PROFIL_COLONNES = {
  id:'texte', age_group:'texte', status_pro:'texte', revenu_sentiment:'texte',
  stress_budget:'entier', logement_situation:'texte', logement_projet:'texte',
  objectifs:'liste', dettes_types:'liste', retards_paiement:'texte',
  produits_detenu:'liste', confort_numerique:'texte', fraude_experience:'texte',
  urgence_principale:'texte', briques_recommandees:'liste',
  montant_livrets:'nombre', montant_assurance_vie:'nombre', epargne_liquide_total:'nombre',
  completed_at:'date', created_at:'date', updated_at:'date',
  revenus_nets_mensuel:'nombre', aides_mensuelles:'nombre', charges_fixes_total:'nombre',
  depenses_variables_total:'nombre', reste_a_vivre:'nombre', engagement_budget:'json',
  abonnements_mensuel:'nombre', credits_mensuel:'nombre',
  decouvert_jours_mois:'entier', decouvert_montant_max:'nombre', decouvert_frais_type:'texte',
  decouvert_cout_mensuel:'nombre', decouvert_plan_choisi:'texte',
  decouvert_engagement_jours:'entier', decouvert_alerte_seuil:'nombre',
  bnpl_mensualite_total:'nombre', bnpl_engagement_count:'entier', bnpl_date_liberation:'date',
  bnpl_strategie_choisie:'texte', bnpl_taux_effort:'nombre',
  charges_vitales_total:'nombre', fonds_urgence_objectif:'nombre', fonds_urgence_actuel:'nombre',
  fonds_urgence_rythme_mensuel:'nombre', fonds_urgence_source:'texte',
  fonds_urgence_date_estimee:'date',
  banque_type:'texte', notifications_activees:'booleen', abonnements_verifies:'booleen'
};
const COMPLEMENT_PROFIL = '_profil';
let _complement = {};

function _convient(type, v) {
  if (v === null) return true;
  switch (type) {
    case 'texte':   return typeof v === 'string' || typeof v === 'number';
    case 'nombre':  return typeof v === 'number' && isFinite(v);
    case 'entier':  return Number.isInteger(v);
    case 'booleen': return typeof v === 'boolean';
    case 'liste':   return Array.isArray(v);
    case 'date':    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !isNaN(Date.parse(v));
    default:        return true;
  }
}

function trierProfil(profil) {
  const colonnes = {}, complement = {};
  Object.keys(profil || {}).forEach(function (k) {
    const v = profil[k];
    if (v === undefined) return;
    if (PROFIL_COLONNES[k] && _convient(PROFIL_COLONNES[k], v)) colonnes[k] = v;
    else complement[k] = v;
  });
  return { colonnes, complement };
}

function saveProfile(profileData) {
  return _enFile('profil', profileData, async function (profil) {
    const user = await getCurrentUser(); if (!user) return { error: 'Non connecté' };
    const sb = getClient();
    const { colonnes, complement } = trierProfil(profil);

    const { error } = await sb.from('profiles').upsert({ ...colonnes, id: user.id });
    if (error) return { error: error.message };

    if (!_lu.complement) {
      const r = await _lireBrique(user, COMPLEMENT_PROFIL);
      if (r.error) return { error: r.error };
      _complement = (r.ligne && r.ligne.data) || {};
      _lu.complement = true;
    }
    const suivant = { ..._complement, ...complement };
    // Une valeur qui rentre desormais dans sa colonne n'a plus a etre a part.
    Object.keys(colonnes).forEach(function (k) { delete suivant[k]; });
    if (JSON.stringify(suivant) === JSON.stringify(_complement)) return {};
    const { error: e2 } = await sb.from('brick_data').upsert({
      user_id: user.id, brick_id: COMPLEMENT_PROFIL, data: suivant
    }, { onConflict: 'user_id,brick_id' });
    if (e2) return { error: e2.message };
    _complement = suivant;
    return {};
  });
}

async function _lireLigne(table, colonne) {
  const user = await getCurrentUser(); if (!user) return { ligne: null, error: 'Non connecté' };
  const { data, error } = await getClient().from(table).select('*').eq(colonne, user.id).maybeSingle();
  if (error) console.error('[Fund] lecture ' + table + ' :', error.message);
  return { ligne: data || null, error: error ? error.message : null };
}

async function _lireBrique(user, brickId) {
  const { data, error } = await getClient().from('brick_data').select('*')
    .eq('user_id', user.id).eq('brick_id', brickId).maybeSingle();
  return { ligne: data || null, error: error ? error.message : null };
}

async function loadProfile() {
  return (await _lireLigne('profiles', 'id')).ligne;
}

// ─── DASHBOARD ─────────────────────────────────────────────────────

function saveDashboard(dashData) {
  return _enFile('dashboard', dashData, async function (dash) {
    const user = await getCurrentUser(); if (!user) return { error: 'Non connecté' };
    if (!_lu.dashboard) {
      const r = await _lireLigne('user_dashboard', 'user_id');
      if (r.error) return { error: r.error };
      if (r.ligne && Array.isArray(r.ligne.briques) && r.ligne.briques.length) {
        return { error: 'parcours existant non relu : écriture refusée' };
      }
      _lu.dashboard = true;
    }
    const { error } = await getClient().from('user_dashboard').upsert({
      ...dash,
      user_id: user.id,
      derniere_activite: new Date().toISOString()
    }, { onConflict: 'user_id' });
    return { error: error?.message };
  });
}

async function loadDashboard() {
  const r = await _lireLigne('user_dashboard', 'user_id');
  if (!r.error) _lu.dashboard = true;
  return r.ligne;
}

// ─── BRICK DATA ────────────────────────────────────────────────────
// Une ligne par brique. `completed` ne s'ecrit qu'a la fin : rouvrir une
// brique terminee ne doit pas la faire redevenir « en cours ».

function noterBriqueLue(brickId, ligne, erreur) {
  _lu.briques[brickId] = erreur
    ? { etat: 'echec' }
    : { etat: 'ok', terminee: !!(ligne && ligne.completed), data: (ligne && ligne.data) || {} };
}

function _ecrireBrique(brickId, champs) {
  return _enFile('brique:' + brickId, champs, async function (ligne) {
    const user = await getCurrentUser(); if (!user) return { error: 'Non connecté' };
    const { error } = await getClient().from('brick_data').upsert({
      ...ligne, user_id: user.id, brick_id: brickId
    }, { onConflict: 'user_id,brick_id' });
    return { error: error?.message };
  });
}

// Fin de brique : l'etat final remplace ce qui precedait.
function saveBrickData(brickId, brickData, completed = false, ecran) {
  const champs = { data: brickData || {} };
  if (completed) {
    champs.completed = true;
    _lu.briques[brickId] = { etat: 'ok', terminee: true, data: champs.data };
  }
  if (ecran !== undefined) champs.screen_courant = ecran;
  return _ecrireBrique(brickId, champs);
}

// En cours de route. Trois regles :
//   - tant que la brique n'a pas ete relue, on n'ecrit pas : la page affiche
//     encore un formulaire vide, qui effacerait la saisie precedente ;
//   - si la relecture a echoue, on la retente, et on n'ecrit que si le
//     compte n'avait rien a perdre ;
//   - une brique deja terminee garde ses resultats : la nouvelle saisie les
//     complete, elle ne les efface pas.
async function saveBrickProgress(brickId, ecran, brickData) {
  let lu = _lu.briques[brickId];
  if (!lu) return { error: null, ignore: true };
  if (lu.etat === 'echec') {
    const user = await getCurrentUser(); if (!user) return { error: 'Non connecté' };
    const r = await _lireBrique(user, brickId);
    if (r.error) { _signalerEcriture(r.error); return { error: r.error }; }
    if (r.ligne) lu = _lu.briques[brickId] = { etat: 'protege' };
    else { noterBriqueLue(brickId, null); lu = _lu.briques[brickId]; }
  }
  if (lu.etat === 'protege') {
    const e = 'saisie précédente non relue : écriture refusée';
    _signalerEcriture(e);
    return { error: e };
  }

  let data = brickData || {};
  if (lu.terminee) {
    data = { ...lu.data };
    Object.keys(brickData || {}).forEach(function (k) {
      if (brickData[k] !== null && brickData[k] !== undefined) data[k] = brickData[k];
    });
    return _ecrireBrique(brickId, { data });   // l'ecran de fin reste l'ecran de fin
  }
  return _ecrireBrique(brickId, { data, screen_courant: ecran });
}

async function loadBrickData(brickId) {
  const user = await getCurrentUser(); if (!user) return null;
  const r = await _lireBrique(user, brickId);
  if (r.error) console.error('[Fund] loadBrickData error:', r.error);
  return (r.ligne && r.ligne.data) || null;
}

// ─── FEEDBACK ──────────────────────────────────────────────────────

async function submitFeedback(page, rating, message, meta) {
  const sb = getClient(); if (!sb) return;
  const user = await getCurrentUser();
  meta = meta || {};
  const { error } = await sb.from('feedbacks').insert({
    user_id: user?.id || null,
    page,
    rating,
    message,
    user_agent: navigator.userAgent,
    theme: meta.theme || null,
    device: meta.device || null,
    screen: meta.screen || null,
    path: meta.path || null,
    console_error: meta.consoleError || null
  });
  if (error) console.error('[Fund] submitFeedback error:', error.message);
  return { error: error?.message };
}

// ─── SUPERVISION ───────────────────────────────────────────────────

/* Remontee d une erreur JavaScript. Volontairement SANS user_id : une
   erreur decrit du code, pas une personne, et la table n a aucune
   politique de lecture cote navigateur.

   Ne leve jamais : si la table n existe pas encore, si Supabase est
   injoignable ou si la cle est refusee, on avale. Un collecteur qui casse
   la page serait pire que pas de collecteur. */
async function logJsError(err) {
  try {
    const sb = getClient(); if (!sb) return;
    await sb.from('js_errors').insert({
      signature: err.signature,
      message: err.message,
      fichier: err.fichier || null,
      ligne: err.ligne || null,
      colonne: err.colonne || null,
      pile: err.pile || null,
      chemin: err.chemin || null,
      brique: err.brique || null,
      ecran: err.ecran || null,
      theme: err.theme || null,
      appareil: err.appareil || null,
      navigateur: err.navigateur || null,
      version: err.version || null
    });
  } catch (e) {
    /* silence volontaire */
  }
}

// ─── RESET ─────────────────────────────────────────────────────────
async function resetUserData() {
  const user = await getCurrentUser();
  if (!user) return;
  const sb = getClient();
  await ecrituresTerminees();   // une ecriture en retard recreerait la ligne effacee
  // Un refus se dit : la page ne doit pas annoncer « supprime » si ce n'est
  // pas le cas. On s'arrete avant de vider le navigateur.
  const refus = (await Promise.all([
    sb.from('user_dashboard').delete().eq('user_id', user.id),
    sb.from('brick_data').delete().eq('user_id', user.id),
    sb.from('profiles').delete().eq('id', user.id)
  ])).find(function (r) { return r.error; });
  if (refus) throw new Error(refus.error.message);
  _oublierNavigateur();
}

// Supprime le compte lui-meme, et tout ce qui en depend (schema.sql, §8).
async function supprimerCompte() {
  const sb = getClient(); if (!sb) throw new Error('SDK manquant');
  await ecrituresTerminees();
  const { error } = await sb.rpc('supprimer_mon_compte');
  if (error) throw new Error(error.message);
  _oublierNavigateur();
  clearAnonDraft();
  // Le compte n'existe plus : on ferme la session ici, sans l'annoncer au serveur.
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  try { localStorage.removeItem('fund_auth'); } catch (e) {}
}

function _oublierNavigateur() {
  Object.keys(_MEM).forEach(function(k) { delete _MEM[k]; });
  _complement = {};
  _lu.briques = {};

  // ── Balayage complet du stockage du navigateur ────────────────
  // Auparavant on ne retirait que trois drapeaux : tout ce qu'une brique
  // avait pu ecrire sous fund_* survivait a « supprimer definitivement
  // mes donnees ». Sur un ordinateur partage, les montants de dettes ou
  // de revenus restaient lisibles par la personne suivante — alors que
  // la politique de confidentialite promet le contraire.
  //
  // On balaie donc par prefixe plutot que par liste : une brique ajoutee
  // demain sera couverte sans qu'on ait a y penser.
  //
  // DEUX EXCEPTIONS, deliberees :
  //   fund_auth          jeton de session Supabase. executeDelete
  //                      renvoie vers auth.html en gardant la personne
  //                      connectee ; le retirer la deconnecterait.
  //   fundamental-theme  preference d'affichage, pas une donnee
  //                      personnelle. L'effacer surprendrait sans rien
  //                      proteger.
  var EPARGNES = ['fund_auth', 'fundamental-theme'];
  var AUTRES = ['welcome_modal_seen', 'ppb_added_from_budget',
                'immo_banner_import_dismissed', 'immo_locatif_banner_import_dismissed',
                'fund-sankey-hint-seen', 'fund_theme'];
  try {
    var aRetirer = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      if (EPARGNES.indexOf(k) !== -1) continue;
      if (k.indexOf('fund_') === 0 || AUTRES.indexOf(k) !== -1) aRetirer.push(k);
    }
    aRetirer.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
  } catch (e) {}
  try {
    var sRetirer = [];
    for (var j = 0; j < sessionStorage.length; j++) {
      var sk = sessionStorage.key(j);
      if (sk) sRetirer.push(sk);
    }
    sRetirer.forEach(function (k) { try { sessionStorage.removeItem(k); } catch (e) {} });
  } catch (e) {}
}

// ─── COMPAT : wrappers sync pour le code existant ──────────────────
// Ces fonctions permettent de migrer progressivement sans tout casser.
// Elles font un double write : Supabase (async) + mémoire (sync).

const _MEM = {};

// ─── BROUILLON ANONYME ─────────────────────────────────────────────
// Sans session, Supabase refuse d'écrire et _MEM est vidé à chaque
// navigation : le travail d'un visiteur non connecté serait perdu.
// On le persiste donc en local, sous des clés préfixées, strictement
// cloisonnées des données d'un compte.
//
// Avec session : comportement inchangé (mémoire + Supabase, aucune
// écriture locale). C'est ce cloisonnement qui garantit qu'un essai
// anonyme ne peut pas contaminer un compte, ni l'inverse.
const _AUTH_KEY   = 'fund_auth';    // storageKey du client Supabase (voir getClient)
const _ANON_PREFIX = 'fund_anon_';

// Indice synchrone de session : la présence du jeton Supabase en stockage
// local. Les fonctions ci-dessous sont synchrones et ne peuvent pas
// attendre getCurrentUser().
function _hasSession() {
  try { return !!localStorage.getItem(_AUTH_KEY); } catch (e) { return false; }
}

function saveToStorage(key, val) {
  _MEM[key] = val;
  if (_hasSession()) {
    // Async write to Supabase selon la clé
    if (key === 'fund_profil')     saveProfile(val).catch(() => {});
    if (key === 'fund_dashboard')  saveDashboard(val).catch(() => {});
  } else {
    try {
      localStorage.setItem(_ANON_PREFIX + key, JSON.stringify(val));
      // Horodatage : un parcours construit il y a trois semaines sur un
      // navigateur partage n'a pas a s'annoncer comme « en attente ».
      localStorage.setItem(_ANON_PREFIX + 'ts', String(Date.now()));
    } catch (e) {}
  }
}

// Age du brouillon anonyme, en millisecondes. Infinity s'il n'est pas
// horodate (brouillon anterieur a cette regle) ou absent.
function anonDraftAge() {
  try {
    var t = parseInt(localStorage.getItem(_ANON_PREFIX + 'ts'), 10);
    return t ? Date.now() - t : Infinity;
  } catch (e) { return Infinity; }
}

function loadFromStorage(key) {
  if (_MEM[key]) return _MEM[key];
  if (!_hasSession()) {
    try {
      const raw = localStorage.getItem(_ANON_PREFIX + key);
      if (raw) { const v = JSON.parse(raw); _MEM[key] = v; return v; }
    } catch (e) {}
  }
  return _MEM[key] || null;
}

// ─── MIGRATION DU BROUILLON VERS LE COMPTE ─────────────────────────
function readAnonDraft() {
  const out = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(_ANON_PREFIX) === 0) {
        try { out[k.slice(_ANON_PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      }
    }
  } catch (e) {}
  return out;
}

function hasAnonDraft() {
  const d = readAnonDraft();
  return !!(d.fund_profil || d.fund_dashboard);
}

function clearAnonDraft() {
  try {
    const aSupprimer = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(_ANON_PREFIX) === 0) aSupprimer.push(k);
    }
    aSupprimer.forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) {}
}

// Pousse le brouillon vers le compte — jamais l'inverse, et jamais
// par-dessus un compte qui a déjà un parcours.
async function migrateAnonDraft() {
  const user = await getCurrentUser();
  if (!user) return { migre: false, raison: 'pas de session' };
  const draft = readAnonDraft();
  if (!draft.fund_profil && !draft.fund_dashboard) return { migre: false, raison: 'aucun brouillon' };   // 'ts' seul ne compte pas

  // Compte illisible : on n'ecrit rien et on garde le brouillon pour la
  // prochaine page, plutot que de prendre un compte plein pour un compte neuf.
  const lu = await _lireLigne('profiles', 'id');
  if (lu.error) return { migre: false, raison: 'compte illisible' };
  const existant = lu.ligne;
  if (existant && existant.briques_recommandees && existant.briques_recommandees.length) {
    // Ce brouillon ne sera jamais rattachable : le compte a deja son
    // parcours. Le garder le ferait re-declencher a chaque page, sans
    // jamais servir — on le solde apres avoir prevenu l'utilisateur.
    clearAnonDraft();
    return { migre: false, raison: 'compte deja pourvu' };
  }

  if (draft.fund_profil) {
    _MEM['fund_profil'] = draft.fund_profil;
    const r = await saveProfile(draft.fund_profil);
    if (r.error) return { migre: false, raison: 'enregistrement refuse' };   // brouillon garde
  }
  if (draft.fund_dashboard) {
    _MEM['fund_dashboard'] = draft.fund_dashboard;
    await saveDashboard(draft.fund_dashboard);   // refuse seul d'ecraser un parcours existant
  }
  clearAnonDraft();
  return { migre: true };
}

// Charge les données du compte au démarrage de la page et remplit _MEM.
//
//   fund_brick_<id>    brique TERMINEE : ses resultats, que les autres
//                      briques et le tableau de bord peuvent reprendre ;
//   fund_encours_<id>  brique commencee : une saisie partielle, reservee a
//                      la brique elle-meme. Un budget ou seul le revenu est
//                      saisi ne doit pas s'afficher « Confortable ».
//
// `ok` vaut false si une lecture a echoue : a l'appelant de ne pas prendre
// un compte illisible pour un compte vide.
async function hydrateFromSupabase() {
  await ecrituresTerminees();   // sinon on relirait l'etat d'avant la derniere saisie
  const user = await getCurrentUser();
  if (!user) return { profil: null, dash: null, ok: false };

  const [p, d, b] = await Promise.all([
    _lireLigne('profiles', 'id'),
    _lireLigne('user_dashboard', 'user_id'),
    getClient().from('brick_data').select('brick_id, data, completed, screen_courant').eq('user_id', user.id)
  ]);
  let profil = p.ligne;
  const dash = d.ligne;
  if (!d.error) _lu.dashboard = true;

  if (!b.error) {
    const lignes = b.data || [];
    const extra = lignes.find(l => l.brick_id === COMPLEMENT_PROFIL);
    _complement = (extra && extra.data) || {};
    _lu.complement = true;
    if (profil) profil = { ...profil, ..._complement };
    lignes.forEach(l => {
      if (l.brick_id === COMPLEMENT_PROFIL) return;
      _MEM[(l.completed ? 'fund_brick_' : 'fund_encours_') + l.brick_id] = {
        screen: l.screen_courant || 0,
        data: l.data || {},
        completed: !!l.completed,
        ts: Date.now()
      };
    });
  } else {
    console.error('[Fund] lecture brick_data :', b.error.message);
  }

  if (profil) _MEM['fund_profil'] = profil;
  if (dash)   _MEM['fund_dashboard'] = dash;
  return { profil, dash, ok: !p.error && !d.error && !b.error };
}
