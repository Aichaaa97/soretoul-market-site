/* =====================================================================
   SORETOUL MARKET — Copie automatique du site vers Google Sheet
   ---------------------------------------------------------------------
   À coller dans un Google Sheet : Extensions > Apps Script.
   Le site (l'Admin) est le SEUL endroit où tu écris. Ce Google Sheet se
   remplit tout seul : Tableau de bord, Ventes, Commissions, Dépenses,
   Caisse, Commandes, Stock, Catalogue.
   Ne tape rien dans ces onglets : ils sont effacés et réécrits à chaque
   mise à jour. Pour tes propres calculs, crée un autre onglet.

   Sécurité : la clé de lecture est rangée dans les « propriétés du
   script » (jamais dans ce code, jamais sur GitHub). Elle permet
   seulement de LIRE la base, jamais de la modifier.
   Sauvegarde : chaque lundi, une copie complète (produits, commandes,
   caisse) est rangée dans ton Google Drive, dossier « Sauvegardes Soretoul ».
   Les 12 dernières sont gardées. Ce dossier est PRIVÉ (coûts, numéros).
   Créer / changer la clé : Supabase > SQL Editor >
       select public.nouvelle_cle_export();
   puis menu Soretoul > 1. Régler la clé.
   ===================================================================== */

// Adresse de la base et clé PUBLIQUE (les mêmes que dans js/config.js du site)
const SUPABASE_URL = "https://zifpfyixgjpwseefmyto.supabase.co";
const SUPABASE_CLE_PUBLIQUE = "sb_publishable_e_Rbpdblu03FNaOh8IdWpg_KDoBLCd3";

const BLEU = "#0D2B8B";
const GRIS = "#6A7080";
const FORMAT_F = '#,##0" F"';
const FUSEAU = "Africa/Dakar";
const PAIEMENTS = { LIVRAISON: "À la livraison", WAVE: "Wave", ORANGE_MONEY: "Orange Money", ESPECES: "Espèces" };
const STATUTS = { EN_ATTENTE: "En attente", VALIDEE: "Livrée", ANNULEE: "Annulée" };
const CAISSE = {
  DEPART: ["Caisse comptée", 0], APPORT: ["Argent ajouté", 1], ACHAT: ["Achat de marchandise", -1],
  DEPENSE: ["Dépense", -1], REVERSEMENT: ["Donné au partenaire", -1], RETRAIT: ["Retrait", -1]
};
const ORDRE_ONGLETS = ["Tableau de bord", "Ventes", "Commissions", "Dépenses", "Caisse", "Commandes", "Stock", "Catalogue"];

/* ---------- Menu « Soretoul » ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Soretoul")
    .addItem("Actualiser maintenant", "actualiserDepuisMenu")
    .addSeparator()
    .addItem("1. Régler la clé", "reglerCle")
    .addItem("2. Mise à jour automatique (toutes les 15 min)", "installerAuto")
    .addItem("3. Sauvegarde chaque semaine dans mon Drive", "installerSauvegarde")
    .addItem("Sauvegarder maintenant", "sauvegarderDepuisMenu")
    .addToUi();
}

function reglerCle() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt("Clé de lecture", "Colle la clé obtenue dans Supabase (select public.nouvelle_cle_export();)", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const cle = r.getResponseText().replace(/\s/g, "");
  if (cle.length < 32) { ui.alert("Cette clé est trop courte. Copie tout le résultat donné par Supabase."); return; }
  PropertiesService.getScriptProperties().setProperty("CLE_EXPORT", cle);
  actualiserDepuisMenu();
}

function installerAuto() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "actualiser") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("actualiser").timeBased().everyMinutes(15).create();
  SpreadsheetApp.getUi().alert("C'est fait : ce Google Sheet se met à jour tout seul toutes les 15 minutes.");
}

function actualiserDepuisMenu() {
  try {
    actualiser();
    SpreadsheetApp.getActive().toast("Copie du site à jour ✓", "Soretoul", 5);
  } catch (e) {
    SpreadsheetApp.getUi().alert("La mise à jour n'a pas marché :\n\n" + e.message);
  }
}

/* ---------- Sauvegarde dans Google Drive ----------
   Une copie complète de ce que lit ce Google Sheet (produits, commandes avec
   leurs articles, caisse), au format JSON. Si un jour la base a un souci, tout
   peut être remis à partir de ce fichier. */
