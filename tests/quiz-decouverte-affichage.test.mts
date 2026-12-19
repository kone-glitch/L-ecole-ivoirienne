import assert from "node:assert/strict";
import test from "node:test";
import { lignesQuizDecouverte, type QuizLie } from "../lib/quiz-decouverte-affichage.ts";

const lecon = { id:"standard-1", titre:"Limites et continuité", matiere:"Mathématiques" };
const quiz = { id:"q1", title:"Quiz final : Limites et continuité", published:true, offre:"standard" };
const pret = { quiz_id:"q1", titre:quiz.title, titre_lecon:lecon.titre, matiere:lecon.matiere };

test("la découverte montre le quiz de la leçon ouverte, mais sans lien de démarrage avant la séance 3",()=>{
  const r = lignesQuizDecouverte([lecon],[{ressource_id:lecon.id, quiz}],[]);
  assert.equal(r.length,1);
  assert.equal(r[0].pret,false);
  assert.equal(r[0].cours,lecon.id);
  assert.match(r[0].message,/séance 3/);
});

test("le quiz devient ouvrable quand la base le déclare prêt, sans doublon",()=>{
  const r = lignesQuizDecouverte([lecon],[{ressource_id:lecon.id, quiz:[quiz]}],[pret]);
  assert.equal(r.length,1);
  assert.equal(r[0].pret,true);
});

test("la découverte ne montre pas les autres leçons, Premium ou non publiées",()=>{
  const liens: QuizLie[] = [
    {ressource_id:"lecon-4",quiz:{...quiz,id:"q4"}},
    {ressource_id:lecon.id,quiz:{...quiz,id:"premium",offre:"premium"}},
    {ressource_id:lecon.id,quiz:{...quiz,id:"archive",published:false}},
  ];
  assert.deepEqual(lignesQuizDecouverte([lecon],liens,[]),[]);
});

test("les anciens quiz prêts restent accessibles ; les dates ont un état distinct",()=>{
  const ancien = {...pret,quiz_id:"ancien"};
  const programme = {ressource_id:lecon.id,quiz:{...quiz,ouvre_le:"2027-01-01T00:00:00Z"}};
  const r = lignesQuizDecouverte([lecon],[programme],[ancien],Date.parse("2026-12-19T20:00:00Z"));
  assert.deepEqual(r.map(q=>[q.id,q.pret]),[["q1",false],["ancien",true]]);
  assert.equal(r[0].message,"Quiz programmé.");
});
