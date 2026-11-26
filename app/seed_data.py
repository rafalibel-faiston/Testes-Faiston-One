# -*- coding: utf-8 -*-
"""
Base de casos de teste do Fluxo C — só as frentes que a Faiston precisa validar
como cliente final: Operador (web) e App do técnico. Backend fica de fora
(responsabilidade do time de LP/NEXO).
Fonte: dashboard_dispatcher_faiston_flowC_comparison, atualização de 02/07/2026.
"""

STAGE_META = {
    1: dict(nome="Criar OS", gatilho="Criar uma OS (manual ou automática) no sistema."),
    2: dict(nome="Buscando Técnico", gatilho='Sistema busca técnico automaticamente após a criação da OS; operador pode clicar em "Reenviar busca".'),
    3: dict(nome="Téc. Aceitou", gatilho='Técnico toca "Aceitar" no app ou aceita pelo link do WhatsApp.'),
    4: dict(nome="Agendado", gatilho='Chamado passa a "Agendado" automaticamente após o aceite; técnico tenta abrir/iniciar antes da data marcada.'),
    5: dict(nome="Téc. em Deslocamento", gatilho='Técnico toca "Iniciar Deslocamento" / "Navegar".'),
    6: dict(nome="Aguardando Liberação", gatilho='Técnico chega ao local, toca "Acesso Liberado" e depois "Iniciar Atendimento".'),
    7: dict(nome="Téc. em Atendimento", gatilho='Atendimento em curso; ao final, o OPERADOR (não o técnico) clica em "Acompanhamento Concluído".'),
    8: dict(nome="Acompanhamento N2", gatilho="Chamado é escalado para o suporte N2 durante o atendimento."),
    9: dict(nome="Aguardando RAT", gatilho="Sistema solicita a RAT ao técnico após o atendimento (ou após N2)."),
    10: dict(nome="Em Revisão", gatilho="Técnico envia a RAT; operador aprova ou recusa o relatório."),
    11: dict(nome="Atividade Concluída", gatilho="Operador aprova a RAT; chamado é concluído e o técnico liberado."),
    12: dict(nome="Notificações (transversal)", gatilho="Qualquer evento do chamado (aceite, chegada, RAT, escalonamento etc.) dispara notificação por push/WhatsApp."),
}
FRONT_LABEL = {"OPR": "Operador (web)", "APP": "App do técnico"}
VERIFY_WHERE = {"OPR": "no painel do operador (web)", "APP": "no app do técnico (NEXO)"}
PRECOND = {
    "OPR": "Operador logado no painel web; chamado de teste visível no quadro.",
    "APP": "Técnico de teste logado no app NEXO; chamado de teste atribuído/disponível.",
}


# "Problema encontrado" original (planilha-mãe do projeto, Dispatcher_Andamento —
# aba "Ajustes Fluxo C", 19/06/2026), casado por (estágio, frente, resultado_esperado)
# com o texto que já usávamos aqui. Só entram pares com correspondência EXATA de texto
# — itens refinados/adicionados depois dessa planilha ficam sem "problema encontrado"
# (a exportação cai pro texto de Passos nesses casos) em vez de arriscar um match errado.
_ORIGINAL_PROBLEMA = {
    (1, 'OPR', 'Novo chamado aparece no painel com o estado certo'): 'Chamado não aparece no painel',
    (2, 'APP', 'Novo chamado aparece e pode ser aceito (caminho normal)'): 'Novo chamado não estava aparecendo corretamente para aceite no aplicativo.',
    (3, 'OPR', 'Painel passa para "Técnico Confirmado", fiel'): 'Após o aceite do técnico, o painel não refletia corretamente o status de técnico confirmado.',
    (3, 'APP', 'Ao aceitar, o chamado sai da lista e o passo avança'): 'Após o aceite, o aplicativo não atualizava corretamente a lista e o avanço de etapa.',
    (4, 'OPR', 'Painel mostra "Agendado", fiel'): 'O painel não refletia corretamente o status de agendamento do chamado.',
    (4, 'APP', 'Mostra "Aguardando início" (não "Em rota")'): 'O aplicativo exibia status incorreto na etapa de agendamento.',
    (4, 'APP', '"Iniciar" bloqueado até confirmar e chegar a data'): 'O botão “Iniciar” ficava disponível antes da confirmação e da data prevista.',
    (5, 'OPR', 'Painel mostra "Deslocamento", fiel'): 'O painel não refletia corretamente o início do deslocamento do técnico.',
    (5, 'APP', 'Passo avança para "Em Rota"'): 'A barra de progresso não avançava corretamente para a etapa de deslocamento.',
    (5, 'APP', 'Botão "Navegar" abre a rota até o endereço'): 'O técnico não conseguia iniciar a navegação pela rota do atendimento.',
    (6, 'OPR', 'Painel mostra "Aguardando Liberação", fiel'): 'Painel não está mostrando o botão "Aguardando liberação"',
    (6, 'APP', 'Botão "Acesso Liberado" reconectado e funcional'): 'Não está funcionando o botão "Acesso liberado"',
    (6, 'APP', 'A etapa aparece com o rótulo "Aguardando Liberação de Acesso"'): 'Aguardando liberação de acesso não aparece',
    (6, 'APP', 'O técnico registra "Acesso Liberado" e então toca "Iniciar Atendimento" — sem etapa de liberação pelo operador'): 'Mudança de fluxo',
    (7, 'OPR', 'Painel mostra "Em Execução" e recebe os horários de chegada/início'): 'Não está aparecendo data e hora de chegada do técnico',
    (7, 'APP', 'Tela "Em Atendimento"; cronômetro mede o tempo real'): 'SLA não estava sendo contabilizado',
    (7, 'APP', '"Concluir" removido da visão do técnico'): 'Opção "Concluir" tirar da visualização do técnico',
    (8, 'OPR', 'Painel mostra "Suporte N2"; operador conduz "Acompanhamento Concluído"'): 'N2 deve realizar o acompanhamento',
    (8, 'APP', 'Técnico sem ação; botões indevidos ocultos por perfil'): 'Técnico está tendo ação nesse ticket',
    (9, 'OPR', 'Painel mostra o chamado aguardando relatório/revisão, fiel'): 'Não estava mostrando o relatorio',
    (9, 'APP', 'Tela da RAT abre e é enviada pelo app, mesmo abrindo do zero'): 'RAT não encaminhada ao técnico',
    (10, 'OPR', 'Tela de revisão (aprovar/recusar, ver fotos e assinatura), fiel'): 'Tela não estava aparecendo dados da rat',
    (10, 'APP', 'Corrigido: ao recusar, "Corrigir RAT" preserva fotos e assinatura'): 'Fotos não anexando no app',
    (11, 'OPR', 'Painel mostra "Concluído" e encerra o bloco de revisão'): 'Não aparece opção "Concluido"',
    (11, 'APP', 'Tela mostra "Concluído"'): 'Não aparece opção "Concluido"',
}


def _stage_case(stage_num, front, text, status):
    meta = STAGE_META[stage_num]
    tipo = "Validação (comprovar ao vivo)" if status == "done" else "Verificação de pendência (acabamento em curso)"
    prioridade = "Média" if status == "done" else "Alta"
    return dict(
        grupo="Grupo A",
        estagio_num=stage_num,
        estagio=f"{stage_num:02d} · {meta['nome']}",
        frente=FRONT_LABEL[front],
        tipo=tipo,
        prioridade=prioridade,
        pre_condicao=PRECOND[front],
        passos=f"1) {meta['gatilho']} 2) Conferir {VERIFY_WHERE[front]} o comportamento abaixo.",
        resultado_esperado=text,
        problema_encontrado=_ORIGINAL_PROBLEMA.get((stage_num, front, text)),
        origem="Matriz por frente (02/07)",
    )


_STAGES = [
    dict(num=1,
         operador=[("Novo chamado aparece no painel com o estado certo", "done")],
         mobile=[]),
    dict(num=2,
         operador=[("Painel mostra o chamado em alocação/buscando, refletindo fielmente o estado real", "done")],
         mobile=[("Novo chamado aparece e pode ser aceito (caminho normal)", "done")]),
    dict(num=3,
         operador=[('Painel passa para "Técnico Confirmado", fiel', "done")],
         mobile=[("Ao aceitar, o chamado sai da lista e o passo avança", "done")]),
    dict(num=4,
         operador=[('Painel mostra "Agendado", fiel', "done")],
         mobile=[('Mostra "Aguardando início" (não "Em rota")', "done"),
                  ('"Iniciar" bloqueado até confirmar e chegar a data', "done"),
                  ("Exibir só data/hora na tela de agendamento", "todo"),
                  ("Ocultar botões indevidos na tela de agendamento", "todo"),
                  ("Lembrete de confirmação implementado (~24h antes; janela 1–2h em discussão na reunião)", "done")]),
    dict(num=5,
         operador=[('Painel mostra "Deslocamento", fiel', "done")],
         mobile=[('Passo avança para "Em Rota"', "done"),
                  ('Botão "Navegar" abre a rota até o endereço', "done")]),
    dict(num=6,
         operador=[('Painel mostra "Aguardando Liberação", fiel', "done")],
         mobile=[('Botão "Acesso Liberado" reconectado e funcional', "done"),
                  ('A etapa aparece com o rótulo "Aguardando Liberação de Acesso"', "done"),
                  ('O técnico registra "Acesso Liberado" e então toca "Iniciar Atendimento" — sem etapa de liberação pelo operador', "done")]),
    dict(num=7,
         operador=[('Painel mostra "Em Execução" e recebe os horários de chegada/início', "done")],
         mobile=[('Tela "Em Atendimento"; cronômetro mede o tempo real', "done"),
                  ('"Concluir" removido da visão do técnico', "done")]),
    dict(num=8,
         operador=[('Painel mostra "Suporte N2"; operador conduz "Acompanhamento Concluído"', "done")],
         mobile=[("Técnico sem ação; botões indevidos ocultos por perfil", "done"),
                  ("Cor do botão de escalar N2 ajustada", "done")]),
    dict(num=9,
         operador=[("Painel mostra o chamado aguardando relatório/revisão, fiel", "done")],
         mobile=[("Tela da RAT abre e é enviada pelo app, mesmo abrindo do zero", "done"),
                  ("Após enviar a RAT, o app permanece no chamado", "done")]),
    dict(num=10,
         operador=[("Tela de revisão (aprovar/recusar, ver fotos e assinatura), fiel", "done"),
                    ("Foto recém-capturada aparece na revisão", "done"),
                    ("Horários de início/término já vêm preenchidos", "done")],
         mobile=[('Corrigido: ao recusar, "Corrigir RAT" preserva fotos e assinatura', "done")]),
    dict(num=11,
         operador=[('Painel mostra "Concluído" e encerra o bloco de revisão', "done")],
         mobile=[('Tela mostra "Concluído"', "done"),
                  ("Remover o botão de RAT na tela de conclusão", "todo")]),
    dict(num=12,
         operador=[("Cobertura completa das notificações do operador ainda em verificação (a revisão da RAT já foi confirmada)", "todo")],
         mobile=[("Corrigido: o toque abre o chamado correto", "done"),
                  ("O aviso sai da tela ao ser tocado", "done"),
                  ("Entrega do aviso com o app fechado ainda em ajuste", "todo")]),
]

_group_a = []
_seq = {}
for s in _STAGES:
    for front, items in (("OPR", s["operador"]), ("APP", s["mobile"])):
        for text, status in items:
            key = (s["num"], front)
            _seq[key] = _seq.get(key, 0) + 1
            case = _stage_case(s["num"], front, text, status)
            case["code"] = f"FC-{s['num']:02d}-{front}-{_seq[key]:02d}"
            _group_a.append(case)

# ---------------------------------------------------------------------------
# Orientação de data/horário: os testes do estágio "Agendado" só reproduzem o
# comportamento certo se o chamado de teste tiver a data marcada do jeito certo.
# Sem isso, dá pra clicar tudo achando que passou e não ter testado nada.
# ---------------------------------------------------------------------------
_DATA_NOTE_FUTURA = (
    " AGENDE O CHAMADO DE TESTE PARA UMA DATA FUTURA (não hoje) — é a data marcada "
    "que aciona esse comportamento (chamado aparece como agendado e o botão Iniciar fica bloqueado). "
    "Depois, se quiser ver o desbloqueio, reagenda esse mesmo chamado pra hoje e confere que libera."
)
_DATA_NOTE_24H = (
    " Esse item só dá pra confirmar se o chamado de teste for agendado com PELO MENOS 24 HORAS "
    "de antecedência a partir de agora — o lembrete é enviado ~24h antes do horário marcado. "
    "Se não der tempo hoje, marca como Bloqueado e revalida depois."
)
for _case in _group_a:
    if _case.get("estagio_num") != 4:
        continue
    if "lembrete de confirmação" in _case["resultado_esperado"].lower():
        _case["pre_condicao"] += _DATA_NOTE_24H
    else:
        _case["pre_condicao"] += _DATA_NOTE_FUTURA

