// Récompenses et LEI Spécial : base Postgres en mémoire, données et prix fictifs. Lancer avec : npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { creditPartiel, lireDemande } from "../lib/special-regles.ts";

const sql = (f: string) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const ID = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [PARRAIN, ELEVE, CANDIDAT, PARENT, ENFANT, ADMIN] = [1, 2, 3, 4, 5, 6].map(ID);
let db: PGlite;
const lire = async (q: string, p: unknown[] = []) => (await db.query<any>(q, p)).rows;
const un = async (q: string, p: unknown[] = []) => (await lire(q, p))[0];
const solde = async (id = PARRAIN) => un("select * from referral_balance($1)", [id]);
let ref = 0;

/** Paiement général réel, puis confirmation authentifiée. */
async function payer(client: string, plan: number, montant: number) {
  const { id } = await un(
    "insert into payments (parent_id, student_id, plan_id, provider, amount_xof) values ($1, $1, $2, 'saspay', $3) returning id", [client, plan, montant]);
  return { id, r: await confirmer(id, montant) };
}
const confirmer = async (id: string, montant: number, statut = "SUCCESS", reference = `ref-${++ref}`) =>
  (await un("select process_saspay_payment_webhook($1, $2, $3, $4) r", [reference, id, montant, statut])).r;
const devis = async (u: string, parcours: string, concours: number | null, lignes: unknown) =>
  (await un("select special_devis($1, $2, $3, $4) r", [u, parcours, concours, JSON.stringify(lignes)])).r;
const commander = async (u: string, parcours: string, concours: number | null, lignes: unknown, vu: number, credit = false) =>
  (await un("select special_commander($1, $2, $3, $4, $5, $6, 'saspay') r", [u, parcours, concours, JSON.stringify(lignes), vu, credit])).r;
const droits = async (u: string) => lire("select matiere, etat, agent, parcours, fin from special_droits($1)", [u]);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create function auth.role() returns text language sql as $$ select 'service_role' $$;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create type access_tier as enum ('gratuit', 'standard', 'premium');
    create type pay_status as enum ('pending', 'success', 'failed');
    create type sub_status as enum ('active', 'cancelled');
    create table levels (id int primary key, code text, name text, is_open boolean);
    create table subjects (id int primary key, slug text, name text);
    create table level_subjects (level_id int, subject_id int, coefficient numeric default 1);
    create table profiles (id uuid primary key, role text not null, parent_id uuid, level_id int, full_name text);
    create table plans (id int primary key, tier access_tier, price_xof int, duration_days int, active boolean default true);
    create table payments (id uuid primary key default gen_random_uuid(), parent_id uuid not null references profiles(id),
      student_id uuid, plan_id int not null references plans(id), provider text not null, provider_ref text, payment_method text,
      amount_xof int not null, status pay_status not null default 'pending', created_at timestamptz default now(), paid_at timestamptz);
    create table subscriptions (id uuid primary key default gen_random_uuid(), parent_id uuid, student_id uuid, plan_id int,
      tier access_tier, status sub_status default 'active', starts_at timestamptz, ends_at timestamptz);
    create table ai_agents (id text primary key, name text, role_title text default '', color text default '#000000', department text, for_students boolean);
    insert into ai_agents (id, name, department, for_students) values ('athena','ATHENA','pedagogie',true),('newton','NEWTON','pedagogie',true),
      ('sofia','SOFIA','pedagogie',true),('hermes','HERMES','pedagogie',true),('victor','VICTOR','concours',true),('midas','MIDAS','administration',false);
    insert into ai_agents (id, name, department, for_students)
      select x, upper(x), 'concours', true from unnest(array['educa','naya','auguste','titan','spartan','sophia','justin']) x;
    insert into levels values (1, 'TLE_D', 'Terminale D', true), (2, 'TLE_A', 'Terminale A', true);
    insert into subjects values (1,'maths','Mathématiques'),(2,'francais','Français'),(3,'anglais','Anglais'),(4,'hg','Histoire-Géographie');
    insert into level_subjects (level_id, subject_id) values (1,1),(1,2),(1,4),(2,2);
    insert into plans values (1,'standard',1000,30),(2,'premium',2000,30);
    -- Reprise exacte de la fonction de production.
    create function activate_subscription(p_payment uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
    declare pay payments%rowtype; pl plans%rowtype; debut timestamptz;
    begin
      select * into pay from payments where id = p_payment for update;
      if not found then return 'introuvable'; end if;
      if pay.status = 'success' then return 'deja_active'; end if;
      select * into pl from plans where id = pay.plan_id;
      if not found then return 'offre_introuvable'; end if;
      select coalesce(max(ends_at), now()) into debut from subscriptions
        where parent_id = pay.parent_id and tier = pl.tier and status = 'active' and ends_at > now();
      debut := greatest(debut, now());
      insert into subscriptions (parent_id, plan_id, tier, status, starts_at, ends_at)
        values (pay.parent_id, pl.id, pl.tier, 'active', debut, debut + make_interval(days => pl.duration_days));
      update payments set status = 'success', paid_at = now() where id = pay.id;
      return 'active';
    end; $f$;
    alter default privileges grant all on tables to anon, authenticated, service_role;
    alter default privileges grant execute on functions to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL("../supabase/security_patch_subscription_functions.sql", import.meta.url), "utf8").split("create or replace function public.is_parent_of")[0]);
  const enfants = sql("20261217_child_specific_subscriptions.sql");
  await db.exec(enfants.slice(enfants.indexOf("create or replace function public.attach_subscription_student_target")));
  await db.exec(sql("20261230_parrainage.sql"));
  await db.exec(sql("20270108_lei_concours.sql"));
  await db.exec(`
    insert into profiles (id, role, level_id, parent_id, referred_by) values
      ('${PARRAIN}', 'student', 1, null, null), ('${PARENT}', 'parent', null, null, null);
    insert into profiles (id, role, level_id, parent_id, referred_by) values
      ('${ELEVE}', 'student', 1, null, '${PARRAIN}'), ('${CANDIDAT}', 'student', null, null, '${PARRAIN}'),
      ('${ENFANT}', 'student', 1, '${PARENT}', '${PARENT}'), ('${ADMIN}', 'admin', null, null, null);
    update referral_config set enabled = true, hold_days = 0, min_payout_xof = 100;
    update referral_settings set commission_pct = 20;
    insert into referrers (user_id, code) values ('${PARRAIN}', 'PARR1'), ('${PARENT}', 'PARE1'), ('${ELEVE}', 'ELEV1');`);
  await db.exec(sql("20270109_recompenses_special.sql"));
  if (!process.env.SANS_CORRECTIF) await db.exec(sql("20270110_renouvellement_jours.sql"));
  // Prix fictifs : aucun tarif réel n'est livré par la migration.
  assert.equal((await un("select count(*)::int n from special_tarifs")).n, 0);
  assert.equal((await un("select vente_ouverte v from special_config")).v, false);
  await db.exec(`
    insert into special_formules (nom, duree_jours, seances, minutes, questions_jour) values ('Mois', 30, 8, 45, 10), ('Trimestre', 90, 24, 45, 10);
    insert into special_tarifs (formule_id, parcours, level_id, subject_id, prix_xof) values
      (1,'scolaire',null,null,1000), (1,'scolaire',1,null,1200), (1,'scolaire',1,1,1500), (2,'scolaire',null,null,2500);
    insert into special_tarifs (formule_id, parcours, concours_id, subject_id, prix_xof) values (1,'concours',null,null,2000), (1,'concours',2,1,3000);
    update concours set source_url = 'https://exemple.test', verifie_le = current_date where id in (1, 2);
    insert into concours_specialites (concours_id, nom) values (2, 'Option A');
    insert into concours_matieres (concours_id, specialite_id, subject_id) values (2, null, 1), (2, 1, 3), (1, null, 2);
    update special_config set vente_ouverte = true;`);
});

