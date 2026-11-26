# Fluxo C — Console de Teste (Faiston)

Sisteminha pra acompanhar a execução dos testes do Fluxo C (Despacho NEXO) —
só as frentes que a Faiston precisa validar como cliente final: **Operador (web)**
e **App do técnico**. Backend fica fora (responsabilidade do time de LP/NEXO).

Cada caso de teste é validado em **dois níveis** — *Validação técnica* e *Validação
na operação* — cada
um com seu próprio status (Não testado / Aprovado / Reprovado / Bloqueado / N/A),
além de histórico de observações (com autor) e **upload de prints de tela** (ficam
salvos no Postgres, então qualquer um do time com o link vê o andamento e as
evidências — sem precisar de login).

## Os dois níveis de teste

Passar na validação técnica não quer dizer que passa na operação: quem acompanha o
projeto percorre o caminho que conhece, e quem opera usa o sistema do jeito dele. Um
caso aprovado só na validação técnica virava "Aprovado", sumia da pauta e voltava como
problema depois — então o status foi desdobrado em dois:

| Nível | Campo | Quem marca |
|---|---|---|
| **Validação técnica** (`interno`) | `status`, `testado_por`, `testado_em`, `chamado` | quem acompanha o projeto de perto |
| **Validação na operação** (`operacao`) | `status_operacao`, `testado_por_operacao`, `testado_em_operacao`, `chamado_operacao` | quem roda o processo no dia a dia |

O que vale pra fora (tela, exportação, pauta da reunião, KPIs) é o **consolidado**
`status_geral`, derivado dos dois — nunca gravado. A regra está em `app/niveis.py`:

1. **Reprovado** ou **Bloqueado** em qualquer nível derruba o caso (Reprovado ganha);
2. **N/A** num nível = aquele nível não se aplica, quem decide é o outro;
3. **Aprovado** só com os **dois** níveis aprovados;
4. um lado aprovado e o outro em aberto vira um estado intermediário explícito:
   **Pendente na operação** ("falta a operação") ou **Pendente na técnica**
   ("falta o meu teste").

Esses dois estados intermediários continuam aparecendo na pauta da reunião e nos
KPIs — é justamente o que não se quer perder de vista. As observações também dizem
de qual teste vieram (`nivel`: `interno` ou `operacao`), e os estágios das situações
seguem exatamente o mesmo modelo.

### Na Gestão de Ativos

O mesmo mecanismo vale para os ajustes, só que no fim do ciclo de vida. O `status`
do ajuste vai de `levantado` até `entregue` (ou `descartado`) — **"validado" não é
mais um passo que se marca à mão**. Depois de entregue, o ajuste é validado nos dois
níveis (`validacao` + `validado_por`/`validado_em` e `validacao_operacao` +
`validado_por_operacao`/`validado_em_operacao`), e o `validacao_geral` sai da mesma
regra de `app/niveis.py`. O ajuste só é dado como pronto — `fechado`, fora da pauta e
do "em aberto" — quando foi descartado ou validado dos dois lados; entregue e
conferido só na técnica continua na reunião.

Na migração, ajuste que estava `validado` volta para `entregue` com a validação
técnica aprovada, esperando a operação confirmar. Uma chamada antiga que ainda mande
`status: "validado"` é traduzida para isso mesmo, em vez de fechar o item.

Na migração, o que já estava gravado continua sendo o **meu teste**: todo caso
antes "Aprovado" passa a aparecer como *Pendente na operação* até a operação validar.

### Reprovado que virou Aprovado: avisar a operação

Quando um teste que estava **Reprovado** passa para **Aprovado** — num caso, num
estágio de situação ou num ajuste da Gestão de Ativos, em qualquer um dos dois
níveis —, o sistema deixa um lembrete pra você contar à operação que o bug foi
corrigido ou a feature chegou. A regra está em `app/resolvidos.py`:

- só a virada direta **Reprovado → Aprovado** gera lembrete (Bloqueado ou Não
  testado → Aprovado não é "algo que quebrou e foi consertado");
- é por nível, não pelo consolidado: a técnica reaprovando um caso reprovado deixa o
  caso como *Pendente na operação*, e é aí que a operação precisa ser avisada;
- a **mensagem já vem rascunhada** (o problema que havia, como deve funcionar agora,
  quem aprovou e quando, o chamado de teste); no ajuste ela diz se foi correção de
  bug ou melhoria;
- o item fica na lista até alguém marcar **Já avisei a operação** (dá pra desfazer).
  Reprovar e aprovar de novo antes de avisar atualiza o mesmo item, sem duplicar.

Onde aparece: botão **Avisar operação** (com contador) ao lado de *Novidades*, tanto no
Dispatcher quanto na Gestão de Ativos — abre a lista com *Copiar mensagem*, *Já avisei*
e *Ver o teste*; seção **07 — Resolvidos** da pauta (`/relatorio`), que some quando
não há nada a comunicar; API `GET /api/resolvidos?comunicado=false` e
`PATCH /api/resolvidos/{id}`; e as ferramentas MCP `listar_resolvidos_para_comunicar`
e `marcar_resolvido_comunicado`.

**Histórico anterior ao recurso.** Toda mudança de status já ficava na trilha de
Novidades, então dá pra reconstruir o que virou de Reprovado para Aprovado *antes* do
lembrete existir. Pela tela: **Avisar operação → Puxar o histórico antigo** (escolhe a
data, *Ver o que tem* lista o achado, *Criar N lembretes* confirma). Também por
`POST /api/resolvidos/resgatar` e pela ferramenta MCP `resgatar_resolvidos_antigos`. Sem `aplicar=true` é só **simulação** — devolve a lista
do que seria criado e não grava nada; `desde=AAAA-MM-DD` ignora viradas mais antigas.
Vale a mesma regra de hoje (passar por "Não testado" no meio não conta), os itens
resgatados levam a data da aprovação original, e rodar de novo não duplica. Teste
excluído, ajuste apagado ou estágio renomeado são ignorados.

## Stack

- **Backend**: FastAPI + SQLAlchemy
- **Banco**: PostgreSQL (Railway) — localmente cai pra SQLite automaticamente se
  `DATABASE_URL` não estiver definida
- **Frontend**: HTML/CSS/JS puro, servido pelo próprio FastAPI (`/static`)
- **Prints**: guardados como bytes direto no Postgres (coluna `bytea`) — sem
  depender de S3/Cloudinary. Se o volume de imagens crescer muito no futuro, migrar
  pra um object storage é o próximo passo natural, mas pra uso interno de QA isso
  não deve ser necessário.

## Rodando localmente

```bash
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Abre em `http://localhost:8000`. Sem configurar nada, usa um arquivo `fluxoc.db`
(SQLite) na pasta do projeto — apaga esse arquivo se quiser resetar os dados locais.

## Deploy no Railway

1. Suba este repositório pro GitHub (`git init` já foi feito aqui — só criar o repo
   vazio no GitHub e rodar `git remote add origin <url> && git push -u origin main`).
2. No Railway: **New Project → Deploy from GitHub repo** e escolha este repositório.
3. No mesmo projeto Railway, clique em **+ New → Database → Add PostgreSQL**. Depois
   vá no serviço web → aba **Variables** → **New Variable** → cole a referência
   `${{Postgres.DATABASE_URL}}` (o Railway não injeta isso automaticamente entre
   serviços — precisa adicionar essa referência na mão uma vez).
