# -*- coding: utf-8 -*-
"""
Testes do Módulo Financeiro (Dispatcher) — retorno do time do Financeiro em
26/11/2026, no sandbox.

O que vem daqui:

* **Testes** (`FINANCEIRO_TESTES`): viram casos do fluxo `financeiro`, na aba
  *Financeiro* do Dispatcher, no mesmo padrão dos Fluxos A/B/C — código, chamado,
  status por nível e observações. Quem testou foi o Financeiro, então o resultado
  entra na **validação na operação** (`status_operacao`, `chamado_operacao`); a
  validação técnica continua em aberto e o consolidado fica *Pendente na técnica*.
* **Ajustes** (`FINANCEIRO_AJUSTES`): o que o Financeiro pediu pra mudar, dúvidas e o
  que está travando um teste. Vão pro backlog do módulo Financeiro (v1), como as outras
  pendências da LPD.

Os dois seeds são **só de inserção** e idempotentes (por código / por título): depois
que o time mexe na tela — muda status, edita texto, apaga — o redeploy não desfaz nada.
"""
from datetime import datetime, timezone

FLUXO_FINANCEIRO = "financeiro"
ORIGEM = "Retorno dos testes do Financeiro (26/11/2026)"
TESTADOR = "Financeiro"
DATA_RETORNO = datetime(2026, 11, 26, 12, 0, tzinfo=timezone.utc)

G_VALORES = "1 · Chamado e valor do serviço"
G_DESPESAS = "2 · Despesas e custos adicionais"
G_APROVACAO = "3 · Divergência, recusa e ajuste"
G_REPASSE = "4 · Repasse e tipo de técnico"
G_FECHAMENTO = "5 · Fechamento, NF e pagamento"

PRECOND = "Sandbox do Faiston One; usuário do Financeiro logado; chamado de teste com a RAT já enviada."
PASSOS_PADRAO = "Rodar o cenário no chamado de teste e conferir, na tela do Financeiro, o comportamento abaixo."
FECHAMENTO_PASSOS = (
    "Só depois de concluir os testes de hora adicional (>3h), cálculo do KM e repasse do Luis: fechar o "
    "mês com todos os lançamentos de uma vez (o fechamento é irreversível) e conferir o comportamento abaixo."
)


def _t(code, grupo, estagio, esperado, *, chamado=None, status="Não testado", prioridade="Média",
       passos=PASSOS_PADRAO, obs=None, cor=None):
    """Um teste do Financeiro. `status` e `chamado` são da validação na operação."""
    return dict(
        code=code, grupo=grupo, estagio=estagio, resultado_esperado=esperado,
        chamado=chamado, status=status, prioridade=prioridade, passos=passos,
        obs=obs, cor=cor,
    )