test("récompenses : élèves et candidats parrainent, une seule commission par paiement réel", async () => {
  const a = await payer(ELEVE, 1, 1000);
  assert.equal(a.r, "processed");
  assert.equal(await confirmer(a.id, 1000, "SUCCESS", `ref-${ref}`), "already_processed");
  await payer(CANDIDAT, 2, 2000);
  assert.equal((await un("select count(*)::int n from referral_commissions")).n, 2);
  assert.equal(Number((await solde()).balance_xof), 600);
  // Paiement de test, crédit interne et échec : rien.
  for (const p of ["saspay_sandbox", "parrainage"])
    await db.query("insert into payments (parent_id, plan_id, provider, amount_xof, status) values ($1, 1, $2, 1000, 'success')", [ELEVE, p]);
  const { id } = await un("insert into payments (parent_id, plan_id, provider, amount_xof) values ($1, 1, 'saspay', 1000) returning id", [ELEVE]);
  await confirmer(id, 1000, "FAILED");
  assert.equal(Number((await solde()).balance_xof), 600);
});

test("récompenses : famille refusée et tracée, offres éligibles, plafond, promotion, premier paiement", async () => {
  await payer(ENFANT, 1, 1000);
  assert.equal((await un("select motif from referral_refus")).motif, "famille");
  const gain = async () => (await un("select amount_xof a from referral_commissions order by id desc limit 1"))?.a;
  assert.equal(await gain(), undefined);
  await db.exec("update referral_settings set promo_pct = 50, promo_debut = current_date, promo_fin = current_date where tier = 'standard'");
  await payer(ELEVE, 1, 1000);
  assert.equal(await gain(), 500);
  await db.exec("update referral_config set max_commission_xof = 150");
  await payer(ELEVE, 1, 1000);
  assert.equal(await gain(), 150);
  const n = async () => (await un("select count(*)::int n from referral_commissions")).n;
  await db.exec("update referral_config set premier_paiement_seulement = true");
  await payer(ELEVE, 1, 1000);
  assert.equal(await n(), 2);
  await db.exec("update referral_config set premier_paiement_seulement = false; update referral_settings set eligible = false where tier = 'standard'");
  await payer(ELEVE, 1, 1000);
  assert.equal(await n(), 2);
});