4. Confirma que o Railway detectou o `Procfile` / `railway.json` (build via Nixpacks,
   start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`). Se ele pedir,
   defina manualmente o start command com esse mesmo valor.
5. Deploy. Na primeira subida, o app cria as tabelas e semeia os 51 casos de teste
   automaticamente (idempotente — não duplica se você reiniciar o serviço).
6. Pega o domínio público que o Railway gera (Settings → Networking → Generate
   Domain) e manda pra Bruna, Rodrigo e Luís — sem senha, é só abrir o link.

## Estrutura

```
app/
  main.py            # app FastAPI, monta static/, cria tabelas, semeia dados
  database.py         # engine/session — lê DATABASE_URL (Postgres) ou usa SQLite local
  models.py            # TestCase, Observation (+ ObservationRevision, a trilha), Screenshot
  schemas.py            # Pydantic
  seed_data.py           # os 51 casos de teste (fonte: dashboard LP 02/07) + migração de observações antigas
  seed_financeiro.py      # testes do Módulo Financeiro (retorno do Financeiro, 26/11/2026) e os ajustes pedidos
  routers/cases.py        # API: listar/atualizar casos, observações, upload/download/remover print, resumo
  modulos.py                # catálogo de módulos do backlog de ajustes (uma entrada = uma aba)
  routers/ativos.py        # API: ajustes por módulo (Gestão de Ativos, pendências da LPD...) e o catálogo
  routers/nomes_tiflux.py  # API: nome padrão do chamado de teste no Tiflux
  routers/resolvidos.py    # API: lembretes de "reprovado que virou aprovado — avisar a operação"
  resolvidos.py            # a regra da virada e o rascunho da mensagem
  nomes_tiflux.py          # a regra do nome ([TESTE IA] - rodada - assunto)
  routers/relatorio.py      # página /relatorio — a pauta da reunião semanal
  relatorio.py               # monta o HTML da pauta (usado pela rota e pelo script)
  assets/                     # CSS e logo da marca Faiston embutidos na pauta
  mcp_server.py                # servidor MCP (ver seção "Conectar no Claude/Cowork" abaixo)
static/
  index.html, style.css, app.js   # frontend
tools/
  relatorio_reuniao.py            # gera a pauta como arquivo .html
```

## Conectar no Claude/Cowork via MCP

O app expõe um servidor MCP em `/mcp` com um subconjunto das operações (listar
casos, ver detalhe, atualizar status, adicionar observação, resumo de execução
e o quadro de tarefas), pra dar pra pedir essas coisas em linguagem natural
direto do Claude, sem abrir a tela.

O servidor MCP faz um mini fluxo OAuth: ao "Vincular" o conector, o Claude
abre uma telinha (`/mcp-login`) pedindo o `MCP_TOKEN` como senha — só depois
disso ele ganha acesso. Isso é necessário porque a tela de conectores do
Claude/Cowork sempre tenta vincular via OAuth (não aceita um token solto na
URL).

### 1. Configurar as variáveis

- **`MCP_TOKEN`** — a senha pedida na telinha de login.
  - Local: defina no seu `.env` (gere um valor com
    `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`).
  - Railway: serviço web → aba **Variables** → **New Variable** → `MCP_TOKEN`.
- **`PUBLIC_BASE_URL`** — a URL pública do app, sem barra no final (ex.:
  `https://web-production-xxxx.up.railway.app`). Necessária pro OAuth saber
  pra onde redirecionar; sem ela, o vínculo falha em produção.
  - Railway: mesma aba **Variables** → `PUBLIC_BASE_URL` com o domínio do
    serviço (Settings → Networking → o domínio gerado).

Depois de configurar as duas, redeploy o serviço.

### 2. Adicionar o conector

Com o app rodando (local ou no domínio do Railway), a URL do servidor MCP é
`https://<seu-dominio>/mcp`.

- **Claude.ai / Claude Cowork (Settings → Conectores → Adicionar conector
  personalizado)**: cole `https://<seu-dominio>/mcp` no campo de URL, deixe os
  campos de OAuth Client ID/Secret em branco, e clique **Adicionar**. Na tela
  seguinte ("Vincular"), o Claude abre a telinha de login — digite o
  `MCP_TOKEN` e pronto.
- **Claude Code (CLI)**, alternativa sem OAuth (usa header direto):
  ```bash
  claude mcp add --transport http fluxo-c https://<seu-dominio>/mcp \
    --header "Authorization: Bearer <MCP_TOKEN>"
  ```

Depois disso as ferramentas (`listar_casos`, `obter_caso`,
`atualizar_status_caso`, `adicionar_observacao`, `atualizar_observacao`, `resumo_execucao`,
`listar_tarefas`, `criar_tarefa`, `listar_ajustes_ativos`, `criar_ajuste_ativos`,
`validar_ajuste_ativos`, `gerar_nome_tiflux`, `listar_nomes_tiflux`,
`listar_resolvidos_para_comunicar`, `marcar_resolvido_comunicado`
— `listar_ajustes_ativos` e `criar_ajuste_ativos` aceitam `modulo`; sem ele, valem
pra Gestão de Ativos como antes)
ficam disponíveis pra pedir direto na
conversa, tipo "marca o FC-12 como aprovado" ou "lista os casos reprovados do
Grupo B". As ferramentas de status e observação aceitam `nivel`
(`interno`, o padrão, ou `operacao`) — "marca o FC-12 como aprovado na operação"
mexe só no nível da operação.

Detalhe técnico: o "login" fica guardado em memória do processo — se o
serviço reiniciar no Railway, o conector pode precisar ser vinculado de novo
(o token de acesso emitido dura 30 dias, sem renovação automática).

## Pauta da reunião semanal (`/relatorio`)

Toda semana a conversa com o time de dev começa pela mesma pergunta — *o que
ainda não está aprovado?*. Em vez de garimpar isso na tela caso a caso, o app
serve a resposta pronta em **`/relatorio`**: uma página só, no padrão visual da
Faiston, com tudo que está em aberto, na ordem em que interessa discutir:

1. **Pontos para a reunião** — os que ainda não foram resolvidos, separados
   entre *aguardando retorno* (já cobrados da outra ponta) e *a levantar*.
2. **Reprovados e bloqueados** — tudo que falhou numa lista só, caso de teste
   solto e estágio de situação lado a lado, com o problema encontrado e
   **todas** as observações anotadas. Num estágio reprovado cada observação
   costuma ser um ajuste diferente sendo pedido, não variação do mesmo
   comentário — mostrar só a última perdia o resto da conversa.
3. **Situações — onde cada cenário parou** — os próximos estágios da fila de
   cada situação (no máximo três; a lista inteira viraria parede de texto). O
   que está reprovado já apareceu no item 2.
4. **Ajustes por módulo** — os que ainda não foram validados, no formato *hoje é
   assim / deveria ser assim*, agrupados por módulo (na ordem do catálogo) e depois
   por leva; a etiqueta de cada bloco mostra o módulo. O KPI "Ajustes em aberto"
   soma todos os módulos.
5. **Track One — piloto com os técnicos** — em que pé está cada fase (situação,
   versão testada, quantos responderam, nota e o que falta pros critérios) e os
   relatos de problema/melhoria que **ainda não viraram item de backlog** — que
   são justamente os que ninguém está tratando.
6. **Testes ainda não executados** — a fila, resumida por estágio.

A pauta cobre **os três fluxos de uma vez**: a reunião é uma só, e um estágio
reprovado no Fluxo B precisa da mesma conversa que um do Fluxo C. Quando há
item de mais de um fluxo, cada linha ganha a etiqueta do fluxo. Pra ver um
fluxo isolado, `/relatorio?fluxo=C`.

No topo ficam os números da semana em aberto. O resto é lista: cada seção é
uma sequência de linhas pra ler de cima pra baixo, sem gráfico nenhum — numa
reunião projetada o que conta é conseguir ler o item e decidir.

O botão **Pauta da reunião**, ao lado do *Exportar Excel*, abre a página do
fluxo aberto numa aba nova — dá pra projetar direto ou imprimir em PDF (o CSS
já tem regras de impressão).

### Anotar o retorno do time

Cada **ponto** e cada **ajuste** da pauta tem um campo *Retorno do time*: uma
data (o prazo que eles prometeram) e um texto livre (o que ficou combinado).
Dá pra preencher durante a própria reunião, direto na página — o botão salva na
API na hora, e `Ctrl+Enter` no texto salva sem tirar a mão do teclado.

O retorno fica guardado no ponto/ajuste, então também aparece no painel de
Pontos e no card do ajuste na tela normal do app; no ajuste dá pra editar
também pelo modal de edição (✎).

Num arquivo `.html` gerado pelo script não há servidor pra receber, então lá o
retorno aparece só como leitura — o que já foi anotado continua visível.

A página é montada na hora, a partir do banco: não tem cache e não precisa de
geração prévia. Como todo o resto do app, é aberta — quem tem o link vê.

Pra ter a mesma pauta como **arquivo** (mandar por e-mail, anexar na ata,
guardar a foto da semana):

```bash
python3 tools/relatorio_reuniao.py --base-url https://SEU-APP.up.railway.app
# gera relatorio-reuniao.html na pasta atual

# guardando também os JSONs que originaram a pauta
python3 tools/relatorio_reuniao.py --base-url https://SEU-APP.up.railway.app --dump-dir ./dump

# e, depois, remontar a mesma pauta sem rede
python3 tools/relatorio_reuniao.py --json-dir ./dump --out pauta-11-08.html
```

O HTML é autocontido (CSS e logo embutidos, sem CDN) — abre offline e pode ser
anexado num e-mail sem quebrar.

## Primeiro acesso — o guia "Como usar"

Quem abre o link pela primeira vez (sem time escolhido e sem nome) cai num passo
a passo de 6 telas antes de qualquer outra coisa: o que é o console, quem está
entrando, os módulos, as visões do Dispatcher, **os fluxogramas** e a rotina do
dia a dia.

O passo dos fluxogramas não é print nem texto: ele busca `/api/diagramas` e
desenha o Mermaid de verdade ali dentro, com um botão por diagrama (*como está
hoje* / *como deveria funcionar*, por fluxo). Assim o desenho do guia nunca fica
desatualizado em relação ao que o time editou. O botão **Abrir este fluxograma em
tamanho grande** fecha o guia e leva pro mesmo diagrama já aberto na visão
*Fluxos (diagramas)*.

O passo 2 é onde a pessoa se identifica — escolhe o time e digita o nome, que já
cai no campo *Testando como* do topo. Fechar o guia de qualquer jeito (pelo ✕,
pelo *Pular o guia* ou pelo Esc) marca `fluxoc_guia_visto` no `localStorage`, e o
guia não aparece de novo sozinho. Pra reabrir: botão **Como usar**, no topo da
tela, a qualquer momento.

Quem já usava o console (time gravado no navegador) não é interrompido — continua
caindo direto na tela, como antes.

## Nome padrão do chamado no Tiflux

Cada teste rodado vira um chamado na mesa **TESTE - FAISTON ONE** do Tiflux, e cada
um vinha com um título diferente (`[TESTE IA] - TESTE`, `[TESTE IA] - `, sem
prefixo nenhum…) — depois não dava pra saber qual chamado foi de qual teste.
Agora todo teste tem um nome no mesmo formato:

```
[TESTE IA] - T01 - CHAMADO AGENDADO — TÉCNICO ACEITA, SEM OCORRÊNCIA
[TESTE IA] - T02 - ATRIBUIR TÉCNICO MANUALMENTE
[TESTE IA] - OP01 - CHAT COM N2
```

| Parte | O que é |
|---|---|
| `[TESTE IA]` | o prefixo que o time já usa na mesa de teste |
| `T01` / `OP01` | a rodada, logo no começo: **T** = validação técnica, **OP** = validação na operação, e o número da vez |
| assunto | o título da situação, o resultado esperado do caso ou o que a pessoa digitou — em maiúscula e cortado numa palavra inteira |

Refazer o mesmo teste gera a **próxima rodada** (`T02`, `T03`…): nome parecido, nunca
igual a um já usado. A rodada conta **pelo assunto**, sem ligar pra acento e caixa
("distancia" e "Distância" são o mesmo teste) — e a partir da segunda rodada o texto
da primeira é reaproveitado, então só o número muda. Cada rodada fica gravada na
tabela `nomes_chamado_tiflux` e o número nunca volta. O título inteiro fica em até 90
caracteres. A regra está em `app/nomes_tiflux.py`.

Na tela:

- **Nome p/ Tiflux** (no topo, ao lado de *Exportar tudo*) — o gerador avulso, pra
  qualquer teste, inclusive os que não estão numa situação: descreve o que vai ser
  testado, escolhe técnica ou operação, e o nome sai copiado. Embaixo ficam os
  últimos nomes gerados, com botão de copiar.
- Em cada **situação**, o bloco *Nome do chamado no Tiflux*, com uma linha pra técnica
  e outra pra operação, usando o título da situação. Os casos soltos (`FC-…`) têm o
  mesmo bloco embaixo de cada campo de chamado.

Gerar uma rodada nova num card pede confirmação, porque o número fica reservado.

- `GET  /api/nomes-tiflux` — todos os nomes já gerados (`?code=SIT-01` filtra os de um card)
- `POST /api/nomes-tiflux` — gera a próxima rodada (body: `{"assunto": "..."}` ou `{"code": "SIT-01"}`,
  mais `"nivel": "interno|operacao"` e `"gerado_por"`)
- MCP: `gerar_nome_tiflux` e `listar_nomes_tiflux` — "gera o nome do Tiflux pro teste de chat com N2 na operação"

## Entrar não tem senha

Escolher o time (**LP Digital** ou **Faiston**) é identificação, não login: define
de quem são as *Novidades* e quais abas aparecem (*Técnicos* é só do time
Faiston). Não existe senha em nenhum dos dois — quem tem o link, entra.

A senha que a Faiston pedia (`FAISTON_SENHA` + `POST /api/perfil/entrar`) foi
removida: atrapalhava mais do que protegia, já que o link em si nunca foi
secreto. O `MCP_TOKEN` da telinha `/mcp-login` é outra coisa e continua valendo —
ele protege o conector MCP, não a tela.

## Agenda e Todo estão ocultas

As abas **Agenda** (compromissos do time) e **Todo** (tarefas do desmame da
planilha) saíram da barra de módulos: o time deixou de tocar o planejamento por
aqui, e aba que ninguém abre só polui a tela de quem chega agora.

Só a entrada na barra sumiu. O módulo, as rotas (`/api/agenda`, `/api/todo`), as
ferramentas MCP (`listar_tarefas`, `criar_tarefa`) e as abas do *Exportar tudo*
continuam de pé, com os dados intactos. Pra trazer as abas de volta, esvazie
`MODULOS_OCULTOS` em `static/app.js` — nada mais precisa mudar.

## Colar print (Ctrl+V)

Print é a evidência mais rápida de anexar e a mais difícil de contestar, então dá
pra colar imagem direto da área de transferência em três lugares: **caso de
teste** e **estágio de situação** (Dispatcher) e **ajuste** (Gestão de Ativos).

Como a tela mostra vários cards ao mesmo tempo, colar precisa de um destino:
clique no card onde a imagem deve entrar — ele ganha uma borda azul e a caixinha
de anexo passa a dizer *Ctrl+V pra colar* — e cole. Colar sem ter escolhido um
card mostra um aviso em vez de anexar em algum lugar aleatório. Arrastar o
arquivo pra cima da caixinha ou clicar nela pra escolher no disco continua
funcionando como antes.

Com um modal aberto o Ctrl+V volta a ser colagem de texto nos campos dele, sem
anexar imagem.

## Gestão de Ativos — ajustes (v2 e as próximas)

> **Módulos.** O backlog de ajustes é um só e atende a mais de um módulo: cada
> ajuste tem um campo `modulo` (ver [Módulos do backlog](#módulos-do-backlog)
> mais abaixo). Tudo que está descrito nesta seção vale pra todos eles; "Gestão
> de Ativos" é só o módulo original (`ativos`, v2).

O módulo **Gestão de Ativos** do Faiston One já está no ar; a aba *Gestão de
Ativos* aqui no console é o backlog dos ajustes pedidos em cima dele. A aba
aparece pros dois perfis: a Faiston levanta os ajustes, a LP é quem desenvolve
— sem ver a lista, a LP dependia de alguém repassar item por item. Cada ajuste é
um item no formato que o time já usa:

- **como está hoje** (`atual`) × **como deve ser** (`esperado`);
- classificado como **Bug** (está quebrado) ou **Melhoria** (funciona, mas
  precisa evoluir);
- com área/tela, prioridade, responsável e situação (Levantado → Em análise →
  Em desenvolvimento → Entregue → Validado, ou Descartado).

A lista sai **ordenada por prioridade** (Alta → Média → Baixa → A definir), com o
número do item como desempate — tela, API e MCP usam o mesmo critério. O número
não muda de lugar junto: ele é a identidade do ajuste ("o ajuste 4"), não a
posição na fila.

Os 7 ajustes levantados pra **v2** vêm semeados (`seed_ativos_ajustes` em
`app/seed_data.py`) — idempotente: redeploy não duplica nem sobrescreve o que o
time já editou ou moveu de situação na tela.

**Próximas levas:** o campo `versao` agrupa a rodada de ajustes e não tem nada
chumbado no código. Ao cadastrar um ajuste digitando uma versão que ainda não
existe (`v3`, `v4`…), a aba dessa versão aparece sozinha na tela, com o histórico
das anteriores intacto ao lado. Dá pra cadastrar pela tela (**Novo ajuste**) ou
pelo Claude, via a tool MCP `criar_ajuste_ativos`.

### Módulos do backlog

Além da Gestão de Ativos, o backlog acompanha as **pendências da LPD** (Dispatcher
e finalização do projeto). Em vez de uma tela por módulo, o ajuste ganhou o campo
**`modulo`** e a tela de ajustes (versões, estatísticas, filtros, card, modal,
prints Ctrl+V, observações com trilha) é a mesma pra todos. As abas da barra de
módulos são **geradas a partir do catálogo** (`GET /api/ativos/modulos`), visíveis
aos dois perfis (Faiston e LP), cada uma com o próprio badge de itens em aberto.
O Projetos **mora dentro do Dispatcher** e não tem aba na barra (ver abaixo).

| `modulo` | Onde aparece | Versão padrão | O que acompanha |
|---|---|---|---|
| `ativos` | aba Gestão de Ativos | v2 | o backlog original (inclusive os relatos dos técnicos) |
| `plataforma` | aba **Geral** | v1 | SLA, perfis e permissões do Dispatcher, Dashboard, relatórios com exportação, publicação nas lojas (Google Play e App Store) |
| `financeiro` | aba Financeiro | v1 | Módulo Financeiro |
| `projetos` | Dispatcher → aba de fluxo **Projetos** → Pendências | v1 | Fluxo de Projetos |

A chave `plataforma` só mudou de nome na tela (**Geral**). O antigo módulo
`dashboard` foi incorporado a ela: `migrar_modulos_aposentados` (`app/seed_data.py`,
roda no boot antes do seed) leva os itens que já existiam pro Geral, no fim da mesma
versão e sem repetir número, e quem ainda manda `modulo="dashboard"` (conector,
script) cai no Geral (`ALIASES` em `app/modulos.py`).

**Dentro do Dispatcher.** O catálogo marca o módulo com `dispatcher_fluxo`. O
**Projetos** é uma 4ª aba de fluxo, ao lado de A/B/C, só com as visões **Fluxos**
(desenho do processo, o mesmo editor de diagramas, guardado com `fluxo = "projetos"`)
e **Pendências** — sem Testes nem Situações, que não se aplicam a ele. A visão
Pendências é o mesmo painel de ajustes (um só, montado ali por dentro), e "Avisar
operação" e "Novidades" são os da barra do Dispatcher.

**Finalização do Fluxo A = Situações do Fluxo A.** O Fluxo A não tem módulo de
pendências nem visão "Pendências": o que a LPD pediu pra finalizá-lo (busca de
chamados, migração das telas de Calendário Técnico, Self-Storage e Cadastro de
Técnico, vinculação dos chamados logísticos às bases técnicas, troca de informações
na 2ª e 3ª oferta e o bug do chamado que reaparece pra aceite) vive na visão
**Situações** do Fluxo A, uma situação de um estágio por item (`FLUXO_A_FINALIZACAO`
em `app/seed_data.py`). `migrar_fluxo_a_para_situacoes` roda no boot, é idempotente e
**não repete o que já existe**: compara o título (sem acento nem caixa) com as
situações do Fluxo A, inclusive as excluídas, que não ressuscitam. Os ajustes que
já estavam no antigo módulo `fluxo-a` viram situação levando junto as validações
(técnica e operação), as notas com a trilha de edições, os prints, o retorno do time
e o prazo, e saem do backlog.

- **Numeração por módulo + versão:** cada módulo conta do 1 por conta própria
  (`Financeiro v1 #01`, `Geral v1 #01`…). Mover um item de módulo ou de versão
  renumera ele pro fim do destino, sem pular lugar.
- **`modulo` desconhecido** (ou vazio) cai em `ativos` — a normalização
  (`norm_modulo`) nunca levanta erro, então um conector antigo que não manda o
  campo continua caindo na Gestão de Ativos, v2.
- **Relatos dos técnicos** (Track One) continuam virando ajuste de `ativos`, na
  leva ativa de `ativos` — as levas dos outros módulos não entram na conta.
- **Pendências da LPD semeadas:** `seed_pendencias_lpd` (`app/seed_data.py`, chamado
  em `app/main.py`) cria os 8 itens da v1 — `responsavel="LPD"`,
  `autor="Pendências LPD"`, situação *Levantado*, idempotente por
  (módulo, versão, título). Onde a lista da LPD só nomeia a entrega (SLA,
  Financeiro, Projetos) o "como está hoje" diz que o escopo ainda não foi
  detalhado — o detalhamento entra pela tela quando a LPD passar.
- **Migração:** `migrate_schema` acrescenta a coluna (`modulo VARCHAR NOT NULL
  DEFAULT 'ativos'`) em bancos que já existiam; os itens antigos viram `ativos`.
  Funciona em SQLite e Postgres e é idempotente.

**Módulos com processo a desenhar (`processo: true`).** O Financeiro ainda não tem
processo desenhado — não há "como está hoje" pra comparar —, então a aba dele ganha,
acima da lista de pendências, o **editor de diagramas** dos fluxos do Dispatcher
(Mermaid, com "Editar aqui" e o editor completo). Os diagramas são os mesmos de
`/api/diagramas`, guardados com `fluxo` = a chave do módulo (`financeiro`); nascem
como "Como deveria funcionar". Ficam separados dos fluxos do Dispatcher (não
aparecem na visão *Fluxos* nem no tutorial), e as Novidades deles entram na trilha
dos módulos de ajustes, com o nome do módulo. (O Projetos desenha o processo na
visão *Fluxos* da própria aba de fluxo, e as Novidades dele ficam na trilha do
fluxo `projetos`.) As dúvidas e decisões em aberto continuam na lista de
pendências. Nada de etapa ou regra vem semeado além do que a LPD descreveu.

**Fluxogramas: tela cheia, apresentação e telinhas.** Cada diagrama abre em **tela cheia**
(Fullscreen API, com overlay em CSS de reserva) com zoom e "mãozinha" (arrastar, roda do
mouse, pinça, `+` `-` `0`). Nela, **Apresentar** (`P`) vai revelando o fluxo passo a passo,
com a câmera acompanhando; **Animar** (`A`) faz as setas correrem. Passar o mouse numa caixa
destaca ela e as vizinhas. O acabamento (cor por ator pelo prefixo do rótulo — `Técnico ·`,
`Operador`, `Cliente`, `Financeiro` —, pílulas de início/fim e legenda) é pós-processamento do
SVG (`estilizaDiagrama`): não muda o código Mermaid salvo.

Além do automático, dá pra **escolher a cor da caixa** no "Editar aqui": a linha **Destaque** da
barra adiciona uma caixa em pílula com degradê (8 cores: azul, verde, turquesa, roxo, magenta,
vermelho, laranja, grafite) e o botão 🎨 de cada etapa troca a cor (ou volta ao "Auto"). A cor é
propriedade da caixa e vai pro código como `class n1 pill_verde;` (com um `classDef` de
preenchimento sólido de reserva), então sobrevive ao salvar e é relida pelo editor. Vale só pra
etapa comum (botão, decisão e notificação têm cor própria) e sobrepõe a cor automática.

**Onde a ação acontece (ambientes).** Pra mostrar em que sistema/lugar cada etapa é feita, o time
mantém um **catálogo de ambientes** (⚙ Ambientes, na barra do "Editar aqui"): cada um tem nome,
**cor livre** e um de 5 **estilos** (pílula com degradê, sólido, suave, tracejado, faixa lateral — o
estilo distingue mesmo em preto e branco). Vem com sugestões (Faiston One, App do técnico, Tiflux,
WhatsApp, SAP Business One, Planilha, E-mail, Presencial) que podem ser editadas ou apagadas. Na
barra, a linha **Onde acontece** adiciona uma etapa já no ambiente; o 🎨 da caixa troca o ambiente
(ou volta ao automático). O diagrama guarda só *qual* ambiente é (`class n1 amb_faiston_one;`, sem
`classDef`): a aparência sai sempre do catálogo, então recolorir um ambiente repinta todos os
fluxogramas, e apagar um deixa a caixa sem estilo em vez de com uma cor "congelada". Uma legenda
**Onde acontece** mostra só os ambientes que aparecem em cada desenho. O catálogo fica em
`diagrama_ambientes` (uma linha só, JSON; `GET/PUT /api/diagramas-ambientes`): por ser linha única,
o que o time apaga não volta a cada subida do app.

Cada etapa pode ter uma **telinha** (protótipo de tela, não a tela real): no "Editar aqui", o
botão 🖼 da caixa abre o construtor — **celular** (app do técnico) ou **web** (sistema do
operador; o padrão sai do ator da etapa: `Tec.` → celular, o resto → web). Blocos gerais (barra
de título, texto, campo, botão, status, lista, mapa, notificação, aviso, abas, tabela com selos
`{verde}Ok`) e blocos de sistema web (menu lateral, indicadores, filtros, formulário em
2 colunas, cartão, janela de confirmação); na web o 1º menu vira a barra lateral e o título,
o cabeçalho. Tem modelos prontos de celular e de web e "copiar de outra etapa". Fica guardada em `diagrama_telas` (`/api/diagramas-telas`,
`PUT/DELETE /api/diagramas/{id}/telas/{no_id}`), ligada à caixa pelo id dela no Mermaid. A caixa
ganha um selo que abre a tela grande, e na apresentação a tela da etapa atual aparece num painel
ao lado do fluxo. Os diagramas do seed que o time exclui ficam registrados em
`diagramas_seed_removidos` e não voltam a cada subida do app.

**Como acrescentar um módulo:** uma entrada na lista `MODULOS` de
`app/modulos.py` (`key`, `label`, `titulo`, `descricao`, `versao_padrao` e, opcionais, `testes_fluxo` se o módulo tem casos de teste, `processo:
True` se o processo ainda precisa ser desenhado na aba, ou `dispatcher_fluxo` se o
módulo mora numa aba de fluxo do Dispatcher em vez de ter aba própria). A ordem
da lista é a ordem das abas. Não precisa de migração, tela nem rota nova — a aba,
o select do modal, a pauta (`/relatorio`), o export e o MCP já enxergam o módulo.

### Testes do Módulo Financeiro (sandbox)

O Financeiro também tem **testes no mesmo padrão dos Fluxos A/B/C**, na própria aba
**Financeiro** da barra de módulos (a mesma do processo e das pendências): ela ganhou duas
seções, **Testes** (aberta por padrão), **Fluxograma** (os diagramas do processo) e **Pendências** (as levas de ajustes). A seção
Testes lista os casos `FIN-01` a `FIN-17` — chamado, validação técnica e na operação,
observações com autor, prints, Excel e pauta. Os casos são `TestCase` com `fluxo = "financeiro"`,
agrupados pelo que o teste valida (valor do serviço, despesas, divergência/recusa/ajuste,
repasse e tipo de técnico, fechamento/NF/pagamento).

Quem liga isso é o campo `testes_fluxo` do catálogo (`app/modulos.py`): o módulo que o declara
ganha a seção Testes com os casos daquele fluxo. O painel de testes do Dispatcher (indicadores,
filtros, cartões) é um só — na aba do módulo ele é montado por dentro, e no Dispatcher volta
pro lugar. Não há aba "Financeiro" entre os fluxos do Dispatcher.

O que entrou veio do **retorno do time do Financeiro em 26/11/2026** (`app/seed_financeiro.py`):

- **Resultado já gravado, na validação na operação** — quem testou foi o Financeiro, então
  `status_operacao`, `chamado_operacao` e `testado_por_operacao` vêm preenchidos e a validação
  técnica fica em aberto (o consolidado de um teste aprovado pelo Financeiro é *Pendente na
  técnica*, nunca "Aprovado" de vez).
- **OK**: FIN-01 (234301), FIN-02 (234303), FIN-03 (234304), FIN-08 (234310) — aprovados.
- **OK com ajuste ou dúvida**: FIN-09 (234305), FIN-10 (234306), FIN-11 (234308) e FIN-07
  (KM estimado) — aprovados, com a observação do Financeiro (marcada em vermelho).
- **Em andamento / aguardando**: hora adicional > 3h, cálculo do KM (GPS), repasse do Luis
  (234307, esperando o PAI), sigla T1 e o fechamento do mês (irreversível), NF, pagamento e
  notificações — ficam *Não testado* com a observação do porquê.
- **Bloqueado**: FIN-13 (técnico CLT não gera lançamento) — não há perfil CLT no sandbox.
- **Ajustes e dúvidas** viram 8 itens do backlog do módulo Financeiro (v1, responsável LPD):
  tela de ajuste/aprovação mais visual e cronológica, apagar as opções "sem tarifa" sem valor,
  fechar a tela depois de aprovar, tirar hora extra/KM/alimentação dos Custos adicionais,
  comprovante obrigatório no estacionamento, alinhar o campo de divergência, esclarecer o KM
  estimado e criar o perfil CLT no sandbox.

Os dois seeds só inserem (por código e por título): editar, reprovar, apagar ou renumerar na
tela não é desfeito num redeploy.

### Prints no ajuste

Cada ajuste aceita imagens — normalmente o print da tela do Faiston One mostrando
o comportamento atual (ver **Colar print (Ctrl+V)** acima). Ficam salvas no
próprio banco e somem junto se o ajuste for excluído.

### API

- `GET  /api/ativos/modulos` — o catálogo de módulos (`key`, `label`, `titulo`, `descricao`, `versao_padrao`), na ordem das abas
- `GET  /api/ativos/ajustes` — lista os ajustes com seus prints (filtros opcionais: `modulo`, `versao`, `tipo`, `status`; sem `modulo` vêm todos)
- `POST /api/ativos/ajustes` — cadastra um ajuste (`modulo` e `versao` são opcionais: o módulo cai em `ativos` e a versão na padrão dele; sem `numero`, entra na sequência do módulo + versão)
- `PATCH /api/ativos/ajustes/{id}` — edita qualquer campo, inclusive mover de módulo e de versão (renumera pro fim do destino), e
  registra a validação de cada nível (`validacao`/`validado_por` e
  `validacao_operacao`/`validado_por_operacao`)
- `DELETE /api/ativos/ajustes/{id}` — remove o ajuste (e os prints dele)
- `POST /api/ativos/ajustes/{id}/prints` — anexa um print (multipart, campo `file`; até 8MB, só imagem)
- `GET  /api/ativos/prints/{id}` — exibe o print
- `DELETE /api/ativos/prints/{id}` — remove o print

## API

- `GET  /api/cases` — lista todos os casos com observações e prints
- `PATCH /api/cases/{code}` — atualiza qualquer um dos dois níveis (`status`/`testado_por`/`chamado`
  para a validação técnica, `status_operacao`/`testado_por_operacao`/`chamado_operacao` para a operação).
  Mexer num nível nunca toca no outro; a resposta traz o `status_geral` recalculado.
  (Não mexe mais em observação — ver abaixo.)
- `POST /api/cases/{code}/observacoes` — adiciona uma nova observação ao histórico do caso
  (body: `{"texto": "...", "autor": "...", "nivel": "interno|operacao"}`). Cada nota guarda seu
  próprio autor — se outra pessoa comentar depois, o nome dela aparece só naquela nota, sem
  apagar as anteriores — e de qual nível de teste ela saiu (`nivel`, padrão `interno`).
- `PATCH /api/observacoes/{id}` — atualiza o texto de uma observação
  (body: `{"texto": "...", "autor": "..."}`). O texto anterior não some: vira uma versão
  na trilha da observação — ver abaixo.
- `DELETE /api/observacoes/{id}` — remove uma observação específica (leva a trilha junto)
- `PATCH /api/situacao-observacoes/{id}` — mesma coisa pra observação de estágio de situação
- `POST /api/cases/{code}/screenshots` — upload de print (multipart, campo `file`)
- `GET  /api/screenshots/{id}` — baixa/exibe o print
- `DELETE /api/screenshots/{id}` — remove um print
- `GET  /api/summary` — contagem pelo status consolidado + `counts_interno` / `counts_operacao`
  (cada nível separado) e os percentuais executados de cada um

### Observações com autor por nota

Antes, `TestCase.observacao` era um campo único — se duas pessoas testassem o mesmo
caso, a segunda escrita apagava a primeira e não dava pra saber quem escreveu o quê.
Agora cada observação vira uma linha em `Observation` (autor + texto + data), e o
histórico completo aparece no card, com o nome de quem escreveu cada uma. Na primeira
subida depois desse deploy, o app migra automaticamente qualquer observação antiga
(campo único) pro novo formato, atribuindo o autor a quem estava marcado em "testado
por" — migração idempotente, não duplica em reinicializações seguintes.

### Trilha de atualizações da observação

Uma observação raramente nasce pronta: o ponto é levantado, a LP ajusta, o time
reteste e o que estava escrito deixa de valer. Em vez de apagar e reescrever (ou
empilhar dez notas soltas repetindo o mesmo assunto), dá pra **atualizar a própria
observação**: o texto novo passa a valer e o anterior vira uma versão guardada na
trilha, com quem escreveu e quem substituiu.

Na tela, cada observação tem um lápis (atualizar) e, quando já foi atualizada, um
botão `trilha (N)` que abre as versões anteriores em ordem — a leitura completa de
como o ponto evoluiu. O cabeçalho mostra `atualizada dd/mm hh:mm por Fulano`, e a
pauta da reunião (`/relatorio`) traz a data da atualização junto da observação.

Vale pros dois lugares em que a observação existe: caso de teste (`Observation` →
`ObservationRevision`) e estágio de situação (`SituacaoObservation` →
`SituacaoObservationRevision`). Cada atualização também entra nas Novidades
(trilha de atividades). Apagar a observação apaga a trilha dela junto.

## Técnicos — QA do Track One

Aba **Técnicos** (só perfil Faiston) — a base dos técnicos
e líderes de equipe convidados a testar o **Track One** (o app novo que acompanha o
atendimento do chamado até o fechamento da RAT) antes de liberar geral. Ela resolve os
dois pedidos que geraram esse módulo: ter um lugar só pra acompanhar quem já foi
chamado, o que cada um relatou e um jeito rápido de mandar o convite pra cada técnico
sem escrever a mensagem toda vez.

Cada técnico tem:

- **Dados**: nome, telefone (WhatsApp), papel (**Técnico** ou **Líder de equipe**),
  regional e, quando é técnico, o nome do líder direto — pra cruzar rápido quem
  responde a quem.
- **Funil de QA**: `a_contatar` → `convidado` → `instalado` → `em_teste` →
  `concluido` (ou `sem_retorno`, quando ele não respondeu). Na tela o funil é uma
  **trilha clicável**, não uma lista suspensa: o passo atual fica aceso, os
  anteriores marcados, e um clique move o técnico de etapa. A data de quando ele
  entrou em cada estágio-chave (convidado/instalado/concluído) fica registrada.
- **Feedback do teste**: histórico de observações, cada uma marcada como
  **Achou bom**, **Melhoria** ou **Problema** (ou nota geral, sem marcação) — é o
  "o que ele achou bom / o que precisa melhorar / o que deu problema" pedido pra
  acompanhar o piloto. O tipo é escolhido em chips e o campo de anotar fica
  fechado até clicar em **+ Anotar**, pra lista de 20 técnicos não virar uma
  parede de formulários abertos.
- **Nota e etapas testadas**: quando ele responde o formulário (abaixo), o card
  mostra a nota de 1 a 5 e quais etapas do fluxo ele conseguiu exercitar — é o que
  diz se o teste cobriu o atendimento inteiro ou só um pedaço dele.
- **Versão e chamado em cada relato**: a fase diz qual build está sendo testada, e
  cada relato guarda a versão vigente no momento em que entrou — se a LP subir uma
  versão nova no meio, o que já foi relatado continua apontando pra build em que
  aconteceu, em vez de virar ruído ("isso já não foi corrigido?"). O formulário
  também pergunta o número do chamado, que é o que permite ir no Dispatcher
  investigar o atendimento concreto em vez de discutir o relato no abstrato.

### Formulário de feedback (o técnico responde, cai direto aqui)

Cada técnico tem um link próprio — `/formulario/{token}` — que ele abre no celular
depois de usar o app num atendimento real. A página é feita pra celular, com a
marca da Faiston, e pergunta: **nota de 1 a 5**, **quais etapas conseguiu fazer
pelo app** (recebeu o chamado, acompanhou o rastreio, confirmou o recebimento,
fechou a RAT), **o que funcionou bem**, **o que precisa melhorar**, **se deu algum
erro** e um campo livre.

Ao enviar, cada campo preenchido vira uma observação já classificada no card dele,
a nota e as etapas ficam no técnico, o status vai pra **Teste concluído** e a data
da resposta é registrada — ninguém precisa entrevistar técnico por técnico no
WhatsApp e digitar o retorno na mão.

Quem já respondeu pode responder de novo depois de outro atendimento (a página
avisa a data do retorno anterior); as respostas novas entram junto das antigas,
sem apagar nada.

No card, três botões cobrem a conversa inteira do piloto:

- **Convite** — a mensagem de chamada pra instalação (muda conforme o papel).
- **Pedir feedback** — a mensagem que vai depois do atendimento, já com o link do
  formulário dentro.
- **Copiar link do formulário** — só o link, pra colar onde quiser.

### Fases — o piloto anda uma região por vez

O app não é liberado pra todo mundo de uma vez: entra uma leva, ela é acompanhada
até bater os critérios, e só então a próxima abre. Por isso a aba trabalha **uma
fase por vez**, e cada fase tem **suas próprias metas** — uma fase de 12 técnicos
numa capital não tem a mesma régua de uma de 60 no interior.

O fluxo é: **Nova fase** (ex.: *Fase 1 — SP capital*) → aba **Base completa** →
filtra por regional ou busca pelo nome → marca quem entra (ou usa *adicionar
todos do filtro à fase*, que pega todo mundo da lista filtrada, não só a página
visível) → escolhe a **fase de destino** no seletor ao lado do
botão (por padrão, a que está em andamento) → a fase sai de "planejada" e vira "em andamento"
sozinha. O painel e os critérios passam a ser daquela fase, e quando a régua
fecha aparece o botão **marcar como liberada** — aí é só abrir a próxima região.
Técnico que ainda não foi chamado fica na base geral; excluir uma fase não apaga
ninguém, só devolve o pessoal pra base.

**Prazo da fase.** Cada fase tem **início previsto** e **prazo de finalização**
(no modal da fase). A aba mostra a janela em DD/MM/AAAA e quanto falta: fica
amarela a 3 dias do prazo e vermelha (*atrasada N dias*) se passar sem a fase ser
concluída ou liberada.

**Mapa do piloto.** Cada fase marca os **estados que cobre** (no modal, agrupados
por região — clicar no nome da região marca todos). O mapa do Brasil logo abaixo
das abas pinta cada estado pela fase dele: degradê contínuo nas cores da marca
(azul-claro → azul Faiston → índigo) conforme o % de técnicos que concluíram,
lilás-acinzentado se a fase ainda está planejada, verde quando
concluída/liberada, cinza-claro sem fase. Passar o mouse mostra fase, andamento
e prazo; clicar abre a fase. Ao lado, o resumo por região (Norte, Nordeste…) e a
lista das fases com seus estados. Estado em duas fases (capital numa, interior
em outra) é pintado pela que está rodando agora. O contorno dos estados vem de
`static/vendor/brasil-ufs.js`, gerado do GeoJSON público
`codeforgermany/click_that_hood` e simplificado (~38 KB).

**Montar a fase pela planilha.** Com uma fase aberta, **Importar na <fase>** sobe
uma planilha e coloca todo mundo dela direto naquela fase — sem escolher um por
um. Outra opção é a coluna `fase` na planilha (já vem no modelo): no **Importar**
normal, cada linha cai na fase com aquele nome, criada na hora se não existir.
Pela planilha a escolha é explícita, então quem estava em outra fase é movido
(com o progresso resetado, como no reaproveitar).

Isso também é o que mantém a tela rápida. Antes, a aba baixava e desenhava a base
inteira: com 4 mil cadastros eram **1,5 MB de JSON, 4 mil cards e 12,7 segundos**
até a tela responder. Agora ela carrega só a fase aberta e desenha 40 cards por
vez (o resto entra no *mostrar mais*): **1,4 segundo**. A base completa é servida
em página de 50, sem observações — é só o necessário pra escolher quem entra.

### Painel do piloto — "já dá pra liberar geral?"

No topo da aba, o painel responde a pergunta que a diretoria faz, com os números
vivos do piloto:

- **Parados no funil** — quem não avança há 3+ dias, com o tempo parado e um botão
  **cobrar** que já monta a mensagem certa pro ponto onde a pessoa travou (quem não
  instalou é chamado pra instalação, quem instalou é lembrado de usar no próximo
  atendimento, quem já usou recebe o link do formulário). Piloto morre de silêncio,
  não de bug.
- **Funil de adoção** — quantos chegaram em cada etapa, pra ver onde trava.
- **Cobertura do fluxo** — quantos exercitaram cada etapa no atendimento real. É o
  número que desmente o "está testado": 40 técnicos usando não valem nada se só 2
  fecharam RAT pelo app.
- **Notas dadas ao app** — média e distribuição de 1 a 5.
- **Termos mais citados** — as palavras que se repetem nos relatos de problema e
  melhoria. É leitura rápida pra achar padrão ("notificação apareceu 12 vezes"),
  não classificação: o agrupamento que vale é o vínculo com o ajuste.
- **O que já virou trabalho pra LP** — os ajustes gerados pelo piloto, ordenados
  por quantos técnicos relataram o mesmo ponto.
- **Critérios pra liberar geral** — concluídos, nota média, cobertura de cada etapa
  e nenhum problema fora do backlog, cada um com o valor atual contra a meta.

Cada bloco mostra uma métrica só (quantos técnicos), então usa uma cor só — cor por
categoria ali seria arco-íris sem significado. A exceção é a distribuição de notas,
que usa a escala ruim/ok/bom e vem sempre com o rótulo escrito ao lado, nunca só a
cor. As metas são parâmetros do endpoint (`meta_concluidos`, `meta_nota`,
`meta_etapa`, `dias_parado`).

### Do relato do técnico pro backlog da LP

Feedback que fica só no card do técnico não vira correção. Todo relato de
**Problema** ou **Melhoria** tem, no rodapé, um **levar pro backlog**: ele abre o
formulário de ajuste da *Gestão de Ativos* já preenchido — o texto do técnico
entra como *como está hoje*, problema vira **Bug** e melhoria vira **Melhoria**, a
área já vem como *Track One (app do técnico)* e a observação registra quem relatou
e quando. Só falta escrever *como deve ser* e salvar.

O item nasce na leva mais recente do backlog (a mesma que o time está tratando), e
a observação passa a mostrar **→ ajuste v2 #07**, então dá pra ver no card que
aquele ponto já foi levado — e a API recusa levar o mesmo relato duas vezes. Daí
em diante ele segue o fluxo normal da aba *Gestão de Ativos* (prioridade, situação,
retorno da LP na reunião) e entra na pauta de `/relatorio` junto do resto.

### Subir a base de uma vez (.xlsx)

**Importar planilha** sobe a base inteira de técnicos de uma vez; **Baixar modelo
(.xlsx)** dá a planilha de exemplo. Só `nome` e `telefone` são obrigatórios — as
outras colunas da planilha (RG, CPF, e-mail, endereço…) são ignoradas, então a
exportação do sistema de cadastro entra sem precisar ser reformatada. O
importador reconhece variações de nome de coluna, inclusive compostas: `Endereço
- Cidade` vira a regional do técnico. Telefone brasileiro sem DDI ganha o `55`
sozinho.

**Reimportar é sincronizar, não duplicar.** Quem já está na base (mesmo telefone)
tem nome, papel, regional e líder atualizados; status, nota, etapas e feedback —
que são progresso de QA, não cadastro — nunca são tocados.

Uma linha só fica de fora por três motivos: **sem telefone**, **telefone
inválido** (menos de 10 dígitos, tipo fixo truncado) ou **telefone repetido na
própria planilha** (duas linhas com o mesmo número — nesse caso a primeira entra
e a segunda é reportada). Numa base grande isso pesa: numa planilha de 6.000
linhas com cadastros repetidos e sem celular, ~1.800 podem ficar de fora.

Quando a planilha de origem estava errada e o melhor é recomeçar, **Limpar base**
zera tudo: apaga os técnicos e o feedback junto, deixando a aba vazia pra importar
de novo. É irreversível, então o modal mostra antes o que vai embora (quantos
técnicos, quantas anotações e quantos já responderam o formulário) e só libera o
botão depois de digitar **APAGAR** — a API também recusa a chamada sem essa
palavra, pra um clique errado ou um `curl` solto não zerarem a base.

Por isso a importação termina num **resumo** — quantas linhas a planilha tinha,
quantas foram cadastradas, quantas atualizadas e quantas ficaram de fora, com a
contagem por motivo — e num **relatório em CSV** com linha, nome, telefone e
motivo de cada rejeitada. Corrigir na planilha e importar de novo é seguro: quem
já entrou é atualizado, não duplicado.

### Convite pronto (WhatsApp)

O botão **Enviar convite pelo WhatsApp** no card do técnico monta a mensagem certa
pro papel dele (as duas mensagens combinadas com o Rafa — uma pro técnico direto,
outra pro líder avisando que o time dele vai ser chamado), já com o nome
substituído, e abre `wa.me/<telefone>?text=...` com o texto preenchido. Como esse
link só leva texto (não anexa arquivo), o **APK** e o **manual de uso** são enviados
à parte, na própria conversa do WhatsApp — o modal do convite lembra disso e tem um
botão pra copiar o texto caso prefira colar manualmente. Gerar o convite pela
primeira vez já move o técnico de "a contatar" pra "convidado" automaticamente.

Os textos dos dois convites vivem em `app/routers/tecnicos.py`
(`TEMPLATE_TECNICO` / `TEMPLATE_LIDER`) e são espelhados em `static/app.js` — mudar
a mensagem exige editar os dois lugares (mesmo padrão de duplicação que o resto do
app já usa entre a lista de status do Python e a do JS).

### API

- `GET  /api/tecnicos` — lista completa com observações (filtros: `status`, `papel`,
  `regional`, `busca`, `fase_id`, `vinculo`); sempre limitada (`limite`, padrão 300).
  `vinculo` = `direto`, `repasse`, `clt`, `repasse_sem_direto` ou `sem_vinculo`;
  `busca` acha por nome, código do técnico ou código do direto
- `GET  /api/tecnicos/base` — a base em formato leve e paginado (`busca`,
  `regional`, `papel`, `sem_fase`, `vinculo`, `limite`, `offset`) — é o que a tela usa pra
  escolher quem entra numa fase sem baixar tudo
- `GET  /api/tecnicos/regionais` — as regionais existentes, com quantos em cada
- `GET  /api/piloto/fases` · `POST` · `PATCH /{id}` · `DELETE /{id}` — as fases do
  piloto (excluir devolve os técnicos pra base, não apaga ninguém)
- `POST /api/piloto/fases/{id}/tecnicos` — põe gente na fase por lista de ids ou
  por filtro (`regional`/`busca`/`papel`, ou `todos: true` pra base inteira);
  quem já está em outra fase só entra com `incluir_de_outras_fases`
- fases aceitam `data_inicio` e `prazo` (`AAAA-MM-DD` ou `DD/MM/AAAA`; `""` limpa)
  e `ufs` (lista de siglas, ex. `["SP","RJ"]`; `[]` tira a fase do mapa)
- `POST /api/piloto/fases/distribuir` — põe quem está sem fase na fase que cobre
  a UF dele (as UFs marcadas na fase); só fases planejadas/em andamento, não
  mexe em quem já tem fase nem muda o status da fase. Devolve quantos foram pra
  cada fase, `ufs_sem_fase` (UF sem nenhuma fase marcada) e
  `ufs_em_mais_de_uma_fase`. A importação faz o mesmo com `distribuir=true`
  (o botão Importar da tela já manda)
- `POST /api/piloto/fases/{id}/dividir` — divide a fase entre pessoas do time
  (`{"pessoas": ["Luis", "Rafael", "Renato"]}`) por UF: filas do mesmo tamanho,
  UF inteira com uma pessoa quando cabe, UF grande repartida mantendo direto e
  repasses juntos. Com `manter_atribuidos` (padrão) quem já tem responsável fica
  com ele. Na tela: filtro "Fila" (abre em "Meus"), painel por pessoa e botão
  "Próximo da fila", que abre o convite do próximo a contatar
- `DELETE /api/piloto/fases/{id}/tecnicos/{tecnico_id}` — tira um da fase
- `GET  /api/tecnicos/resumo` — contagem por status + total de feedback por tipo
- `POST /api/tecnicos` — cadastra (telefone sem DDI de 10/11 dígitos ganha o 55 na frente sozinho)
- `PATCH /api/tecnicos/{id}` — edita dados ou muda o status (grava a data automaticamente)
- `DELETE /api/tecnicos/{id}` — remove
- `GET  /api/tecnicos/{id}/mensagem` — texto pronto + link do WhatsApp
  (`?tipo=convite`, padrão, ou `?tipo=feedback`, que leva o link do formulário)
- `POST /api/tecnicos/{id}/observacoes` — registra uma nota (`texto`, `autor`, `tipo` opcional: positivo/melhoria/problema)
- `DELETE /api/tecnicos/observacoes/{id}` — remove uma nota
- `GET  /formulario/{token}` — a página que o técnico abre no celular (sem `/api`)
- `POST /api/formulario/{token}` — recebe as respostas dele
- `GET  /api/tecnicos/modelo` — planilha modelo da importação
- `GET  /api/tecnicos/exportar` — o piloto em .xlsx (aba de técnicos, de feedback
  com chamado/versão/ajuste, e de resumo com os critérios); `?fase_id=` exporta
  só uma fase
- `GET  /api/piloto/pauta` — os dados do piloto no formato da pauta da reunião
- `POST /api/tecnicos/limpar` — zera a base (body `{"confirmar": "APAGAR"}`; sem
  a palavra exata devolve 400 e não apaga nada)
- `POST /api/tecnicos/observacoes/{id}/virar-ajuste` — transforma o relato em item
  da Gestão de Ativos e amarra os dois (recusa se aquele relato já virou ajuste)
- `POST /api/tecnicos/observacoes/{id}/vincular-ajuste` — aponta o relato pra um
  ajuste que já existe, em vez de criar outro: é assim que vários técnicos
  relatando o mesmo ponto viram um item com vários relatos
- `GET  /api/tecnicos/piloto` — os números do painel (funil, cobertura, notas,
  termos, parados, ranking e critérios); aceita `meta_concluidos`, `meta_nota`,
  `meta_etapa` e `dias_parado`
- `POST /api/tecnicos/importar` — sobe a base (multipart, campo `file`); devolve
  `criados`, `atualizados`, `rejeitados`, o `resumo` por motivo e a lista `erros`
  com linha/nome/telefone/motivo de cada rejeitada; com `fase_id` (form) põe
  todos na fase, e sem ele usa a coluna `fase` da planilha (`fases`, `fases_criadas`
  dizem onde cada um caiu). Formato da base de Agentes: `Técnico | Tipo | UF |
  Agente | Telefone` — o PARC do `Agente` (UF na frente ignorada) é o código do
  direto, e no repasse (`... REPASSE`) é o PARC do direto dele, que é como ele
  é ligado ao direto. Alternativa: colunas `tipo` (DIRETO / REPASSE / CLT),
  `codigo` (o do técnico — todo técnico tem) e, no repasse, `direto` e `codigo do
  direto` (+ `celular do direto`, opcional). O direto é achado pelo código e, sem
  ele, pelo nome; repasse sem telefone entra com o número do direto. Volta
  `vinculos` (contagem por tipo, `sem_codigo`, `repasse_sem_direto`) e `avisos`
  (repasse que entrou sem o direto achado)

Também dá pra pedir isso direto no Claude via MCP: `listar_tecnicos`, `criar_tecnico`,
`gerar_mensagem_tecnico`, `atualizar_status_tecnico`, `adicionar_observacao_tecnico`
(ver "Conectar no Claude/Cowork via MCP" acima).

## Testes

```bash
pip install -r requirements-dev.txt
python3 -m pytest tests/ -q
```

Cobrem o módulo de QA dos técnicos, que é onde mais dói uma regressão silenciosa:
importação (planilha de outro sistema, motivos de rejeição, reimportar atualizando
sem duplicar nem apagar progresso de QA), formulário (resposta virando feedback
classificado, campo em branco, responder duas vezes, versão da build gravada por
relato), fases (puxar a regional inteira, não roubar técnico de outra fase,
excluir devolvendo pra base, metas próprias), ponte com o backlog (tipo deduzido,
não virar dois itens, vários relatos no mesmo ajuste), limpeza da base (só com a
palavra exata) e as saídas — planilha e a seção do piloto na pauta.

Os testes rodam contra o app de verdade, num SQLite descartável, e em **ordem
aleatória** (`pytest-randomly`): teste que depende do que outro deixou pra trás
falha na hora, em vez de só quando alguém renomeia um arquivo.

## Ticket filho — pendente

O caso `FC-TKFILHO-01` (Grupo D) está como placeholder — falta descrever o gatilho
e o comportamento esperado antes de testar. Edite direto na tela (agora dá pra
registrar isso no histórico de observações) ou me avise que eu atualizo o `seed_data.py`.