_PEND_RAW = [
    dict(estagio="02 · Buscando Técnico", status="done",
         quote='O chamado do tipo "Ocorrência" ainda aparece disponível para aceite do técnico, mesmo não devendo estar disponível.',
         esperado='Chamado em "Ocorrência" é bloqueado em visualização, detalhe e aceite (app e link do WhatsApp) — não aparece na lista de disponíveis do técnico. Um chamado em Ocorrência só volta a ficar ofertável quando a operação usa "Re-disparar busca".'),
    dict(estagio="04 · Agendado", status="todo",
         quote='Botão "Ligar" sem funcionalidade na tela de agendamento; solicitado pop-up de confirmação 1–2h antes da atividade.',
         esperado='Botão "Ligar" abre o discador do telefone com o número do solicitante (não altera o estado do chamado). Lembrete de confirmação (push) chega ~24h antes da atividade agendada e o toque abre o chamado — CONFIRMAR EM REUNIÃO se a janela de 24h deve mudar/somar 1–2h.'),
    dict(estagio="05 · Téc. em Deslocamento", status="todo",
         quote="Mapa com localização em tempo real do técnico durante o deslocamento — nova funcionalidade em planejamento, NÃO testar hoje.",
         esperado="Sem comportamento a validar ainda — desenho técnico em elaboração. Acompanhar apenas se já há entregável para teste."),
    dict(estagio="06 · Aguardando Liberação", status="todo",
         quote='Barra de progresso permanece em "Em rota" e deveria mudar para "Em Atendimento" quando o técnico chega.',
         esperado='Chamados agendados mostram "Aguardando início" (não "Em Rota") antes do deslocamento. A barra avança para "Em Atendimento" no toque de "Iniciar Atendimento" (direto na chegada ou após registrar "Acesso Liberado"). Durante a espera pela liberação, a barra ainda mostra "Em Rota" (etapa própria pendente de decisão em reunião).'),
    dict(estagio="08 · Acompanhamento N2", status="todo",
         quote="Cálculo de tempo da atividade incorreto — deveria contar de Aguardando Liberação até Acompanhamento Concluído.",
         esperado='Especificação fechada, correção em implementação: tempo deve contar de "Aguardando Liberação" (ou de "Iniciar Atendimento" se início direto) até o clique do operador em "Acompanhamento Concluído" — não até o envio da RAT. Testar quando a correção estiver disponível.'),
    dict(estagio="10 · Em Revisão", status="todo",
         quote='Fotos do app não apareciam no modo operador; RAT devolvida para correção chegava em branco ao técnico.',
         esperado='Fotos: modo operador recarrega as fotos com endereço válido a cada abertura da revisão — CORRIGIDO, comprovar. Retorno de RAT para correção: operador marca exatamente os campos a corrigir (+observações) e o técnico recebe só esses campos editáveis, preservando o resto preenchido — EM IMPLEMENTAÇÃO, testar ciclo completo rejeitar → corrigir → aprovar quando disponível.'),
    dict(estagio="12 · Notificações (transversal)", status="todo",
         quote="Central de notificações do operador ainda não validada; toque na notificação deveria abrir o chamado certo no mobile.",
         esperado='Mobile: toque na notificação abre o destino correto (chamado ativo, RAT ou lista de disponíveis conforme o tipo) — CORRIGIDO, comprovar. Central do operador: recebidas por mesa, contagem de não lidas, atualização automática, marcar como lida, atalho pro chamado — IMPLEMENTADA, comprovação ao vivo em curso. Pendente: notificação de escalonamento N2 mostra código do técnico em vez do nome; lembrete de 1h antes abre a lista em vez do chamado ativo.'),
    dict(estagio="Transversal · Tiflux", status="done",
         quote="Tiflux só era atualizado quando o técnico aceitava o chamado.",
         esperado="Estágio do Tiflux acompanha o fluxo em TODAS as mudanças de etapa (com reenvio automático em caso de falha). Comentários automáticos em marcos (aceite, deslocamento, conclusão, improdutiva, cancelamento) e campos preenchidos no aceite e início do atendimento. Reagendamentos espelham data/hora no Tiflux. Pendente (proposta): preenchimento automático dos campos de Fechamento a partir da RAT."),
]

_group_b = []
for i, p in enumerate(_PEND_RAW, start=1):
    tipo = "Regressão (defeito corrigido — reteste)" if p["status"] == "done" else "Regressão (em andamento/decisão pendente)"
    _group_b.append(dict(
        code=f"FC-PEND-{i:02d}",
        grupo="Grupo B",
        estagio_num=None,
        estagio=p["estagio"],
        frente="Transversal",
        tipo=tipo,
        prioridade="Alta",
        pre_condicao=(
            "Chamado de teste no estágio indicado; usar o cenário descrito na pendência original (tabela de 02/07)."
            + (" AGENDE COM PELO MENOS 24H DE ANTECEDÊNCIA a partir de agora — precisa dessa janela pra ver o lembrete de confirmação chegar; se não der tempo hoje, marca \"Bloqueado\" e revalida depois."
               if p["estagio"].startswith("04") else "")
        ),
        passos=f'1) Reproduzir o cenário da pendência: "{p["quote"]}" 2) Conferir se o comportamento atual bate com o esperado abaixo.',
        resultado_esperado=p["esperado"],
        problema_encontrado=p["quote"],
        origem="Status das pendências (02/07)",
    ))

_DELTA_RAW = [
    dict(frente="APP", texto='Tela do chamado unificada — todas as informações (dados, etapas, RAT, contatos) em uma só tela.'),
    dict(frente="APP", texto='Novas tentativas automáticas ao carregar o chamado, tempo-limite na captura de localização e correção de um travamento na abertura.'),
    dict(frente="OPR", texto='Removida a animação de movimentação dos cartões no quadro do operador (dificultava a leitura).'),
    dict(frente="OPR", texto='Operador é avisado quando um relatório (RAT) é enviado para revisão.'),
]
_group_c = []
for i, d in enumerate(_DELTA_RAW, start=1):
    _group_c.append(dict(
        code=f"FC-DELTA-{i:02d}",
        grupo="Grupo C",
        estagio_num=None,
        estagio="Transversal · Evolução da semana",
        frente=FRONT_LABEL.get(d["frente"], d["frente"]),
        tipo="Validação (comprovar ao vivo)",
        prioridade="Média",
        pre_condicao=PRECOND.get(d["frente"], "Ambiente de teste configurado."),
        passos=f"1) Reproduzir a ação relacionada ({VERIFY_WHERE.get(d['frente'], 'no sistema')}). 2) Conferir o comportamento abaixo.",
        resultado_esperado=d["texto"],
        origem="O que evoluiu esta semana",
    ))

# ---------------------------------------------------------------------------
# Evolução da semana de 29/07: tempo de espera por aceite configurável, os dois
# prazos distintos de "Ocorrência" (sem aceite × não confirmar presença),
# horário de início da RAT pela liberação de acesso, e distância de trajeto
# real no app do técnico. Cenários com pré-condição/passos próprios (mais
# detalhados que o template genérico acima) porque cada um exige montar uma
# situação específica no chamado de teste para reproduzir o comportamento.
# Fonte: dashboard_flowC_1507, atualização de 29/07/2026.
# ---------------------------------------------------------------------------
_EVOL_2907 = [
    dict(frente="Operador (web)", prioridade="Alta",
         pre_condicao="Operador logado no painel web, com acesso à tela Configurações → Notificações.",
         passos='1) Abrir Configurações → Notificações. 2) Alterar o tempo de espera por aceite do despacho para um valor dentro do intervalo permitido (ex.: 10 minutos) e salvar. 3) Disparar a busca de um chamado de teste sem que nenhum técnico aceite.',
         resultado_esperado='O campo aceita valores entre 5 e 120 minutos (padrão 30) e salva a alteração. Passado o tempo configurado sem nenhum técnico aceitar a busca, o chamado vai automaticamente para "Ocorrência" — o disparo pode levar até 5 min a mais que o valor configurado.'),
    dict(frente="Operador (web)", prioridade="Média",
         pre_condicao="Operador logado no painel web, com acesso à tela Configurações → Notificações.",
         passos='1) Em Configurações → Notificações, tentar salvar o tempo de espera por aceite com um valor abaixo de 5 minutos. 2) Tentar salvar novamente com um valor acima de 120 minutos.',
         resultado_esperado='O sistema não aceita valores fora do intervalo de 5 a 120 minutos — bloqueia o salvamento ou ajusta ao limite mais próximo, nunca permitindo menos de 5 nem mais de 120 minutos.'),
    dict(frente="Operador (web)", prioridade="Alta",
         pre_condicao="Chamado de teste pronto para disparar a busca de técnico; tempo de espera por aceite configurado e conhecido (ex.: 30 min).",
         passos='1) Disparar a busca do chamado de teste. 2) Antes do prazo se esgotar, ir em Configurações → Notificações e alterar o tempo de espera por aceite para um valor diferente (ex.: 5 min). 3) Continuar sem que nenhum técnico aceite e aguardar o desfecho.',
         resultado_esperado='A busca já em andamento mantém o tempo original configurado no momento do disparo — não encurta nem estende para o novo valor. Apenas os próximos disparos passam a usar o novo tempo configurado.'),
    dict(frente="Transversal", prioridade="Alta",
         pre_condicao="Chamado de teste com técnico(s) de teste orientados a não aceitar a busca; tempo de espera por aceite configurado e conhecido.",
         passos='1) Disparar a busca do chamado de teste. 2) Não aceitar em nenhum técnico (app nem link do WhatsApp) durante todo o tempo configurado. 3) Esgotado o prazo, conferir o chamado no painel do operador e no app do técnico.',
         resultado_esperado='Esgotado o tempo de espera por aceite sem nenhum técnico aceitar, o chamado ("sem aceite") muda automaticamente para "Ocorrência": some da lista de disponíveis do técnico e fica bloqueado em visualização, detalhe e aceite (app e link do WhatsApp). Só volta a ficar ofertável quando o operador usa "Re-disparar busca".'),
    dict(frente="Operador (web)", prioridade="Média",
         pre_condicao="Operador logado no painel web, com acesso à tela Configurações → Notificações.",
         passos='1) Abrir Configurações → Notificações. 2) Ler os textos/rótulos dos campos relacionados a ocorrência, incluindo o campo antes chamado "Prazo para ocorrência".',
         resultado_esperado='A tela explica que um chamado pode ir para "Ocorrência" em dois momentos distintos: (a) ninguém aceita a busca dentro do tempo configurado, ou (b) o técnico aceita mas não confirma a presença antes do horário agendado. O campo antigo "Prazo para ocorrência" aparece renomeado para "Prazo final de confirmação de presença", sem confundir os dois prazos.'),
    dict(frente="App do técnico", prioridade="Alta",
         pre_condicao='Chamado de teste agendado e aceito por um técnico de teste; "Prazo final de confirmação de presença" configurado e conhecido.',
         passos='1) Técnico aceita o chamado agendado, sem confirmar a presença em seguida. 2) Ignorar o lembrete/pedido de confirmação de presença até o prazo final configurado se esgotar. 3) Esgotado o prazo, conferir o chamado no painel do operador e no app do técnico.',
         resultado_esperado='Esgotado o "Prazo final de confirmação de presença" sem o técnico confirmar, o chamado vai para "Ocorrência" por um motivo distinto do "sem aceite" (o técnico havia aceitado, mas não confirmou presença), some da agenda do técnico e segue o mesmo tratamento de ocorrência — bloqueado para aceite até a operação usar "Re-disparar busca".'),
    dict(frente="Operador (web)", prioridade="Média",
         pre_condicao="Chamado de teste em andamento, com acesso ao Tiflux/relatório do atendimento.",
         passos='1) Levar um chamado de teste até o técnico registrar "Acesso Liberado". 2) Conferir no Tiflux o campo "Hora Início da Atividade" desse atendimento. 3) Comparar com o horário em que o técnico havia aceitado o chamado.',
         resultado_esperado='O horário de início registrado corresponde ao momento em que o chamado entra em "Aguardando Liberação" (liberação de acesso, quando o atendimento realmente começa) — não ao horário em que o técnico aceitou o chamado. O horário de término permanece correto, sem alteração.'),
    dict(frente="App do técnico", prioridade="Média",
         pre_condicao="Técnico de teste logado no app, com um chamado de teste cujo endereço tenha distância por rota perceptivelmente maior que a distância em linha reta.",
         passos='1) Abrir o detalhe do chamado de teste no app do técnico. 2) Conferir a distância exibida abaixo do endereço. 3) Comparar com a distância informada na mensagem do WhatsApp recebida para o mesmo chamado.',
         resultado_esperado='A distância exibida no app é a distância de deslocamento por rota (por vias), igual à da mensagem do WhatsApp — não mais a distância em linha reta, que ficava visivelmente menor que o trajeto real (ex.: ~13 km em linha reta para um trajeto real de ~23 km por rota).'),
]
_evol_start = len(_DELTA_RAW) + 1
for i, d in enumerate(_EVOL_2907, start=_evol_start):
    _group_c.append(dict(
        code=f"FC-DELTA-{i:02d}",
        grupo="Grupo C",
        estagio_num=None,
        estagio="Transversal · Evolução da semana",
        frente=d["frente"],
        tipo="Validação (comprovar ao vivo)",
        prioridade=d["prioridade"],
        pre_condicao=d["pre_condicao"],
        passos=d["passos"],
        resultado_esperado=d["resultado_esperado"],
        origem="O que evoluiu esta semana (29/07)",
    ))

