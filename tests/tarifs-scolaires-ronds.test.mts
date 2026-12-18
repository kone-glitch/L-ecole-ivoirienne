import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { economieForfaitAnnuel, libelleEconomieAnnuelle } from "../lib/abonnements-affichage.ts";

const sql = readFileSync(new URL("../supabase/migrations/20270226_tarifs_scolaires_ronds.sql", import.meta.url), "utf8");

async function bac() {
  const db = new PGlite();
  await db.exec(`
    create table public.plans(id serial primary key, tier text, period text, duration_days int, price_xof int, active boolean);
    create table public.platform_admin_control(primary_admin_id uuid, singleton boolean);
    create table public.profiles(id uuid, role text);
    create table public.payments(id integer, plan_id integer, amount_xof integer, status text);
    create table public.admin_audit_logs(actor_id uuid, action text, resource_type text, resource_id text, result text, details jsonb);
    insert into public.platform_admin_control values ('00000000-0000-0000-0000-000000000001',true);
    insert into public.profiles values ('00000000-0000-0000-0000-000000000001','admin');
    insert into public.plans (tier,period,duration_days,price_xof,active) values
      ('standard','jour',1,325,true), ('standard','semaine',7,1030,true),
      ('standard','mois',30,3070,true), ('standard','annee',365,24070,true),
      ('premium','jour',1,525,true), ('premium','semaine',7,1830,true),
      ('premium','mois',30,5070,true), ('premium','annee',365,40070,true),
      ('gratuit','jour',1,0,true);
    insert into public.payments values(1,4,24070,'pending'),(2,2,1030,'success');
  `);
  return db;
}
test("la grille ajuste les huit forfaits, conserve les factures et est idempotente", async () => {
  const db = await bac();
  try {
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual((await db.query<{price_xof:number}>("select price_xof from plans order by id")).rows.map(r=>r.price_xof),
      [300,1000,3000,25000,500,1800,5000,40000,0]);
    assert.deepEqual((await db.query("select amount_xof,status from payments order by id")).rows,
      [{amount_xof:24070,status:"pending"},{amount_xof:1030,status:"success"}]);
    assert.equal((await db.query<{n:number}>("select count(*)::int n from admin_audit_logs")).rows[0].n,8);
  } finally { await db.close(); }
});
test("un prix modifié par l’administrateur arrête toute l’opération", async () => {
  const db = await bac();
  try {
    await db.exec("update plans set price_xof=399 where id=1");
    await assert.rejects(db.exec(sql), /TARIF_SCOLAIRE_INATTENDU/);
    await db.exec("rollback");
    assert.deepEqual((await db.query("select price_xof from plans where id in (1,2) order by id")).rows,
      [{price_xof:399},{price_xof:1030}]);
    assert.equal((await db.query<{n:number}>("select count(*)::int n from admin_audit_logs")).rows[0].n,0);
  } finally { await db.close(); }
});
test("les deux remises sont calculées sur les mensualités de la même offre", () => {
  const s={tier:"standard",period:"annee",price_xof:25000};
  const p={tier:"premium",period:"annee",price_xof:40000};
  const plans=[{tier:"standard",period:"mois",price_xof:3000},{tier:"premium",period:"mois",price_xof:5000}];
  assert.equal(libelleEconomieAnnuelle(s,plans),"−31 % par rapport à 12 mensualités");
  assert.equal(economieForfaitAnnuel(p,plans),33);
  assert.equal(economieForfaitAnnuel(p,[plans[0]]),null);
  assert.equal(economieForfaitAnnuel(p,[plans[1],plans[1]]),null);
});