test("récompenses : retraits fermés par défaut, représentant légal, réservation et justificatif", async () => {
  await db.exec(`update referrers set payout_operator = 'wave', payout_phone = '0700000000', payout_name = 'Fictif'`);
  await db.exec(`update profiles set referred_by = '${PARENT}' where id = '${CANDIDAT}'`);
  await payer(ELEVE, 2, 2000);
  await payer(CANDIDAT, 2, 2000);
  const demander = async (id: string, m: number) => (await un("select referral_request_withdrawal($1, $2) r", [id, m])).r;
  const traiter = async (id: number, admin: string, paye: boolean, note: string) => (await un("select referral_process_withdrawal($1, $2, $3, $4) r", [id, admin, paye, note])).r;
  assert.equal(await demander(PARENT, 300), "CLOSED");
  await db.exec("update referral_config set retraits_ouverts = true, max_payout_xof = 350");
  assert.equal(await demander(PARRAIN, 300), "GUARDIAN_REQUIRED");
  assert.equal(await demander(PARENT, 400), "ABOVE_MAXIMUM");
  assert.equal(await demander(PARENT, 300), "ok");
  assert.equal(await demander(PARENT, 100), "ALREADY_OPEN");
  assert.equal(Number((await solde(PARENT)).balance_xof), 100);
  assert.equal(await traiter(1, PARENT, true, "Reçu 1234"), "FORBIDDEN");
  assert.equal(await traiter(1, ADMIN, true, ""), "PROOF_REQUIRED");
  assert.equal(await traiter(1, ADMIN, false, ""), "ok");
  assert.equal(Number((await solde(PARENT)).balance_xof), 400);
  assert.equal(await demander(PARENT, 300), "ok");
  assert.equal(await traiter(2, ADMIN, true, "Reçu 1234"), "ok");
  assert.equal(await traiter(2, ADMIN, true, "Reçu 1234"), "ALREADY_PROCESSED");
  assert.equal(Number((await solde(PARENT)).balance_xof), 100);
});

test("récompenses : complément d'un paiement, réservé puis consommé une fois ou rendu", async () => {
  await payer(ELEVE, 2, 2000); // 400 au parrain
  const creer = async () => (await un("select paiement_general_creer($1, $1, 1, 1000, true, 'saspay') r", [PARRAIN])).r;
  let p = await creer();
  assert.equal(p.montant, 600);
  assert.equal(Number((await solde()).balance_xof), 0);
  await confirmer(p.paiement, 600, "FAILED");
  assert.equal(Number((await solde()).balance_xof), 400);
  p = await creer();
  assert.equal(await confirmer(p.paiement, 1000), "ignored"); // montant falsifié
  const reference = "ref-complement";
  assert.equal(await confirmer(p.paiement, 600, "SUCCESS", reference), "processed");
  assert.equal(await confirmer(p.paiement, 600, "SUCCESS", reference), "already_processed");
  const s = await solde();
  assert.deepEqual([Number(s.paid_xof), Number(s.balance_xof)], [400, 0]);
  assert.equal((await un("select current_tier($1) t", [PARRAIN])).t, "standard");
  assert.equal((await un("select credit_partiel(5000, 1000) c")).c, 800);
  assert.equal((await un("select credit_partiel(-50, 1000) c")).c, 0);
  // La conversion intégrale existante fonctionne toujours et respecte le solde.
  assert.equal((await un("select referral_redeem_credit($1, 1, $1) r", [PARRAIN])).r, "INSUFFICIENT_BALANCE");
  await db.query("insert into referral_commissions (payment_id, referrer_id, base_xof, amount_xof, available_at) values ($1, $2, 1000, 1000, now())", [p.paiement, PARRAIN]);
  assert.equal((await un("select referral_redeem_credit($1, 1, $1) r", [PARRAIN])).r, "ok");
  assert.equal(Number((await solde()).balance_xof), 0);
});

test("spécial : tarif le plus précis, durées différentes, réduction et refus", async () => {
  const d = await devis(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1 }, { matiere: 2, formule: 2 }]);
  assert.deepEqual(d.lignes.map((l: any) => [l.matiere, l.prix_xof, l.duree_jours]), [[2, 2500, 90], [1, 1500, 30]]);
  assert.equal(d.total_xof, 4000);
  // Le catalogue ne montre que les matières de la classe, avec le même prix que le devis.
  assert.deepEqual((await lire("select subject_id s, formule_id f, prix_xof p from special_catalogue($1, 'scolaire', null)", [ELEVE])).map((x) => [x.s, x.f, x.p]),
    [[2, 1, 1200], [2, 2, 2500], [4, 1, 1200], [4, 2, 2500], [1, 1, 1500], [1, 2, 2500]]);
  await db.exec(`insert into special_reductions (nom, min_matieres, pct) values ('Deux matières', 2, 10);
    insert into special_reductions (nom, pct, debut, fin) values ('Promo passée', 80, '2020-01-01', '2020-02-01')`);
  const r = await devis(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1 }, { matiere: 4, formule: 1 }]);
  assert.deepEqual([r.sous_total_xof, r.reduction, r.total_xof], [2700, "Deux matières", 2430]);
  assert.equal((await devis(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1 }])).total_xof, 1500);
  // Matière hors programme, prix envoyé, doublon, formats invalides.
  assert.equal((await devis(ELEVE, "scolaire", null, [{ matiere: 3, formule: 1 }])).erreur, "indisponible");
  assert.equal((await devis(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1, prix_xof: 5 }])).total_xof, 1500);
  for (const l of [[{ matiere: 1, formule: 1 }, { matiere: 1, formule: 2 }], [], {}, [{ matiere: "1;", formule: 1 }], [null]])
    assert.equal((await devis(ELEVE, "scolaire", null, l)).erreur, "invalide");
  await assert.rejects(db.exec("insert into special_tarifs (formule_id, parcours, prix_xof) values (1, 'scolaire', 900)"), /unique/);
});

