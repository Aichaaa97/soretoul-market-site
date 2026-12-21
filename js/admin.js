/* =====================================================================
   SORETOUL MARKET — Page Admin (admin.html)
   ---------------------------------------------------------------------
   Réservée au compte « admin » (voir supabase/01_installation_soretoul.sql).
   4 onglets :
     1. Tableau de bord (période au choix : aujourd'hui, semaine, mois, année)
        - Mon CA & commissions : produits propres au prix de vente
          + la commission de chaque produit partenaire vendu
        - À reverser aux partenaires : prix encaissé − commission
        - Commandes en attente
        - Bénéfice estimé (avec les coûts d'achat) et panier moyen
     2. Commandes : appeler ou écrire au client, « Livrée » (retire le
        stock), « Modifier » (articles, client, livraison, paiement…),
        « Annuler » (remet le stock si besoin), export Excel
     3. Produits & stock : produits propres (prix, prix barré, coût
        d'achat, emballage & cadeaux, stock) et produits partenaires
        (prix, commission)
   Coût de revient d'une vente = coût d'achat (achat + transport)
   + emballage & cadeaux (sachet 180 F, sticks offerts…), comme dans
   le Google Sheet « Suivi des ventes ». Réduction accordée au client :
   notée au moment de « Livrée », elle est déduite de ton CA.
     4. Clients : recherche instantanée, export Excel
   Deux sortes de produits :
     « propre »     = à toi : tout le prix de vente est ton chiffre d'affaires
     « commission » = à un partenaire (Lampe LED, Masseur) : tu gardes
                      ta commission (2 000 F par défaut), le reste est
                      à reverser au partenaire. Stock indicatif, sans alerte.
   Tant que js/config.js est vide : aperçu avec des données d'exemple.
   ===================================================================== */
