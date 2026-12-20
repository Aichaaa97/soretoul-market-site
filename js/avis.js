/* =====================================================================
   SORETOUL MARKET — Page « Votre avis » (avis.html?j=…)
   ---------------------------------------------------------------------
   La cliente arrive par le lien envoyé depuis l'Admin (« Demander un
   avis »). Le lien contient une clé secrète propre à SA commande.
   Elle met des étoiles + un petit texte. L'avis n'est PAS publié tout
   de suite : il attend ta validation dans l'Admin (Commandes).
   ===================================================================== */
(function () {
  "use strict";
  const form = document.querySelector("[data-form-avis]");
  const intro = document.querySelector("[data-avis-intro]");
  const message = document.querySelector("[data-avis-message]");
  const erreur = form.querySelector("[data-erreur]");
  const texteEtoiles = form.querySelector("[data-etoiles-texte]");
  const enLigne = typeof Base !== "undefined" && Base.active;
  const jeton = (new URLSearchParams(location.search).get("j") || "").trim();
  const MOTS = ["", "Pas satisfaite", "Moyen", "Bien", "Très bien", "Excellent !"];

  // Étoiles : on dessine l'icône dans chaque case (le bouton radio est caché)
  form.querySelectorAll("[data-etoiles] label").forEach(function (l) { l.insertAdjacentHTML("afterbegin", icone("etoile")); });
  function majEtoiles() {
    const choisie = form.querySelector('input[name="note"]:checked');
    const n = choisie ? Number(choisie.value) : 0;
    form.querySelectorAll("[data-etoiles] label").forEach(function (l, i) { l.classList.toggle("allumee", i < n); });
    texteEtoiles.textContent = n ? MOTS[n] : "Touchez les étoiles";
  }
  form.addEventListener("change", function () { majEtoiles(); erreur.hidden = true; });

  function afficherMessage(html) {
    message.innerHTML = html;
    message.hidden = false;
    form.hidden = true;
  }
  const retour = '<a class="btn btn-principal" href="boutique">Voir nos produits</a>';

  async function demarrer() {
    if (!enLigne) {
      // Aperçu du site (sans base) : formulaire d'exemple
      intro.innerHTML = "Bonjour <b>Fatou</b> ! Votre avis sur : <b>Pack Essentiel</b> (exemple).";
      form.prenom.value = "Fatou";
      form.hidden = false;
      return;
    }
    if (!/^[0-9a-f-]{36}$/i.test(jeton)) {
      afficherMessage("<p><b>Ce lien n'est pas complet.</b> Ouvrez-le depuis le message WhatsApp reçu, ou écrivez-nous.</p>" + retour);
      return;
    }
    try {
      const c = await Base.appeler("avis_commande", { p_jeton: jeton });
      if (!c) { afficherMessage("<p><b>Ce lien n'est pas valide.</b> Écrivez-nous sur WhatsApp si besoin.</p>" + retour); return; }
      if (c.deja) { afficherMessage("<p><b>Vous avez déjà donné votre avis. Merci beaucoup&nbsp;!</b></p>" + retour); return; }
      if (!c.livree) { afficherMessage("<p><b>Vous pourrez donner votre avis une fois votre commande livrée.</b></p>" + retour); return; }
      intro.innerHTML = "Bonjour <b>" + echapper(c.prenom) + "</b> ! Votre avis sur : <b>" + echapper((c.produits || []).join(", ")) + "</b>";
      form.prenom.value = c.prenom || "";
      form.hidden = false;
    } catch (e) {
      afficherMessage("<p><b>Connexion impossible pour le moment.</b> Réessayez dans un instant.</p>");
    }
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    const choisie = form.querySelector('input[name="note"]:checked');
    erreur.hidden = true;
    if (!choisie) { erreur.textContent = "Choisissez de 1 à 5 étoiles."; erreur.hidden = false; return; }
    const merci = "<p><b>Merci pour votre avis&nbsp;! 🙏</b></p><p>Il sera affiché sur le site après vérification.</p>" + retour;
    if (!enLigne) { afficherMessage(merci); return; }
    const bouton = form.querySelector('[type="submit"]');
    bouton.disabled = true;
    bouton.textContent = "Envoi…";
    try {
      await Base.appeler("laisser_avis", {
        p_jeton: jeton, p_note: Number(choisie.value),
        p_texte: form.texte.value.trim() || null, p_prenom: form.prenom.value.trim() || null
      });
      afficherMessage(merci);
    } catch (err) {
      erreur.textContent = err.metier ? err.message : "Envoi impossible pour le moment. Réessayez dans un instant.";
      erreur.hidden = false;
      bouton.disabled = false;
      bouton.textContent = "Envoyer mon avis";
    }
  });

  demarrer();
})();
