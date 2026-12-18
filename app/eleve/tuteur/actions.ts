"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { lirePortefeuilleTuteur } from "@/lib/portefeuille-tuteur";
import { demanderIA } from "@/lib/gemini";
import { reponseCourtoise, tokensCourtoisieEstimes } from "@/lib/ia/courtoisie";
import { demandePlanningScolaire, formulerPlanningScolaire } from "@/lib/ia/planning-scolaire";
import { lirePlanningTuteur } from "@/lib/ia/planning-scolaire-serveur";
import { aUneNotionDecouverte, MATHS_3E_DECOUVERTE, reponseDecouverte } from "@/lib/ia/aide-decouverte";

function retour(c: string | null, message: string): never {
  const base = c ? `/eleve/tuteur?c=${encodeURIComponent(c)}&` : "/eleve/tuteur?";
  redirect(`${base}erreur=${encodeURIComponent(message)}`);
}

// Petites réponses dans une conversation (« oui », « merci »…) : elles ne sont pas décomptées,
// dans la limite de PETITS_MOTS_MAX par jour pour éviter les abus.
const PETIT_MOT =
  /^(oui|ouais|yes|non|no|ok|okay|d'?accord|dac|merci( beaucoup)?|bonjour|salut|bonsoir|super|cool|top|parfait|compris|j'?ai compris|c'?est bon|vas[- ]y|continue|la suite|suite|go|encore)[\s!.?,]*$/i;
const PETITS_MOTS_MAX = 15;

function estPetitMot(texte: string) {
  return PETIT_MOT.test(texte.trim().replace(/’/g, "'"));
}

function retourQuota(conversationId: string | null = null): never {
  if (conversationId) redirect(`/eleve/tuteur?c=${encodeURIComponent(conversationId)}&quota=atteint`);
  redirect("/eleve?quota=atteint");
}

export async function poserQuestion(formData: FormData) {
  const questionBrute = String(formData.get("question") ?? "").trim();
  const question = questionBrute.slice(0, 600);
  let conversationId: string | null = String(formData.get("c") ?? "") || null;
  const courtoisie = questionBrute.length <= 600 ? reponseCourtoise(question, Boolean(conversationId)) : null;
  if (question.length < 3 && !courtoisie) retour(conversationId, "Écris ta question.");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const { data: moi } = await supabase
    .from("profiles")
    .select("role, level_id")
    .eq("id", user.id)
    .single();
  if (moi?.role !== "student" || !moi.level_id) redirect("/parent");

  if (conversationId) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(conversationId)) {
      retour(null, "Cette conversation n’est plus disponible. Ouvre une nouvelle conversation pour poser ta question.");
    }
    const { data: conversation, error: erreurConversation } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("student_id", user.id)
      .maybeSingle();
    if (erreurConversation) {
      console.error("[tuteur] Lecture de la conversation impossible :", erreurConversation.code);
      retour(null, "Impossible d’ouvrir la conversation pour le moment. Réessaie dans un instant.");
    }
    if (!conversation) retour(null, "Cette conversation n’est plus disponible. Ouvre une nouvelle conversation pour poser ta question.");
  }

  // La demande d’emploi du temps dépend de la classe, pas du programme pédagogique ni d’un modèle.
  const planning = questionBrute.length <= 220 ? demandePlanningScolaire(question) : null;
  if (planning) {
    const texte = await lirePlanningTuteur(user.id, moi.level_id, planning).catch(() =>
      formulerPlanningScolaire(planning, { creneaux: [], matieres: [], maintenant: new Date(), lectureOk: false }));
    const { data, error } = await createAdminClient().rpc("enregistrer_planning_tuteur", {
      p_student: user.id, p_conversation: conversationId, p_question: question,
      p_reponse: texte, p_tokens: tokensCourtoisieEstimes(question, texte),
    });
    const ligne = data?.[0];
    if (error) console.error("[tuteur] Planning local non enregistré :", error.code);
    if (!error && ligne?.statut === "ok" && ligne.conversation) redirect(`/eleve/tuteur?c=${encodeURIComponent(ligne.conversation)}`);
    if (ligne?.statut === "limit") retour(conversationId, "Ton crédit du jour est épuisé. Tu peux consulter ton emploi du temps directement.");
    if (ligne?.statut === "global_limit") retour(conversationId, "Le tuteur est très sollicité aujourd’hui. Tu peux consulter ton emploi du temps directement.");
    retour(conversationId, "Je ne peux pas afficher ton planning dans le chat pour l’instant. Ouvre « Emploi du temps » pour le consulter.");
  }

  // Aucun modèle ne reçoit ce message. Seul le portefeuille actif est débité.
  if (courtoisie) {
    const { data: statut, error } = await createAdminClient().rpc("consume_school_courtesy_tokens", {
      p_student: user.id,
      p_tokens: tokensCourtoisieEstimes(question, courtoisie),
    });
    if (!error && statut === "limit") retour(conversationId, "Il te reste trop peu de tokens pour cet échange. Ton solde se renouvelle à minuit, heure d’Abidjan.");
    if (error || (statut !== "ok" && statut !== "legacy")) {
      if (error) console.error("[portefeuille] échange local non décompté", error.code);
      retour(conversationId, "Ton solde de tokens est momentanément indisponible. Réessaie dans un instant.");
    }
    const suite = conversationId ? `c=${encodeURIComponent(conversationId)}&` : "";
    redirect(`/eleve/tuteur?${suite}info=${encodeURIComponent(courtoisie)}`);
  }


  // Aide de découverte : une explication relue, uniquement pour un vrai cours accessible
  // au compte Gratuit. Aucune question, référence ni donnée élève n'est envoyée à un modèle.
  if (aUneNotionDecouverte(questionBrute)) {
    const { data: offre, error: erreurOffre } = await supabase.rpc("current_tier", { p_user: user.id });
    if (!erreurOffre && offre === "gratuit") {
      const { data: cours, error: erreurCours } = await supabase.rpc("bibliotheque_decouverte");
      const fiches = !erreurCours && Array.isArray(cours)
        ? cours as { id?: unknown; titre?: unknown; matiere?: unknown }[] : [];
      const ids = fiches.flatMap((c) => typeof c.id === "string" ? [c.id] : []);
      // Cet ancien cours n'a pas de numéro : seul ce libellé précis en 3e
      // peut servir. Les autres fiches sont rattachées par identifiant.
      if (moi.level_id === 5 && fiches.some((c) => typeof c.id === "string" &&
        c.matiere === "Mathématiques" && c.titre === "Les bases pour le BEPC · Les notions au programme")) {
        ids.push(MATHS_3E_DECOUVERTE);
      }
      const aide = reponseDecouverte(question, ids);
      if (aide) {
        // Même écriture atomique et même décompte que le planning local. En cas
        // d'échec de la base, ne pas appeler un modèle ni débiter une deuxième fois.
        const { data, error } = await createAdminClient().rpc("enregistrer_planning_tuteur", {
          p_student: user.id, p_conversation: conversationId, p_question: question,
          p_reponse: aide.texte, p_tokens: tokensCourtoisieEstimes(question, aide.texte),
        });
        const ligne = data?.[0];
        if (!error && ligne?.statut === "ok" && ligne.conversation) {
          redirect(`/eleve/tuteur?c=${encodeURIComponent(ligne.conversation)}`);
        }
        if (ligne?.statut === "limit") retourQuota(conversationId);
        if (error) console.error("[tuteur] Aide de découverte non enregistrée :", error.code);
        retour(conversationId, "L’explication n’a pas pu être enregistrée. Tu peux lire le cours dans ta Bibliothèque.");
      }
    }
  }

  // Le portefeuille remplace le quota individuel uniquement pour les offres réglées.
  const admin = createAdminClient();
  let gratuit = false;
  const portefeuille = await lirePortefeuilleTuteur(user.id);
  if (portefeuille.statut === "indisponible") retour(conversationId, "Ton solde de tokens est momentanément indisponible. Réessaie dans un instant.");
  const avecPortefeuille = portefeuille.statut === "actif";
  if (avecPortefeuille) {
    if (portefeuille.solde === 0) retour(conversationId, "Ton solde de tokens se renouvelle à minuit, heure d’Abidjan.");
    const { data: statut } = await admin.rpc("consume_school_wallet_exchange", { p_student: user.id });
    if (statut === "global_limit") retour(conversationId, "Le tuteur est très sollicité aujourd’hui. Réessaie plus tard.");
    if (statut !== "ok") retour(conversationId, "Le tuteur est momentanément indisponible. Réessaie dans un instant.");
  }
  if (!avecPortefeuille && conversationId && estPetitMot(question)) {
    // Réservation atomique en base. Si elle échoue, le message suit le décompte normal :
    // jamais de petit mot gratuit non compté.
    const { data: reserve, error: erreurReserve } = await admin.rpc("reserver_petit_mot", {
      p_student: user.id,
      p_max: PETITS_MOTS_MAX,
    });
    if (erreurReserve) console.error("[tuteur] Réservation du petit mot indisponible:", erreurReserve.code);
    gratuit = !erreurReserve && reserve === true;
  }
  if (!avecPortefeuille && !gratuit) {
    const { data: statut } = await admin.rpc("consume_ai_question", { p_student: user.id });
    if (statut === "limit") retourQuota(conversationId);
    if (statut === "global_limit")
      retour(conversationId, "Le tuteur est très sollicité aujourd'hui. Réessaie plus tard.");
    if (statut !== "ok") retour(conversationId, "Le tuteur est indisponible pour le moment.");
  }
  // Rembourse seulement une question réellement décomptée
  const rembourser = async () => {
    if (!avecPortefeuille && !gratuit) await admin.rpc("refund_ai_question", { p_student: user.id });
  };



  // Les écritures directes de l’élève sont révoquées en base. Le serveur écrit
  // seulement après vérification du compte, de la propriété et du quota.
  if (!conversationId) {
    const { data: nouvelle, error: erreurCreation } = await admin
      .from("conversations")
      .insert({ student_id: user.id, title: question.slice(0, 60) })
      .select("id")
      .single();
    if (erreurCreation) console.error("[tuteur] Création de la conversation impossible :", erreurCreation.code);
    conversationId = nouvelle?.id ?? null;
  }
  if (!conversationId) {
    await rembourser();
    retour(null, "Impossible de démarrer la conversation.");
  }

  const { error: erreurMessage } = await admin
    .from("messages")
    .insert({ conversation_id: conversationId, role: "user", content: question });
  if (erreurMessage) {
    await rembourser();
    if (gratuit) await admin.rpc("liberer_petit_mot", { p_student: user.id });
    console.error("[tuteur] Enregistrement de la question impossible :", erreurMessage.code);
    retour(conversationId, "Ta question n’a pas été enregistrée. Réessaie dans un instant.");
  }

  // Mémoire : les derniers messages de cette conversation, avant la question actuelle
  const { data: precedents } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(7);
  const garder = (texte: string, max: number) =>
    texte.length > max ? "… " + texte.slice(-max) : texte;
  const anciens = (precedents ?? []).reverse().slice(0, -1);
  const historique = anciens.map((m, i) => ({
    role: m.role as string,
    content: garder(
      m.content.replace(/\n\nSources :[\s\S]*$/, ""),
      i === anciens.length - 1 ? 8000 : 1200
    ),
  }));

  // Le tuteur contrôle la question seule ; les références autorisées arrivent ensuite.
  let reponse = "";
  let usageReponse: string | undefined;
  try {
    reponse = await demanderIA("", question, historique, (id) => { usageReponse = id; });
  } catch (e) {
    // L'IA a échoué : la question n'est pas décomptée
    await rembourser();
    const code = e instanceof Error ? e.message : "";
    if (code === "TOKENS_INSUFFISANTS") retour(conversationId, "Il te reste trop peu de tokens pour cette demande. Essaie une question plus courte dans une nouvelle conversation, ou attends minuit (heure d’Abidjan).");
    if (code === "CLE_ABSENTE") retour(conversationId, "Le tuteur est momentanément indisponible. Réessaie plus tard.");
    if (code === "SURCHARGE")
      retour(conversationId, "Le tuteur est très sollicité en ce moment. Réessaie dans une minute.");
    if (code === "TROP_DE_DEMANDES")
      retour(conversationId, "Le tuteur est très sollicité en ce moment. Réessaie dans une minute.");
    retour(conversationId, "Le tuteur n'a pas pu répondre. Réessaie dans un instant.");
  }

  // La réponse du tuteur est écrite par le serveur : un élève ne peut pas en fabriquer.
  // Le propriétaire de la conversation a été vérifié avant toute écriture.
  const { error: erreurReponse } = await admin.from("messages").insert({
    conversation_id: conversationId,
    role: "assistant",
    content: reponse,
    source_ids: [],
  });

  if (erreurReponse) {
    if (avecPortefeuille && usageReponse) {
      const { error } = await admin.rpc("refund_school_wallet_reply", { p_user: user.id, p_usage: usageReponse });
      if (error) console.error("[portefeuille] remboursement impossible", error.code);
    }
    console.error("[tuteur] Enregistrement de la réponse impossible :", erreurReponse.code);
    await rembourser();
    retour(conversationId, "La réponse n’a pas pu être enregistrée. Réessaie dans un instant.");
  }

  redirect(`/eleve/tuteur?c=${encodeURIComponent(conversationId)}`);
}
