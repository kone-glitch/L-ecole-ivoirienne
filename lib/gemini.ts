const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Tour = { role: string; content: string };
type Message = { role: "user" | "model"; parts: { text: string }[] };

export const REGLES_FORMAT = [
  "Format de réponse OBLIGATOIRE : du texte simple, lisible par un élève.",
  "Pour TOUTE formule ou symbole mathématique, utilise la notation LaTeX entre signes dollar : $\\sqrt{49} = 7$, $\\frac{3}{4}$, $x^2 - 5x + 6 = 0$, $\\Delta = b^2 - 4ac$, $a \\times b$, $x \\leq 5$, $\\pi$.",
  "Pour une formule importante placée sur sa propre ligne, utilise deux signes dollar : $$ x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} $$.",
  "Écris le texte normal EN DEHORS des signes dollar. N'utilise jamais le signe dollar pour de l'argent : écris les montants en FCFA.",
  "N'utilise aucun astérisque, aucun dièse et aucun tableau.",
  "Pour les étapes, écris Étape 1 :, Étape 2 :, etc., chacune sur sa propre ligne.",
  "Sépare les idées par une ligne vide.",
  "Un schéma est autorisé UNIQUEMENT entre les balises [SCHEMA] et [/SCHEMA], dessiné avec des caractères simples (| - + / → ↓ et des lettres), sur 8 lignes et 40 caractères de large au maximum.",
].join("\n");

export const REGLES_PEDAGOGIE = [
  "Quand l'élève demande une formule, un théorème, une propriété ou une méthode, explique-la comme un bon manuel de son niveau, en détail et sans rien sauter, dans cet ordre :",
  "1. À quoi elle sert, en une phrase.",
  "2. La formule écrite en entier, puis le sens de CHAQUE lettre et de chaque symbole, en mots simples.",
  "3. D'où elle vient : démontre-la ou justifie-la étape par étape, en expliquant POURQUOI chaque étape est permise (par exemple : on factorise, on complète le carré, on utilise une identité remarquable, on remplace x par sa valeur).",
  "4. Ce qu'elle signifie concrètement (sur la courbe, sur une figure, dans une situation réelle) et comment lire ses valeurs.",
  "5. Un exemple chiffré complet, calculé pas à pas, suivi d'une vérification du résultat.",
  "6. Les erreurs fréquentes des élèves et comment les éviter.",
  "7. Un exercice d'entraînement sans la solution.",
  "Écris un calcul par ligne, avec une courte phrase avant chaque calcul qui explique ce qu'on fait. Ne saute aucune étape de calcul.",
  "Reste au niveau de l'élève : si une démonstration dépasse son programme, donne une justification plus simple et dis-le.",
  "Pour ces explications détaillées, la limite de longueur ne s'applique pas : sois complet, mais organisé, avec des étapes numérotées.",
].join("\n");

export const REGLES_MEMOIRE = [
  "Tu as accès à la conversation précédente avec cet élève, dans les messages qui précèdent. Tu t'en souviens toujours.",
  "Quand l'élève répond oui, non, continue, je ne comprends pas, donne un autre exemple, ou donne une réponse à un exercice, relis ton message précédent et réponds en lien direct avec lui, sans repartir de zéro.",
  "Si l'élève répond à l'exercice que tu as proposé, corrige SA réponse : dis ce qui est juste, explique l'erreur éventuelle, puis propose un nouvel exercice.",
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
        .replace(/^\s{0,3}#{1,6}\s*/gm, "")
        .replace(/\*\*([\s\S]+?)\*\*/g, "$1")
        .replace(/__([\s\S]+?)__/g, "$1")
        .replace(/`+/g, "")
        .replace(/^\s*[*•]\s+/gm, "- ")
        .replace(/\*(\S[^*\n]*?)\*/g, "$1");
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
  for (let essai = 0; essai < 3; essai++) {
    if (essai > 0) await pause(1500 * essai);

    const reponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`,
      {
        method: "POST",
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