const DOSSIER_SAUVEGARDES = "Sauvegardes Soretoul";
const SAUVEGARDES_GARDEES = 12;

function sauvegarderDrive() {
  const d = lire();
  const dossiers = DriveApp.getFoldersByName(DOSSIER_SAUVEGARDES);
  const dossier = dossiers.hasNext() ? dossiers.next() : DriveApp.createFolder(DOSSIER_SAUVEGARDES);
  const nom = "soretoul-sauvegarde-" + Utilities.formatDate(new Date(), FUSEAU, "yyyy-MM-dd-HHhmm") + ".json";
  dossier.createFile(nom, JSON.stringify(d), "application/json");
  // On garde seulement les plus récentes
  const fichiers = [];
  const it = dossier.getFiles();
  while (it.hasNext()) {
    const fi = it.next();
    if (/^soretoul-sauvegarde-/.test(fi.getName())) fichiers.push(fi);
  }
  fichiers.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  fichiers.slice(SAUVEGARDES_GARDEES).forEach(function (fi) { fi.setTrashed(true); });
  return { nom: nom, commandes: d.commandes.length, produits: d.produits.length };
}

function sauvegarderDepuisMenu() {
  try {
    const r = sauvegarderDrive();
    SpreadsheetApp.getUi().alert("Sauvegarde faite ✓\n\n" + r.nom + "\n" + r.commandes + " commandes, " + r.produits +
      " produits.\n\nElle est dans ton Google Drive, dossier « " + DOSSIER_SAUVEGARDES + " ».");
  } catch (e) {
    SpreadsheetApp.getUi().alert("La sauvegarde n'a pas marché :\n\n" + e.message);
  }
}

function installerSauvegarde() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "sauvegarderDrive") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("sauvegarderDrive").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(6).create();
  sauvegarderDepuisMenu();
  SpreadsheetApp.getUi().alert("C'est réglé : une sauvegarde sera faite tout seule chaque lundi matin, dans ton Drive, dossier « " +
    DOSSIER_SAUVEGARDES + " ». Les " + SAUVEGARDES_GARDEES + " dernières sont gardées.");
}

/* ---------- Lecture de la base (lecture seule) ---------- */
function lire() {
  const cle = PropertiesService.getScriptProperties().getProperty("CLE_EXPORT");
  if (!cle) throw new Error("La clé n'est pas encore réglée : menu Soretoul > 1. Régler la clé.");
  const rep = UrlFetchApp.fetch(SUPABASE_URL + "/rest/v1/rpc/export_google_sheet", {
    method: "post",
    contentType: "application/json",
    muteHttpExceptions: true,
    headers: { apikey: SUPABASE_CLE_PUBLIQUE, Authorization: "Bearer " + SUPABASE_CLE_PUBLIQUE },
    payload: JSON.stringify({ p_cle: cle })
  });
  if (rep.getResponseCode() !== 200) {
    const corps = rep.getContentText();
    if (/Clé refusée/.test(corps)) throw new Error("Clé refusée. Crée une nouvelle clé dans Supabase, puis menu Soretoul > 1. Régler la clé.");
    throw new Error("La base ne répond pas (" + rep.getResponseCode() + "). " + corps.slice(0, 200));
  }
  return JSON.parse(rep.getContentText());
}

/* ---------- Outils ---------- */
function date(iso) { return iso ? new Date(iso) : ""; }
function mois(iso) { return iso ? Utilities.formatDate(new Date(iso), FUSEAU, "MM/yyyy") : ""; }
function cleMois(iso) { return Utilities.formatDate(new Date(iso), FUSEAU, "yyyy-MM"); }
function vide(v) { return v === null || v === undefined ? "" : v; }
function somme(liste, f) { return liste.reduce(function (t, x) { return t + (Number(f(x)) || 0); }, 0); }

