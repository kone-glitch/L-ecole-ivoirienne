"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Search } from "lucide-react";
import { filtrerCatalogue, NIVEAUX, STATUTS, type CarteCatalogue, type Filtres } from "@/lib/concours/regles";
import IconeDomaine from "./IconeDomaine";

const VIDE: Filtres = { q: "", domaine: "", niveau: "", dispo: "" };

export default function Catalogue({ cartes }: { cartes: CarteCatalogue[] }) {
  const [f, setF] = useState<Filtres>(VIDE);
  const changer = (cle: keyof Filtres, valeur: string) => setF((x) => ({ ...x, [cle]: valeur }));
  const domaines = [...new Map(cartes.filter((c) => c.categorie).map((c) => [c.categorie!, c.icone]))];
  const niveaux = Object.entries(NIVEAUX).filter(([id]) => cartes.some((c) => c.niveau === id));
  const liste = filtrerCatalogue(cartes, f);
  const filtre = Object.values(f).some(Boolean);

  return (
    <section className="grid gap-4" aria-label="Catalogue des préparations">
      <div className="prepa-filtres" role="search">
        <label className="prepa-recherche">
          <span className="sr-only">Rechercher une préparation</span>
          <Search size={18} aria-hidden="true" />
          <input type="search" value={f.q} maxLength={80} placeholder="Exemple : INFAS, douanes…" onChange={(e) => changer("q", e.target.value)} />
        </label>
        <label><span className="sr-only">Niveau</span>
          <select value={f.niveau} onChange={(e) => changer("niveau", e.target.value)} className="prepa-choix">
            <option value="">Tous les niveaux</option>
            {niveaux.map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
          </select>
        </label>
        <label><span className="sr-only">Disponibilité</span>
          <select value={f.dispo} onChange={(e) => changer("dispo", e.target.value)} className="prepa-choix">
            <option value="">Disponibilité</option>
            <option value="oui">Disponibles</option>
            <option value="non">Non disponibles</option>
          </select>
        </label>
      </div>
      <div className="prepa-domaines" role="group" aria-label="Domaine">
        <button type="button" aria-pressed={!f.domaine} onClick={() => changer("domaine", "")}>Tous les domaines</button>
        {domaines.map(([nom, icone]) => (
          <button key={nom} type="button" aria-pressed={f.domaine === nom} onClick={() => changer("domaine", f.domaine === nom ? "" : nom)}>
            <IconeDomaine nom={icone} taille={15} /> {nom}
          </button>
        ))}
      </div>
      <p className="concours-aide" role="status">
        {liste.length} préparation{liste.length > 1 ? "s" : ""}
        {filtre && <> · <button type="button" className="underline" onClick={() => setF(VIDE)}>Effacer les filtres</button></>}
      </p>
      {liste.length === 0 ? <p className="concours-carte">Aucune préparation ne correspond à ta recherche.</p> : (
        <ul className="prepa-grille">
          {liste.map((c) => (
            <li key={c.slug} className={`prepa-carte ${c.disponible ? "" : "is-verrou"}`}>
              <div className="prepa-tete">
                <span className="prepa-icone"><IconeDomaine nom={c.icone} /></span>
                <div>
                  <h2><Link href={`/concours/${c.slug}`}>{c.prepa}</Link></h2>
                  <p>{[c.categorie, c.niveau ? NIVEAUX[c.niveau] : null].filter(Boolean).join(" · ")}</p>
                </div>
              </div>
              <p className="prepa-officiel">Concours officiel : <strong>{STATUTS[c.statut].replace("officiellement ", "").toLowerCase()}</strong></p>
              {c.disponible ? (
                <Link href={`/inscription-candidat?concours=${c.slug}`} className="prepa-bouton is-ouvert">
                  Commencer ma préparation <ArrowRight size={16} aria-hidden="true" /><span className="sr-only"> : {c.prepa}</span>
                </Link>
              ) : (
                <button type="button" disabled className="prepa-bouton"><Lock size={15} aria-hidden="true" /> Non disponible<span className="sr-only"> : {c.prepa}</span></button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
