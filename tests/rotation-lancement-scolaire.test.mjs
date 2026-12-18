import { test } from "node:test";
import assert from "node:assert/strict";
import { planifierLancement } from "../scripts/rotation-lancement-scolaire.mjs";
const rang = (rang, numeroInterne, options = {}) =>
  ({ rang, numeroInterne, ordreValide: true, coursRedige: true, quizPret: true, ...options });

test("quatre séances par semaine, une matière par jour, rotation de six matières", () => {
  const base = ["maths","français","anglais","svt","physique","histoire"];
  const matieres = base.map(matiere => ({matiere,rangs:[rang(2,4),rang(1,9),rang(3,2),rang(4,1)]}));
  const s = planifierLancement({debut:"2026-12-21",matieres});
  assert.equal(s.length,24);
  assert.deepEqual(s.slice(0,6).map(x=>x.matiere),base);
  assert.deepEqual(s.slice(0,4).map(x=>x.le.slice(0,16)),["2026-12-21T18:00","2026-12-23T18:00","2026-12-25T18:00","2026-12-26T18:00"]);
  assert.equal(new Set(s.map(x=>x.le.slice(0,10))).size,24);
  assert.deepEqual(s.filter(x=>x.matiere==="maths").map(x=>x.numeroInterne),[9,4,2,1]);
});
test("un rang manquant ou vide n'est jamais remplacé par un suivant, et un quiz vide reste absent", () => {
  const matieres=[{matiere:"maths",rangs:[rang(1,9,{quizPret:false}),rang(2,2,{coursRedige:false}),rang(3,8)]},
    {matiere:"anglais",rangs:[rang(2,9)]},{matiere:"français",rangs:[rang(1,1),rang(2,2)]}];
  const s=planifierLancement({debut:"2026-12-21",matieres});
  assert.deepEqual(s.map(x=>[x.matiere,x.rang,x.quiz]),[["maths",1,false],["français",1,true],["français",2,true]]);
});
test("refuse les doublons de rang ou de jour et une date inexistante", () => {
  assert.throws(()=>planifierLancement({debut:"2026-12-21",matieres:[],jours:[1,1,5,6]}));
  assert.throws(()=>planifierLancement({debut:"2026-02-30",matieres:[]}));
  assert.throws(()=>planifierLancement({debut:"2026-12-21",matieres:[{matiere:"maths",rangs:[rang(1,1),rang(1,4)]}]}));
});
