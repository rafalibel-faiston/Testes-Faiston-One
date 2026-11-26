"""Testes do Módulo Financeiro: o retorno do time do Financeiro (26/11/2026) entra como
casos do fluxo `financeiro`, já com resultado, e as mudanças pedidas entram no backlog
do módulo Financeiro."""
import io

from openpyxl import load_workbook

from app import models, modulos, seed_financeiro
from app.database import SessionLocal


def _casos(client):
    return {c["code"]: c for c in client.get("/api/cases").json() if c["fluxo"] == "financeiro"}


def _ajustes_financeiro(client):
    return client.get("/api/ativos/ajustes", params={"modulo": "financeiro", "versao": "v1"}).json()


def test_os_17_testes_entram_no_fluxo_financeiro_com_o_resultado(client):
    casos = _casos(client)
    assert sorted(casos) == [f"FIN-{n:02d}" for n in range(1, 18)]

    # testados e ok: aprovados na operação, com o chamado de cada um
    for code, chamado in [("FIN-01", "234301"), ("FIN-02", "234303"), ("FIN-03", "234304"),
                          ("FIN-08", "234310")]:
        c = casos[code]
        assert (c["status_operacao"], c["chamado_operacao"]) == ("Aprovado", chamado)
        assert c["testado_por_operacao"] == "Financeiro"
        assert c["testado_em_operacao"].startswith("2026-11-26")

    # ok com ajuste ou dúvida: continuam aprovados e levam a observação do Financeiro
    for code, chamado in [("FIN-09", "234305"), ("FIN-10", "234306"), ("FIN-11", "234308"),
                          ("FIN-07", None)]:
        c = casos[code]
        assert (c["status_operacao"], c["chamado_operacao"]) == ("Aprovado", chamado)
        assert len(c["observations"]) == 1
        assert c["observations"][0]["nivel"] == "operacao"
        assert c["observations"][0]["autor"] == "Financeiro"

    # bloqueado: não existe técnico CLT no sandbox
    assert casos["FIN-13"]["status_operacao"] == "Bloqueado"
    assert "perfil" in casos["FIN-13"]["observations"][0]["texto"]

    # em andamento, esperando ou nunca testados: ficam como Não testado
    for code in ("FIN-04", "FIN-05", "FIN-06", "FIN-12", "FIN-14", "FIN-15", "FIN-16", "FIN-17"):
        assert casos[code]["status_operacao"] == "Não testado", code
        assert casos[code]["testado_por_operacao"] is None, code
    assert casos["FIN-12"]["chamado_operacao"] == "234307"          # o repasse do Luis


def test_quem_testou_foi_a_operacao_entao_a_tecnica_continua_em_aberto(client):
    casos = _casos(client)
    assert all(c["status"] == "Não testado" for c in casos.values())
    # aprovado só na operação = falta a validação técnica, não "Aprovado" de vez
    assert casos["FIN-01"]["status_geral"] == "Pendente na técnica"
    assert casos["FIN-13"]["status_geral"] == "Bloqueado"
    assert casos["FIN-04"]["status_geral"] == "Não testado"


def test_o_fechamento_irreversivel_fica_aguardando_os_tres_itens_em_andamento(client):
    casos = _casos(client)
    fechamento = casos["FIN-14"]["observations"][0]["texto"]
    for pendencia in ("hora adicional acima de 3h", "validação do KM", "PAI do Luis"):
        assert pendencia in fechamento
    assert "irreversível" in fechamento


def test_seed_dos_testes_e_idempotente_e_nao_desfaz_o_que_o_time_fez(client):
    db = SessionLocal()
    try:
        editado = db.query(models.TestCase).filter_by(code="FIN-04").one()
        excluido = db.query(models.TestCase).filter_by(code="FIN-17").one()
        original = (editado.status_operacao, editado.chamado_operacao)
        editado.status_operacao, editado.chamado_operacao = "Aprovado", "999999"
        excluido.active = False           # exclusão suave, como na tela
        db.commit()
        try:
            assert seed_financeiro.seed_testes_financeiro(db) == 0
            db.expire_all()
            assert db.query(models.TestCase).filter_by(code="FIN-04").one().chamado_operacao == "999999"
            assert db.query(models.TestCase).filter_by(code="FIN-17").count() == 1   # não duplicou
            assert db.query(models.TestCase).filter_by(code="FIN-17").one().active is False
        finally:                           # não vaza estado pros outros testes
            editado.status_operacao, editado.chamado_operacao = original
            excluido.active = True
            db.commit()
    finally:
        db.close()


