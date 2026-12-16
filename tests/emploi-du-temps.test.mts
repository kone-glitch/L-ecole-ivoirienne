// Tests locaux : base en mémoire, élèves fictifs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  aReprendre,
  commenceEnRetard,
  composer,
  etatCours,
  finDuCours,
  heureLisible,
  joursMinimum,
  prochainChangement,
  prochainCreneau,
  // @ts-ignore extension requise par Node
} from "../lib/emploi-du-temps.ts";

const matieres = (coefs: number[]) => coefs.map((coefficient, i) => ({ subject_id: i + 1, coefficient }));
type Creneau = { jour: number; heure: string; matiere: number };
const compter = (c: Creneau[], cle: "jour" | "matiere") =>
  c.reduce<Record<number, number>>((n, x) => ({ ...n, [x[cle]]: (n[x[cle]] ?? 0) + 1 }), {});

test("jours minimum", () => {
  assert.deepEqual([1, 6, 7, 9, 10, 11, 12, 21, 30].map(joursMinimum), [2, 2, 3, 3, 4, 4, 4, 7, 7]);
});

test("composer : règles vraies pour toutes les combinaisons", () => {
  for (let n = 1; n <= 14; n++)
    for (let masque = 1; masque < 128; masque++) {
      const jours = [1, 2, 3, 4, 5, 6, 7].filter((j) => masque & (1 << (j - 1)));
      for (const coefs of [Array(n).fill(1), Array.from({ length: n }, (_, i) => (i % 5) + 1)]) {
        const liste = matieres(coefs);
        const c = composer(liste, jours, "20:00");
        if (n > 4 * jours.length) {
          assert.equal(c, null);
          continue;
        }
        assert.ok(c);
        const cas = `${n} matières, jours ${jours}`;
        assert.equal(new Set(c.map((x: Creneau) => x.matiere)).size, n, `${cas} : toutes les matières`);
        assert.equal(new Set(c.map((x: Creneau) => `${x.jour}/${x.matiere}`)).size, c.length, `${cas} : pas deux fois le même jour`);
        assert.equal(new Set(c.map((x: Creneau) => `${x.jour}/${x.heure}`)).size, c.length, `${cas} : un cours à la fois`);
        const parJour = Object.values(compter(c, "jour"));
        assert.equal(parJour.length, jours.length, `${cas} : chaque jour choisi a un cours`);
        assert.ok(Math.max(...parJour) - Math.min(...parJour) <= 1, `${cas} : équilibré`);
        assert.ok(Math.max(...parJour) <= (n > 3 * jours.length ? 4 : 3), `${cas} : trois cours au plus`);
        assert.ok(c.every((x: Creneau) => finDuCours(x.heure) <= "23:30"), `${cas} : fini à 23 h 30`);
        assert.deepEqual(composer([...liste].reverse(), [...jours].reverse(), "20:00"), c, `${cas} : même résultat`);
      }
    }
});

test("composer : exemples", () => {
  assert.deepEqual(composer(matieres([3]), [5, 2], "18:00"), [
    { jour: 2, heure: "18:00", matiere: 1 },
    { jour: 5, heure: "18:00", matiere: 1 },
  ]);

  // 9 matières, 6 jours : 12 places, les 3 de plus vont aux plus forts coefficients.
  const neuf = composer(matieres([5, 4, 3, 2, 2, 1, 1, 1, 1]), [1, 2, 3, 4, 5, 6], "17:30")!;
  assert.equal(neuf.length, 12);
  assert.deepEqual(Object.values(compter(neuf, "matiere")), [2, 2, 2, 1, 1, 1, 1, 1, 1]);
  const maths = neuf.filter((c: Creneau) => c.matiere === 1).map((c: Creneau) => c.jour);
  assert.ok(maths.length >= 2 && maths[1] - maths[0] >= 2, "cours de maths espacés");
  assert.deepEqual([...new Set(neuf.map((c: Creneau) => c.heure))].sort(), ["17:30", "18:25"]);

  // 11 matières : 4 jours suffisent à 3 cours par jour ; sur 3 jours, 4 cours deviennent inévitables.
  assert.deepEqual(Object.values(compter(composer(matieres(Array(11).fill(1)), [1, 2, 4, 6], "18:00")!, "jour")).sort(), [2, 3, 3, 3]);
  assert.equal(Math.max(...Object.values(compter(composer(matieres(Array(11).fill(1)), [1, 3, 5], "18:00")!, "jour"))), 4);
});

