(function () {
  'use strict';

  var NOM_CACHE = 'essai-v1';
  var NB_FICHIERS_ATTENDUS = 6; // même liste que dans sw.js (hors sw.js lui-même)

  function $(id) { return document.getElementById(id); }
  function texte(id, valeur) { var e = $(id); if (e) { e.textContent = valeur; } }
  function oui(b) { return b ? 'oui' : 'non'; }
  function dateFr(ms) { return new Date(ms).toLocaleString('fr-FR'); }

  function enLigne() { return navigator.onLine !== false; }
  function modeApplication() {
    var a = navigator.standalone === true;
    var b = false;
    try { b = window.matchMedia('(display-mode: standalone)').matches; } catch (e) { b = false; }
    return a || b;
  }

  /* ---------- État ---------- */

  function majHttps() {
    texte('etat-https', oui(location.protocol === 'https:' && window.isSecureContext === true));
  }
  function majStandalone() { texte('etat-standalone', oui(modeApplication())); }
  function majConnexion() { texte('etat-connexion', enLigne() ? 'en ligne' : 'hors ligne'); }

  function majSw() {
    if (!('serviceWorker' in navigator)) { texte('etat-sw', 'non'); return; }
    navigator.serviceWorker.getRegistration().then(function (reg) {
      if (!reg) { texte('etat-sw', 'non'); return; }
      if (reg.active && navigator.serviceWorker.controller) { texte('etat-sw', 'oui'); }
      else if (reg.active && reg.active.state === 'activated') { texte('etat-sw', 'oui'); }
      else { texte('etat-sw', 'en cours'); }
    }).catch(function () { texte('etat-sw', 'non'); });
  }

  function majCache() {
    if (!('caches' in window)) { texte('etat-cache', '0 sur ' + NB_FICHIERS_ATTENDUS + ' (cache indisponible)'); return; }
    caches.open(NOM_CACHE).then(function (c) { return c.keys(); }).then(function (cles) {
      texte('etat-cache', cles.length + ' sur ' + NB_FICHIERS_ATTENDUS);
    }).catch(function () { texte('etat-cache', 'erreur de lecture du cache'); });
  }

  function majPersistant() {
    if (!(navigator.storage && navigator.storage.persisted)) { texte('etat-persistant', 'inconnu'); return; }
    navigator.storage.persisted().then(function (p) { texte('etat-persistant', oui(p)); })
      .catch(function () { texte('etat-persistant', 'inconnu'); });
  }

  function majEspace() {
    if (!(navigator.storage && navigator.storage.estimate)) { texte('etat-espace', 'inconnu'); return; }
    navigator.storage.estimate().then(function (r) {
      var mo = function (o) { return (o / 1048576).toFixed(2).replace('.', ',') + ' Mo'; };
      var s = mo(r.usage || 0);
      if (r.quota) { s += ' sur ' + mo(r.quota); }
      texte('etat-espace', s);
    }).catch(function () { texte('etat-espace', 'inconnu'); });
  }

  function majEtat() {
    texte('etat-version', 'v1');
    majHttps(); majStandalone(); majConnexion();
    majSw(); majCache(); majPersistant(); majEspace();
    texte('etat-barcode', ('BarcodeDetector' in window) ? 'disponible' : 'indisponible');
    texte('etat-camera', (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) ? 'disponible' : 'indisponible');
  }

  /* ---------- Service worker ---------- */

  function enregistrerSw() {
    if (!('serviceWorker' in navigator)) { return; }
    navigator.serviceWorker.register('sw.js').then(function () {
      majSw();
      return navigator.serviceWorker.ready;
    }).then(function () {
      majSw(); majCache();
      setTimeout(function () { majSw(); majCache(); majEspace(); }, 1500);
    }).catch(function (e) {
      texte('etat-sw', 'non');
      texte('msg-donnees', 'Service worker : échec (' + (e && e.name ? e.name : 'erreur') + ').');
    });
    navigator.serviceWorker.addEventListener('controllerchange', function () { majSw(); majCache(); });
  }

  /* ---------- Données locales (IndexedDB) ---------- */

  var db = null;

  function ouvrirBase() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('indisponible')); return; }
      var req;
      try { req = indexedDB.open('essai', 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('ouvertures')) { d.createObjectStore('ouvertures', { autoIncrement: true }); }
        if (!d.objectStoreNames.contains('notes')) { d.createObjectStore('notes', { autoIncrement: true }); }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('erreur')); };
      req.onblocked = function () { reject(new Error('base bloquée')); };
    });
  }

  function transaction(magasin, mode, action) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(magasin, mode);
      var resultat;
      var req = action(tx.objectStore(magasin));
      if (req) { req.onsuccess = function () { resultat = req.result; }; }
      tx.oncomplete = function () { resolve(resultat); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('transaction annulée')); };
    });
  }

  function erreurDonnees(e) {
    texte('msg-donnees', 'Données locales indisponibles : ' + (e && e.message ? e.message : 'erreur') + '. Le reste de la page fonctionne.');
  }

  function afficherDonnees() {
    return Promise.all([
      transaction('ouvertures', 'readonly', function (s) { return s.getAll(); }),
      transaction('notes', 'readonly', function (s) { return s.count(); })
    ]).then(function (r) {
      var liste = r[0] || [];
      texte('nb-ouvertures', String(liste.length));
      texte('premiere', liste.length ? dateFr(liste[0].t) : '—');
      texte('derniere', liste.length > 1 ? dateFr(liste[liste.length - 2].t) : '—');
      texte('nb-notes', String(r[1]));
      var ul = $('liste-entrees');
      ul.textContent = '';
      liste.slice(-5).reverse().forEach(function (o) {
        var li = document.createElement('li');
        li.textContent = dateFr(o.t) + ' — ' + (o.enLigne ? 'en ligne' : 'hors ligne') + ' — application : ' + oui(o.app);
        ul.appendChild(li);
      });
      if (!liste.length) {
        var vide = document.createElement('li');
        vide.textContent = 'aucune entrée';
        ul.appendChild(vide);
      }
    });
  }

  function initDonnees() {
    ouvrirBase().then(function (d) {
      db = d;
      return transaction('ouvertures', 'readwrite', function (s) {
        return s.add({ t: Date.now(), enLigne: enLigne(), app: modeApplication() });
      });
    }).then(afficherDonnees).then(majEspace).catch(erreurDonnees);
  }

  function ecrireNote() {
    if (!db) { texte('msg-donnees', 'Données locales indisponibles.'); return; }
    transaction('notes', 'readonly', function (s) { return s.count(); }).then(function (n) {
      var k = n + 1;
      return transaction('notes', 'readwrite', function (s) { return s.add({ t: Date.now(), texte: 'note fictive n° ' + k }); })
        .then(function () { texte('msg-donnees', 'note fictive n° ' + k + ' écrite.'); });
    }).then(afficherDonnees).then(majEspace).catch(erreurDonnees);
  }

  function effacer() {
    if (!db) { texte('msg-donnees', 'Données locales indisponibles.'); return; }
    transaction('ouvertures', 'readwrite', function (s) { return s.clear(); }).then(function () {
      return transaction('notes', 'readwrite', function (s) { return s.clear(); });
    }).then(function () { texte('msg-donnees', 'Données de l\'essai effacées (le cache n\'est pas touché).'); })
      .then(afficherDonnees).then(majEspace).catch(erreurDonnees);
  }

  /* ---------- Stockage persistant ---------- */

  function demanderPersistant() {
    if (!(navigator.storage && navigator.storage.persist)) {
      texte('msg-stockage', 'Stockage persistant : non pris en charge.');
      texte('etat-persistant', 'inconnu');
      return;
    }
    navigator.storage.persist().then(function (ok) {
      texte('msg-stockage', ok ? 'Stockage persistant accordé.' : 'Stockage persistant refusé.');
      majPersistant();
    }).catch(function () {
      texte('msg-stockage', 'Stockage persistant : erreur.');
      majPersistant();
    });
  }

  /* ---------- Caméra ---------- */

  var flux = null;

  function statutCamera(s) { texte('cam-statut', s); }

  function arreterCamera() {
    if (flux) { flux.getTracks().forEach(function (p) { p.stop(); }); flux = null; }
    var v = $('video');
    v.srcObject = null;
    statutCamera('inactive');
    texte('cam-nom', '—');
  }

  function ouvrirCamera() {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      statutCamera('absente');
      texte('msg-camera', 'Caméra non disponible sur cet appareil ou cette page.');
      return;
    }
    if (flux) { arreterCamera(); }
    texte('msg-camera', '');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(function (f) {
        flux = f;
        var v = $('video');
        v.muted = true;
        v.setAttribute('playsinline', '');
        v.srcObject = f;
        var p = v.play();
        if (p && p.catch) { p.catch(function () { texte('msg-camera', 'Lecture vidéo non démarrée automatiquement.'); }); }
        statutCamera('active');
        var piste = f.getVideoTracks()[0];
        texte('cam-nom', piste && piste.label ? piste.label : 'nom non communiqué');
      })
      .catch(function (e) {
        var n = e && e.name ? e.name : 'erreur';
        if (n === 'NotAllowedError' || n === 'SecurityError') { statutCamera('refusée'); texte('msg-camera', 'Accès à la caméra refusé.'); }
        else if (n === 'NotFoundError' || n === 'OverconstrainedError') { statutCamera('absente'); texte('msg-camera', 'Aucune caméra trouvée.'); }
        else { statutCamera('erreur'); texte('msg-camera', 'Erreur caméra : ' + n + '.'); }
      });
  }

  /* ---------- Démarrage ---------- */

  window.addEventListener('online', function () { majConnexion(); majCache(); });
  window.addEventListener('offline', majConnexion);
  $('btn-note').addEventListener('click', ecrireNote);
  $('btn-effacer').addEventListener('click', effacer);
  $('btn-persist').addEventListener('click', demanderPersistant);
  $('btn-cam-ouvrir').addEventListener('click', ouvrirCamera);
  $('btn-cam-arreter').addEventListener('click', arreterCamera);

  majEtat();
  enregistrerSw();
  initDonnees();
})();
