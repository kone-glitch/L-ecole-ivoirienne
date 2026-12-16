// Tests locaux : base en mémoire, sujet fictif.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
// @ts-ignore extension requise par Node
import { chrono, dateLisible, dureeLisible, etatExamen, lotsAdresses } from "../lib/examens.ts";
// @ts-ignore extension requise par Node
import { ecrireQuiz, lireQuiz } from "../lib/quiz.ts";
// @ts-ignore extension requise par Node
import { classer, fichierExcel, nomCourt, premiers, rangLisible } from "../lib/classement.ts";

const ELEVE = "00000000-0000-0000-0000-000000000001";
const AUTRE = "00000000-0000-0000-0000-000000000002";
const sql = (nom: string) => readFileSync(new URL(`../supabase/migrations/${nom}`, import.meta.url), "utf8");

test("affichage du temps", () => {
  assert.equal(chrono(3661), "1:01:01");
  assert.equal(chrono(59.2), "1:00");
  assert.equal(chrono(-3), "0:00");
  assert.equal(dureeLisible(45), "45 min");
  assert.equal(dureeLisible(120), "2 h");
  assert.equal(dureeLisible(90), "1 h 30");
});

test("examen : départ, reprise, sauvegarde, fin du temps et droits", async () => {
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int primary key, name text); insert into levels values (1, '3e'), (2, 'Tle D');
    create table subjects (id int primary key, name text); insert into subjects values (1, 'Maths');
    create table chapters (id int primary key);
    create table profiles (id uuid primary key, role user_role not null, level_id int, full_name text, parent_id uuid);
    create table plans (id int primary key, tier access_tier); insert into plans values (4, 'premium');
    create table subscriptions (id uuid primary key default gen_random_uuid(), parent_id uuid, student_id uuid, plan_id int not null, tier access_tier, status text, starts_at timestamptz, ends_at timestamptz);
    insert into profiles values ('${ELEVE}', 'student', 1), ('${AUTRE}', 'student', 2);
    create table offre (tier access_tier); insert into offre values ('gratuit');
    create function current_tier(uuid) returns access_tier language sql as $$ select tier from public.offre $$;
    create table tier_limits (tier access_tier primary key, quizzes_per_day int); insert into tier_limits values ('gratuit', 0), ('standard', 3), ('premium', null);
    create table quiz_questions (id uuid primary key default gen_random_uuid(), chapter_id int not null references chapters(id), question text not null, choices jsonb not null, correct_index int not null, explanation text, published boolean not null default false);
    create table quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles(id), chapter_id int not null references chapters(id), score int not null, total int not null, created_at timestamptz not null default now());
  `);
  await db.exec(`create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz); insert into subjects values (2, 'Allemand');`);
  await db.exec(sql("20270117_quiz.sql"));
  await db.exec(sql("20270118_examens_blancs.sql"));

  await db.exec(`
    alter table quiz_attempts enable row level security;
    create policy quiz_select on quiz_attempts for select using (student_id::text = current_setting('test.moi', true));
    grant usage on schema public to authenticated, anon;`);

  // 10 questions à 2 points ; la bonne réponse est toujours n.
  const sujet = (n: number, combien = 10) => JSON.stringify(Array.from({ length: combien }, (_, i) => (
    { question: `Q${i}`, choix: ["a", "b", "c"], correct: n, explication: "E", notion: "N", points: i === 0 ? 1.5 : 2, exercice: "Exercice 1\nÉnoncé" })));
  const enregistrer = async (id: string | null, duree: number | null, n = 0, combien = 10, giga = false) =>
    (await lire("select quiz_enregistrer($1,'Essai',1,1,$2::jsonb,$3,$4,$5) id", [id, sujet(n, combien), duree, giga, giga ? "Exercice 1 : résous cette équation." : null]))[0].id;
  const lancer = async (id: string, ouvre: string | null, ferme: string | null, lien: string | null = null) =>
    (await lire("select examen_lancer($1, now() + $2::interval, now() + $3::interval, ' Courage ! ', $4) s", [id, ouvre, ferme, lien]))[0].s;
  const arreter = (id: string) => lire("update quiz set published = false where id=$1", [id]);
  const examen = await enregistrer(null, 30);
  await assert.rejects(enregistrer(null, 2));
  await assert.rejects(enregistrer(null, 30, 0, 0), /Nombre de questions/);
  // L'ancien appel, sans durée, fonctionne encore.
  const quiz = (await lire("select quiz_enregistrer(p_id => null, p_title => 'Simple', p_level => 1, p_subject => 1, p_questions => $1::jsonb) id", [sujet(0, 2)]))[0].id;
  await lire("update quiz set published = true where id=$1", [quiz]);

  const commencer = async (q = examen, e = ELEVE) => (await lire("select * from examen_commencer($1,$2)", [e, q]))[0];
  const session = async (id: string) => (await lire("select * from examen_sessions where id=$1", [id]))[0];
  const essai = async (id: string) => (await lire("select *, score::float8 score, total::float8 total from quiz_attempts where id=$1", [id]))[0];
  const sauver = async (s: string, r: object, e = ELEVE) =>
    (await lire("select examen_sauver($1,$2,$3::jsonb) ok", [e, s, JSON.stringify(r)]))[0].ok;
  const rendre = async (s: string, r: object, e = ELEVE) =>
    (await lire("select examen_rendre($1,$2,$3::jsonb) id", [e, s, JSON.stringify(r)]))[0].id;
  // Fait passer le temps d'une épreuve, sans toucher à son ouverture.
  const reculer = (s: string, minutes: number) =>
    lire("update examen_sessions set started_at = started_at - make_interval(secs => $2), ends_at = ends_at - make_interval(secs => $2) where id=$1", [s, minutes * 60]);

  // Verrou : rien n'est accessible avant le lancement, ni avant l'ouverture.
  await db.exec("update offre set tier = 'standard'");
  assert.equal((await commencer()).status, "introuvable", "examen non lancé");
  await assert.rejects(lire("update quiz set published = true where id=$1", [examen]), /quiz_examen_lance/);
  assert.equal(await lancer(quiz, null, null), "introuvable", "un quiz simple ne se lance pas");
  assert.equal(await lancer(examen, "1 hour", "80 minutes"), "dates", "moins que la durée");
  assert.equal(await lancer(examen, "-3 hours", "-1 hour"), "dates", "déjà passé");
  const court = await enregistrer(null, 30, 0, 9);
  assert.equal(await lancer(court, null, null), "court");
  assert.equal(await lancer(examen, "1 hour", null), "ok");
  assert.equal(await lancer(examen, "1 hour", null), "deja");
  await assert.rejects(enregistrer(examen, 60), /Examen lancé/);
  const lance = (await lire("select * from quiz where id=$1", [examen]))[0];
  assert.equal((+lance.ferme_le - +lance.ouvre_le) / 60000, 30, "fermeture par défaut : ouverture + durée");
  assert.equal(lance.communique, "Courage !");
  assert.equal((await commencer()).status, "ferme", "avant l'ouverture");

  await arreter(examen);
  assert.equal(await lancer(examen, "-1 hour", "2 hours"), "ok");
  assert.equal((await commencer(quiz)).status, "introuvable", "un quiz simple n'est pas un examen");
  assert.equal((await commencer(examen, AUTRE)).status, "introuvable", "autre classe");
  await db.exec("update offre set tier = 'gratuit'");
  assert.equal((await commencer()).status, "abonnement");
  // Abonné à une seule matière : les examens de cette matière, tant que l'abonnement est actif.
  const special = (matiere: number, fin: string) =>
    lire("insert into special_abonnements values ($1,'scolaire',$2,now() - interval '2 days',now() + $3::interval,null)", [ELEVE, matiere, fin]);
  const peut = async () => (await lire("select examen_autorise($1, 1) ok", [ELEVE]))[0].ok;
  await special(2, "1 day");
  await special(1, "-1 day");
  assert.equal(await peut(), false, "autre matière, ou abonnement fini");
  await special(1, "1 day");
  assert.equal(await peut(), true);
  await db.exec("update special_abonnements set annule_le = now()");
  assert.equal(await peut(), false);
  await db.exec("update offre set tier = 'standard'");

  // Départ, puis reprise sans remettre le chronomètre à zéro.
  const s1 = (await commencer()).session_id;
  const depart = await session(s1);
  assert.equal(Math.round((+depart.ends_at - +depart.started_at) / 60000), 30);
  const ids = depart.sujet.map((q: any) => q.id);
  await reculer(s1, 10);
  assert.equal((await commencer()).session_id, s1);
  assert.equal(await sauver(s1, { [ids[0]]: 0 }), true);
  assert.equal(await sauver(s1, { [ids[0]]: 1 }, AUTRE), false, "copie d'un autre élève");
  assert.equal(await rendre(s1, {}, AUTRE), null);

  // Barème : 1,5 + 2 points. Une seule copie par lancement.
  const r1 = await rendre(s1, { [ids[0]]: 0, [ids[1]]: 0, [ids[2]]: 1 });
  const note1 = await essai(r1);
  assert.deepEqual([note1.score, note1.total, note1.examen], [3.5, 19.5, true]);
  assert.equal(note1.detail[0].exercice, "Exercice 1\nÉnoncé");
  assert.ok(note1.duree_secondes >= 600 && note1.duree_secondes < 660);
  assert.equal(await rendre(s1, {}), r1, "copie rendue deux fois : même note");
  assert.equal(await sauver(s1, {}), false, "copie fermée");
  assert.equal((await commencer()).status, "rendue");

  // La note et la correction restent cachées à l'élève jusqu'à la fermeture.
  const vues = async () => {
    await db.exec(`set role authenticated; set test.moi = '${ELEVE}'`);
    const n = (await lire("select id from quiz_attempts")).length;
    await db.exec("reset role");
    return n;
  };
  assert.equal(await vues(), 0);
  // Prolongation avec la même ouverture : pas de deuxième copie, note encore cachée.
  const ouvre = (await lire("select ouvre_le from quiz where id=$1", [examen]))[0].ouvre_le;
  await arreter(examen);
  assert.equal((await lire("select examen_lancer($1,$2,now() + interval '5 hours','',null) s", [examen, ouvre]))[0].s, "ok");
  assert.equal((await commencer()).status, "rendue");
  assert.ok(+(await essai(r1)).visible_le > Date.now() + 4 * 3600_000);
  await lire("update quiz_attempts set visible_le = now() - interval '1 minute' where id=$1", [r1]);
  assert.equal(await vues(), 1);

  // Nouveau lancement : nouvelle copie. Le temps s'arrête à la fermeture.
  await lire("update examen_sessions set started_at = started_at - interval '1 day'");
  await arreter(examen);
  assert.equal(await lancer(examen, "-25 minutes", "10 minutes"), "ok");
  const s2 = (await commencer()).session_id;
  const copie2 = await session(s2);
  assert.ok((+copie2.ends_at - +copie2.started_at) / 60000 <= 10, "fermeture avant la fin de la durée");
  assert.equal(await sauver(s2, { [ids[0]]: 0 }), true);
  await lire("update examen_sessions set ends_at = now() - interval '16 seconds' where id=$1", [s2]);
  assert.equal(await sauver(s2, { [ids[0]]: 0, [ids[1]]: 0 }), false);
  assert.equal((await essai(await rendre(s2, { [ids[0]]: 0, [ids[1]]: 0 }))).score, 1.5, "réponses tardives ignorées");

  // Épreuve abandonnée : corrigée toute seule.
  const autre = await enregistrer(null, 30);
  await lancer(autre, null, null);
  const s3 = (await commencer(autre)).session_id;
  await lire("select examen_cloturer($1)", [ELEVE]);
  assert.equal((await session(s3)).termine, false, "une épreuve en cours n'est pas fermée");
  await reculer(s3, 40);
  await lire("select examen_cloturer($1)", [ELEVE]);
  const abandon = await session(s3);
  assert.equal(abandon.termine, true);
  assert.equal((await essai(abandon.attempt_id)).score, 0);

  // Giga examen : sujet écrit sur le site, copie sur WhatsApp, notes saisies par l'administration.
  await assert.rejects(lire("select quiz_enregistrer(null,'G',1,1,'[]',180,true,'court')"), /Sujet manquant/);
  const giga = await enregistrer(null, 180, 0, 0, true);
  assert.equal(await lancer(giga, null, null), "lien");
  assert.equal(await lancer(giga, null, null, "https://exemple.test/AbCdEfGhIjKlMn"), "lien");
  assert.equal(await lancer(giga, null, null, "https://chat.whatsapp.com/AbCdEfGhIjKlMn"), "ok");
  assert.equal((await commencer(giga)).status, "introuvable", "aucune question à composer sur le site");
  await lire("update quiz set lien_groupe = 'https://wa.me/2250700000000' where id=$1", [giga]);
  await assert.rejects(lire("update quiz set lien_groupe = 'https://exemple.test/abcdefghijkl' where id=$1", [giga]));
  const noter = async (n: object) => (await lire("select examen_notes_giga($1,$2::jsonb) ok", [giga, JSON.stringify(n)]))[0].ok;
  const notes = () => lire("select student_id, score::float8 score, visible_le from quiz_attempts where quiz_id=$1", [giga]);
  const publier = async (id: string, oui: boolean) => (await lire("select examen_classement($1,$2) ok", [id, oui]))[0].ok;
  const avant = await vues();
  assert.equal(await noter({ [ELEVE]: "13.5", [AUTRE]: "20" }), true);
  assert.deepEqual((await notes()).map((n: any) => [n.student_id, n.score]), [[ELEVE, 13.5]], "élève d'une autre classe ignoré");
  await noter({ [ELEVE]: "14" });
  assert.deepEqual((await notes()).map((n: any) => n.score), [14], "note corrigée, pas doublée");
  await assert.rejects(noter({ [ELEVE]: "21" }), /Note invalide/);
  assert.equal(await vues(), avant, "note cachée avant la publication");
  assert.equal(await publier(giga, true), false, "pas de classement avant la fermeture");
  await lire("update quiz set ferme_le = now() where id=$1", [giga]);
  assert.equal(await vues(), avant, "toujours cachée après la fermeture");
  assert.equal(await publier(giga, true), true);
  assert.equal(await vues(), avant + 1);
  await publier(giga, false);
  assert.equal(await vues(), avant);
  await noter({ [ELEVE]: "" });
  assert.equal((await notes()).length, 0, "case vide : note retirée");

  // Moyennes : premier essai du quiz, dernière copie de l'examen, notes cachées ignorées.
  await db.exec(`delete from examen_sessions; delete from quiz_attempts; update classement_reglages set periode_debut = now() - interval '1 day';`);
  const copie = (q: string, score: number, total: number, ex: boolean, quand: string, visible: string | null = null) =>
    lire(`insert into quiz_attempts (student_id, quiz_id, quiz_title, subject_id, score, total, examen, created_at, visible_le)
      values ($1,$2,'E',1,$3,$4,$5,now() + $6::interval,$7::timestamptz)`, [ELEVE, q, score, total, ex, quand, visible]);
  const moyennes = async (niveau: number | null = null, q: string | null = null) =>
    (await lire("select classement_notes($1,$2) n", [niveau, q]))[0].n;
  await copie(quiz, 1, 2, false, "-3 hours");
  await copie(quiz, 2, 2, false, "-2 hours");
  await copie(examen, 5, 20, true, "-2 hours");
  await copie(examen, 16, 20, true, "-1 hour");
  await copie(giga, 20, 20, true, "1 second", "infinity");
  const attendu = { eleveId: ELEVE, matiere: "Maths", quiz: 10, nbQuiz: 1, examen: 16, nbExamens: 1 };
  assert.deepEqual(await moyennes(), [attendu]);
  assert.deepEqual(await moyennes(2), [], "autre classe");
  assert.equal((await moyennes(1, giga))[0].examen, 20, "l'administration voit l'examen choisi");

  // Quiz : l'inscrit à une seule matière fait ceux de cette matière.
  const corriger = async () => (await lire("select * from quiz_corriger($1,$2,(select jsonb_object_agg(id, 0) from quiz_questions where quiz_id = $2))", [ELEVE, quiz]))[0].status;
  await db.exec("update offre set tier = 'gratuit'; delete from special_abonnements");
  assert.equal(await corriger(), "abonnement");
  await special(2, "1 day");
  assert.equal(await corriger(), "abonnement", "autre matière");
  await special(1, "1 day");
  // Limite : trois quiz par jour, examens non comptés.
  await db.exec("update quiz_attempts set created_at = now() - interval '2 days' where not examen; update quiz_attempts set created_at = now() where examen");
  for (const attendu of ["ok", "ok", "ok", "limite"]) {
    assert.equal(await corriger(), attendu);
    await db.exec("update quiz_attempts set created_at = greatest(date_trunc('day', now() at time zone 'UTC') at time zone 'UTC', now() - interval '6 seconds') where not examen and created_at > now() - interval '5 seconds'");
  }
  assert.equal((await lire("select status from quiz_corriger($1,$2,'{}')", [ELEVE, examen]))[0].status, "introuvable", "un examen ne passe pas par les quiz");

  // Liste de classe automatique.
  await db.exec("update offre set tier = 'gratuit'");
  const liste = (await lire("select classe_liste(1) l"))[0].l;
  assert.deepEqual(liste.map((e: any) => [e.id, e.classe, e.offre, e.actives, e.matieres]), [[ELEVE, "3e", "gratuit", [1, 2], ["Allemand", "Maths"]]]);
  assert.equal((await lire("select classe_liste() l"))[0].l.length, 2);

  // Fin de période : récompense seulement si la règle est active, une seule fois, à la suite d'un abonnement en cours.
  const debut = async () => (await lire("select periode_debut::text d from classement_reglages"))[0].d;
  const cloturer = async (d: string, gagnants: string[]) => (await lire("select classement_cloturer($1,$2::uuid[]) s", [d, gagnants]))[0].s;
  const cadeaux = () => lire("select *, extract(epoch from ends_at - starts_at) / 86400 jours from subscriptions where plan_id = 4 order by starts_at");
  await db.exec("update classement_reglages set recompense_active = true");
  const d1 = await debut();
  await lire("insert into subscriptions values (gen_random_uuid(), $1, null, 1, 'premium', 'active', now() - interval '1 day', now() + interval '5 days')", [ELEVE]);
  assert.equal(await cloturer(d1, [ELEVE]), "ok");
  assert.equal(await cloturer(d1, [ELEVE]), "deja", "double clic");
  const [cadeau, ...reste] = await cadeaux();
  assert.equal(reste.length, 0);
  assert.deepEqual([cadeau.parent_id, cadeau.student_id, cadeau.tier, Number(cadeau.jours)], [ELEVE, ELEVE, "premium", 14]);
  assert.ok(+cadeau.starts_at > Date.now() + 4.9 * 86400_000, "commence après l'abonnement payé");
  assert.deepEqual(await moyennes(), [], "nouvelle période");
  await db.exec("update classement_reglages set recompense_active = false");
  assert.equal(await cloturer(await debut(), [ELEVE]), "inactive");
  await db.exec("update classement_reglages set recompense_active = true");
  assert.equal(await cloturer(await debut(), []), "ok", "la récompense reste facultative");
  assert.equal((await cadeaux()).length, 1, "aucun autre cadeau");
  await assert.rejects(db.exec("update classement_reglages set coef_quiz = 0, coef_examen = 0"));

  for (const role of ["authenticated", "anon"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(lire("select * from examen_sessions"), /permission denied/);
    await assert.rejects(lire("select lien_groupe from quiz"), /permission denied/);
    await assert.rejects(lire("select examen_commencer($1,$2)", [ELEVE, examen]), /permission denied/);
    await assert.rejects(lire("select examen_lancer($1,null,null,'','')", [examen]), /permission denied/);
    await assert.rejects(lire("select examen_rendre($1,$2,'{}')", [ELEVE, s3]), /permission denied/);
    await assert.rejects(lire("select sujet from quiz"), /permission denied/);
    await assert.rejects(lire("select examen_notes_giga($1,'{}')", [giga]), /permission denied/);
    await assert.rejects(lire("select examen_classement($1,true)", [giga]), /permission denied/);
    await assert.rejects(lire("select examen_autorise($1,1)", [ELEVE]), /permission denied/);
    for (const interdit of ["select * from classement_reglages", "select * from classement_recompenses", "select classe_liste()", "select classement_notes()", "select classement_cloturer(now(), '{}')"])
      await assert.rejects(lire(interdit), /permission denied/);
    await db.exec("reset role");
  }
});

test("sujet d'examen : exercices, énoncé commun et barème, relus à l'identique", () => {
  // Les vrais sujets ne sont pas dans le dépôt, qui est public : celui-ci est inventé pour le test.
  const texte = `= Exercice 1 : La cour
