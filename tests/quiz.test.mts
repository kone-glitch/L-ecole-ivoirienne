// Tests locaux : base en mémoire, questions fictives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { ecrireQuiz, lireQuiz, melanger, notionsARevoir } from "../lib/quiz.ts";

const TEXTE = `Combien font 2 + 3 ?
- 4
* 5
- 6
> On compte trois après 2.
# Addition

Résous $x + 1 = 0$
* -1
- 1
# Équations`;
const ELEVE = "00000000-0000-0000-0000-000000000001";
const AUTRE = "00000000-0000-0000-0000-000000000002";

test("texte du quiz : lu, réécrit à l'identique, erreurs expliquées", () => {
  const { questions, erreurs } = lireQuiz(TEXTE.replace(/\n/g, "\r\n"));
  assert.deepEqual(erreurs, []);
  assert.deepEqual(questions[0], { question: "Combien font 2 + 3 ?", choix: ["4", "5", "6"], correct: 1, explication: "On compte trois après 2.", notion: "Addition" });
  assert.equal(questions[1].choix[0], "-1");
  assert.equal(ecrireQuiz(questions), TEXTE);

  assert.match(lireQuiz("").erreurs[0], /au moins une question/);
  assert.match(lireQuiz("Q ?\n- a\n- b").erreurs[0], /Question 1 .*seule bonne réponse/);
  assert.match(lireQuiz("Q ?\n* a\n* b").erreurs[0], /seule bonne réponse/);
  assert.match(lireQuiz("Q ?\n* a").erreurs[0], /entre 2 et 6/);
  assert.match(lireQuiz("Q ?\n* a\n- A").erreurs[0], /identiques/);
  assert.match(lireQuiz("* a\n- b").erreurs[0], /texte de la question/);
});

test("le mélange garde la bonne réponse ; les notions ratées sont classées", () => {
  const [q] = lireQuiz(TEXTE).questions;
  for (let i = 0; i < 30; i++) {
    const m = melanger(q);
    assert.equal(m.choix[m.correct], "5");
    assert.deepEqual([...m.choix].sort(), ["4", "5", "6"]);
  }
  const l = (notion: string, choisi: number | null) => ({ question: "", choix: [], correct: 0, choisi, explication: null, notion });
  assert.deepEqual(notionsARevoir([l("A", 0), l("B", 1), l("C", 1), l("C", null)]), ["C", "B"]);
});

test("base : abonnement, classe, limite du jour, correction et secret des réponses", async () => {
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int primary key); insert into levels values (1), (2);
    create table subjects (id int primary key); insert into subjects values (1);
    create table chapters (id int primary key);
    create table profiles (id uuid primary key, role user_role not null, level_id int);
    insert into profiles values ('${ELEVE}', 'student', 1), ('${AUTRE}', 'student', 2);
    create table offre (tier access_tier); insert into offre values ('gratuit');
    create function current_tier(uuid) returns access_tier language sql as $$ select tier from public.offre $$;
    create table tier_limits (tier access_tier primary key, quizzes_per_day int); insert into tier_limits values ('gratuit', 0), ('standard', 2), ('premium', null);
    create table quiz_questions (id uuid primary key default gen_random_uuid(), chapter_id int not null references chapters(id), question text not null, choices jsonb not null, correct_index int not null, explanation text, published boolean not null default false);
    create table quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles(id), chapter_id int not null references chapters(id), score int not null, total int not null, created_at timestamptz not null default now());
    grant select on quiz_questions, quiz_attempts to authenticated, anon;
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270117_quiz.sql", import.meta.url), "utf8"));

  const questions = JSON.stringify(lireQuiz(TEXTE).questions);
  const enregistrer = async (id: string | null, q = questions) =>
    (await lire("select quiz_enregistrer($1,'Essai',1,1,$2::jsonb) id", [id, q]))[0].id;
  const quiz = await enregistrer(null);
  const ids = (await lire("select id from quiz_questions where quiz_id=$1 order by position", [quiz])).map((r) => r.id);
  const corriger = async (reponses: object, eleve = ELEVE) =>
    (await lire("select * from quiz_corriger($1,$2,$3::jsonb)", [eleve, quiz, JSON.stringify(reponses)]))[0];
  const vieillir = () => db.exec("update quiz_attempts set created_at = created_at - interval '6 seconds'");
  const bonnes = { [ids[0]]: 1, [ids[1]]: 0 };

  assert.equal((await corriger(bonnes)).status, "abonnement");
  await db.exec("update offre set tier = 'standard'");
  assert.equal((await corriger(bonnes)).status, "introuvable", "quiz pas encore publié");
  await db.exec("update quiz set published = true");
  assert.equal((await corriger(bonnes, AUTRE)).status, "introuvable", "autre classe");
  assert.equal((await corriger({})).status, "vide");
  assert.equal((await corriger({ [ids[0]]: "9; drop", x: 1 })).status, "vide");

  const r = await corriger({ [ids[0]]: 1 });
  assert.equal(r.status, "ok");
  const [essai] = await lire("select * from quiz_attempts where id=$1", [r.attempt_id]);
  assert.deepEqual([essai.score, essai.total, essai.quiz_title], [1, 2, "Essai"]);
  assert.equal(essai.detail[1].choisi, null);
  assert.equal((await corriger(bonnes)).attempt_id, r.attempt_id, "double clic : même résultat");
  await vieillir();
  const parfait = await corriger(bonnes);
  assert.equal((await lire("select score from quiz_attempts where id=$1", [parfait.attempt_id]))[0].score, 2);
  await vieillir();
  assert.equal((await corriger(bonnes)).status, "limite");
  await db.exec("update offre set tier = 'premium'");
  assert.equal((await corriger(bonnes)).status, "ok", "sans limite");

  // Modifier puis supprimer le quiz garde les anciens résultats.
  assert.equal(await enregistrer(quiz), quiz);
  assert.equal((await lire("select count(*)::int n from quiz_questions"))[0].n, 2);
  await assert.rejects(enregistrer(quiz, "[]"));
  await assert.rejects(enregistrer(quiz, JSON.stringify([{ question: "Q", choix: ["a", "b"], correct: 5 }])));
  await db.exec("delete from quiz");
  assert.equal((await lire("select count(*)::int n from quiz_attempts where detail is not null"))[0].n, 3);

  await db.exec("set role authenticated");
  await assert.rejects(lire("select * from quiz_questions"), /permission denied/);
  await assert.rejects(lire("select * from quiz"), /permission denied/);
  await assert.rejects(lire("select quiz_corriger($1,$1,'{}')", [ELEVE]), /permission denied/);
});

test("un quiz de leçon demande au moins 5 questions", () => {
  const une = "Combien font 2 + 2 ?\n* 4\n- 5";
  assert.deepEqual(lireQuiz(une, 5).erreurs, ["Un quiz doit avoir au moins 5 questions."]);
  assert.deepEqual(lireQuiz(Array(5).fill(une).join("\n\n"), 5).erreurs, []);
});
