create table if not exists people(id serial primary key,username text unique not null,name text not null,role text not null check(role in ('Admin','Petugas','Anggota')), hash text not null);
create table if not exists sessions(token text primary key,person int not null references people,expires timestamptz not null);
create table if not exists books(id serial primary key,title text not null,author text not null, unique(title,author));
create table if not exists receipts(id serial primary key,book int not null references books,qty int not null check(qty>0),actor int not null references people,day date not null default current_date);
create table if not exists loans(id serial primary key,book int not null references books,member int not null references people,day date not null default current_date,due date not null default(current_date+7),returned date,receiver int references people);
create unique index if not exists one_open on loans(book,member) where returned is null;

-- Permintaan daring tidak mengurangi persediaan dan tidak memulai masa pinjam.
create table if not exists loan_requests (
 id serial primary key, book int not null references books, member int not null references people,
 requested_at timestamptz not null default now(), closed_at timestamptz,
 closed_by int references people, loan int unique references loans
);
create unique index if not exists one_pending_request on loan_requests(book,member) where closed_at is null;
create table if not exists copies (
 id serial primary key, receipt int not null references receipts, ordinal int not null,
 condition text not null default 'Baik' check(condition in ('Baik','Rusak','Hilang')),
 checked_at timestamptz, checked_by int references people, unique(receipt,ordinal)
);
alter table loans add column if not exists copy_id int references copies;
alter table loans add column if not exists renewed boolean not null default false;
create unique index if not exists one_copy_out on loans(copy_id) where returned is null;
insert into copies(receipt,ordinal)
 select r.id,n from receipts r cross join lateral generate_series(1,r.qty) n
 where not exists(select 1 from copies c where c.receipt=r.id) on conflict do nothing;
create or replace view inventory as
 select c.id,r.book,b.title,c.condition,c.checked_at,c.checked_by,
 case when l.id is not null then 'Dipinjam' else c.condition end status
 from copies c join receipts r on r.id=c.receipt join books b on b.id=r.book
 left join loans l on l.copy_id=c.id and l.returned is null;
create or replace view catalog as select b.*,
 (select count(*)::int from inventory i where i.book=b.id) total,
 greatest(0,(select count(*)::int from inventory i where i.book=b.id and status='Baik') -
 (select count(*)::int from loans l where l.book=b.id and returned is null and copy_id is null)) available
 from books b;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='people'::regclass and conname='role_layanan_v2') then
 alter table people drop constraint if exists people_role_check;
 alter table people add constraint role_layanan_v2 check(role in ('Super Admin','Kepala Perpustakaan','Admin','Petugas','Anggota'));
 end if;
end $$;