Une cour carrée mesure 20 m de côté.

Quel est son périmètre ?
* 80 m
- 40 m
> 4 × 20 = 80 m.
# Périmètres
+ 1,5

Quelle est son aire ?
- 80 m²
* 400 m²
+ 2

= Exercice 2 : Calcul

Combien vaut $2^3$ ?
* 8
- 6`;
  const { questions, erreurs } = lireQuiz(texte);
  assert.deepEqual(erreurs, []);
  assert.deepEqual(questions.map((q) => q.points), [1.5, 2, undefined]);
  assert.equal(questions[0].exercice, "Exercice 1 : La cour\nUne cour carrée mesure 20 m de côté.");
  assert.equal(questions[1].exercice, questions[0].exercice);
  assert.equal(questions[2].exercice, "Exercice 2 : Calcul");
  assert.equal(ecrireQuiz(questions), texte);
  assert.match(lireQuiz("= Vide\n\n= Autre\n\nQ ?\n* a\n- b").erreurs[0], /Vide .*aucune question/);
  assert.match(lireQuiz("Q ?\n* a\n- b\n+ 0").erreurs[0], /points/);
});

test("dates d'un examen et lots d'adresses", () => {
  const [o, f] = ["2026-12-17T09:00:00Z", "2026-12-17T11:00:00Z"];
  assert.equal(etatExamen(o, f, Date.parse(o) - 1), "avenir");
  assert.equal(etatExamen(o, f, Date.parse(o)), "ouvert");
  assert.equal(etatExamen(o, f, Date.parse(f)), "ferme");
  assert.equal(etatExamen(null, null), "ferme");
  assert.equal(dateLisible(o), "jeudi 17 décembre à 09:00");
  const adresses = Array.from({ length: 100 }, (_, i) => `famille${i}@exemple.test`);
  const lots = lotsAdresses(adresses);
  assert.deepEqual(lots.flat(), adresses);
  assert.ok(lots.length > 1 && lots.every((l) => l.join(",").length <= 1200));
  assert.deepEqual(lotsAdresses([]), []);
});

test("classement : quiz et examens réunis, égalités, élève venu pour une seule matière", () => {
  const p = (eleveId: string, special: string | null = null) => ({ eleveId, nom: `KONE ${eleveId}`, classe: "3e", special });
  const n = (eleveId: string, matiere: string, quiz: number | null, examen: number | null, nbQuiz = quiz === null ? 0 : 1) => (
    { eleveId, matiere, quiz, nbQuiz, examen, nbExamens: examen === null ? 0 : 1 });
  const eleves = [p("Awa"), p("Binta"), p("Carine", "Allemand"), p("Dao"), p("Sans note")];
  const notes = [
    // Maths : (10 + 20) / 2 = 15 ; allemand : 9 ; moyenne 12.
    n("Awa", "Maths", 10, 20), n("Awa", "Allemand", 9, null),
    n("Binta", "Maths", null, 16), n("Carine", "Allemand", 16, null, 4), n("Dao", "Maths", 0, null),
  ];
  const classement = classer(eleves, notes);
  assert.deepEqual(classement.lignes.map((l: any) => [l.eleveId, l.rang, l.exAequo, l.moyenne, l.special, l.epreuves]), [
    ["Binta", 1, true, 16, null, 1], ["Carine", 1, true, 16, "Allemand", 4], ["Awa", 3, false, 12, null, 3], ["Dao", 4, false, 0, null, 1],
  ]);
  assert.equal(classement.moyenneClasse, 11);
  // Examens coefficient 3 : (10 + 60) / 4 = 17,5 en maths. Coefficient 0 : les quiz ne comptent plus.
  assert.equal(classer(eleves, [notes[0]], { quiz: 1, examen: 3 }).lignes[0].moyenne, 17.5);
  assert.deepEqual(classer(eleves, notes, { quiz: 0, examen: 1 }).lignes.map((l: any) => [l.eleveId, l.moyenne]), [["Awa", 20], ["Binta", 16]]);
  assert.deepEqual(classer([p("Awa")], []), { lignes: [], moyenneClasse: null });
  // Récompense : assez d'épreuves, sinon le suivant.
  assert.deepEqual(premiers(classement, 1).map((l: any) => l.eleveId), ["Binta", "Carine"]);
  assert.deepEqual(premiers(classement, 3).map((l: any) => l.eleveId), ["Carine"]);
  assert.deepEqual(premiers(classement, 9), []);
  assert.equal(rangLisible(1, true), "1er ex æquo");
  assert.equal(rangLisible(3), "3e");
  assert.equal(nomCourt(" KONE Awa  Marie "), "KONE A. M.");
  assert.equal(fichierExcel([["Nom", "Note"], ['=A "1"', 12.5]]), '\uFEFF"Nom";"Note"\r\n"\'=A ""1""";"12,5"');
});