function preparerOnglet(ss, nom, titre, aide) {
  const f = ss.getSheetByName(nom) || ss.insertSheet(nom);
  f.clear();
  f.setFrozenRows(0);
  f.getRange(1, 1).setValue(titre).setFontSize(14).setFontWeight("bold").setFontColor(BLEU);
  f.getRange(2, 1).setValue(aide + "  ·  Rempli automatiquement depuis le site, ne rien taper ici.  ·  Mis à jour le " +
    Utilities.formatDate(new Date(), FUSEAU, "dd/MM/yyyy 'à' HH:mm")).setFontColor(GRIS).setFontStyle("italic");
  // Avertissement si quelqu'un essaie de taper dans l'onglet
  if (!f.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    f.protect().setDescription("Rempli automatiquement par le site").setWarningOnly(true);
  }
  return f;
}

// formats : { indexColonne: "F" | "date" | "dateheure" | "%" }
function tableau(f, ligne, col, entetes, lignes, formats) {
  f.getRange(ligne, col, 1, entetes.length).setValues([entetes])
    .setFontWeight("bold").setBackground(BLEU).setFontColor("#FFFFFF").setWrap(true).setVerticalAlignment("middle");
  if (lignes.length) {
    f.getRange(ligne + 1, col, lignes.length, entetes.length).setValues(lignes);
    Object.keys(formats || {}).forEach(function (i) {
      const r = f.getRange(ligne + 1, col + Number(i), lignes.length, 1);
      const t = formats[i];
      r.setNumberFormat(t === "F" ? FORMAT_F : t === "date" ? "dd/MM/yyyy" : t === "dateheure" ? "dd/MM/yyyy HH:mm" : "0.0%");
    });
  } else {
    f.getRange(ligne + 1, col).setValue("Rien pour le moment.").setFontColor(GRIS);
  }
}

function ligneTotal(f, ligne, valeurs, formats) {
  // valeurs : { indexColonne (0 = colonne A): valeur }
  Object.keys(valeurs).forEach(function (i) {
    const r = f.getRange(ligne, 1 + Number(i)).setValue(valeurs[i]).setFontWeight("bold").setFontColor(BLEU);
    if (formats && formats[i] === "F") r.setNumberFormat(FORMAT_F);
  });
}

/* ---------- Mise à jour complète ---------- */
function actualiser() {
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(30000)) return;   // une mise à jour est déjà en cours
  try {
    const d = lire();
    const ss = SpreadsheetApp.getActive();
    ss.setSpreadsheetTimeZone(FUSEAU);
    const produits = {};
    d.produits.forEach(function (p) { produits[p.id] = p; });
    const livrees = d.commandes.filter(function (c) { return c.statut === "VALIDEE"; })
      .sort(function (a, b) { return new Date(a.validee_le || a.created_at) - new Date(b.validee_le || b.created_at); });

    // Chaque ligne vendue, avec la réduction de la commande posée sur sa 1re ligne
    // (sur un produit à toi s'il y en a un, comme dans ton ancien Google Sheet)
    const lignes = [];
    livrees.forEach(function (c) {
      const ls = c.lignes || [];
      const cible = ls.filter(function (l) { return l.type_vente !== "commission"; })[0] || ls[0];
      ls.forEach(function (l) {
        const red = l === cible ? (c.reduction || 0) : 0;
        const partenaire = l.type_vente === "commission";
        const cout = !partenaire && l.cout_unitaire !== null && l.cout_unitaire !== undefined ? l.cout_unitaire * l.quantite : null;
        lignes.push({ c: c, l: l, red: red, partenaire: partenaire, quand: c.validee_le || c.created_at,
          ca: l.sous_total - red, cout: cout, part: (partenaire ? l.part_soretoul : l.sous_total) - red });
      });
    });
    const propres = lignes.filter(function (x) { return !x.partenaire; });
    const partenaires = lignes.filter(function (x) { return x.partenaire; });

    ongletVentes(ss, propres);
    ongletCommissions(ss, partenaires);
    const depenses = d.caisse.filter(function (m) { return m.type === "DEPENSE"; });
    ongletDepenses(ss, depenses);
    const solde = ongletCaisse(ss, d.caisse, livrees, partenaires);
    ongletCommandes(ss, d.commandes);
    ongletStock(ss, d.produits);
    ongletCatalogue(ss, d.produits, lignes);
    ongletBord(ss, d, propres, partenaires, depenses, solde);

    // Ordre des onglets, et l'onglet vide de départ est retiré
    ORDRE_ONGLETS.forEach(function (nom, i) {
      const f = ss.getSheetByName(nom);
      if (f) { ss.setActiveSheet(f); ss.moveActiveSheet(i + 1); }
    });
    ["Feuille 1", "Sheet1", "Feuille1"].forEach(function (nom) {
      const f = ss.getSheetByName(nom);
      if (f && ss.getSheets().length > 1 && f.getLastRow() === 0) ss.deleteSheet(f);
    });
    ss.setActiveSheet(ss.getSheetByName("Tableau de bord"));
  } finally {
    verrou.releaseLock();
  }
}