test("spécial : concours, matières vérifiées et spécialité du candidat", async () => {
  await assert.rejects(db.exec("insert into concours_matieres (concours_id, subject_id) values (3, 1)"), /source_requise/);
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 1, formule: 1 }])).erreur, "indisponible");
  await lire("select concours_rejoindre($1, 'infas')", [CANDIDAT]);
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 1, formule: 1 }])).total_xof, 3000);
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 3, formule: 1 }])).erreur, "indisponible");
  await db.exec("update parcours_concours set specialite_id = 1");
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 3, formule: 1 }])).total_xof, 2000);
  assert.equal((await devis(CANDIDAT, "concours", 1, [{ matiere: 2, formule: 1 }])).erreur, "indisponible");
});

test("spécial : achat, agent automatique, coexistence, sans aucun droit Premium", async () => {
  const lignes = [{ matiere: 1, formule: 1 }, { matiere: 4, formule: 1 }];
  assert.equal((await commander(ELEVE, "scolaire", null, lignes, 5)).erreur, "prix_change");
  const c = await commander(ELEVE, "scolaire", null, lignes, 2700);
  assert.deepEqual([c.statut, c.montant], ["a_payer", 2700]);
  assert.equal((await droits(ELEVE)).length, 0);
  assert.equal(await confirmer(c.paiement, 2700, "SUCCESS", "s1"), "processed");
  assert.equal(await confirmer(c.paiement, 2700, "SUCCESS", "s1"), "already_processed");
  assert.deepEqual((await droits(ELEVE)).map((d) => [d.matiere, d.etat, d.agent]),
    [["Histoire-Géographie", "actif", "ATHENA"], ["Mathématiques", "actif", "NEWTON"]]);
  assert.equal((await un("select current_tier($1) t", [ELEVE])).t, "gratuit");
  // Aucune commission sur LEI Spécial sans décision du propriétaire.
  assert.equal((await un("select count(*)::int n from referral_commissions")).n, 0);
  await payer(ELEVE, 1, 1000);
  assert.equal((await un("select current_tier($1) t", [ELEVE])).t, "standard");
  assert.equal((await droits(ELEVE)).length, 2);
  // Un prix modifié ensuite ne change pas ce qui a été payé.
  await db.exec("update special_tarifs set prix_xof = 9000");
  assert.equal((await un("select prix_xof p from special_abonnements where subject_id = 1")).p, 1500);
  await assert.rejects(db.exec("update special_agents set agent_id = 'midas'"), /Agent non autorisé/);
});

test("spécial : renouvellement à la suite, expiration isolée, aucune donnée effacée", async () => {
  const acheter = async (m: number, prix: number) => {
    const c = await commander(ELEVE, "scolaire", null, [{ matiere: m, formule: 1 }], prix);
    assert.equal(await confirmer(c.paiement, prix), "processed");
  };
  await acheter(1, 1500);
  await acheter(1, 1500);
  await acheter(2, 1200);
  const [a, b] = await lire("select debut, fin from special_abonnements where subject_id = 1 order by debut");
  assert.equal(+b.debut, +a.fin);
  await db.exec("update special_abonnements set debut = now() - interval '9 days', fin = now() - interval '1 day' where subject_id = 2");
  const d = await droits(ELEVE);
  assert.deepEqual(d.map((x) => [x.matiere, x.etat]).sort(), [["Français", "expire"], ["Mathématiques", "a_venir"], ["Mathématiques", "actif"]].sort());
  await acheter(2, 1200);
  assert.ok((await droits(ELEVE)).some((x) => x.matiere === "Français" && x.etat === "actif"));
  assert.equal((await droits(ELEVE)).length, 4);
});

test("spécial : paiement avec le solde, total ou partiel, et remboursement", async () => {
  await db.query("insert into payments (id, parent_id, plan_id, provider, amount_xof) values ($1, $2, 1, 'saspay', 1000)", [ID(9), ELEVE]);
  await db.query("insert into referral_commissions (payment_id, referrer_id, base_xof, amount_xof, available_at) values ($1, $2, 1000, 2000, now())", [ID(9), PARRAIN]);
  const c = await commander(PARRAIN, "scolaire", null, [{ matiere: 1, formule: 1 }], 1500, true);
  assert.equal(c.statut, "active");
  assert.equal(Number((await solde()).balance_xof), 500);
  const p = await commander(PARRAIN, "scolaire", null, [{ matiere: 2, formule: 1 }], 1200, true);
  assert.deepEqual([p.statut, p.montant], ["a_payer", 700]);
  assert.equal(Number((await solde()).balance_xof), 0);
  await confirmer(p.paiement, 700);
  const annuler = async (id: string, m = "Remboursé") => (await un("select special_annuler($1, $2) r", [id, m])).r;
  assert.equal(await annuler(p.paiement, ""), "motif");
  assert.equal(await annuler(p.paiement), "ok");
  assert.equal(await annuler(p.paiement), "deja_annulee");
  assert.equal(Number((await solde()).balance_xof), 500);
  assert.deepEqual((await droits(PARRAIN)).map((d) => d.etat).sort(), ["actif", "annule"]);
  // Commission d'une vente spéciale, si le propriétaire l'autorise, puis annulée avec la vente.
  await db.exec("update referral_settings set eligible = true, commission_pct = 10 where tier = 'special'");
  const v = await commander(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1 }], 1500);
  await confirmer(v.paiement, 1500);
  assert.equal(Number((await solde()).balance_xof), 650);
  await annuler(v.paiement);
  assert.equal(Number((await solde()).balance_xof), 500);
});

