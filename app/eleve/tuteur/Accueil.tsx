"use client";

import { BookOpen, GraduationCap, PencilLine, SpellCheck } from "lucide-react";
import Image from "next/image";

/** Accueil d'une nouvelle conversation. Un choix prépare le début du message ; l'élève le complète et l'envoie. */
export default function Accueil({ piece, nom, classe, examen }: { piece: string | null; nom: string; classe: string | null; examen: string | null }) {
  const choix = [
    { icone: BookOpen, titre: "Comprendre une leçon", aide: "Le cours expliqué pas à pas", debut: "Explique-moi cette leçon : " },
    { icone: PencilLine, titre: "Faire un exercice", aide: "La méthode, puis la solution", debut: "Aide-moi à résoudre cet exercice : " },
    { icone: SpellCheck, titre: "Vérifier mon travail", aide: "Tes erreurs repérées et expliquées", debut: "Corrige mon travail : " },
    examen
      ? { icone: GraduationCap, titre: `Préparer le ${examen}`, aide: "Révisions et entraînement", debut: `Aide-moi à préparer le ${examen} dans cette matière : ` }
      : { icone: GraduationCap, titre: "Préparer un devoir", aide: "Révisions et entraînement", debut: "Aide-moi à préparer un devoir sur : " },
  ];

  function commencer(debut: string) {
    const champ = document.getElementById("student-question") as HTMLTextAreaElement | null;
    if (!champ) return;
    champ.value = debut;
    champ.focus();
    champ.setSelectionRange(debut.length, debut.length);
  }

  if (piece)
    return (
      <section className="student-tutor-welcome" aria-labelledby="accueil-tuteur">
        <div className="student-tutor-welcome-heading">
          <Image src="/logo-ecole.png" alt="Avatar du tuteur de L’École Ivoirienne" width={245} height={256} sizes="3rem" className="student-tutor-welcome-avatar" />
          <div>
            <h2 id="accueil-tuteur">On regarde « {piece} » ensemble.</h2>
            <p>
              Envoie la demande préparée, ou écris ce que tu n’as pas compris. Je t’explique partie par partie : écris « continue »
              pour avancer.
            </p>
          </div>
        </div>
      </section>
    );

  return (
    <section className="student-tutor-welcome" aria-labelledby="accueil-tuteur">
      <div className="student-tutor-welcome-heading">
        <Image src="/logo-ecole.png" alt="Avatar du tuteur de L’École Ivoirienne" width={245} height={256} sizes="3rem" className="student-tutor-welcome-avatar" />
        <div>
          <h2 id="accueil-tuteur">Bonjour, je suis {nom}.</h2>
          <p>
            Je t’accompagne dans tes cours{classe ? ` de ${classe}` : ""}
            {examen ? ` et dans ta préparation au ${examen}` : ""}. Sur quoi travaillons-nous aujourd’hui ?
          </p>
        </div>
      </div>
      <div className="student-tutor-choices">
        {choix.map(({ icone: Icone, titre, aide, debut }) => (
          <button key={titre} type="button" onClick={() => commencer(debut)}>
            <Icone size={21} aria-hidden="true" />
            <span><strong>{titre}</strong><small>{aide}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

