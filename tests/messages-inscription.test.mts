import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { totalSpecial } from "../lib/special-total.ts";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [GENERAL, PREMIUM, ALLEMAND, GRATUIT, PARENT, AILLEURS] = [1, 2, 3, 4, 5, 6].map(id);

test("messages, avis, inscription et missions", async () => {
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create type exam_type as enum ('CEPE', 'BEPC', 'BAC', 'AUCUN');
    create table levels (id int primary key, code text not null, name text not null, cycle text not null, exam exam_type not null default 'AUCUN', is_open boolean not null default false, position int not null default 90);
    insert into levels values (1, 'CM2', 'CM2', 'primaire', 'CEPE', false, 10), (5, '3EME', 'Troisième', 'college', 'BEPC', true, 50), (10, 'TLE_D', 'Terminale D', 'lycee', 'BAC', true, 80), (6, '2NDE', 'Seconde', 'lycee', 'AUCUN', false, 60);
    create table subjects (id int primary key, slug text not null, name text not null);
    insert into subjects values (1, 'maths', 'Mathématiques'), (2, 'francais', 'Français'), (7, 'philo', 'Philosophie');
    create table level_subjects (level_id int not null, subject_id int not null, coefficient numeric not null default 1);
    insert into level_subjects values (10, 1, 4);
    create table chapters (id int primary key);
    create table profiles (id uuid primary key, role user_role not null, level_id int, full_name text, parent_id uuid);
    insert into profiles values ('${GENERAL}', 'student', 5, 'KONE Awa', '${PARENT}'), ('${PREMIUM}', 'student', 5, 'YAO Serge', null),
      ('${ALLEMAND}', 'student', 5, 'TRAORE Carine', null), ('${GRATUIT}', 'student', 5, 'SORO Ali', null),
      ('${PARENT}', 'parent', null, 'KONE Mariam', null), ('${AILLEURS}', 'student', 10, 'BAMBA Issa', null);
    create table offre (id uuid, tier access_tier); insert into offre values ('${GENERAL}', 'standard'), ('${PREMIUM}', 'premium'), ('${AILLEURS}', 'standard');
    create function current_tier(p uuid) returns access_tier language sql as $$ select coalesce((select tier from public.offre where id = p), 'gratuit') $$;
    create table tier_limits (tier access_tier primary key, quizzes_per_day int); insert into tier_limits values ('gratuit', 0), ('standard', null), ('premium', null);
    create table plans (id int primary key, tier access_tier); insert into plans values (4, 'premium');
    create table subscriptions (id uuid primary key default gen_random_uuid(), parent_id uuid, student_id uuid, plan_id int not null, tier access_tier, status text, starts_at timestamptz, ends_at timestamptz);
    create table quiz_questions (id uuid primary key default gen_random_uuid(), chapter_id int not null references chapters(id), question text not null, choices jsonb not null, correct_index int not null, explanation text, published boolean not null default false);
    create table quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles(id), chapter_id int not null references chapters(id), score int not null, total int not null, created_at timestamptz not null default now());
    create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz);
    create table special_agents (subject_id int primary key, agent_id text not null);
    create table special_config (singleton boolean, vente_ouverte boolean); insert into special_config values (true, true);
    create table special_formules (id int primary key, nom text, duree_jours smallint, active boolean); insert into special_formules values (1, 'Mois', 30, true), (2, 'Ancienne', 30, false);
    create table special_tarifs (formule_id int, parcours text, level_id int, concours_id int, specialite_id int, subject_id int, prix_xof int);
    create table ai_agents (id text primary key, ready boolean, enabled boolean, for_students boolean, max_output_tokens int);
    insert into ai_agents values ('athena', true, false, true, 2500), ('newton', false, false, true, 1500), ('sofia', false, false, true, 1500), ('hermes', false, false, true, 1500), ('nova', false, false, true, 1500), ('orion', false, false, true, 1500);
    create table site_reviews (id uuid primary key default gen_random_uuid(), rating smallint not null check (rating between 1 and 5),
      message text not null check (char_length(btrim(message)) between 10 and 2000), created_at timestamptz not null default now());
    insert into site_reviews (rating, message) values (4, 'Un avis déjà présent.');
    create function admin_site_review_stats() returns table (total_stars bigint, review_count bigint) language sql stable as $$ select sum(rating), count(*) from public.site_reviews $$;`);
  for (const f of ["20270117_quiz.sql", "20270118_examens_blancs.sql", "20270119_messages_avis_inscription.sql"]) await db.exec(sql(f));

  // Classes, séries et matières.
  assert.equal((await lire("select count(*)::int n from levels where not is_open"))[0].n, 0);
  assert.deepEqual((await lire("select code from levels where code like '%\\_A' or code like '%\\_C' order by code")).map((l) => l.code), ["1ERE_A", "1ERE_C", "2NDE_A", "2NDE_C"]);
  const matieres = async (code: string) =>
    (await lire("select s.slug from level_subjects x join levels l on l.id = x.level_id join subjects s on s.id = x.subject_id where l.code = $1 order by 1", [code])).map((m) => m.slug);
  assert.deepEqual(await matieres("3EME"), ["allemand", "edhc", "espagnol", "francais", "maths"]);
  assert.deepEqual(await matieres("CM2"), ["edhc", "francais", "maths"]);
  assert.ok((await matieres("1ERE_D")).includes("philo") && !(await matieres("2NDE")).includes("philo"));
  assert.deepEqual(await matieres("TLE_D"), ["maths"], "une classe déjà réglée n'est pas modifiée");
  const DE = (await lire("select id from subjects where slug = 'allemand'"))[0].id;

  // Tarifs d'une classe : la règle la plus précise, formules actives, vente ouverte.
  assert.deepEqual(await lire("select * from special_tarifs_classe(5)"), [], "aucun prix inventé");
  await lire("insert into special_tarifs values (1,'scolaire',null,null,null,null,1000), (1,'scolaire',5,null,null,$1,1500), (2,'scolaire',null,null,null,null,500), (1,'concours',null,null,null,null,700)", [DE]);
  const tarifs = await lire("select subject_id, prix_xof from special_tarifs_classe(5)");
  assert.equal(tarifs.find((t) => t.subject_id === DE).prix_xof, 1500);
  assert.equal(tarifs.find((t) => t.subject_id === 1).prix_xof, 1000);
  await db.exec("update special_config set vente_ouverte = false");
  assert.deepEqual(await lire("select * from special_tarifs_classe(5)"), []);

  // Sujets Standard et Premium.
  await lire("insert into special_abonnements values ($1,'scolaire',$2,now() - interval '1 day',now() + interval '9 days',null)", [ALLEMAND, DE]);
  const peut = async (e: string, m: number, o: string) => (await lire("select examen_autorise($1,$2,$3) ok", [e, m, o]))[0].ok;
  assert.deepEqual([await peut(GENERAL, 1, "standard"), await peut(GENERAL, 1, "premium")], [true, false]);
  assert.deepEqual([await peut(PREMIUM, 1, "standard"), await peut(PREMIUM, 1, "premium")], [true, true]);
  assert.deepEqual([await peut(ALLEMAND, DE, "standard"), await peut(ALLEMAND, DE, "premium"), await peut(ALLEMAND, 1, "standard")], [true, true, false]);
  assert.equal(await peut(GRATUIT, 1, "standard"), false);

  const Q = JSON.stringify(Array.from({ length: 10 }, () => ({ question: "Q", choix: ["a", "b"], correct: 0 })));
  const creer = async (titre: string, m: number, duree: number | null, offre: string, giga = false) =>
    (await lire("select quiz_enregistrer(null,$1,5,$2,$3::jsonb,$4,$5,$6,$7) id", [titre, m, giga ? "[]" : Q, duree, giga, giga ? "Un sujet assez long pour être accepté." : null, offre]))[0].id;
  const quizPremium = await creer("Quiz Premium", 1, null, "premium");
  await lire("update quiz set published = true where id = $1", [quizPremium]);
  const corriger = async (e: string) => (await lire("select status from quiz_corriger($1,$2,(select jsonb_object_agg(id, 0) from quiz_questions where quiz_id = $2))", [e, quizPremium]))[0].status;
  assert.equal(await corriger(GENERAL), "abonnement");
  assert.equal(await corriger(PREMIUM), "ok");

  // Messages automatiques : seulement aux élèves concernés, une seule fois, et au parent.
  const giga = await creer("Giga allemand", DE, 60, "standard", true);
  const maths = await creer("Blanc de maths", 1, 60, "premium");
  const compte = async (u: string) => (await lire("select messages_non_lus($1) n", [u]))[0].n;
  const titres = async (u: string) => { await compte(u); return (await lire("select titre from boite_messages where user_id = $1 order by titre", [u])).map((m) => m.titre); };
  assert.deepEqual(await titres(GENERAL), [], "rien avant le lancement");
  assert.equal((await lire("select examen_lancer($1,now() - interval '2 hours',now() + interval '1 day','Bonne chance','https://wa.me/2250700000000') s", [giga]))[0].s, "ok");
  assert.equal((await lire("select examen_lancer($1,now(),now() + interval '1 day','','') s", [maths]))[0].s, "ok");
  assert.deepEqual(await titres(ALLEMAND), ["Giga examen : Giga allemand"]);
  assert.deepEqual(await titres(GENERAL), ["Giga examen : Giga allemand"], "pas de sujet Premium en Standard");
  assert.deepEqual(await titres(PREMIUM), ["Examen blanc : Blanc de maths", "Giga examen : Giga allemand"]);
  assert.deepEqual(await titres(GRATUIT), []);
  assert.deepEqual(await titres(AILLEURS), [], "autre classe");
  assert.deepEqual(await titres(PARENT), ["Giga examen : Giga allemand"]);
  assert.equal(await compte(ALLEMAND), 1, "pas de doublon");

  // Note de giga : annoncée seulement après l'envoi ; le tableau de l'administration la compte tout de suite.
  await lire("select examen_notes_giga($1,$2::jsonb)", [giga, JSON.stringify({ [ALLEMAND]: "15.5" })]);
  const moyennes = async (caches: boolean) => (await lire("select classement_notes(5, null, $1) n", [caches]))[0].n.filter((n: any) => n.eleveId === ALLEMAND);
  assert.deepEqual(await moyennes(false), []);
  assert.equal((await moyennes(true))[0].examen, 15.5);
  assert.equal(await compte(ALLEMAND), 1);
  await lire("update quiz set ferme_le = now() where id = $1", [giga]);
  await lire("select examen_classement($1, true)", [giga]);
  assert.ok((await titres(ALLEMAND)).includes("Résultat disponible : Giga allemand"));
  const [resultat] = await lire("select texte from boite_messages where user_id = $1 and titre like 'Résultat%'", [ALLEMAND]);
  assert.ok(!resultat.texte.includes("15"), "la note reste dans le carnet");

  // Message de l'administration.
  const envoyer = async (pour: string, niveau: number | null, matiere: number | null) => (await lire("select messages_envoyer('Info','Texte',$1,$2,$3) n", [pour, niveau, matiere]))[0].n;
  assert.equal(await envoyer("eleves", 5, DE), 3, "Standard, Premium et allemand");
  assert.equal(await envoyer("parents", 5, null), 1);
  assert.equal(await envoyer("tous", null, null), 6);
  await assert.rejects(envoyer("autre", null, null));

  // Liste de classe : le choix de l'inscription suit l'élève, sans donner d'accès.
  await lire("insert into inscription_choix (student_id, matieres) values ($1, array[$2]::int[])", [GRATUIT, DE]);
  const liste = (await lire("select classe_liste(5) l"))[0].l;
  assert.deepEqual(liste.find((e: any) => e.id === GRATUIT).choisies, [DE]);
  assert.equal(await peut(GRATUIT, DE, "standard"), false);

  // Avis.
  await db.exec("insert into site_reviews (rating, message) values (5, null), (null, 'Bien')");
  await assert.rejects(db.exec("insert into site_reviews (rating, message) values (null, null)"));
  await assert.rejects(db.exec("insert into site_reviews (rating, message) values (6, null)"));
  const [stats] = await lire("select * from admin_site_review_stats()");
  assert.deepEqual([Number(stats.total_stars), Number(stats.review_count)], [9, 2], "un commentaire sans note ne compte pas dans la moyenne");

  // Missions : quatre abonnements, aucun agent allumé par la mise à jour.
  assert.deepEqual((await lire("select offre from ai_missions_offres order by offre")).map((m) => m.offre), ["gratuit", "premium", "special", "standard"]);
  assert.equal((await lire("select count(*)::int n from ai_agents where enabled"))[0].n, 0);
  assert.equal((await lire("select ready from ai_agents where id = 'orion'"))[0].ready, false);

  for (const role of ["authenticated", "anon"]) {
    await db.exec(`grant usage on schema public to ${role}; set role ${role}`);
    for (const interdit of ["select * from boite_messages", "select * from inscription_choix", "select * from ai_missions_offres", `select messages_non_lus('${ALLEMAND}')`, "select messages_envoyer('a','b','tous',null,null)", "select special_tarifs_classe(5)"])
      await assert.rejects(lire(interdit), /permission denied/);
    await db.exec("reset role");
  }
});

test("total des matières cochées : même calcul que le devis de la base", () => {
  const r = [{ nom: "2 matières", pct: 10, min_matieres: 2 }, { nom: "3 matières", pct: 15, min_matieres: 3 }];
  assert.deepEqual(totalSpecial([1500], r), { total: 1500, reduction: null });
  assert.equal(totalSpecial([1500, 1000], r).total, 2250);
  assert.equal(totalSpecial([1500, 1000, 1005], r).total, 2980);
  assert.equal(totalSpecial([100], []).total, 200);
});