test("composer : bornes", () => {
  const m = matieres([1, 1]);
  for (const heure of ["04:59", "20:01", "24:00", "8:00", "18h00", ""]) assert.equal(composer(m, [1, 2], heure), null, heure);
  assert.ok(composer(m, [1, 2], "05:00"));
  assert.ok(composer(m, [1, 2], "20:00"));
  assert.equal(composer([], [1, 2], "18:00"), null);
  assert.equal(composer(m, [], "18:00"), null);
  assert.equal(composer(m, [0, 8, 1.5], "18:00"), null);
});

test("état d'un cours, retard, cours à reprendre", () => {
  const s = (plus: object) => ({
    id: "a", jour: "2026-12-16", heure: "18:00:00", subject_id: 1, matiere: "Maths", titre: null, etat: "a_faire" as const,
    commence_le: null, conversation_id: null, ...plus,
  });
  const a = (h: string) => new Date(`2026-12-16T${h}:00Z`);
  assert.equal(etatCours(s({}), a("17:59")), "verrouille");
  assert.equal(etatCours(s({}), a("18:00")), "a_commencer");
  assert.equal(etatCours(s({}), a("18:16")), "en_retard");
  assert.equal(etatCours(s({}), new Date("2026-12-17T00:00:00Z")), "manque");
  assert.equal(etatCours(s({ etat: "commencee" }), new Date("2026-12-18T00:00:00Z")), "commence");
  assert.equal(commenceEnRetard(s({ commence_le: "2026-12-16T18:15:00+00:00" })), false);
  assert.equal(commenceEnRetard(s({ commence_le: "2026-12-16T18:40:00+00:00" })), true);

  const manque = s({ id: "m", jour: "2026-12-14" });
  const ids = (liste: object[]) => aReprendre(liste as any, a("12:00")).map((x: { id: string }) => x.id);
  assert.deepEqual(ids([manque, s({ id: "v", jour: "2026-12-08" })]), ["m"], "plus de 7 jours : oublié");
  assert.deepEqual(ids([manque, s({ jour: "2026-12-15", etat: "commencee" })]), [], "matière reprise depuis");
  assert.deepEqual(ids([manque, s({ jour: "2026-12-15", etat: "faite", subject_id: 2 })]), ["m"], "autre matière");

  // Le 16 décembre 2026 est un mercredi (3).
  const grille = [{ jour: 1, heure: "18:00" }, { jour: 3, heure: "18:00" }, { jour: 5, heure: "18:55" }, { jour: 5, heure: "18:00" }];
  assert.deepEqual(prochainCreneau(grille, a("12:00")), { jour: 5, heure: "18:00" });
  assert.deepEqual(prochainCreneau([grille[1]], a("12:00")), grille[1], "un seul jour : la semaine suivante");
  assert.equal(prochainChangement("2026-12-01T10:00:00+00:00", a("12:00")), null);
  assert.equal(prochainChangement("2026-12-10T10:00:00+00:00", a("12:00"))?.toISOString(), "2026-12-17T10:00:00.000Z");
  assert.equal(heureLisible("18:00:00"), "18 h");
  assert.equal(heureLisible("08:05"), "8 h 05");
});