/* ---------- Onglets ---------- */
function ongletVentes(ss, propres) {
  const f = preparerOnglet(ss, "Ventes", "Journal des ventes", "Tes produits, commandes livrées");
  const lignes = propres.map(function (x) {
    return [date(x.quand), x.c.numero, x.l.nom_produit, x.l.est_pack ? "Pack" : "Détail", x.l.quantite, x.l.prix_unitaire,
      x.red || "", x.ca, vide(x.cout), x.cout === null ? "" : x.ca - x.cout, PAIEMENTS[x.c.mode_paiement] || x.c.mode_paiement,
      vide(x.c.nom_client), vide(x.c.telephone), vide(x.c.note), x.c.canal === "MANUEL" ? "Ajoutée par toi" : "Site", mois(x.quand)];
  });
  ligneTotal(f, 3, { 3: "TOTAL", 4: somme(propres, function (x) { return x.l.quantite; }), 6: somme(propres, function (x) { return x.red; }),
    7: somme(propres, function (x) { return x.ca; }), 8: somme(propres, function (x) { return x.cout; }),
    9: somme(propres.filter(function (x) { return x.cout !== null; }), function (x) { return x.ca - x.cout; }) },
    { 6: "F", 7: "F", 8: "F", 9: "F" });
  tableau(f, 4, 1, ["Date", "N° commande", "Produit", "Type", "Quantité", "Prix unitaire", "Réduction", "Chiffre d'affaires",
    "Coût de revient", "Bénéfice", "Paiement", "Client", "Téléphone", "Remarque", "Source", "Mois"],
    lignes, { 0: "date", 5: "F", 6: "F", 7: "F", 8: "F", 9: "F" });
  f.setFrozenRows(4);
  f.setColumnWidths(1, 16, 115);
  f.setColumnWidth(3, 230);
}

function ongletCommissions(ss, partenaires) {
  const f = preparerOnglet(ss, "Commissions", "Commissions (produits partenaires)", "Ta commission et ce qui est à reverser au partenaire");
  const lignes = partenaires.map(function (x) {
    return [date(x.quand), x.c.numero, x.l.nom_produit, x.l.quantite, x.l.prix_unitaire, vide(x.l.commission_unitaire),
      x.part, x.l.a_reverser, x.red || "", PAIEMENTS[x.c.mode_paiement] || x.c.mode_paiement, vide(x.c.nom_client), mois(x.quand)];
  });
  ligneTotal(f, 3, { 2: "TOTAL", 3: somme(partenaires, function (x) { return x.l.quantite; }),
    6: somme(partenaires, function (x) { return x.part; }), 7: somme(partenaires, function (x) { return x.l.a_reverser; }) }, { 6: "F", 7: "F" });
  tableau(f, 4, 1, ["Date", "N° commande", "Article vendu", "Quantité", "Prix de vente", "Commission par article",
    "Commission totale (pour toi)", "À reverser au partenaire", "Réduction", "Paiement", "Client", "Mois"],
    lignes, { 0: "date", 4: "F", 5: "F", 6: "F", 7: "F", 8: "F" });
  f.setFrozenRows(4);
  f.setColumnWidths(1, 12, 120);
  f.setColumnWidth(3, 200);
}

