import assert from "node:assert/strict";
import {test} from "node:test";
import {progressionLecon, ouvertureDevoir, moyenneEvaluations} from "../lib/parcours-lecon.ts";
const debut=Date.parse("2026-12-19T13:00:00Z");
const a=(min:number)=>new Date(debut+min*60000).toISOString();

test("seules les séances débloquées sont accessibles, vingt minutes après la première ouverture",()=>{
  const s=[a(0),null,null];
  assert.deepEqual(progressionLecon(debut+1199999,s,null).seances.map(x=>x.accessible),[true,false,false]);
  assert.deepEqual(progressionLecon(debut+1200000,s,null).seances.map(x=>x.accessible),[true,true,false]);
  assert.deepEqual(progressionLecon(debut+45*60000,[a(0),a(25),null],null).seances.map(x=>x.accessible),[true,true,true]);
});
test("ouvrir la troisième séance ne lance ni ne débloque le quiz avant sa fin",()=>{
  const s=[a(0),a(20),a(40)];
  assert.equal(progressionLecon(debut+40*60000,s,null).quizAccessible,false);
  assert.equal(progressionLecon(debut+45*60000,s,a(45)).quizAccessible,true);
});
test("le devoir par leçon s'ouvre après exactement 48 h et uniquement en Premium",()=>{
  assert.equal(ouvertureDevoir(a(0),"premium",debut+172799999).accessible,false);
  assert.equal(ouvertureDevoir(a(0),"premium",debut+172800000).accessible,true);
  for(const offre of ["gratuit","standard","special"])assert.equal(ouvertureDevoir(a(0),offre,debut+172800000).accessible,false);
  assert.equal(ouvertureDevoir(null,"premium",debut+172800000).accessible,false);
});
test("les notes sont reportées sur 20 et les doublons n'augmentent pas le poids du devoir",()=>{
  const quiz={id:"q",type:"quiz" as const,points:7,maximum:10};
  const devoir={id:"d",type:"devoir" as const,points:17,maximum:20};
  assert.equal(moyenneEvaluations([quiz,devoir,devoir]),16);
  assert.equal(moyenneEvaluations([]),null);
});
