import Fastify from 'fastify';
import pg from 'pg';
import {randomBytes,scrypt as derive,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const pool=new pg.Pool(), scrypt=promisify(derive),api=Fastify({bodyLimit:8192});
const fail=(code,msg)=>{throw Object.assign(new Error(msg),{statusCode:code})};
const str=(v,max=120)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():fail(400,'Isian kosong atau terlalu panjang.');
const int=v=>Number.isSafeInteger(v)&&v>0&&v<=1000000?v:fail(400,'Jumlah atau pilihan tidak valid.');
async function account(username,name,password,role){username=str(username,32).toLowerCase();name=str(name);if(!/^[a-z0-9_.-]{3,32}$/.test(username)||typeof password!=='string'||password.length<10||password.length>128)fail(400,'Username 3–32 karakter; password 10–128 karakter.');const salt=randomBytes(16).toString('hex'),key=await scrypt(password,salt,64);await pool.query('insert into people(username,name,hash,role) values($1,$2,$3,$4)',[username,name,salt+':'+key.toString('hex'),role]);}
await pool.query(await readFile(new URL('schema.sql',import.meta.url),'utf8'));
if(!(await pool.query("select 1 from people where role='Admin' limit 1")).rowCount)await account('admin','Administrator',process.env.ADMIN_PASSWORD,'Admin');
if(!(await pool.query("select 1 from people where role='Super Admin' limit 1")).rowCount)await account('superadmin','Administrator Sistem',process.env.SUPER_PASSWORD,'Super Admin');
api.setErrorHandler((e,q,r)=>{const code=e.code==='23505'?409:e.code==='23503'?400:e.statusCode||500;r.code(code).send({message:e.code==='23505'?'Data sudah terdaftar atau masih dipinjam.':code>=500?'Terjadi kesalahan layanan.':e.code==='23503'?'Data tidak ditemukan.':e.message});});
const digest=v=>createHash('sha256').update(v).digest('hex');
api.addHook('preHandler',async(q,r)=>{if(!q.url.startsWith('/api/'))return;r.header('Cache-Control','no-store');if(q.method==='POST'&&!q.headers['content-type']?.startsWith('application/json'))fail(415,'Gunakan JSON.');if(['/api/login','/api/register'].includes(q.url))return;
q.token=digest((q.headers.cookie||'').match(/(?:^|; )sid=([a-f0-9]{64})(?:;|$)/)?.[1]||'');q.actor=(await pool.query('select p.id,p.name,p.role from sessions s join people p on p.id=s.person where token=$1 and expires>now()',[q.token])).rows[0];if(!q.actor)fail(401,'Silakan masuk.');});
api.post('/api/register',async q=>{const {username,name,password}=q.body;await account(username,name,password,'Anggota');return {ok:true}});
api.post('/api/login',async(q,r)=>{const u=(await pool.query('select * from people where username=$1',[str(q.body.username,32).toLowerCase()])).rows[0],pw=typeof q.body.password==='string'&&q.body.password.length<=128?q.body.password:fail(400,'Password tidak valid.'),[s,h]=u?.hash.split(':')||['missing','00'.repeat(64)];if(!timingSafeEqual(await scrypt(pw,s,64),Buffer.from(h,'hex'))||!u)fail(401,'Username atau password salah.');const t=randomBytes(32).toString('hex');await pool.query("insert into sessions values($1,$2,now()+interval '8 hours')",[digest(t),u.id]);r.header('Set-Cookie','sid='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800');return {ok:true}});
api.post('/api/logout',async(q,r)=>{await pool.query('delete from sessions where token=$1',[q.token]);r.header('Set-Cookie','sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return {ok:true}});
const staff=q=>{if(q.actor.role!=='Petugas')fail(403,'Khusus petugas sirkulasi.')};
api.get('/api/state',async q=>{const role=q.actor.role,member=role==='Anggota';
 if(role==='Super Admin')return {me:q.actor,accounts:(await pool.query('select name,username,role from people order by role,name')).rows};
 if(role==='Kepala Perpustakaan')return {me:q.actor,summary:(await pool.query("select (select count(*) from books) titles,(select count(*) from inventory) copies,(select count(*) from loans where returned is null) active,(select count(*) from loans where returned is null and due<current_date) overdue,(select count(*) from loan_requests where closed_at is null) pending,(select count(*) from inventory where status in ('Hilang','Rusak')) unavailable")).rows[0]};
 return {me:q.actor,copies:member?[]:(await pool.query('select i.*,p.name checker from inventory i left join people p on p.id=i.checked_by order by i.id')).rows,requests:role==='Admin'?[]:(await pool.query('select r.id,r.book,b.title,p.name,p.username,r.requested_at::date::text AS day from loan_requests r join books b on b.id=r.book join people p on p.id=r.member where r.closed_at is null and ($1::int is null or r.member=$1) order by r.id',[member?q.actor.id:null])).rows,books:(await pool.query('select * from catalog order by title')).rows,loans:role==='Admin'?[]:(await pool.query('select l.id,l.book,l.copy_id,l.renewed,b.title,p.name,l.day::text,l.due::text,l.returned::text,(l.returned is null and l.due<current_date) late from loans l join books b on b.id=l.book join people p on p.id=l.member where ($1::int is null or member=$1) order by l.id desc',[member?q.actor.id:null])).rows,receipts:member?[]:(await pool.query('select b.title,r.qty,r.day::text,p.name from receipts r join books b on b.id=r.book join people p on p.id=r.actor order by r.id desc')).rows}});
api.post('/api/staff',async q=>{const {username,name,password,role='Petugas'}=q.body;
 const allowed=q.actor.role==='Super Admin'?['Admin','Kepala Perpustakaan','Petugas']:q.actor.role==='Admin'?['Petugas']:[];
 if(!allowed.includes(role))fail(403,'Tidak berwenang membuat akun dengan peran tersebut.');await account(username,name,password,role);return {ok:true}});
api.post('/api/books',async q=>{if(q.actor.role!=='Admin')fail(403,'Khusus admin koleksi.');await pool.query('insert into books(title,author) values($1,$2)',[str(q.body.title),str(q.body.author)]);return {ok:true}});
api.post('/api/receive',async q=>{if(q.actor.role!=='Admin')fail(403,'Khusus admin koleksi.');const qty=int(q.body.qty);if(qty>500)fail(400,'Maksimal 500 eksemplar per penerimaan.');return transaction(async c=>{
 const r=await c.query('insert into receipts(book,qty,actor) values($1,$2,$3) returning id',[int(q.body.book),qty,q.actor.id]);
 await c.query('insert into copies(receipt,ordinal) select $1,n from generate_series(1,$2::int) n',[r.rows[0].id,qty]);return {ok:true};
});});
api.post('/api/inspect',async q=>{if(q.actor.role!=='Admin')fail(403,'Khusus admin koleksi.');const condition=q.body.condition;if(!['Baik','Rusak','Hilang'].includes(condition))fail(400,'Kondisi tidak valid.');
 return transaction(async c=>{const id=int(q.body.copy),book=(await c.query('select book from inventory where id=$1',[id])).rows[0]?.book;
 if(!book)fail(404,'Eksemplar tidak ditemukan.');await c.query('select id from books where id=$1 for update',[book]);
 if((await c.query("select status from inventory where id=$1",[id])).rows[0].status==='Dipinjam')fail(409,'Selesaikan pengembalian sebelum memeriksa kondisi.');
 // Jangan menandai salinan lama yang mungkin masih berada pada peminjam.
 if((await c.query('select 1 from loans where book=$1 and copy_id is null and returned is null',[book])).rowCount)fail(409,'Selesaikan pinjaman lama tanpa nomor inventaris dahulu.');
 await c.query('update copies set condition=$2,checked_by=$3,checked_at=now() where id=$1',[id,condition,q.actor.id]);return {ok:true};});
});
api.post('/api/renew',async q=>{staff(q);const loan=int(q.body.loan);
 return transaction(async c=>{const b=(await c.query('select book from loans where id=$1',[loan])).rows[0];if(!b)fail(404,'Pinjaman tidak ditemukan.');
 await c.query('select id from books where id=$1 for update',[b.book]);const result=await c.query('update loans l set due=due+7,renewed=true where id=$1 and returned is null and not renewed and due>=current_date and not exists(select 1 from loan_requests r where r.book=l.book and r.member<>l.member and r.closed_at is null)',[loan]);
 if(!result.rowCount)fail(409,'Tidak dapat diperpanjang: periksa tenggat, status, perpanjangan sebelumnya, atau permintaan anggota lain.');return {ok:true};});
});
async function transaction(fn){
 const c=await pool.connect();
 try{await c.query('begin');const result=await fn(c);await c.query('commit');return result}
 catch(e){await c.query('rollback');throw e}finally{c.release()}
}
async function available(c,book){
 await c.query('select id from books where id=$1 for update',[book]);
 if(!((await c.query('select available from catalog where id=$1',[book])).rows[0]?.available>0))fail(409,'Tidak ada eksemplar tersedia.');
}
api.post('/api/borrow',async q=>{
 if(q.actor.role!=='Anggota')fail(403,'Gunakan akun anggota.');
 const book=int(q.body.book);
 return transaction(async c=>{
  await available(c,book);
  if((await c.query('select 1 from loans where book=$1 and member=$2 and returned is null',[book,q.actor.id])).rowCount)fail(409,'Judul ini sedang kamu pinjam.');
  const result=await c.query('insert into loan_requests(book,member) values($1,$2) returning id',[book,q.actor.id]);
  return result.rows[0];
 });
});
api.post('/api/issue',async q=>{
 staff(q);return transaction(async c=>{
  const r=(await c.query('select * from loan_requests where id=$1 and closed_at is null for update',[int(q.body.request)])).rows[0];
  if(!r)fail(409,'Permintaan sudah diproses atau dibatalkan.');
  await available(c,r.book);
  const copy=int(q.body.copy);if(!(await c.query("select 1 from inventory where id=$1 and book=$2 and status='Baik'",[copy,r.book])).rowCount)fail(409,'Eksemplar tidak tersedia untuk judul ini.');
  const loan=(await c.query('insert into loans(book,member,copy_id) values($1,$2,$3) returning id',[r.book,r.member,copy])).rows[0].id;
  await c.query('update loan_requests set closed_at=now(),closed_by=$2,loan=$3 where id=$1',[r.id,q.actor.id,loan]);return {loan};
 });
});
api.post('/api/cancel-request',async q=>{
 if(!['Anggota','Petugas'].includes(q.actor.role))fail(403,'Bukan kewenangan peran ini.');
 const r=await pool.query('update loan_requests set closed_at=now(),closed_by=$2 where id=$1 and closed_at is null and ($3 or member=$2)',[int(q.body.request),q.actor.id,q.actor.role!=='Anggota']);
 if(!r.rowCount)fail(409,'Permintaan tidak tersedia untuk dibatalkan.');return {ok:true};
});
api.post('/api/return',async q=>{staff(q);if(!(await pool.query('update loans set returned=current_date,receiver=$2 where id=$1 and returned is null',[int(q.body.loan),q.actor.id])).rowCount)fail(409,'Pinjaman tidak aktif.');return {ok:true}});
for(const [route,name,type] of [['/','index.html','text/html'],['/app.js','app.js','text/javascript'],['/style.css','style.css','text/css']]){
 const asset=await readFile(new URL('./public/'+name,import.meta.url));api.get(route,async(q,r)=>r.type(type).send(asset));
}
await api.listen({port:3000,host:'0.0.0.0'});
