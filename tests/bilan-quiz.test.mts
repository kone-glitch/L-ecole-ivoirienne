// Tests locaux : base en mémoire, copies fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const ELEVE = "00000000-0000-4000-8000-000000000001";
const sql = (nom: string) => readFileSync(new URL(`../supabase/migrations/${nom}`, import.meta.url), "utf8");

test("bilan gardé, corrigé effacé après 30 jours", async () => {
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int primary key, name text); insert into levels values (1, '3e');
    create table subjects (id int primary key, name text); insert into subjects values (1, 'Maths');
    create table level_subjects (level_id int not null, subject_id int not null, coefficient numeric not null default 1);
    create table chapters (id int primary key);
    create table profiles (id uuid primary key, role user_role not null, level_id int, full_name text, parent_id uuid);
    insert into profiles values ('${ELEVE}', 'student', 1);
    create table plans (id int primary key, tier access_tier);
    create table subscriptions (id uuid primary key default gen_random_uuid(), parent_id uuid, student_id uuid, plan_id int not null, tier access_tier, status text, starts_at timestamptz, ends_at timestamptz);
    create function current_tier(uuid) returns access_tier language sql as $$ select 'standard'::public.access_tier $$;
    create table tier_limits (tier access_tier primary key, quizzes_per_day int); insert into tier_limits values ('standard', null);
    create table quiz_questions (id uuid primary key default gen_random_uuid(), chapter_id int not null references chapters(id), question text not null, choices jsonb not null, correct_index int not null, explanation text, published boolean not null default false);
    create table quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles(id), chapter_id int not null references chapters(id), score int not null, total int not null, created_at timestamptz not null default now());
    create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz);
    create table messages (id uuid primary key default gen_random_uuid(), conversation_id uuid, created_at timestamptz not null default now());
    create table conversations (id uuid primary key default gen_random_uuid(), student_id uuid references profiles(id) on delete cascade, subject_id int, title text, created_at timestamptz not null default now());
  `);
  await db.exec(sql("20270117_quiz.sql"));
  await db.exec(sql("20270118_examens_blancs.sql"));

  // Copie faite avant la mise à jour : elle reçoit son bilan au passage.
  const ancienne = (await lire(
    `insert into quiz_attempts (student_id, quiz_title, subject_id, score, total, detail)
     values ($1, 'Ancien', 1, 1, 2, '[{"choisi": 0, "correct": 0, "notion": "Aires"}, {"choisi": null, "correct": 1, "notion": "Aires"}]') returning id`, [ELEVE]))[0].id;
  await db.exec(sql("20270121_suivi_emploi_du_temps.sql"));

  const essai = async (id: string) => (await lire("select *, score::float8 score, total::float8 total from quiz_attempts where id = $1", [id]))[0];
  const alleger = async () => (await lire("select copies_alleger() n"))[0].n;
  const vieillir = (id: string, jours: number) =>
    lire("update quiz_attempts set created_at = now() - make_interval(days => $2) where id = $1", [id, jours]);

  // 12 questions ; bonne réponse : 0. Notions : Thalès pour les paires, aucune pour la dernière.
  const questions = JSON.stringify(Array.from({ length: 12 }, (_, i) => (
    { question: `Q${i}`, choix: ["a", "b", "c"], correct: 0, explication: "E", notion: i === 11 ? "" : i % 2 ? "Aires" : "Thalès", points: 0.5 })));
  const creer = async (duree: number | null) =>
    (await lire("select quiz_enregistrer(null, 'Essai', 1, 1, $1::jsonb, $2) id", [questions, duree]))[0].id;
  // 0 à 7 justes, 8 et 9 fausses, 10 et 11 sautées.
  const reponses = async (quiz: string) =>
    JSON.stringify(Object.fromEntries((await lire("select id, position from quiz_questions where quiz_id = $1 and position <= 10", [quiz]))
      .map((q) => [q.id, q.position <= 8 ? 0 : 1])));
  const BILAN = { justes: 8, fausses: 2, sautees: 2, notions: { Thalès: 2, Aires: 1 } };

  const quiz = await creer(null);
  await lire("update quiz set published = true where id = $1", [quiz]);
  const copie = (await lire("select * from quiz_corriger($1, $2, $3::jsonb)", [ELEVE, quiz, await reponses(quiz)]))[0].attempt_id;
  assert.deepEqual((await essai(copie)).bilan, BILAN, "sauté n'est pas faux, et une question sans notion est comptée");
  assert.equal((await essai(copie)).score, 8);

  const examen = await creer(30);
  assert.equal((await lire("select examen_lancer($1, now() - interval '1 hour', now() + interval '2 days', null, null) s", [examen]))[0].s, "ok");
  const session = (await lire("select * from examen_commencer($1, $2)", [ELEVE, examen]))[0].session_id;
  assert.ok((await lire("select examen_sauver($1, $2, $3::jsonb) ok", [ELEVE, session, await reponses(examen)]))[0].ok);
  const pendant = (await lire("select * from examen_sessions where id = $1", [session]))[0];
  assert.equal(pendant.sujet.length, 12, "copie de travail intacte pendant l'épreuve");
  assert.equal(Object.keys(pendant.reponses).length, 10);
  const note = (await lire("select examen_rendre($1, $2, $3::jsonb) id", [ELEVE, session, await reponses(examen)]))[0].id;
  const rendue = await essai(note);
  assert.deepEqual(rendue.bilan, BILAN);
  assert.deepEqual([rendue.score, rendue.total, rendue.detail.length], [4, 6, 12], "note et corrigé complets");
  const apres = (await lire("select * from examen_sessions where id = $1", [session]))[0];
  assert.deepEqual([apres.sujet, apres.reponses, apres.termine, apres.attempt_id], [[], {}, true, note], "copie de travail vidée");
  // Rendre deux fois ne recalcule pas la note sur une copie vidée.
  assert.equal((await lire("select examen_rendre($1, $2, '{}'::jsonb) id", [ELEVE, session]))[0].id, note);
  assert.equal((await essai(note)).score, 4);

  // Giga examen : note sans corrigé, donc sans bilan.
  const giga = (await lire(
    "insert into quiz_attempts (student_id, quiz_title, subject_id, score, total, examen, created_at) values ($1, 'Giga', 1, 12.5, 20, true, now() - interval '90 days') returning id", [ELEVE]))[0].id;
  assert.equal((await essai(giga)).bilan, null);

  // Rien n'est effacé avant 30 jours, ni avant la fermeture de l'examen.
  await vieillir(copie, 29);
  await vieillir(note, 90);
  assert.equal(await alleger(), 0);
  assert.equal((await essai(copie)).detail.length, 12);
  assert.equal((await essai(note)).detail.length, 12, "examen pas encore fermé");
  await lire("update quiz_attempts set visible_le = now() - interval '29 days' where id = $1", [note]);
  assert.equal(await alleger(), 0, "les 30 jours partent de la fermeture");
  await lire("update quiz_attempts set visible_le = 'infinity' where id = $1", [note]);
  assert.equal(await alleger(), 0, "note pas encore envoyée");

  await vieillir(copie, 31);
  await lire("update quiz_attempts set visible_le = now() - interval '31 days' where id = $1", [note]);
  assert.equal(await alleger(), 2);
  for (const [id, score, total] of [[copie, 8, 12], [note, 4, 6]] as const) {
    const e = await essai(id);
    assert.deepEqual([e.detail, e.score, e.total, e.bilan], [null, score, total, BILAN], "note et bilan gardés");
  }
  assert.equal((await essai(ancienne)).detail.length, 2, "copie récente intacte");
  assert.equal((await essai(giga)).score, 12.5);
  assert.equal(await alleger(), 0, "déjà fait");
  assert.deepEqual((await essai(ancienne)).bilan, { justes: 1, fausses: 0, sautees: 1, notions: { Aires: 1 } }, "copie faite avant la mise à jour");
});