test("spécial : vente fermée, abonnement général exigé et accès navigateur interdits", async () => {
  const l = [{ matiere: 1, formule: 1 }];
  await db.exec("update special_config set vente_ouverte = false");
  assert.equal((await commander(ELEVE, "scolaire", null, l, 1500)).erreur, "ferme");
  await db.exec("update special_config set vente_ouverte = true, abonnement_general_requis = true");
  assert.equal((await commander(ELEVE, "scolaire", null, l, 1500)).erreur, "general_requis");
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const t of ["special_config", "special_tarifs", "special_commandes", "special_abonnements", "special_agents", "referral_refus", "referral_commissions", "referral_payouts"])
      await assert.rejects(db.query(`select * from ${t}`), /permission denied/, t);
    for (const f of [`special_devis('${ELEVE}','scolaire',null,'[]')`, `special_commander('${ELEVE}','scolaire',null,'[]',1,true,'saspay')`,
      `special_activer('${ID(9)}')`, `special_annuler('${ID(9)}','test')`, `paiement_general_creer('${ELEVE}','${ELEVE}',1,200,true,'saspay')`, `special_droits('${ELEVE}')`])
      await assert.rejects(db.query(`select ${f}`), /permission denied/, f);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await assert.rejects(db.exec("insert into special_abonnements (client_id) values (null)"), /permission denied/);
  await assert.rejects(db.exec("update special_commandes set total_xof = 200"), /permission denied/);
  await assert.rejects(db.query("select special_activer($1)", [ID(9)]), /permission denied/);
  assert.equal((await commander(ELEVE, "scolaire", null, l, 1500)).erreur, "general_requis");
});

test("spécial : l'affichage calcule comme la base et n'envoie ni prix ni agent", async () => {
  for (const [s, m] of [[0, 1000], [-50, 1000], [403, 1000], [5000, 1000], [100, 200], [7, 1005]])
    assert.equal(creditPartiel(s, m), (await un("select credit_partiel($1, $2) c", [s, m])).c, `${s}/${m}`);
  assert.deepEqual(lireDemande({ parcours: "scolaire", concoursId: 4, agent: "nova", lignes: [{ matiere: 1, formule: 2, prix_xof: 5 }] }),
    { parcours: "scolaire", concoursId: null, lignes: [{ matiere: 1, formule: 2 }] });
  for (const d of [null, {}, { parcours: "concours", lignes: [{ matiere: 1, formule: 1 }] }, { parcours: "scolaire", lignes: [] }, { parcours: "scolaire", lignes: [null] }])
    assert.equal(lireDemande(d), null);
});

test("renouvellement : les jours restants de l'enfant s'ajoutent, sans toucher aux autres", async () => {
  const jours = async (id: string, tier = "standard") => (await un(
    "select coalesce(round(extract(epoch from max(ends_at) - now()) / 86400), 0)::int j from subscriptions where parent_id = $1 and tier = $2", [id, tier])).j;
  const parentPaie = async (enfant: string, plan = 1, montant = 1000) => {
    const { id } = await un("insert into payments (parent_id, student_id, plan_id, provider, amount_xof) values ($1, $2, $3, 'saspay', $4) returning id", [PARENT, enfant, plan, montant]);
    assert.equal(await confirmer(id, montant, "SUCCESS", `r-${id}`), "processed");
    assert.equal(await confirmer(id, montant, "SUCCESS", `r-${id}`), "already_processed");
  };
  await parentPaie(ENFANT);
  assert.equal(await jours(ENFANT), 30);
  await parentPaie(ENFANT);
  assert.equal(await jours(ENFANT), 60);
  // Les périodes se suivent exactement, sans chevauchement.
  const [a, b] = await lire("select starts_at, ends_at from subscriptions where parent_id = $1 order by starts_at", [ENFANT]);
  assert.equal(+b.starts_at, +a.ends_at);
  // Un deuxième enfant et une autre offre démarrent tout de suite.
  await db.query("insert into profiles (id, role, level_id, parent_id) values ($1, 'student', 1, $2)", [ID(7), PARENT]);
  await parentPaie(ID(7));
  assert.equal(await jours(ID(7)), 30);
  await parentPaie(ENFANT, 2, 2000);
  assert.equal(await jours(ENFANT, "premium"), 30);
  // L'élève qui paie lui-même prolonge aussi ; un abonnement expiré repart d'aujourd'hui.
  await payer(ENFANT, 1, 1000);
  assert.equal(await jours(ENFANT), 90);
  await payer(ELEVE, 1, 1000);
  await payer(ELEVE, 1, 1000);
  assert.equal(await jours(ELEVE), 60);
  await db.query("update subscriptions set starts_at = now() - interval '40 days', ends_at = now() - interval '2 days' where parent_id = $1", [ID(7)]);
  await parentPaie(ID(7));
  assert.equal(await jours(ID(7)), 30);
  // Activation manuelle sur le compte parent, puis achat pour un enfant déjà couvert par la famille.
  const { id } = await un("insert into payments (parent_id, plan_id, provider, amount_xof) values ($1, 2, 'manuel-wave', 2000) returning id", [PARENT]);
  assert.equal((await un("select activate_subscription($1) r", [id])).r, "active");
  await parentPaie(ID(7), 2, 2000);
  assert.equal(await jours(ID(7), "premium"), 60);
});

