-- =====================================================================
-- Pancore · schema do banco
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem medo
-- (usa "if not exists" e recria funções e políticas).
--
-- Segurança em uma frase: tudo exige login (RLS ligado em todas as tabelas),
-- só administrador escreve na Configuração, cada vendedor só vê o que é dele,
-- e a única porta aberta sem login é a função proposta_publica(token).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Configuração (o que o administrador edita)
-- ---------------------------------------------------------------------

create table if not exists public.regionais (
  id   text primary key,
  nome text not null
);

-- Cada estado pertence a uma regional só (a chave primária é a UF).
create table if not exists public.regional_ufs (
  uf          char(2) primary key,
  regional_id text not null references public.regionais(id) on delete cascade
);

create table if not exists public.bases (
  id      text primary key,
  nome    text not null,
  publico text not null default 'externo'
);

create table if not exists public.base_regionais (
  base_id     text not null references public.bases(id) on delete cascade,
  regional_id text not null references public.regionais(id) on delete cascade,
  primary key (base_id, regional_id)
);

create table if not exists public.categorias (
  id           text primary key,
  nome         text not null,
  tipo_veiculo text not null check (tipo_veiculo in ('carro', 'moto', 'caminhao')),
  desempate    integer not null
);

create table if not exists public.servicos (
  id   text primary key,
  nome text not null,
  tipo text not null default ''
);

create table if not exists public.adicionais (
  id             text primary key,
  nome           text not null,
  preco_centavos integer not null check (preco_centavos >= 0)
);

-- Adicionais que se excluem (R21).
create table if not exists public.adicional_conflitos (
  adicional_id    text not null references public.adicionais(id) on delete cascade,
  conflita_com_id text not null references public.adicionais(id) on delete cascade,
  primary key (adicional_id, conflita_com_id),
  check (adicional_id <> conflita_com_id)
);

create table if not exists public.planos (
  id           text primary key,
  nome         text not null,
  descricao    text not null default '',
  tipo_veiculo text not null check (tipo_veiculo in ('carro', 'moto', 'caminhao')),
  ordem        integer not null
);

create table if not exists public.plano_regionais (
  plano_id    text not null references public.planos(id) on delete cascade,
  regional_id text not null references public.regionais(id) on delete cascade,
  primary key (plano_id, regional_id)
);

-- O que o plano inclui em cada regional (R18), na ordem de "posicao".
create table if not exists public.plano_servicos (
  plano_id    text not null references public.planos(id) on delete cascade,
  regional_id text not null references public.regionais(id) on delete cascade,
  posicao     integer not null,
  servico_id  text not null references public.servicos(id),
  detalhe     text,
  primary key (plano_id, regional_id, posicao)
);

-- Adicionais que o plano oferece em cada regional, com o preço (R19).
create table if not exists public.plano_adicionais (
  plano_id       text not null references public.planos(id) on delete cascade,
  regional_id    text not null references public.regionais(id) on delete cascade,
  adicional_id   text not null references public.adicionais(id),
  preco_centavos integer not null check (preco_centavos >= 0),
  primary key (plano_id, regional_id, adicional_id)
);

-- Lista de veículos de cada tabela. É só importada (sem tela de edição):
-- guarda o JSON como veio, categoria -> marcas -> famílias e versões.
create table if not exists public.listas_de_veiculos (
  id    text primary key,
  dados jsonb not null
);

create table if not exists public.tabelas_preco (
  id                     text primary key,
  regional_id            text not null references public.regionais(id),
  nome                   text not null,
  vigente_de             date not null,
  vigente_ate            date,                       -- vazio = sem fim
  adesao_padrao_centavos integer not null check (adesao_padrao_centavos >= 0),
  lista_id               text not null references public.listas_de_veiculos(id),
  teto_centavos          jsonb not null default '{}'::jsonb, -- {"carro": 15000000, ...}
  check (vigente_ate is null or vigente_ate >= vigente_de)
);

