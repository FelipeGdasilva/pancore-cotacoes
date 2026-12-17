# Pancore Cotações

Sistema de cotação e emissão de propostas de **proteção veicular**, feito para o teste prático "Motor de cotações". O vendedor cadastra o cliente e o veículo, cota os planos com as tabelas de preço reais, ajusta a negociação e envia ao cliente uma proposta pública pelo WhatsApp. As negociações ficam num funil.

- **Aplicação publicada:** https://pancore-cotacoes.vercel.app
- **Marca da seguradora:** *Escudo · Proteção Veicular* (definida em `src/lib/marca.ts`)

## Acesso de demonstração (teste)

Credenciais **fictícias**, criadas apenas para a avaliação, num ambiente de teste no Supabase.

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | `admin@pancore.test` | `1234567` |
| Vendedor | `vendedor@pancore.com` | `1234567` |

O administrador acessa a Configuração. O vendedor cota, gerencia as próprias negociações e **não** acessa a Configuração.

## Fluxo de uso

1. **Nova negociação** (`/negociacoes/nova`): dados do cliente (nome, celular, e-mail) e do veículo (placa, tipo, marca, modelo, ano, valor FIPE e estado de circulação).
2. **Cotar planos:** o sistema mostra os planos disponíveis lado a lado, com mensalidade, adesão, participação e os serviços de cada um.
3. **Ajustar:** escolher o plano, marcar adicionais, aplicar cupom (5%, 10% ou 15%) e combinar outra adesão. Cada mudança recalcula os valores.
4. **Gerar cotação:** grava um retrato que não muda mais, com número sequencial, e a negociação entra no funil na etapa *Cotação*.
5. **Proposta:** um link público (`/proposta/<token>`), sem login, que abre bem no celular e é enviado pelo WhatsApp ou copiado.
6. **Funil** (`/negociacoes`): etapas *Novo lead → Cotação → Em negociação → Venda* e *Perdida*. Cada card tem atalho para a proposta, para o WhatsApp e para mover de etapa.

Veículos **fora da tabela** (modelo não coberto, ano abaixo do mínimo, acima do teto ou categoria sem faixa) também são gravados, sem planos, com o motivo.

## Rotas

| Rota | Acesso | O que é |
|---|---|---|
| `/login` | público | Entrar com e-mail e senha |
| `/` | logado | Início |
| `/negociacoes` | logado | Funil de negociações |
| `/negociacoes/nova` | logado | Nova negociação e cotação |
| `/configuracao` | **só administrador** | Dados carregados no banco |
| `/proposta/[token]` | público | Proposta enviada ao cliente |

## Stack

- **Next.js 16** (App Router, Server Actions, `proxy.ts`), **React 19**, **TypeScript**
- **Tailwind CSS 4**
- **Supabase**: Postgres, Auth e RLS (`@supabase/supabase-js`, `@supabase/ssr`)
- **Vercel** para a publicação

## Como rodar localmente

**Pré-requisitos:** Node.js 20.9 ou superior (exigência do Next.js 16) e um projeto no Supabase.

### 1. Instalar

```bash
git clone https://github.com/FelipeGdasilva/pancore-cotacoes.git
cd pancore-cotacoes
npm install
```

### 2. Variáveis de ambiente

Copie o modelo e preencha com a **Project URL** e a chave **publishable** do seu projeto Supabase (*Project Settings > API Keys*):

```bash
cp .env.example .env.local
```

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

O `.env.local` não é versionado. O app **não usa** a chave `service_role`/`secret` do Supabase e ela não deve ser colocada em nenhum arquivo do projeto.

### 3. Preparar o banco

No **SQL Editor** do Supabase, rode os arquivos nesta ordem (um por vez, esperando o *Success*):

1. `supabase/schema.sql` (tabelas, segurança e funções)
2. `supabase/seed/01_...` até `supabase/seed/06_...` (listas de veículos)
3. `supabase/seed/07_configuracao.sql` (regionais, bases, planos, tabelas de preço e faixas)

Os arquivos de `seed/` são gerados a partir de `src/data/dados.json` por `scripts/gerar-seed.ts` e podem ser rodados de novo sem duplicar dados. Depois do passo 3, o banco deve ter 5 regionais, 8 bases, 3 planos, 6 tabelas de preço e 298 faixas.

### 4. Criar os usuários

Em *Authentication > Users > Add user*, crie um administrador e um vendedor (marque **Auto Confirm User**). Em seguida, no SQL Editor, defina o papel e a base de cada um (troque pelos seus e-mails):

```sql
update public.perfis set papel = 'admin', base_id = 'ligados-internos'
 where email = 'admin@pancore.test';
update public.perfis set base_id = 'ligados-internos'
 where email = 'vendedor@pancore.com';
```

Todo usuário novo nasce como `vendedor`. Virar administrador só é possível por esse `update`, nunca pelo app.

### 5. Executar

```bash
npm run dev        # desenvolvimento em http://localhost:3000
npm run build      # build de produção
npm start          # serve o build de produção
```

