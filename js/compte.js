/* =====================================================================
   SORETOUL MARKET — Page « Mon compte » (compte.html)
   ---------------------------------------------------------------------
   Connexion par e-mail + mot de passe (Supabase Auth).
   Une fois connecté, le client voit :
     • ses commandes et leur statut (mis à jour en direct)
     • un bouton « Commander à nouveau »
     • ses infos de livraison (qui remplissent le panier toutes seules)
   Tant que js/config.js est vide : aperçu avec des exemples.
   ===================================================================== */
(function () {
  "use strict";
  const apercu = !Base.active;
  const sb = apercu ? null : supabase.createClient(SUPABASE_URL, SUPABASE_CLE_ANON);
  const STATUTS = {
    EN_ATTENTE: { texte: "En attente", classe: "attente" },
    VALIDEE: { texte: "Livrée", classe: "livree" },
    ANNULEE: { texte: "Annulée", classe: "annulee" }
  };
  let utilisateur = null;
  // Arrivée par le lien « mot de passe oublié » : on reste sur le formulaire du nouveau mot de passe
  let enRecuperation = /type=recovery/.test(location.hash);

  /* ---------- Petits outils ---------- */
  const $ = function (s, r) { return (r || document).querySelector(s); };
  function montrer(vue) {
    document.querySelectorAll("[data-vue]").forEach(function (v) { v.hidden = v.dataset.vue !== vue; });
    window.scrollTo(0, 0);
  }
  function message(form, texte, ok) {
    const m = $("[data-message]", form);
    m.textContent = texte || "";
    m.hidden = !texte;
    m.classList.toggle("message-ok", !!ok);
  }
  function occupe(form, oui) {
    const b = $('[type="submit"]', form);
    if (oui) { b.dataset.texte = b.textContent; b.textContent = "Patientez…"; b.disabled = true; }
    else { b.textContent = b.dataset.texte || b.textContent; b.disabled = false; }
  }
  // Messages de Supabase traduits en phrases simples
  function traduire(err) {
    const m = (err && err.message) || "";
    if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
    if (/Email not confirmed/i.test(m)) return "Confirmez d'abord votre e-mail : cliquez sur le lien reçu (regardez aussi dans les spams).";
    if (/already registered|already been registered/i.test(m)) return "Un compte existe déjà avec cet e-mail. Connectez-vous, ou cliquez sur « Mot de passe oublié ».";
    if (/Password should be at least/i.test(m)) return "Le mot de passe doit faire au moins 6 caractères.";
    if (/rate limit|too many/i.test(m)) return "Trop d'essais. Attendez quelques minutes puis réessayez.";
    if (/fetch|network/i.test(m)) return "Pas de connexion internet. Réessayez.";
    return "Un souci est arrivé. Réessayez, ou écrivez-nous sur WhatsApp.";
  }
  function dateCourte(iso) {
    return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  }
  // Garde les infos pour remplir le panier (voir js/panier.js)
  function garderInfosLivraison(p) {
    const morceaux = (p.nom || "").trim().split(/\s+/);
    garder("soretoul_infos_livraison", JSON.stringify({
      prenom: morceaux.shift() || "", nom: morceaux.join(" "),
      telephone: p.telephone || "", adresse: p.quartier || "", zone: p.zone || ""
    }));
  }

  /* ---------- Zones de livraison dans les listes ---------- */
  document.querySelectorAll("[data-zones]").forEach(function (s) {
    s.innerHTML = '<option value="">Choisissez votre zone…</option>' + ZONES_LIVRAISON.map(function (z) {
      return '<option value="' + z.id + '">' + echapper(z.nom) + "</option>";
    }).join("");
  });

  /* ---------- Onglets, voir le mot de passe ---------- */
  document.addEventListener("click", function (e) {
    const o = e.target.closest("[data-onglet]");
    if (o) {
      ["se-connecter", "inscription", "oubli"].forEach(function (n) { $('[data-form="' + n + '"]').hidden = n !== o.dataset.onglet; });
      document.querySelectorAll('[role="tab"]').forEach(function (t) { t.setAttribute("aria-selected", t.dataset.onglet === o.dataset.onglet ? "true" : "false"); });
    }
    if (e.target.closest("[data-oubli]")) {
      ["se-connecter", "inscription"].forEach(function (n) { $('[data-form="' + n + '"]').hidden = true; });
      $('[data-form="oubli"]').hidden = false;
      $('[data-form="oubli"] [name="email"]').value = $('[data-form="se-connecter"] [name="email"]').value;
    }
    const voir = e.target.closest("[data-voir-mdp]");
    if (voir) {
      const champ = voir.previousElementSibling;
      champ.type = champ.type === "password" ? "text" : "password";
      voir.textContent = champ.type === "password" ? "Voir" : "Cacher";
    }
    const recommander = e.target.closest("[data-recommander]");
    if (recommander) {
      JSON.parse(recommander.dataset.recommander).forEach(function (a) { Panier.ajouter(a.slug, a.quantite); });
      Panier.ouvrir();
    }
  });

  /* ---------- Formulaires ---------- */
  function surEnvoi(nom, action) {
    const form = $('[data-form="' + nom + '"]');
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      message(form, "");
      if (!form.reportValidity()) return;
      if (apercu) { message(form, "Aperçu : cette action marchera quand la base sera branchée.", true); return; }
      occupe(form, true);
      try { await action(form); } catch (err) { message(form, traduire(err)); }
      occupe(form, false);
    });
  }

  surEnvoi("se-connecter", async function (f) {
    const r = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.mdp.value });
    if (r.error) throw r.error;
  });

  surEnvoi("inscription", async function (f) {
    const r = await sb.auth.signUp({
      email: f.email.value.trim(),
      password: f.mdp.value,
      options: {
        emailRedirectTo: location.origin + location.pathname,
        data: {
          nom: (f.prenom.value.trim() + " " + f.nom.value.trim()).trim(),
          telephone: f.telephone.value.trim(),
          quartier: f.adresse.value.trim(),
          zone: f.zone.value,
          accepte_marketing: f.marketing.checked ? "true" : "false"
        }
      }
    });
    if (r.error) throw r.error;
    if (!r.data.session) {
      message(f, "Compte créé ! Cliquez sur le lien que vous venez de recevoir par e-mail pour l'activer (regardez aussi dans les spams).", true);
      f.reset();
    }
  });

  surEnvoi("oubli", async function (f) {
    const r = await sb.auth.resetPasswordForEmail(f.email.value.trim(), { redirectTo: location.origin + location.pathname });
    if (r.error) throw r.error;
    message(f, "C'est envoyé ! Ouvrez le lien reçu par e-mail pour choisir votre nouveau mot de passe.", true);
  });

  surEnvoi("nouveau-mdp", async function (f) {
    const r = await sb.auth.updateUser({ password: f.mdp.value });
    if (r.error) throw r.error;
    Panier.notifier("Mot de passe changé");
    enRecuperation = false;
    chargerEspace(utilisateur);
  });

  surEnvoi("profil", async function (f) {
    const p = {
      nom: f.nom.value.trim(), telephone: f.telephone.value.trim(),
      quartier: f.adresse.value.trim(), zone: f.zone.value || null, accepte_marketing: f.marketing.checked
    };
    const r = await sb.from("profiles").update(p).eq("id", utilisateur.id);
    if (r.error) throw r.error;
    garderInfosLivraison(p);
    $("[data-prenom]").textContent = p.nom.split(" ")[0] || "";
    Panier.notifier("Infos enregistrées");
  });

  $("[data-deconnexion]").addEventListener("click", async function () {
    if (apercu) return;
    await sb.auth.signOut();
  });

  /* ---------- Espace client ---------- */
  function dessinerCommandes(commandes) {
    const zone = $("[data-commandes]");
    if (!commandes.length) {
      zone.innerHTML = '<div class="compte-vide"><p>Vous n\'avez pas encore de commande avec ce compte.</p><a class="btn btn-principal" href="boutique">Voir nos produits</a></div>';
      return;
    }
    zone.innerHTML = commandes.map(function (c) {
      const s = STATUTS[c.statut] || STATUTS.EN_ATTENTE;
      const lignes = c.commande_lignes || [];
      const panier = lignes.filter(function (l) { return l.produits && l.produits.slug; })
        .map(function (l) { return { slug: l.produits.slug, quantite: l.quantite }; });
      return '<article class="commande">' +
        '<div class="commande-tete"><b>' + echapper(c.numero) + "</b><span>" + dateCourte(c.created_at) + "</span>" +
          '<span class="statut statut-' + s.classe + '">' + s.texte + "</span></div>" +
        '<ul class="commande-lignes">' + lignes.map(function (l) {
          return "<li><span>" + l.quantite + " × " + echapper(l.nom_produit) + "</span><span>" + formaterPrix(l.prix_unitaire * l.quantite) + "</span></li>";
        }).join("") + "</ul>" +
        '<div class="commande-pied"><span>Livraison : ' + (c.frais_livraison === null ? "à confirmer" : formaterPrix(c.frais_livraison)) +
          "</span><b>Total " + formaterPrix(c.total) + "</b></div>" +
        (panier.length ? '<button class="lien-simple" type="button" data-recommander=\'' + echapper(JSON.stringify(panier)) + "'>" + icone("panier") + "Commander à nouveau</button>" : "") +
      "</article>";
    }).join("");
  }

  function remplirEspace(user, profil, commandes, admin) {
    $("[data-prenom]").textContent = (profil.nom || "").split(" ")[0] || "";
    $("[data-email]").textContent = user.email;
    $("[data-lien-admin]").hidden = !admin;
    const f = $('[data-form="profil"]');
    f.nom.value = profil.nom || "";
    f.telephone.value = profil.telephone || "";
    f.adresse.value = profil.quartier || "";
    f.zone.value = profil.zone || "";
    f.marketing.checked = !!profil.accepte_marketing;
    dessinerCommandes(commandes);
    if (!enRecuperation) montrer("espace");
  }

  let canal = null;
  async function chargerEspace(user) {
    utilisateur = user;
    const [profil, commandes, admin] = await Promise.all([
      sb.from("profiles").select("*").eq("id", user.id).single(),
      sb.from("commandes")
        .select("id, numero, statut, total, frais_livraison, created_at, commande_lignes(nom_produit, quantite, prix_unitaire, produits(slug))")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(50),
      sb.rpc("is_admin")
    ]);
    const p = profil.data || { nom: "" };
    garderInfosLivraison(p);
    remplirEspace(user, p, commandes.data || [], admin.data === true);
    // Le statut change (ex. « Livrée ») : la liste se met à jour toute seule
    if (!canal) {
      canal = sb.channel("mes-commandes")
        .on("postgres_changes", { event: "*", schema: "public", table: "commandes", filter: "user_id=eq." + user.id }, function () { chargerEspace(utilisateur); })
        .subscribe();
    }
  }

  /* ---------- Démarrage ---------- */
  if (apercu) {
    $("[data-apercu]").hidden = false;
    // compte.html?apercu=connecte : montre l'espace client avec des exemples
    if (/apercu=connecte/.test(location.search)) {
      const il = function (j) { return new Date(Date.now() - j * 864e5).toISOString(); };
      remplirEspace({ email: "awa.exemple@gmail.com" },
        { nom: "Awa Diop", telephone: "77 123 45 67", quartier: "Keury Souf, près de la pharmacie", zone: "rufisque", accepte_marketing: true },
        [
          { numero: "SM-1024", statut: "EN_ATTENTE", created_at: il(0), frais_livraison: 1000, total: 17900,
            commande_lignes: [{ nom_produit: "Pack Essentiel", quantite: 1, prix_unitaire: 16900, produits: { slug: "pack-essentiel" } }] },
          { numero: "SM-1009", statut: "VALIDEE", created_at: il(18), frais_livraison: 1000, total: 10300,
            commande_lignes: [{ nom_produit: "Brosse à dents électrique", quantite: 1, prix_unitaire: 4300, produits: { slug: "brosse-electrique" } },
                              { nom_produit: "Gratte-langue 3 en 1 inoxydable", quantite: 1, prix_unitaire: 5000, produits: { slug: "gratte-langue" } }] }
        ], false);
    } else {
      montrer("connexion");
    }
    return;
  }

  montrer("connexion");
  sb.auth.onAuthStateChange(function (evenement, session) {
    // setTimeout : on laisse Supabase finir avant de lire la base
    setTimeout(function () {
      if (evenement === "PASSWORD_RECOVERY" || (enRecuperation && session)) { enRecuperation = true; utilisateur = session.user; montrer("nouveau-mdp"); return; }
      if (session && session.user) {
        if (!utilisateur || utilisateur.id !== session.user.id || evenement === "SIGNED_IN") chargerEspace(session.user);
      } else {
        utilisateur = null;
        if (canal) { sb.removeChannel(canal); canal = null; }
        montrer("connexion");
      }
    }, 0);
  });
})();