test("zones : chaque endroit a son agent et ses cours, sans aucun mélange", async () => {
  await db.exec(`
    alter table levels add position int default 1; alter table ai_agents add min_tier access_tier not null default 'gratuit';
    update ai_agents set min_tier = 'standard' where id in ('newton', 'sofia', 'hermes');
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int not null references levels(id),
      subject_id int references subjects(id), chapter text, title text not null, kind text not null default 'cours', keywords text,
      body text not null, source text, active boolean not null default true, created_at timestamptz not null default now(),
      access_tier access_tier not null default 'gratuit');
    create function search_knowledge_for_tier(p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit')
      returns table(id uuid, title text, kind text, extrait text) language sql as 'select null::uuid, null::text, null::text, null::text where false';`);
  await db.exec(sql("20270111_cours_clair.sql"));
  const agent = async (u: string, espace: string, concours: number | null = null, matiere: number | null = null) =>
    (await un("select lei_aiguiller($1, $2, $3, $4) a", [u, espace, concours, matiere])).a;
  const cours = async (u: string, espace: string, concours: number | null = null, matiere: number | null = null) =>
    (await lire("select title from lei_cours($1, $2, $3, $4, 'cours sur les fractions', 5)", [u, espace, concours, matiere])).map((r) => r.title).sort();

  // Même mot « fractions » partout : seul l'endroit fait la différence.
  const contenu = "Une leçon fictive sur les fractions, assez longue pour être lue.";
  const l = (id: string, plus: object) => ({ id, level_ids: [], concours_ids: [], genre: "cours", offre: "gratuit", contenu, source: "Auteur fictif", titre: id, ...plus });
  const valider = async (lecons: object[]) => {
    await un("select clair_importer('fichier', $1::jsonb)", [JSON.stringify(lecons)]);
    const e = (await un("select clair_etat() e")).e.filter((x: any) => x.statut !== "identique");
    return (await un("select clair_valider($1::jsonb, $2) n", [JSON.stringify(e), ADMIN])).n;
  };
  // 2 = INFAS (programme fictif vérifié : mathématiques), 1 = CAFOP (français), 3 = ENA (rien de vérifié).
  assert.equal(await valider([
    l("ecole-d-maths", { level_ids: [1], subject_id: 1 }), l("ecole-d-francais", { level_ids: [1], subject_id: 2 }),
    l("ecole-a", { level_ids: [2], subject_id: 2 }), l("infas-maths", { concours_ids: [2], subject_id: 1 }), l("cafop-francais", { concours_ids: [1], subject_id: 2 }),
  ]), 5);
  for (const faux of [{ concours_ids: [3], subject_id: 1 }, { concours_ids: [1], subject_id: 1 }])
    await assert.rejects(valider([l("hors-programme", faux)]), /MATIERE_HORS_CONCOURS/);
  await assert.rejects(valider([l("melange", { level_ids: [1], concours_ids: [2], subject_id: 1 })]), /clair_une_zone/);
  await assert.rejects(db.query("insert into ai_knowledge (level_id, concours_id, title, body) values (1, 2, 'x', 'y')"), /une_zone/);

  // École : ATHENA, tous les cours de la classe, aucun cours de concours ni d'une autre classe.
  assert.equal(await agent(ELEVE, "scolaire"), "athena");
  assert.deepEqual(await cours(ELEVE, "scolaire"), ["ecole-d-francais", "ecole-d-maths"]);
  // Offre gratuite : ATHENA garde la matière. Offre Standard : NEWTON, avec les cours de maths seulement.
  assert.equal(await agent(ELEVE, "scolaire", null, 1), "athena");
  await payer(ELEVE, 1, 1000);
  assert.deepEqual([await agent(ELEVE, "scolaire", null, 1), await agent(ELEVE, "scolaire", null, 2), await agent(ELEVE, "scolaire", null, 4)], ["newton", "sofia", "athena"]);
  assert.deepEqual(await cours(ELEVE, "scolaire", null, 1), ["ecole-d-maths"]);
  // Un abonnement spécial ouvre le spécialiste de sa matière, et pas les autres.
  const d = await devis(ENFANT, "scolaire", null, [{ matiere: 1, formule: 1 }]);
  const achat = await commander(ENFANT, "scolaire", null, [{ matiere: 1, formule: 1 }], d.total_xof);
  await confirmer(achat.paiement, achat.montant);
  assert.deepEqual([await agent(ENFANT, "scolaire", null, 1), await agent(ENFANT, "scolaire", null, 2)], ["newton", "athena"]);

  // Concours : le tuteur du concours rejoint, et seulement ses cours.
  await db.query("update parcours_concours set actif = false where candidat_id = $1", [CANDIDAT]);
  assert.equal(await agent(CANDIDAT, "concours", 2), null);
  assert.deepEqual(await cours(CANDIDAT, "concours", 2), []);
  assert.equal((await un("select concours_rejoindre($1, 'infas') r", [CANDIDAT])).r, "ok");
  assert.deepEqual([await agent(CANDIDAT, "concours", 2), await agent(CANDIDAT, "concours"), await agent(CANDIDAT, "concours", 1)], ["naya", "victor", null]);
  assert.deepEqual(await cours(CANDIDAT, "concours", 2), ["infas-maths"]);
  assert.deepEqual([await cours(CANDIDAT, "concours", 1), await cours(CANDIDAT, "concours"), await cours(CANDIDAT, "scolaire")], [[], [], []]);
  // Un endroit inconnu ou mélangé ne donne ni agent ni cours.
  for (const [e, c] of [["administration", null], ["scolaire", 2], ["", null]] as const)
    assert.deepEqual([await agent(ELEVE, e, c), await cours(ELEVE, e, c)], [null, []], e);

  const z = (await un("select lei_zones() z")).z;
  assert.deepEqual(z.concours.filter((c: any) => c.lecons).map((c: any) => [c.agent, c.lecons]), [["educa", 1], ["naya", 1]]);
  assert.deepEqual(z.matieres.map((m: any) => [m.nom, m.agent]), [["Anglais", "hermes"], ["Français", "sofia"], ["Histoire-Géographie", "athena"], ["Mathématiques", "newton"]]);
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const q of [`lei_aiguiller('${ELEVE}','scolaire',null,null)`, `lei_cours('${ELEVE}','scolaire',null,null,'x')`, "lei_zones()", "chercher_fiches(1,null,null,'x',3,'premium')"])
      await assert.rejects(db.query(`select ${q}`), /permission denied/, q);
    await db.exec("reset role");
  }
});

