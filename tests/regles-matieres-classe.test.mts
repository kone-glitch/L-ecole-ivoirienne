import assert from "node:assert/strict";
import test from "node:test";
import { filtrerMatieresClasse } from "../lib/regles-matieres-classe.ts";

const alle={id:3,slug:"allemand"}, espa={id:4,slug:"espagnol"}, math={id:8,slug:"maths"}, droit={id:10,slug:"droit"};
const matieres=[alle,espa,math,droit];
const classes=[{id:44,code:"TLE_A"},{id:45,code:"TLE_A1"},{id:46,code:"TLE_A2"},{id:47,code:"TLE_D"},{id:48,code:"TLE_G2"},{id:50,code:"3EME"}];
const liens=classes.flatMap((c,i)=>(i===4 ? [math,droit] : i===5 ? [alle,math] : i===3 ? [alle,math] :
  [alle,espa,math]).map((m)=>({level_id:c.id,subject_id:m.id})));
const pour=(i:number)=>filtrerMatieresClasse(classes[i],matieres,liens).map((m)=>m.slug);

test("Terminales A, A1, A2 et D ne partagent pas les mêmes options",()=>{
  assert.deepEqual(pour(0), ["allemand","maths"]);
  assert.ok(pour(1).includes("allemand"));
  assert.deepEqual(pour(2), ["espagnol","maths"]);
  assert.deepEqual(pour(3), ["maths"]);
});

test("les autres classes et séries suivent leurs liens réels",()=>{
  assert.deepEqual(pour(4), ["maths","droit"]);
  assert.deepEqual(pour(5), ["allemand","maths"]);
});

test("ne devine aucune matière si classe inconnue, liens absents ou en erreur",()=>{
  assert.deepEqual(filtrerMatieresClasse({id:51,code:"TLE_D"},matieres,liens),[]);
  assert.deepEqual(filtrerMatieresClasse(classes[0],matieres,[]),[]);
  assert.deepEqual(filtrerMatieresClasse(classes[0],matieres,null),[]);
  assert.deepEqual(filtrerMatieresClasse(null,matieres,liens),[]);
  assert.deepEqual(filtrerMatieresClasse(classes[0],matieres,[{level_id:44,subject_id:8}]),[math]);
});
