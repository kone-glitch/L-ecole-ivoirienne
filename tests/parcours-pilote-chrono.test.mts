import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {PGlite} from "@electric-sql/pglite";

const ELEVE="00000000-0000-0000-0000-000000000001", PARENT="00000000-0000-0000-0000-000000000004";
const R="00000000-0000-0000-0000-000000000011", Q="00000000-0000-0000-0000-000000000021";
const id=(i:number)=>"00000000-0000-0000-0000-"+String(100+i).padStart(12,"0");
const migration=(nom:string)=>readFileSync(new URL("../supabase/migrations/"+nom,import.meta.url),"utf8");

function contenuPilote(){
  const fiche=process.env.LEI_FICHE_PILOTE;
  const quiz=process.env.LEI_QUIZ_PILOTE;
  const seances=fiche?readFileSync(fiche,"utf8").split(/(?=^## Séance [123] : )/m).slice(1):
    [1,2,3].map(i=>"Séance "+i+" : contenu fictif réservé du parcours.");
  assert.equal(seances.length,3);
  if(!quiz)return {seances,questions:Array.from({length:10},(_,i)=>({titre:"Question fictive "+(i+1),choix:["A","B","C","D"],bonne:1,correction:"Explication fictive."}))};
  const raw=readFileSync(quiz,"utf8");
  const [,ens]=raw.split("## Questions");
  const [enonces,corriges]=ens.split("## Corrigé");
  const l=enonces.split("\n").filter(s=>/^\d+\. /.test(s));
  const c=corriges.split("\n").filter(s=>/^\d+\. /.test(s));
  assert.equal(l.length,10);assert.equal(c.length,10);
  return {seances,questions:l.map((s,i)=>{
    const m=s.match(/^\d+\. (.*?) A\. (.*?) ; B\. (.*?) ; C\. (.*?) ; D\. (.*)\.$/);
    assert.ok(m,"Impossible de lire la question "+(i+1));
    return {titre:m[1],choix:m.slice(2,6),bonne:[2,1,3,0,2,1,3,0,2,1][i],correction:c[i].replace(/^\d+\. /,"")};
  })};
}
for(const nouveau of [false,true]) test(nouveau
  ? "Gratuit : remise du quiz, trois rangs progressifs, quatrième sur abonnement"
  : "leçon Standard et quiz réel : durée serveur, fermeture hors navigateur et une seule note au carnet",async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.eleve',true),'')::uuid $$;
      create type access_tier as enum('gratuit','standard','premium');
      create table profiles(id uuid primary key,level_id int,role text,tier access_tier,parent_id uuid);
      insert into profiles values('${ELEVE}',10,'student','standard','${PARENT}'),('${PARENT}',null,'parent','standard',null);
      create table levels(id integer primary key,code text); insert into levels values (10,'TLE_D');
      create table subjects(id integer primary key,slug text,name text); insert into subjects values (1,'maths','Mathématiques');
      create table level_subjects(level_id int,subject_id int); insert into level_subjects values(10,1);
      create table ordre_lecons(level_id int,subject_id int,lecon_no int,position int); insert into ordre_lecons values(10,1,3,1);
      create table tier_limits(tier access_tier,quizzes_per_day int); insert into tier_limits values ('standard',20);
      create table resources(id uuid primary key,title text,type text,level_id int,subject_id int,lecon_no int,
        access_tier access_tier,published boolean,publier_le timestamptz,body text);
      insert into resources values('${R}','Limites et continuité','cours',10,1,3,'standard',true,null,'Résumé uniquement, sans texte des séances.');
      create table quiz(id uuid primary key,title text,level_id int,subject_id int,lecon_no int,offre access_tier,
        published bool,giga bool,duree_minutes int,ouvre_le timestamptz,ferme_le timestamptz);
      create table quiz_questions(id uuid primary key,quiz_id uuid,question text,choices jsonb,correct_index int,
        explanation text,notion text,exercice text,points numeric,position int,published bool);
      create table quiz_attempts(id uuid primary key default gen_random_uuid(),student_id uuid,quiz_id uuid,
        quiz_title text,subject_id int,score numeric,total numeric,detail jsonb,created_at timestamptz,
        duree_secondes int,examen boolean default false,visible_le timestamptz);
      create function public.current_tier(uuid) returns access_tier language sql as 'select tier from public.profiles where id=$1';
      create function public.examen_autorise(uuid,int,access_tier) returns boolean language sql as 'select public.current_tier($1)=$3';
      create function public.bibliotheque_decouverte_pour(p_student uuid,p_ressource uuid) returns table(id uuid,titre text,matiere text,body text) language sql
        as 'select null::uuid,null::text,null::text,null::text where false';
      create function public.bibliotheque_decouverte_classe(p_classe integer) returns table(id uuid,titre text,matiere text,body text) language sql
        as 'select null::uuid,null::text,null::text,null::text where false';
    `);
    await db.exec(migration("20270315_quiz_premieres_lecons.sql"));
    await db.exec(migration("20270317_parcours_seances.sql"));
    await db.exec(migration("20270318_carnet_parcours_lecons.sql"));
    if(nouveau) await db.exec(migration("20270319_parcours_standard_decouverte.sql"));
    await db.query("insert into quiz(id,title,level_id,subject_id,lecon_no,offre,published,giga,chrono_secondes) values($1,'Quiz final',10,1,3,'standard',true,false,600)",[Q]);
    const lot=contenuPilote();
    await db.query("insert into parcours_lecons values($1,$2,clock_timestamp(),$3,$4,$5)",[R,Q,...lot.seances]);
    for(const [i,x] of lot.questions.entries()){
      await db.query("insert into quiz_questions(id,quiz_id,question,choices,correct_index,explanation,points,position,published) values($1,$2,$3,$4,$5,$6,2,$7,true)",[id(i+1),Q,x.titre,JSON.stringify(x.choix),x.bonne,x.correction,i+1]);
    }
    if(nouveau){
      await db.query("update profiles set tier='gratuit' where id=$1",[ELEVE]);
      await db.query("select set_config('app.eleve',$1,false)",[ELEVE]);
      const l=async()=>(await db.query<{id:string;body:null}>("select id,body from bibliotheque_decouverte_pour($1,null)",[ELEVE])).rows;
      assert.deepEqual(await l(),[{id:R,body:null}]);
      await db.query("update ordre_lecons set position=4");
      assert.equal((await l()).length,1); // Ne raccourcit pas l'ordre quand 1 à 3 manquent.
      await db.query("update ordre_lecons set position=5");
      assert.equal((await l()).length,0);
      assert.equal((await db.query<{x:any}>("select quiz_chrono($1,$2,'commencer') x",[ELEVE,Q])).rows[0].x.statut,"indisponible");
      await db.query("update ordre_lecons set position=4");
      await db.query("update resources set access_tier='premium'");
      await db.query("update quiz set offre='premium'");
      assert.equal((await l()).length,0);
      await db.query("update resources set access_tier='standard'");
      await db.query("update quiz set offre='standard'");
      await db.query("update resources set published=false");
      assert.equal((await l()).length,0);
      await db.query("update resources set published=true");
      assert.equal((await db.query<{quiz_d:unknown}>("select quiz_chrono_de_cours($1) quiz_d",[R])).rows[0].quiz_d,null);
    }
    const clic=async(a:string,i:number|null=null)=>(await db.query<{x:any}>("select parcours_lecon_agir($1,$2,$3,$4) x",[ELEVE,R,a,i])).rows[0].x;
    const chrono=async(a:string,question:string|null=null,reponse:number|null=null)=>(await db.query<{x:any}>(
      "select quiz_chrono($1,$2,$3,$4,$5) x",[ELEVE,Q,a,question,reponse===null?null:JSON.stringify(reponse)])).rows[0].x;
    const avance = async(i:number) => db.query("update parcours_lecons_progression set ouverture_"+i+"=clock_timestamp()-interval '20 minutes' where ressource_id=$1 and eleve_id=$2",[R,ELEVE]);
    assert.equal((await clic("ouvrir",2)).statut,"bloque");
    assert.equal((await chrono("commencer")).statut,"indisponible");
    assert.equal((await clic("ouvrir",1)).texte,lot.seances[0]);
    await avance(1);
    assert.equal((await clic("ouvrir",2)).texte,lot.seances[1]);
    await avance(2);
    assert.equal((await clic("ouvrir",3)).texte,lot.seances[2]);
    assert.equal((await chrono("commencer")).statut,"indisponible");
    const fini=await clic("finir");assert.equal(fini.quiz,Q);assert.equal(fini.devoir,null);
    if(nouveau) {
      assert.equal((await db.query<{quiz_d:string}>("select quiz_chrono_de_cours($1) quiz_d",[R])).rows[0].quiz_d,Q);
      await db.query("update ordre_lecons set position=5");
      assert.equal((await chrono("commencer")).statut,"indisponible");
      assert.equal((await db.query<{quiz_d:unknown}>("select quiz_chrono_de_cours($1) quiz_d",[R])).rows[0].quiz_d,null);
      await db.query("update ordre_lecons set position=4");
    }
    const t=await chrono("commencer");
    assert.equal(t.statut,"cours");assert.equal(t.questions.length,10);
    assert.ok(t.questions.every((x:any)=>x.correct===undefined&&x.explication===undefined));
    assert.equal((await chrono("commencer")).echeance,t.echeance);
    assert.equal((await db.query<{ok:boolean}>("select echeance-debut=interval '10 minutes' ok from quiz_chrono_sessions")).rows[0].ok,true);
    for(const i of [0,1,2,3,4,5,6]) assert.equal((await chrono("sauver",id(i+1),lot.questions[i].bonne)).statut,"sauve");
    await db.query("update quiz_chrono_sessions set debut=clock_timestamp()-interval '601 seconds',echeance=clock_timestamp()-interval '1 second'");
    assert.equal((await db.query<{n:number}>("select quiz_chrono_cloturer() n")).rows[0].n,1);
    assert.equal((await db.query<{n:number}>("select quiz_chrono_cloturer() n")).rows[0].n,0);
    const termine=await chrono("lire");
    const tardif=await chrono("sauver",id(8),lot.questions[7].bonne);
    assert.equal(termine.statut,"termine");assert.equal(termine.resultat,tardif.resultat);
    const note=(await db.query<{score:string,total:string,detail:any[]}>("select score,total,detail from quiz_attempts")).rows[0];
    assert.equal(Number(note.score),nouveau?14:7);assert.equal(Number(note.total),nouveau?20:10);
    assert.equal(note.detail[0].explication,lot.questions[0].correction);
    for(const u of [ELEVE,PARENT]){
      await db.query("select set_config('app.eleve',$1,false)",[u]);
      const carnet=(await db.query<{points:string,maximum:string}>("select * from carnet_parcours_notes($1)",[ELEVE])).rows;
      assert.equal(carnet.length,1);assert.equal(20*Number(carnet[0].points)/Number(carnet[0].maximum),14);
    }
    if(nouveau){
      await db.exec(migration("20270320_decouverte_trois_lecons_progressives.sql"));
      await db.query("select set_config('app.eleve',$1,false)",[ELEVE]);
      await db.exec("update ordre_lecons set position=1");
      const fiches=[R,...[2,3,4].map(i=>id(200+i))];
      const quizzes=[Q,...[2,3,4].map(i=>id(300+i))];
      for(const n of [2,3,4]){
        const r=fiches[n-1], q=quizzes[n-1], code=10+n;
        await db.query("insert into ordre_lecons values(10,1,$1,$2)",[code,n]);
        await db.query("insert into resources values($1,'Cours','cours',10,1,$2,'standard',true,null,'Cours')",[r,code]);
        await db.query("insert into quiz(id,title,level_id,subject_id,lecon_no,offre,published,giga,chrono_secondes) values($1,'Quiz',10,1,$2,'standard',true,false,600)",[q,code]);
        await db.query("insert into parcours_lecons values($1,$2,clock_timestamp(),repeat('Séance 1 ',5),repeat('Séance 2 ',5),repeat('Séance 3 ',5))",[r,q]);
        for(let i=1;i<=10;i++)await db.query("insert into quiz_questions(id,quiz_id,question,choices,correct_index,explanation,points,position,published) values($1,$2,'Question',$4,0,'Corrigé',2,$3,true)",[id(400+10*n+i),q,i,JSON.stringify(["A","B"])]);
        await db.query("insert into parcours_lecons_progression(ressource_id,eleve_id,fin_3) values($1,$2,now())",[r,ELEVE]);
      }
      const visibles=async()=> (await db.query<{id:string}>("select id from bibliotheque_decouverte_pour($1,null)",[ELEVE])).rows.map(v=>v.id);
      const ouvrir=async(n:number)=> (await db.query<{x:any}>("select parcours_lecon_agir($1,$2,'lire',null) x",[ELEVE,fiches[n-1]])).rows[0].x.statut;
      const quizAutorise=async(n:number)=> (await db.query<{ok:boolean}>("select quiz_chrono_autorise($1,$2) ok",[ELEVE,quizzes[n-1]])).rows[0].ok;
      assert.deepEqual(await visibles(),fiches.slice(0,2)); // La première remise existait déjà.
      assert.equal(await ouvrir(3),"indisponible");
      assert.equal(await quizAutorise(3),false);
      const soumettre=async(n:number)=>{
        const q=quizzes[n-1];
        const entree=(await db.query<{x:any}>("select quiz_chrono($1,$2,'commencer') x",[ELEVE,q])).rows[0].x;
        assert.equal(entree.statut,"cours");
        await db.query("update quiz_chrono_sessions set debut=now()-interval '601 seconds',echeance=now()-interval '1 second' where quiz_id=$1",[q]);
        await db.query("select quiz_chrono_cloturer()");
        const score=(await db.query<{score:string}>("select score from quiz_attempts where quiz_id=$1",[q])).rows[0].score;
        assert.equal(Number(score),0);
      };
      await soumettre(2);
      assert.deepEqual(await visibles(),fiches.slice(0,3));
      assert.equal(await ouvrir(3),"ok");
      await soumettre(3);
      assert.equal(await ouvrir(4),"indisponible");
      assert.equal(await quizAutorise(4),false);
      assert.deepEqual(await visibles(),fiches.slice(0,3));
      await db.query("update profiles set tier='standard' where id=$1",[ELEVE]);
      assert.equal(await ouvrir(4),"ok");
      assert.equal(await quizAutorise(4),true);
    }
    const premiumFichier=process.env.LEI_PREMIUM_PILOTE;
    if(premiumFichier && !nouveau) {
      const premium=JSON.parse(readFileSync(premiumFichier,"utf8"));
      const r2="00000000-0000-0000-0000-000000000012", q2="00000000-0000-0000-0000-000000000022";
      assert.equal(premium.seances.length,3); assert.equal(premium.quiz.length,10);
      assert.equal(premium.devoir.reduce((sum:number,x:any)=>sum+x.points,0),20);
      await db.query("insert into resources values($1,'Limites et continuité','cours',10,1,3,'premium',true,null,'Aperçu')",[r2]);
      await db.query("insert into quiz(id,title,level_id,subject_id,lecon_no,offre,published,giga,chrono_secondes) values($1,'Quiz Premium',10,1,3,'premium',true,false,600)",[q2]);
      await db.query("insert into parcours_lecons values($1,$2,clock_timestamp()-interval '48 hours',$3,$4,$5)",[r2,q2,...premium.seances]);
      await db.query("insert into parcours_lecons_devoirs(ressource_id,questions,corrige_integral) values($1,$2,$3)",[r2,JSON.stringify(premium.devoir),premium.corrigeIntegral]);
      for(const [i,x] of premium.quiz.entries())await db.query("insert into quiz_questions(id,quiz_id,question,choices,correct_index,explanation,points,position,published) values($1,$2,$3,$4,$5,$6,2,$7,true)",
          [id(i+21),q2,x.titre,JSON.stringify(x.choix),x.bonne,x.correction,i+1]);
      const devoir=async(action:string,reponses:unknown=null)=>(await db.query<{x:any}>("select parcours_lecon_agir($1,$2,$3,null,$4) x",
        [ELEVE,r2,action,reponses?JSON.stringify(reponses):null])).rows[0].x;
      assert.equal((await devoir("lire")).statut,"indisponible");
      await db.query("update profiles set tier='premium' where id=$1",[ELEVE]);
      await db.query("update parcours_lecons set publication_effective=clock_timestamp()-interval '47 hours' where ressource_id=$1",[r2]);
      assert.equal((await devoir("lire")).devoir,null);
      await db.query("update parcours_lecons set publication_effective=clock_timestamp()-interval '48 hours' where ressource_id=$1",[r2]);
      const enonce=await devoir("lire");
      assert.equal(enonce.devoir.questions.length,20);
      assert.equal(enonce.devoir.resultat,null);
      assert.equal(enonce.devoir.questions[0].bonne,undefined);
      const choix=Object.fromEntries(premium.devoir.map((x:any,i:number)=>["q"+(i+1),x.bonne]));
      const rendu=await devoir("rendre",choix);
      assert.equal(rendu.devoir.resultat.note,20);
      assert.equal(rendu.devoir.resultat.details.length,20);
      assert.equal(rendu.devoir.resultat.corrige,premium.corrigeIntegral);
      assert.equal((await devoir("rendre",{})).devoir.resultat.note,20);
      const carnet=(await db.query<{type:string,points:string}>("select type,points from carnet_parcours_notes($1) order by type",[ELEVE])).rows;
      assert.deepEqual(carnet.map(n=>[n.type,Number(n.points)]),[["devoir",20],["quiz",7]]);
    }
  }finally{await db.close();}
});