test("catalogue prépa : verrou, ouverture, vente et alertes décidés par la base", async () => {
  await db.exec(`
    alter table levels add position int default 1; alter table ai_agents add min_tier access_tier not null default 'gratuit',
      add ready boolean not null default false, add enabled boolean not null default false;
    create table ai_knowledge (id uuid primary key default gen_random_uuid(), level_id int not null references levels(id),
      subject_id int references subjects(id), chapter text, title text not null, kind text not null default 'cours', keywords text,
      body text not null, source text, active boolean not null default true, created_at timestamptz not null default now(),
      access_tier access_tier not null default 'gratuit');
    create function search_knowledge_for_tier(p_level_id integer, p_question text, p_limit integer default 3, p_tier text default 'gratuit')
      returns table(id uuid, title text, kind text, extrait text) language sql as 'select null::uuid, null::text, null::text, null::text where false';`);
  await db.exec(sql("20270111_cours_clair.sql"));
  await lire("select concours_rejoindre($1, 'infas')", [CANDIDAT]);
  const avant = await lire("select * from special_tarifs order by id");
  await db.exec(sql("20270113_catalogue_prepa.sql"));

  // Recensement : intitulés séparés, sources, brouillons jamais publiés, rien d'écrasé.
  assert.deepEqual(await lire("select * from special_tarifs order by id"), avant);
  assert.equal((await un("select count(*)::int n from concours where publie")).n, 19);
  assert.deepEqual((await lire("select slug from concours where not publie order by slug")).map((c) => c.slug), ["arstm", "enca", "infpa", "infs", "injs", "istc"]);
  assert.equal((await un("select count(*)::int n from concours where nom_prepa !~ '^Prépa ' or (publie and (categorie_id is null))")).n, 0);
  assert.equal((await un("select count(*)::int n from concours where publie and source_url is null and slug <> 'police-nationale'")).n, 0);
  const cafop = await un("select nom, source_url from concours where slug = 'cafop'");
  assert.equal(cafop.source_url, "https://exemple.test");
  assert.match(cafop.nom, /^CAFOP/);

  const etat = async (slug: string) => un("select e.* from prepa_etats() e join concours c on c.id = e.concours_id where c.slug = $1", [slug]);
  const rejoindre = async (u: string, slug: string) => (await un("select concours_rejoindre($1, $2) r", [u, slug])).r;
  assert.equal((await un("select count(*)::int n from prepa_etats() where disponible")).n, 0);

  // Verrouillé : aucune inscription, aucune vente, mais le parcours existant est conservé.
  await db.exec("update concours_reglages set max_parcours = 5");
  assert.equal(await rejoindre(ELEVE, "infas"), "indisponible");
  assert.equal(await rejoindre(CANDIDAT, "infas"), "ok");
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 1, formule: 1 }])).erreur, "indisponible");
  assert.equal((await commander(CANDIDAT, "concours", 2, [{ matiere: 1, formule: 1 }], 3000)).erreur, "indisponible");
  assert.ok((await devis(ELEVE, "scolaire", null, [{ matiere: 1, formule: 1 }])).total_xof > 0);
  await db.query("insert into prepa_alertes (profil_id, concours_id) values ($1, 2)", [ELEVE]);

  // L'accord de l'administrateur seul ne suffit pas ; chaque condition compte.
  await db.exec("update concours set organisme = 'INFAS', epreuves = 'Écrit', prepa_ouverte = true where id = 2");
  for (const [manque, action] of [
    ["ressources", "insert into ai_knowledge (concours_id, subject_id, title, body) values (2, 1, 'a', 'b'), (2, 3, 'a', 'b')"],
    ["programme", "update concours set programme_valide_le = now() where id = 2"],
    ["tuteur", "update ai_agents set ready = true, enabled = true where id = 'naya'"],
  ]) {
    const e = await etat("infas");
    assert.deepEqual([e.controles[manque], e.disponible], [false, false], manque);
    await db.exec(action);
  }
  assert.equal((await etat("infas")).disponible, true);
  assert.equal(await rejoindre(ELEVE, "infas"), "ok");
  assert.equal((await un("select count(*)::int n from prepa_alertes")).n, 0);
  assert.equal((await devis(CANDIDAT, "concours", 2, [{ matiere: 1, formule: 1 }])).total_xof, 3000);

  // Concours officiel clôturé : la préparation reste ouverte.
  await db.exec("insert into concours_sessions (concours_id, libelle, statut, source_url, verifie_le) values (2, 'Session test', 'cloture', 'https://exemple.test', current_date)");
  assert.equal((await etat("infas")).disponible, true);
  // Tout retrait reverrouille aussitôt, et un programme modifié doit être validé de nouveau.
  for (const [retrait, retour] of [
    ["update ai_knowledge set active = false where subject_id = 3", "update ai_knowledge set active = true"],
    ["update ai_agents set enabled = false where id = 'naya'", "update ai_agents set enabled = true where id = 'naya'"],
    ["update concours set agent_id = 'victor' where id = 2; update ai_agents set ready = true, enabled = true where id = 'victor'", "update concours set agent_id = 'naya' where id = 2"],
    ["update concours set epreuves = 'Oral' where id = 2", "update concours set programme_valide_le = now() where id = 2"],
  ]) {
    await db.exec(retrait);
    assert.equal((await etat("infas")).disponible, false, retrait);
    await db.exec(retour);
    assert.equal((await etat("infas")).disponible, true, retour);
  }

  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    for (const q of ["select * from prepa_etats()", "select * from prepa_alertes", "select * from concours_veille", "select * from concours_categories",
      "update concours set prepa_ouverte = true", `insert into prepa_alertes (profil_id, concours_id) values ('${ELEVE}', 1)`])
      await assert.rejects(db.query(q), /permission denied/, q);
    await db.exec("reset role");
  }
});