FINANCEIRO_TESTES = [
    # --- 1 · Chamado e valor do serviço ---
    _t("FIN-01", G_VALORES, 'Chamado só aparece no Financeiro depois do "Aprovar RAT"',
       'O chamado só entra na tela do Financeiro depois que a RAT é aprovada ("Aprovar RAT"); antes disso '
       "não aparece nenhum lançamento.",
       chamado="234301", status="Aprovado", prioridade="Alta"),
    _t("FIN-02", G_VALORES, "Valor da sigla M1",
       "O lançamento do chamado com a sigla M1 sai com o valor definido para M1.",
       chamado="234303", status="Aprovado"),
    _t("FIN-03", G_VALORES, "Valor da sigla S1",
       "O lançamento do chamado com a sigla S1 sai com o valor definido para S1.",
       chamado="234304", status="Aprovado"),
    _t("FIN-04", G_VALORES, "Valor da sigla T1",
       "O lançamento do chamado com a sigla T1 sai com o valor definido para T1.",
       obs="Ainda não testado — falta um chamado com a sigla T1."),
    _t("FIN-05", G_VALORES, "Hora adicional acima de 3h",
       "Passando de 3h de atendimento, a hora adicional é calculada pela sigla H1 e entra no lançamento.",
       prioridade="Alta",
       obs="Em andamento: o chamado de teste (acima de 3h) está sendo executado. Resultado entra aqui quando "
           "ele for concluído e a RAT aprovada."),
    _t("FIN-06", G_VALORES, "Cálculo do KM (GPS)",
       "O KM do lançamento é calculado pelo GPS do deslocamento do técnico.",
       prioridade="Alta",
       obs="Em andamento: o Financeiro vai pegar um técnico para deslocar de verdade e validar o GPS."),
    _t("FIN-07", G_VALORES, '"KM estimado" exige justificativa',
       'Quando o KM é "estimado", o sistema exige uma justificativa antes de aprovar o lançamento.',
       status="Aprovado",
       obs="Testado, ok. Dúvida do Financeiro: em quais casos o KM estimado acontece? Só quando a distância "
           "percorrida (GPS) não funciona? Precisa de resposta da LPD (ver ajustes do Financeiro v1).",
       cor="vermelho"),
    # --- 2 · Despesas e custos adicionais ---
    _t("FIN-08", G_DESPESAS, "Despesa pendente bloqueia a RAT",
       "Enquanto houver despesa pendente no chamado, a RAT não pode ser aprovada.",
       chamado="234310", status="Aprovado", prioridade="Alta"),
    # --- 3 · Divergência, recusa e ajuste ---
    _t("FIN-09", G_APROVACAO, "Divergência e ajuste de valor",
       "Ao apontar divergência, o Financeiro consegue ajustar o valor do lançamento e o ajuste fica registrado.",
       chamado="234305", status="Aprovado", prioridade="Alta",
       obs="Testado, ok. Dúvida do Financeiro: qual o motivo e como funciona o campo de divergência? Pediram "
           "uma conversa para alinhar.",
       cor="vermelho"),
    _t("FIN-10", G_APROVACAO, "Recusa → contato → ajuste → aprovação",
       "O ciclo recusa, contato com o técnico, ajuste do valor e aprovação funciona de ponta a ponta, e a tela "
       "mostra cada passo na ordem em que aconteceu.",
       chamado="234306", status="Aprovado", prioridade="Alta",
       obs="Testado, ok, com ajuste: as informações de ajuste e de aprovação estão confusas na tela. Precisam "
           "ser mais visuais e aparecer na ordem em que acontecem.",
       cor="vermelho"),
    _t("FIN-11", G_APROVACAO, '"Sem tarifa" só aprova depois de "Ajustar valor"',
       'Um chamado "Sem tarifa" só pode ser aprovado depois de passar por "Ajustar valor".',
       chamado="234308", status="Aprovado", prioridade="Alta",
       obs='Testado, ok, com ajuste: vão apagar as opções sem valor atribuído, pra operação não precisar '
           "alterar o valor depois do chamado finalizado.",
       cor="vermelho"),
    # --- 4 · Repasse e tipo de técnico ---
    _t("FIN-12", G_REPASSE, "Repasse (Luis)",
       "O repasse do chamado do Luis gera o lançamento com o valor aprovado pelo PAI.",
       chamado="234307", prioridade="Alta",
       obs="Em andamento: aguardando a aprovação do valor pelo PAI."),
    _t("FIN-13", G_REPASSE, "Técnico CLT não gera lançamento",
       "Chamado atendido por técnico CLT não gera lançamento no Financeiro.",
       status="Bloqueado", prioridade="Alta",
       obs="Bloqueado: não existe perfil de técnico CLT no sandbox. O Financeiro pediu a criação de um perfil "
           "CLT para conseguir testar.",
       cor="vermelho"),
    # --- 5 · Fechamento, NF e pagamento ---
    _t("FIN-14", G_FECHAMENTO, "Fechamento do mês",
       "O fechamento consolida todos os lançamentos aprovados do mês e não pode ser desfeito.",
       prioridade="Alta", passos=FECHAMENTO_PASSOS,
       obs="Aguardando: o fechamento é irreversível, então o Financeiro só fecha o mês quando concluir os 3 "
           "itens em andamento (hora adicional acima de 3h, validação do KM e aprovação do PAI do Luis), "
           "para fechar com todos os lançamentos de uma vez."),
    _t("FIN-15", G_FECHAMENTO, "Nota fiscal (NF)",
       "Depois do fechamento, a NF do período é gerada/registrada com os valores fechados.",
       prioridade="Alta", passos=FECHAMENTO_PASSOS,
       obs="Aguardando o fechamento do mês."),
    _t("FIN-16", G_FECHAMENTO, "Pagamento",
       "Depois do fechamento e da NF, o pagamento é registrado com os valores fechados.",
       prioridade="Alta", passos=FECHAMENTO_PASSOS,
       obs="Aguardando o fechamento do mês."),
    _t("FIN-17", G_FECHAMENTO, "Notificações do Financeiro",
       "As notificações do Financeiro (fechamento, NF, pagamento) são disparadas corretamente.",
       passos=FECHAMENTO_PASSOS,
       obs="Aguardando o fechamento do mês."),
]


