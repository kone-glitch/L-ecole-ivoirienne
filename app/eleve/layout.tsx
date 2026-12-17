import { quizPublies } from "@/lib/quiz-publies";
import CoqueApp from "../CoqueApp";
import "./eleve.css";
import "../parrainage/parrainage.css";

const LIENS = [
  { href: "/eleve/bibliotheque", nom: "Bibliothèque" },
  { href: "/eleve/emploi-du-temps", nom: "Emploi du temps" },
  { href: "/eleve/messages", nom: "Messages" },
  { href: "/eleve/quiz/resultats", nom: "Carnet de notes" },
  { href: "/eleve/telechargements", nom: "Mes téléchargements" },
  { href: "/eleve/historique", nom: "Mes conversations" },
  { href: "/candidat", nom: "Préparer un concours" },
  { href: "/eleve/offres", nom: "Mon abonnement" },
  { href: "/eleve/parrainage", nom: "Inviter et gagner" },
  { href: "/eleve?outil=code-famille", nom: "Code famille" },
  { href: "/eleve/parametres", nom: "Paramètres" },
];

export default async function EleveLayout({ children }: { children: React.ReactNode }) {
  const enLigne = await quizPublies();
  const liens = [
    ...LIENS.slice(0, 3),
    ...(enLigne.quiz ? [{ href: "/eleve/quiz", nom: "Quiz" }] : []),
    ...(enLigne.examens ? [{ href: "/eleve/examens", nom: "Examens blancs" }] : []),
    ...(enLigne.quiz || enLigne.examens ? [{ href: "/eleve/classement", nom: "Classement" }] : []),
    ...LIENS.slice(3),
  ];
  return (
    <CoqueApp liens={liens} accueil="/eleve" variant="eleve">
      {children}
    </CoqueApp>
  );
}

