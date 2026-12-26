create table if not exists cursor_state(singleton boolean primary key check(singleton),network text not null,height integer not null,hash text);
create table if not exists receipts(block integer,ordinal integer,owner text not null,data jsonb not null,primary key(block,ordinal));
create index if not exists timeline on receipts(((data->>'job')::int),block desc);
create table if not exists index_health(
 singleton boolean primary key check(singleton), network text not null,
 finalized integer not null check(finalized>=0), observed timestamptz not null,
 advanced timestamptz not null);
create index if not exists receipt_phase on receipts((data->>'phase'),block desc,ordinal desc);