create table if not exists public.faixas (
  id                    bigint generated always as identity primary key,
  tabela_id             text not null references public.tabelas_preco(id) on delete cascade,
  categoria_id          text not null references public.categorias(id),
  fipe_de_centavos      integer not null check (fipe_de_centavos >= 0),
  fipe_ate_centavos     integer not null,
  adesao_centavos       integer check (adesao_centavos is null or adesao_centavos >= 0),
  participacao_tipo     text not null check (participacao_tipo in ('fixa', 'percentual')),
  participacao_centavos integer,
  participacao_bps      integer,
  cobra_rastreador      boolean not null default false,
  mensalidades          jsonb not null,              -- {"essencial": 8200, "principal": 12192}
  unique (tabela_id, categoria_id, fipe_de_centavos),
  check (fipe_ate_centavos >= fipe_de_centavos),
  check (
    (participacao_tipo = 'fixa'       and participacao_centavos is not null and participacao_bps is null) or
    (participacao_tipo = 'percentual' and participacao_bps is not null and participacao_centavos is null)
  )
);

create index if not exists faixas_busca_idx
  on public.faixas (tabela_id, categoria_id, fipe_de_centavos);
create index if not exists tabelas_preco_vigencia_idx
  on public.tabelas_preco (regional_id, vigente_de);

-- ---------------------------------------------------------------------
-- 2. Usuários: perfil e papel
-- ---------------------------------------------------------------------

create table if not exists public.perfis (
  id        uuid primary key references auth.users(id) on delete cascade,
  nome      text not null default '',
  email     text,
  papel     text not null default 'vendedor' check (papel in ('admin', 'vendedor')),
  base_id   text references public.bases(id),        -- a base (equipe) de quem cota
  criado_em timestamptz not null default now()
);

-- Todo usuário novo ganha um perfil de vendedor. O papel NUNCA vem do que o
-- cliente manda: virar administrador só por UPDATE feito por um administrador
-- (ou direto no SQL Editor).
create or replace function public.novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nome, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.novo_usuario();

create or replace function public.eh_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis
    where id = (select auth.uid()) and papel = 'admin'
  );
$$;

revoke all on function public.eh_admin() from public, anon;
grant execute on function public.eh_admin() to authenticated;

-- ---------------------------------------------------------------------
-- 3. Comercial: clientes, veículos, negociações e cotações
-- ---------------------------------------------------------------------

create table if not exists public.clientes (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) > 0),
  celular    text not null check (length(trim(celular)) > 0),
  email      text,
  criado_por uuid not null default auth.uid() references auth.users(id),
  criado_em  timestamptz not null default now()
);

create table if not exists public.veiculos (
  id                  uuid primary key default gen_random_uuid(),
  placa               text not null check (length(trim(placa)) > 0),
  tipo                text not null check (tipo in ('carro', 'moto', 'caminhao')),
  marca               text not null,
  modelo              text not null,
  ano_modelo          integer,
  valor_fipe_centavos integer not null check (valor_fipe_centavos >= 0),
  uf                  char(2),                       -- estado onde circula
  criado_por          uuid not null default auth.uid() references auth.users(id),
  criado_em           timestamptz not null default now()
);