(function () {
  "use strict";
  const apercu = !Base.active;
  const sb = apercu ? null : supabase.createClient(SUPABASE_URL, SUPABASE_CLE_ANON);
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const STATUTS = {
    EN_ATTENTE: { texte: "En attente", classe: "attente" },
    VALIDEE: { texte: "Livrée", classe: "livree" },
    ANNULEE: { texte: "Annulée", classe: "annulee" }
  };
  const PAIEMENTS = { LIVRAISON: "À la livraison", WAVE: "Wave", ORANGE_MONEY: "Orange Money", ESPECES: "Espèces" };
  // Mouvements de caisse (tout ce qui n'est pas une vente)
  const CAISSE = {
    DEPART: { texte: "Caisse comptée", signe: 0 },
    APPORT: { texte: "Argent ajouté", signe: 1 },
    ACHAT: { texte: "Achat de marchandise", signe: -1 },
    DEPENSE: { texte: "Dépense", signe: -1 },
    REVERSEMENT: { texte: "Donné au partenaire", signe: -1 },
    RETRAIT: { texte: "Retrait", signe: -1 }
  };
  const SEUIL_STOCK = 5;            // « Stock à surveiller » à partir de ce nombre (produits propres)
  const COMMISSION_DEFAUT = 2000;   // ta commission par produit partenaire vendu
  const PERIODES = {
    jour: { titre: "aujourd'hui", graphe: "Les 14 derniers jours" },
    semaine: { titre: "cette semaine", graphe: "Cette semaine" },
    mois: { titre: "ce mois-ci", graphe: "Ce mois-ci" },
    annee: { titre: "cette année", graphe: "Cette année, mois par mois" }
  };
  const CLE_PERIODE = "soretoul_admin_periode";

  let donnees = { commandes: [], produits: [], profils: [], caisse: [], packs: [], alertes: [], avis: [] };
  let filtreStatut = "EN_ATTENTE";
  let periode = PERIODES[relire(CLE_PERIODE)] ? relire(CLE_PERIODE) : "mois";

  /* ---------- Outils ---------- */
  function montrer(vue) { document.querySelectorAll("[data-vue]").forEach(function (v) { v.hidden = v.dataset.vue !== vue; }); }
  function jour(iso) { return iso.slice(0, 10); }                 // Dakar = heure UTC
  function aujourdhui() { return new Date().toISOString().slice(0, 10); }
  function decaler(j, n) { return new Date(Date.parse(j + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
  function dateCourte(iso) {
    return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }
  // Date choisie dans un formulaire → moment enregistré (aujourd'hui : maintenant ; sinon midi ce jour-là)
  function momentDe(j) { return j === aujourdhui() ? new Date().toISOString() : j + "T12:00:00.000Z"; }
  function somme(liste, f) { return liste.reduce(function (t, x) { return t + (f(x) || 0); }, 0); }
  function dateHeure(iso) {
    return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }
  function nombre(n) { return Number(n || 0).toLocaleString("fr-FR").replace(/ | /g, " "); }
  function pluriel(n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); }
  // Numéro pour WhatsApp : chiffres seulement, avec l'indicatif du Sénégal (221).
  // Vide si le numéro n'est pas complet (ex. masqué dans l'aperçu) : on ne fait pas de lien.
  function telWa(tel) {
    if (/[^0-9+\s().-]/.test(tel || "")) return "";
    let n = (tel || "").replace(/[^0-9]/g, "").replace(/^00/, "");
    if (/^[0-9]{9}$/.test(n)) n = "221" + n;
    return n.length >= 11 && n.length <= 15 ? n : "";
  }
  function sansAccents(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function erreur(err) {
    Panier.notifier((err && err.message) || "Un souci est arrivé, réessaie.");
  }
  function produitParId(id) { return donnees.produits.find(function (p) { return p.id === id; }); }
  // Livreurs : comptes nommés « livreur » (bouton « Livreurs » des commandes)
  function livreurs() { return donnees.profils.filter(function (p) { return p.role === "livreur"; }); }
  function nomLivreur(id) {
    const p = donnees.profils.find(function (x) { return x.id === id; });
    return p ? (p.nom || p.email || "Livreur") : "Livreur";
  }
  function estPartenaire(p) { return p && p.type_vente === "commission"; }
  // Seuil d'alerte du produit (réglé dans Produits & stock), 5 par défaut
  function seuil(p) { return typeof p.seuil_alerte === "number" ? p.seuil_alerte : SEUIL_STOCK; }
  function badgePartenaire(commission) {
    return '<span class="badge-partenaire">Partenaire • +' + formaterPrix(commission === null || commission === undefined ? COMMISSION_DEFAUT : commission) + "/vente</span>";
  }

  /* ---------- Chargement des données ---------- */
  async function charger() {
    if (apercu) { dessinerTout(); return; }
    // Les fonctions *_admin donnent aussi les coûts d'achat et les commissions,
    // que les clients ne peuvent pas lire.
    const [c, p, pr, ca, pk, al, av] = await Promise.all([
      sb.rpc("commandes_admin", { p_limite: 3000 }),
      sb.rpc("produits_admin"),
      sb.from("profiles").select("id, nom, telephone, quartier, email, accepte_marketing, role, created_at"),
      sb.from("caisse_mouvements").select("*").order("le"),
      sb.from("pack_composants").select("pack_id, composant_id, quantite"),
      // « Préviens-moi » : une erreur ici ne bloque pas le reste de l'Admin
      sb.from("alertes_stock").select("id, produit_id, nom, telephone, created_at").is("prevenue_le", null).order("created_at"),
      // Avis des clientes : une erreur ici (SQL pas encore lancé) ne bloque rien
      sb.from("avis").select("id, commande_id, prenom, note, texte, produits, statut, created_at, publie_le").order("created_at", { ascending: false })
    ]);
    const err = c.error || p.error || pr.error || ca.error || pk.error;
    if (err) { erreur(err); return; }
    donnees.commandes = c.data || [];
    donnees.produits = p.data || [];
    donnees.profils = pr.data || [];
    donnees.caisse = ca.data || [];
    donnees.packs = pk.data || [];
    donnees.alertes = al.error ? [] : (al.data || []);
    donnees.avis = av.error ? [] : (av.data || []);
    dessinerTout();
    chargerVisites();
  }

  /* Visites : une erreur ici (SQL pas encore lancé) ne bloque rien */
  async function chargerVisites() {
    if (apercu) { donnees.visites = visitesExemple(periodeVisites); dessinerVisites(); return; }
    const r = await sb.rpc("stats_visites", { p_periode: periodeVisites });
    donnees.visites = r.error ? null : r.data;
    dessinerVisites();
  }

  function dessinerTout() {
    dessinerBord();
    dessinerCommandes();
    dessinerProduits();
    dessinerAlertes();
    dessinerAvis();
    dessinerClients();
    dessinerVisites();
    const n = donnees.commandes.filter(function (c) { return c.statut === "EN_ATTENTE"; }).length;
    const pastille = $("[data-nb-attente]");
    pastille.textContent = n;
    pastille.hidden = !n;
    document.title = (n ? "(" + n + ") " : "") + "Admin · SORETOUL MARKET";
  }

  /* ---------- Calculs : ta part, la part du partenaire, le coût ---------- */
  // Les lignes enregistrées par la base ont déjà part_soretoul et a_reverser
  // (copiés au moment de l'achat). Sinon on les recalcule.
  function parts(l) {
    const p = produitParId(l.produit_id);
    const vente = l.prix_unitaire * l.quantite;
    const type = l.type_vente || (p && p.type_vente) || "propre";
    if (type === "commission") {
      const com = l.commission_unitaire !== null && l.commission_unitaire !== undefined ? l.commission_unitaire
        : (p && p.commission_unitaire !== null && p.commission_unitaire !== undefined ? p.commission_unitaire : COMMISSION_DEFAUT);
      const soretoul = typeof l.part_soretoul === "number" ? l.part_soretoul : com * l.quantite;
      return { vente: vente, soretoul: soretoul, reverser: typeof l.a_reverser === "number" ? l.a_reverser : vente - soretoul, cout: 0, partenaire: true };
    }
    const coutU = l.cout_unitaire !== null && l.cout_unitaire !== undefined ? l.cout_unitaire : (p ? p.cout_revient : null);
    return { vente: vente, soretoul: vente, reverser: 0, cout: coutU === null || coutU === undefined ? null : coutU * l.quantite, partenaire: false };
  }

  function bilan(commandes) {
    const b = { commandes: commandes.length, ventes: 0, soretoul: 0, reverser: 0, commissions: 0, articlesPartenaires: 0, cout: 0, coutManquant: false, reductions: 0, beneficeConnu: 0, sansCout: 0, nomsSansCout: {} };
    commandes.forEach(function (c) {
      // La réduction accordée au client sort de ta part
      const red = c.statut === "VALIDEE" ? (c.reduction || 0) : 0;
      b.reductions += red; b.ventes -= red; b.soretoul -= red;
      (c.commande_lignes || []).forEach(function (l) {
        const x = parts(l);
        b.ventes += x.vente;
        b.soretoul += x.soretoul;
        b.reverser += x.reverser;
        if (x.partenaire) { b.commissions += x.soretoul; b.articlesPartenaires += l.quantite; b.beneficeConnu += x.soretoul; }
        else if (x.cout === null) { b.coutManquant = true; b.sansCout += l.quantite; b.nomsSansCout[l.nom_produit] = true; }
        else { b.cout += x.cout; b.beneficeConnu += x.vente - x.cout; }
      });
    });
    // Bénéfice : calculé sur les ventes dont on connaît le coût (les autres sont signalées)
    b.benefice = b.beneficeConnu - b.reductions;
    b.panierMoyen = b.commandes ? Math.round(b.ventes / b.commandes) : 0;
    return b;
  }

  function debutPeriode(per) {
    const auj = aujourdhui();
    if (per === "jour") return auj;
    if (per === "semaine") return decaler(auj, -((new Date(auj + "T12:00:00Z").getUTCDay() + 6) % 7));   // lundi
    if (per === "annee") return auj.slice(0, 4) + "-01-01";
    return auj.slice(0, 7) + "-01";
  }
  function livrees() { return donnees.commandes.filter(function (c) { return c.statut === "VALIDEE"; }); }
  function dateVente(c) { return jour(c.validee_le || c.created_at); }

  /* ---------- 1. Tableau de bord ---------- */
  function dessinerBord() {
    const debut = debutPeriode(periode);
    const titrePer = PERIODES[periode].titre;
    const liste = livrees().filter(function (c) { return dateVente(c) >= debut; });
    const b = bilan(liste);
    const attente = donnees.commandes.filter(function (c) { return c.statut === "EN_ATTENTE"; }).length;
    $("[data-periode]").value = periode;

    const tuileBenef = b.sansCout
      ? { titre: "Bénéfice estimé", valeur: formaterPrix(b.benefice), detail: "Sans " + pluriel(b.sansCout, "article") + " au coût inconnu (" + Object.keys(b.nomsSansCout).join(", ") + ") · Panier moyen : " + formaterPrix(b.panierMoyen), action: "produits" }
      : { titre: "Bénéfice estimé", valeur: formaterPrix(b.benefice), detail: "Panier moyen : " + formaterPrix(b.panierMoyen) };
    $("[data-tuiles]").innerHTML = [
      { titre: "Mon CA & commissions", valeur: formaterPrix(b.soretoul), detail: pluriel(b.commandes, "commande") + " livrée" + (b.commandes > 1 ? "s" : "") + (b.commissions ? " · dont " + formaterPrix(b.commissions) + " de commissions" : "") + (b.reductions ? " · " + formaterPrix(b.reductions) + " de réductions déduites" : ""), classe: "tuile-principale" },
      { titre: "À reverser aux partenaires", valeur: formaterPrix(b.reverser), detail: b.articlesPartenaires ? pluriel(b.articlesPartenaires, "article") + " partenaire" + (b.articlesPartenaires > 1 ? "s" : "") + " vendu" + (b.articlesPartenaires > 1 ? "s" : "") : "Aucun article partenaire vendu", classe: "tuile-partenaire" },
      { titre: "Commandes en attente", valeur: String(attente), detail: attente ? "à confirmer et livrer" : "tout est à jour ✓", action: attente ? "commandes" : "", classe: attente ? "tuile-attente" : "" },
      tuileBenef
    ].map(function (t) {
      return '<article class="tuile ' + (t.classe || "") + (t.action ? " tuile-action" : "") + '"' + (t.action ? ' data-aller="' + t.action + '" tabindex="0" role="button"' : "") + ">" +
        "<h3>" + t.titre + '</h3><p class="tuile-valeur">' + t.valeur + '</p><p class="tuile-detail">' + t.detail + "</p></article>";
    }).join("");
    $("[data-tuiles-periode]").textContent = "Commandes livrées " + titrePer + ", sans les frais de livraison.";

    dessinerGraphe();
    dessinerCaisse();

    // Les plus vendus sur la période (en nombre d'articles)
    $("[data-titre-top]").textContent = "Les plus vendus " + titrePer;
    const compte = {};
    liste.forEach(function (c) {
      (c.commande_lignes || []).forEach(function (l) { compte[l.nom_produit] = (compte[l.nom_produit] || 0) + l.quantite; });
    });
    const top = Object.keys(compte).map(function (n) { return [n, compte[n]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
    $("[data-top]").innerHTML = top.length ? top.map(function (t) {
      return "<li><span>" + echapper(t[0]) + "</span><b>" + pluriel(t[1], "vendu") + "</b></li>";
    }).join("") : '<li class="vide">Pas encore de vente livrée ' + titrePer + ".</li>";

    // Produits partenaires : ce qui est à toi, ce qui est au partenaire
    const partenaires = donnees.produits.filter(estPartenaire);
    $("[data-titre-partenaires]").textContent = "Produits partenaires · " + titrePer;
    $("[data-partenaires]").innerHTML = partenaires.length ? partenaires.map(function (p) {
      let qte = 0, moi = 0, eux = 0;
      liste.forEach(function (c) {
        (c.commande_lignes || []).forEach(function (l) {
          if (l.produit_id !== p.id) return;
          const x = parts(l);
          qte += l.quantite; moi += x.soretoul; eux += x.reverser;
        });
      });
      return "<li><div><b>" + echapper(p.nom) + "</b><small>" + pluriel(qte, "vendu") + " · " + badgePartenaire(p.commission_unitaire) + "</small></div>" +
        '<dl><div><dt>Pour toi</dt><dd>' + formaterPrix(moi) + '</dd></div><div><dt>À reverser</dt><dd>' + formaterPrix(eux) + "</dd></div></dl></li>";
    }).join("") : '<li class="vide">Aucun produit partenaire.</li>';

    // Stock à surveiller : produits propres seulement (le stock partenaire est indicatif)
    const faibles = donnees.produits.filter(function (p) { return !p.est_pack && !estPartenaire(p) && p.actif && p.stock_restant <= seuil(p); });
    $("[data-alertes]").innerHTML = faibles.length ? faibles.map(function (p) {
      const rupture = p.stock_restant === 0;
      return '<li class="' + (rupture ? "epuise" : "attention") + '">' + icone("info") +
        "<span>" + echapper(p.nom) + "</span><b>" + (rupture ? "Épuisé" : "Reste " + p.stock_restant) + "</b></li>";
    }).join("") : '<li class="ok">' + icone("coche") + "<span>Tous les stocks sont bons.</span></li>";
  }

  /* Graphe : ta part (CA propre + commissions) par jour ou par mois.
     Une seule série → une seule couleur, info-bulle au survol, tableau des chiffres. */
  function dessinerGraphe() {
    const auj = aujourdhui();
    const nomJour = function (j) { return new Date(j + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: periode === "semaine" ? "short" : undefined, day: "numeric", month: "short", timeZone: "UTC" }); };
    const MOIS = ["jan", "fév", "mar", "avr", "mai", "juin", "juil", "aoû", "sep", "oct", "nov", "déc"];
    let cases = [];
    if (periode === "annee") {
      const an = auj.slice(0, 4);
      cases = MOIS.map(function (m, i) {
        const cle = an + "-" + String(i + 1).padStart(2, "0");
        return { cle: cle, court: m, long: new Date(cle + "-15T12:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }) };
      });
    } else {
      let debut, n;
      if (periode === "jour") { debut = decaler(auj, -13); n = 14; }
      else if (periode === "semaine") { debut = debutPeriode("semaine"); n = 7; }
      else {
        debut = auj.slice(0, 7) + "-01";
        n = new Date(Date.UTC(+auj.slice(0, 4), +auj.slice(5, 7), 0)).getUTCDate();
      }
      for (let i = 0; i < n; i++) {
        const j = decaler(debut, i), num = +j.slice(8, 10);
        let court = "";
        if (periode === "semaine") court = new Date(j + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
        else if (periode === "jour") court = i % 2 === 1 ? String(num) : "";
        else court = (num === 1 || num % 5 === 0) ? String(num) : "";
        cases.push({ cle: j, court: court, long: nomJour(j) });
      }
    }
    const parCase = {};
    livrees().forEach(function (c) {
      const cle = periode === "annee" ? dateVente(c).slice(0, 7) : dateVente(c);
      parCase[cle] = (parCase[cle] || 0) + bilan([c]).soretoul;
    });
    const valeurs = cases.map(function (k) { return parCase[k.cle] || 0; });
    const max = Math.max.apply(null, valeurs.concat([1]));
    const pas = Math.pow(10, Math.floor(Math.log10(max))) / 2;
    const haut = Math.max(Math.ceil(max / pas) * pas, 10000);          // graduation ronde

    $("[data-titre-graphe]").textContent = "Mon CA & commissions · " + PERIODES[periode].graphe;
    $("[data-graphe]").innerHTML =
      '<div class="graphe-axe"><span>' + nombre(haut) + "</span><span>" + nombre(haut / 2) + "</span><span>0</span></div>" +
      '<div class="graphe-zone" style="grid-template-columns:repeat(' + cases.length + ',minmax(0,1fr))">' + cases.map(function (k, i) {
        const h = (valeurs[i] / haut) * 100;
        return '<div class="graphe-col" tabindex="0" aria-label="' + k.long + " : " + formaterPrix(valeurs[i]) + '">' +
          '<span class="graphe-barre" style="height:' + h.toFixed(1) + '%"></span>' +
          '<span class="graphe-bulle"><b>' + formaterPrix(valeurs[i]) + "</b>" + k.long + "</span>" +
          '<span class="graphe-jour">' + k.court + "</span>" +
        "</div>";
      }).join("") + "</div>";
    $("[data-graphe-tableau]").innerHTML = "<tr><th>" + (periode === "annee" ? "Mois" : "Jour") + "</th><th>Mon CA & commissions</th></tr>" + cases.map(function (k, i) {
      return "<tr><td>" + k.long + "</td><td>" + formaterPrix(valeurs[i]) + "</td></tr>";
    }).reverse().join("");
  }

  /* ---------- Visites du site (sa propre liste déroulante) ---------- */
  const NOMS_PAGES = { accueil: "Accueil", boutique: "Boutique", produit: "Pages produits", guides: "Utilisation",
    "a-propos": "À propos", contact: "Contact", favoris: "Favoris", compte: "Mon compte", "404": "Page introuvable" };
  const PERIODES_VISITES = {
    jour: { titre: "Aujourd'hui", quand: "(aujourd'hui)", graphe: "Visiteurs par heure (aujourd'hui)" },
    semaine: { titre: "Cette semaine", quand: "(cette semaine)", graphe: "Visiteurs par jour (cette semaine)" },
    mois: { titre: "Ce mois-ci", quand: "(ce mois-ci)", graphe: "Visiteurs par jour (ce mois-ci)" },
    annee: { titre: "Cette année", quand: "(cette année)", graphe: "Visiteurs par mois (cette année)" },
    total: { titre: "Total", quand: "(depuis le début)", graphe: "Visiteurs par mois (depuis le début)" }
  };
  let periodeVisites = (function () { const p = relire("soretoul_admin_visites"); return PERIODES_VISITES[p] ? p : "jour"; })();
  function pagesVues(n) { return nombre(n) + (n > 1 ? " pages vues" : " page vue"); }
  function visiteurs(n) { return nombre(n) + (n > 1 ? " visiteurs" : " visiteur"); }
  function dessinerVisites() {
    const carte = $(".carte-visites");
    if (!carte) return;
    const v = donnees.visites;
    const graphe = $("[data-graphe-visites]"), listes = $(".visites-listes", carte), titreGraphe = $("[data-visites-titre-graphe]");
    $("[data-visites-periode]").value = periodeVisites;
    graphe.hidden = listes.hidden = titreGraphe.hidden = !v;
    if (!v) {
      $("[data-visites-tuiles]").innerHTML = '<p class="admin-aide">Le compteur n\'est pas encore prêt : lance le dernier bloc SQL dans Supabase (SQL Editor → Run).</p>';
      return;
    }
    const per = PERIODES_VISITES[periodeVisites];
    const depuis = v.premiere ? "depuis le " + new Date(v.premiere + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "pas encore de visite";
    const total = periodeVisites === "total";
    const tuiles = [
      { titre: total ? "Total des visiteurs" : "Visiteurs · " + per.titre, valeur: nombre(v.visiteurs), detail: total ? depuis : per.quand.replace(/[()]/g, ""), classe: "tuile-principale" },
      { titre: total ? "Total des pages vues" : "Pages vues · " + per.titre, valeur: nombre(v.pages), detail: v.visiteurs ? (v.pages / v.visiteurs).toFixed(1).replace(".", ",") + " pages par visiteur" : "—" }
    ];
    if (!total) tuiles.push({ titre: "Total des visites", valeur: nombre(v.total_visiteurs), detail: "visiteurs " + depuis + " · " + pagesVues(v.total_pages) });
    $("[data-visites-tuiles]").classList.toggle("visites-tuiles-2", total);
    $("[data-visites-tuiles]").innerHTML = tuiles.map(function (t) {
      return '<article class="tuile ' + (t.classe || "") + '"><h3>' + t.titre + '</h3><p class="tuile-valeur">' + t.valeur + '</p><p class="tuile-detail">' + t.detail + "</p></article>";
    }).join("");
    // Graphe : par heure (aujourd'hui), par jour (semaine, mois) ou par mois (année, total)
    const MOIS = ["jan", "fév", "mar", "avr", "mai", "juin", "juil", "aoû", "sep", "oct", "nov", "déc"];
    const cases = v.graphe || [];
    const nomCase = function (c, i) {
      const j = c.debut.slice(0, 10), h = +c.debut.slice(11, 13), m = +c.debut.slice(5, 7) - 1, num = +c.debut.slice(8, 10);
      const date = new Date(j + "T12:00:00Z");
      if (periodeVisites === "jour") return { court: h % 3 === 0 ? h + "h" : "", long: h + "h – " + (h + 1) + "h" };
      if (periodeVisites === "semaine") return { court: date.toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", ""), long: date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }) };
      if (periodeVisites === "mois") return { court: (num === 1 || num % 5 === 0) ? String(num) : "", long: date.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) };
      const long = date.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
      if (periodeVisites === "annee") return { court: MOIS[m], long: long };
      const pasLabel = Math.ceil(cases.length / 8);
      return { court: i % pasLabel === 0 ? MOIS[m] + (m === 0 || i === 0 ? " " + j.slice(2, 4) : "") : "", long: long };
    };
    const max = Math.max.apply(null, cases.map(function (c) { return c.visiteurs; }).concat([1]));
    const haut = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
    titreGraphe.textContent = per.graphe;
    graphe.innerHTML =
      '<div class="graphe-axe"><span>' + nombre(haut) + "</span><span>" + nombre(haut / 2) + "</span><span>0</span></div>" +
      '<div class="graphe-zone" style="grid-template-columns:repeat(' + (cases.length || 1) + ',minmax(0,1fr))">' + cases.map(function (c, i) {
        const n = nomCase(c, i);
        return '<div class="graphe-col" tabindex="0" aria-label="' + n.long + " : " + visiteurs(c.visiteurs) + '">' +
          '<span class="graphe-barre" style="height:' + ((c.visiteurs / haut) * 100).toFixed(1) + '%"></span>' +
          '<span class="graphe-bulle"><b>' + visiteurs(c.visiteurs) + "</b>" + n.long + "</span>" +
          '<span class="graphe-jour">' + n.court + "</span></div>";
      }).join("") + "</div>";
    document.querySelectorAll("[data-visites-quand]").forEach(function (el) { el.textContent = per.quand; });
    const liste = function (sel, lignes, nom, n, unite) {
      $(sel).innerHTML = lignes.length ? lignes.map(function (x) {
        return "<li><span>" + echapper(nom(x)) + "</span><b>" + pluriel(n(x), unite) + "</b></li>";
      }).join("") : '<li class="vide">Pas encore de visites sur cette période.</li>';
    };
    liste("[data-visites-produits]", (v.produits || []).slice(0, 8), function (x) { return x.nom; }, function (x) { return x.vues; }, "vue");
    liste("[data-visites-sources]", v.sources || [], function (x) { return x.nom; }, function (x) { return x.visiteurs; }, "visiteur");
    liste("[data-visites-pages]", v.liste_pages || [], function (x) { return NOMS_PAGES[x.nom] || x.nom; }, function (x) { return x.vues; }, "vue");
  }
  $("[data-visites-periode]").addEventListener("change", function (e) {
    periodeVisites = PERIODES_VISITES[e.target.value] ? e.target.value : "jour";
    garder("soretoul_admin_visites", periodeVisites);
    chargerVisites();
  });

  /* ---------- 2. Commandes ---------- */
  /* ---------- Ma caisse ---------- */
  // Argent en caisse = dernier comptage (DEPART) + ventes encaissées depuis
  //                    + argent ajouté − sorties (achats, dépenses, retraits, partenaire)
  function caisse() {
    const t = function (x) { return Date.parse(x.le); };
    const mv = donnees.caisse.slice().sort(function (a, b) { return t(a) - t(b) || a.id - b.id; });
    const departs = mv.filter(function (m) { return m.type === "DEPART"; });
    // Ce que tu dois encore aux partenaires (toutes les ventes − ce que tu leur as déjà donné)
    const du = Math.max(0, bilan(livrees()).reverser - somme(mv, function (m) { return m.type === "REVERSEMENT" ? m.montant : 0; }));
    if (!departs.length) return { du: du };
    const d = departs[departs.length - 1];
    const apres = mv.filter(function (m) { return m !== d && m.type !== "DEPART" && t(m) >= t(d); });
    const ventes = livrees().filter(function (c) { return Date.parse(c.validee_le || c.created_at) >= t(d); });
    const r = {
      depart: d, du: du, nbVentes: ventes.length,
      encaisse: somme(ventes, function (c) { return c.sous_total - (c.reduction || 0); }),
      entrees: somme(apres, function (m) { return CAISSE[m.type].signe > 0 ? m.montant : 0; }),
      sorties: somme(apres, function (m) { return CAISSE[m.type].signe < 0 ? m.montant : 0; })
    };
    r.solde = d.montant + r.encaisse + r.entrees - r.sorties;
    return r;
  }

  function dessinerCaisse() {
    const k = caisse();
    const ligne = function (texte, montant, classe) {
      return '<li class="' + (classe || "") + '"><span>' + texte + "</span><b>" + montant + "</b></li>";
    };
    $("[data-caisse-solde]").textContent = k.depart ? formaterPrix(k.solde) : "—";
    $("[data-caisse-calcul]").innerHTML = k.depart
      ? ligne("Argent compté le " + dateCourte(k.depart.le), formaterPrix(k.depart.montant)) +
        ligne("+ Ventes encaissées depuis (" + k.nbVentes + ")", formaterPrix(k.encaisse)) +
        (k.entrees ? ligne("+ Argent ajouté", formaterPrix(k.entrees)) : "") +
        (k.sorties ? ligne("− Sorties (achats, dépenses, retraits…)", "− " + formaterPrix(k.sorties), "caisse-sortie") : "") +
        ligne("= Argent en caisse", formaterPrix(k.solde), "caisse-total")
      : '<li class="caisse-vide">Touche « J\'ai compté ma caisse » et tape l\'argent que tu as en ce moment : la caisse se calculera ensuite toute seule.</li>';
    const rev = $("[data-caisse-reverser]");
    rev.hidden = !k.du;
    rev.innerHTML = "Dont <b>" + formaterPrix(k.du) + "</b> à donner aux partenaires (ventes de leurs produits). Quand tu les paies, note-le : « Argent donné au partenaire ».";
    const derniers = donnees.caisse.slice().sort(function (a, b) { return Date.parse(b.le) - Date.parse(a.le) || b.id - a.id; }).slice(0, 10);
    $("[data-caisse-mouvements]").innerHTML = derniers.length ? derniers.map(function (m) {
      const c = CAISSE[m.type];
      return "<li><span>" + dateCourte(m.le) + " · <b>" + c.texte + (m.categorie ? " · " + echapper(m.categorie) : "") + "</b>" + (m.remarque ? "<small>" + echapper(m.remarque) + "</small>" : "") + "</span>" +
        '<span class="caisse-montant">' + (c.signe < 0 ? "− " : c.signe > 0 ? "+ " : "") + formaterPrix(m.montant) + "</span>" +
        '<button class="lien-supprimer" type="button" data-supprimer-mvt="' + m.id + '">Supprimer</button></li>';
    }).join("") : '<li class="caisse-vide">Aucun mouvement pour le moment.</li>';
  }

  async function ajouterMouvement(m) {
    if (apercu) {
      m.id = Date.now();
      donnees.caisse.push(m);
      dessinerCaisse();
      return true;
    }
    const r = await sb.from("caisse_mouvements").insert(m);
    if (r.error) { erreur(r.error); return false; }
    await charger();
    return true;
  }
  async function supprimerMouvement(id) {
    if (apercu) {
      donnees.caisse = donnees.caisse.filter(function (m) { return String(m.id) !== String(id); });
      dessinerCaisse();
      Panier.notifier("Mouvement supprimé");
      return;
    }
    const r = await sb.from("caisse_mouvements").delete().eq("id", id);
    if (r.error) { erreur(r.error); return; }
    Panier.notifier("Mouvement supprimé");
    charger();
  }
  // « Catégorie » visible seulement quand on note une dépense
  function majCategorie() {
    const f = $('[data-form-caisse="mouvement"]');
    $("[data-champ-categorie]", f).hidden = f.type.value !== "DEPENSE";
  }
  $('[data-form-caisse="mouvement"] [name="type"]').addEventListener("change", majCategorie);
  function fermerFormsCaisse() {
    document.querySelectorAll("[data-form-caisse]").forEach(function (f) { f.hidden = true; });
  }

  function messageClient(c) {
    const prenom = (c.nom_client || "").split(" ")[0];
    return "Bonjour " + prenom + ", ici SORETOUL MARKET 😊 Merci pour votre commande " + c.numero +
      " (" + formaterPrix(c.total) + "). Je vous confirme la livraison : à quelle heure êtes-vous disponible ?";
  }

  /* Période (liste déroulante) : livrées → jour de livraison ; les autres → jour de commande */
  function dateDeReference(c) { return c.statut === "VALIDEE" ? (c.validee_le || c.created_at) : c.created_at; }
  function dansPeriode(iso, p) {
    if (!p) return true;
    if (!iso) return false;
    const j = jour(iso), auj = aujourdhui();
    if (p === "aujourdhui") return j === auj;
    if (p === "hier") return j === decaler(auj, -1);
    if (p === "7j") return j > decaler(auj, -7) && j <= auj;
    if (p === "mois") return j.slice(0, 7) === auj.slice(0, 7);
    if (p === "mois-dernier") return j.slice(0, 7) === decaler(auj.slice(0, 7) + "-01", -1).slice(0, 7);
    if (p === "annee") return j.slice(0, 4) === auj.slice(0, 4);
    if (p === "annee-derniere") return j.slice(0, 4) === String(Number(auj.slice(0, 4)) - 1);
    return true;
  }
  // Date et heure complètes (pour une réclamation : « commandée le 12 déc. 2026 à 14:05 »)
  function dateComplete(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Dakar" }) +
      " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
  }
  function chiffres(t) { return String(t || "").replace(/\D/g, ""); }
  // Recherche : nom, N°, adresse… et téléphone écrit n'importe comment (77 123 45 67, 771234567, +221…)
  function correspond(c, q) {
    if (sansAccents(c.numero + " " + c.nom_client + " " + (c.telephone || "") + " " + (c.adresse || "")).includes(q)) return true;
    const qc = chiffres(q);
    if (qc.length >= 4 && /^[\d\s+().-]+$/.test(q)) {
      const cherche = qc.length > 9 ? qc.slice(-9) : qc;
      return chiffres(c.telephone).includes(cherche) || chiffres(c.numero) === qc;
    }
    return false;
  }

  /* « Doublon possible » : commandes EN ATTENTE avec le même téléphone ET les mêmes articles.
     Renvoie { id : numéro de l'autre commande }. */
  const MOTIFS_ANNULATION = { ERREUR: "s'est trompée", DOUBLE: "commandée deux fois", PAS_DISPONIBLE: "plus disponible", AUTRE: "autre raison" };
  function chercherDoublons(commandes) {
    const groupes = {};
    commandes.forEach(function (c) {
      const tel = String(c.telephone || "").replace(/\D/g, "").slice(-9);
      if (c.statut !== "EN_ATTENTE" || c.canal === "MANUEL" || tel.length < 8) return;
      const articles = (c.commande_lignes || []).map(function (l) { return (l.produit_id || l.nom_produit) + "×" + l.quantite; }).sort().join("|");
      (groupes[tel + "#" + articles] = groupes[tel + "#" + articles] || []).push(c);
    });
    const res = {};
    Object.keys(groupes).forEach(function (k) {
      const g = groupes[k];
      if (g.length < 2) return;
      g.forEach(function (c) { res[c.id] = g.filter(function (x) { return x !== c; }).map(function (x) { return x.numero; }).join(", "); });
    });
    return res;
  }

  function dessinerCommandes() {
    const q = sansAccents(($("[data-recherche-commande]").value || "").trim());
    const periodeCommandes = $("[data-periode-commandes]").value;
    // Une recherche (réclamation) cherche dans TOUTES les commandes, quels que soient le statut et la date
    const liste = donnees.commandes.filter(function (c) {
      if (q) return correspond(c, q);
      if (filtreStatut && c.statut !== filtreStatut) return false;
      return dansPeriode(dateDeReference(c), periodeCommandes);
    });
    $("[data-resultat-commandes]").textContent = q
      ? (liste.length ? pluriel(liste.length, "commande") + " trouvée" + (liste.length > 1 ? "s" : "") + " (recherche dans toutes les commandes)" : "")
      : pluriel(liste.length, "commande");
    document.querySelectorAll("[data-statut]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.statut === filtreStatut ? "true" : "false"); });
    const doublons = chercherDoublons(donnees.commandes);
    $("[data-liste-commandes]").innerHTML = liste.length ? liste.map(function (c) {
      const s = STATUTS[c.statut];
      const b = bilan([c]);
      const manuel = c.canal === "MANUEL";
      return '<article class="commande commande-admin" data-id="' + c.id + '">' +
        '<div class="commande-tete"><b>' + echapper(c.numero) + "</b>" +
          (manuel ? '<span class="etiquette-manuel">Ajoutée par toi</span>' : "") +
          (doublons[c.id] ? '<span class="etiquette-doublon" title="Même téléphone et mêmes articles que ' + echapper(doublons[c.id]) + '">Doublon possible · ' + echapper(doublons[c.id]) + "</span>" : "") +
          (c.livreur_id ? '<span class="etiquette-livreur">' + icone("livraison") + (c.statut === "VALIDEE" ? "Livrée par " : "Prise par ") + echapper(nomLivreur(c.livreur_id)) + "</span>" : "") +
          '<span class="statut statut-' + s.classe + '">' + s.texte + "</span></div>" +
        // Dates complètes : utiles en cas de réclamation
        '<p class="commande-dates">' + (manuel ? "Vente du " + dateCourte(c.created_at) : "Commandée le " + dateComplete(c.created_at)) +
          (c.statut === "VALIDEE" && c.validee_le && !manuel ? "<br>Livrée le " + dateComplete(c.validee_le) : "") +
          (c.statut === "ANNULEE" && c.annulee_le ? "<br>Annulée le " + dateComplete(c.annulee_le) +
            (c.annulee_par === "CLIENTE" ? " <b>par la cliente</b>" + (MOTIFS_ANNULATION[c.annulation_motif] ? " (" + MOTIFS_ANNULATION[c.annulation_motif] + ")" : "") : "") : "") + "</p>" +
        // « Injoignable / Reportée » signalé par le livreur (motif, heure, note)
        (MOTIFS_SIGNALEMENT[c.signalement] ? '<div class="signal-bandeau">' + icone("horloge") + "<p><b>" +
          (c.statut === "EN_ATTENTE" ? "" : "Signalé avant : ") + echapper(MOTIFS_SIGNALEMENT[c.signalement].court) + "</b>" +
          (c.signale_le ? " · le " + dateComplete(c.signale_le) : "") + (c.livreur_id ? " · " + echapper(nomLivreur(c.livreur_id)) : "") +
          (c.signalement_note ? '<span class="signal-note">« ' + echapper(c.signalement_note) + " »</span>" : "") + "</p></div>" : "") +
        '<div class="commande-client">' +
          "<p><b>" + echapper(c.nom_client) + "</b>" + (c.telephone ? " · " + echapper(c.telephone) : "") + "</p>" +
          (c.adresse ? "<p>" + icone("lieu") + echapper(c.adresse) + (c.zone ? " — " + echapper(c.zone) : "") + "</p>" : "") +
          (/^https?:\/\/\S+$/i.test(c.localisation || "") ? '<p><a class="lien-carte" href="' + echapper(c.localisation).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">' + icone("lieu") + "Voir sur la carte</a></p>" : "") +
          "<p>" + icone("paiement") + (PAIEMENTS[c.mode_paiement] || c.mode_paiement) + (c.user_id ? ' · <span class="etiquette-compte">a un compte</span>' : "") + "</p>" +
          (c.note ? '<p class="commande-note">« ' + echapper(c.note) + " »</p>" : "") +
        "</div>" +
        '<ul class="commande-lignes">' + (c.commande_lignes || []).map(function (l) {
          const x = parts(l);
          return "<li><span>" + l.quantite + " × " + echapper(l.nom_produit) +
            (x.partenaire ? '<small class="ligne-partenaire">Partenaire : ' + formaterPrix(x.soretoul) + " pour toi · " + formaterPrix(x.reverser) + " à reverser</small>" : "") +
            "</span><span>" + formaterPrix(x.vente) + "</span></li>";
        }).join("") +
          (c.reduction ? '<li class="ligne-reduction"><span>Réduction accordée</span><span>− ' + formaterPrix(c.reduction) + "</span></li>" : "") +
          (manuel ? "" : "<li><span>Livraison</span><span>" + (c.frais_livraison === null ? "à confirmer" : formaterPrix(c.frais_livraison)) + "</span></li>") + "</ul>" +
        '<div class="commande-pied"><span>' + (b.reverser ? "Pour toi " + formaterPrix(b.soretoul) + " · à reverser " + formaterPrix(b.reverser) : "") + "</span><b>" + (c.reduction ? "Encaissé " + formaterPrix(c.total - c.reduction) : "Total " + formaterPrix(c.total)) + "</b></div>" +
        (c.statut === "EN_ATTENTE" && livreurs().length ? '<label class="champ-reduction champ-livreur">Livreur<select data-confier="' + c.id + '">' +
          '<option value="">— Libre : tous les livreurs la voient —</option>' +
          livreurs().map(function (l) { return '<option value="' + echapper(l.id) + '"' + (l.id === c.livreur_id ? " selected" : "") + ">" + echapper(l.nom || l.email) + "</option>"; }).join("") +
          "</select></label>" : "") +
        (c.statut === "EN_ATTENTE" ? '<label class="champ-reduction">Réduction accordée (F)<input type="number" min="0" max="' + c.sous_total + '" step="100" inputmode="numeric" placeholder="0"' + (c.reduction ? ' value="' + Number(c.reduction) + '"' : "") + ' data-reduction="' + c.id + '"></label>' : "") +
        (c.statut === "EN_ATTENTE" && livreurs().length ? '<p class="admin-aide aide-livreur">Si c\'est le livreur qui touche « Livrée », la réduction gardée est celle enregistrée avec « Modifier »' + (c.reduction ? " (" + formaterPrix(c.reduction) + ")" : " (aucune)") + ".</p>" : "") +
        '<div class="commande-actions">' +
          (telWa(c.telephone) ? '<a class="btn btn-whatsapp" href="https://wa.me/' + telWa(c.telephone) + "?text=" + encodeURIComponent(messageClient(c)) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "Écrire</a>" +
            '<a class="btn btn-contour" href="tel:+' + telWa(c.telephone) + '">' + icone("telephone") + "Appeler</a>" : "") +
          // « En route / Colis envoyé » : quand tu livres toi-même ou que le colis part en région
          (c.statut === "EN_ATTENTE" ? (c.en_route_le
            ? '<span class="etiquette-avis">' + icone("livraison") + "En route depuis " + dateHeure(c.en_route_le) + '</span><button class="btn btn-contour" type="button" data-en-route="' + c.id + '" data-annuler-route="1">Pas encore parti</button>'
            : '<button class="btn btn-contour" type="button" data-en-route="' + c.id + '">' + icone("livraison") + "En route / Colis envoyé</button>") : "") +
          (c.statut === "EN_ATTENTE" ? '<button class="btn btn-principal" type="button" data-livrer="' + c.id + '">' + icone("coche") + "Livrée</button>" : "") +
          (c.statut === "VALIDEE" ? boutonAvis(c) : "") +
          (c.statut !== "ANNULEE" ? '<button class="btn btn-contour" type="button" data-modifier="' + c.id + '">Modifier</button>' +
            '<button class="btn btn-annuler" type="button" data-annuler="' + c.id + '">Annuler</button>' : "") +
        "</div>" +
      "</article>";
    }).join("") : '<p class="admin-vide">' + (q ? "Aucune commande trouvée avec « " + echapper($("[data-recherche-commande]").value.trim()) + " ». Vérifie le numéro." : "Aucune commande ici pour cette période.") + "</p>";
  }

  async function changerStatut(id, action) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    let reduction = 0;
    if (action === "livrer") {
      const champ = document.querySelector('[data-reduction="' + id + '"]');
      reduction = champ && champ.value !== "" ? parseInt(champ.value, 10) : 0;
      if (isNaN(reduction) || reduction < 0 || reduction > c.sous_total) { Panier.notifier("La réduction doit être entre 0 et " + formaterPrix(c.sous_total) + "."); return; }
    }
    if (apercu) {
      const signe = action === "livrer" ? -1 : (c.statut === "VALIDEE" ? 1 : 0);
      (c.commande_lignes || []).forEach(function (l) {
        (COMPOSITION_EXEMPLE[l.produit_id] || [l.produit_id]).forEach(function (id) {
          const p = produitParId(id);
          if (p && !p.est_pack) p.stock_restant = Math.max(0, p.stock_restant + signe * l.quantite);
        });
      });
      c.statut = action === "livrer" ? "VALIDEE" : "ANNULEE";
      if (action === "livrer") { c.validee_le = new Date().toISOString(); c.reduction = reduction; }
      calculerExemple();
      dessinerTout();
      Panier.notifier(c.numero + (action === "livrer" ? " : livrée" : " : annulée"));
      return;
    }
    const r = action === "livrer"
      ? await sb.rpc("valider_commande", { p_commande_id: id, p_reduction: reduction })
      : await sb.rpc("annuler_commande", { p_commande_id: id });
    if (r.error) { erreur(r.error); return; }
    Panier.notifier(c.numero + (action === "livrer" ? " : livrée, stock mis à jour" : " : annulée"));
    charger();
  }

  /* ---------- Livreurs ----------
     Chaque livreur voit toutes les commandes en attente pas encore prises
     (livreur.html), touche « Je suis en route » puis « Livrée ». Ici, tu peux
     aussi donner toi-même une commande à un livreur, ou la remettre libre. */
  async function confier(id, livreurId) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    if (!c) return;
    if (!apercu) {
      const r = await sb.rpc("confier_commande", { p_commande_id: id, p_livreur_id: livreurId || null });
      if (r.error) { erreur(r.error); dessinerCommandes(); return; }
    }
    c.livreur_id = livreurId || null;
    c.confiee_le = livreurId ? new Date().toISOString() : null;
    c.en_route_le = null;
    dessinerCommandes();
    Panier.notifier(c.numero + (livreurId ? " donnée à " + nomLivreur(livreurId) : " est libre : tous les livreurs la voient"));
  }
  /* « En route / Colis envoyé » : la cliente voit « En cours de livraison » sur sa page de suivi */
  document.addEventListener("click", async function (e) {
    const b = e.target.closest("[data-en-route]");
    if (!b) return;
    const c = donnees.commandes.find(function (x) { return x.id === b.dataset.enRoute; });
    if (!c) return;
    const partir = !b.dataset.annulerRoute;
    if (!apercu) {
      b.disabled = true;
      const r = await sb.rpc("marquer_en_route", { p_commande_id: c.id, p_en_route: partir });
      if (r.error) { b.disabled = false; erreur(r.error); return; }
    }
    c.en_route_le = partir ? (c.en_route_le || new Date().toISOString()) : null;
    dessinerCommandes();
    Panier.notifier(c.numero + (partir ? " : la cliente voit « En cours de livraison » ✓" : " : plus en route"));
  });
  document.addEventListener("change", function (e) {
    const s = e.target.closest("[data-confier]");
    if (s) confier(s.dataset.confier, s.value);
  });

  const fenLivreurs = $("[data-fenetre-livreurs]");
  const formLivreur = $("[data-form-livreur]");
  function dessinerLivreurs() {
    const liste = livreurs();
    $("[data-liste-livreurs]").innerHTML = liste.length ? liste.map(function (l) {
      const n = donnees.commandes.filter(function (c) { return c.livreur_id === l.id && c.statut === "EN_ATTENTE"; }).length;
      return '<li><span><b>' + echapper(l.nom || l.email) + "</b><small>" + echapper(l.email || "") + " · " + (n ? n + " à livrer" : "rien à livrer") + "</small>" +
        // Son numéro est montré à la cliente pendant la livraison (page « Où en est ma commande ? »)
        (l.telephone ? "<small>" + icone("telephone") + echapper(l.telephone) + "</small>"
          : '<small class="livreur-sans-tel">Pas de numéro : il doit l\'ajouter dans « Mon compte » pour que la cliente puisse l\'appeler</small>') + "</span>" +
        '<button class="btn btn-annuler" type="button" data-retirer-livreur="' + echapper(l.id) + '">Retirer</button></li>';
    }).join("") : '<li class="admin-vide">Pas encore de livreur.</li>';
    const lien = new URL("livreur", location.href).href.replace(/\.html$/, "");
    const a = $("[data-lien-livreur]");
    a.href = lien; a.textContent = lien;
    $("[data-partager-livreur]").href = "https://wa.me/?text=" + encodeURIComponent(
      "Bonjour ! Voici ton espace livreur SORETOUL MARKET 🛵 : " + lien + "\nConnecte-toi avec l'e-mail et le mot de passe de ton compte. Tu y verras les commandes à livrer.");
  }
  function ouvrirLivreurs() {
    formLivreur.reset();
    dessinerLivreurs();
    fenLivreurs.hidden = false;
  }
  function fermerLivreurs() { fenLivreurs.hidden = true; }
  formLivreur.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!formLivreur.reportValidity()) return;
    const email = formLivreur.email.value.trim().toLowerCase();
    if (apercu) {
      if (!livreurs().some(function (l) { return l.email === email; })) {
        donnees.profils.push({ id: "l" + Date.now(), nom: email.split("@")[0], email: email, role: "livreur" });
      }
    } else {
      const r = await sb.rpc("nommer_livreur", { p_email: email });
      if (r.error) { erreur(r.error); return; }
      const p = donnees.profils.find(function (x) { return x.id === r.data.id; });
      if (p) p.role = "livreur"; else donnees.profils.push(r.data);
    }
    formLivreur.reset();
    dessinerLivreurs();
    dessinerCommandes();
    Panier.notifier("Livreur ajouté ✓");
  });
  async function retirerLivreur(id) {
    const nom = nomLivreur(id);
    if (!apercu) {
      const r = await sb.rpc("retirer_livreur", { p_livreur_id: id });
      if (r.error) { erreur(r.error); return; }
    }
    const p = donnees.profils.find(function (x) { return x.id === id; });
    if (p) p.role = "client";
    donnees.commandes.forEach(function (c) {
      if (c.livreur_id === id && c.statut === "EN_ATTENTE") { c.livreur_id = null; c.confiee_le = null; }
    });
    dessinerLivreurs();
    dessinerCommandes();
    Panier.notifier(nom + " n'est plus livreur");
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-ouvrir-livreurs]")) ouvrirLivreurs();
    if (e.target.closest("[data-fermer-livreurs]") || e.target === fenLivreurs) fermerLivreurs();
    const rl = e.target.closest("[data-retirer-livreur]");
    if (rl) {
      // Deux touches pour retirer
      if (rl.dataset.confirme) retirerLivreur(rl.dataset.retirerLivreur);
      else { rl.dataset.confirme = "1"; rl.classList.add("btn-annuler-confirme"); rl.textContent = "Sûre ? Touche encore"; }
    }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !fenLivreurs.hidden) fermerLivreurs(); });

  /* ---------- Modifier une commande (articles, client, livraison, paiement…) ----------
     La base (modifier_commande) refait tous les calculs et gère le stock :
     ce qui est calculé ici sert seulement à afficher le total pendant qu'on tape. */
  let modifEnCours = null;
  const fenModif = $("[data-fenetre-modif]");
  const formModif = $("[data-form-modif]");

  function ligneModif(slug, quantite) {
    const c = modifEnCours;
    const options = donnees.produits.filter(function (p) { return p.actif || c.anciens[p.id]; })
      .sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0) || a.id - b.id; })
      .map(function (p) {
        const ancien = c.anciens[p.id];
        const stock = p.stock_disponible === undefined ? p.stock_restant : p.stock_disponible;
        const epuise = !ancien && stock <= 0;
        return '<option value="' + echapper(p.slug) + '"' + (p.slug === slug ? " selected" : "") + (epuise ? " disabled" : "") + ">" +
          echapper(p.nom) + " — " + formaterPrix(ancien ? ancien.prix_unitaire : p.prix) +
          (!p.actif ? " (plus en vente)" : epuise ? " (épuisé)" : "") + "</option>";
      }).join("");
    $("[data-modif-articles]").insertAdjacentHTML("beforeend",
      '<div class="vente-ligne"><label>Article<select name="slug" required><option value="">Choisis…</option>' + options + "</select></label>" +
      '<label>Qté<input name="quantite" type="number" min="1" max="50" step="1" value="' + (quantite || 1) + '" inputmode="numeric" required></label>' +
      '<button class="btn-enlever" type="button" data-modif-enlever aria-label="Retirer cet article">×</button></div>');
  }

  function ouvrirModif(id) {
    const c = donnees.commandes.find(function (x) { return x.id === id; });
    if (!c || c.statut === "ANNULEE") return;
    const manuel = c.canal === "MANUEL";
    // Prix de chaque article déjà commandé (il garde ce prix)
    const anciens = {};
    const perdus = [];
    (c.commande_lignes || []).forEach(function (l) {
      if (l.produit_id !== null && produitParId(l.produit_id)) anciens[l.produit_id] = l;
      else perdus.push(l.nom_produit);
    });
    modifEnCours = { c: c, anciens: anciens, manuel: manuel };

    formModif.reset();
    $("[data-modif-titre]").textContent = "Modifier la commande " + c.numero;
    $("[data-modif-aide]").textContent = (c.statut === "VALIDEE"
      ? "Commande déjà livrée : le stock sera corrigé tout seul (anciens articles remis, nouveaux retirés)."
      : "Commande en attente : le stock sera retiré seulement quand tu toucheras « Livrée ».") +
      " Un article déjà commandé garde son prix." +
      (perdus.length ? " Article supprimé de la boutique, qui sera retiré : " + perdus.join(", ") + "." : "");
    $("[data-modif-articles]").innerHTML = "";
    const lignes = (c.commande_lignes || []).filter(function (l) { return anciens[l.produit_id]; });
    if (lignes.length) lignes.forEach(function (l) { ligneModif(produitParId(l.produit_id).slug, l.quantite); });
    else ligneModif("", 1);

    // Zones : celle de la commande est choisie (elle est enregistrée par son nom)
    const zoneActuelle = ZONES_LIVRAISON.find(function (z) { return z.nom === c.zone; });
    formModif.zone.innerHTML = '<option value="">' + (manuel ? "Pas de livraison" : "Choisis…") + "</option>" +
      ZONES_LIVRAISON.map(function (z) {
        return '<option value="' + echapper(z.id) + '"' + (zoneActuelle && zoneActuelle.id === z.id ? " selected" : "") + ">" + echapper(z.nom) + "</option>";
      }).join("");
    // Dates : commande (ou vente ajoutée) ; livraison seulement pour une commande du site déjà livrée
    const avecLivraison = c.statut === "VALIDEE" && !manuel;
    $("[data-modif-libelle-date]").textContent = manuel ? "Date de la vente" : "Date de la commande";
    formModif.date.value = jour(c.created_at);
    formModif.date.max = aujourdhui();
    $("[data-modif-champ-livraison]").hidden = !avecLivraison;
    formModif.date_livraison.required = avecLivraison;
    formModif.date_livraison.value = avecLivraison ? jour(c.validee_le || c.created_at) : "";
    formModif.date_livraison.max = aujourdhui();
    formModif.nom.value = c.nom_client || "";
    formModif.telephone.value = c.telephone || "";
    formModif.adresse.value = c.adresse || "";
    formModif.paiement.value = PAIEMENTS[c.mode_paiement] ? c.mode_paiement : "LIVRAISON";
    formModif.reduction.value = c.reduction ? c.reduction : "";
    formModif.note.value = c.note || "";
    // Commande du site : téléphone, adresse et zone obligatoires. Vente ajoutée : facultatifs.
    [formModif.telephone, formModif.adresse, formModif.zone].forEach(function (el) { el.required = !manuel; });

    majTotalModif();
    fenModif.hidden = false;
    formModif.querySelector("select").focus();
  }
  function fermerModif() { fenModif.hidden = true; modifEnCours = null; }

  function lireModif() {
    const f = formModif;
    const articles = [];
    let st = 0;
    f.querySelectorAll(".vente-ligne").forEach(function (l) {
      const slug = l.querySelector("select").value, q = parseInt(l.querySelector("input").value, 10);
      if (!slug || !(q > 0)) return;
      articles.push({ slug: slug, quantite: q });
      const p = donnees.produits.find(function (x) { return x.slug === slug; });
      const ancien = p && modifEnCours.anciens[p.id];
      if (p) st += (ancien ? ancien.prix_unitaire : p.prix) * q;
    });
    const zone = ZONES_LIVRAISON.find(function (z) { return z.id === f.zone.value; });
    const frais = zone ? zone.frais : (modifEnCours.manuel ? 0 : null);
    const reduction = f.reduction.value === "" ? 0 : parseInt(f.reduction.value, 10);
    return { articles: articles, sousTotal: st, zone: zone, frais: frais, reduction: reduction };
  }
  function majTotalModif() {
    if (!modifEnCours) return;
    const v = lireModif();
    const total = v.sousTotal + (v.frais || 0);
    $("[data-modif-total]").innerHTML = v.articles.length
      ? "Total : <b>" + formaterPrix(total) + "</b>" +
        "<small>Articles " + formaterPrix(v.sousTotal) + " · Livraison " + (v.zone && v.frais === null ? "à confirmer" : formaterPrix(v.frais || 0)) +
        (v.reduction > 0 ? " · Réduction − " + formaterPrix(v.reduction) + " (encaissé " + formaterPrix(total - v.reduction) + ")" : "") + "</small>"
      : "Choisis au moins un article.";
  }

  // Aperçu seulement : même travail que modifier_commande dans la base
  function modifierExemple(c, v) {
    const anciens = modifEnCours.anciens;
    const qte = {};
    v.articles.forEach(function (a) { qte[a.slug] = (qte[a.slug] || 0) + a.quantite; });
    const lignes = Object.keys(qte).map(function (slug) {
      const p = donnees.produits.find(function (x) { return x.slug === slug; });
      const a = anciens[p.id];
      return { nom_produit: p.nom, quantite: qte[slug], prix_unitaire: a ? a.prix_unitaire : p.prix, produit_id: p.id,
        type_vente: a ? a.type_vente : p.type_vente, commission_unitaire: a ? a.commission_unitaire : (estPartenaire(p) ? p.commission_unitaire : null),
        cout_unitaire: a ? a.cout_unitaire : (estPartenaire(p) ? null : p.cout_revient) };
    });
    if (c.statut === "VALIDEE") {
      const besoins = function (ls) {
        const b = {};
        ls.forEach(function (l) { (COMPOSITION_EXEMPLE[l.produit_id] || [l.produit_id]).forEach(function (id) { b[id] = (b[id] || 0) + l.quantite; }); });
        return b;
      };
      const avant = besoins(c.commande_lignes || []), apres = besoins(lignes);
      Object.keys(apres).forEach(function (id) {
        const p = produitParId(Number(id)), dispo = p.stock_restant + (avant[id] || 0);
        if (dispo < apres[id]) throw new Error("Stock insuffisant pour « " + p.nom + " » : il en reste " + dispo + ", il en faut " + apres[id] + ". Rien n'a été changé.");
      });
      Object.keys(avant).forEach(function (id) { produitParId(Number(id)).stock_restant += avant[id]; });
      Object.keys(apres).forEach(function (id) { produitParId(Number(id)).stock_restant -= apres[id]; });
    }
    const st = somme(lignes, function (l) { return l.prix_unitaire * l.quantite; });
    // Dates : jour inchangé = heure gardée ; jour changé = maintenant (aujourd'hui) ou midi
    if (v.date && v.date !== jour(c.created_at)) c.created_at = momentDe(v.date);
    if (c.statut === "VALIDEE") {
      if (c.canal === "MANUEL") c.validee_le = c.created_at;
      else if (v.dateLivraison && v.dateLivraison !== jour(c.validee_le || "")) c.validee_le = momentDe(v.dateLivraison);
    }
    donnees.commandes.sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); });
    Object.assign(c, { commande_lignes: lignes, nom_client: v.nom, telephone: v.telephone || null, adresse: v.adresse || null,
      zone: v.zone ? v.zone.nom : null, mode_paiement: v.paiement, note: v.note || null, reduction: v.reduction,
      sous_total: st, frais_livraison: v.frais, total: st + (v.frais || 0) });
  }

  formModif.addEventListener("input", majTotalModif);
  formModif.addEventListener("change", majTotalModif);
  formModif.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (!modifEnCours) return;
    const c = modifEnCours.c;
    if (!formModif.reportValidity()) return;
    const v = lireModif();
    v.nom = formModif.nom.value.trim();
    v.telephone = formModif.telephone.value.trim();
    v.adresse = formModif.adresse.value.trim();
    v.paiement = formModif.paiement.value;
    v.note = formModif.note.value.trim();
    if (!v.articles.length) { Panier.notifier("Choisis au moins un article."); return; }
    if (v.nom.length < 2) { Panier.notifier("Écris le nom du client (2 lettres minimum)."); return; }
    if (isNaN(v.reduction) || v.reduction < 0 || v.reduction > v.sousTotal) { Panier.notifier("La réduction doit être entre 0 et " + formaterPrix(v.sousTotal) + "."); return; }
    v.date = formModif.date.value;
    v.dateLivraison = $("[data-modif-champ-livraison]").hidden ? "" : formModif.date_livraison.value;
    if (v.date > aujourdhui() || v.dateLivraison > aujourdhui()) { Panier.notifier("La date ne peut pas être dans le futur."); return; }
    if (v.dateLivraison && v.dateLivraison < v.date) { Panier.notifier("La date de livraison ne peut pas être avant la date de la commande."); return; }
    const bouton = formModif.querySelector('[type="submit"]');
    if (apercu) {
      try { modifierExemple(c, v); } catch (err) { Panier.notifier(err.message); return; }
      calculerExemple();
      fermerModif();
      dessinerTout();
      Panier.notifier(c.numero + " : modifiée");
      return;
    }
    bouton.disabled = true;
    const r = await sb.rpc("modifier_commande", {
      p_commande_id: c.id, p_articles: v.articles, p_nom: v.nom, p_telephone: v.telephone || null,
      p_adresse: v.adresse || null, p_zone: v.zone ? v.zone.id : null, p_mode_paiement: v.paiement,
      p_reduction: v.reduction, p_note: v.note || null,
      p_date: v.date || null, p_date_livraison: v.dateLivraison || null
    });
    bouton.disabled = false;
    if (r.error) { erreur(r.error); return; }   // la fenêtre reste ouverte : rien n'est perdu
    fermerModif();
    Panier.notifier(c.numero + " : modifiée" + (c.statut === "VALIDEE" ? ", stock mis à jour" : ""));
    charger();   // recharge la liste des commandes et les chiffres
  });
  fenModif.addEventListener("click", function (e) {
    if (e.target.closest("[data-fermer-modif]")) fermerModif();
    if (e.target.closest("[data-modif-ligne]")) { ligneModif("", 1); majTotalModif(); }
    const enl = e.target.closest("[data-modif-enlever]");
    if (enl) {
      if (formModif.querySelectorAll(".vente-ligne").length > 1) enl.closest(".vente-ligne").remove();
      else Panier.notifier("Une commande garde au moins un article. Pour tout enlever, utilise « Annuler ».");
      majTotalModif();
    }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && modifEnCours) fermerModif(); });

  /* ---------- 3. Produits & stock ---------- */
  function champ(libelle, nom, valeur, options) {
    options = options || {};
    return "<label>" + libelle + '<input name="' + nom + '" type="number" min="0" step="1" inputmode="numeric" value="' +
      (valeur === null || valeur === undefined ? "" : valeur) + '"' + (options.vide ? ' placeholder="' + options.vide + '"' : "") +
      (options.requis ? " required" : "") + (options.bloque ? ' disabled title="' + options.bloque + '"' : "") + "></label>";
  }
  function teteProduit(p, sous) {
    const local = CATALOGUE.find(function (x) { return x.slug === p.slug; }) || {};
    return '<div class="ligne-produit-tete"><img src="' + echapper(local.image || p.image || "images/logo-icone.png") + '" alt="" width="56" height="56">' +
      '<div class="ligne-produit-nom"><b>' + echapper(p.nom) + "</b><small>" + sous + "</small></div></div>";
  }
  function piedProduit(p) {
    return '<div class="ligne-produit-actions"><label class="case"><input name="actif" type="checkbox"' + (p.actif ? " checked" : "") + "> En vente</label>" +
      '<button class="btn btn-principal" type="submit">Enregistrer</button></div>';
  }
  function marge(p) {
    if (p.cout_revient === null || p.cout_revient === undefined) return p.est_pack ? "Pack · remplis les coûts d'achat des produits du pack" : "Ajoute ton coût d'achat pour voir ton bénéfice";
    const benef = p.prix - p.cout_revient;
    return (p.est_pack ? "Pack · " : "") + "Coût de revient " + formaterPrix(p.cout_revient) + " · <b class=\"benef\">Bénéfice " + formaterPrix(benef) +
      (p.prix ? " (" + (Math.round(benef / p.prix * 1000) / 10).toLocaleString("fr-FR") + " %)" : "") + "</b>";
  }

  // Coût des articles d'un pack (sans l'emballage) = coût de revient − emballage & cadeaux
  function coutArticlesPack(p) {
    return p.cout_revient === null || p.cout_revient === undefined ? null : p.cout_revient - (p.cout_extra || 0);
  }

  // Contenu d'un pack : [{ produit, quantite }]
  function composants(pack) {
    return donnees.packs.filter(function (x) { return x.pack_id === pack.id; })
      .map(function (x) { return { produit: produitParId(x.composant_id), quantite: x.quantite || 1 }; })
      .filter(function (x) { return x.produit; });
  }
  function infoCalcul(titre, valeur, detail) {
    return '<p class="info-calcul"><span>' + titre + "</span><b>" + valeur + "</b>" + (detail ? "<small>" + detail + "</small>" : "") + "</p>";
  }
  // Stock d'un pack = combien de packs tu peux faire avec tes articles
  function stockPack(p) {
    const comp = composants(p);
    const n = p.stock_disponible === undefined ? 0 : p.stock_disponible;
    const limites = comp.filter(function (x) { return Math.floor(x.produit.stock_restant / x.quantite) === n; })
      .map(function (x) { return x.produit.nom.replace(/ (dentaire|à dents électrique|de brosses à dents|3 en 1 inoxydable)$/, "") + "\u00a0(" + x.produit.stock_restant + "\u00a0en stock)"; });
    return infoCalcul("Stock du pack", pluriel(n, "pack") + " possible" + (n > 1 ? "s" : ""),
      limites.length ? (n ? "Limité par " : "Épuisé : ") + limites.join(", ") : "");
  }

  /* ---------- Avis des clientes ----------
     1. Commande livrée → bouton « Demander un avis » : WhatsApp s'ouvre avec
        un message + le lien personnel de la cliente (avis?j=clé secrète).
     2. Elle met ses étoiles et son texte sur le site.
     3. Ici : « Publier » (il s'affiche sur l'accueil et la fiche produit)
        ou « Ne pas publier ». Rien ne s'affiche sans ton accord. */
  function avisDe(c) { return (donnees.avis || []).find(function (a) { return a.commande_id === c.id; }); }
  function lienAvis(c) { return new URL("avis?j=" + encodeURIComponent(c.avis_jeton || "exemple"), location.href).href; }
  function etoiles(n) { return '<span class="admin-etoiles" aria-label="' + n + ' sur 5">' + "★".repeat(n) + '<span class="avis-etoiles-vides">' + "★".repeat(5 - n) + "</span></span>"; }
  function boutonAvis(c) {
    const a = avisDe(c);
    if (a) return '<span class="etiquette-avis">' + etoiles(a.note) + (a.statut === "PUBLIE" ? " Avis publié" : a.statut === "MASQUE" ? " Avis non publié" : " Avis à publier") + "</span>";
    if (!telWa(c.telephone) || c.canal === "MANUEL" && !c.avis_jeton) return "";
    const prenom = (c.nom_client || "").split(" ")[0];
    const msg = "Bonjour " + prenom + ", ici SORETOUL MARKET 😊 Merci pour votre confiance ! " +
      "Votre avis nous aiderait beaucoup (1 minute, quelques étoiles suffisent) : " + lienAvis(c);
    return '<a class="btn btn-contour" href="https://wa.me/' + telWa(c.telephone) + "?text=" + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + icone("etoile") + "Demander un avis</a>";
  }
  function ligneAvis(a, publie) {
    const c = donnees.commandes.find(function (x) { return x.id === a.commande_id; });
    return "<li>" +
      '<div class="avis-admin-tete">' + etoiles(a.note) + "<b>" + echapper(a.prenom) + "</b><small>" + (c ? echapper(c.numero) + " · " : "") + dateCourte(a.created_at) + "</small></div>" +
      (a.produits ? '<p class="avis-admin-produit">' + echapper(a.produits) + "</p>" : "") +
      "<blockquote>" + (a.texte ? echapper(a.texte) : "<i>Pas de texte, seulement les étoiles.</i>") + "</blockquote>" +
      '<div class="alertes-stock-actions">' + (publie
        ? '<button class="btn btn-contour" type="button" data-avis-statut="MASQUE" data-avis-id="' + a.id + '">Retirer du site</button>'
        : '<button class="btn btn-principal" type="button" data-avis-statut="PUBLIE" data-avis-id="' + a.id + '">' + icone("coche") + "Publier</button>" +
          '<button class="btn btn-contour" type="button" data-avis-statut="MASQUE" data-avis-id="' + a.id + '">Ne pas publier</button>') +
      "</div></li>";
  }
  function dessinerAvis() {
    const tous = donnees.avis || [];
    const attente = tous.filter(function (a) { return a.statut === "EN_ATTENTE"; });
    const publies = tous.filter(function (a) { return a.statut === "PUBLIE"; });
    $("[data-carte-avis]").hidden = !attente.length && !publies.length;
    $("[data-nb-avis]").textContent = attente.length || "";
    $("[data-liste-avis]").innerHTML = attente.length ? attente.map(function (a) { return ligneAvis(a, false); }).join("")
      : '<li class="admin-vide">Aucun avis à publier pour le moment.</li>';
    $("[data-avis-publies-bloc]").hidden = !publies.length;
    $("[data-nb-avis-publies]").textContent = publies.length;
    $("[data-liste-avis-publies]").innerHTML = publies.map(function (a) { return ligneAvis(a, true); }).join("");
  }
  document.addEventListener("click", async function (e) {
    const b = e.target.closest("[data-avis-statut]");
    if (!b) return;
    const id = Number(b.dataset.avisId), statut = b.dataset.avisStatut;
    const maj = { statut: statut, publie_le: statut === "PUBLIE" ? new Date().toISOString() : null };
    if (!apercu) {
      b.disabled = true;
      const r = await sb.from("avis").update(maj).eq("id", id);
      if (r.error) { b.disabled = false; erreur(r.error); return; }
    }
    const a = donnees.avis.find(function (x) { return x.id === id; });
    if (a) Object.assign(a, maj);
    dessinerAvis();
    dessinerCommandes();
    Panier.notifier(statut === "PUBLIE" ? "Avis publié sur le site ✓" : "Avis retiré du site");
  });

  /* ---------- « Préviens-moi » : clientes à prévenir au retour d'un produit ---------- */
  function dessinerAlertes() {
    const liste = donnees.alertes || [];
    $("[data-carte-alertes]").hidden = !liste.length;
    $("[data-nb-alertes]").textContent = liste.length || "";
    $("[data-liste-alertes]").innerHTML = liste.map(function (a) {
      const p = produitParId(a.produit_id);
      const nomP = p ? p.nom : "un produit";
      const dispo = p && (p.est_pack ? p.stock_disponible : p.stock_restant) > 0;
      const msg = "Bonjour" + (a.nom ? " " + a.nom : "") + ", ici SORETOUL MARKET 😊 Bonne nouvelle : « " + nomP + " » est de retour ! Vous pouvez le commander sur le site ou en répondant à ce message.";
      return "<li><span><b>" + echapper(a.nom || "Cliente") + " · " + echapper(a.telephone) + "</b><small>Attend : " + echapper(nomP) +
          (dispo ? " · <b>de nouveau en stock</b>" : " · toujours épuisé") + " · depuis le " + dateCourte(a.created_at) + "</small></span>" +
        '<span class="alertes-stock-actions">' +
          (telWa(a.telephone) ? '<a class="btn btn-whatsapp" href="https://wa.me/' + telWa(a.telephone) + "?text=" + encodeURIComponent(msg) + '" target="_blank" rel="noopener">' + icone("whatsapp") + "Écrire</a>" : "") +
          '<button class="btn btn-contour" type="button" data-alerte-prevenue="' + a.id + '">' + icone("coche") + "Prévenue</button>" +
        "</span></li>";
    }).join("");
  }
  document.addEventListener("click", async function (e) {
    const b = e.target.closest("[data-alerte-prevenue]");
    if (!b) return;
    const id = Number(b.dataset.alertePrevenue);
    if (!apercu) {
      const r = await sb.from("alertes_stock").update({ prevenue_le: new Date().toISOString() }).eq("id", id);
      if (r.error) { erreur(r.error); return; }
    }
    donnees.alertes = donnees.alertes.filter(function (a) { return a.id !== id; });
    dessinerAlertes();
    Panier.notifier("Cliente prévenue ✓");
  });

  function dessinerProduits() {
    const propres = donnees.produits.filter(function (p) { return !estPartenaire(p); });
    const partenaires = donnees.produits.filter(estPartenaire);

    $("[data-liste-produits]").innerHTML = propres.map(function (p) {
      const faible = !p.est_pack && p.stock_restant <= seuil(p);
      return '<form class="ligne-produit' + (p.actif ? "" : " en-pause") + '" data-produit="' + p.id + '">' +
        teteProduit(p, (faible ? '<span class="note-stock">' + (p.stock_restant === 0 ? "Épuisé" : "Stock faible") + "</span> · " : "") + marge(p)) +
        '<div class="ligne-produit-champs">' +
          champ("Prix (F)", "prix", p.prix, { requis: true }) +
          champ("Prix barré", "prix_barre", p.prix_barre, { vide: "—" }) +
          (p.est_pack
            ? infoCalcul("Coût des articles", coutArticlesPack(p) === null ? "—" : formaterPrix(coutArticlesPack(p)), "calculé tout seul")
            : champ("Coût d'achat", "cout_achat", p.cout_achat, { vide: "à remplir" })) +
          champ("Emballage & cadeaux", "cout_extra", p.cout_extra, { vide: "0", pas: 1 }) +
          (p.est_pack ? stockPack(p) : champ("Stock", "stock", p.stock_restant, { pas: 1, requis: true }) +
            champ("Alerte si stock ≤", "seuil_alerte", seuil(p), { requis: true })) +
        "</div>" + piedProduit(p) +
      "</form>";
    }).join("");

    $("[data-liste-partenaires]").innerHTML = partenaires.length ? partenaires.map(function (p) {
      const com = p.commission_unitaire === null || p.commission_unitaire === undefined ? COMMISSION_DEFAUT : p.commission_unitaire;
      return '<form class="ligne-produit ligne-partenaire-produit' + (p.actif ? "" : " en-pause") + '" data-produit="' + p.id + '">' +
        teteProduit(p, badgePartenaire(com)) +
        '<div class="ligne-produit-champs">' +
          champ("Prix de vente (F)", "prix", p.prix, { requis: true }) +
          champ("Ma commission / vente", "commission", com, { requis: true }) +
          champ("Stock indicatif", "stock", p.stock_restant, { pas: 1, requis: true }) +
          '<p class="a-reverser"><span>À reverser / vente</span><b data-reverser>' + formaterPrix(Math.max(0, p.prix - com)) + "</b></p>" +
        "</div>" + piedProduit(p) +
      "</form>";
    }).join("") : '<p class="admin-vide">Aucun produit partenaire.</p>';
  }

  // « À reverser » se met à jour pendant que tu tapes
  document.addEventListener("input", function (e) {
    const f = e.target.closest(".ligne-partenaire-produit");
    if (!f) return;
    const prix = parseInt(f.prix.value, 10) || 0, com = parseInt(f.commission.value, 10) || 0;
    $("[data-reverser]", f).textContent = formaterPrix(Math.max(0, prix - com));
  });

  document.addEventListener("submit", async function (e) {
    const f = e.target.closest("[data-produit]");
    if (!f) return;
    e.preventDefault();
    const id = Number(f.dataset.produit);
    const p = produitParId(id);
    const entier = function (champ) { return champ && champ.value !== "" ? parseInt(champ.value, 10) : null; };
    const maj = { prix: entier(f.prix), actif: f.actif.checked };
    if (maj.prix === null || isNaN(maj.prix) || maj.prix < 0) { Panier.notifier("Vérifie le prix."); return; }
    if (!p.est_pack) {
      maj.stock_restant = entier(f.stock);
      if (f.seuil_alerte) {
        maj.seuil_alerte = entier(f.seuil_alerte);
        if (maj.seuil_alerte === null || isNaN(maj.seuil_alerte) || maj.seuil_alerte < 0) { Panier.notifier("Vérifie le seuil d'alerte."); return; }
      }
      if (maj.stock_restant === null || isNaN(maj.stock_restant) || maj.stock_restant < 0) { Panier.notifier("Vérifie le stock."); return; }
    }
    if (estPartenaire(p)) {
      maj.commission_unitaire = entier(f.commission);
      if (maj.commission_unitaire === null || isNaN(maj.commission_unitaire) || maj.commission_unitaire < 0) { Panier.notifier("Vérifie ta commission."); return; }
      if (maj.commission_unitaire > maj.prix) { Panier.notifier("La commission ne peut pas dépasser le prix de vente."); return; }
    } else {
      maj.prix_barre = entier(f.prix_barre);
      if (maj.prix_barre !== null && maj.prix_barre <= maj.prix) { Panier.notifier("Le prix barré doit être plus grand que le prix."); return; }
      if (!p.est_pack) {
        maj.cout_achat = entier(f.cout_achat);
        if (maj.cout_achat !== null && (isNaN(maj.cout_achat) || maj.cout_achat < 0)) { Panier.notifier("Vérifie le coût d'achat."); return; }
      }
      maj.cout_extra = entier(f.cout_extra);
      if (maj.cout_extra !== null && (isNaN(maj.cout_extra) || maj.cout_extra < 0)) { Panier.notifier("Vérifie l'emballage & cadeaux."); return; }
    }
    if (apercu) { Object.assign(p, maj); calculerExemple(); dessinerTout(); Panier.notifier(p.nom + " : enregistré"); return; }
    const r = await sb.from("produits").update(maj).eq("id", id);
    if (r.error) { erreur(r.error); return; }
    Panier.notifier(p.nom + " : enregistré");
    charger();
  });

  /* ---------- 4. Clients ---------- */
  function clients() {
    // Un client = un numéro de téléphone (avec ou sans compte)
    const parTel = {};
    donnees.commandes.slice().reverse().forEach(function (c) {
      const k = c.telephone;
      if (!k) return;   // vente ajoutée sans numéro
      const x = parTel[k] || (parTel[k] = { nom: c.nom_client, telephone: k, commandes: 0, depense: 0, derniere: c.created_at, compte: false, zone: "", quartier: "", email: "" });
      x.nom = c.nom_client;
      x.zone = c.zone || x.zone;
      x.quartier = c.adresse || x.quartier;
      x.email = c.email || x.email;
      if (c.statut !== "ANNULEE") x.commandes += 1;
      if (c.statut === "VALIDEE") x.depense += c.sous_total - (c.reduction || 0);
      x.derniere = c.created_at;
      x.derniereManuelle = c.canal === "MANUEL";   // vente ajoutée : on connaît le jour, pas l'heure
      if (c.user_id) x.compte = true;
      if (c.accepte_marketing) x.promosCommande = true;   // case cochée dans le panier
    });
    const profils = {};
    donnees.profils.forEach(function (p) { if (p.telephone) profils[p.telephone.replace(/[^0-9]/g, "").slice(-9)] = p; });
    return Object.keys(parTel).map(function (k) {
      const x = parTel[k], pr = profils[k.replace(/[^0-9]/g, "").slice(-9)];
      x.promos = !!(x.promosCommande || (pr && pr.accepte_marketing));
      if (pr) { x.email = x.email || pr.email || ""; x.quartier = x.quartier || pr.quartier || ""; }
      return x;
    }).sort(function (a, b) { return b.depense - a.depense; });
  }

  function dessinerClients() {
    const q = sansAccents(($("[data-recherche-client]").value || "").trim());
    const tout = clients();
    const liste = tout.filter(function (c) {
      return !q || sansAccents([c.nom, c.telephone, c.telephone.replace(/[^0-9]/g, ""), c.quartier, c.zone, c.email].join(" ")).includes(q);
    });
    $("[data-nb-clients]").textContent = q ? liste.length + " sur " + pluriel(tout.length, "client") : pluriel(tout.length, "client");
    $("[data-table-clients]").innerHTML =
      "<thead><tr><th>Client</th><th>Téléphone</th><th>Quartier</th><th>Commandes</th><th>Total acheté</th><th>Dernière commande</th><th>Promos</th></tr></thead><tbody>" +
      (liste.length ? liste.map(function (c) {
        // data-titre : sur téléphone, chaque client devient une carte (rien n'est coupé)
        return '<tr><td class="client-nom"><b>' + echapper(c.nom) + "</b>" + (c.compte ? ' <span class="etiquette-compte">compte</span>' : "") + (c.email ? "<small>" + echapper(c.email) + "</small>" : "") + "</td>" +
          '<td data-titre="Téléphone">' + (telWa(c.telephone)
            ? '<a href="https://wa.me/' + telWa(c.telephone) + '" target="_blank" rel="noopener">' + echapper(c.telephone) + "</a>"
            : '<span>' + echapper(c.telephone) + "<small>masqué dans l'aperçu</small></span>") + "</td>" +
          '<td data-titre="Quartier"><span>' + echapper(c.quartier) + "<small>" + echapper(c.zone) + "</small></span></td>" +
          '<td data-titre="Commandes">' + c.commandes + '</td><td data-titre="Total acheté">' + formaterPrix(c.depense) + '</td><td data-titre="Dernière commande">' + (c.derniereManuelle ? dateCourte(c.derniere) : dateHeure(c.derniere)) + '</td><td data-titre="Promos">' + (c.promos ? "Oui" : "—") + "</td></tr>";
      }).join("") : '<tr><td colspan="7" class="admin-vide">Aucun client ne correspond à « ' + echapper($("[data-recherche-client]").value.trim()) + " ».</td></tr>") + "</tbody>";
  }

  /* ---------- Export Excel (fichier CSV qui s'ouvre dans Excel) ---------- */
  // Fenêtre d'export : « Télécharger (Excel) » ou « Copier pour Google Sheets »
  const dansApercu = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  let exportEnCours = null;
  function exporter(nom, titre, lignes) {
    exportEnCours = { nom: nom, lignes: lignes };
    // Texte séparé par des tabulations : se colle directement en colonnes dans Google Sheets
    const texte = lignes.map(function (l) {
      return l.map(function (v) { return String(v === null || v === undefined ? "" : v).replace(/[\t\r\n]+/g, " "); }).join("\t");
    }).join("\n");
    exportEnCours.texte = texte;
    $("[data-export-titre]").textContent = titre;
    $("[data-export-resume]").textContent = pluriel(lignes.length - 1, "ligne") + " · colonnes : " + lignes[0].join(", ");
    $("[data-export-texte]").value = texte;
    $("[data-export-note]").hidden = !dansApercu;
    $("[data-export-telecharger]").hidden = dansApercu;
    $("[data-export-copier]").classList.toggle("btn-principal", dansApercu);
    $("[data-export-copier]").classList.toggle("btn-contour", !dansApercu);
    $("[data-fenetre-export]").hidden = false;
    $(dansApercu ? "[data-export-copier]" : "[data-export-telecharger]").focus();
  }
  function fermerExport() { $("[data-fenetre-export]").hidden = true; exportEnCours = null; }
  async function copierExport() {
    const zone = $("[data-export-texte]");
    try {
      await navigator.clipboard.writeText(exportEnCours.texte);
    } catch (e) {
      // Copie refusée : on sélectionne le texte pour une copie à la main
      zone.closest("details").open = true;
      zone.focus(); zone.select();
      Panier.notifier("Copie bloquée : appuie longtemps sur le texte puis « Copier ».");
      return;
    }
    Panier.notifier("Copié ! Colle-le dans ton Google Sheet (case A1).");
  }
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-export-telecharger]") && exportEnCours) { telecharger(exportEnCours.nom, exportEnCours.lignes); fermerExport(); }
    if (e.target.closest("[data-export-copier]") && exportEnCours) copierExport();
    if (e.target.closest("[data-export-fermer]") || e.target.matches("[data-fenetre-export]")) fermerExport();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && exportEnCours) fermerExport(); });

  function telecharger(nom, lignes) {
    const csv = "﻿" + lignes.map(function (l) {
      return l.map(function (v) { return '"' + String(v === null || v === undefined ? "" : v).replace(/"/g, '""') + '"'; }).join(";");
    }).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = nom + "-" + aujourdhui() + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  }
  document.addEventListener("click", function (e) {
    const ex = e.target.closest("[data-export]");
    if (ex && ex.dataset.export === "commandes") {
      exporter("soretoul-commandes", "Exporter les commandes", [["Numéro", "Date", "Source", "Statut", "Client", "Téléphone", "Adresse", "Localisation", "Zone", "Paiement", "Articles", "Sous-total", "Réduction", "Mon CA & commissions", "À reverser partenaire", "Livraison", "Total", "Note"]]
        .concat(donnees.commandes.map(function (c) {
          const b = bilan([c]);
          return [c.numero, new Date(c.created_at).toLocaleString("fr-FR"), c.canal === "MANUEL" ? "Ajoutée par toi" : "Site", STATUTS[c.statut].texte, c.nom_client, c.telephone, c.adresse, c.localisation || "", c.zone,
            PAIEMENTS[c.mode_paiement], (c.commande_lignes || []).map(function (l) { return l.quantite + " x " + l.nom_produit; }).join(" + "),
            c.sous_total, c.reduction || 0, b.soretoul, b.reverser, c.frais_livraison, c.total, c.note];
        })));
    }
    if (ex && ex.dataset.export === "promos") {
      // Liste pour tes e-mails marketing : seulement les clients qui ont dit oui aux promos
      const liste = clients().filter(function (c) { return c.promos && c.email; });
      if (!liste.length) { Panier.notifier("Aucun client avec e-mail n'a encore accepté les promos."); return; }
      exporter("soretoul-emails-promos", "E-mails promos", [["E-mail", "Prénom", "Nom complet", "Téléphone", "Zone", "Total acheté"]]
        .concat(liste.map(function (c) { return [c.email, (c.nom || "").split(" ")[0], c.nom, c.telephone, c.zone, c.depense]; })));
    }
    if (ex && ex.dataset.export === "clients") {
      exporter("soretoul-clients", "Exporter les clients", [["Client", "Téléphone", "E-mail", "Quartier", "Zone", "Commandes", "Total acheté", "Dernière commande", "A un compte", "Accepte les promos"]]
        .concat(clients().map(function (c) {
          return [c.nom, c.telephone, c.email, c.quartier, c.zone, c.commandes, c.depense, new Date(c.derniere).toLocaleDateString("fr-FR"), c.compte ? "Oui" : "Non", c.promos ? "Oui" : "Non"];
        })));
    }
    const onglet = e.target.closest("[data-onglet]") || e.target.closest("[data-aller]");
    if (onglet) ouvrirOnglet(onglet.dataset.onglet || onglet.dataset.aller);
    const st = e.target.closest("[data-statut]");
    if (st) { filtreStatut = st.dataset.statut; dessinerCommandes(); }
    const liv = e.target.closest("[data-livrer]");
    if (liv) changerStatut(liv.dataset.livrer, "livrer");
    const mo = e.target.closest("[data-modifier]");
    if (mo) ouvrirModif(mo.dataset.modifier);
    const an = e.target.closest("[data-annuler]");
    if (an) {
      // Deux touches pour annuler (pas de fenêtre de confirmation : elle est bloquée dans certaines applis)
      if (an.dataset.confirme) changerStatut(an.dataset.annuler, "annuler");
      else {
        const c = donnees.commandes.find(function (x) { return x.id === an.dataset.annuler; });
        an.dataset.confirme = "1";
        an.classList.add("btn-annuler-confirme");
        an.textContent = c && c.statut === "VALIDEE" ? "Sûre ? Touche encore (stock remis)" : "Sûre ? Touche encore";
        setTimeout(function () {
          if (!an.isConnected) return;
          delete an.dataset.confirme;
          an.classList.remove("btn-annuler-confirme");
          an.textContent = "Annuler";
        }, 5000);
      }
    }

    // Caisse
    const oc = e.target.closest("[data-ouvrir-caisse]");
    if (oc) {
      const f = $('[data-form-caisse="' + oc.dataset.ouvrirCaisse + '"]');
      const ouvert = !f.hidden;
      fermerFormsCaisse();
      if (!ouvert) {
        f.reset();
        if (f.date) { f.date.value = aujourdhui(); f.date.max = aujourdhui(); }
        majCategorie();
        f.hidden = false;
        f.montant.focus();
      }
    }
    if (e.target.closest("[data-fermer-form]")) fermerFormsCaisse();
    const sup = e.target.closest("[data-supprimer-mvt]");
    if (sup) {
      // Deux touches pour supprimer (pas de fenêtre de confirmation)
      if (sup.dataset.confirme) supprimerMouvement(sup.dataset.supprimerMvt);
      else { sup.dataset.confirme = "1"; sup.textContent = "Sûre ? Touche encore"; }
    }

    // Ajouter une vente
    if (e.target.closest("[data-ouvrir-vente]")) ouvrirVente();
    if (e.target.closest("[data-fermer-vente]")) $("[data-form-vente]").hidden = true;
    if (e.target.closest("[data-vente-ligne]")) { ajouterLigneVente(); majTotalVente(); }
    const enl = e.target.closest("[data-enlever-ligne]");
    if (enl) {
      if (document.querySelectorAll("[data-vente-articles] .vente-ligne").length > 1) enl.closest(".vente-ligne").remove();
      majTotalVente();
    }
  });

  document.addEventListener("submit", async function (e) {
    const f = e.target.closest("[data-form-caisse]");
    if (!f) return;
    e.preventDefault();
    if (!f.reportValidity()) return;
    const montant = parseInt(f.montant.value, 10);
    const recompter = f.dataset.formCaisse === "recompter";
    const m = {
      type: recompter ? "DEPART" : f.type.value,
      montant: montant,
      le: recompter ? new Date().toISOString() : momentDe(f.date.value),
      remarque: f.remarque.value.trim() || null,
      // Catégorie seulement pour une dépense (Livraison, Publicité…)
      categorie: !recompter && f.type.value === "DEPENSE" ? f.categorie.value : null
    };
    if (!recompter && f.date.value > aujourdhui()) { Panier.notifier("La date ne peut pas être dans le futur."); return; }
    const bouton = f.querySelector('[type="submit"]');
    bouton.disabled = true;
    const ok = await ajouterMouvement(m);
    bouton.disabled = false;
    if (!ok) return;
    fermerFormsCaisse();
    Panier.notifier(recompter ? "Caisse enregistrée : " + formaterPrix(montant) : CAISSE[m.type].texte + " noté : " + formaterPrix(montant));
  });

  /* ---------- Ajouter une vente faite hors du site ---------- */
  function produitsVendables() {
    return donnees.produits.filter(function (p) { return p.actif; }).sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0) || a.id - b.id; });
  }
  function ajouterLigneVente() {
    const options = produitsVendables().map(function (p) {
      const stock = p.stock_disponible === undefined ? p.stock_restant : p.stock_disponible;
      return '<option value="' + echapper(p.slug) + '"' + (stock > 0 ? "" : " disabled") + ">" + echapper(p.nom) + " — " + formaterPrix(p.prix) + (stock > 0 ? "" : " (épuisé)") + "</option>";
    }).join("");
    $("[data-vente-articles]").insertAdjacentHTML("beforeend",
      '<div class="vente-ligne"><label>Article<select name="slug" required><option value="">Choisis…</option>' + options + "</select></label>" +
      '<label>Qté<input name="quantite" type="number" min="1" max="50" step="1" value="1" inputmode="numeric" required></label>' +
      '<button class="btn-enlever" type="button" data-enlever-ligne aria-label="Enlever cet article">×</button></div>');
  }
  function ouvrirVente() {
    const f = $("[data-form-vente]");
    if (!f.hidden) { f.hidden = true; return; }
    f.reset();
    $("[data-vente-articles]").innerHTML = "";
    ajouterLigneVente();
    f.date.value = aujourdhui();
    f.date.max = aujourdhui();
    f.hidden = false;
    majTotalVente();
    f.querySelector("select").focus();
  }
  function lireVente() {
    const f = $("[data-form-vente]");
    const articles = [];
    f.querySelectorAll(".vente-ligne").forEach(function (l) {
      const slug = l.querySelector("select").value, q = parseInt(l.querySelector("input").value, 10);
      if (slug && q > 0) articles.push({ slug: slug, quantite: q });
    });
    let st = 0, rev = 0;
    articles.forEach(function (a) {
      const p = donnees.produits.find(function (x) { return x.slug === a.slug; });
      if (!p) return;
      st += p.prix * a.quantite;
      const x = parts({ produit_id: p.id, prix_unitaire: p.prix, quantite: a.quantite });
      rev += x.reverser;
    });
    const reduction = f.reduction.value === "" ? 0 : parseInt(f.reduction.value, 10);
    return { f: f, articles: articles, sousTotal: st, reverser: rev, reduction: reduction };
  }
  function majTotalVente() {
    const v = lireVente();
    $("[data-vente-total]").innerHTML = v.articles.length
      ? "Encaissé : <b>" + formaterPrix(v.sousTotal - (v.reduction || 0)) + "</b>" + (v.reduction ? " <small>(" + formaterPrix(v.sousTotal) + " − " + formaterPrix(v.reduction) + " de réduction)</small>" : "") +
        (v.reverser ? "<small>Dont " + formaterPrix(v.reverser) + " à reverser au partenaire</small>" : "")
      : "Choisis au moins un article.";
  }
  document.addEventListener("input", function (e) { if (e.target.closest("[data-form-vente]")) majTotalVente(); });
  document.addEventListener("change", function (e) { if (e.target.closest("[data-form-vente]")) majTotalVente(); });

  document.addEventListener("submit", async function (e) {
    const f = e.target.closest("[data-form-vente]");
    if (!f) return;
    e.preventDefault();
    if (!f.reportValidity()) return;
    const v = lireVente();
    if (!v.articles.length) { Panier.notifier("Choisis au moins un article."); return; }
    if (isNaN(v.reduction) || v.reduction < 0 || v.reduction > v.sousTotal) { Panier.notifier("La réduction doit être entre 0 et " + formaterPrix(v.sousTotal) + "."); return; }
    if (f.date.value > aujourdhui()) { Panier.notifier("La date de la vente ne peut pas être dans le futur."); return; }
    const vente = { articles: v.articles, date: f.date.value, reduction: v.reduction, paiement: f.paiement.value,
      nom: f.nom.value.trim(), telephone: f.telephone.value.trim(), note: f.note.value.trim() };
    const bouton = f.querySelector('[type="submit"]');
    let numero;
    if (apercu) {
      try { numero = venteExemple(vente).numero; } catch (err) { Panier.notifier(err.message); return; }
      calculerExemple();
    } else {
      bouton.disabled = true;
      const r = await sb.rpc("vente_directe", {
        p_articles: vente.articles, p_date: vente.date, p_reduction: vente.reduction, p_paiement: vente.paiement,
        p_nom: vente.nom || null, p_telephone: vente.telephone || null, p_note: vente.note || null
      });
      bouton.disabled = false;
      if (r.error) { erreur(r.error); return; }
      numero = r.data && r.data.numero;
    }
    f.hidden = true;
    filtreStatut = "VALIDEE";   // la vente apparaît dans « Livrées »
    Panier.notifier("Vente " + (numero || "") + " enregistrée · stock et caisse mis à jour");
    if (apercu) dessinerTout(); else charger();
  });
  document.addEventListener("keydown", function (e) {
    const t = e.target.closest && e.target.closest("[data-aller]");
    if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); ouvrirOnglet(t.dataset.aller); }
  });
  $("[data-recherche-commande]").addEventListener("input", dessinerCommandes);
  $("[data-periode-commandes]").addEventListener("change", dessinerCommandes);
  $("[data-recherche-client]").addEventListener("input", dessinerClients);
  $("[data-periode]").addEventListener("change", function (e) {
    periode = e.target.value;
    garder(CLE_PERIODE, periode);
    dessinerBord();
  });

  function ouvrirOnglet(nom) {
    document.querySelectorAll("[data-onglet]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.onglet === nom ? "true" : "false"); });
    document.querySelectorAll("[data-panneau]").forEach(function (p) { p.hidden = p.dataset.panneau !== nom; });
  }

  /* ---------- Nouvelle commande en direct : petit son + message ---------- */
  function bip() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.18].forEach(function (t) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.15, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.15);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
      });
    } catch (e) { /* pas de son possible */ }
  }
  function ecouter() {
    sb.channel("admin-commandes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "commandes" }, function (m) {
        if (m.new && m.new.canal === "MANUEL") return;   // vente ajoutée par toi
        bip();
        Panier.notifier("Nouvelle commande " + (m.new && m.new.numero ? m.new.numero : "") + " !");
        setTimeout(charger, 1500);   // le temps que les lignes de la commande soient écrites
      })
      .subscribe();
  }

  /* ---------- Connexion ---------- */
  const formConnexion = $('[data-form="connexion"]');
  formConnexion.addEventListener("submit", async function (e) {
    e.preventDefault();
    const m = $("[data-message]", formConnexion);
    m.hidden = true;
    if (!formConnexion.reportValidity()) return;
    const r = await sb.auth.signInWithPassword({ email: formConnexion.email.value.trim(), password: formConnexion.mdp.value });
    if (r.error) { m.textContent = /Invalid login/i.test(r.error.message) ? "E-mail ou mot de passe incorrect." : r.error.message; m.hidden = false; }
  });
  $("[data-deconnexion]").addEventListener("click", function () { if (sb) sb.auth.signOut(); });

  async function entrer(session) {
    if (!session) { montrer("connexion"); $("[data-deconnexion]").hidden = true; return; }
    $("[data-deconnexion]").hidden = false;
    const admin = await sb.rpc("is_admin");
    if (admin.data !== true) { montrer("refuse"); return; }
    montrer("admin");
    Notifications.installer({ sb: sb, page: "admin", zone: $("[data-notifs]") });
    await charger();
    ecouter();
  }

  /* ---------- Données d'exemple (aperçu seulement) ---------- */
  // Contenu des packs (comme dans la base) : sert au stock et au coût des packs
  const COMPOSITION_EXEMPLE = { 1: [5, 6, 7, 8], 2: [5, 6, 7], 3: [5, 6], 4: [5, 7] };
  function calculerExemple() {
    donnees.produits.forEach(function (p) {
      if (p.est_pack) {
        const comp = COMPOSITION_EXEMPLE[p.id].map(produitParId);
        p.stock_disponible = Math.min.apply(null, comp.map(function (c) { return c.stock_restant; }));
        p.cout_revient = comp.some(function (c) { return c.cout_achat === null; }) ? null
          : comp.reduce(function (t, c) { return t + c.cout_achat; }, 0) + (p.cout_extra || 0);
      } else {
        p.stock_disponible = p.stock_restant;
        p.cout_revient = estPartenaire(p) || p.cout_achat === null ? null : p.cout_achat + (p.cout_extra || 0);
      }
    });
  }
  // Vente ajoutée à la main, comme vente_directe dans la base : prix relus, stock vérifié puis retiré
  let numeroExemple = 1081;
  function venteExemple(v) {
    const besoins = {};
    const lignes = v.articles.map(function (a) {
      const p = donnees.produits.find(function (x) { return x.slug === a.slug; });
      if (!p) throw new Error("Un produit n'existe plus.");
      (COMPOSITION_EXEMPLE[p.id] || [p.id]).forEach(function (id) { besoins[id] = (besoins[id] || 0) + a.quantite; });
      return { nom_produit: p.nom, quantite: a.quantite, prix_unitaire: p.prix, produit_id: p.id, type_vente: p.type_vente,
        commission_unitaire: estPartenaire(p) ? p.commission_unitaire : null, cout_unitaire: estPartenaire(p) ? null : p.cout_revient };
    });
    Object.keys(besoins).forEach(function (id) {
      const p = produitParId(Number(id));
      if (p.stock_restant < besoins[id]) throw new Error("Stock insuffisant pour « " + p.nom + " » (il en reste " + p.stock_restant + ").");
    });
    Object.keys(besoins).forEach(function (id) { produitParId(Number(id)).stock_restant -= besoins[id]; });
    const st = somme(lignes, function (l) { return l.prix_unitaire * l.quantite; });
    const quand = momentDe(v.date);
    const c = { id: "v" + numeroExemple, numero: "SM-" + numeroExemple++, canal: "MANUEL", created_at: quand, validee_le: quand, statut: "VALIDEE",
      nom_client: v.nom || "Client", telephone: v.telephone || null, adresse: null, zone: null, email: null, accepte_marketing: false,
      mode_paiement: v.paiement, user_id: null, note: v.note || null, sous_total: st, frais_livraison: 0, total: st, reduction: v.reduction || 0, commande_lignes: lignes };
    donnees.commandes.push(c);
    donnees.commandes.sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); });
    return c;
  }

  // Aperçu : si js/apercu-reel.js existe (copie privée, jamais sur le site), on montre
  // tes vraies ventes ; sinon des données d'exemple.
  function chargerExemple() {
    const reel = window.SORETOUL_APERCU_REEL;
    const ex = exemple(!!reel);
    const packs = [];
    Object.keys(COMPOSITION_EXEMPLE).forEach(function (id) {
      COMPOSITION_EXEMPLE[id].forEach(function (c) { packs.push({ pack_id: Number(id), composant_id: c, quantite: 1 }); });
    });
    donnees = { commandes: reel ? [] : ex.commandes, produits: ex.produits, profils: [{ id: "l1", nom: "Exemple Moussa", email: "moussa@exemple.sn", telephone: "70 000 00 00", role: "livreur" }, { id: "l2", nom: "Exemple Ibou", email: "ibou@exemple.sn", role: "livreur" }], caisse: reel ? [] : ex.caisse, packs: packs,
      alertes: reel ? [] : [{ id: 1, produit_id: (ex.produits.find(function (p) { return !p.est_pack && p.type_vente !== "commission"; }) || {}).id, nom: "Exemple Ndèye", telephone: "+221700000009", created_at: new Date(Date.now() - 3 * 864e5).toISOString() }],
      avis: reel ? [] : [
        { id: 1, commande_id: "ex3", prenom: "Exemple Aminata", note: 5, texte: "Exemple : très contente de ma brosse, livrée le jour même !", produits: "Brosse à dents électrique", statut: "EN_ATTENTE", created_at: new Date(Date.now() - 864e5).toISOString() },
        { id: 2, commande_id: "ex5", prenom: "Exemple Khady", note: 4, texte: "Exemple : le masseur soulage bien mon genou.", produits: "Masseur chauffant", statut: "PUBLIE", created_at: new Date(Date.now() - 5 * 864e5).toISOString(), publie_le: new Date(Date.now() - 4 * 864e5).toISOString() }] };
    if (reel) {
      donnees.produits.forEach(function (p) {
        const c = reel.couts[p.slug];
        if (c) { p.cout_achat = c[0]; p.cout_extra = c[1]; }
        if (reel.stock[p.slug] !== undefined) p.stock_restant = reel.stock[p.slug];
      });
      calculerExemple();
      numeroExemple = 1001;
      reel.ventes.forEach(venteExemple);
      donnees.caisse = reel.caisse.map(function (m, i) { return Object.assign({ id: i + 1 }, m); });
      if (reel.bandeau) $("[data-apercu]").lastElementChild.innerHTML = reel.bandeau;
    }
  }

  function visitesExemple(per) {
    const auj = aujourdhui(), pad = function (n) { return String(n).padStart(2, "0"); };
    const graine = [12, 18, 9, 22, 30, 25, 14, 19, 27, 35, 21, 16, 28, 11, 24, 17, 31, 20, 13, 26, 29, 15, 23, 33];
    const graphe = [];
    if (per === "jour") for (let h = 0; h < 24; h++) graphe.push({ debut: auj + "T" + pad(h) + ":00", visiteurs: h < 8 ? 0 : Math.round(graine[h] / 6) });
    else if (per === "semaine") { const lundi = debutPeriode("semaine"); for (let i = 0; i < 7; i++) graphe.push({ debut: decaler(lundi, i) + "T00:00", visiteurs: decaler(lundi, i) <= auj ? graine[i] : 0 }); }
    else if (per === "mois") { const n = new Date(Date.UTC(+auj.slice(0, 4), +auj.slice(5, 7), 0)).getUTCDate(); for (let i = 1; i <= n; i++) { const j = auj.slice(0, 8) + pad(i); graphe.push({ debut: j + "T00:00", visiteurs: j <= auj ? graine[i % 24] : 0 }); } }
    else if (per === "annee") for (let m = 1; m <= 12; m++) graphe.push({ debut: auj.slice(0, 5) + pad(m) + "-01T00:00", visiteurs: m <= +auj.slice(5, 7) ? graine[m] * 14 : 0 });
    else { let a = +auj.slice(0, 4), m = +auj.slice(5, 7); const l = []; for (let i = 0; i < 9; i++) { l.unshift({ debut: a + "-" + pad(m) + "-01T00:00", visiteurs: graine[i] * 14 }); if (--m === 0) { m = 12; a--; } } graphe.push.apply(graphe, l); }
    const total = graphe.reduce(function (t, c) { return t + c.visiteurs; }, 0);
    const k = Math.max(total, 1) / 400;
    const f = function (n) { return Math.max(1, Math.round(n * k)); };
    const vis = per === "total" ? 2860 : Math.min(Math.round(total * 0.8), 2400);
    return { periode: per, visiteurs: vis, pages: per === "total" ? 11240 : Math.round(vis * 3.9), total_visiteurs: 2860, total_pages: 11240,
      premiere: decaler(auj, -260), graphe: graphe,
      produits: [{ nom: "Hydropulseur dentaire", vues: f(320) }, { nom: "Pack Complet", vues: f(254) }, { nom: "Brosse à dents électrique", vues: f(140) }, { nom: "Gratte-langue 3 en 1 inoxydable", vues: f(66) }],
      sources: [{ nom: "Direct / WhatsApp", visiteurs: f(260) }, { nom: "Instagram", visiteurs: f(82) }, { nom: "TikTok", visiteurs: f(47) }, { nom: "Google", visiteurs: f(23) }],
      liste_pages: [{ nom: "accueil", vues: f(610) }, { nom: "produit", vues: f(540) }, { nom: "boutique", vues: f(380) }, { nom: "contact", vues: f(120) }, { nom: "guides", vues: f(80) }] };
  }

  function exemple(sansCommandes) {
    // Coûts d'achat laissés vides : c'est toi qui les remplis (onglet Produits & stock)
    const produits = [
      ["pack-complet", "Pack Complet", 21900, 25800, 0, true], ["pack-essentiel", "Pack Essentiel", 16900, 20800, 0, true],
      ["pack-duo-hydro-brosse", "Pack Duo Hydropulseur + Brosse", 15000, 15800, 0, true], ["pack-duo-hydro-gratte", "Pack Duo Hydropulseur + Gratte-langue", 15500, 16500, 0, true],
      ["hydropulseur", "Hydropulseur dentaire", 11500, null, 38, false], ["brosse-electrique", "Brosse à dents électrique", 4300, null, 31, false],
      ["gratte-langue", "Gratte-langue 3 en 1 inoxydable", 5000, null, 22, false], ["sterilisateur", "Stérilisateur de brosses à dents", 5000, null, 3, false],
      ["masseur", "Masseur chauffant", 15000, null, 10, false, "commission"], ["lampe-led", "Lampe LED projecteur", 9900, null, 10, false, "commission"]
    ].map(function (x, i) {
      return { id: i + 1, slug: x[0], nom: x[1], prix: x[2], prix_barre: x[3], stock_restant: x[4], est_pack: x[5], actif: true,
        type_vente: x[6] || "propre", commission_unitaire: x[6] ? COMMISSION_DEFAUT : null, cout_achat: null, cout_extra: null };
    });
    const gens = [["Exemple Awa D.", "+221771234567", "Rufisque", "Keury Souf"], ["Exemple Moussa N.", "+221781112233", "Dakar", "Plateau"], ["Exemple Fatou S.", "+221765554433", "Régions (Thiès, Mbour, …)", "Thiès Nord"],
      ["Exemple Ibrahima F.", "+221709998877", "Dakar", "Parcelles Assainies"], ["Exemple Khady B.", "+221774445566", "Rufisque", "Cité Sotiba"], ["Exemple Cheikh T.", "+221763332211", "Dakar zones éloignées (Ngor, Ouakam…)", "Ouakam"]];
    const paniers = [[2, 1], [1, 1], [3, 1], [5, 1], [4, 1], [6, 2], [9, 1], [2, 2], [10, 1], [7, 1], [10, 2]];
    const commandes = [];
    if (sansCommandes) return { commandes: commandes, produits: produits, caisse: [] };
    let graine = 7;
    const hasard = function (n) { graine = (graine * 9301 + 49297) % 233280; return Math.floor(graine / 233280 * n); };
    const debutAnnee = Date.parse(aujourdhui().slice(0, 4) + "-04-16T10:00:00Z");   // ouverture de la boutique
    for (let i = 0; i < 70; i++) {
      const g = gens[hasard(gens.length)], pa = paniers[hasard(paniers.length)], p = produits[pa[0] - 1];
      // 26 commandes récentes, puis des commandes plus anciennes dans l'année
      const recul = i < 26 ? (i * 0.6 + hasard(10) / 10) * 864e5 : (16 + (i - 26) * 4.6 + hasard(30) / 10) * 864e5;
      if (Date.now() - recul < debutAnnee) break;
      const il = new Date(Date.now() - recul).toISOString();
      const frais = /Régions/.test(g[2]) ? null : (g[2] === "Rufisque" ? 1000 : /éloignées/.test(g[2]) ? 3000 : 2500);
      const st = p.prix * pa[1];
      commandes.push({
        id: "ex" + i, numero: "SM-" + (1080 - i), created_at: il, validee_le: i < 3 ? null : il,
        statut: i < 3 ? "EN_ATTENTE" : (i % 9 === 4 ? "ANNULEE" : "VALIDEE"), nom_client: g[0], telephone: g[1],
        adresse: g[3], zone: g[2], email: i % 4 === 0 ? g[0].split(" ")[1].toLowerCase() + "@exemple.sn" : null, accepte_marketing: i % 8 === 0,
        mode_paiement: i % 3 === 0 ? "WAVE" : "LIVRAISON", user_id: i % 4 === 0 ? "u" : null,
        signalement: i === 1 ? "REPORTEE" : null, signale_le: i === 1 ? new Date(Date.now() - 2 * 3600e3).toISOString() : null,
        signalement_note: i === 1 ? "Exemple : la cliente préfère demain matin" : null,
        note: i === 1 ? "Livrer après 18h" : null, localisation: i === 0 ? "https://maps.google.com/?q=14.716700,-17.273000" : null, livreur_id: i === 1 || i === 5 ? "l1" : null, sous_total: st, frais_livraison: frais, total: st + (frais || 0), reduction: i % 7 === 5 ? 500 : 0,
        commande_lignes: [{ nom_produit: p.nom, quantite: pa[1], prix_unitaire: p.prix, produit_id: p.id, type_vente: p.type_vente,
          commission_unitaire: p.commission_unitaire, cout_unitaire: null }]
      });
    }
    // Exemples : un doublon (même téléphone, mêmes articles) et une annulation par la cliente
    if (commandes[0]) {
      commandes.unshift(Object.assign({}, commandes[0], { id: "ex-doublon", numero: "SM-1081", created_at: new Date(Date.now() - 6 * 60000).toISOString(),
        livreur_id: null, signalement: null, note: null }));
    }
    commandes.filter(function (c) { return c.statut === "ANNULEE"; }).slice(0, 1).forEach(function (c) {
      c.annulee_par = "CLIENTE"; c.annulation_motif = "DOUBLE"; c.annulee_le = c.annulee_le || c.created_at;
    });
    const caisseEx = [
      { id: 1, le: new Date(debutAnnee).toISOString(), type: "DEPART", montant: 150000, remarque: "Exemple : argent au départ" },
      { id: 2, le: new Date(Date.now() - 20 * 864e5).toISOString(), type: "ACHAT", montant: 45000, remarque: "Exemple : 50 sachets + transport" },
      { id: 3, le: new Date(Date.now() - 6 * 864e5).toISOString(), type: "DEPENSE", montant: 5000, remarque: "Exemple : pub Facebook" }
    ];
    return { commandes: commandes, produits: produits, caisse: caisseEx };
  }

  /* ---------- Démarrage ---------- */
  try { localStorage.setItem("soretoul_pas_compter", "admin"); } catch (e) { /* pas grave */ }
  if (apercu) {
    $("[data-apercu]").hidden = false;
    chargerExemple();
    calculerExemple();
    montrer("admin");
    Notifications.installer({ sb: null, page: "admin", zone: $("[data-notifs]"), apercu: true });
    dessinerTout();
    chargerVisites();
    return;
  }
  let dejaEntre = false;
  sb.auth.onAuthStateChange(function (evenement, session) {
    setTimeout(function () {
      if (session && dejaEntre) return;
      dejaEntre = !!session;
      entrer(session);
    }, 0);
  });
})();

/* Appli sur l'écran d'accueil (voir sw.js) */
if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* pas grave */ }); });
}