test("base : droits, délai d'une semaine et ouverture des cours", async () => {
  const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
  const [STANDARD, GRATUIT, SPECIAL, PARENT] = [1, 2, 3, 4].map(id);
  const db = new PGlite();
  const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create table levels (id int primary key); insert into levels values (1), (2);
    create table subjects (id int primary key, name text); insert into subjects values (1, 'Maths'), (2, 'Français'), (3, 'Allemand');
    create table level_subjects (level_id int, subject_id int, coefficient int);
    insert into level_subjects values (1, 1, 5), (1, 2, 3), (1, 3, 1), (2, 1, 4);
    create table profiles (id uuid primary key, role user_role not null, level_id int, offre access_tier not null);
    insert into profiles values ('${STANDARD}', 'student', 1, 'standard'), ('${GRATUIT}', 'student', 1, 'gratuit'), ('${SPECIAL}', 'student', 1, 'gratuit'), ('${PARENT}', 'parent', null, 'premium');
    create function current_tier(p_user uuid) returns access_tier language sql as $$ select offre from public.profiles where id = p_user $$;
    create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz);
    insert into special_abonnements values
      ('${SPECIAL}', 'scolaire', 3, now() - interval '1 day', now() + interval '9 days', null),
      ('${SPECIAL}', 'scolaire', 2, now() - interval '9 days', now() - interval '1 day', null),
      ('${SPECIAL}', 'concours', 1, now() - interval '1 day', now() + interval '9 days', null);
    create table conversations (id uuid primary key default gen_random_uuid());
    create table quiz (id uuid primary key, duree_minutes int);
    create table quiz_attempts (id uuid primary key, detail jsonb, created_at timestamptz, visible_le timestamptz);
    create table examen_sessions (id uuid primary key, termine boolean, sujet jsonb, reponses jsonb);
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270121_suivi_emploi_du_temps.sql", import.meta.url), "utf8"));
  // L'heure est fixée : le test donne le même résultat à toute heure. Mercredi 16 décembre 2026, 18 h 30.
  await db.exec(`
    create table horloge (t timestamptz); insert into horloge values ('2026-12-16 18:30Z');
    create function public.now() returns timestamptz language sql as $$ select t from public.horloge $$;`);
  for (const { def } of await lire(`select pg_get_functiondef(oid) def from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('seances_du_jour', 'emploi_enregistrer', 'seance_commencer', 'seance_finir')`))
    await db.exec(def.replaceAll("now()", "public.now()"));
  await db.exec("alter table emplois_du_temps alter column modifie_le set default public.now()");
  const regler = (t: string) => lire("update horloge set t = $1", [t]);

  const suivies = async (e: string) => (await lire("select subject_id from cours_matieres($1) order by 1", [e])).map((m) => m.subject_id);
  assert.deepEqual(await suivies(STANDARD), [1, 2, 3]);
  assert.deepEqual(await suivies(GRATUIT), []);
  assert.deepEqual(await suivies(SPECIAL), [3], "seulement la matière scolaire payée et en cours");
  assert.deepEqual(await suivies(PARENT), []);

  const enregistrer = async (e: string, creneaux: object[], jours = [3, 5], heure = "18:00") =>
    (await lire("select emploi_enregistrer($1, $2, $3, $4::jsonb) r", [e, heure, jours, JSON.stringify(creneaux)]))[0].r;
  const composerPour = async (e: string, jours = [3, 5], heure = "18:00") =>
    composer(await lire("select * from cours_matieres($1)", [e]), jours, heure) ?? [];
  const seances = (e: string) => lire("select id, etat, heure, jour::text jour from seances_cours where student_id = $1 order by 4, heure", [e]);
  const commencer = async (e: string, s: string) => (await lire("select seance_commencer($1, $2) r", [e, s]))[0].r;
  const finir = async (e: string, s: string) => (await lire("select seance_finir($1, $2) r", [e, s]))[0].r;

  const creneaux = await composerPour(STANDARD);
  assert.equal(await enregistrer(GRATUIT, creneaux), "abonnement");
  assert.equal(await enregistrer(PARENT, creneaux), "abonnement");
  assert.equal(await enregistrer(SPECIAL, creneaux), "invalide", "matières pas payées");
  assert.equal(await enregistrer(STANDARD, []), "invalide");
  assert.equal(await enregistrer(STANDARD, creneaux, [3]), "invalide", "jour pas choisi");
  assert.equal(await enregistrer(STANDARD, creneaux, [3, 5], "20:30"), "invalide", "heure trop tardive");
  assert.equal(await enregistrer(STANDARD, creneaux), "ok", "la sortie de composer est acceptée");
  assert.equal(await enregistrer(SPECIAL, await composerPour(SPECIAL)), "ok");

  // Créé à 18 h 30 : le cours de 18 h n'est pas compté, celui de 18 h 55 oui.
  let liste = await seances(STANDARD);
  assert.deepEqual(liste.map((s) => `${s.jour} ${s.heure}`), ["2026-12-16 18:55:00"]);
  assert.equal((await seances(SPECIAL)).length, 0);
  const cours = liste[0].id;
  assert.equal(await commencer(STANDARD, cours), "tot");
  assert.equal(await finir(STANDARD, cours), false);

  // Un changement par semaine.
  assert.equal(await enregistrer(STANDARD, await composerPour(STANDARD, [1, 2]), [1, 2]), "attente");
  await regler("2026-12-16 19:20Z");
  assert.equal(await commencer(SPECIAL, cours), "introuvable", "séance d'un autre élève");
  assert.equal(await commencer(STANDARD, cours), "ok");
  assert.equal(await commencer(STANDARD, cours), "ok", "reprise");
  assert.equal(await finir(STANDARD, cours), false, "leçon pas encore donnée");
  await lire("update seances_cours set titre = 'Thalès' where id = $1", [cours]);
  assert.equal(await finir(SPECIAL, cours), false, "séance d'un autre élève");
  assert.equal(await finir(STANDARD, cours), true);

  // Vendredi : deux cours créés une seule fois, l'offre finie n'en crée plus.
  await regler("2026-12-18 00:05Z");
  await lire("select seances_du_jour_tous()");
  await lire("select seances_du_jour($1)", [STANDARD]);
  liste = (await seances(STANDARD)).filter((s) => s.jour === "2026-12-18");
  assert.equal(liste.length, 2);
  await regler("2026-12-18 18:01Z");
  await db.exec(`update profiles set offre = 'gratuit' where id = '${STANDARD}'`);
  assert.equal(await commencer(STANDARD, liste[0].id), "abonnement");
  await db.exec(`update profiles set offre = 'standard' where id = '${STANDARD}'`);
  await regler("2026-12-19 00:00Z");
  assert.equal(await commencer(STANDARD, liste[0].id), "passee", "cours d'hier");
  assert.equal((await seances(STANDARD)).filter((s) => s.etat === "a_faire" && s.jour < "2026-12-19").length, 2, "deux cours manqués");

  // Matières changées : refaire l'emploi du temps sans attendre. Les cours passés restent.
  await db.exec(`update profiles set level_id = 2 where id = '${STANDARD}'`);
  assert.equal(await enregistrer(STANDARD, await composerPour(STANDARD, [6, 7]), [6, 7]), "ok");
  assert.deepEqual((await lire("select distinct subject_id from emploi_creneaux where student_id = $1", [STANDARD])).map((c) => c.subject_id), [1]);
  assert.equal(await enregistrer(STANDARD, await composerPour(STANDARD, [1, 2]), [1, 2]), "attente", "une seule fois");
  liste = await seances(STANDARD);
  assert.deepEqual(liste.map((s) => s.jour), ["2026-12-16", "2026-12-18", "2026-12-18", "2026-12-19"]);

  // Une semaine plus tard, le changement est permis et le cours du jour pas encore ouvert suit le nouvel horaire.
  await regler("2026-12-26 08:00Z");
  await lire("select seances_du_jour($1)", [STANDARD]);
  assert.equal(await enregistrer(STANDARD, await composerPour(STANDARD, [6, 7], "10:00"), [6, 7], "10:00"), "ok");
  assert.deepEqual((await seances(STANDARD)).filter((s) => s.jour === "2026-12-26").map((s) => s.heure), ["10:00:00"]);

  // Un élève ou un visiteur ne peut ni lire ni appeler directement.
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(lire("select * from seances_cours"), /permission denied/);
    await assert.rejects(lire("select cours_matieres($1)", [STANDARD]), /permission denied/);
    await assert.rejects(lire("select seance_commencer($1, $2)", [STANDARD, cours]), /permission denied/);
    await db.exec("reset role");
  }
});