def seed_testes_financeiro(db):
    """Cria os testes do Financeiro, já com o resultado que o Financeiro devolveu.
    Idempotente por código: só insere o que está totalmente ausente (soft delete
    mantém o código na tabela, então teste excluído não ressuscita) e nunca
    sobrescreve status, chamado ou observação que o time mexeu na tela."""
    from .models import Observation, TestCase

    existentes = {c for (c,) in db.query(TestCase.code).all()}
    added = 0
    for t in FINANCEIRO_TESTES:
        if t["code"] in existentes:
            continue
        testado = t["status"] != "Não testado"
        caso = TestCase(
            code=t["code"], fluxo=FLUXO_FINANCEIRO, grupo=t["grupo"], estagio=t["estagio"],
            estagio_num=None, frente="Operador (web)", tipo="Validação funcional (Financeiro)",
            prioridade=t["prioridade"], origem=ORIGEM, pre_condicao=PRECOND, passos=t["passos"],
            resultado_esperado=t["resultado_esperado"],
            # o Financeiro é a operação: o resultado vai no nível "operação"
            status="Não testado", observacao="",
            status_operacao=t["status"], chamado_operacao=t["chamado"],
            testado_por_operacao=TESTADOR if testado else None,
            testado_em_operacao=DATA_RETORNO if testado else None,
        )
        if t["obs"]:
            caso.observations.append(Observation(
                autor=TESTADOR, texto=t["obs"], cor=t["cor"], nivel="operacao"))
        db.add(caso)
        added += 1
    if added:
        db.commit()
    return added


# ---------------------------------------------------------------------------
# Ajustes pedidos pelo Financeiro (backlog do módulo Financeiro, v1)
# ---------------------------------------------------------------------------
def _a(titulo, tipo, prioridade, atual, esperado, origem_teste):
    return dict(titulo=titulo, tipo=tipo, prioridade=prioridade, atual=atual, esperado=esperado,
                observacao=origem_teste)