function ongletDepenses(ss, depenses) {
  const f = preparerOnglet(ss, "Dépenses", "Dépenses de fonctionnement", "Notées dans l'Admin : Ma caisse > Noter une sortie > Dépense");
  const lignes = depenses.map(function (m) { return [date(m.le), m.categorie || "Sans catégorie", m.montant, vide(m.remarque), mois(m.le)]; });
  ligneTotal(f, 3, { 1: "TOTAL", 2: somme(depenses, function (m) { return m.montant; }) }, { 2: "F" });
  tableau(f, 4, 1, ["Date", "Catégorie", "Montant", "Description", "Mois"], lignes, { 0: "date", 2: "F" });
  // Total par catégorie, à droite
  const parCat = {};
  depenses.forEach(function (m) { const k = m.categorie || "Sans catégorie"; parCat[k] = (parCat[k] || 0) + m.montant; });
  tableau(f, 4, 7, ["Catégorie", "Total dépensé"], Object.keys(parCat).sort().map(function (k) { return [k, parCat[k]]; }), { 1: "F" });
  f.setFrozenRows(4);
  f.setColumnWidths(1, 5, 130);
  f.setColumnWidth(2, 220);
  f.setColumnWidth(4, 220);
  f.setColumnWidth(7, 220);
  f.setColumnWidth(8, 120);
}

function ongletCaisse(ss, caisse, livrees, partenaires) {
  const f = preparerOnglet(ss, "Caisse", "Caisse : combien d'argent tu devrais avoir", "Même calcul que « Ma caisse » dans l'Admin");
  const mv = caisse.slice().sort(function (a, b) { return new Date(a.le) - new Date(b.le) || a.id - b.id; });
  const departs = mv.filter(function (m) { return m.type === "DEPART"; });
  const du = Math.max(0, somme(partenaires, function (x) { return x.l.a_reverser; }) - somme(mv, function (m) { return m.type === "REVERSEMENT" ? m.montant : 0; }));
  let solde = null;
  const calcul = [];
  if (departs.length) {
    const dep = departs[departs.length - 1], t0 = new Date(dep.le);
    const apres = mv.filter(function (m) { return m !== dep && m.type !== "DEPART" && new Date(m.le) >= t0; });
    const ventes = livrees.filter(function (c) { return new Date(c.validee_le || c.created_at) >= t0; });
    const encaisse = somme(ventes, function (c) { return c.sous_total - (c.reduction || 0); });
    const entrees = somme(apres, function (m) { return CAISSE[m.type][1] > 0 ? m.montant : 0; });
    const sorties = somme(apres, function (m) { return CAISSE[m.type][1] < 0 ? m.montant : 0; });
    solde = dep.montant + encaisse + entrees - sorties;
    calcul.push(["Argent compté le " + Utilities.formatDate(t0, FUSEAU, "dd/MM/yyyy"), dep.montant],
      ["+ Ventes encaissées depuis (" + ventes.length + ")", encaisse], ["+ Argent ajouté", entrees],
      ["− Sorties (achats, dépenses, retraits, partenaire)", -sorties], ["= Argent en caisse", solde],
      ["Dont à donner aux partenaires", du]);
  } else {
    calcul.push(["Pas encore de caisse comptée : dans l'Admin, touche « J'ai compté ma caisse ».", ""]);
  }
  tableau(f, 4, 1, ["Calcul", "Montant"], calcul, { 1: "F" });
  if (solde !== null) f.getRange(9, 1, 1, 2).setFontWeight("bold").setFontColor(BLEU);
  const lignes = mv.slice().reverse().map(function (m) {
    const c = CAISSE[m.type] || [m.type, 0];
    return [date(m.le), c[0], vide(m.categorie), c[1] < 0 ? -m.montant : m.montant, vide(m.remarque)];
  });
  tableau(f, 4, 4, ["Date", "Mouvement", "Catégorie", "Montant", "Remarque"], lignes, { 0: "date", 3: "F" });
  f.setFrozenRows(4);
  f.setColumnWidth(1, 330); f.setColumnWidth(2, 120); f.setColumnWidth(3, 30);
  f.setColumnWidths(4, 5, 150); f.setColumnWidth(8, 240);
  return { solde: solde, du: du };
}

