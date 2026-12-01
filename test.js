import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
test('sirkulasi dua anggota, petugas, hak akses dan konsistensi stok',async()=>{
const base='http://127.0.0.1:4501/api/',suffix=randomUUID().slice(0,8),pw=' uji-'+randomUUID()+' ';
const req=(path,data,cookie='')=>fetch(base+path,{method:data?'POST':'GET',headers:{'content-type':'application/json',cookie},body:data?JSON.stringify(data):undefined});
async function ok(path,data,cookie){const r=await req(path,data,cookie);assert.equal(r.status,200,await r.clone().text());return r}
const login=async(username,password)=>(await ok('login',{username,password})).headers.get('set-cookie').split(';')[0],admin=await login('admin',process.env.ADMIN_PASSWORD);
await ok('staff',{username:'s'+suffix,password:pw,name:'Petugas uji'},admin);const su=await login('superadmin',process.env.SUPER_PASSWORD);await ok('staff',{username:'k'+suffix,name:'Kepala QA',password:pw,role:'Kepala Perpustakaan'},su);
const kepala=await login('k'+suffix,pw);assert.ok((await ok('state',null,kepala)).ok);assert.equal((await req('staff',{role:'Kepala Perpustakaan'},admin)).status,403);assert.equal((await req('return',{loan:1},admin)).status,403);for(const c of [kepala,su]){assert.equal((await req('receive',{},c)).status,403);assert.equal((await req('return',{},c)).status,403);assert.equal((await req('cancel-request',{},c)).status,403);}
const staff=await login('s'+suffix,pw),members=[];
for(const n of ['a','b']){const username=n+suffix;await ok('register',{username,password:pw,name:username});members.push(await login(username,pw))}
assert.equal((await req('staff',{},staff)).status,403);assert.equal((await req('books',{},members[0])).status,403);
await ok('books',{title:suffix,author:'Penulis uji'},admin);
const state=async c=>(await ok('state',null,c)).json();const book=(await state(admin)).books.find(b=>b.title===suffix).id;
await ok('receive',{book,qty:1},admin);const copy=(await state(admin)).copies.find(c=>c.book===book).id;
assert.equal((await req('inspect',{copy,condition:'Hilang'},members[0])).status,403);
for(const condition of ['Rusak','Hilang','Baik']){
 await ok('inspect',{copy,condition},admin);
 assert.equal((await state(admin)).books.find(b=>b.id===book).available,condition==='Baik'?1:0);
}
const asks=await Promise.all(members.map(async c=>(await ok('borrow',{book},c)).json()));
assert.equal((await state(admin)).books.find(b=>b.id===book).available,1);
assert.equal((await req('borrow',{book},members[0])).status,409);
assert.equal((await req('issue',{request:asks[0].id},members[0])).status,403);
assert.equal((await req('cancel-request',{request:asks[0].id},members[1])).status,409);
assert.equal((await req('issue',{request:asks[0].id,copy:999999},staff)).status,409);
const rs=await Promise.all(asks.map(r=>req('issue',{request:r.id,copy},staff)));assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);const win=rs.findIndex(r=>r.ok);
const row=(await state(members[win])).loans[0];assert.equal((await state(members[1-win])).loans.length,0);assert.equal((await state(admin)).books.find(b=>b.id===book).available,0);
assert.equal(row.copy_id,copy);assert.equal((await state(members[win])).copies.length,0);
assert.equal((await req('inspect',{copy,condition:'Rusak'},admin)).status,409);
assert.equal((await req('renew',{loan:row.id},staff)).status,409);
assert.equal((Date.parse(row.due)-Date.parse(row.day))/86400000,7);
assert.equal((await req('issue',{request:asks[win].id},staff)).status,409);
assert.equal((await state(members[1-win])).requests.length,1);
await ok('cancel-request',{request:asks[1-win].id},members[1-win]);
assert.equal((await req('issue',{request:asks[1-win].id},staff)).status,409);
await ok('renew',{loan:row.id},staff);
assert.equal((Date.parse((await state(staff)).loans.find(l=>l.id===row.id).due)-Date.parse(row.due))/86400000,7);
assert.equal((await req('renew',{loan:row.id},staff)).status,409);
await ok('return',{loan:row.id},staff);assert.equal((await req('return',{loan:row.id},staff)).status,409);assert.equal((await state(admin)).books.find(b=>b.id===book).available,1);
await ok('logout',{},members[win]);assert.equal((await req('state',null,members[win])).status,401);
});