FINANCEIRO_AJUSTES = [
    _a("Tela de ajuste e aprovação: mais visual e em ordem cronológica", "Melhoria", "Alta",
       "Depois de uma recusa, as informações de ajuste e de aprovação aparecem confusas na tela do "
       "Financeiro.",
       "As informações de ajuste e de aprovação ficam mais visuais e aparecem na ordem em que acontecem "
       "(recusa → contato → ajuste → aprovação).",
       "Veio do teste FIN-10 (chamado 234306)."),
    _a('"Sem tarifa": apagar as opções sem valor atribuído', "Melhoria", "Alta",
       'Existem opções sem valor atribuído, então a operação precisa alterar o valor depois que o chamado '
       "já foi finalizado.",
       "As opções sem valor atribuído são apagadas, para a operação não precisar alterar valor depois do "
       "chamado finalizado.",
       "Veio do teste FIN-11 (chamado 234308)."),
    _a("Aprovar lançamento: fechar a tela e voltar para a lista", "Melhoria", "Média",
       "Toda vez que o Financeiro aprova um lançamento, a tela continua aberta.",
       "Depois de aprovar o lançamento, a tela fecha e o Financeiro volta para a lista.",
       "Veio da interação na tela do Financeiro, no retorno dos testes de 26/11/2026."),
    _a("Custos adicionais: tirar hora extra, KM e alimentação", "Melhoria", "Média",
       "Em Custos adicionais ainda existem as opções de hora extra, KM e alimentação.",
       "As opções de hora extra (já calculada pela H1 a partir de 3h), de KM (já calculado pelo GPS) e de "
       "alimentação são retiradas dos Custos adicionais.",
       "Veio do retorno dos testes do Financeiro, 26/11/2026 (ajustes em Custos adicionais)."),
    _a("Custos adicionais: comprovante obrigatório para estacionamento", "Melhoria", "Média",
       "A despesa de estacionamento pode ser lançada sem comprovante.",
       "Quando a despesa for estacionamento, o comprovante passa a ser obrigatório.",
       "Veio do retorno dos testes do Financeiro, 26/11/2026 (ajustes em Custos adicionais)."),
    _a("Alinhar com o Financeiro o motivo e o funcionamento do campo de divergência", "Melhoria", "Média",
       "O Financeiro testou a divergência e o ajuste de valor, mas não entende o motivo nem o "
       "funcionamento do campo de divergência.",
       "Conversa de alinhamento com o Financeiro explicando por que o campo existe e como ele funciona.",
       "Dúvida do teste FIN-09 (chamado 234305): o Financeiro pediu para alinhar."),
    _a('Responder em quais casos o "KM estimado" acontece', "Melhoria", "Média",
       'O Financeiro testou que o "KM estimado" exige justificativa, mas não sabe em quais casos ele '
       "acontece.",
       'Resposta da LPD ao Financeiro: em quais casos o KM estimado acontece — só quando a distância '
       "percorrida (GPS) não funciona, ou há outros?",
       "Dúvida do teste FIN-07."),
    _a("Criar perfil de técnico CLT no sandbox", "Melhoria", "Alta",
       "Não existe perfil de técnico CLT no sandbox, então o teste \"Técnico CLT não gera lançamento\" "
       "está bloqueado.",
       "Perfil de técnico CLT criado no sandbox, para o Financeiro conseguir testar.",
       "Trava o teste FIN-13."),
]


def seed_ajustes_financeiro(db):
    """Cria, no módulo Financeiro (v1), os ajustes e dúvidas do retorno dos testes.
    Idempotente por (módulo, versão, título): redeploy não duplica nem sobrescreve o
    que o time editou, moveu de status ou renumerou. O número é o próximo livre."""
    from sqlalchemy import func

    from .models import AtivoAjuste

    modulo, versao = "financeiro", "v1"
    added = 0
    for item in FINANCEIRO_AJUSTES:
        if (db.query(AtivoAjuste.id)
                .filter(AtivoAjuste.modulo == modulo, AtivoAjuste.versao == versao,
                        AtivoAjuste.titulo == item["titulo"]).first()):
            continue
        maior = (db.query(func.max(AtivoAjuste.numero))
                 .filter(AtivoAjuste.modulo == modulo, AtivoAjuste.versao == versao).scalar())
        db.add(AtivoAjuste(
            modulo=modulo, versao=versao, numero=(maior or 0) + 1,
            titulo=item["titulo"], tipo=item["tipo"], area="Financeiro — retorno dos testes",
            prioridade=item["prioridade"], atual=item["atual"], esperado=item["esperado"],
            observacao=item["observacao"], status="levantado",
            responsavel="LPD", autor="Retorno dos testes — Financeiro",
        ))
        db.flush()   # o próximo item enxerga este número
        added += 1
    if added:
        db.commit()
    return added