test("tâche de nuit : les cours sont créés avec la vraie règle d'abonnement, et un jour d'absence devient un cours manqué", async () => {
  const E = "00000000-0000-0000-0000-000000000001";
  const G = "00000000-0000-0000-0000-000000000002";
  const db = new PGlite();
  // current_tier et auth.role reprennent la règle de la vraie base : hors du serveur, l'offre lue est « gratuit ».
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type user_role as enum ('student', 'parent', 'admin');
    create schema auth;
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
    create table levels (id int primary key); insert into levels values (1);
    create table subjects (id int primary key, name text); insert into subjects values (1, 'Maths');
    create table level_subjects (level_id int, subject_id int, coefficient int); insert into level_subjects values (1, 1, 5);
    create table profiles (id uuid primary key, role user_role not null, level_id int, offre access_tier not null);
    insert into profiles values ('${E}', 'student', 1, 'standard'), ('${G}', 'student', 1, 'gratuit');
    create function current_tier(p_user uuid) returns access_tier language sql stable security definer set search_path = '' as $$
      select case when coalesce(auth.role(), '') <> 'service_role' then 'gratuit'::public.access_tier else (select offre from public.profiles where id = p_user) end $$;
    create table special_abonnements (client_id uuid, parcours text, subject_id int, debut timestamptz, fin timestamptz, annule_le timestamptz);
    create table conversations (id uuid primary key default gen_random_uuid());
    create table quiz (id uuid primary key, duree_minutes int);
    create table quiz_attempts (id uuid primary key, detail jsonb, created_at timestamptz, visible_le timestamptz);
    create table examen_sessions (id uuid primary key, termine boolean, sujet jsonb, reponses jsonb);
  `);
  await db.exec(readFileSync(new URL("../supabase/migrations/20270121_suivi_emploi_du_temps.sql", import.meta.url), "utf8"));
  await db.exec(`
    insert into emplois_du_temps select p.id, '18:00', '{1,2,3,4,5,6,7}', now() - interval '10 days' from profiles p;
    insert into emploi_creneaux select p.id, j, '18:00', 1 from profiles p, generate_series(1, 7) j;
  `);
  await db.query("select seances_du_jour_tous()");
  const seances = (await db.query<any>("select student_id, etat from seances_cours")).rows;
  assert.deepEqual(seances, [{ student_id: E, etat: "a_faire" }]);
  assert.equal((await db.query<any>("select auth.role() r")).rows[0].r, null, "le rôle ne survit pas à la tâche");
});