def test_ajustes_do_financeiro_entram_na_v1_como_levantados(client):
    itens = {a["titulo"]: a for a in _ajustes_financeiro(client)}
    esperados = [
        "Tela de ajuste e aprovação: mais visual e em ordem cronológica",
        '"Sem tarifa": apagar as opções sem valor atribuído',
        "Aprovar lançamento: fechar a tela e voltar para a lista",
        "Custos adicionais: tirar hora extra, KM e alimentação",
        "Custos adicionais: comprovante obrigatório para estacionamento",
        "Alinhar com o Financeiro o motivo e o funcionamento do campo de divergência",
        'Responder em quais casos o "KM estimado" acontece',
        "Criar perfil de técnico CLT no sandbox",
    ]
    for titulo in esperados:
        assert titulo in itens, titulo
        assert itens[titulo]["status"] == "levantado"
        assert itens[titulo]["responsavel"] == "LPD"
    numeros = [a["numero"] for a in _ajustes_financeiro(client)]
    assert len(numeros) == len(set(numeros))          # sem número repetido


def test_seed_dos_ajustes_nao_duplica(client):
    antes = len(_ajustes_financeiro(client))
    db = SessionLocal()
    try:
        assert seed_financeiro.seed_ajustes_financeiro(db) == 0
    finally:
        db.close()
    assert len(_ajustes_financeiro(client)) == antes


def test_rotulo_do_fluxo():
    assert modulos.rotulo_fluxo("C") == "Fluxo C"
    assert modulos.rotulo_fluxo("financeiro") == "Financeiro"
    assert modulos.rotulo_fluxo("projetos") == "Projetos"


def test_excel_do_financeiro_usa_o_nome_do_fluxo(client):
    resp = client.get("/api/export", params={"fluxo": "financeiro"})
    assert resp.status_code == 200
    assert "Financeiro_status_" in resp.headers["content-disposition"]
    ws = load_workbook(io.BytesIO(resp.content)).active
    assert ws.title == "Financeiro"
    assert "FINANCEIRO" in ws["A1"].value
    textos = " ".join(str(c.value) for row in ws.iter_rows() for c in row if c.value)
    assert "Valor da sigla M1" in textos

    # os fluxos de sempre seguem com o nome de sempre
    c = client.get("/api/export", params={"fluxo": "C"})
    assert "FluxoC_status_" in c.headers["content-disposition"]
    assert load_workbook(io.BytesIO(c.content)).active.title == "Fluxo C"


def test_pauta_mostra_os_testes_do_financeiro_com_o_nome_do_fluxo(client):
    resp = client.get("/relatorio")
    assert resp.status_code == 200
    assert "Financeiro" in resp.text
    assert "Fluxo financeiro" not in resp.text


def test_casos_do_financeiro_nao_aparecem_nos_outros_fluxos(client):
    for fluxo in ("A", "B", "C"):
        codigos = [c["code"] for c in client.get("/api/cases").json() if c["fluxo"] == fluxo]
        assert not any(code.startswith("FIN-") for code in codigos)


def test_catalogo_diz_que_o_financeiro_tem_testes_e_os_outros_modulos_nao(client):
    cat = {m["key"]: m for m in client.get("/api/ativos/modulos").json()}
    assert cat["financeiro"]["testes_fluxo"] == "financeiro"
    assert all(cat[k]["testes_fluxo"] is None for k in cat if k != "financeiro")
    # a aba é a que já existia: o Financeiro continua com aba própria na barra de módulos
    assert cat["financeiro"]["dispatcher_fluxo"] is None
    assert cat["financeiro"]["processo"] is True
