const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Tour = { role: string; content: string };
type Message = { role: "user" | "model"; parts: { text: string }[] };

export const REGLES_FORMAT = [
  "Format de réponse : un texte clair et aéré, agréable à lire sur un téléphone.",
  "Pour TOUTE formule ou symbole mathématique, utilise la notation LaTeX entre signes dollar : $\\sqrt{49} = 7$, $\\frac{3}{4}$, $x^2 - 5x + 6 = 0$, $\\Delta = b^2 - 4ac$, $a \\times b$, $x \\leq 5$, $\\pi$.",
  "Pour une formule importante placée sur sa propre ligne, utilise deux signes dollar : $$ x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} $$.",
  "Écris le texte normal EN DEHORS des signes dollar. N'utilise jamais le signe dollar pour de l'argent : écris les montants en FCFA.",
  "Écris surtout des paragraphes courts. Mets en **gras** le mot clé ou le résultat à retenir, avec modération.",
  "Utilise une liste (- ou 1.) seulement pour de vraies étapes ou plusieurs éléments, et un titre (## Titre) seulement si la réponse est longue. N'utilise aucun tableau.",
  "Sépare les idées par une ligne vide.",
  "Un schéma est autorisé UNIQUEMENT entre les balises [SCHEMA] et [/SCHEMA], dessiné avec des caractères simples (| - + / → ↓ et des lettres), sur 8 lignes et 40 caractères de large au maximum.",
].join("\n");

export const REGLES_PEDAGOGIE = [
  "Comment répondre :",
  "- Réponds d'abord à la question posée, dès la première phrase. Pas d'introduction, pas de « Bonne question », pas de répétition de la question.",
  "- Adapte la longueur à la demande. Une question courte reçoit une réponse courte. Un cours, une démonstration ou un exercice complet reçoit une réponse détaillée. Les longueurs données plus haut sont des maximums, pas des objectifs.",
  "- Parle naturellement, comme un bon professeur assis à côté de l'élève : tutoie-le, reste calme, honnête et encourageant sans le flatter.",
  "- Explique le pourquoi, pas seulement la règle. Quand une idée est difficile, prends un exemple concret de la vie en Côte d'Ivoire.",
  "- Pour un exercice, comprends où l'élève bloque, puis avance étape par étape. Écris un calcul par ligne, dis ce que tu fais et vérifie le résultat à la fin.",
  "- Pour une formule ou un théorème, donne l'énoncé, le sens de chaque lettre et un exemple chiffré. Ajoute la démonstration si l'élève la demande ou si elle aide vraiment à comprendre.",
  "- Si la demande est trop vague pour être utile, pose une seule question courte pour la préciser. Sinon, réponds directement.",
  "- Si l'élève se trompe, dis-le clairement et gentiment, puis montre à quel endroit. Si c'est toi qui t'es trompé, reconnais-le et corrige.",
  "- Reste au niveau de l'élève : si une démonstration dépasse son programme, donne une justification plus simple et dis-le.",
  "- Termine quand la réponse est complète. Propose un exercice ou une suite seulement quand c'est utile, en une phrase.",
].join("\n");

export const REGLES_MEMOIRE = [
  "Tu as accès à la conversation précédente avec cet élève, dans les messages qui précèdent. Tu t'en souviens toujours.",
  "Quand l'élève répond oui, non, continue, je ne comprends pas, donne un autre exemple, ou donne une réponse à un exercice, relis ton message précédent et réponds en lien direct avec lui, sans repartir de zéro.",
  "Si l'élève répond à l'exercice que tu as proposé, corrige SA réponse : dis ce qui est juste, explique l'erreur éventuelle, puis propose un nouvel exercice s'il veut continuer.",
  "Ne recommence jamais la leçon depuis le début quand l'élève pose une question de suite.",
].join("\n");

// Transforme l'historique en vrais tours de conversation
function construireTours(historique: Tour[]): Message[] {
  const tours: Message[] = [];
  for (const m of historique) {
    const role = m.role === "assistant" ? "model" : "user";
    const dernier = tours[tours.length - 1];
    if (dernier && dernier.role === role) {
      dernier.parts[0].text += "\n\n" + m.content;
    } else {
      tours.push({ role, parts: [{ text: m.content }] });
    }
  }
  while (tours.length > 0 && tours[0].role !== "user") tours.shift();
  return tours;
}

// Garde les formules intactes, nettoie seulement le texte autour
function nettoyerTexte(texte: string): string {
  let t = texte;
  t = t.replace(/\\\[([\s\S]+?)\\\]/g, (_m: string, x: string) => "$$" + x.trim() + "$$");
  t = t.replace(/\\\(([\s\S]+?)\\\)/g, (_m: string, x: string) => "$" + x.trim() + "$");

  return t
    .split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/)
    .map((m, i) => {
      if (i % 2 === 1) return m;
      return m
        .replace(/^\s{0,3}#{1,6}\s+/gm, "## ")
        .replace(/__([\s\S]+?)__/g, "$1")
        .replace(/`+/g, "")
        .replace(/^\s*[*•]\s+/gm, "- ")
        .replace(/(?<![*\w])\*(?![*\s])([^*\n]+?)\*(?!\*)/g, "$1");
    })
    .join("");
}

// Les schémas sont gardés tels quels
export function nettoyer(texte: string): string {
  const morceaux = texte.split(/(\[SCHEMA\][\s\S]*?\[\/SCHEMA\])/);
  return morceaux
    .map((m, i) => (i % 2 === 1 ? m.replace(/`+/g, "") : nettoyerTexte(m)))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function demanderIA(
  consigne: string,
  question: string,
  historique: Tour[] = []
): Promise<string> {
  const cle = process.env.GEMINI_API_KEY;
  if (!cle) throw new Error("CLE_ABSENTE");
  const modele = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";

  const tours = construireTours(historique);
  const dernierTour = tours[tours.length - 1];
  if (dernierTour && dernierTour.role === "user") {
    dernierTour.parts[0].text += "\n\n" + question;
  } else {
    tours.push({ role: "user", parts: [{ text: question }] });
  }

  let dernierStatut = 0;
  const limite = AbortSignal.timeout(150_000);
  for (let essai = 0; essai < 3; essai++) {
    if (essai > 0) await pause(1500 * essai);

    const reponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`,
      {
        method: "POST",
        signal: limite,
        headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text:
                  consigne + "\n" + REGLES_FORMAT + "\n" + REGLES_PEDAGOGIE + "\n" + REGLES_MEMOIRE,
              },
            ],
          },
          contents: tours,
          generationConfig: { temperature: 0.4, maxOutputTokens: 4000 },
        }),
      }
    );

    dernierStatut = reponse.status;
    if (reponse.status === 429) throw new Error("TROP_DE_DEMANDES");
    if (reponse.status === 500 || reponse.status === 503) continue;
    if (!reponse.ok) throw new Error("ERREUR_IA_" + reponse.status);

    const donnees = await reponse.json();
    const texte = (donnees.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? "")
      .join("")
      .trim();
    if (!texte) throw new Error("REPONSE_VIDE");
    return nettoyer(texte);
  }

  throw new Error(dernierStatut === 503 ? "SURCHARGE" : "ERREUR_IA_" + dernierStatut);
}