function ongletCommandes(ss, commandes) {
  const f = preparerOnglet(ss, "Commandes", "Toutes les commandes", "En attente, livrées et annulées (les plus récentes en haut)");
  const lignes = commandes.slice().reverse().map(function (c) {
    return [c.numero, date(c.created_at), STATUTS[c.statut] || c.statut, c.canal === "MANUEL" ? "Ajoutée par toi" : "Site",
      vide(c.nom_client), vide(c.telephone), vide(c.adresse), vide(c.zone), PAIEMENTS[c.mode_paiement] || c.mode_paiement,
      (c.lignes || []).map(function (l) { return l.quantite + " × " + l.nom_produit; }).join(" + "),
      c.sous_total, c.reduction || "", c.frais_livraison === null ? "à confirmer" : c.frais_livraison, c.total,
      c.statut === "VALIDEE" ? c.sous_total - (c.reduction || 0) : "", date(c.validee_le), vide(c.note), vide(c.localisation), vide(c.livreur)];
  });
  tableau(f, 4, 1, ["N°", "Date", "Statut", "Source", "Client", "Téléphone", "Adresse", "Zone", "Paiement", "Articles",
    "Sous-total", "Réduction", "Livraison", "Total", "Encaissé", "Livrée le", "Note", "Localisation", "Livreur"],
    lignes, { 1: "dateheure", 10: "F", 11: "F", 12: "F", 13: "F", 14: "F", 15: "date" });
  f.setFrozenRows(4);
  f.setColumnWidths(1, 19, 115);
  f.setColumnWidth(10, 280);
}

function ongletStock(ss, produits) {
  const f = preparerOnglet(ss, "Stock", "Stock", "Se change dans l'Admin : Produits & stock");
  const lignes = produits.map(function (p) {
    if (p.est_pack) return [p.nom, "Pack", p.stock_disponible, "", p.stock_disponible > 0 ? "Possible" : "Épuisé", "", "", p.actif ? "Oui" : "Non"];
    if (p.type_vente === "commission") return [p.nom, "Partenaire", p.stock_restant, "", "Indicatif", "", "", p.actif ? "Oui" : "Non"];
    const seuil = p.seuil_alerte === null || p.seuil_alerte === undefined ? 5 : p.seuil_alerte;
    const statut = p.stock_restant === 0 ? "Épuisé" : p.stock_restant <= seuil ? "À commander" : "OK";
    return [p.nom, "Produit", p.stock_restant, seuil, statut, vide(p.cout_achat),
      p.cout_achat === null || p.cout_achat === undefined ? "" : p.cout_achat * p.stock_restant, p.actif ? "Oui" : "Non"];
  });
  tableau(f, 4, 1, ["Article", "Type", "Stock", "Seuil d'alerte", "Statut", "Coût d'achat / pièce", "Valeur du stock (au coût)", "En vente"],
    lignes, { 5: "F", 6: "F" });
  const propresAvecCout = produits.filter(function (p) { return !p.est_pack && p.type_vente !== "commission" && p.cout_achat !== null && p.cout_achat !== undefined; });
  ligneTotal(f, 3, { 5: "TOTAL", 6: somme(propresAvecCout, function (p) { return p.cout_achat * p.stock_restant; }) }, { 6: "F" });
  // Couleurs : jaune « À commander », gris « Épuisé »
  if (lignes.length) {
    const zone = f.getRange(5, 5, lignes.length, 1);
    f.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("À commander").setBackground("#FFF3D6").setFontColor("#8A5A00").setRanges([zone]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Épuisé").setBackground("#EEF2F6").setFontColor("#334155").setRanges([zone]).build()
    ]);
  }
  f.setFrozenRows(4);
  f.setColumnWidths(1, 8, 130);
  f.setColumnWidth(1, 260);
}

function ongletCatalogue(ss, produits, lignes) {
  const f = preparerOnglet(ss, "Catalogue", "Catalogue : prix, coût de revient et bénéfice", "Prix et coûts se changent dans l'Admin : Produits & stock");
  const ventes = {};
  lignes.forEach(function (x) {
    const v = ventes[x.l.produit_id] || (ventes[x.l.produit_id] = { q: 0, ca: 0, benef: 0 });
    v.q += x.l.quantite;
    v.ca += x.ca;
    v.benef += x.partenaire ? x.part : (x.cout === null ? 0 : x.ca - x.cout);
  });
  const rows = produits.map(function (p) {
    const partenaire = p.type_vente === "commission";
    const cout = partenaire ? null : p.cout_revient;
    const benef = partenaire ? vide(p.commission_unitaire) : (cout === null || cout === undefined ? "" : p.prix - cout);
    const v = ventes[p.id] || { q: 0, ca: 0, benef: 0 };
    return [p.nom, partenaire ? "Partenaire" : p.est_pack ? "Pack" : "Détail", p.prix, vide(p.prix_barre), vide(cout), benef,
      benef === "" || !p.prix ? "" : benef / p.prix, v.q, v.ca, v.benef, p.actif ? "Oui" : "Non"];
  });
  tableau(f, 4, 1, ["Produit", "Type", "Prix de vente", "Prix barré", "Coût de revient", "Bénéfice par vente (ou commission)", "Marge",
    "Qté vendue", "CA réalisé", "Bénéfice réalisé", "En vente"], rows, { 2: "F", 3: "F", 4: "F", 5: "F", 6: "%", 8: "F", 9: "F" });
  f.setFrozenRows(4);
  f.setColumnWidths(1, 11, 120);
  f.setColumnWidth(1, 280);
}

