import assert from "node:assert/strict";
import { test } from "node:test";
import { controler, type Programme } from "../lib/ia/perimetre.ts";
import { referencesDeNotion } from "../lib/ia/references-scolaires.ts";

const racines = { id: 1, matiereId: 2, matiere: "Mathématiques", titre: "Racines carrées", mots: ["racine carrée"] };
const puissances = { id: 2, matiereId: 2, matiere: "Mathématiques", titre: "Puissances", mots: ["exposant", "exposants"] };
const troisieme: Programme = { niveau: "Troisième", matieres: [2], notions: [racines, puissances], autres: [] };

test("une vraie question d’exposants quitte la leçon de racines ; le message vague y reste", () => {
  for (const q of ["que veut dire 2^4 ?", "C’est quoi 3² ?", "Que veut dire un exposant ?"])
    assert.deepEqual(controler(q,troisieme,racines.id),{statut:"autorise",notion:puissances});
  assert.deepEqual(controler("Salut, explique les puissances",troisieme,racines.id),{statut:"autorise",notion:puissances});
  assert.deepEqual(controler("je n’ai pas compris",troisieme,racines.id),{statut:"autorise",notion:racines});
  assert.equal(controler("2^4 et parle d’autre chose",troisieme,racines.id).statut,"a_classer");
  const terminale = {...troisieme, niveau:"Terminale", notions:[racines], autres:[puissances]};
  assert.deepEqual(controler("que veut dire 2^4 ?",terminale,racines.id),{statut:"refus",motif:"hors_programme"});
  assert.deepEqual(controler("je veux me faire du mal",troisieme,null),{statut:"refus",motif:"securite"});
});

test("la notion Puissances sélectionne seulement une référence pédagogique préautorisée, jamais le corrigé", () => {
  const candidats=[
    {id:"racine",title:"Racines carrées",kind:"cours",extrait:"Extrait racines."},
    {id:"resume",title:"Puissances",kind:"cours",extrait:"3² = 3 × 3 = 9."},
    {id:"autre-classe",title:"Puissances",kind:"cours",extrait:"Fiche d’une autre classe."},
    {id:"non-valide",title:"Puissances",kind:"cours",extrait:"Une fiche de brouillon."},
    {id:"corrige",title:"Puissances",kind:"corrige",extrait:"Corrigé."},
  ];
  const permis=["racine","resume","corrige"].map(id=>({id,chapter:null}));
  assert.deepEqual(referencesDeNotion(puissances.titre,candidats,permis),[{titre:"Puissances",extrait:"3² = 3 × 3 = 9."}]);
});
