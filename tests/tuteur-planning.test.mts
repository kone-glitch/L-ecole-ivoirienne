import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { demandePlanningScolaire, formulerPlanningScolaire } from "../lib/ia/planning-scolaire.ts";

test("les deux formulations observées n'appellent pas le modèle ; les questions de cours restent normales", () => {
  assert.equal(demandePlanningScolaire("ON FAIT QUOI AUJOURDUI"), "jour");
  assert.equal(demandePlanningScolaire("On fait quoi aujourd’hui ?"), "jour");
  assert.equal(demandePlanningScolaire("PROPOSE MOI L'EMPLOI DU TEMPS"), "proposer");
  assert.equal(demandePlanningScolaire("Montre-moi mon planning stp"), "emploi");
  assert.equal(demandePlanningScolaire("Prouve le théorème de Thalès"), null);
  assert.equal(demandePlanningScolaire("Propose-moi le corrigé du prochain examen"), null);
});
test("lit l'horaire d'Abidjan, sans transformer une suggestion en programme officiel", () => {
  const base = {creneaux:[],matieres:["Français","Maths"],maintenant:new Date("2026-12-18T15:00:00Z"),lectureOk:true};
  assert.match(formulerPlanningScolaire("jour",base),/ne vois pas de séance/);
  assert.match(formulerPlanningScolaire("jour",{...base,annonces:[{jour:5,heure:"18:00",matiere:"Français"}]}),/Vendredi · 18 h · Français/);
  const local = formulerPlanningScolaire("proposer",base);
  assert.equal(local.split("\n").filter(l=>l.includes("18 h")).length,4);
  assert.match(local,/rien changé/);
});

test("planning local : débit, conversation et réponse atomiques, accès serveur uniquement", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table profiles(id uuid primary key, role text, level_id int);
      create table conversations(id uuid primary key default gen_random_uuid(),student_id uuid,title text);
      create table messages(id uuid primary key default gen_random_uuid(),conversation_id uuid references conversations,role text,content text check(content<>'ECHEC'),created_at timestamptz default now());
      create table ledger(id uuid primary key,tokens integer);
      create function consume_school_courtesy_tokens(p uuid,n integer) returns text language plpgsql as $$
      begin if n>120 then return 'limit'; end if;
        insert into public.ledger values(p,n) on conflict(id) do update set tokens=public.ledger.tokens+n;
        return 'ok'; end; $$;
      create function consume_ai_question(uuid) returns text language sql as 'select ''ok''::text';
      insert into profiles values('10000000-0000-0000-0000-000000000000','student',3),('20000000-0000-0000-0000-000000000000','student',4);`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20270305_tuteur_planning_local.sql",import.meta.url),"utf8"));
    const id="10000000-0000-0000-0000-000000000000";
    const autre="20000000-0000-0000-0000-000000000000";
    const lire = (sql:string, values:unknown[]=[])=>db.query(sql,values);
    const envoyer = (eleve:string,conversation:string|null,question:string,reponse:string,tokens:number) =>
      db.query<{ statut:string; conversation:string|null }>("select * from enregistrer_planning_tuteur($1,$2,$3,$4,$5)",[eleve,conversation,question,reponse,tokens]);
    const c=(await envoyer(id,null,"Mon planning","Vendredi : Français",50)).rows[0].conversation;
    assert.ok(c);
    assert.equal((await envoyer(autre,c,"Mon planning","Avant ouverture",50)).rows[0].statut,"conversation");
    await assert.rejects(envoyer(id,c,"Quel cours ?","ECHEC",30));
    assert.equal((await envoyer(id,c,"Ma séance","Pas encore de cours",130)).rows[0].statut,"limit");
    assert.deepEqual((await lire("select tokens from ledger")).rows,[{tokens:50}]);
    assert.equal((await lire("select role from messages")).rows.length,2);
    await db.exec("set role authenticated");
    await assert.rejects(envoyer(id,c,"Mon planning","Autre réponse",20),/permission denied/);
  } finally { await db.close(); }
});