test("niveaux : prix, départ immédiat du Premium et jours Standard conservés", async () => {
  await db.exec(`delete from special_tarifs; delete from special_formules;
    insert into special_formules (nom, duree_jours, seances, minutes, questions_jour) values ('Spécial hebdomadaire', 7, 3, 45, 3), ('Spécial mensuel', 30, 12, 45, 3);
    insert into special_tarifs (formule_id, parcours, prix_xof) select id, 'scolaire', case duree_jours when 7 then 530 else 1500 end from special_formules;
    create table inscription_choix (student_id uuid, matieres int[]);
    alter table special_abonnements add column niveau text not null default 'standard';`);
  await db.exec(sql("20270127_special_niveaux.sql"));
  const catalogue = await lire("select formule_id, formule, niveau, prix_xof, questions_jour from special_catalogue($1, 'scolaire', null) where subject_id = 1 order by prix_xof", [ELEVE]);
  assert.deepEqual(catalogue.map((l) => [l.formule, l.niveau, l.prix_xof]), [["Standard, 1 semaine", "standard", 530], ["Premium, 1 semaine", "premium", 900],
    ["Standard, 1 mois", "standard", 1500], ["Premium, 1 mois", "premium", 2500]]);
  assert.ok(catalogue.every((l) => l.questions_jour === (l.niveau === "premium" ? 20 : 10)));
  const acheter = async (nom: string) => {
    const l = catalogue.find((x) => x.formule === nom);
    const r = await commander(ELEVE, "scolaire", null, [{ matiere: 1, formule: l.formule_id }], l.prix_xof);
    assert.equal(await confirmer(r.paiement, l.prix_xof), "processed");
  };
  const jours = async () => (await lire("select niveau, etat, round(extract(epoch from debut - now()) / 86400)::int de, round(extract(epoch from fin - now()) / 86400)::int a from special_droits($1) order by id", [ELEVE]))
    .map((d) => [d.niveau, d.etat, d.de, d.a]);
  await acheter("Standard, 1 mois");
  assert.deepEqual(await jours(), [["standard", "actif", 0, 30]]);
  await acheter("Premium, 1 semaine");
  assert.deepEqual(await jours(), [["standard", "actif", 0, 37], ["premium", "actif", 0, 7]], "7 jours Premium, puis les 30 jours Standard");
  await acheter("Standard, 1 semaine");
  assert.deepEqual((await jours())[2], ["standard", "a_venir", 37, 44]);
  const [eleve] = (await un("select classe_liste(1) l")).l.filter((e: any) => e.id === ELEVE);
  assert.deepEqual([eleve.actives, eleve.premium], [[1], [1]]);
  for (const role of ["anon", "authenticated"]) assert.equal((await un(`select has_function_privilege('${role}', 'special_catalogue(uuid,text,integer)', 'execute') p`)).p, false);
});