-- A negociação é a venda em andamento: cliente + veículo + cotações, numa etapa do funil.
create table if not exists public.negociacoes (
  id            uuid primary key default gen_random_uuid(),
  cliente_id    uuid not null references public.clientes(id),
  veiculo_id    uuid not null references public.veiculos(id),
  etapa         text not null default 'novo_lead'
                check (etapa in ('novo_lead', 'cotacao', 'em_negociacao', 'venda', 'perdida')),
  motivo_perda  text,
  vendedor_id   uuid not null default auth.uid() references auth.users(id),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create or replace function public.marcar_atualizacao()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

drop trigger if exists negociacoes_atualizacao on public.negociacoes;
create trigger negociacoes_atualizacao
  before update on public.negociacoes
  for each row execute function public.marcar_atualizacao();

-- R26: a cotação é um retrato que nunca muda. Os campos soltos servem para
-- filtrar e listar; o "retrato" guarda tudo (entrada, regional, tabela, faixa,
-- categoria, veículo, planos com serviços em texto, adicionais, mensalidades,
-- adesão original e final, participação). De propósito, tabela_id, regional_id
-- e categoria_id NÃO são chaves estrangeiras: a configuração pode mudar ou
-- sumir e a cotação antiga continua igual.
create table if not exists public.cotacoes (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint generated always as identity unique,
  token_publico         uuid not null unique default gen_random_uuid(),
  negociacao_id         uuid not null references public.negociacoes(id),
  criada_por            uuid not null default auth.uid() references auth.users(id),
  criada_em             timestamptz not null default now(),
  base_id               text not null,
  regional_id           text,
  tabela_id             text,
  categoria_id          text,
  status                text not null check (status in ('ok', 'fora_da_tabela')),
  motivo                text,                          -- quando fora da tabela
  valor_fipe_centavos   integer not null,
  valida_ate            date,
  plano_escolhido       text,
  adesao_original_centavos integer,
  adesao_final_centavos    integer,
  participacao_tipo     text,
  participacao_bps      integer,
  participacao_centavos integer,
  cobra_rastreador      boolean,
  retrato               jsonb not null
);

create index if not exists cotacoes_negociacao_idx on public.cotacoes (negociacao_id);
create index if not exists cotacoes_autor_idx on public.cotacoes (criada_por, criada_em desc);
create index if not exists negociacoes_funil_idx on public.negociacoes (vendedor_id, etapa);

create or replace function public.bloquear_alteracao_cotacao()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Cotação gravada não pode ser alterada nem apagada: gere uma nova cotação.';
end;
$$;

drop trigger if exists cotacao_imutavel on public.cotacoes;
create trigger cotacao_imutavel
  before update or delete on public.cotacoes
  for each row execute function public.bloquear_alteracao_cotacao();

-- ---------------------------------------------------------------------
-- 4. Segurança (RLS)
-- ---------------------------------------------------------------------

-- 4.1 Configuração: qualquer usuário logado lê, só administrador escreve.
do $$
declare
  t text;
begin
  foreach t in array array[
    'regionais', 'regional_ufs', 'bases', 'base_regionais', 'categorias',
    'servicos', 'adicionais', 'adicional_conflitos', 'planos', 'plano_regionais',
    'plano_servicos', 'plano_adicionais', 'listas_de_veiculos', 'tabelas_preco', 'faixas'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "logados leem" on public.%I', t);
    execute format(
      'create policy "logados leem" on public.%I for select to authenticated using (true)', t);
    execute format('drop policy if exists "admin escreve" on public.%I', t);
    execute format(
      'create policy "admin escreve" on public.%I for all to authenticated
         using ((select public.eh_admin())) with check ((select public.eh_admin()))', t);
  end loop;
end;
$$;

-- 4.2 Perfis: cada um vê o seu, o administrador vê e altera todos.
-- Ninguém muda o próprio papel (só admin faz UPDATE).
alter table public.perfis enable row level security;
drop policy if exists "ver proprio ou admin" on public.perfis;
create policy "ver proprio ou admin" on public.perfis
  for select to authenticated
  using (id = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists "admin altera perfis" on public.perfis;
create policy "admin altera perfis" on public.perfis
  for update to authenticated
  using ((select public.eh_admin())) with check ((select public.eh_admin()));

-- 4.3 Comercial: vendedor vê e mexe no que é dele; administrador vê tudo.
alter table public.clientes enable row level security;
drop policy if exists "clientes: ver" on public.clientes;
create policy "clientes: ver" on public.clientes for select to authenticated
  using (criado_por = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists "clientes: criar" on public.clientes;
create policy "clientes: criar" on public.clientes for insert to authenticated
  with check (criado_por = (select auth.uid()));
drop policy if exists "clientes: editar" on public.clientes;
create policy "clientes: editar" on public.clientes for update to authenticated
  using (criado_por = (select auth.uid()) or (select public.eh_admin()))
  with check (criado_por = (select auth.uid()) or (select public.eh_admin()));

alter table public.veiculos enable row level security;
drop policy if exists "veiculos: ver" on public.veiculos;
create policy "veiculos: ver" on public.veiculos for select to authenticated
  using (criado_por = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists "veiculos: criar" on public.veiculos;
create policy "veiculos: criar" on public.veiculos for insert to authenticated
  with check (criado_por = (select auth.uid()));
drop policy if exists "veiculos: editar" on public.veiculos;
create policy "veiculos: editar" on public.veiculos for update to authenticated
  using (criado_por = (select auth.uid()) or (select public.eh_admin()))
  with check (criado_por = (select auth.uid()) or (select public.eh_admin()));

alter table public.negociacoes enable row level security;
drop policy if exists "negociacoes: ver" on public.negociacoes;
create policy "negociacoes: ver" on public.negociacoes for select to authenticated
  using (vendedor_id = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists "negociacoes: criar" on public.negociacoes;
create policy "negociacoes: criar" on public.negociacoes for insert to authenticated
  with check (vendedor_id = (select auth.uid()));
drop policy if exists "negociacoes: mover" on public.negociacoes;
create policy "negociacoes: mover" on public.negociacoes for update to authenticated
  using (vendedor_id = (select auth.uid()) or (select public.eh_admin()))
  with check (vendedor_id = (select auth.uid()) or (select public.eh_admin()));

-- Cotações: só criar e ler. Nunca alterar nem apagar (o gatilho também barra).
alter table public.cotacoes enable row level security;
drop policy if exists "cotacoes: ver" on public.cotacoes;
create policy "cotacoes: ver" on public.cotacoes for select to authenticated
  using (criada_por = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists "cotacoes: criar" on public.cotacoes;
create policy "cotacoes: criar" on public.cotacoes for insert to authenticated
  with check (
    criada_por = (select auth.uid())
    and exists (select 1 from public.negociacoes n where n.id = negociacao_id)
  );

-- ---------------------------------------------------------------------
-- 5. Proposta pública (a única porta que abre sem login)
-- ---------------------------------------------------------------------
-- Quem tem o link (um UUID impossível de adivinhar) vê aquela proposta e mais
-- nada. Não devolve celular nem e-mail do cliente.

create or replace function public.proposta_publica(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'numero',        c.numero,
    'criada_em',     c.criada_em,
    'valida_ate',    c.valida_ate,
    'status',        c.status,
    'motivo',        c.motivo,
    'cliente_nome',  cl.nome,
    'vendedor_nome', p.nome,
    'retrato',       c.retrato
  )
  from public.cotacoes c
  join public.negociacoes n on n.id = c.negociacao_id
  join public.clientes cl on cl.id = n.cliente_id
  left join public.perfis p on p.id = c.criada_por
  where c.token_publico = p_token;
$$;

revoke all on function public.proposta_publica(uuid) from public;
grant execute on function public.proposta_publica(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Permissões de acesso às tabelas (o RLS decide o resto)
-- ---------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.regionais, public.regional_ufs, public.bases, public.base_regionais,
  public.categorias, public.servicos, public.adicionais, public.adicional_conflitos,
  public.planos, public.plano_regionais, public.plano_servicos, public.plano_adicionais,
  public.listas_de_veiculos, public.tabelas_preco, public.faixas
  to authenticated;

grant select, update on public.perfis to authenticated;
grant select, insert, update on public.clientes, public.veiculos, public.negociacoes to authenticated;
grant select, insert on public.cotacoes to authenticated;
