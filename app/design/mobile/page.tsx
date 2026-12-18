import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Send } from "lucide-react";
import NavMobile from "../../NavMobile";
import AccueilEleve from "../../eleve/AccueilEleve";
import PhotoExerciceBientot from "../../eleve/tuteur/PhotoExerciceBientot";
import LogoEcoleChat from "../../eleve/tuteur/LogoEcoleChat";
import PortefeuilleTokens from "../../eleve/tuteur/PortefeuilleTokens";
import Contenu from "../../eleve/tuteur/Contenu";
import ComparateurOffres from "../../eleve/offres/ComparateurOffres";
import type { CarteOffre } from "../../eleve/offres/catalogue";
import "../../eleve/tuteur/tuteur-mobile.css";
import "../../eleve/offres/offres-eleve.css";

export const dynamic = "force-dynamic";

const vues = [["accueil", "Accueil"], ["tuteur", "Tuteur IA"], ["parent", "Parent"], ["offres", "Tarifs"]] as const;
const cartes: CarteOffre[] = [
  { id: "gratuit", titre: "Gratuit", avantages: ["3 échanges par jour", "Sans bibliothèque ni quiz"] },
  { id: "standard", titre: "Standard", avantages: ["30 échanges par jour", "Téléchargements", "2 enfants", "Annuel : −31 % par rapport aux mensualités"] },
  { id: "premium", titre: "Premium", avantages: ["100 échanges par jour", "Explications détaillées", "3 enfants", "Annuel : −33 % par rapport aux mensualités"] },
];
const periodes = ["jour","semaine","mois","annee"];
const forfaits = [
  {tier:"standard", prix:[300,1000,3000,25000]},
  {tier:"premium", prix:[500,1800,5000,40000]},
].flatMap(({tier,prix}, i) => prix.map((price_xof,j) => ({
  id: -1 - i*4-j, tier, price_xof, period:periodes[j], duration_days:[1,7,30,365][j],
})));

export default async function ApercuMobile({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const {vue} = await searchParams;
  const onglet = vues.some(([id]) => id === vue) ? vue : "accueil";
  return (
    <main className="lei-app lei-maquette">
      <header className="lei-demo-menu">
        <p>Mode aperçu · exemples fictifs · aucun paiement</p>
        <nav aria-label="Écrans à prévisualiser">
          {vues.map(([id, nom]) => <Link key={id} href={"/design/mobile?vue="+id} aria-current={onglet === id ? "page" : undefined}>{nom}</Link>)}
        </nav>
      </header>
      {onglet === "accueil" ? <AccueilEleve niveau="3e" parcours="bepc" prenom="Kouassi" revision={{id:"exemple",title:"Théorème de Thalès"}}
        matieres={["Maths","Physique-Chimie","SVT","Français","Histoire-Géo","Anglais"].map((nom,i)=>({id:i+1,name:nom,court:nom}))} /> : null}
      {onglet === "tuteur" ? (
        <section className="lei-tutor" data-conversation="true">
          <header className="lei-tutor-header">
            <Link href="/design/mobile?vue=accueil" className="lei-tutor-back" aria-label="Retour à l’accueil"><ArrowLeft size={19} aria-hidden="true" /></Link>
            <div className="lei-tutor-header-copy"><h1>Tuteur IA · L’École Ivoirienne</h1><p>ATHENA · 3e</p></div>
            <LogoEcoleChat />
          </header>
          <PortefeuilleTokens solde={1910} plafond={2000} consommes={90} />
          <ol className="lei-tutor-thread">
            <li className="lei-tutor-question"><p className="lei-tutor-message-label">Toi</p>Comment trouver l’hypoténuse avec Pythagore ?</li>
            <li className="lei-tutor-answer-row"><div className="lei-tutor-answer"><p className="lei-tutor-message-label">ATHENA</p>
              <h3>Étape 1</h3><p>Repère les deux côtés de l’angle droit : 6 cm et 8 cm.</p>
              <h3>Étape 2</h3><Contenu texte="Additionne leurs carrés : $6^2 + 8^2 = 100$." />
              <h3>Résultat</h3><Contenu texte={"L’hypoténuse mesure $\\sqrt{100} = 10$ cm."} />
            </div></li>
          </ol>
          <div className="lei-tutor-composer"><div className="lei-tutor-dock">
            <div className="lei-tutor-input-row">
              <textarea className="lei-tutor-input" rows={2} aria-label="Ta question" placeholder="Écris ta question…" />
              <button disabled aria-label="Envoi indisponible dans la maquette" className="lei-home-primary"><Send size={18} aria-hidden="true" /></button>
            </div>
            <PhotoExerciceBientot />
          </div></div>
        </section>
      ) : null}
      {onglet === "parent" ? (
        <section className="lei-demo-parent">
          <header className="lei-home-top"><div className="lei-home-top-inner"><h1>Espace Parent</h1></div></header>
          <div className="lei-demo-parent-cards">
            <article className="lei-path-card"><label className="lei-path-copy"><strong>Élève suivi</strong>
              <select defaultValue="k"><option value="k">Kouassi · 3e</option><option value="a">Awa · Terminale D</option></select></label></article>
            <article className="lei-path-card"><div className="lei-path-copy"><strong>Progression cette semaine</strong>
              <progress aria-label="Progression de la semaine" max={100} value={78}>78 %</progress><span>78 % · exemple</span></div></article>
            <article className="lei-path-card"><div className="lei-path-copy"><strong>Dernier résultat : 16/20 en Maths</strong><span>Quiz Fonctions affines</span></div></article>
            <article className="lei-path-card"><div className="lei-path-copy"><strong>Mon abonnement</strong><span>Valable jusqu’au 28 janvier</span></div><span className="lei-coming-soon">Premium</span></article>
          </div>
        </section>
      ) : null}
      {onglet === "offres" ? (
        <section className="lei-offres-page">
          <header className="lei-offres-entete"><div className="lei-offres-conteneur"><h1>Offres et tarifs</h1><p>Prix et quotas de la maquette, distincts des offres en ligne.</p></div></header>
          <div className="lei-offres-conteneur lei-offres-corps"><ComparateurOffres offres={cartes} forfaits={forfaits} offreActuelle="gratuit" simulation /></div>
        </section>
      ) : null}
      <NavMobile espace={onglet === "parent" ? "parent" : "eleve"} />
    </main>
  );
}