## Conferência do motor de cálculo

O motor é uma função pura (`cotar`, em `src/lib/cotacao/motor.ts`) que não depende de tela nem de banco. O script abaixo roda os **casos `P01` a `P10`** do `dados.json` e mais regras extras (vigência de tabela, arredondamento, estado, adicionais, cupom e adesão), saindo com erro se algum caso não bater ao centavo:

```bash
npx tsx scripts/conferir-casos.ts
```

Também foram validados pela interface:

- **P01:** carro em SP, Hyundai Creta, FIPE R$ 77.829,00. Participação de 7% do valor FIPE = **R$ 5.448,03**.
- **P07:** Goiás, plano Essencial, adicionais `vidros_75` e `carro_reserva_mais_15_dias`. Os adicionais somam na mensalidade **final**, e não na original.
- **P10:** Pará, plano Principal, cupom de 10%. O desconto incide só sobre a mensalidade (com os adicionais), com meio centavo arredondado para cima, e **não** muda a adesão nem a participação.

### Principais decisões do cálculo

- **Dinheiro sempre em centavos inteiros.** Divisões (participação percentual e cupom) usam aritmética inteira com meio centavo para cima, sem decimais do JavaScript.
- **A cotação é recalculada no servidor ao gravar.** O que o navegador envia serve só de entrada. A base de quem cota vem do **perfil** do usuário, nunca do formulário.
- **A cotação gravada é imutável** (um gatilho do banco barra qualquer alteração ou exclusão). Se a tabela de preços mudar, a cotação antiga continua igual e faz-se uma nova.
- **Validade da proposta:** data da cotação + 7 dias.

## Segurança

- **Todas as rotas exigem login**, exceto `/login` e `/proposta/[token]`. A proteção é feita em `src/proxy.ts` e **repetida em cada página** (`exigirPerfil` e `exigirAdmin`), sem depender só do proxy.
- **RLS ligado em todas as tabelas.** Qualquer usuário logado lê a configuração, mas só o administrador escreve nela. Cada vendedor vê somente os próprios clientes, veículos, negociações e cotações. O administrador vê tudo.
- **Perfil `vendedor` não acessa `/configuracao`:** é redirecionado para `/?aviso=sem-permissao`.
- **A proposta pública** é lida por uma função do banco (`proposta_publica`) com um token UUID impossível de adivinhar. Ela **não expõe o celular nem o e-mail** do cliente.
- **Nenhuma chave secreta no código.** O app usa apenas a URL e a chave *publishable* do Supabase, que são públicas por desenho. O `.env.local` fica fora do Git.

## Estrutura

```
src/
├── proxy.ts                         proteção de rotas (Next.js 16)
├── app/
│   ├── login/                       tela de login
│   ├── proposta/[token]/            proposta pública
│   └── (app)/                       área logada (cabeçalho, início, funil, nova negociação, configuração)
├── lib/
│   ├── cotacao/                     motor de cálculo (motor.ts, tipos.ts, utilitarios.ts, carregar.ts)
│   ├── supabase/                    clientes e sessão do Supabase
│   ├── auth.ts                      perfil, exigirPerfil, exigirAdmin
│   ├── formatacao.ts                moeda, datas e valores
│   ├── negociacao.ts                etapas do funil
│   └── marca.ts                     nome e identidade da seguradora
└── data/dados.json                  tabelas da operação (fonte dos seeds)
supabase/
├── schema.sql                       tabelas, RLS, perfis e proposta pública
└── seed/                            importação do dados.json
scripts/
├── conferir-casos.ts                casos P01 a P10 e regras extras
└── gerar-seed.ts                    gera os SQL de seed a partir do dados.json
```

## Publicação (Vercel)

1. Importe o repositório na Vercel (preset *Next.js*).
2. Cadastre `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` em *Environment Variables*.
3. No Supabase, em *Authentication > URL Configuration*, informe o endereço da Vercel em *Site URL* e `https://<seu-dominio>/**` em *Redirect URLs*.

## Limitações conhecidas

- **Marca, modelo e valor FIPE são digitados à mão.** Não há consulta automática à API da FIPE. O modelo precisa ser escrito como a tabela FIPE escreve, porque é comparado com a lista de veículos cobertos.
- **A Configuração é só de leitura:** mostra as contagens dos dados carregados, mas ainda não permite editar regionais, bases, serviços, adicionais, planos, tabelas de preço e usuários.
- **Não há página de histórico de cotações** nem resumo do dia no Início. O funil mostra a última cotação de cada negociação, com o link da proposta.
- **A tela cota sempre com a data de hoje e a base do perfil do usuário.** Casos com data ou base específicas (como o `P08`, em data antiga) são conferidos pelo script, não pela interface.
- **Gravar a cotação faz 4 inserções em sequência, sem transação** (cliente, veículo, negociação e cotação). Se a última falhar, sobram registros inofensivos de cliente e veículo.
- **A marca "Escudo" é provisória.**