function ongletBord(ss, d, propres, partenaires, depenses, caisse) {
  const f = preparerOnglet(ss, "Tableau de bord", "Tableau de bord", "Calculé à partir des commandes livrées et de ta caisse");
  const parMois = {};
  const ajouter = function (iso) {
    const k = cleMois(iso);
    return parMois[k] || (parMois[k] = { commandes: {}, ca: 0, cout: 0, benef: 0, sansCout: 0, red: 0, com: 0, rev: 0, dep: 0 });
  };
  propres.forEach(function (x) {
    const m = ajouter(x.quand);
    m.commandes[x.c.id] = true; m.ca += x.ca; m.red += x.red;
    if (x.cout === null) m.sansCout += x.l.quantite; else { m.cout += x.cout; m.benef += x.ca - x.cout; }
  });
  partenaires.forEach(function (x) { const m = ajouter(x.quand); m.commandes[x.c.id] = true; m.com += x.part; m.rev += x.l.a_reverser; m.red += x.red; });
  depenses.forEach(function (x) { ajouter(x.le).dep += x.montant; });
  const cles = Object.keys(parMois).sort().reverse();
  const ligne = function (titre, m) {
    const nb = Object.keys(m.commandes).length;
    return [titre, nb, m.ca, m.cout, m.benef, m.ca ? m.benef / m.ca : "", m.red, m.com, m.dep, m.benef + m.com - m.dep, m.rev, m.sansCout || ""];
  };
  const total = { commandes: {}, ca: 0, cout: 0, benef: 0, sansCout: 0, red: 0, com: 0, rev: 0, dep: 0 };
  cles.forEach(function (k) {
    const m = parMois[k];
    Object.keys(m.commandes).forEach(function (id) { total.commandes[id] = true; });
    ["ca", "cout", "benef", "sansCout", "red", "com", "rev", "dep"].forEach(function (c) { total[c] += m[c]; });
  });
  const lignes = cles.map(function (k) { return ligne(k.slice(5) + "/" + k.slice(0, 4), parMois[k]); });
  if (cles.length) lignes.push(ligne("TOTAL", total));

  const resume = [
    ["Argent en caisse", caisse.solde === null ? "Caisse pas encore comptée" : caisse.solde],
    ["Dont à donner aux partenaires", caisse.du],
    ["Commandes en attente (à livrer)", d.commandes.filter(function (c) { return c.statut === "EN_ATTENTE"; }).length]
  ];
  tableau(f, 4, 1, ["En ce moment", ""], resume, {});
  f.getRange(5, 2, 2, 1).setNumberFormat(FORMAT_F);
  tableau(f, 10, 1, ["Mois", "Ventes livrées", "Chiffre d'affaires (tes produits)", "Coût de revient", "Bénéfice sur les ventes", "Marge",
    "Réductions accordées", "Commissions gagnées (+)", "Dépenses (−)", "Bénéfice net", "À reverser aux partenaires", "Articles sans coût"],
    lignes, { 2: "F", 3: "F", 4: "F", 5: "%", 6: "F", 7: "F", 8: "F", 9: "F", 10: "F" });
  if (cles.length) f.getRange(10 + lignes.length, 1, 1, 12).setFontWeight("bold").setFontColor(BLEU);
  f.getRange(11 + lignes.length + 1, 1).setValue("Bénéfice net = bénéfice sur tes ventes + commissions − dépenses. " +
    "Le bénéfice est calculé sur les articles dont le coût est connu (« Articles sans coût » : remplis leur coût d'achat dans l'Admin).")
    .setFontColor(GRIS).setFontStyle("italic");
  f.setColumnWidth(1, 260);
  f.setColumnWidths(2, 11, 130);
}
