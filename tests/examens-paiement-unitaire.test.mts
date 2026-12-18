import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const fichier = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const migration = (f: string) => fichier(`supabase/migrations/${f}.sql`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("achat d’un examen : montant et référence exacts, classe, plage horaire, gratuit, replay et sandbox isolé", async () => {
  const db = new PGlite();
  const [GRATUIT, PREMIUM, AUTRE, PARENT, AUTRE_PARENT] = [1, 2, 3, 4, 5].map(id);
  const row = async (q: string, p: any[] = []) => (await db.query<any>(q,p)).rows[0];
  const run = async (q: string, p: any[] = []) => await db.query(q,p);
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create type access_tier as enum ('gratuit','standard','premium');
      create table levels (id int primary key, name text); insert into levels values (1,'3e'),(2,'Tle D');
      create table subjects (id int primary key,name text); insert into subjects values (1,'Mathématiques');
      create table chapters (id int primary key);
      create table profiles (id uuid primary key, role text not null, level_id int, full_name text not null, parent_id uuid);
      insert into profiles values ('${GRATUIT}','student',1,'Élève gratuit','${PARENT}'),('${PREMIUM}','student',1,'Élève premium','${PARENT}'),
        ('${AUTRE}','student',2,'Autre classe','${AUTRE_PARENT}'),('${PARENT}','parent',1,'Parent',null),('${AUTRE_PARENT}','parent',1,'Parent non lié',null);
      create function public.current_tier(x uuid) returns public.access_tier language sql immutable as
        $$ select (case when x = '${PREMIUM}'::uuid then 'premium' else 'gratuit' end)::public.access_tier $$;
      create table tier_limits (tier access_tier primary key, quizzes_per_day int);
      create table quiz_questions (id uuid primary key default gen_random_uuid(), chapter_id int not null references chapters(id),
        question text not null, choices jsonb not null, correct_index int not null, explanation text, published boolean not null default false);
      create table quiz_attempts (id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles(id),
        chapter_id int not null references chapters(id), score int not null, total int not null, created_at timestamptz not null default now());
      create table special_abonnements (client_id uuid,parcours text,subject_id int,debut timestamptz,fin timestamptz,annule_le timestamptz);
      create table boite_messages (id uuid primary key default gen_random_uuid(),user_id uuid,cle text,titre text,texte text,lien text,
        created_at timestamptz default now(),lu_le timestamptz, unique(user_id,cle));
    `);
    for (const nom of ["20270117_quiz","20270118_examens_blancs"]) await db.exec(migration(nom));
    await db.exec("alter table public.quiz add column lecon text, add column lecon_no smallint");
    for (const nom of ["20270228_devoirs_notes_ponderees","20270302_examens_paiement_unitaire"]) await db.exec(migration(nom));
    const questions = JSON.stringify(Array.from({length:10}, (_,i) => ({question:`Question ${i}`,choix:["A","B"],correct:0})));
    const creer = async (grand: boolean, futur = false) => {
      const { id: quiz } = await row(`select quiz_enregistrer(null,'Titre test',1,1,$1::jsonb,25,$2,$3,'premium') id`,
        [grand ? "[]" : questions, grand, grand ? "Un sujet fictif vraiment assez long." : null]);
      assert.equal((await row("select prix_unitaire_xof from quiz where id=$1",[quiz])).prix_unitaire_xof, grand ? 200 : null);
      if (!grand) await assert.rejects(run("update quiz set prix_unitaire_xof=200 where id=$1",[quiz]), /check constraint/);
      await run(`select examen_lancer($1,now() + $2::interval,now() + interval '1 day',
        'Ne pas annoncer ce texte https://wa.me/2250700000000',$3)`,[quiz,futur ? "1 hour" : "-1 hour",grand ? "https://wa.me/2250700000000" : null]);
      return quiz;
    };
    const grandFutur = await creer(true, true);
    const grand = await creer(true);
    const classique = await creer(false);
    const get = async (e: string,q: string,f="saspay") => (await row("select examen_acces_sujet($1,$2,$3) ok",[e,q,f])).ok;
    const commencer = (e: string,q: string,f="saspay") => row("select * from examen_commencer_avec_paiement($1,$2,$3)",[e,q,f]);
    const payer = (e: string,q: string,f="saspay") => row("select * from examen_paiement_commencer($1,$2,$3)",[e,q,f]);
    const attacher = (c: string,ref: string) => run("update examen_paiements set ref_checkout=$2 where id=$1",[c,ref]);
    const confirmer = async (c: string, ref: string,montant: number, tx: string | null, etat="confirme", f="saspay") =>
      (await row("select examen_paiement_confirmer($1,$2,$3,$4,$5,$6) ok",[c,ref,f,montant,etat,tx])).ok;
    assert.equal(await get(PREMIUM,classique),true);
    assert.equal(await get(GRATUIT,classique),false);
    assert.equal(await get(PREMIUM,grand),false,"l'abonnement ne remplace pas le billet");
    assert.equal(await get(GRATUIT,grand),false);
    assert.equal(await payer(AUTRE,grand),undefined);
    assert.equal(await payer(PARENT,grand),undefined);
    assert.equal(await payer(PREMIUM,classique),undefined,"un examen blanc ne se vend jamais à l’unité");
    assert.equal((await commencer(PREMIUM,classique)).status,"ok");
    const devoir = await row(`select quiz_enregistrer_avec_devoir(null,
      'Devoir test',1,1,$1::jsonb,null,false,null,'premium',true,null,null) id`,[questions]);
    await run("update quiz set published=true where id=$1",[devoir.id]);
    const quiz = await row("select quiz_enregistrer(null,'Quiz réservé',1,1,$1::jsonb,null,false,null,'premium') id",[questions]);
    await run("update quiz set published=true where id=$1",[quiz.id]);
    await run("select messages_non_lus($1)",[GRATUIT]);
    await run("select messages_non_lus($1)",[GRATUIT]);
    const annonce = (await run("select titre, texte, lien from boite_messages where user_id=$1",[GRATUIT])).rows as any[];
    assert.equal(annonce.length,4,"2 grands examens, 1 blanc et 1 devoir, mais pas le quiz réservé");
    assert.equal(annonce.filter(m=>m.texte.includes("200 FCFA")).length,2);
    assert.equal(annonce.filter(m=>m.titre.startsWith("Nouveau devoir")).length,1);
    assert.ok(annonce.every(m=>!/wa\.me|sujet fictif|Ne pas annoncer|Question/.test(m.texte)));

    await run("select messages_non_lus($1)",[AUTRE]);
    assert.equal((await run("select * from boite_messages where user_id=$1",[AUTRE])).rows.length,0);
    const c = await payer(GRATUIT,grand);
    assert.equal(c.montant,200);
    assert.equal(c.nouveau,true);
    assert.equal((await payer(GRATUIT,grand)).nouveau,false);
    assert.equal(await get(GRATUIT,grand),false);
    await attacher(c.commande_id,id(20));
    assert.equal(await confirmer(c.commande_id,id(21),200,id(30)),false);
    assert.equal(await confirmer(c.commande_id,id(20),100,id(30)),false);
    assert.equal(await confirmer(c.commande_id,id(20),200,null),false);
    assert.equal(await get(GRATUIT,grand),false);
    assert.equal(await confirmer(c.commande_id,id(20),200,id(30)),true);
    assert.equal(await confirmer(c.commande_id,id(20),200,id(30)),true,"rejeu idempotent");
    assert.equal(await confirmer(c.commande_id,id(20),200,null,"echec"),false,"le succès reste acquis");
    assert.equal(await get(GRATUIT,grand),true);
    assert.equal(await get(PREMIUM,grand),false);
    assert.equal(await get(GRATUIT,grandFutur),false);
    const s = await payer(PREMIUM,grand,"saspay_sandbox");
    await attacher(s.commande_id,id(22));
    assert.equal(await confirmer(s.commande_id,id(22),200,id(32),"confirme","saspay_sandbox"),true);
    assert.equal(await get(PREMIUM,grand),false,"aucun achat de test n'ouvre la production");
    assert.equal(await get(PREMIUM,grand,"saspay_sandbox"),true);
    const b = await payer(GRATUIT,grandFutur);
    await attacher(b.commande_id,id(24));
    await assert.rejects(confirmer(b.commande_id,id(24),200,id(30)), /duplicate key/);
    assert.equal(await confirmer(b.commande_id,id(24),200,id(34)),true);
    assert.equal(await get(GRATUIT,grandFutur),false,"rien à lire avant l'ouverture même payé");
    await assert.rejects(run("update quiz set prix_unitaire_xof=300 where id=$1",[grandFutur]), /garder/);
    const grandParent = await creer(true);
    const grandEchec = await creer(true);
    await db.exec(migration("20270307_examens_payes_parents"));
    assert.equal((await row("select payeur_id from examen_paiements where id=$1",[c.commande_id])).payeur_id,GRATUIT,
      "les reçus élève historiques restent privés à l’élève");
    const reserver = (payeur:string, eleve:string, examen:string) =>
      row("select * from examen_paiement_reserver($1,$2,$3,'saspay')",[payeur,eleve,examen]);
    const catalogue = (parent:string, eleve:string) =>
      run("select * from examens_achetables_parent($1,$2,'saspay')",[parent,eleve]);
    const statut = async (parent:string, eleve:string, examen:string) =>
      (await catalogue(parent,eleve)).rows.find((r:any)=>r.examen===examen)?.etat;
    assert.equal((await catalogue(AUTRE_PARENT,GRATUIT)).rows.length,0);
    assert.equal((await catalogue(GRATUIT,GRATUIT)).rows.length,0);
    assert.equal(await reserver(AUTRE_PARENT,GRATUIT,grandParent),undefined,"un parent inconnu ne peut pas payer");
    assert.equal(await reserver(PARENT,AUTRE,grandParent),undefined,"identifiant d'enfant forgé");
    assert.equal(await reserver(AUTRE_PARENT,AUTRE,grandParent),undefined,"enfant lié mais dans une autre classe");
    assert.equal(await reserver(PARENT,GRATUIT,classique),undefined,"pas d'achat de blanc");
    assert.equal(await statut(PARENT,GRATUIT,grandParent),"a_regler");

    const billet = await reserver(PARENT,GRATUIT,grandParent);
    assert.equal(billet.nouveau,true);
    assert.equal(billet.montant,200);
    assert.equal(await statut(PARENT,GRATUIT,grandParent),"mon_paiement");
    assert.equal((await reserver(PARENT,GRATUIT,grandParent)).commande_id,billet.commande_id,"reprise même parent");
    assert.equal((await reserver(GRATUIT,GRATUIT,grandParent)).commande_id,null,"pas de session partagée ni d'achat en double");
    assert.equal(await payer(GRATUIT,grandParent),undefined,"compatibilité élève sans fuite du reçu");
    assert.equal(await get(GRATUIT,grandParent),false);
    await attacher(billet.commande_id,id(40));
    assert.equal(await confirmer(billet.commande_id,id(40),200,id(41)),true);
    assert.equal(await get(GRATUIT,grandParent),true);
    assert.equal(await get(PREMIUM,grandParent),false);
    assert.equal(await get(PARENT,grandParent),false,"le parent ne compose pas");
    assert.equal(await statut(PARENT,GRATUIT,grandParent),"confirme");
    const recu = await row("select payeur_id,eleve_id from examen_paiements where id=$1",[billet.commande_id]);
    assert.deepEqual(recu,{payeur_id:PARENT,eleve_id:GRATUIT});
    assert.equal((await reserver(GRATUIT,GRATUIT,grandParent)).commande_id,null);

    const essai0 = await reserver(PREMIUM,PREMIUM,grandEchec);
    assert.equal(await statut(PARENT,PREMIUM,grandEchec),"en_cours");
    assert.equal((await reserver(PARENT,PREMIUM,grandEchec)).commande_id,null);
    await attacher(essai0.commande_id,id(42));
    assert.equal(await confirmer(essai0.commande_id,id(42),200,null,"echec"),true);
    assert.equal((await reserver(PARENT,PREMIUM,grandEchec)).nouveau,true,"le parent peut retenter après échec élève");
    await run("update profiles set parent_id=null where id=$1",[PREMIUM]);
    assert.equal(await reserver(PARENT,PREMIUM,grandEchec),undefined,"un lien rompu est revérifié");
    assert.equal((await catalogue(PARENT,PREMIUM)).rows.length,0);

    await db.exec(migration("20270312_examens_tarif_250_verrou_horaire"));
    const parentLien = async (p: string, e: string) => run("select * from examens_achetables_parent_v2($1,$2,'saspay')",[p,e]);
    const peutContinuer = async (c: string,p: string) =>
      (await row("select examen_paiement_peut_continuer($1,$2) ok",[c,p])).ok;
    const q = (await row("select quiz_enregistrer(null,'Grand test',1,1,'[]'::jsonb,180,true,'Un sujet fictif vraiment assez long.','premium') id")).id;
    const dates = (await row("select (now()-interval '2 minutes')::text debut,(now()+interval '178 minutes')::text fin,(now()+interval '5 minutes')::text fin_paiement"));
    await run("select examen_lancer($1,$2,$3,'','https://wa.me/2250700000000')",[q,dates.debut,dates.fin]);
    assert.equal((await row("select prix_unitaire_xof from quiz where id=$1",[q])).prix_unitaire_xof,250);
    assert.equal(await get(GRATUIT,grandParent),true,"l’achat historique reste valable au nouveau tarif");
    assert.equal(await reserver(PARENT,GRATUIT,grandFutur).then(r=>r?.etat_reservation),"confirme");
    assert.equal(await get(GRATUIT,grandFutur),false,"l’accès historique futur ne fuit pas");
    const historique = (await parentLien(PARENT,GRATUIT)).rows.find((r:any)=>r.examen===grandParent) as any;
    assert.equal(historique.montant,200);
    assert.equal(await reserver(PARENT,GRATUIT,classique),undefined);
    assert.equal((await parentLien(AUTRE_PARENT,GRATUIT)).rows.length,0);
    const reglages = async (ouvre: string, ferme: string, fin: string|null, pause: boolean) =>
      (await row("select examen_paiement_programmer($1,$2,$3,$4,$5) ok",[q,ouvre,ferme,fin,pause])).ok;
    assert.equal(await reglages(dates.debut,dates.fin,dates.fin_paiement,true),true);
    assert.equal(await reserver(PARENT,GRATUIT,q),undefined);
    assert.equal(await reserver(GRATUIT,GRATUIT,q),undefined);
    assert.equal(await reglages(dates.debut,dates.fin,dates.fin_paiement,false),true);
    const n = await reserver(PARENT,GRATUIT,q);
    assert.equal(n.montant,250);
    assert.equal(await peutContinuer(n.commande_id,PARENT),true);
    assert.equal(await peutContinuer(n.commande_id,AUTRE_PARENT),false);
    await attacher(n.commande_id,id(50));
    assert.equal(await reglages(dates.debut,dates.fin,dates.fin_paiement,true),true);
    assert.equal(await peutContinuer(n.commande_id,PARENT),false);
    assert.equal(await confirmer(n.commande_id,id(50),200,id(51)),false);
    assert.equal(await confirmer(n.commande_id,id(50),250,id(51)),true,"le verrou ne bloque pas le rapprochement");
    assert.equal(await get(GRATUIT,q),true,"le verrou de paiement ne verrouille pas le sujet");
    const futur = (await row("select (now()+interval '1 hour')::text debut,(now()+interval '4 hours')::text fin"));
    assert.equal(await reglages(futur.debut,futur.fin,null,false),true);
    assert.equal(await get(GRATUIT,q),false,"même après paiement, la nouvelle heure est respectée");
    assert.equal(await reserver(PREMIUM,PREMIUM,q),undefined,"heure future : pas d’achat");
    assert.equal((await reserver(PARENT,GRATUIT,q)).commande_id,n.commande_id,"pas de double débit après reprogrammation");
    assert.equal(await reglages(dates.debut,dates.fin,dates.fin_paiement,false),true);
    assert.equal(await get(GRATUIT,q),true);
    const second = await reserver(PREMIUM,PREMIUM,q);
    await attacher(second.commande_id,id(52));
    assert.equal(await confirmer(second.commande_id,id(52),250,id(53)),true);
    assert.equal(await get(PREMIUM,q),true);
    await db.exec(migration("20270313_examens_tarif_administrable"));
    const tarif = async (examen: string, valeur: number) =>
      (await row("select examen_tarif_administrer($1,$2) ok",[examen,valeur])).ok;
    const reserverMontantVu = (payeur: string, eleve: string, examen: string, vu: number) =>
      row("select * from examen_paiement_reserver_prix($1,$2,$3,'saspay',$4)",[payeur,eleve,examen,vu]);
    const q2 = (await row("select quiz_enregistrer(null,'Grand tarif',1,1,'[]'::jsonb,180,true,'Un sujet fictif vraiment assez long.','premium') id")).id;
    await run("select examen_lancer($1,$2,$3,'','https://wa.me/2250700000000')",[q2,dates.debut,dates.fin]);
    assert.equal(await tarif(q2,201),false);
    assert.equal(await tarif(classique,200),false);
    assert.equal((await reserverMontantVu(PREMIUM,PREMIUM,q2,249)),undefined);
    const avant = await reserverMontantVu(PARENT,GRATUIT,q2,250);
    assert.equal(avant.montant,250);
    assert.equal(await tarif(q2,200),true);
    assert.equal(await tarif(q,200),true);
    assert.equal(await get(GRATUIT,q),true,"un achat confirmé ne change pas de montant ni de droit");
    assert.equal(await peutContinuer(avant.commande_id,PARENT),true,"la tentative antérieure reste valable");
    assert.equal((await reserverMontantVu(PARENT,GRATUIT,q2,250)).commande_id,avant.commande_id);
    assert.equal(await reserverMontantVu(PREMIUM,PREMIUM,q2,250),undefined,"pas de changement de montant sur page périmée");
    assert.equal((await reserverMontantVu(PREMIUM,PREMIUM,q2,200)).montant,200,"nouvelle commande au montant affiché validé");
    await attacher(avant.commande_id,id(54));
    assert.equal(await confirmer(avant.commande_id,id(54),250,id(55)),true);
    assert.equal(await get(GRATUIT,q2),true);
    // On déplace l'horloge de la fenêtre en test, pas le paiement ni l'édition.
    await run("update quiz set ouvre_le=now()-interval '4 hours', ferme_le=now()-interval '1 hour' where id=$1",[q]);
    assert.equal(await get(GRATUIT,q),false,"fermeture commune");
    assert.equal(await get(PREMIUM,q),false,"même fermeture pour tout le monde");
    assert.equal(await peutContinuer(n.commande_id,PARENT),false);

    await run("update quiz set published=false where id=$1",[grand]); // verrou d’urgence, jamais une annulation de la vente
    assert.equal(await get(GRATUIT,grand),false);
    await db.exec("set role authenticated");
    await assert.rejects(payer(GRATUIT,grand),/permission denied/);
    await assert.rejects(reserver(PARENT,GRATUIT,grandParent),/permission denied/);
    await assert.rejects(catalogue(PARENT,GRATUIT),/permission denied/);
    await assert.rejects(run("select * from examen_paiements"),/permission denied/);
    await assert.rejects(tarif(q2,200),/permission denied/);
    await assert.rejects(reserverMontantVu(PREMIUM,PREMIUM,q2,200),/permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});

test("le parcours exam utilise la session vérifiée et ne réutilise pas les abonnements", () => {
  const helper=fichier("lib/paiement-examens.ts");
  assert.match(helper,/prix === 200/);
  assert.match(helper,/confirmation.amount !== commande.montant_xof/);
  assert.match(helper,/eq\("payeur_id", payeur\)/);
  assert.doesNotMatch(helper,/from\("payments"\)|process_saspay_payment_webhook/);
  assert.match(fichier("app/eleve/examens/\x5bid\x5d/groupe/route.ts"),/await accesSujetExamen\(userId, id\)/);
});

test("parent : identité reçue du serveur, pas du formulaire, et retour dédié au payeur", () => {
  const actions = fichier("app/parent/examens/actions.ts");
  const offres = fichier("app/parent/offres/page.tsx");
  const retour = fichier("app/parent/examens/paiement-retour/page.tsx");
  assert.match(actions,/eq\("parent_id", user.id\)/);
  assert.match(actions,/eleve: enfant, parent: user.id/);
  assert.doesNotMatch(actions,/formData.get\("(parent|payeur|prix|montant)"\)/);
  assert.match(retour,/relireCommandeExamen\(user.id, p\)/);
  assert.match(offres,/Régler un grand examen à l’unité/);
  assert.match(offres,/<OffresContenu userId=\{user.id\} role="parent"/);
});
