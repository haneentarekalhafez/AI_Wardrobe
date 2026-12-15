// Runs the real migration in an in-process Postgres and checks who can reach what.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const ANA = "11111111-1111-1111-1111-111111111111";
const BEN = "22222222-2222-2222-2222-222222222222";
const here = new URL(".", import.meta.url);
const migrations = new URL("../migrations/", here);
let db: PGlite;

/** Runs one statement the way Supabase runs it for an account (or for a visitor, with null). */
async function as(user: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user }) : ""]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    return tx.query<Record<string, unknown>>(sql, params);
  });
}
const DENIED = /permission denied|row-level security/;
const addGarment = (user: string, owner: string, id: string) =>
  as(
    user,
    `insert into garments (user_id, id, name, type, category, color, pattern, original_path)
     values ($1, $2, 'Shirt', 'Shirt', 'Top', 'White', 'Solid', $3)`,
    [owner, id, `${owner}/${id}/first-original`],
  );
const addPhoto = (user: string | null, name: string) =>
  as(user, "insert into storage.objects (bucket_id, name) values ('garment-photos', $1)", [name]);
const claim = async (user: string | null, checkOnly = false) =>
  (await as(user, "select claim_try_on($1) as r", [checkOnly])).rows[0].r;

before(async () => {
  db = new PGlite();
  await db.exec(readFileSync(new URL("supabase-stub.sql", here), "utf8"));
  // Twice, because the file promises that running it again is safe.
  for (let i = 0; i < 2; i++)
    for (const f of readdirSync(migrations).sort()) await db.exec(readFileSync(new URL(f, migrations), "utf8"));
  await db.query("insert into auth.users (id) values ($1), ($2)", [ANA, BEN]);
  await addGarment(ANA, ANA, "g-1");
  await addPhoto(ANA, `${ANA}/g-1/first-original`);
  await as(ANA, `insert into saved_looks (id, outfit_type, pieces) values ('l-1', 'separates', '{"Top":"g-1"}')`);
  await as(ANA, `insert into outfit_state (state) values ('{}')`);
});

test("an account sees its own wardrobe, looks, outfit and photos", async () => {
  for (const t of ["garments", "saved_looks", "outfit_state", "storage.objects"])
    assert.equal((await as(ANA, `select * from ${t}`)).rows.length, 1, t);
});

test("another account and a visitor see none of it", async () => {
  for (const t of ["garments", "saved_looks", "outfit_state", "storage.objects"]) {
    assert.equal((await as(BEN, `select * from ${t}`)).rows.length, 0, t);
    if (t !== "storage.objects") await assert.rejects(as(null, `select * from ${t}`), DENIED, t);
  }
  assert.equal((await as(null, "select * from storage.objects")).rows.length, 0);
});

test("another account cannot change, delete, take over or add to it", async () => {
  for (const t of ["garments", "saved_looks", "outfit_state"]) {
    assert.equal((await as(BEN, `delete from ${t}`)).affectedRows, 0, t);
    assert.equal((await as(BEN, `update ${t} set user_id = $1`, [BEN])).affectedRows, 0, t);
    await assert.rejects(as(ANA, `update ${t} set user_id = $1`, [BEN]), /row-level security|check constraint/, t);
  }
  await assert.rejects(addGarment(BEN, ANA, "g-2"), DENIED);
  await assert.rejects(addPhoto(BEN, `${ANA}/g-1/other`), DENIED);
  await assert.rejects(addPhoto(null, `${ANA}/g-1/other`), DENIED);
  assert.equal((await as(BEN, "delete from storage.objects")).affectedRows, 0);
  assert.equal((await as(BEN, "update storage.objects set name = $1", [`${BEN}/x/y`])).affectedRows, 0);
  await assert.rejects(as(ANA, "update storage.objects set name = $1", [`${BEN}/x/y`]), DENIED);
});

test("a garment cannot point at another account's photo folder", async () => {
  await assert.rejects(as(BEN, `insert into garments (id, name, type, category, color, pattern, original_path)
    values ('g-3', 'Shirt', 'Shirt', 'Top', 'White', 'Solid', $1)`, [`${ANA}/g-1/first-original`]), /check constraint/);
});

test("two accounts can have an item with the same id", async () => {
  await addGarment(BEN, BEN, "g-1");
  assert.equal((await as(BEN, "select * from garments")).rows.length, 1);
});

test("the photo bucket is private", async () => {
  assert.deepEqual((await db.query("select public from storage.buckets")).rows, [{ public: false }]);
});

test("the try-on limit holds, and accounts cannot read or reset it", async () => {
  await assert.rejects(claim(null), DENIED);
  assert.equal(await claim(ANA, true), "ok");
  for (let i = 0; i < 5; i++) assert.equal(await claim(ANA), "ok");
  assert.equal(await claim(ANA), "user_limit");
  for (const sql of ["select * from try_on_usage", "delete from try_on_usage", "update try_on_usage set created_at = '2000-01-01'"])
    await assert.rejects(as(ANA, sql), DENIED);
  assert.equal(await claim(BEN, true), "ok");
  await db.query("insert into try_on_usage (user_id) select gen_random_uuid() from generate_series(1, 10)");
  assert.equal(await claim(BEN), "site_limit");
  await db.query("update try_on_usage set created_at = now() - interval '25 hours'");
  assert.equal(await claim(ANA), "ok");
});