_group_d = [dict(
    code="FC-TKFILHO-01",
    grupo="Grupo D",
    estagio_num=None,
    estagio="A definir",
    frente="A definir",
    tipo="A detalhar",
    prioridade="A definir",
    pre_condicao="[PREENCHER] Em que estágio do fluxo isso acontece? Que ação dispara a abertura do ticket filho?",
    passos="[PREENCHER] Passos para reproduzir a abertura do ticket filho.",
    resultado_esperado="[PREENCHER] Comportamento esperado: como o ticket filho deve ficar vinculado ao pai, o que deve herdar dele, e o que deve acontecer quando o filho ou o pai mudam de status.",
    origem="A detalhar por Rafa",
)]

ALL_CASES = _group_a + _group_b + _group_c + _group_d


# Campos que descrevem O CASO (mudam quando eu melhoro o texto/roteiro).
# Nunca inclui status/observacao/testado_por/screenshots — isso é do Rafa, intocável.
_SYNC_FIELDS = [
    "grupo", "estagio", "estagio_num", "frente", "tipo", "prioridade",
    "pre_condicao", "passos", "resultado_esperado", "problema_encontrado", "origem",
]


def migrate_schema(engine):
    """Adiciona colunas novas em tabelas que já existem — create_all() só cria
    tabelas do zero, não altera as existentes. Idempotente: checa as colunas
    atuais antes de qualquer ALTER.
    """
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())
    pg = engine.dialect.name == "postgresql"
    stmts = []

    if "test_cases" in existing_tables:
        cols = {c["name"] for c in insp.get_columns("test_cases")}
        if "fluxo" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN fluxo VARCHAR NOT NULL DEFAULT 'C'")
        if "active" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN active BOOLEAN NOT NULL DEFAULT "
                         + ("TRUE" if pg else "1"))
        if "user_managed" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN user_managed BOOLEAN NOT NULL DEFAULT "
                         + ("FALSE" if pg else "0"))
        if "chamado" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN chamado VARCHAR")
        if "problema_encontrado" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN problema_encontrado TEXT")
        # nível operação: o mesmo caso rodado por quem opera (ver app/niveis.py).
        # Os casos que já existiam entram como "Não testado" na operação — o que
        # estava gravado em `status` continua sendo a validação técnica, nada se perde.
        if "status_operacao" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN status_operacao VARCHAR "
                         "NOT NULL DEFAULT 'Não testado'")
        if "testado_por_operacao" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN testado_por_operacao VARCHAR")
        if "testado_em_operacao" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN testado_em_operacao "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
        if "chamado_operacao" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN chamado_operacao VARCHAR")
        if "testado_em" not in cols:
            stmts.append("ALTER TABLE test_cases ADD COLUMN testado_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))

    if "meeting_notes" in existing_tables:
        note_cols = {c["name"] for c in insp.get_columns("meeting_notes")}
        if "estagio" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN estagio VARCHAR")
        if "cobrado" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN cobrado BOOLEAN NOT NULL DEFAULT "
                         + ("FALSE" if pg else "0"))
        if "cobrado_em" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN cobrado_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
        if "resolvido_em" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN resolvido_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
        if "retorno" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN retorno TEXT")
        if "prazo" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN prazo VARCHAR")
        if "retorno_em" not in note_cols:
            stmts.append("ALTER TABLE meeting_notes ADD COLUMN retorno_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))

    if "ativo_ajustes" in existing_tables:
        aj_cols = {c["name"] for c in insp.get_columns("ativo_ajustes")}
        if "modulo" not in aj_cols:
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN modulo VARCHAR NOT NULL DEFAULT 'ativos'")
        # o índice que o models.py declara (index=True); o loop de fk_indexes mais
        # abaixo só enxerga colunas que já existiam antes deste ALTER
        stmts.append("CREATE INDEX IF NOT EXISTS ix_ativo_ajustes_modulo ON ativo_ajustes (modulo)")
        # validação em dois níveis, igual aos casos de teste (ver app/niveis.py)
        if "validacao" not in aj_cols:
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validacao VARCHAR "
                         "NOT NULL DEFAULT 'Não testado'")
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validado_por VARCHAR")
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validado_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validacao_operacao VARCHAR "
                         "NOT NULL DEFAULT 'Não testado'")
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validado_por_operacao VARCHAR")
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN validado_em_operacao "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
            # o que já estava "validado" foi validado na técnica — volta pro ciclo
            # como entregue, esperando a confirmação da operação. Só roda nesta
            # criação das colunas; num boot seguinte o IF acima já é falso.
            stmts.append("UPDATE ativo_ajustes SET status = 'entregue', validacao = 'Aprovado' "
                         "WHERE status = 'validado'")
        if "retorno" not in aj_cols:
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN retorno TEXT")
        if "prazo" not in aj_cols:
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN prazo VARCHAR")
        if "retorno_em" not in aj_cols:
            stmts.append("ALTER TABLE ativo_ajustes ADD COLUMN retorno_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))

    if "situacoes" in existing_tables:
        sit_cols = {c["name"] for c in insp.get_columns("situacoes")}
        if "chamado" not in sit_cols:
            stmts.append("ALTER TABLE situacoes ADD COLUMN chamado VARCHAR")
        if "chamado_operacao" not in sit_cols:
            stmts.append("ALTER TABLE situacoes ADD COLUMN chamado_operacao VARCHAR")

    # os estágios das situações têm os mesmos dois níveis do caso de teste
    if "situacao_estagios" in existing_tables:
        est_cols = {c["name"] for c in insp.get_columns("situacao_estagios")}
        if "status_operacao" not in est_cols:
            stmts.append("ALTER TABLE situacao_estagios ADD COLUMN status_operacao VARCHAR "
                         "NOT NULL DEFAULT 'Não testado'")
        if "testado_por_operacao" not in est_cols:
            stmts.append("ALTER TABLE situacao_estagios ADD COLUMN testado_por_operacao VARCHAR")
        if "testado_em_operacao" not in est_cols:
            stmts.append("ALTER TABLE situacao_estagios ADD COLUMN testado_em_operacao "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
        if "testado_em" not in est_cols:
            stmts.append("ALTER TABLE situacao_estagios ADD COLUMN testado_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))

    # trilha das observações: quem atualizou o texto e quando (o texto anterior
    # vai pras tabelas *_observation_revisions, criadas pelo create_all)
    for tabela in ("observations", "situacao_observations"):
        if tabela in existing_tables:
            obs_cols = {c["name"] for c in insp.get_columns(tabela)}
            if "editado_por" not in obs_cols:
                stmts.append(f"ALTER TABLE {tabela} ADD COLUMN editado_por VARCHAR")
            if "editado_em" not in obs_cols:
                stmts.append(f"ALTER TABLE {tabela} ADD COLUMN editado_em "
                             + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))

    # cor da observação (verde/vermelho) — nas observações e nas versões da
    # trilha; NULL nas antigas, que continuam sendo observações sem marcação
    for tabela in ("observations", "situacao_observations",
                   "observation_revisions", "situacao_observation_revisions"):
        if tabela in existing_tables:
            if "cor" not in {c["name"] for c in insp.get_columns(tabela)}:
                stmts.append(f"ALTER TABLE {tabela} ADD COLUMN cor VARCHAR")

    # de qual nível de teste a observação veio — as que já existem são do
    # nível interno, que era o único até aqui
    for tabela in ("observations", "situacao_observations", "ativo_ajuste_observations"):
        if tabela in existing_tables:
            if "nivel" not in {c["name"] for c in insp.get_columns(tabela)}:
                stmts.append(f"ALTER TABLE {tabela} ADD COLUMN nivel VARCHAR "
                             "NOT NULL DEFAULT 'interno'")

    # formulário de feedback do técnico (link por token) + o que ele respondeu
    if "tecnicos" in existing_tables:
        tec_cols = {c["name"] for c in insp.get_columns("tecnicos")}
        if "token" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN token VARCHAR")
        if "nota" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN nota INTEGER")
        if "etapas_testadas" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN etapas_testadas TEXT")
        if "respondido_em" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN respondido_em "
                         + ("TIMESTAMP WITH TIME ZONE" if pg else "TIMESTAMP"))
        # em qual leva do piloto o técnico entrou (NULL = ainda na base geral)
        if "fase_id" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN fase_id INTEGER")
        # código do técnico e o direto do repasse (nomes antigos no banco:
        # codigo_parc e pai_id)
        if "codigo_parc" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN codigo_parc VARCHAR")
        if "pai_id" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN pai_id INTEGER")
        # vínculo direto / repasse / clt — substitui o antigo pai/filho
        if "vinculo" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN vinculo VARCHAR")
            if "repasse" in tec_cols:
                # quem já estava marcado como repasse (ou filho de alguém) vira repasse
                stmts.append("UPDATE tecnicos SET vinculo = 'repasse' WHERE repasse = "
                             + ("TRUE" if pg else "1") + " OR pai_id IS NOT NULL")
        if "direto_nome" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN direto_nome VARCHAR")
            stmts.append("UPDATE tecnicos SET direto_nome = (SELECT d.nome FROM tecnicos d "
                         "WHERE d.id = tecnicos.pai_id) WHERE pai_id IS NOT NULL")
        # quem do time está com esse técnico (divisão da fase entre pessoas)
        if "responsavel" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN responsavel VARCHAR")
        if "direto_codigo" not in tec_cols:
            stmts.append("ALTER TABLE tecnicos ADD COLUMN direto_codigo VARCHAR")
            stmts.append("UPDATE tecnicos SET direto_codigo = (SELECT d.codigo_parc FROM tecnicos d "
                         "WHERE d.id = tecnicos.pai_id) WHERE pai_id IS NOT NULL")

    # relato do técnico: vínculo com o backlog, build testada e chamado de origem
    if "tecnico_observacoes" in existing_tables:
        obs_tec_cols = {c["name"] for c in insp.get_columns("tecnico_observacoes")}
        if "ajuste_id" not in obs_tec_cols:
            stmts.append("ALTER TABLE tecnico_observacoes ADD COLUMN ajuste_id INTEGER")
        if "versao_app" not in obs_tec_cols:
            stmts.append("ALTER TABLE tecnico_observacoes ADD COLUMN versao_app VARCHAR")
        if "chamado" not in obs_tec_cols:
            stmts.append("ALTER TABLE tecnico_observacoes ADD COLUMN chamado VARCHAR")

    if "piloto_fases" in existing_tables:
        fase_cols = {c["name"] for c in insp.get_columns("piloto_fases")}
        if "versao_app" not in fase_cols:
            stmts.append("ALTER TABLE piloto_fases ADD COLUMN versao_app VARCHAR")
        if "data_inicio" not in fase_cols:
            stmts.append("ALTER TABLE piloto_fases ADD COLUMN data_inicio VARCHAR")
        if "prazo" not in fase_cols:
            stmts.append("ALTER TABLE piloto_fases ADD COLUMN prazo VARCHAR")
        if "ufs" not in fase_cols:
            stmts.append("ALTER TABLE piloto_fases ADD COLUMN ufs VARCHAR")

    if "agenda_eventos" in existing_tables:
        ag_cols = {c["name"] for c in insp.get_columns("agenda_eventos")}
        if "tipo" not in ag_cols:
            stmts.append("ALTER TABLE agenda_eventos ADD COLUMN tipo VARCHAR NOT NULL DEFAULT 'compromisso'")
        if "concluido" not in ag_cols:
            stmts.append("ALTER TABLE agenda_eventos ADD COLUMN concluido BOOLEAN NOT NULL DEFAULT "
                         + ("FALSE" if pg else "0"))

    # índices nas FKs que ficaram sem — sem eles, achar os filhos de um caso/
    # estágio/técnico é sequential scan na tabela inteira. IF NOT EXISTS é
    # suportado tanto no Postgres (produção) quanto no SQLite (dev local).
    fk_indexes = [
        ("screenshots", "test_case_id"),
        ("observations", "test_case_id"),
        ("situacao_estagios", "situacao_id"),
        ("situacao_observations", "estagio_id"),
        ("situacao_observation_revisions", "observation_id"),
        ("situacao_screenshots", "estagio_id"),
        ("ativo_ajuste_prints", "ajuste_id"),
        ("tecnico_observacoes", "tecnico_id"),
        ("tecnico_observacoes", "ajuste_id"),
        ("tecnicos", "pai_id"),
    ]
    for tabela, coluna in fk_indexes:
        if tabela not in existing_tables:
            continue
        if coluna not in {c["name"] for c in insp.get_columns(tabela)}:
            continue
        nome_indice = f"ix_{tabela}_{coluna}"
        stmts.append(f"CREATE INDEX IF NOT EXISTS {nome_indice} ON {tabela} ({coluna})")

    if not stmts:
        return 0
    with engine.begin() as conn:
        for s in stmts:
            conn.execute(text(s))
    return len(stmts)


def seed(db):
    """Popula/atualiza o banco a cada subida.

    - Caso novo (code inédito): insere com status "Não testado".
    - Caso já existente: SINCRONIZA os campos descritivos (texto do passo,
      resultado esperado etc.) com o que está em ALL_CASES aqui embaixo, mas
      NUNCA mexe em status, observação, testado_por ou nos prints já anexados
      — isso é progresso real de teste e não pode ser perdido num redeploy.
    - Caso marcado user_managed (criado/editado na tela): NÃO sincroniza nada —
      o dono do caso é o usuário, não este arquivo.
    """
    from .models import TestCase

    rows = {c.code: c for c in db.query(TestCase).all()}
    added = 0
    updated = 0
    for case in ALL_CASES:
        row = rows.get(case["code"])
        if row is None:
            db.add(TestCase(status="Não testado", observacao="", **case))
            added += 1
            continue
        if getattr(row, "user_managed", False):
            continue  # usuário assumiu esse caso — não toca nos textos dele
        changed = False
        for field in _SYNC_FIELDS:
            if getattr(row, field) != case.get(field):
                setattr(row, field, case.get(field))
                changed = True
        if changed:
            updated += 1
    if added or updated:
        db.commit()
    return added, updated


FLOW_C_IDEAL = """flowchart TD
    A[01 · Criar OS] --> B[02 · Buscando Tecnico]
    B --> C[03 · Tec. Aceitou]
    C --> D[04 · Agendado]
    D --> E[05 · Tec. em Deslocamento]
    E --> F[06 · Aguardando Liberacao]
    F --> G[07 · Tec. em Atendimento]
    G --> H{Precisa de N2?}
    H -- Sim --> I[08 · Acompanhamento N2]
    H -- Nao --> J[09 · Aguardando RAT]
    I --> J
    J --> K[10 · Em Revisao]
    K --> L{RAT aprovada?}
    L -- Sim --> M[11 · Atividade Concluida]
    L -- Nao --> J
"""

FLOW_C_ATUAL = """flowchart TD
    A[01 · Criar OS] --> B[02 · Buscando Tecnico]
    B -. as vezes precisa Reenviar busca .-> B
    B --> C[03 · Tec. Aceitou]
    C --> D[04 · Agendado]
    D --> E[05 · Tec. em Deslocamento]
    E --> F[06 · Aguardando Liberacao]
    F --> G[07 · Tec. em Atendimento]
    G --> G2[Operador clica Acompanhamento Concluido]
    G2 --> J[09 · Aguardando RAT]
    J --> K[10 · Em Revisao]
    K --> M[11 · Atividade Concluida]
"""

# Diagramas iniciais por fluxo. O time pode editar/adicionar depois; o seed só
# cria estes quando ainda NAO existe nenhum diagrama daquele fluxo (idempotente).
# Financeiro — como o valor da atividade é definido, nos 3 cenários descritos pelo
# time (e as respostas dele às dúvidas do desenho). Só o que foi dito: nada de etapa,
# aprovação ou prazo inventado. Quatro diagramas curtos em vez de um gigante: a visão
# geral e um por cenário, pra o texto aparecer em tamanho de leitura. Usam os tipos de
# card do editor: etapa, decisão, botão (ação de sistema: Tiflux, cadastro, financeiro)
# e notificação ao técnico. Rótulos sem aspas/parênteses/chaves, que o "Editar aqui" da
# tela interpreta de volta.
FINANCEIRO_VISAO_GERAL = """flowchart TD
    n1("Tiflux · abre o chamado e define a sigla") --> n2{"Qual a sigla?"}
    n2 -->|N1, M1 ou S1| n3["Contratual · valor vem do cadastro do técnico"]
    n2 -->|D1| n4["Projetos · valor vem da campanha"]
    n2 -->|CLT| n5["CLT · valores já conhecidos"]
    n6["Técnico · entra no sistema"] --> n7("Cadastro · guarda o valor contratual de cada sigla")
    n7 -.-> n3
    class n1,n7 botao;
    classDef botao fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#075985;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
"""

FINANCEIRO_CONTRATUAL = """flowchart TD
    n1("Tiflux · chamado aberto com a sigla N1, M1 ou S1") --> n2["Valor da sigla vem do cadastro do técnico"]
    n2 --> n3(["🔔 Notifica o técnico: acionamento já com o valor"])
    n3 --> n4{"Dúvida no valor?"}
    n4 -->|Sim| n5["Rede Credenciada · esclarece o valor acordado"]
    n4 -->|Não| n6{"Aceita o chamado?"}
    n5 --> n6
    n6 -->|Não| n7["Recusa · sem obrigação de aceitar todos"]
    n6 -->|Sim| n8["Técnico · atende o chamado"]
    n8 --> n9("Financeiro · valor contratual atrelado ao técnico")
    n9 --> n10["Despesas extras, com comprovante: pedágio, estacionamento ou materiais"]
    n10 --> n11{"Despesa aprovada?"}
    n11 -->|Sim| n12("Financeiro · despesa entra junto, no fim do chamado")
    n11 -->|Não| n13["Despesa não entra no financeiro"]
    class n1,n9,n12 botao;
    class n3 notifTec;
    classDef botao fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#075985;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
"""

FINANCEIRO_PROJETOS = """flowchart TD
    n1("Tiflux · chamado aberto com a sigla D1") --> n2["Projetos · cada projeto tem um orçamento"]
    n2 --> n3["Valores variam por projeto, sem padrão"]
    n3 --> n4["Operação · cria a campanha de valores"]
    n4 --> n5(["🔔 Notifica o técnico: campanha enviada aos pais, com ou sem filhos"])
    n5 --> n6{"Pai aceita o valor?"}
    n6 -->|Sim| n7["Pai entra na lista de chamados da campanha"]
    n7 --> n8(["🔔 Notifica o técnico: chamado cai para o pai e para os filhos"])
    n8 --> n9["Filho nunca vê o valor"]
    n6 -->|Não| n10["Fora da campanha · pai e filhos não recebem"]
    class n1 botao;
    class n5,n8 notifTec;
    classDef botao fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#075985;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
"""

FINANCEIRO_CLT = """flowchart TD
    n1("Tiflux · cria a sigla CLT na abertura do chamado") --> n2["Operação · direciona um profissional CLT"]
    n2 --> n3["Valores já conhecidos"]
    n3 --> n4["Sem negociação financeira no acionamento"]
    class n1 botao;
    classDef botao fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#075985;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
"""

# Financeiro — sigla L1: chamado só de valor logístico. Dois fluxos no mesmo desenho, como
# o time descreveu. Atendimento: a OS segue o fluxo normal e, nas despesas adicionais, entra
# uma opção nova de Sim ou Não (Sim soma R$ 70,00; Não, nada) antes do financeiro normal.
# Reversa logística: o ticket filho do Gestão de Ativos segue o fluxo normal e, numa tela
# nova de Financeiro para Logística, abre o chamado logístico L1, atrelado ao ticket filho e
# a um técnico (de preferência o do filho); o L1 passa pela aprovação da operação e do
# técnico e entra no financeiro do técnico. Mesmo estilo do v4 do Projetos: cada etapa marca
# ONDE acontece (amb_<slug>), o nome de cada fluxo é a pílula de Início e o FIM a de fim.
# Os dois fluxos não se ligam e saem lado a lado: Atendimento à esquerda, Reversa à direita.
# Só o que foi descrito: nada de etapa, aprovação ou prazo inventado.
FINANCEIRO_LOGISTICA_L1 = """flowchart TD
    n1["Atendimento · Expedição"] --> n2["Criar OS"]
    n2 --> n3["Fluxo de atendimento normal"]
    n3 --> n4["Despesas adicionais"]
    n4 --> n5{"Nova opção · adicional de logística?"}
    n5 -->|Sim| n6["Adiciona + R$ 70,00"]
    n5 -->|Não| n7["Não adiciona mais nada"]
    n6 --> n8["Segue o fluxo financeiro normal · despesas adicionais e os outros valores"]
    n7 --> n8
    n9["Reversa logística"] --> n10["Ticket filho no Gestão de Ativos"]
    n10 --> n11["Segue o fluxo normal"]
    n11 --> n12["Nova tela de Financeiro para Logística"]
    n12 --> n13["Abre um chamado logístico · L1"]
    n13 --> n14["Atrela o L1 ao ticket filho"]
    n14 --> n15["Atrela a um técnico · se possível, já traz o técnico do chamado filho"]
    n15 --> n16["Chamado logístico L1 aberto"]
    n16 --> n17["Fluxo de aprovação da operação"]
    n17 --> n18["Fluxo de aprovação do técnico"]
    n18 --> n19["Chamado L1 entra no financeiro do técnico"]
    n19 --> n20["FIM"]
    class n2,n3,n4,n6,n7,n8,n10,n11,n12,n13,n14,n15,n17,n19 amb_faiston_one;
    class n16 amb_tiflux;
    class n18 amb_app_tecnico;
"""

# Projetos — campanha de projetos novos, do cadastro do projeto até o técnico atribuído.
# Junta o "Fluxo Campanha Projetos Novos v2" que o time desenhou na tela (projeto →
# campanha → cronograma padrão de localidades → upload/retroalimentação → cruzamento com
# a base técnica) com o desenho do aceite pelo PAI (WhatsApp de interesse, valores no app,
# fila de exceções, reserva da loja e confirmação no chamado). Cada etapa marca ONDE a
# ação acontece (amb_<slug>, catálogo de ambientes): Faiston One, app do técnico, Tiflux,
# WhatsApp e planilha.
PROJETOS_CAMPANHA = """flowchart TD
    n1["Novo Projeto"] --> n2["Nova Campanha · lojas + faixa de valor"]
    n2 --> n3["Novo Cronograma Padrão de Localidades"]
    n3 --> n4["Upload de Cronograma no Faiston One"]
    n3 --> n5["Retroalimentar Upload"]
    n4 --> n6["Cruzamento de Cronograma vs Base Técnica do Faiston One"]
    n5 --> n6
    n6 --> n7["WhatsApp de interesse · sem link, só sim ou não"]
    n7 --> n8{"PAI disse sim?"}
    n8 -->|Não| n9["Sai da campanha"]
    n8 -->|Sim| n10["Valores no app · PAI informa técnicos e valor por loja"]
    n10 --> n11{"Valor até o médio da faixa?"}
    n11 -->|Sim · aceite automático| n15["Reserva da loja · 3 a 5 técnicos, por nota"]
    n11 -->|Não| n12["Fila de exceções · negociação com o PAI"]
    n12 --> n13{"Fechou acordo?"}
    n13 -->|Sim| n15
    n13 -->|Não| n14["Fica fora da campanha"]
    n15 --> n16["Chamado aberto na loja"]
    n16 --> n17["Operação escolhe o técnico da reserva"]
    n17 --> n18(["🔔 Notifica o técnico: chamado oferecido ao PAI"])
    n18 --> n19{"PAI confirma?"}
    n19 -->|Sim| n20["Técnico atribuído · valor vai junto"]
    n19 -->|Não| n21{"Ainda tem técnico na reserva?"}
    n21 -->|Sim · próximo da reserva| n17
    n21 -->|Não · esgotou| n22["Repescagem"]
    class n18 notifTec;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
    class n2,n4,n5,n6,n12,n15,n17,n22 amb_faiston_one;
    class n10,n20 amb_app_tecnico;
    class n16 amb_tiflux;
    class n7 amb_whatsapp;
    class n3 amb_planilha;
"""

# v4 — revisão da reunião de 19/11/2026 sobre o v3: modalidade do projeto (valor fechado
# ou valor do chamado com KM), faixa mín/médio/máx com adicional por equipamento, raio
# padrão de 50 km com repescagem automática (aumenta raio e filtro), contraproposta da
# operação em até 3 ofertas, renegociação por WhatsApp liberada pelo gestor e o "Estou
# indo" com KM de ida e volta calculado no app. Mesmo padrão de ambientes do v3; a etapa
# sem ambiente é regra ainda a definir.
PROJETOS_CAMPANHA_V4 = """flowchart TD
    n1["Novo Projeto"] --> n2{"Modalidade do projeto?"}
    n2 -->|Valor fechado| n3["Valor fechado · dispara só o valor fechado aos técnicos, sem KM"]
    n2 -->|Valor do chamado| n4["Valor do chamado · sistema calcula KM e outras despesas do chamado"]
    n3 --> n5["Nova Campanha · lojas, faixa mín/médio/máx e adicional por equipamento"]
    n4 --> n5
    n5 --> n6["Novo Cronograma Padrão de Localidades"]
    n6 --> n7["Upload de Cronograma no Faiston One"]
    n6 --> n8["Retroalimentar Upload"]
    n7 --> n9["Cruzamento de Cronograma vs Base Técnica · raio padrão 50 km, por localidade e skill"]
    n8 --> n9
    n9 --> n10{"Há técnico no raio de 50 km?"}
    n10 -->|Não| n11["Repescagem · sistema aumenta o raio e o filtro de busca automaticamente"]
    n11 -->|Novo raio e filtro| n9
    n11 -->|Limite esgotado| n12["Regra a definir · limite de expansão esgotado, ocorrência para a operação"]
    n10 -->|Sim| n13["WhatsApp de interesse · sem link, só sim ou não"]
    n13 --> n14{"PAI disse sim?"}
    n14 -->|Não| n15["Sai da campanha"]
    n14 -->|Sim| n16["Valores no app · PAI informa técnicos e valor por loja"]
    n16 --> n17{"Valor até o médio da faixa?"}
    n17 -->|Sim · aceite automático| n25["Reserva da loja · 3 a 5 técnicos, por nota"]
    n17 -->|Não| n18["Fila de exceções · operação envia contraproposta, até 3 ofertas"]
    n18 --> n19{"Fechou acordo?"}
    n19 -->|Sim| n25
    n19 -->|Não · 3 ofertas esgotadas| n20{"Operação aceita o valor do PAI?"}
    n20 -->|Sim| n25
    n20 -->|Não| n21["Renegociar por WhatsApp · botão só liberado pelo gestor, print como evidência"]
    n21 --> n22{"Fechou acordo na renegociação?"}
    n22 -->|Sim| n25
    n22 -->|Não| n23["Fica fora da campanha"]
    n25 --> n26["Chamado aberto na loja"]
    n26 --> n35["Liga o chamado à localidade do cronograma · 1º pelo endereço, 2º pelo nome da loja"]
    n35 --> n27["Operação escolhe o técnico da reserva"]
    n27 --> n28(["🔔 Notifica o técnico: chamado oferecido ao PAI"])
    n28 --> n29{"PAI confirma?"}
    n29 -->|Sim| n30["Técnico atribuído · valor vai junto"]
    n30 --> n31["Estou indo · no valor do chamado, KM de ida e volta calculado no app"]
    n29 -->|Não| n32{"Ainda tem técnico na reserva?"}
    n32 -->|Sim · próximo da reserva| n27
    n32 -->|Não · esgotou| n33["Repescagem"]
    n33 --> n34["Técnicos que não fecharam acordo por valores"]
    class n28 notifTec;
    classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;
    class n3,n4,n5,n7,n8,n9,n11,n18,n25,n27,n33,n35 amb_faiston_one;
    class n16,n30,n31 amb_app_tecnico;
    class n26 amb_tiflux;
    class n13,n21 amb_whatsapp;
    class n6 amb_planilha;
"""

# Como o chamado aberto no Tiflux encontra a localidade do cronograma dentro do Faiston One:
# primeiro pelo endereço; se não achar, pelo nome da loja. Detalha a etapa "Liga o chamado
# à localidade do cronograma" do v4. O que fazer quando nenhum dos dois casa ainda não foi
# definido (etapa sem ambiente, "Regra a definir").
PROJETOS_VINCULO_CHAMADO = """flowchart TD
    n1["Chamado aberto na loja"] --> n2["Faiston One recebe o chamado · endereço e nome da loja"]
    n2 --> n3["Busca a localidade do cronograma pelo endereço do chamado"]
    n3 --> n4{"Achou a localidade pelo endereço?"}
    n4 -->|Sim| n7["Chamado ligado à localidade · usa a reserva daquela loja"]
    n4 -->|Não| n5["Busca a localidade pelo nome da loja"]
    n5 --> n6{"Achou a localidade pelo nome da loja?"}
    n6 -->|Sim| n7
    n6 -->|Não| n8["Regra a definir · chamado sem localidade no cronograma, ocorrência para a operação"]
    n7 --> n9["Operação escolhe o técnico da reserva"]
    class n1 amb_tiflux;
    class n2,n3,n5,n7,n9 amb_faiston_one;
"""

SEED_DIAGRAMS = [
    dict(
        fluxo="C", kind="ideal", ordem=0,
        titulo="Fluxo C — como deveria funcionar",
        descricao="Caminho ideal do despacho NEXO, do Criar OS ate a Atividade "
                  "Concluida, com os dois pontos de decisao (escalonamento N2 e "
                  "aprovacao da RAT).",
        mermaid=FLOW_C_IDEAL,
    ),
    dict(
        fluxo="C", kind="atual", ordem=0,
        titulo="Fluxo C — como esta funcionando hoje",
        descricao="Comportamento observado nos testes: a busca de tecnico as vezes "
                  "exige 'Reenviar busca' manual, e quem encerra o estagio 07 e o "
                  "OPERADOR (clicando em 'Acompanhamento Concluido'), nao o tecnico. "
                  "Edite este diagrama conforme forem aparecendo mais situacoes reais.",
        mermaid=FLOW_C_ATUAL,
    ),
    dict(
        fluxo="financeiro", kind="ideal", ordem=0,
        titulo="Valores do serviço — os 3 cenários",
        descricao="Toda sigla sai do Tiflux na abertura do chamado. O valor contratual de cada "
                  "sigla fica no cadastro do técnico (N1, M1 e S1); em projetos (D1) o valor "
                  "vem de uma campanha; no CLT os valores já são conhecidos. Visão geral — o "
                  "detalhe de cada cenário está nos diagramas seguintes.",
        mermaid=FINANCEIRO_VISAO_GERAL,
    ),
    dict(
        fluxo="financeiro", kind="ideal", ordem=1,
        titulo="Cenário 1 — Contratual (N1, M1 e S1)",
        descricao="Valor previsto em contrato, atrelado ao cadastro do técnico. O técnico pode "
                  "recusar; despesas extras são aprovadas na hora do próprio chamado.",
        mermaid=FINANCEIRO_CONTRATUAL,
    ),
    dict(
        fluxo="financeiro", kind="ideal", ordem=2,
        titulo="Cenário 2 — Projetos (D1)",
        descricao="Valor por campanha: a operação envia aos técnicos pais, e os chamados caem "
                  "para quem aceitou e para os filhos deles, sem nunca mostrar o valor ao filho.",
        mermaid=FINANCEIRO_PROJETOS,
    ),
    dict(
        fluxo="financeiro", kind="ideal", ordem=3,
        titulo="Cenário 3 — Atendimento CLT",
        descricao="A sigla CLT é criada no Tiflux na abertura do chamado; os valores já são "
                  "conhecidos e não há negociação no acionamento.",
        mermaid=FINANCEIRO_CLT,
    ),
    dict(
        fluxo="financeiro", kind="ideal", ordem=4,
        titulo="Cenário 4 — Logística (L1)",
        descricao="L1 é o chamado só de valor logístico. No atendimento, as despesas adicionais "
                  "ganham uma opção nova de Sim ou Não: Sim soma R$ 70,00; Não, nada é somado, e "
                  "segue o financeiro normal. Na reversa logística, o ticket filho do Gestão de "
                  "Ativos segue o fluxo normal e, numa tela nova de Financeiro para Logística, abre "
                  "o chamado L1, atrelado ao ticket filho e a um técnico (de preferência o do "
                  "filho). O L1 passa pela aprovação da operação e do técnico e entra no "
                  "financeiro do técnico.",
        mermaid=FINANCEIRO_LOGISTICA_L1,
    ),
    dict(
        fluxo="projetos", kind="ideal", ordem=0, por_titulo=True,
        titulo="Fluxo Campanha Projetos Novos v3",
        descricao="Fluxo completo da campanha de projetos novos: o cronograma padrão de "
                  "localidades é cruzado com a base técnica do Faiston One, o PAI recebe o "
                  "interesse pelo WhatsApp (só sim ou não) e informa técnicos e valores no app. "
                  "Valor até o médio da faixa é aceito na hora; acima vai pra fila de exceções. "
                  "Cada loja guarda uma reserva de 3 a 5 técnicos por nota, e no chamado a "
                  "operação escolhe da reserva até o PAI confirmar (esgotou: repescagem).",
        mermaid=PROJETOS_CAMPANHA,
    ),
    dict(
        fluxo="projetos", kind="ideal", ordem=0, por_titulo=True,
        titulo="Fluxo Campanha Projetos Novos v4",
        descricao="Revisão do v3 na reunião de 19/11/2026. O projeto nasce com a modalidade "
                  "(valor fechado, sem KM, ou valor do chamado, com KM e despesas calculados "
                  "pelo sistema). O cruzamento usa raio padrão de 50 km por localidade e skill; "
                  "sem técnico, a repescagem amplia raio e filtro sozinha até o limite (o que "
                  "fazer depois ainda é regra a definir). Acima do médio da faixa, a operação "
                  "faz até 3 contrapropostas, pode aceitar o valor do PAI ou renegociar por "
                  "WhatsApp (botão liberado pelo gestor, print como evidência). No Estou indo, o "
                  "app calcula o KM de ida e volta.",
        mermaid=PROJETOS_CAMPANHA_V4,
    ),
    dict(
        fluxo="projetos", kind="ideal", ordem=1, por_titulo=True,
        titulo="v4 · Vínculo do chamado Tiflux com a localidade do cronograma",
        descricao="Detalhe da etapa do v4 em que o chamado aberto no Tiflux é ligado a uma "
                  "localidade do cronograma dentro do Faiston One. A busca é pelo endereço do "
                  "chamado; se não achar, pelo nome da loja. Ligado à localidade, o chamado usa "
                  "a reserva de técnicos daquela loja. Se nenhum dos dois casar, o que fazer "
                  "ainda é regra a definir.",
        mermaid=PROJETOS_VINCULO_CHAMADO,
    ),
]


def seed_diagrams(db):
    """Cria os diagramas iniciais de fluxo. Idempotente, e nunca sobrescreve o que o
    time editou, nem os diagramas extras que criaram, nem recria o que o time excluiu
    (ver DiagramaSeedRemovido):
    - fluxos do Dispatcher (A/B/C): só insere se ainda não houver NENHUM diagrama
      daquele fluxo+tipo (o time é dono do desenho do fluxo);
    - módulos (Financeiro...): insere se ainda não houver um diagrama com aquele
      TÍTULO no módulo (vale também pra entrada com `por_titulo=True`, como o
      fluxo da campanha em Projetos, que convive com os desenhos que o time fez). O desenho semeado é conteúdo novo e não pode deixar de
      aparecer só porque alguém já rabiscou outro diagrama na aba. Se ele já existe e o
      time ainda não o editou (`seeded`), é atualizado pra versão atual do seed."""
    from .models import DiagramaSeedRemovido, FlowDiagram
    from .modulos import e_modulo

    # o que o time excluiu de propósito não volta a cada subida do app
    removidos = {(r.fluxo, r.titulo) for r in db.query(DiagramaSeedRemovido).all()}

    added = 0
    atualizados = 0
    for d in SEED_DIAGRAMS:
        d = dict(d)
        por_titulo = d.pop("por_titulo", False) or e_modulo(d["fluxo"])
        if (d["fluxo"], d["titulo"]) in removidos:
            continue
        q = db.query(FlowDiagram).filter(FlowDiagram.fluxo == d["fluxo"])
        if por_titulo:
            q = q.filter(FlowDiagram.titulo == d["titulo"])
        else:
            q = q.filter(FlowDiagram.kind == d["kind"])
        existente = q.first()
        if existente:
            # modelo inicial que o time ainda não mexeu (seeded=True) acompanha a versão nova
            # do seed; qualquer edição pela tela zera o `seeded` e a partir daí é do time
            if (por_titulo and existente.seeded
                    and (existente.mermaid != d["mermaid"] or existente.descricao != d["descricao"])):
                existente.mermaid, existente.descricao = d["mermaid"], d["descricao"]
                atualizados += 1
            continue
        db.add(FlowDiagram(seeded=True, **d))
        added += 1
    if added or atualizados:
        db.commit()
    return added


def backfill_tecnico_tokens(db):
    """Dá um token de formulário aos técnicos cadastrados antes de o formulário
    existir. Idempotente: só preenche quem está sem token."""
    from .models import Tecnico, novo_token_tecnico

    sem_token = db.query(Tecnico).filter(Tecnico.token.is_(None)).all()
    for tecnico in sem_token:
        tecnico.token = novo_token_tecnico()
    if sem_token:
        db.commit()
    return len(sem_token)


def migrate_observations(db):
    """Migração única: casos antigos guardavam UMA observação sem autor no campo
    TestCase.observacao. Agora cada nota vira uma linha em Observation, com autor
    (usa testado_por, se houver). Roda a cada subida mas é idempotente — só cria
    a nota histórica se o caso ainda não tiver nenhuma Observation e o campo
    antigo tiver texto.
    """
    from .models import TestCase, Observation

    cases = (
        db.query(TestCase)
        .filter(TestCase.observacao.isnot(None), TestCase.observacao != "")
        .all()
    )
    migrated = 0
    for case in cases:
        ja_tem = db.query(Observation).filter(Observation.test_case_id == case.id).first()
        if ja_tem:
            continue
        db.add(
            Observation(
                test_case_id=case.id,
                autor=case.testado_por,
                texto=case.observacao,
            )
        )
        migrated += 1
    if migrated:
        db.commit()
    return migrated


# ---------------------------------------------------------------------------
# SITUAÇÕES — cenários contados passo a passo por estágios do chamado, dentro
# do Fluxo C, ao lado dos Grupos A/B/C/D (não os substitui). Cada situação usa
# a régua padrão dos 12 estágios do fluxo como ponto de partida, mas pode
# inserir estágios próprios quando o cenário desvia do caminho normal (ex.:
# "vai para Ocorrência" no meio do caminho) — o time pode editar tudo na tela.
# ---------------------------------------------------------------------------
def _sit_estagio(nome, frente, resultado_esperado, passos="", status=None):
    return dict(nome=nome, frente=frente, resultado_esperado=resultado_esperado,
                passos=passos, status=status or "Não testado")


SITUACOES_SEED = [
    dict(
        code="SIT-01",
        fluxo="C",
        titulo="Chamado agendado — técnico aceita, sem ocorrência",
        descricao=(
            "Cenário de referência (sem desvio): um chamado é criado com data agendada, um "
            "técnico aceita a busca dentro do prazo, confirma presença e o atendimento é "
            "concluído do início ao fim sem nenhuma ocorrência no meio do caminho."
        ),
        origem="Cenários de evolução da semana (29/07)",
        estagios=[
            _sit_estagio("01 · Criar OS", "Operador (web)",
                "Chamado é criado com data e hora agendadas e aparece no painel do operador no estado inicial correto."),
            _sit_estagio("02 · Buscando Técnico", "Transversal",
                "Sistema dispara a busca de técnico; o chamado fica disponível para aceite (app e link do WhatsApp) "
                "dentro do tempo de espera por aceite configurado, sem esgotar o prazo."),
            _sit_estagio("03 · Téc. Aceitou", "App do técnico",
                "Um técnico aceita a busca antes do prazo se esgotar; o chamado sai da lista de disponíveis e "
                "nenhuma ocorrência é gerada."),
            _sit_estagio("04 · Agendado", "App do técnico",
                'Chamado passa para "Agendado"; "Iniciar Deslocamento" fica bloqueado até a data marcada. O lembrete '
                "de confirmação (~24h antes) e o pedido de confirmação de execução (~2h antes) chegam normalmente, e "
                'o técnico confirma presença dentro do "Prazo final de confirmação de presença" — sem gerar ocorrência.'),
            _sit_estagio("05 · Téc. em Deslocamento", "App do técnico",
                'No dia agendado, com a presença já confirmada, "Iniciar Deslocamento" é liberado; o painel do '
                'operador passa a mostrar "Em Rota".'),
            _sit_estagio("06 · Aguardando Liberação", "App do técnico",
                'Técnico chega ao local, registra "Acesso Liberado" e toca "Iniciar Atendimento"; o horário de início '
                "registrado passa a refletir este momento (liberação de acesso), não o do aceite."),
            _sit_estagio("07 · Téc. em Atendimento", "App do técnico",
                'Atendimento decorre normalmente; o cronômetro mede o tempo real e o painel mostra "Em Execução" com '
                "os horários de chegada/início."),
            _sit_estagio("08 · Acompanhamento N2", "Operador (web)",
                "Não aplicável neste cenário — o atendimento é concluído sem necessidade de escalonamento ao "
                "suporte N2.", status="N/A"),
            _sit_estagio("09 · Aguardando RAT", "Operador (web)",
                'Operador clica "Acompanhamento Concluído"; o sistema solicita a RAT ao técnico, que abre e envia '
                "normalmente."),
            _sit_estagio("10 · Em Revisão", "Operador (web)",
                "Técnico envia a RAT; operador revisa fotos e assinatura e aprova sem apontar nenhuma correção."),
            _sit_estagio("11 · Atividade Concluída", "Operador (web)",
                'Painel mostra "Concluído"; o técnico é liberado e o app também mostra o chamado como concluído.'),
            _sit_estagio("12 · Notificações (transversal)", "Transversal",
                "Cada marco do fluxo (aceite, confirmação de presença, deslocamento, liberação, conclusão) dispara "
                "notificação por push/WhatsApp corretamente — nenhum alerta de ocorrência é disparado neste cenário."),
        ],
    ),
    dict(
        code="SIT-02",
        fluxo="C",
        titulo="Chamado imediato com reagendamento, ocorrência no meio",
        descricao=(
            "Um chamado criado para atendimento imediato (sem data marcada) precisa ser "
            "reagendado depois do aceite — e, na nova data, o técnico não confirma presença a "
            "tempo, gerando uma ocorrência antes de o atendimento ser retomado por outro técnico."
        ),
        origem="Cenários de evolução da semana (29/07)",
        estagios=[
            _sit_estagio("01 · Criar OS", "Operador (web)",
                "Chamado é criado sem data marcada (atendimento imediato) e aparece no painel do operador."),
            _sit_estagio("02 · Buscando Técnico", "Transversal",
                "Busca é disparada imediatamente; um técnico aceita dentro do tempo de espera por aceite configurado."),
            _sit_estagio("03 · Téc. Aceitou", "App do técnico",
                "Técnico aceita o chamado, mas identifica que não pode atender agora e solicita o reagendamento "
                "pelo app."),
            _sit_estagio("04 · Agendado (reagendamento)", "Operador (web)",
                "Operador reagenda o chamado para uma nova data; a partir daqui, o chamado passa a exigir "
                'confirmação de presença dentro do "Prazo final de confirmação de presença" para essa nova data.'),
            _sit_estagio("Ocorrência por não confirmar presença", "Transversal",
                'O técnico não confirma a presença para a nova data dentro do prazo configurado; o chamado vai para '
                '"Ocorrência" (motivo: não confirmação — distinto de "sem aceite"), some da agenda do técnico e fica '
                "bloqueado para aceite/visualização (app e link do WhatsApp)."),
            _sit_estagio("Ocorrência — retomada pela operação", "Operador (web)",
                'Operador usa "Re-disparar busca"; o chamado volta a ficar ofertável e um novo técnico pode '
                "aceitá-lo normalmente."),
            _sit_estagio("05 · Téc. em Deslocamento", "App do técnico",
                'Um novo técnico aceita a nova busca, confirma presença e inicia o deslocamento; painel mostra '
                '"Em Rota".'),
            _sit_estagio("06 · Aguardando Liberação", "App do técnico",
                'Técnico chega, registra "Acesso Liberado" e inicia o atendimento.'),
            _sit_estagio("07 · Téc. em Atendimento", "App do técnico",
                "Atendimento decorre normalmente até a conclusão."),
            _sit_estagio("08 · Acompanhamento N2", "Operador (web)",
                "Não aplicável neste cenário — não há escalonamento ao N2.", status="N/A"),
            _sit_estagio("09 · Aguardando RAT", "Operador (web)",
                'Operador clica "Acompanhamento Concluído"; RAT é solicitada e enviada normalmente.'),
            _sit_estagio("10 · Em Revisão", "Operador (web)",
                "Operador aprova a RAT sem pendências."),
            _sit_estagio("11 · Atividade Concluída", "Operador (web)",
                "Chamado é concluído; técnico é liberado."),
            _sit_estagio("12 · Notificações (transversal)", "Transversal",
                "O histórico no Tiflux registra o reagendamento e a ocorrência corretamente, com os comentários "
                "automáticos de cada marco (incluindo o motivo da ocorrência)."),
        ],
    ),
    dict(
        code="SIT-03",
        fluxo="C",
        titulo="Chamado sem aceite (ocorrência por falta de aceite)",
        descricao=(
            "Nenhum técnico aceita a busca dentro do tempo de espera configurado; o chamado deve "
            'ir automaticamente para "Ocorrência" por falta de aceite — cenário curto, encerra '
            "antes de chegar ao deslocamento."
        ),
        origem="Cenários de evolução da semana (29/07)",
        estagios=[
            _sit_estagio("01 · Criar OS", "Operador (web)",
                "Chamado é criado e aparece no painel do operador, pronto para a busca de técnico."),
            _sit_estagio("02 · Buscando Técnico — busca disparada", "Transversal",
                "Sistema dispara a busca; o tempo de espera por aceite está configurado e conhecido (ex.: 10 min)."),
            _sit_estagio("Prazo de aceite esgota sem ninguém aceitar", "Transversal",
                "Nenhum técnico aceita a busca (app nem link do WhatsApp) durante todo o tempo configurado."),
            _sit_estagio("Chamado vai para Ocorrência (sem aceite)", "Transversal",
                'Esgotado o tempo, o chamado muda automaticamente para "Ocorrência"; some da lista de disponíveis '
                "do técnico e fica bloqueado em visualização, detalhe e aceite."),
            _sit_estagio("Ocorrência — chamado bloqueado", "App do técnico",
                "Tentativas de abrir o chamado pelo app ou pelo link do WhatsApp são bloqueadas enquanto ele "
                "estiver em Ocorrência."),
            _sit_estagio("Re-disparar busca", "Operador (web)",
                'Operador usa "Re-disparar busca"; o chamado volta a ficar ofertável a técnicos, saindo do estado '
                "de Ocorrência."),
        ],
    ),
    dict(
        code="SIT-04",
        fluxo="C",
        titulo="Chamado com ocorrência por não confirmar presença",
        descricao=(
            'Um técnico aceita um chamado agendado, mas não confirma a presença antes do "Prazo '
            'final de confirmação de presença"; o chamado deve ir para "Ocorrência" por um motivo '
            'distinto do "sem aceite".'
        ),
        origem="Cenários de evolução da semana (29/07)",
        estagios=[
            _sit_estagio("01 · Criar OS", "Operador (web)",
                "Chamado é criado com data agendada e aparece no painel."),
            _sit_estagio("02 · Buscando Técnico", "Transversal",
                "Busca é disparada normalmente."),
            _sit_estagio("03 · Téc. Aceitou", "App do técnico",
                "Um técnico aceita o chamado agendado dentro do tempo de espera por aceite."),
            _sit_estagio("04 · Agendado — aguardando confirmação de presença", "App do técnico",
                "O lembrete de confirmação (~24h antes) e o pedido de confirmação de execução (~2h antes) chegam "
                'normalmente; o "Prazo final de confirmação de presença" está configurado e conhecido.'),
            _sit_estagio("Técnico não confirma presença", "App do técnico",
                "O técnico ignora os lembretes e não confirma presença dentro do prazo final configurado."),
            _sit_estagio("Chamado vai para Ocorrência (não confirmar)", "Transversal",
                'Esgotado o prazo, o chamado vai para "Ocorrência" por um motivo distinto do "sem aceite" (o '
                "técnico havia aceitado, mas não confirmou); some da agenda do técnico e fica bloqueado para aceite."),
            _sit_estagio("Re-disparar busca", "Operador (web)",
                'Operador usa "Re-disparar busca"; o chamado volta a ficar ofertável a outro técnico, seguindo o '
                'mesmo tratamento de ocorrência do cenário "sem aceite".'),
        ],
    ),
]


def seed_situacoes(db):
    """Cria as situações iniciais na primeira subida. Idempotente por código:
    só insere quando o code está totalmente ausente da tabela — nunca sobrescreve
    o que o time editou ou apagou (soft delete mantém o code presente, então
    uma situação excluída não ressuscita num redeploy)."""
    from .models import Situacao, SituacaoEstagio

    added = 0
    for s in SITUACOES_SEED:
        if db.query(Situacao).filter(Situacao.code == s["code"]).first():
            continue
        sit = Situacao(
            code=s["code"], fluxo=s.get("fluxo", "C"), titulo=s["titulo"],
            descricao=s["descricao"], origem=s.get("origem"),
        )
        db.add(sit)
        db.flush()
        for i, e in enumerate(s["estagios"], start=1):
            db.add(SituacaoEstagio(
                situacao_id=sit.id,
                ordem=i,
                nome=e["nome"],
                frente=e.get("frente", "Transversal"),
                passos=e.get("passos", ""),
                resultado_esperado=e["resultado_esperado"],
                status=e.get("status", "Não testado"),
            ))
        added += 1
    if added:
        db.commit()
    return added


# ---------------------------------------------------------------------------
# Plano de Testes – Operação Logística (14/08 a 04/09/2026)
# Fonte: cronograma passado pelo time em 14/08/2026. 3 semanas de validação da
# ferramenta junto ao time operacional logístico, com acompanhamento paralelo
# em Excel e desmame gradual da planilha na semana final.
# ---------------------------------------------------------------------------

_DUPLAS_S1 = (
    "- Ezequiel (ferramenta) / Diego (planilha)\n"
    "- Alice (ferramenta) / Kauan (planilha)\n"
    "- Ronald (ferramenta) / Lucas (planilha)\n"
    "- Raquel (ferramenta) / Grazi (planilha)"
)
_DUPLAS_S2 = (
    "- Diego (ferramenta) / Ezequiel (planilha)\n"
    "- Kauan (ferramenta) / Alice (planilha)\n"
    "- Lucas (ferramenta) / Ronald (planilha)\n"
    "- Grazi (ferramenta) / Raquel (planilha)"
)
_RELATORIO_DIARIO_DESC = (
    "Cada dupla entrega ao final do dia:\n"
    "- Erros identificados\n"
    "- Bugs encontrados\n"
    "- Sugestões de melhoria\n"
    "- Dificuldades encontradas durante a utilização\n"
    "- Chamados tratados\n"
    "- Divergências entre ferramenta e base operacional\n"
    "- Pontos que necessitam de acompanhamento"
)

AGENDA_OPERACAO_LOGISTICA = [
    dict(
        titulo="Kickoff — Input de todas as bases na ferramenta",
        data="2026-08-14",
        tipo="marco",
        descricao="Input de todas as bases operacionais na ferramenta, garantindo que "
                   "todas as informações necessárias estejam disponíveis para o início "
                   "dos testes. Marca o início do Plano de Testes – Operação Logística "
                   "(14/08 a 04/09/2026, 3 semanas).",
    ),
    dict(
        titulo="Início Semana 1 — Teste ao vivo do fluxo completo (mesa NTT)",
        data="2026-08-17",
        tipo="marco",
        descricao="Teste ao vivo com o fluxo completo da operação logística, acompanhando "
                   "o processo de ponta a ponta em cenário real. Mesa para teste: NTT "
                   "(provisória). Objetivo: validar o funcionamento da ferramenta dentro "
                   "da rotina operacional, identificando erros, bugs, dificuldades, "
                   "divergências e oportunidades de melhoria.\n\n"
                   "Duplas — um integrante testa na ferramenta, o outro alimenta a base em "
                   "Excel em paralelo:\n" + _DUPLAS_S1,
    ),
    *[
        dict(
            titulo="Entrega do relatório diário — Semana 1",
            data=d,
            hora_inicio="17:30",
            tipo="relatorio",
            descricao=_RELATORIO_DIARIO_DESC,
        )
        for d in ["2026-08-17", "2026-08-18", "2026-08-19", "2026-08-20", "2026-08-21"]
    ],
    dict(
        titulo="Revisão do processo + feedback dos pontos focais (fechamento Semana 1)",
        data="2026-08-21",
        tipo="revisao",
        descricao="Revisão do processo junto às operações, em paralelo aos testes: avaliar "
                   "se os erros e dificuldades identificados são da ferramenta ou do "
                   "próprio processo operacional. Coletar feedback dos pontos focais das "
                   "operações sobre o funcionamento do processo e definir os ajustes "
                   "necessários antes de avançar para a Semana 2.",
    ),
    dict(
        titulo="Início Semana 2 — Inversão das duplas",
        data="2026-08-24",
        tipo="marco",
        descricao="Inversão das responsabilidades dentro das duplas: quem testou a "
                   "ferramenta na Semana 1 passa a alimentar a base operacional, e "
                   "vice-versa — garantindo que todos participem ativamente e tenham "
                   "experiência prática na ferramenta.\n\n" + _DUPLAS_S2,
    ),
    *[
        dict(
            titulo="Entrega do relatório diário — Semana 2",
            data=d,
            hora_inicio="17:30",
            tipo="relatorio",
            descricao=_RELATORIO_DIARIO_DESC,
        )
        for d in ["2026-08-24", "2026-08-25", "2026-08-26", "2026-08-27", "2026-08-28"]
    ],
    dict(
        titulo="Checkpoint — erros operacionais x erros de ferramenta",
        data="2026-08-26",
        tipo="checkpoint",
        descricao="Verificação dos erros operacionais, principalmente relacionados à "
                   "abertura dos chamados, com o objetivo de diferenciar possíveis falhas "
                   "da ferramenta de erros relacionados à execução do processo.",
    ),
    dict(
        titulo="Início Semana 3 — Testes finais + Plano de Desmame da Planilha",
        data="2026-08-31",
        tipo="marco",
        descricao="Testes finais com a operação logística, considerando os ajustes, erros "
                   "e melhorias levantados nas semanas anteriores. Foco em validar a "
                   "estabilidade da ferramenta e avaliar se está preparada para substituir "
                   "o processo hoje feito pela planilha.\n\n"
                   "Início também do Plano de Desmame da Planilha — os 9 passos estão no "
                   "quadro de tarefas (Todo), coluna 'A Fazer'.",
    ),
    dict(
        titulo="Encerramento — Resultado esperado do Plano de Testes",
        data="2026-09-04",
        tipo="marco",
        descricao="Ao final das 3 semanas, definir:\n"
                   "- Se a ferramenta está apta para utilização definitiva\n"
                   "- Quais erros ou melhorias ainda precisam ser tratados\n"
                   "- Se existem riscos operacionais para a retirada da planilha\n"
                   "- Quais processos ainda precisam de ajustes\n"
                   "- Se a operação está preparada para trabalhar exclusivamente na nova "
                   "ferramenta\n"
                   "- Se o fluxo completo da operação logística está funcionando "
                   "corretamente de ponta a ponta\n\n"
                   "Objetivo final: concluir os testes com segurança, validar o "
                   "funcionamento da ferramenta em ambiente operacional e realizar a "
                   "transição da planilha para a ferramenta de forma controlada, reduzindo "
                   "riscos e garantindo a continuidade da operação.",
    ),
]

TODO_DESMAME_PLANILHA = [
    "Reduzir gradualmente a utilização da planilha",
    "Priorizar o registro das atividades diretamente na ferramenta",
    "Comparar os dados registrados na ferramenta com a base de controle",
    "Monitorar possíveis divergências ou perda de informações",
    "Validar se os principais fluxos operacionais estão funcionando corretamente",
    "Consolidar os erros e pendências identificados",
    "Definir os responsáveis pelas correções necessárias",
    "Validar junto à operação se a ferramenta está apta para utilização definitiva",
    "Definir o momento adequado para encerramento da utilização da planilha",
]


def seed_agenda_operacao_logistica(db):
    """Cronograma do Plano de Testes – Operação Logística (14/08 a 04/09/2026) na
    Agenda do time Faiston. Idempotente por (titulo, data): só insere o que ainda
    não existe, então não duplica em redeploys nem apaga o que o time editou."""
    from .models import AgendaEvento

    added = 0
    for ev in AGENDA_OPERACAO_LOGISTICA:
        exists = (
            db.query(AgendaEvento)
            .filter(AgendaEvento.titulo == ev["titulo"], AgendaEvento.data == ev["data"])
            .first()
        )
        if exists:
            continue
        db.add(AgendaEvento(
            titulo=ev["titulo"],
            descricao=ev.get("descricao", ""),
            data=ev["data"],
            hora_inicio=ev.get("hora_inicio"),
            hora_fim=ev.get("hora_fim"),
            tipo=ev.get("tipo", "compromisso"),
            autor="Plano de Testes",
        ))
        added += 1
    if added:
        db.commit()
    return added


def seed_todo_desmame_planilha(db):
    """Os 9 passos do Plano de Desmame da Planilha (Semana 3) como cartões no
    quadro de tarefas, coluna 'A Fazer'. Idempotente por título."""
    from sqlalchemy import func as sa_func
    from .models import TodoTarefa

    added = 0
    max_pos = db.query(sa_func.max(TodoTarefa.posicao)).filter(TodoTarefa.status == "a_fazer").scalar() or 0
    for i, passo in enumerate(TODO_DESMAME_PLANILHA, start=1):
        titulo = f"Desmame {i}/9 — {passo}"
        if db.query(TodoTarefa).filter(TodoTarefa.titulo == titulo).first():
            continue
        max_pos += 1
        db.add(TodoTarefa(
            titulo=titulo,
            descricao="Plano de Desmame da Planilha — Semana 3 (31/08 a 04/09/2026) do "
                      "Plano de Testes – Operação Logística.",
            status="a_fazer",
            posicao=max_pos,
            autor="Plano de Testes",
        ))
        added += 1
    if added:
        db.commit()
    return added


# ---------------------------------------------------------------------------
# Gestão de Ativos — ajustes da v2
# ---------------------------------------------------------------------------
# Levantamento feito pela Faiston sobre o módulo de Gestão de Ativos que já está
# no ar: cada item traz "como está hoje" (atual) e "como deve ser" (esperado),
# classificado como Bug (está quebrado) ou Melhoria (funciona, mas precisa
# evoluir). As próximas levas entram como versao="v3" etc. — pela tela ou aqui.
AJUSTES_GESTAO_ATIVOS_V2 = [
    {
        "numero": 1,
        "titulo": "Entrada Manual não atribui Cliente e Valor",
        "tipo": "Bug",
        "area": "Entrada",
        "prioridade": "Alta",
        "atual": "Ao criar uma entrada manual (manual entry) de ativo, os campos Cliente e Valor "
                 "não são preenchidos/associados ao registro.",
        "esperado": "A entrada manual deve gravar corretamente Cliente e Valor no momento do "
                    "cadastro, igual acontece nos outros fluxos de entrada.",
    },
    {
        "numero": 2,
        "titulo": "Cotação por Email — múltiplas modalidades no mesmo envio",
        "tipo": "Melhoria",
        "area": "Cotação",
        "prioridade": "Média",
        "atual": "O fluxo de cotação por email não suporta pedir duas modalidades (Convencional + "
                 "Emergencial) pra mesma transportadora num único email.",
        "esperado": "Permitir que, num mesmo envio de cotação, sejam solicitados os dois tipos de "
                    "frete (Convencional e Emergencial), com as duas respostas capturadas/associadas "
                    "corretamente ao chamado.",
    },
    {
        "numero": 3,
        "titulo": "Tracking — responsável, sinalização de tratamento e alerta de prazo",
        "tipo": "Melhoria",
        "area": "Tracking",
        "prioridade": "Alta",
        "atual": "• Não existe controle de responsável (owner) pelo chamado — o sistema só identifica "
                 "se houve alguma atualização no dia, sem exigir isso nem indicar quem está tratando.\n"
                 "• Não há sinalização visual (flag/status) mostrando se o chamado já foi tratado ou "
                 "ainda está pendente.\n"
                 "• Não existe alerta (notification/alert) quando o chamado está se aproximando da "
                 "data de entrega.",
        "esperado": "• Campo de responsável por chamado, com atualização diária obrigatória.\n"
                    "• Indicador visual claro (badge ou cor) mostrando se o chamado foi tratado hoje "
                    "ou está pendente.\n"
                    "• Alerta automático quando a data de entrega estiver próxima (definir prazo de "
                    "antecedência — ex.: 1 ou 2 dias antes).",
    },
    {
        "numero": 4,
        "titulo": "Técnico Retira — falta opção de seguir com GRM",
        "tipo": "Bug",
        "area": "Expedição",
        "prioridade": "Alta",
        "atual": "Ao abrir um ticket com a opção de entrega \"Técnico Retira\", o sistema pula direto "
                 "pra emissão de Nota Fiscal, sem oferecer a opção de seguir com GRM.",
        "esperado": "Ao selecionar \"Técnico Retira\", o sistema deve oferecer as duas opções de saída "
                    "— GRM ou Nota Fiscal.",
    },
    {
        "numero": 5,
        "titulo": "Localização detalhada dentro do estoque",
        "tipo": "Melhoria",
        "area": "Estoque",
        "prioridade": "Média",
        "atual": "O item fica vinculado apenas ao estoque (warehouse) como um todo, sem sublocalização.",
        "esperado": "Criar um nível de localização dentro do estoque (pallet 1, pallet 2, armário 1, "
                    "armário 2, etc.), pra saber onde exatamente o item está fisicamente, não só em "
                    "qual estoque.",
    },
    {
        "numero": 6,
        "titulo": "Status/histórico de condição do equipamento (GOOD/BAD)",
        "tipo": "Melhoria",
        "area": "Reversa",
        "prioridade": "Média",
        "atual": "Não existe controle histórico da condição de saída/retorno do equipamento — alguns "
                 "equipamentos costumam sair GOOD e voltar como reversa BAD, mas isso não é rastreado.",
        "esperado": "Registrar o status de condição (GOOD/BAD) a cada movimentação/reversa do "
                    "equipamento, permitindo ver o histórico e identificar equipamentos com tendência "
                    "recorrente de retorno BAD.",
    },
    {
        "numero": 7,
        "titulo": "Travar valor do equipamento até vínculo com cotação",
        "tipo": "Melhoria",
        "area": "Entrada",
        "prioridade": "Média",
        "atual": "Não há trava (lock) do valor lançado na entrada do equipamento.",
        "esperado": "Travar o valor informado na entrada até que o serial seja vinculado a uma cotação; "
                    "nesse momento, o sistema deve preencher automaticamente esse valor na cotação "
                    "(auto-fill), evitando divergência manual.",
    },
]


def seed_ativos_ajustes(db):
    """Os ajustes levantados pra v2 da Gestão de Ativos. Idempotente por
    (versao, titulo): só insere o que ainda não existe, então redeploy não
    duplica nem sobrescreve o que o time editou/moveu de status na tela."""
    from .models import AtivoAjuste

    added = 0
    for item in AJUSTES_GESTAO_ATIVOS_V2:
        exists = (
            db.query(AtivoAjuste)
            .filter(AtivoAjuste.modulo == "ativos", AtivoAjuste.versao == "v2",
                    AtivoAjuste.titulo == item["titulo"])
            .first()
        )
        if exists:
            continue
        db.add(AtivoAjuste(
            modulo="ativos",
            versao="v2",
            numero=item["numero"],
            titulo=item["titulo"],
            tipo=item["tipo"],
            area=item.get("area"),
            prioridade=item.get("prioridade", "Média"),
            atual=item["atual"],
            esperado=item["esperado"],
            observacao="",
            status="levantado",
            autor="Levantamento Faiston",
        ))
        added += 1
    if added:
        db.commit()
    return added


# Pendências que a LPD mandou (Dispatcher e Projeto). São 15 itens na v1 dos
# módulos de pendências, um por entrega que a lista nomeia. Nada aqui vai além do
# que a LPD escreveu: onde ela só deu o nome da entrega (SLA, Financeiro,
# Projetos), o "como está hoje" diz que o escopo não foi detalhado — o
# detalhamento entra pela tela, quando a LPD passar.
_ESCOPO_NAO_DETALHADO = "A LPD listou a entrega, mas o escopo ainda não foi detalhado."
_A_DETALHAR = "Entrega conforme o escopo que a LPD ainda vai detalhar."

PENDENCIAS_LPD = [
    # --- Dispatcher: Geral (engloba todos os fluxos) -> plataforma ---
    {
        "modulo": "plataforma", "titulo": "Cálculo do SLA dentro do sistema",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Alta",
        "atual": "O cálculo do SLA é uma pendência do Dispatcher que engloba todos os fluxos. "
                 + _ESCOPO_NAO_DETALHADO,
        "esperado": "O SLA calculado dentro do sistema. " + _A_DETALHAR,
    },
    {
        "modulo": "plataforma", "titulo": "Detalhamento de perfis e permissões do Dispatcher",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Alta",
        "atual": "Pendência do Dispatcher que engloba todos os fluxos: os perfis e as permissões "
                 "ainda precisam ser detalhados.",
        "esperado": "Perfis e permissões do Dispatcher detalhados.",
    },
    {
        "modulo": "plataforma", "titulo": "Publicação do app na Google Play Store (Android)",
        "tipo": "Melhoria", "area": "Finalização do Projeto", "prioridade": "Alta",
        "atual": "Pendência da finalização do projeto: o app ainda não está disponível na Google Play Store.",
        "esperado": "App disponibilizado na Google Play Store (Android).",
    },
    {
        "modulo": "plataforma", "titulo": "Publicação do app na Apple App Store (iOS)",
        "tipo": "Melhoria", "area": "Finalização do Projeto", "prioridade": "Alta",
        "atual": "Pendência da finalização do projeto: o app ainda não está disponível na Apple App Store.",
        "esperado": "App disponibilizado na Apple App Store (iOS).",
    },
    # --- Financeiro / Projetos (Dispatcher: Geral) ---
    {
        "modulo": "financeiro", "titulo": "Módulo Financeiro",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Alta",
        "atual": "Pendência do Dispatcher que engloba todos os fluxos. " + _ESCOPO_NAO_DETALHADO,
        "esperado": "Módulo Financeiro entregue. " + _A_DETALHAR,
    },
    {
        "modulo": "projetos", "titulo": "Fluxo de Projetos",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Alta",
        "atual": "Pendência do Dispatcher que engloba todos os fluxos. " + _ESCOPO_NAO_DETALHADO,
        "esperado": "Fluxo de Projetos entregue. " + _A_DETALHAR,
    },
    # --- Dashboard e relatórios (módulo incorporado ao Geral) ---
    {
        "modulo": "plataforma", "titulo": "Finalização do Dashboard",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Alta",
        "atual": "O Dashboard do Dispatcher ainda não foi finalizado.",
        "esperado": "Dashboard finalizado.",
    },
    {
        "modulo": "plataforma", "titulo": "Relatórios da ferramenta com exportação",
        "tipo": "Melhoria", "area": "Dispatcher — Geral", "prioridade": "Média",
        "atual": "Os relatórios da ferramenta, com exportação, estão pendentes.",
        "esperado": "Relatórios da ferramenta disponíveis com exportação.",
    },
]


# Finalização do Fluxo A (pendências da LPD): vivem como SITUAÇÕES do Fluxo A — cada
# item é uma situação de um estágio só (o que falta fechar e como deve ficar) —, e não
# como ajustes de um módulo. Só o que a LPD descreveu, sem etapa inventada.
FLUXO_A_FINALIZACAO = [
    # estéticos
    {
        "titulo": "Busca de chamados",
        "tipo": "Melhoria", "area": "Fluxo A — estético", "prioridade": "Média",
        "atual": "Ajuste estético pendente na busca de chamados.",
        "esperado": "Busca de chamados com o ajuste estético aplicado.",
    },
    {
        "titulo": "Migração da tela de Calendário Técnico",
        "tipo": "Melhoria", "area": "Fluxo A — estético", "prioridade": "Média",
        "atual": "A tela de Calendário Técnico ainda não foi migrada para a nova versão.",
        "esperado": "Tela de Calendário Técnico migrada.",
    },
    {
        "titulo": "Migração da tela de Self-Storage",
        "tipo": "Melhoria", "area": "Fluxo A — estético", "prioridade": "Média",
        "atual": "A tela de Self-Storage ainda não foi migrada para a nova versão.",
        "esperado": "Tela de Self-Storage migrada.",
    },
    {
        "titulo": "Migração da tela de Cadastro de Técnico",
        "tipo": "Melhoria", "area": "Fluxo A — estético", "prioridade": "Média",
        "atual": "A tela de Cadastro de Técnico ainda não foi migrada para a nova versão.",
        "esperado": "Tela de Cadastro de Técnico migrada.",
    },
    # funcionamento
    {
        "titulo": "Vinculação dos chamados logísticos às bases técnicas",
        "tipo": "Melhoria", "area": "Fluxo A — funcionamento", "prioridade": "Alta",
        "atual": "Os chamados logísticos ainda não estão vinculados às bases técnicas.",
        "esperado": "Chamados logísticos vinculados às bases técnicas.",
    },
    {
        "titulo": "Troca de informações para retirada em base na 2ª e 3ª oferta",
        "tipo": "Melhoria", "area": "Fluxo A — funcionamento", "prioridade": "Alta",
        "atual": "A troca de informações para retirada em base na 2ª e na 3ª oferta está pendente.",
        "esperado": "Troca de informações para retirada em base funcionando na 2ª e na 3ª oferta.",
    },
    {
        "titulo": "BUG: chamado reaparece para aceite após a finalização",
        "tipo": "Bug", "area": "Fluxo A — funcionamento", "prioridade": "Alta",
        "atual": "Depois de finalizado, o chamado aparece novamente para aceite.",
        "esperado": "Chamado finalizado não volta para aceite.",
    },
]


def migrar_modulos_aposentados(db):
    """Leva pro módulo que os absorveu os ajustes de um módulo que deixou de existir
    (`modulos.ALIASES`, ex.: dashboard -> plataforma/Geral). Cada item vai pro fim da
    mesma versão no destino, sem repetir número. Idempotente: sem item no módulo
    antigo, não faz nada. Roda antes do seed das pendências, que grava no módulo novo."""
    from sqlalchemy import func

    from .models import AtivoAjuste
    from .modulos import ALIASES

    movidos = 0
    for antigo, novo in ALIASES.items():
        itens = (
            db.query(AtivoAjuste)
            .filter(AtivoAjuste.modulo == antigo)
            .order_by(AtivoAjuste.versao, AtivoAjuste.numero, AtivoAjuste.id)
            .all()
        )
        for a in itens:
            maior = (
                db.query(func.max(AtivoAjuste.numero))
                .filter(AtivoAjuste.modulo == novo, AtivoAjuste.versao == a.versao)
                .scalar()
            )
            a.modulo = novo
            a.numero = (maior or 0) + 1
            db.flush()   # o próximo item da mesma versão enxerga este número
            movidos += 1
    if movidos:
        db.commit()
    return movidos


def seed_pendencias_lpd(db):
    """Semeia as pendências da LPD na v1 dos módulos novos. Idempotente por
    (modulo, versao, titulo): redeploy não duplica nem sobrescreve o que o time
    editou, moveu de status ou renumerou na tela. O número é o próximo livre do
    módulo+versão, então não colide com itens criados à mão."""
    from sqlalchemy import func

    from .models import AtivoAjuste

    added = 0
    for item in PENDENCIAS_LPD:
        modulo, versao = item["modulo"], "v1"
        exists = (
            db.query(AtivoAjuste.id)
            .filter(AtivoAjuste.modulo == modulo, AtivoAjuste.versao == versao,
                    AtivoAjuste.titulo == item["titulo"])
            .first()
        )
        if exists:
            continue
        maior = (
            db.query(func.max(AtivoAjuste.numero))
            .filter(AtivoAjuste.modulo == modulo, AtivoAjuste.versao == versao)
            .scalar()
        )
        db.add(AtivoAjuste(
            modulo=modulo,
            versao=versao,
            numero=(maior or 0) + 1,
            titulo=item["titulo"],
            tipo=item["tipo"],
            area=item.get("area"),
            prioridade=item["prioridade"],
            atual=item["atual"],
            esperado=item["esperado"],
            observacao="",
            status="levantado",
            responsavel="LPD",
            autor="Pendências LPD",
        ))
        db.flush()   # o próximo item do mesmo módulo enxerga este número
        added += 1
    if added:
        db.commit()
    return added


def _chave_titulo(titulo):
    """Título comparável: sem acento, caixa nem espaço repetido — pra reconhecer a mesma
    situação escrita de leve diferente e não repetir."""
    import unicodedata

    t = unicodedata.normalize("NFKD", str(titulo or ""))
    t = "".join(c for c in t if not unicodedata.combining(c))
    return " ".join(t.casefold().split())


def _proximo_codigo_situacao(db):
    from .models import Situacao

    existentes = {c for (c,) in db.query(Situacao.code).all()}
    n = 1
    while f"SIT-{n:02d}" in existentes:
        n += 1
    return f"SIT-{n:02d}"


def _situacao_do_fluxo_a_por_titulo(db, titulo):
    """A situação do Fluxo A com esse título — inclusive as excluídas (exclusão suave),
    pra o que o time apagou não ressuscitar no boot."""
    from .models import Situacao

    chave = _chave_titulo(titulo)
    for sit in db.query(Situacao).filter(Situacao.fluxo == "A").all():
        if _chave_titulo(sit.titulo) == chave:
            return sit
    return None


def _criar_situacao_fluxo_a(db, item):
    from .models import Situacao, SituacaoEstagio

    estetico = "estético" in (item.get("area") or "").lower()
    sit = Situacao(
        code=_proximo_codigo_situacao(db), fluxo="A", titulo=item["titulo"],
        descricao=(f'{item["atual"]}\n\nTipo: {item["tipo"]} · Prioridade: {item["prioridade"]} · '
                   "Pendência da LPD para finalizar o Fluxo A."),
        origem="Pendências da LPD — finalização do Fluxo A",
    )
    db.add(sit)
    db.flush()
    est = SituacaoEstagio(
        situacao_id=sit.id, ordem=1,
        nome="01 · " + ("Ajuste estético" if estetico else "Funcionamento"),
        frente="Transversal", passos="", resultado_esperado=item["esperado"],
    )
    db.add(est)
    db.flush()
    return sit


def migrar_fluxo_a_para_situacoes(db):
    """O Fluxo A deixou de ter um módulo de pendências: o que faltava pra finalizá-lo agora
    é Situação do Fluxo A. Duas etapas, idempotentes:

    1. os ajustes que já existem no módulo antigo `fluxo-a` viram situação (uma por ajuste,
       com um estágio) levando junto validações, notas (com trilha), prints, retorno e
       prazo, e então saem do backlog; se já há situação do Fluxo A com o mesmo título,
       não cria outra — as notas vão pra ela;
    2. as pendências da LPD que ainda não existem como situação do Fluxo A são criadas
       (idempotente por título, sem repetir nem ressuscitar o que foi excluído).

    Devolve quantas situações foram criadas."""
    from .models import (
        AtivoAjuste, Situacao, SituacaoObservation, SituacaoObservationRevision,
        SituacaoScreenshot,
    )

    criadas = 0
    antigos = db.query(AtivoAjuste).filter(AtivoAjuste.modulo == "fluxo-a").order_by(
        AtivoAjuste.versao, AtivoAjuste.numero, AtivoAjuste.id).all()
    for a in antigos:
        sit = _situacao_do_fluxo_a_por_titulo(db, a.titulo)
        if sit is None:
            sit = _criar_situacao_fluxo_a(db, {
                "titulo": a.titulo, "tipo": a.tipo, "prioridade": a.prioridade,
                "area": a.area or "", "atual": a.atual or "", "esperado": a.esperado or "",
            })
            sit.active = a.status != "descartado"
            est = sit.estagios[0]
            # as duas validações do ajuste são as mesmas do estágio (técnica e operação)
            est.status, est.testado_por, est.testado_em = a.validacao, a.validado_por, a.validado_em
            est.status_operacao = a.validacao_operacao
            est.testado_por_operacao = a.validado_por_operacao
            est.testado_em_operacao = a.validado_em_operacao
            criadas += 1
        else:
            est = sit.estagios[0] if sit.estagios else None
        if est is None:
            db.delete(a)
            continue

        def nota(texto, autor, cor=None, nivel="interno"):
            if texto and str(texto).strip():
                db.add(SituacaoObservation(estagio_id=est.id, autor=autor, texto=str(texto).strip(),
                                           cor=cor, nivel=nivel))

        nota(a.observacao, "Migração do backlog")
        if (a.retorno or "").strip() or a.prazo:
            nota(f'Retorno do time: {(a.retorno or "—").strip()} · Prazo: {a.prazo or "—"}', "Migração do backlog")
        for o in a.observations:
            nova = SituacaoObservation(
                estagio_id=est.id, autor=o.autor, texto=o.texto, cor=o.cor, nivel=o.nivel or "interno",
                editado_por=o.editado_por, editado_em=o.editado_em,
            )
            db.add(nova)
            db.flush()
            for r in o.revisions:
                db.add(SituacaoObservationRevision(
                    observation_id=nova.id, texto=r.texto, cor=r.cor, autor=r.autor, editado_por=r.editado_por))
        for pr in a.prints:
            db.add(SituacaoScreenshot(estagio_id=est.id, filename=pr.filename, content_type=pr.content_type,
                                      data=pr.data, uploaded_by=pr.uploaded_by))
        db.delete(a)
        db.flush()

    for item in FLUXO_A_FINALIZACAO:
        if _situacao_do_fluxo_a_por_titulo(db, item["titulo"]) is None:
            _criar_situacao_fluxo_a(db, item)
            criadas += 1
    db.commit()
    return criadas
