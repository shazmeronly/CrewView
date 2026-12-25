import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
const db=new PGlite()
await db.exec(`create role anon;create role authenticated; create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select current_setting('app.uid')::uuid $$;
grant usage on schema auth to authenticated;
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');`)
let sql=readFileSync('supabase/crewview.sql','utf8')
await db.exec(sql);await db.exec(sql)
const a='00000000-0000-0000-0000-000000000001',b='00000000-0000-0000-0000-000000000002'
await db.exec("set role authenticated;set app.uid='"+a+"'")
const add=(id,r)=>db.exec(`insert into crewview_versions(owner_id,slot,revision,change_id,payload) values ('${id}','2026-11',${r},gen_random_uuid(),'test')`)
async function reject(p,code='42501'){try{await p;throw Error('allowed')}catch(e){if(e.code!==code)throw e}}
await add(a,1);await add(a,2);await reject(add(a,2),'23505');await reject(add(b,1))
await reject(db.exec("delete from crewview_versions"))
if((await db.query('select * from crewview_latest')).rows[0].revision!==2)throw Error('revision')
await db.exec("set app.uid='"+b+"'")
for(const t of ['crewview_latest','crewview_versions'])if((await db.query('select * from '+t)).rows.length)throw Error('leak')
await add(b,1);await db.exec('set role anon');await reject(db.query('select * from crewview_latest'))
console.log('PASS SQL')
