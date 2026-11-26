(() => {
  "use strict";

  const GRUPO_DESC = {
    "Grupo A": "Matriz por estágio — Operador e App",
    "Grupo B": "Regressão — pendências reportadas em 02/07",
    "Grupo C": "Evolução da semana — itens transversais",
    "Grupo D": "Ticket filho — a detalhar antes de testar",
  };
  // status que se marca em CADA nível de teste
  const STATUSES = ["Não testado", "Aprovado", "Reprovado", "Bloqueado", "N/A"];
  // NÍVEIS: todo caso (e todo estágio de situação) é testado duas vezes —
  // na validação técnica e na operação. Passar na técnica não é passar na
  // operação, então os dois status vivem separados e o que vale pra fora é o
  // consolidado. `curto` é o rótulo de onde o espaço é apertado.
  const NIVEIS = [
    { key: "interno", label: "Validação técnica", curto: "Técnica",
      campo: "status", quem: "testado_por", quando: "testado_em" },
    { key: "operacao", label: "Validação na operação", curto: "Operação",
      campo: "status_operacao", quem: "testado_por_operacao", quando: "testado_em_operacao" },
  ];
  // o consolidado tem dois estados a mais: passou de um lado só
  const STATUS_GERAIS = ["Não testado", "Pendente na operação", "Pendente na técnica",
                         "Aprovado", "Reprovado", "Bloqueado", "N/A"];
  const STATUS_CODE = {
    "Não testado": "nt", "Aprovado": "ok", "Reprovado": "bad", "Bloqueado": "warn", "N/A": "na",
    "Pendente na operação": "part", "Pendente na técnica": "part",
  };
  const statusGeral = (x) => x.status_geral || x.status || "Não testado";
  const FRONT_CODE = { "App do técnico": "app", "Operador (web)": "opr", "Transversal": "trv", "A definir": "trv" };
  const TESTER_KEY = "fluxoc_tester_name";

  let CASES = [];
  const activeFilters = { grupo: "", estagio: "", frente: "", status: "" };

  const FRENT_CHIP_CLASS = { "App do técnico": "c-app", "Operador (web)": "c-opr", "Transversal": "c-trv", "A definir": "c-trv" };
  const STATUS_CHIP_CLASS = { "Não testado": "c-nt", "Aprovado": "c-ok", "Reprovado": "c-bad", "Bloqueado": "c-warn", "N/A": "c-na",
                              "Pendente na operação": "c-part", "Pendente na técnica": "c-part" };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => (s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function fmtWhen(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toast(msg, isError) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.toggle("error", !!isError);
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  async function api(path, opts) {
    const res = await fetch(path, opts);
    if (!res.ok) {
      let detail = res.statusText;
      try { detail = (await res.json()).detail || detail; } catch (e) {}
      throw new Error(detail);
    }
    // mudou status de caso/situação/ajuste? Pode ter nascido um "resolvido pra
    // comunicar" — atualiza o contador sem o usuário ter que recarregar a tela.
    if (opts && opts.method && opts.method !== "GET" && /^\/api\/(cases|situacoes|ativos\/ajustes)\//.test(path)) {
      clearTimeout(api._resolvidos);
      api._resolvidos = setTimeout(loadResolvidos, 400);
    }
    const ct = res.headers.get("content-type") || "";
    return ct.includes("application/json") ? res.json() : res;
  }

  function testerName() {
    return $("#input-tester").value.trim() || localStorage.getItem(TESTER_KEY) || "";
  }

  // ---------------- colar print (Ctrl+V) ----------------
  // A tela mostra vários cards de uma vez, então colar precisa de um destino: o
  // card em que a pessoa clicou por último vira o alvo (fica com a borda azul) e
  // recebe a imagem da área de transferência. Serve caso de teste, estágio de
  // situação e ajuste da Gestão de Ativos — cada um registra em ENVIAR_PRINT
  // como sobe o print dele.
  const ENVIAR_PRINT = {};
  let alvoPrint = null;   // { kind, id }

  function marcarAlvoPrint(kind, id) {
    const key = String(id);
    if (alvoPrint && alvoPrint.kind === kind && alvoPrint.id === key) return;
    alvoPrint = { kind, id: key };
    aplicarAlvoPrint();
  }

  function ehAlvoPrint(kind, id) {
    return !!alvoPrint && alvoPrint.kind === kind && alvoPrint.id === String(id);
  }

  // reaplica a marca depois de cada render — o elemento anterior já foi trocado
  function aplicarAlvoPrint() {
    $$(".paste-alvo").forEach((el) => el.classList.remove("paste-alvo"));
    if (!alvoPrint) return;
    const chave = `${alvoPrint.kind}:${alvoPrint.id}`;
    const el = $$("[data-paste-key]").find((e) => e.dataset.pasteKey === chave);
    if (el) el.classList.add("paste-alvo");
  }

  document.addEventListener("paste", (e) => {
    const item = Array.from((e.clipboardData && e.clipboardData.items) || [])
      .find((i) => i.kind === "file" && i.type.startsWith("image/"));
    if (!item) return;
    // com um modal aberto, Ctrl+V é pra colar texto nos campos dele
    if ($$(".modal").some((m) => !m.hidden)) return;
    e.preventDefault();
    const enviar = alvoPrint && ENVIAR_PRINT[alvoPrint.kind];
    if (!enviar) {
      toast("Clique antes no card onde quer colar o print.", true);
      return;
    }
    const file = item.getAsFile();
    if (file) enviar(alvoPrint.id, file);
  });

  // ---------------- nome do chamado no Tiflux ----------------
  // Todo teste ganha um nome padrão pra abrir o chamado no Tiflux:
  // "[TESTE IA] - T01 - ASSUNTO DO TESTE". Refazer o teste gera a próxima
  // rodada (T02, T03… na técnica; OP01, OP02… na operação) — parecido, nunca igual.
  // A regra fica no servidor (app/nomes_tiflux.py); aqui só pede e mostra.
  let NOMES_TIFLUX = [];

  // o último é o gerado por último (maior id), não a maior rodada: se o título
  // da situação muda, o assunto novo recomeça em T01 e precisa aparecer no lugar
  // do nome antigo, mesmo que ele estivesse em T05
  function ultimoNomeTiflux(code, nivel) {
    let ultimo = null;
    NOMES_TIFLUX.forEach((n) => { if (n.alvo === code && n.nivel === nivel && (!ultimo || n.id > ultimo.id)) ultimo = n; });
    return ultimo;
  }

  function nomeTifluxHtml(code, nivel, rotulo) {
    const ultimo = ultimoNomeTiflux(code, nivel);
    const attrs = `data-tiflux-code="${esc(code)}" data-tiflux-nivel="${nivel}"${rotulo ? ` data-tiflux-rotulo="${esc(rotulo)}"` : ""}`;
    return `<div class="tiflux-nome" ${attrs}>
        ${rotulo ? `<span class="tiflux-rotulo">${esc(rotulo)}</span>` : ""}
        <span class="tiflux-nome-txt ${ultimo ? "" : "vazio"}" title="${ultimo ? "Último nome gerado" + (ultimo.gerado_por ? " por " + esc(ultimo.gerado_por) : "") : ""}">${ultimo ? esc(ultimo.nome) : "Nome p/ Tiflux ainda não gerado"}</span>
        ${ultimo ? `<button type="button" class="tiflux-btn" data-tiflux-copiar title="Copiar este nome">Copiar</button>` : ""}
        <button type="button" class="tiflux-btn primary" data-tiflux-gerar title="Gera o nome do próximo chamado de teste e copia">${ultimo ? "Novo nome" : "Gerar nome"}</button>
      </div>`;
  }

  async function copiarTexto(texto, ok) {
    try { await navigator.clipboard.writeText(texto); toast(ok); }
    catch (e) { toast("Não deu pra copiar automaticamente: " + texto, true); }
  }

  document.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-tiflux-gerar], [data-tiflux-copiar]");
    if (!btn) return;
    const box = btn.closest(".tiflux-nome");
    const code = box.dataset.tifluxCode;
    const nivel = box.dataset.tifluxNivel;
    const ultimo = ultimoNomeTiflux(code, nivel);
    if (btn.hasAttribute("data-tiflux-copiar")) {
      if (ultimo) copiarTexto(ultimo.nome, "Nome copiado — cole no título do chamado");
      return;
    }
    // cada rodada gerada fica reservada pra sempre: só vale gerar se vai abrir chamado novo
    if (ultimo && !confirm(`Já existe "${ultimo.nome}".\n\nGerar o nome de uma NOVA rodada? Use só se for abrir um chamado novo no Tiflux.`)) return;
    btn.disabled = true;
    try {
      const novo = await api("/api/nomes-tiflux", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, nivel, gerado_por: testerName() || null }),
      });
      NOMES_TIFLUX.push(novo);
      box.outerHTML = nomeTifluxHtml(code, nivel, box.dataset.tifluxRotulo);
      copiarTexto(novo.nome, "Nome gerado e copiado — cole no título do chamado");
    } catch (e) {
      btn.disabled = false;
      toast("Erro ao gerar o nome: " + e.message, true);
    }
  });

  // gerador avulso: teste que não é card nenhum (ou o nome de uma rodada com outro assunto)
  const nomeTifluxModal = $("#nome-tiflux-modal");
  let nivelTifluxAvulso = "interno";

  function renderNomesRecentes() {
    const recentes = NOMES_TIFLUX.slice(-12).reverse();
    $("#nome-tiflux-lista").innerHTML = recentes.length
      ? recentes.map((n) => `<li><span class="tiflux-nome-txt" title="${n.gerado_por ? "Gerado por " + esc(n.gerado_por) + " · " : ""}${esc(fmtWhen(n.created_at))}">${esc(n.nome)}</span>
          <button type="button" class="tiflux-btn" data-copiar-nome="${n.id}">Copiar</button></li>`).join("")
      : `<li class="vazio">Nenhum nome gerado ainda.</li>`;
  }

  function abrirNomeTiflux() {
    renderNomesRecentes();
    nomeTifluxModal.hidden = false;
    $("#nome-tiflux-assunto").focus();
  }

  $("#btn-nome-tiflux").addEventListener("click", abrirNomeTiflux);
  $("#nome-tiflux-close").addEventListener("click", () => { nomeTifluxModal.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !nomeTifluxModal.hidden) nomeTifluxModal.hidden = true; });
  nomeTifluxModal.addEventListener("click", (e) => { if (e.target === nomeTifluxModal) nomeTifluxModal.hidden = true; });
  $$("[data-nivel-tiflux]").forEach((b) => b.addEventListener("click", () => {
    nivelTifluxAvulso = b.dataset.nivelTiflux;
    $$("[data-nivel-tiflux]").forEach((x) => x.classList.toggle("active", x === b));
  }));
  $("#nome-tiflux-lista").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-copiar-nome]");
    const n = btn && NOMES_TIFLUX.find((x) => String(x.id) === btn.dataset.copiarNome);
    if (n) copiarTexto(n.nome, "Nome copiado — cole no título do chamado");
  });
  $("#nome-tiflux-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const assunto = $("#nome-tiflux-assunto").value.trim();
    if (!assunto) return;
    const btn = $("#nome-tiflux-gerar");
    btn.disabled = true;
    try {
      const novo = await api("/api/nomes-tiflux", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assunto, nivel: nivelTifluxAvulso, gerado_por: testerName() || null }),
      });
      NOMES_TIFLUX.push(novo);
      renderNomesRecentes();
      $("#nome-tiflux-assunto").value = "";
      copiarTexto(novo.nome, "Nome gerado e copiado — cole no título do chamado");
    } catch (err) {
      toast("Erro ao gerar o nome: " + err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  // ---------------- load ----------------
  async function loadCases() {
    // os nomes do Tiflux não podem travar a tela: se falharem, os cards abrem sem eles
    [CASES, NOMES_TIFLUX] = await Promise.all([
      api("/api/cases"),
      api("/api/nomes-tiflux").catch(() => []),
    ]);
    $("#cases-loading").hidden = true;
    render();
  }

  function buildFilters(list) {
    const src = list || CASES;
    const uniq = (arr) => [...new Set(arr)];
    buildChipGroup("chips-grupo", "grupo", ["Todos", ...uniq(src.map((c) => c.grupo))]);
    buildChipGroup("chips-frente", "frente", ["Todas", ...uniq(src.map((c) => c.frente))], FRENT_CHIP_CLASS);
    buildChipGroup("chips-status", "status", ["Todos", ...STATUS_GERAIS], STATUS_CHIP_CLASS);
    buildChipGroup("chips-estagio", "estagio", ["Todos", ...uniq(src.map((c) => c.estagio))]);
  }

  function buildChipGroup(containerId, filterKey, values, colorMap) {
    const el = document.getElementById(containerId);
    el.innerHTML = values.map((v, i) => {
      const isAll = i === 0;
      const val = isAll ? "" : v;
      const colorClass = colorMap && colorMap[v] ? colorMap[v] : "";
      const active = activeFilters[filterKey] === val;
      return `<button type="button" class="chip ${colorClass} ${active ? "active" : ""}" data-key="${filterKey}" data-val="${esc(val)}">${esc(v)}</button>`;
    }).join("");
    $$(".chip", el).forEach((btn) => {
      btn.addEventListener("click", () => {
        activeFilters[btn.dataset.key] = btn.dataset.val;
        $$(".chip", el).forEach((b) => b.classList.toggle("active", b.dataset.val === btn.dataset.val));
        applyFilters();
      });
    });
  }

  // ---------------- render ----------------
  function shotThumb(shot, code) {
    return `<div class="shot-thumb" data-shot="${shot.id}">
      <img src="/api/screenshots/${shot.id}" alt="${esc(shot.filename)}" loading="lazy">
      <button class="del" data-del-shot="${shot.id}" data-code="${code}" title="Remover print">✕</button>
    </div>`;
  }

  // Cores que uma observação pode ter. Sem cor é o padrão (observação comum);
  // verde e vermelho são a leitura rápida de quem passa o olho: deu certo /
  // tem problema.
  const CORES_OBS = [
    { val: "", rotulo: "Sem cor", titulo: "Observação normal, sem marcação" },
    { val: "verde", rotulo: "Verde", titulo: "Deu certo / resolvido" },
    { val: "vermelho", rotulo: "Vermelho", titulo: "Problema / pendência" },
  ];

  const corClasse = (cor) => (cor === "verde" || cor === "vermelho" ? ` obs-cor-${cor}` : "");

  // Os três botõezinhos de cor. `atual` é a cor já escolhida (vazio = sem cor);
  // `extra` distingue o seletor da caixa de adicionar do que fica em cada
  // observação já salva (os dois vivem dentro da mesma .obs-row).
  function corPickerHtml(atual, extra = "") {
    const cor = atual || "";
    return `<div class="obs-cores ${extra}" data-cor="${esc(cor)}" role="group" aria-label="Cor da observação">
      ${CORES_OBS.map((c) => `<button type="button" class="obs-cor-btn cor-${c.val || "neutro"}${c.val === cor ? " active" : ""}"
        data-cor="${c.val}" title="${c.titulo}" aria-pressed="${c.val === cor}">${c.rotulo}</button>`).join("")}
    </div>`;
  }

  // Liga um seletor de cor e devolve como ler/escrever a cor escolhida.
  function wireCorPicker(box) {
    const pintar = (cor) => {
      box.dataset.cor = cor;
      $$(".obs-cor-btn", box).forEach((b) => {
        const ativo = b.dataset.cor === cor;
        b.classList.toggle("active", ativo);
        b.setAttribute("aria-pressed", ativo);
      });
    };
    $$(".obs-cor-btn", box).forEach((b) => {
      b.addEventListener("click", (ev) => { ev.stopPropagation(); pintar(b.dataset.cor); });
    });
    return { get: () => box.dataset.cor || "", set: pintar };
  }

  // Uma observação com a trilha das atualizações: o texto vigente em cima e, se
  // ela já foi atualizada, o que dizia antes guardado atrás do botão "trilha".
  // Mesmo HTML pro caso de teste e pro estágio de situação — só muda o endpoint
  // que o wireObsItems() usa pra salvar.
  function obsItemHtml(o) {
    const revs = o.revisions || [];
    const editada = o.editado_em
      ? `<span class="obs-edited">atualizada ${fmtWhen(o.editado_em)}${o.editado_por ? " por " + esc(o.editado_por) : ""}</span>`
      : "";
    const trailBtn = revs.length
      ? `<button type="button" class="obs-trail-btn" data-obs-trail>trilha (${revs.length})</button>`
      : "";
    const trail = revs.length
      ? `<ol class="obs-trail" hidden>${revs.map((r, i) => `<li class="obs-trail-item${corClasse(r.cor)}">
            <div class="obs-trail-head">versão ${i + 1}${r.autor ? " · " + esc(r.autor) : ""}<span class="obs-trail-when">substituída ${fmtWhen(r.created_at)}${r.editado_por ? " por " + esc(r.editado_por) : ""}</span></div>
            <div class="obs-trail-text">${esc(r.texto)}</div>
          </li>`).join("")}</ol>`
      : "";
    return `<div class="obs-item${corClasse(o.cor)}" data-obs="${o.id}" data-cor="${esc(o.cor || "")}">
        <div class="obs-item-head">
          <span class="obs-author">${esc(o.autor || "Anônimo")}</span>
          ${o.nivel === "operacao" ? '<span class="obs-nivel">Operação</span>' : ""}
          <span class="obs-when">${fmtWhen(o.created_at)}</span>
          ${editada}
          ${trailBtn}
          <button type="button" class="obs-edit-btn" data-obs-edit title="Atualizar observação (guarda a versão anterior)" aria-label="Atualizar observação">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
        </div>
        <div class="obs-text">${esc(o.texto)}</div>
        <div class="obs-edit" hidden>
          <textarea class="obs-edit-input" rows="3">${esc(o.texto)}</textarea>
          ${corPickerHtml(o.cor)}
          <div class="obs-edit-actions">
            <button type="button" class="obs-save-btn">Salvar atualização</button>
            <button type="button" class="obs-cancel-btn">Cancelar</button>
          </div>
        </div>
        ${trail}
      </div>`;
  }

  // Liga os botões de cada observação dentro de `root`. `url(id)` diz onde
  // salvar (caso de teste ou estágio) e `onSaved(resposta)` redesenha a tela.
  function wireObsItems(root, url, onSaved) {
    $$(".obs-item", root).forEach((item) => {
      const obsId = item.dataset.obs;
      const trailBtn = $("[data-obs-trail]", item);
      const trail = $(".obs-trail", item);
      if (trailBtn && trail) trailBtn.addEventListener("click", () => {
        trail.hidden = !trail.hidden;
        trailBtn.classList.toggle("open", !trail.hidden);
      });

      const editBtn = $("[data-obs-edit]", item);
      const box = $(".obs-edit", item);
      const textEl = $(".obs-text", item);
      const input = $(".obs-edit-input", item);
      const saveBtn = $(".obs-save-btn", item);
      const cancelBtn = $(".obs-cancel-btn", item);
      if (!editBtn || !box) return;
      const corAtual = () => item.dataset.cor || "";
      const picker = wireCorPicker($(".obs-cores", box));

      const fecharEdicao = () => {
        box.hidden = true;
        textEl.hidden = false;
        input.value = textEl.textContent;
        picker.set(corAtual());
      };
      editBtn.addEventListener("click", () => {
        const abrindo = box.hidden;
        box.hidden = !abrindo;
        textEl.hidden = abrindo;
        if (abrindo) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      });
      cancelBtn.addEventListener("click", fecharEdicao);

      const salvar = async () => {
        const texto = input.value.trim();
        const cor = picker.get();
        if (!texto) { toast("Observação vazia.", true); return; }
        if (texto === textEl.textContent && cor === corAtual()) { fecharEdicao(); return; }
        const soCor = texto === textEl.textContent;
        saveBtn.disabled = true;
        try {
          const resp = await api(url(obsId), {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            // cor vai sempre: "" limpa a marcação, "verde"/"vermelho" pintam
            body: JSON.stringify({ texto, cor, autor: testerName() || undefined }),
          });
          await onSaved(resp);
          toast(soCor
            ? (cor ? `Observação marcada como ${cor}` : "Marcação de cor removida")
            : "Observação atualizada — a versão anterior ficou na trilha");
        } catch (e) {
          toast("Erro ao atualizar observação: " + e.message, true);
          saveBtn.disabled = false;
        }
      };
      saveBtn.addEventListener("click", salvar);
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); salvar(); }
        if (e.key === "Escape") { e.preventDefault(); fecharEdicao(); }
      });
    });
  }

  function obsList(observations) {
    if (!observations || !observations.length) {
      return `<div class="obs-empty">Nenhuma observação ainda.</div>`;
    }
    return observations.map(obsItemHtml).join("");
  }

  // Um bloco de status por nível: rótulo, os botões daquele nível e quem rodou.
  // O mesmo markup serve pro caso de teste e pro estágio de situação.
  function nivelStatusHtml(item, nivel) {
    const atual = item[nivel.campo] || "Não testado";
    const quem = item[nivel.quem];
    const quando = item[nivel.quando];
    return `<div class="status-nivel" data-nivel="${nivel.key}">
        <span class="nivel-k" title="${nivel.label}">${nivel.curto}</span>
        <div class="status-btns">
          ${STATUSES.map((st) => `<button class="sbtn ${st === atual ? "active" : ""}" data-s="${st}" data-nivel="${nivel.key}">${st}</button>`).join("")}
        </div>
        <span class="nivel-meta" data-nivel-meta="${nivel.key}">${quem ? esc(quem) + (quando ? " · " + fmtWhen(quando) : "") : "—"}</span>
      </div>`;
  }

  function statusGeralHtml(item) {
    const st = statusGeral(item);
    return `<span class="status-geral ${STATUS_CHIP_CLASS[st] || "c-nt"}" data-status-geral
        title="Status consolidado — só fica Aprovado quando os dois níveis passam">${esc(st)}</span>`;
  }

  // de qual nível é a observação que está sendo escrita
  function nivelPickerHtml() {
    return `<div class="nivel-picker" role="group" aria-label="Nível da observação">
        ${NIVEIS.map((n, i) => `<button type="button" class="nivel-opt ${i === 0 ? "active" : ""}" data-nivel-obs="${n.key}" title="Observação da ${n.label.toLowerCase()}">${n.curto}</button>`).join("")}
      </div>`;
  }

  function wireNivelPicker(el) {
    let atual = "interno";
    if (el) {
      $$(".nivel-opt", el).forEach((b) => b.addEventListener("click", () => {
        atual = b.dataset.nivelObs;
        $$(".nivel-opt", el).forEach((x) => x.classList.toggle("active", x === b));
      }));
    }
    return { get: () => atual };
  }

  function caseCard(c) {
    const stCode = STATUS_CODE[statusGeral(c)] || "nt";
    const frontCode = FRONT_CODE[c.frente] || "trv";
    const shots = (c.screenshots || []).map((s) => shotThumb(s, c.code)).join("");
    // numero curto e estavel: pega o sufixo do codigo (ex.: FC-02-APP-01 -> 1)
    // em vez de um indice global, que por coincidencia podia parecer o numero do estagio.
    const seqMatch = c.code.match(/-(\d+)$/);
    const idx = seqMatch ? parseInt(seqMatch[1], 10) : (CASES.indexOf(c) + 1);
    return `<article class="case st-${stCode}" data-code="${c.code}" data-paste-key="caso:${esc(c.code)}"
        data-grupo="${esc(c.grupo)}" data-estagio="${esc(c.estagio)}" data-frente="${esc(c.frente)}" data-status="${esc(statusGeral(c))}"
        data-search="${esc((c.code + " " + c.resultado_esperado + " " + c.estagio).toLowerCase())}">
      <div class="case-head">
        <span class="case-num">Teste ${idx}</span>
        <span class="tag front-${frontCode}">${esc(c.frente)}</span>
        <span class="tag">${esc(c.estagio)}</span>
        <span class="tag prio-${esc(c.prioridade)}">${esc(c.prioridade)}</span>
        ${statusGeralHtml(c)}
        ${c.user_managed ? '<span class="case-managed-flag" title="Criado ou editado na tela — o sistema não sobrescreve">editado</span>' : ""}
        <div class="case-actions">
          <button type="button" class="case-icon-btn" data-edit="${c.code}" title="Editar teste" aria-label="Editar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" class="case-icon-btn danger" data-del-case="${c.code}" title="Excluir teste" aria-label="Excluir">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
        <span class="case-code-mini" title="Código técnico de referência">${esc(c.code)}</span>
      </div>
      <div class="case-grid">
        <div class="blk"><div class="k">Pré-condição</div><div class="v">${esc(c.pre_condicao)}</div></div>
        <div class="blk"><div class="k">Passos</div><div class="v">${esc(c.passos)}</div></div>
        <div class="blk wide result"><div class="k">Resultado esperado</div><div class="v">${esc(c.resultado_esperado)}</div></div>
      </div>
      <div class="case-foot">
        <div class="status-niveis">
          ${NIVEIS.map((n) => nivelStatusHtml(c, n)).join("")}
        </div>
        <div class="reg-row">
          <div class="reg-col">
            <label class="reg-field">
              <span class="reg-k">Chamado — técnica</span>
              <input class="reg-chamado" type="text" value="${esc(c.chamado || "")}" placeholder="qual chamado foi testado" autocomplete="off">
            </label>
            ${nomeTifluxHtml(c.code, "interno")}
          </div>
          <div class="reg-col">
            <label class="reg-field">
              <span class="reg-k">Chamado — operação</span>
              <input class="reg-chamado-op" type="text" value="${esc(c.chamado_operacao || "")}" placeholder="qual chamado a operação testou" autocomplete="off">
            </label>
            ${nomeTifluxHtml(c.code, "operacao")}
          </div>
        </div>
        <div class="obs-row">
          <div class="obs-list">${obsList(c.observations)}</div>
          <div class="obs-add">
            <textarea class="obs-input" rows="1" placeholder="Adicionar observação..."></textarea>
            <button type="button" class="obs-add-btn">Adicionar</button>
          </div>
          <div class="obs-add-meta">
            ${nivelPickerHtml()}
            ${corPickerHtml("", "obs-cores-add")}
          </div>
        </div>
        <div class="shots-row">
          <div class="shots-grid">${shots}</div>
          <label class="upload-zone" title="Anexar print">
            +
            <input type="file" accept="image/*" class="shot-input">
          </label>
        </div>
      </div>
    </article>`;
  }

  function render() {
    const flowCases = CASES.filter((c) => caseFlow(c) === fluxoTestes());
    const emptyEl = $("#flow-empty");
    if (!flowCases.length) {
      $("#cases").innerHTML = "";
      $("#flow-empty-badge").textContent = flowLabel(fluxoTestes());
      emptyEl.hidden = false;
      buildFilters(flowCases);
      updateStats();
      return;
    }
    emptyEl.hidden = true;
    const order = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
    const groups = {};
    flowCases.forEach((c) => { (groups[c.grupo] = groups[c.grupo] || []).push(c); });
    // grupos conhecidos primeiro, depois quaisquer grupos novos (criados pelo usuário)
    const ordered = order.filter((g) => groups[g])
      .concat(Object.keys(groups).filter((g) => !order.includes(g)).sort());
    let html = "";
    ordered.forEach((g) => {
      html += `<div class="grp-heading"><span class="badge">${esc(g)}</span><span class="desc">${esc(GRUPO_DESC[g] || "")}</span></div>`;
      html += groups[g].map(caseCard).join("");
    });
    $("#cases").innerHTML = html;
    attachCardHandlers();
    aplicarAlvoPrint();
    buildFilters(flowCases);
    applyFilters();
    updateStats();
  }

  function findCase(code) { return CASES.find((c) => c.code === code); }

  function patchCaseLocal(code, patch) {
    const c = findCase(code);
    Object.assign(c, patch);
    return c;
  }

  // ---------------- handlers ----------------
  // IMPORTANTE: cada card so pode ter seus listeners anexados UMA vez.
  // attachCardHandlers() roda no load inicial (todos os cards).
  // rerenderCard() (upload/exclusao de print) chama attachOneCardHandlers()
  // so no card que foi substituido — nunca a versao global, senao os
  // listeners se empilham a cada acao e cada clique dispara N vezes
  // (era a causa da duplicacao de prints ao anexar).
  function attachCardHandlers() {
    $$(".case").forEach(attachOneCardHandlers);
  }

  function attachOneCardHandlers(card) {
    const code = card.dataset.code;

    const editBtn = $(".case-icon-btn[data-edit]", card);
    if (editBtn) editBtn.addEventListener("click", () => openCaseModal("edit", code));
    const delBtn = $(".case-icon-btn[data-del-case]", card);
    if (delBtn) delBtn.addEventListener("click", () => deleteCase(code));

    // registro de execução: o chamado de cada nível (salva sozinho ao sair do campo)
    const salvarChamado = async (input, campo) => {
      try {
        const updated = await api(`/api/cases/${encodeURIComponent(code)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [campo]: input.value.trim() }),
        });
        patchCaseLocal(code, updated);
        toast("Chamado salvo");
      } catch (e) { toast("Erro ao salvar: " + e.message, true); }
    };
    const chamadoInput = $(".reg-chamado", card);
    if (chamadoInput) chamadoInput.addEventListener("change", () => salvarChamado(chamadoInput, "chamado"));
    const chamadoOpInput = $(".reg-chamado-op", card);
    if (chamadoOpInput) chamadoOpInput.addEventListener("change", () => salvarChamado(chamadoOpInput, "chamado_operacao"));

    // repinta o cartão pelo consolidado e a linha de "quem testou" de cada nível
    const updateMeta = (updated) => {
      NIVEIS.forEach((n) => {
        const el = $(`[data-nivel-meta="${n.key}"]`, card);
        if (!el) return;
        const quem = updated[n.quem];
        el.textContent = quem ? quem + (updated[n.quando] ? " · " + fmtWhen(updated[n.quando]) : "") : "—";
      });
      const geral = statusGeral(updated);
      const chip = $("[data-status-geral]", card);
      if (chip) {
        chip.textContent = geral;
        chip.className = `status-geral ${STATUS_CHIP_CLASS[geral] || "c-nt"}`;
      }
      card.className = card.className.replace(/\bst-\w+\b/, "") + ` st-${STATUS_CODE[geral] || "nt"}`;
      card.dataset.status = geral;
    };

    $$(".sbtn", card).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const s = btn.dataset.s;
        const nivel = NIVEIS.find((n) => n.key === btn.dataset.nivel) || NIVEIS[0];
        // só os botões DAQUELE nível trocam de estado — o outro nível é outra conversa
        $$(`.sbtn[data-nivel="${nivel.key}"]`, card).forEach((b) => b.classList.toggle("active", b.dataset.s === s));
        const corpo = { [nivel.campo]: s };
        corpo[nivel.quem] = testerName() || undefined;
        try {
          const updated = await api(`/api/cases/${encodeURIComponent(code)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
          });
          patchCaseLocal(code, updated);
          updateMeta(updated);
          updateStats();
          toast(`${code} · ${nivel.label} → ${s}`);
        } catch (e) { toast("Erro ao salvar: " + e.message, true); }
      });
    });

    const obsInput = $(".obs-input", card);
    const obsBtn = $(".obs-add-btn", card);
    const obsCor = wireCorPicker($(".obs-cores-add", card));
    const obsNivel = wireNivelPicker($(".nivel-picker", card));
    const submitObs = async () => {
      const texto = obsInput.value.trim();
      if (!texto) return;
      obsBtn.disabled = true;
      try {
        const updated = await api(`/api/cases/${encodeURIComponent(code)}/observacoes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto, cor: obsCor.get(), nivel: obsNivel.get(), autor: testerName() || undefined }),
        });
        patchCaseLocal(code, updated);
        rerenderCard(code);
        toast("Observação adicionada");
      } catch (e) {
        toast("Erro ao salvar observação: " + e.message, true);
      } finally {
        obsBtn.disabled = false;
      }
    };
    obsBtn.addEventListener("click", submitObs);
    obsInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitObs(); }
    });

    wireObsItems(card, (id) => `/api/observacoes/${id}`, (updated) => {
      patchCaseLocal(code, updated);
      rerenderCard(code);
    });

    card.addEventListener("click", () => marcarAlvoPrint("caso", code));

    const fileInput = $(".shot-input", card);
    const zone = $(".upload-zone", card);
    fileInput.addEventListener("change", () => { if (fileInput.files[0]) uploadShot(code, fileInput.files[0], card); });
    ["dragover", "dragenter"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("dragover"); }));
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("dragover"); }));
    zone.addEventListener("drop", (e) => {
      const f = e.dataTransfer.files[0];
      if (f) uploadShot(code, f, card);
    });

    $$(".shots-grid .shot-thumb", card).forEach((thumb) => {
      const img = $("img", thumb);
      if (!img) return;
      img.addEventListener("click", () => {
        const shotId = parseInt(thumb.dataset.shot, 10);
        const slides = caseShots(code);
        const idx = slides.findIndex((s) => s.id === shotId);
        openCarousel(slides, idx < 0 ? 0 : idx, `Evidências — ${code}`);
      });
    });
    $$(".del[data-del-shot]", card).forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!confirm("Remover este print?")) return;
        try {
          const updated = await api(`/api/screenshots/${btn.dataset.delShot}`, { method: "DELETE" });
          patchCaseLocal(code, updated);
          rerenderCard(code);
          toast("Print removido");
        } catch (err) { toast("Erro ao remover: " + err.message, true); }
      });
    });
  }

  function rerenderCard(code) {
    const c = findCase(code);
    const old = document.querySelector(`.case[data-code="${cssEscape(code)}"]`);
    if (!old || !c) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = caseCard(c);
    const fresh = wrap.firstElementChild;
    old.replaceWith(fresh);
    attachOneCardHandlers(fresh);
    aplicarAlvoPrint();
    applyFilters();
    updatePresentCount();
  }

  function cssEscape(s) { return s.replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c); }

  async function uploadShot(code, file, card) {
    const zone = $(".upload-zone", card);
    zone.textContent = "…";
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (testerName()) fd.append("uploaded_by", testerName());
      const updated = await api(`/api/cases/${encodeURIComponent(code)}/screenshots`, { method: "POST", body: fd });
      patchCaseLocal(code, updated);
      rerenderCard(code);
      toast("Print anexado");
    } catch (e) {
      toast("Erro ao subir print: " + e.message, true);
      zone.textContent = "+";
    }
  }

  ENVIAR_PRINT.caso = (code, file) => {
    const card = $$(".case").find((el) => el.dataset.code === code);
    if (card) uploadShot(code, file, card);
  };

  function openLightbox(src) {
    $("#lightbox-img").src = src;
    $("#lightbox").hidden = false;
  }
  $("#lightbox-close").addEventListener("click", () => { $("#lightbox").hidden = true; });
  $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox") $("#lightbox").hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#lightbox").hidden = true; });

  // ---------------- filters ----------------
  function applyFilters() {
    const { grupo: g, estagio: e, frente: fr, status: st } = activeFilters;
    const q = $("#f-busca").value.trim().toLowerCase();
    $$(".case").forEach((card) => {
      let ok = true;
      if (g && card.dataset.grupo !== g) ok = false;
      if (e && card.dataset.estagio !== e) ok = false;
      if (fr && card.dataset.frente !== fr) ok = false;
      if (st && card.dataset.status !== st) ok = false;
      if (q && !card.dataset.search.includes(q)) ok = false;
      card.classList.toggle("hidden", !ok);
    });
    syncStatTiles();
    updateFiltersActiveCount();
  }
  $("#f-busca").addEventListener("input", applyFilters);

  // filtros recolhíveis + contador de quantos estão ativos (aparece mesmo recolhido)
  function updateFiltersActiveCount() {
    const n = ["grupo", "estagio", "frente", "status"].filter((k) => activeFilters[k]).length;
    const el = $("#filters-active-count");
    if (el) { el.textContent = n; el.hidden = n === 0; }
  }
  const filtersToggle = $("#filters-toggle");
  const filtersBody = $("#filters-body");
  filtersToggle.addEventListener("click", () => {
    const open = filtersBody.hidden;
    filtersBody.hidden = !open;
    filtersToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  // ---------------- stats ----------------
  function updateStats() {
    const flowCases = CASES.filter((c) => caseFlow(c) === fluxoTestes());
    // os KPIs contam pelo consolidado — "Aprovado" aqui quer dizer aprovado nos dois níveis
    const counts = {};
    STATUS_GERAIS.forEach((st) => { counts[st] = 0; });
    flowCases.forEach((c) => { const st = statusGeral(c); counts[st] = (counts[st] || 0) + 1; });
    $("#stat-nt").textContent = counts["Não testado"];
    $("#stat-pend-op").textContent = counts["Pendente na operação"];
    $("#stat-pend-tec").textContent = counts["Pendente na técnica"];
    $("#stat-ok").textContent = counts["Aprovado"];
    $("#stat-bad").textContent = counts["Reprovado"];
    $("#stat-warn").textContent = counts["Bloqueado"];
    $("#stat-na").textContent = counts["N/A"];
    updatePresentCount();
  }

  // KPIs clicáveis: cada card de status filtra a lista (clicar de novo limpa).
  // Mantém os chips de Status em sincronia — são duas faces do mesmo filtro.
  function syncStatTiles() {
    $$("#stat-strip .stat").forEach((t) => t.classList.toggle("active", t.dataset.k === activeFilters.status));
  }
  $$("#stat-strip .stat").forEach((tile) => {
    tile.addEventListener("click", () => {
      const k = tile.dataset.k;
      activeFilters.status = activeFilters.status === k ? "" : k;
      $$("#chips-status .chip").forEach((b) => b.classList.toggle("active", b.dataset.val === activeFilters.status));
      applyFilters();
    });
  });

  // ---------------- flow tabs (Fluxo A / B / C) ----------------
  // Hoje todo o conteúdo é do Fluxo C. Fluxo A e B ficam separados como abas
  // "ainda não iniciadas" — quando começarem os testes, os casos ganham um
  // marcador de fluxo (campo `fluxo`) e caem na aba certa; por ora tudo cai em C.
  let currentFlow = "C";
  function caseFlow(c) { return c.fluxo || "C"; }
  // De qual fluxo são os testes que estão na tela: o da aba de fluxo do Dispatcher ou, quando a
  // aba aberta é a de um módulo com testes (catálogo: `testes_fluxo`, ex.: Financeiro), o do módulo.
  function fluxoTestes() {
    const m = currentModule !== "dispatcher" && MODULOS_AJUSTE.find((x) => x.key === currentModule);
    return (m && m.testes_fluxo) || currentFlow;
  }
  // "Projetos" também é uma aba de fluxo do Dispatcher (sem testes nem situações: só o
  // desenho do processo e as pendências); os outros são "Fluxo A/B/C". "Financeiro" não é aba
  // do Dispatcher: os testes dele moram na aba do módulo Financeiro (ver fluxoTestes).
  const FLOW_NOMES = { projetos: "Projetos", financeiro: "Financeiro" };
  const flowLabel = (flow) => FLOW_NOMES[flow] || "Fluxo " + flow;

  function setFlow(flow) {
    currentFlow = flow;
    $$(".flow-tab").forEach((t) => {
      const on = t.dataset.flow === flow;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    activeFilters.grupo = activeFilters.estagio = activeFilters.frente = activeFilters.status = "";
    const busca = $("#f-busca");
    if (busca) busca.value = "";
    render();
    loadActivities();
    if (typeof onFlowChangedForDiagrams === "function") onFlowChangedForDiagrams();
    if (typeof onFlowChangedForSituacoes === "function") onFlowChangedForSituacoes();
    ajustaVisoesDoFluxo();
  }
  $$(".flow-tab").forEach((t) => t.addEventListener("click", () => setFlow(t.dataset.flow)));

  // ---------------- carrossel de evidências (modo apresentação) ----------------
  const STATUS_CAP = { "Aprovado": "ok", "Reprovado": "bad", "Bloqueado": "warn", "N/A": "na", "Não testado": "nt",
                       "Pendente na operação": "part", "Pendente na técnica": "part" };
  const carState = { slides: [], i: 0 };

  function slideOf(c, s) {
    return {
      id: s.id, filename: s.filename, uploaded_by: s.uploaded_by, created_at: s.created_at,
      code: c.code, estagio: c.estagio, estagio_num: c.estagio_num, frente: c.frente,
      status: statusGeral(c),
      chamado: c.chamado,
    };
  }
  function cmpSlide(a, b) {
    const an = a.estagio_num == null ? 999 : a.estagio_num;
    const bn = b.estagio_num == null ? 999 : b.estagio_num;
    if (an !== bn) return an - bn;                     // ordena por estágio (01→12)
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    return a.id - b.id;                                 // e por ordem de upload dentro do caso
  }
  function flowShots(flow) {
    const slides = [];
    CASES.filter((c) => caseFlow(c) === flow).forEach((c) => {
      (c.screenshots || []).forEach((s) => slides.push(slideOf(c, s)));
    });
    return slides.sort(cmpSlide);
  }
  function caseShots(code) {
    const c = findCase(code);
    return c ? (c.screenshots || []).map((s) => slideOf(c, s)) : [];
  }

  function openCarousel(slides, startIndex, title) {
    carState.slides = slides;
    carState.i = Math.max(0, Math.min(startIndex || 0, slides.length - 1));
    $("#carousel-title").textContent = title;
    buildTrack();
    renderSlide();
    $("#carousel").hidden = false;
  }
  function closeCarousel() { $("#carousel").hidden = true; }

  function buildTrack() {
    const track = $("#carousel-track");
    track.innerHTML = carState.slides.map((s, i) =>
      `<button type="button" class="track-dot" data-i="${i}" title="${esc(s.estagio)}"><img src="/api/screenshots/${s.id}" alt="" loading="lazy"></button>`
    ).join("");
    $$(".track-dot", track).forEach((d) => d.addEventListener("click", () => { carState.i = parseInt(d.dataset.i, 10); renderSlide(); }));
  }

  function renderSlide() {
    const { slides, i } = carState;
    const img = $("#carousel-img");
    const empty = $("#carousel-empty");
    const prev = $("#carousel-prev"), next = $("#carousel-next");
    if (!slides.length) {
      empty.hidden = false; img.style.display = "none";
      $("#carousel-counter").textContent = "0 / 0";
      $("#carousel-caption").innerHTML = "";
      prev.disabled = next.disabled = true;
      return;
    }
    empty.hidden = true; img.style.display = "";
    const s = slides[i];
    img.src = `/api/screenshots/${s.id}`;
    img.alt = s.filename || "Evidência";
    $("#carousel-counter").textContent = `${i + 1} / ${slides.length}`;
    prev.disabled = i === 0;
    next.disabled = i === slides.length - 1;
    const stCode = STATUS_CAP[s.status] || "nt";
    const regBits = s.chamado ? "Chamado " + esc(s.chamado) : "";
    const metaBits = [
      `<span class="cap-code">${esc(s.code)}</span>`,
      s.uploaded_by ? "enviado por " + esc(s.uploaded_by) : "",
      s.created_at ? fmtWhen(s.created_at) : "",
    ].filter(Boolean).join(" · ");
    $("#carousel-caption").innerHTML =
      `<div class="cap-line">
        <span class="cap-stage">${esc(s.estagio)}</span>
        <span class="cap-tag">${esc(s.frente)}</span>
        <span class="cap-tag cap-status ${stCode}">${esc(s.status)}</span>
      </div>
      ${regBits ? `<div class="cap-reg">${regBits}</div>` : ""}
      <div class="cap-meta">${metaBits}</div>`;
    const dots = $$(".track-dot", $("#carousel-track"));
    dots.forEach((d, di) => d.classList.toggle("active", di === i));
    if (dots[i]) dots[i].scrollIntoView({ inline: "center", block: "nearest" });
  }

  function carNext() { if (carState.i < carState.slides.length - 1) { carState.i++; renderSlide(); } }
  function carPrev() { if (carState.i > 0) { carState.i--; renderSlide(); } }

  $("#carousel-next").addEventListener("click", carNext);
  $("#carousel-prev").addEventListener("click", carPrev);
  $("#carousel-close").addEventListener("click", closeCarousel);
  $("#carousel").addEventListener("click", (e) => { if (e.target.id === "carousel") closeCarousel(); });
  document.addEventListener("keydown", (e) => {
    if ($("#carousel").hidden) return;
    if (e.key === "Escape") closeCarousel();
    else if (e.key === "ArrowRight") carNext();
    else if (e.key === "ArrowLeft") carPrev();
  });

  $("#btn-present").addEventListener("click", () => {
    const slides = flowShots(fluxoTestes());
    if (!slides.length) { toast("Nenhum print anexado ainda neste fluxo."); return; }
    openCarousel(slides, 0, `Evidências — ${flowLabel(fluxoTestes())}`);
  });

  function updatePresentCount() {
    const n = flowShots(fluxoTestes()).length;
    const el = $("#present-count");
    if (el) el.textContent = n === 1 ? "1 print" : `${n} prints`;
    const btn = $("#btn-present");
    if (btn) btn.disabled = n === 0;
  }

  // ---------------- pauta da reunião ----------------
  // Abre a página /relatorio — tudo que ainda não está aprovado (pontos, testes
  // reprovados/bloqueados/não executados e ajustes pendentes), pronto pra
  // projetar na reunião semanal. Sem filtro de fluxo de propósito: a reunião é
  // uma só, e um estágio reprovado no Fluxo B precisa da mesma conversa que um
  // do Fluxo C. Quem quiser um fluxo isolado usa /relatorio?fluxo=C.
  $("#btn-pauta").addEventListener("click", () => {
    window.open("/relatorio", "_blank", "noopener");
  });

  // ---------------- exportar excel ----------------
  // Baixa o fluxo aberto no formato da planilha de acompanhamento (# / Estágio /
  // Problema encontrado / Ajuste solicitado / Status) — o servidor monta o .xlsx.
  $("#btn-export").addEventListener("click", () => {
    const url = `/api/export?fluxo=${encodeURIComponent(fluxoTestes())}`;
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(`Exportando ${flowLabel(fluxoTestes())}...`);
  });

  // ---------------- modal: criar / editar / excluir caso ----------------
  let editingCode = null;
  const modal = $("#case-modal");
  const form = $("#case-form");

  function openCaseModal(mode, code) {
    editingCode = mode === "edit" ? code : null;
    $("#modal-title").textContent = mode === "edit" ? "Editar teste" : "Novo teste";
    const codeEl = $("#modal-code");
    if (mode === "edit") {
      const c = findCase(code);
      if (!c) return;
      codeEl.textContent = c.code; codeEl.hidden = false;
      form.fluxo.value = caseFlow(c);
      form.grupo.value = c.grupo || "";
      form.prioridade.value = c.prioridade || "Média";
      form.estagio.value = c.estagio || "";
      form.frente.value = c.frente || "A definir";
      form.pre_condicao.value = c.pre_condicao || "";
      form.passos.value = c.passos || "";
      form.resultado_esperado.value = c.resultado_esperado || "";
      form.chamado.value = c.chamado || "";
    } else {
      form.reset();
      codeEl.hidden = true;
      form.fluxo.value = fluxoTestes();   // teste novo entra no fluxo que está aberto
      form.grupo.value = "Grupo C";
      form.prioridade.value = "Média";
      form.frente.value = "A definir";
    }
    modal.hidden = false;
    setTimeout(() => { try { form.estagio.focus(); } catch (e) {} }, 30);
  }
  function closeCaseModal() { modal.hidden = true; editingCode = null; }

  async function submitCaseForm(e) {
    e.preventDefault();
    const payload = {
      fluxo: form.fluxo.value,
      grupo: form.grupo.value.trim() || "Grupo C",
      prioridade: form.prioridade.value,
      estagio: form.estagio.value.trim(),
      frente: form.frente.value,
      pre_condicao: form.pre_condicao.value.trim(),
      passos: form.passos.value.trim(),
      resultado_esperado: form.resultado_esperado.value.trim(),
      chamado: form.chamado.value.trim(),
    };
    if (!payload.estagio) { toast("Informe o estágio.", true); return; }
    if (!payload.resultado_esperado) { toast("Informe o resultado esperado.", true); return; }
    const saveBtn = $("#modal-save");
    saveBtn.disabled = true;
    try {
      if (editingCode) {
        await api(`/api/cases/${encodeURIComponent(editingCode)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        toast("Teste atualizado");
      } else {
        await api("/api/cases", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        toast("Teste criado");
      }
      const targetFlow = payload.fluxo;
      await loadCases();
      // leva você pra onde o teste ficou: a aba do módulo (Financeiro) ou o fluxo do Dispatcher
      if (!irParaTestesDoModulo(targetFlow)) {
        if (currentModule !== "dispatcher") switchModule("dispatcher");
        setFlow(targetFlow);
      }
      closeCaseModal();
    } catch (err) {
      toast("Erro ao salvar: " + err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deleteCase(code) {
    if (!confirm(`Excluir o teste ${code}? Ele sai da lista (dá pra recriar depois).`)) return;
    try {
      await api(`/api/cases/${encodeURIComponent(code)}`, { method: "DELETE" });
      CASES = CASES.filter((c) => c.code !== code);
      render();
      toast("Teste excluído");
    } catch (err) {
      toast("Erro ao excluir: " + err.message, true);
    }
  }

  form.addEventListener("submit", submitCaseForm);
  $("#modal-close").addEventListener("click", closeCaseModal);
  $("#modal-cancel").addEventListener("click", closeCaseModal);
  modal.addEventListener("click", (e) => { if (e.target.id === "case-modal") closeCaseModal(); });
  $("#btn-add-case").addEventListener("click", () => openCaseModal("create"));
  $("#flow-empty-add").addEventListener("click", () => openCaseModal("create"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeCaseModal(); });

  // ---------------- pontos para reunião ----------------
  // Painel lateral fixo (aba na borda direita), aberto por cima de qualquer
  // módulo/view — independente de fluxo. Não precisa de caso de teste vinculado.
  let NOTES = [];
  let notesFlowFilter = "";   // "" = todos os fluxos

  async function loadNotes() {
    try {
      NOTES = await api(`/api/notas${notesFlowFilter ? "?fluxo=" + encodeURIComponent(notesFlowFilter) : ""}`);
    } catch (e) {
      NOTES = [];
    }
    updateNotesCount();
    renderNotesList();
  }

  function updateNotesCount() {
    const open = NOTES.filter((n) => !n.resolvido).length;
    const el = $("#pontos-tab-count");
    if (el) { el.textContent = open; el.hidden = open === 0; }
  }

  // O que a outra ponta respondeu e pra quando prometeram — anotado na pauta da
  // reunião (/relatorio) ou, no caso do ajuste, no próprio modal de edição.
  function retornoLinha(item) {
    const retorno = (item.retorno || "").trim();
    const prazo = (item.prazo || "").trim();
    if (!retorno && !prazo) return "";
    const dia = prazo ? `<b>Prazo ${esc(fmtDia(prazo))}</b>` : "";
    const sep = retorno && prazo ? " · " : "";
    return `<div class="retorno-linha-card"><span class="retorno-tag">Retorno do time</span>
      ${dia}${sep}${esc(retorno)}</div>`;
  }

  // "AAAA-MM-DD" -> "DD/MM/AAAA", sem passar por Date (que interpretaria como UTC
  // e podia voltar um dia no fuso do Brasil).
  function fmtDia(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || "");
  }

  function noteItem(n) {
    const state = n.resolvido ? "resolvido" : (n.cobrado ? "cobrado" : "pendente");
    return `<div class="note-item ${state}" data-id="${n.id}">
      <div class="note-head">
        <span class="tag note-flow">Fluxo ${esc(n.fluxo)}</span>
        ${n.estagio ? `<span class="tag note-stage">${esc(n.estagio)}</span>` : ""}
        <button type="button" class="note-del" title="Excluir ponto" aria-label="Excluir">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
      <div class="note-text">${esc(n.texto)}</div>
      <div class="note-flags">
        <label class="note-flag">
          <input type="checkbox" class="note-check-cobrado" ${n.cobrado ? "checked" : ""}>
          Já cobramos
        </label>
        <label class="note-flag">
          <input type="checkbox" class="note-check-resolvido" ${n.resolvido ? "checked" : ""}>
          Resolvido
        </label>
      </div>
      ${retornoLinha(n)}
      <div class="note-meta">${n.autor ? esc(n.autor) + " · " : ""}${fmtWhen(n.created_at)}${n.cobrado ? ` · cobrado ${fmtWhen(n.cobrado_em)}` : ""}${n.resolvido ? ` · resolvido ${fmtWhen(n.resolvido_em)}` : ""}</div>
    </div>`;
  }

  function renderNotesList() {
    const el = $("#notes-list");
    if (!el) return;
    if (!NOTES.length) {
      el.innerHTML = `<div class="notes-empty">Nenhum ponto anotado ainda${notesFlowFilter ? " neste fluxo" : ""}.</div>`;
      return;
    }
    el.innerHTML = NOTES.map(noteItem).join("");
    $$(".note-check-cobrado", el).forEach((chk) => {
      chk.addEventListener("change", () => toggleNote(chk.closest(".note-item").dataset.id, { cobrado: chk.checked }));
    });
    $$(".note-check-resolvido", el).forEach((chk) => {
      chk.addEventListener("change", () => toggleNote(chk.closest(".note-item").dataset.id, { resolvido: chk.checked }));
    });
    $$(".note-del", el).forEach((btn) => {
      btn.addEventListener("click", () => deleteNote(btn.closest(".note-item").dataset.id));
    });
  }

  async function toggleNote(id, patch) {
    try {
      const updated = await api(`/api/notas/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
      });
      const idx = NOTES.findIndex((n) => n.id === updated.id);
      if (idx >= 0) NOTES[idx] = updated;
      renderNotesList();
      updateNotesCount();
    } catch (e) { toast("Erro ao atualizar ponto: " + e.message, true); }
  }

  async function deleteNote(id) {
    try {
      await api(`/api/notas/${id}`, { method: "DELETE" });
      NOTES = NOTES.filter((n) => String(n.id) !== String(id));
      renderNotesList();
      updateNotesCount();
    } catch (e) { toast("Erro ao excluir ponto: " + e.message, true); }
  }

  $$("#pontos-chips-flow .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      notesFlowFilter = chip.dataset.flow;
      $$("#pontos-chips-flow .chip").forEach((c) => c.classList.toggle("active", c === chip));
      loadNotes();
    });
  });

  $("#notes-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("#notes-input");
    const estagioInput = $("#notes-estagio");
    const flowSelect = $("#notes-add-flow");
    const texto = input.value.trim();
    if (!texto) return;
    try {
      const created = await api("/api/notas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fluxo: flowSelect.value, texto, autor: testerName() || undefined,
          estagio: estagioInput.value.trim() || undefined,
        }),
      });
      if (!notesFlowFilter || notesFlowFilter === created.fluxo) NOTES.push(created);
      input.value = "";
      estagioInput.value = "";
      renderNotesList();
      updateNotesCount();
    } catch (err) { toast("Erro ao salvar ponto: " + err.message, true); }
  });

  const pontosFab = $("#pontos-fab");
  const pontosPanel = $("#pontos-panel");
  const pontosOverlay = $("#pontos-overlay");

  function openPontosPanel() {
    pontosPanel.hidden = false;
    pontosOverlay.hidden = false;
    pontosFab.setAttribute("aria-expanded", "true");
    pontosFab.classList.add("is-open");
    const flowSelect = $("#notes-add-flow");
    if (flowSelect) flowSelect.value = currentFlow;   // ponto novo entra no fluxo que está aberto
  }
  function closePontosPanel() {
    pontosPanel.hidden = true;
    pontosOverlay.hidden = true;
    pontosFab.setAttribute("aria-expanded", "false");
    pontosFab.classList.remove("is-open");
  }
  pontosFab.addEventListener("click", () => {
    if (pontosPanel.hidden) openPontosPanel(); else closePontosPanel();
  });
  $("#pontos-panel-close").addEventListener("click", closePontosPanel);
  pontosOverlay.addEventListener("click", closePontosPanel);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pontosPanel.hidden) closePontosPanel(); });

  // ---------------- fluxos (diagramas Mermaid) ----------------
  let currentView = "situacoes";     // "testes" | "fluxos" | "situacoes"
  let DIAGRAMS = [];
  let diagramsLoaded = false;
  const expandedDiagrams = new Set();   // ids dos diagramas abertos (recolhidos por padrão)
  const KIND_LABEL = { atual: "Como está hoje", ideal: "Como deveria funcionar" };
  let mermaidSeq = 0;

  // O Mermaid é carregado como módulo ES (CDN) e sinaliza quando pronto.
  function whenMermaid() {
    if (window.__mermaidReady && window.mermaid) return Promise.resolve(window.mermaid);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("Mermaid não carregou (sem conexão?)")), 8000);
      document.addEventListener("mermaid-ready", () => { clearTimeout(t); resolve(window.mermaid); }, { once: true });
    });
  }

  // O Mermaid mede cada caixa na hora de desenhar. A Roboto vem do Google Fonts (display=swap):
  // se o desenho é medido com a fonte de reserva (mais estreita) e a Roboto chega depois, o
  // texto passa da caixa e fica cortado ("Dúvida no valc"). Por isso o desenho espera a fonte
  // ficar pronta — com limite de tempo, pra uma rede lenta não segurar o diagrama.
  let fontesProntas = null;
  function aguardaFontes() {
    if (!fontesProntas) {
      const carrega = document.fonts && document.fonts.load
        ? Promise.all(["400 14px Roboto", "500 14px Roboto", "600 14px Roboto"]
            .map((f) => document.fonts.load(f, "Aáçã🔔").catch(() => null))).then(() => document.fonts.ready)
        : Promise.resolve();
      fontesProntas = Promise.race([carrega, new Promise((ok) => setTimeout(ok, 2500))]).catch(() => null);
    }
    return fontesProntas;
  }

  // Renderiza um código Mermaid dentro de um container. Mostra erro amigável se o
  // desenho estiver inválido, sem quebrar o resto da tela.
  async function renderMermaidInto(container, code) {
    const src = (code || "").trim();
    if (!src) { container.innerHTML = `<div class="diagram-preview-empty">Sem diagrama.</div>`; return; }
    let mermaid;
    try { mermaid = await whenMermaid(); }
    catch (e) { container.innerHTML = `<div class="diagram-error">${esc(e.message)}</div>`; return; }
    await aguardaFontes();
    await garanteAmbientes();
    const id = "mmd-" + (++mermaidSeq);
    try {
      const { svg } = await mermaid.render(id, src);
      container.innerHTML = svg;
      estilizaDiagrama(container);   // ator, início/fim e legenda
      applyView(container);   // mantém zoom/posição da tela cheia depois de redesenhar
    } catch (err) {
      const msg = (err && err.message ? err.message : String(err)).split("\n").slice(0, 6).join("\n");
      container.innerHTML = `<div class="diagram-error">⚠ Erro no diagrama:\n${esc(msg)}</div>`;
    }
  }

  // ---- acabamento visual dos fluxogramas ----
  // Roda depois de cada render. Não muda o código Mermaid guardado nem o editor: só marca
  // as caixas com classes (.fx-*) que o CSS usa, e injeta o degradê das pílulas de início/fim.
  //  · ator: o rótulo começa por "Técnico ·", "Tec.", "Operador", "Cliente" ou "Financeiro"
  //    (ignora um número de etapa na frente, tipo "03 · Tec. Aceitou") → cor do ator
  //  · início: caixa sem seta entrando; fim: caixa sem seta saindo → pílula
  const ATORES = {
    tec: { nome: "Técnico",    cor: "#0054ec", fundo: "#e8f0ff", texto: "#0b2e75" },
    opr: { nome: "Operador",   cor: "#9333ea", fundo: "#f3e8ff", texto: "#5b1699" },
    cli: { nome: "Cliente",    cor: "#0d9d6c", fundo: "#e7f8ef", texto: "#075e40" },
    fin: { nome: "Financeiro", cor: "#d6286f", fundo: "#ffe8f1", texto: "#8a1347" },
  };
  const ATOR_POR_PALAVRA = { tecnico: "tec", tec: "tec", operador: "opr", cliente: "cli", financeiro: "fin" };

  function atorDoRotulo(txt) {
    const t = (txt || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
      .replace(/^\d+\s*[·.\-:)]\s*/, "");
    const m = /^(tecnico|tec|operador|cliente|financeiro)\b/.exec(t);
    return m ? ATOR_POR_PALAVRA[m[1]] : null;
  }

  // ---------------- telinhas (protótipo de tela por etapa) ----------------
  // Cada caixa do fluxograma pode ter uma "telinha": um desenho simples, montado com blocos, que
  // mostra como a tela dessa etapa deveria ser. Aparece como selo na caixa e, na apresentação,
  // num painel ao lado do fluxo. É proposta (protótipo), não a tela real do sistema.
  let TELAS = [];   // todas, vindas de /api/diagramas-telas

  const telaDe = (diagId, noId) => TELAS.find((t) => t.diagrama_id === diagId && t.no_id === noId) || null;
  const telasDoDiagrama = (diagId) => TELAS.filter((t) => t.diagrama_id === diagId);
  async function loadTelas() {
    try { TELAS = await api("/api/diagramas-telas"); } catch (e) { TELAS = []; }
  }

  const TELA_BLOCOS = {
    topo:        { nome: "Barra de título",   dica: "Título da barra (ex.: Chamado #1234)" },
    texto:       { nome: "Texto",             dica: "Texto livre", multi: true },
    campo:       { nome: "Campo",             dica: "Rótulo: valor de exemplo" },
    botao:       { nome: "Botão",             dica: "Texto do botão" },
    botao2:      { nome: "Botão secundário",  dica: "Texto do botão" },
    status:      { nome: "Status",            dica: "Texto do status (ex.: Agendado)", cor: true },
    lista:       { nome: "Lista de cards",    dica: "Um card por linha:  Título | detalhe", multi: true },
    mapa:        { nome: "Mapa",              dica: "Endereço ou legenda do mapa" },
    notificacao: { nome: "Notificação",       dica: "Mensagem da notificação (push / WhatsApp)" },
    aviso:       { nome: "Aviso",             dica: "Texto do aviso", cor: true },
    abas:        { nome: "Abas",              dica: "Aba 1 | Aba 2 | Aba 3   (a primeira fica ativa)" },
    tabela:      { nome: "Tabela",            dica: "Uma linha por registro, colunas separadas por |   (a 1ª linha é o cabeçalho). Status colorido: {verde}Concluído  ·  {ambar}Pendente  ·  {vermelho}Atrasado  ·  {azul}Novo", multi: true },
    // blocos pensados pro sistema web
    menu:        { nome: "Menu lateral",      dica: "Item 1 | Item 2 | Item 3   (o primeiro fica ativo; na web vira a barra lateral)", web: true },
    kpis:        { nome: "Indicadores",       dica: "Uma linha por indicador:  Rótulo | valor   (opcional: | cor)  ex.: Atrasados | 3 | vermelho", multi: true, web: true },
    filtros:     { nome: "Filtros",           dica: "Cliente | Período | Status   (cada item vira um filtro)", web: true },
    formulario:  { nome: "Formulário",        dica: "Um campo por linha:  Rótulo: valor de exemplo   (na web fica em 2 colunas)", multi: true, web: true },
    cartao:      { nome: "Cartão",            dica: "A 1ª linha é o título; as demais, o conteúdo", multi: true, web: true },
    dialogo:     { nome: "Janela de confirmação", dica: "1ª linha = título · demais = texto · última começando com >  = botões:   > Cancelar | Confirmar", multi: true, web: true },
  };
  const TELA_CORES = [["azul", "Azul"], ["verde", "Verde"], ["ambar", "Âmbar"], ["vermelho", "Vermelho"]];
  const corTela = (b) => (TELA_CORES.some(([k]) => k === b.extra) ? b.extra : (b.tipo === "aviso" ? "ambar" : "azul"));

  // um bloco -> HTML (tudo escapado: o texto vem do usuário)
  function telaBlocoHtml(b) {
    const t = b.texto || "";
    const linhas = t.split("\n").map((l) => l.trim()).filter(Boolean);
    const partes = (l) => l.split("|").map((x) => x.trim());
    switch (b.tipo) {
      case "topo": return `<div class="tb tb-topo">${esc(t) || "&nbsp;"}</div>`;
      case "texto": return `<p class="tb tb-texto">${linhas.map(esc).join("<br>") || "&nbsp;"}</p>`;
      case "campo": {
        const i = t.indexOf(":");
        const rot = i >= 0 ? t.slice(0, i).trim() : t.trim(), val = i >= 0 ? t.slice(i + 1).trim() : "";
        return `<div class="tb tb-campo"><span class="tb-campo-rot">${esc(rot) || "Campo"}</span><div class="tb-input">${esc(val) || "&nbsp;"}</div></div>`;
      }
      case "botao": return `<div class="tb tb-botao">${esc(t) || "Botão"}</div>`;
      case "botao2": return `<div class="tb tb-botao tb-botao2">${esc(t) || "Botão"}</div>`;
      case "status": return `<div class="tb tb-statusrow"><span class="tb-status tb-c-${corTela(b)}">${esc(t) || "Status"}</span></div>`;
      case "lista": {
        const cards = (linhas.length ? linhas : ["Item | detalhe"]).map((l) => {
          const [tit, ...det] = partes(l);
          return `<div class="tb-card"><b>${esc(tit)}</b>${det.length ? `<span>${esc(det.join(" | "))}</span>` : ""}</div>`;
        });
        return `<div class="tb tb-lista">${cards.join("")}</div>`;
      }
      case "mapa": return `<div class="tb tb-mapa"><i class="tb-pin"></i>${t ? `<span class="tb-mapa-leg">${esc(t)}</span>` : ""}</div>`;
      case "notificacao": return `<div class="tb tb-notif"><i>🔔</i><span>${esc(t) || "Notificação"}</span></div>`;
      case "aviso": return `<div class="tb tb-aviso tb-c-${corTela(b)}">${esc(t) || "Aviso"}</div>`;
      case "abas": {
        const abas = partes(linhas[0] || "Aba 1 | Aba 2");
        return `<div class="tb tb-abas">${abas.map((a, i) => `<span class="${i === 0 ? "on" : ""}">${esc(a)}</span>`).join("")}</div>`;
      }
      case "tabela": {
        const rows = (linhas.length ? linhas : ["Coluna 1 | Coluna 2"]).map(partes);
        const [cab, ...corpo] = rows;
        // célula "{verde}Concluído" vira selo colorido (azul, verde, ambar, vermelho)
        const cel = (c) => {
          const m = /^\{(azul|verde|ambar|vermelho)\}\s*(.*)$/.exec(c);
          return m ? `<td><span class="tb-status tb-c-${m[1]}">${esc(m[2])}</span></td>` : `<td>${esc(c)}</td>`;
        };
        return `<div class="tb tb-tabela"><table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>` +
          `<tbody>${corpo.map((r) => `<tr>${r.map(cel).join("")}</tr>`).join("")}</tbody></table></div>`;
      }
      case "menu": {
        const itens = partes(linhas[0] || "Início | Chamados | Técnicos");
        return `<div class="tb tb-menu-m">${itens.map((a, i) => `<span class="${i === 0 ? "on" : ""}"><i></i>${esc(a)}</span>`).join("")}</div>`;   // no celular: barra de navegação
      }
      case "kpis": {
        const cards = (linhas.length ? linhas : ["Abertos | 12", "Concluídos | 48"]).map((l) => {
          const [rot, val, cor] = partes(l);
          const c = ["azul", "verde", "ambar", "vermelho"].includes(cor) ? cor : "azul";
          return `<div class="tb-kpi tb-k-${c}"><span>${esc(rot)}</span><b>${esc(val || "—")}</b></div>`;
        });
        return `<div class="tb tb-kpis">${cards.join("")}</div>`;
      }
      case "filtros": {
        const itens = partes(linhas[0] || "Cliente | Período | Status");
        return `<div class="tb tb-filtros"><span class="tb-busca">🔎 Buscar</span>${itens.map((f) => `<span class="tb-filtro">${esc(f)} <i>▾</i></span>`).join("")}</div>`;
      }
      case "formulario": {
        const campos = (linhas.length ? linhas : ["Campo 1: ", "Campo 2: "]).map((l) => {
          const i = l.indexOf(":");
          const rot = i >= 0 ? l.slice(0, i).trim() : l, val = i >= 0 ? l.slice(i + 1).trim() : "";
          return `<div class="tb-campo"><span class="tb-campo-rot">${esc(rot)}</span><div class="tb-input">${esc(val) || "&nbsp;"}</div></div>`;
        });
        return `<div class="tb tb-form">${campos.join("")}</div>`;
      }
      case "cartao": {
        const [tit, ...resto] = linhas.length ? linhas : ["Título do cartão"];
        return `<div class="tb tb-cartao"><b>${esc(tit)}</b>${resto.length ? `<p>${resto.map(esc).join("<br>")}</p>` : ""}</div>`;
      }
      case "dialogo": {
        const btnLinha = linhas.length && linhas[linhas.length - 1].startsWith(">") ? linhas.pop() : "";
        const [tit, ...resto] = linhas.length ? linhas : ["Confirmar ação?"];
        const bts = btnLinha ? partes(btnLinha.slice(1)).filter(Boolean) : [];
        return `<div class="tb tb-dialogo"><div class="tb-dialogo-caixa"><b>${esc(tit)}</b>${resto.length ? `<p>${resto.map(esc).join("<br>")}</p>` : ""}` +
          (bts.length ? `<div class="tb-dialogo-bts">${bts.map((b, i) => `<span class="${i === bts.length - 1 ? "pri" : ""}">${esc(b)}</span>`).join("")}</div>` : "") + `</div></div>`;
      }
      default: return "";
    }
  }

  // a tela inteira (moldura de celular ou de navegador + blocos)
  const WEB_LARGURA = 780;   // largura lógica da tela web; é reduzida (zoom) pra caber onde for mostrada
  function telaHtml(t) {
    const web = t.dispositivo === "web";
    const blocos = t.blocos || [];
    if (!web) {
      const corpo = blocos.map(telaBlocoHtml).join("");
      return `<div class="tela tela-c"><div class="tela-cel"><div class="tela-cel-topo"><span></span></div><div class="tela-corpo">${corpo}</div></div>` +
        `<div class="tela-tag">Protótipo · não é a tela real</div></div>`;
    }
    // web: o 1º "menu" vira a barra lateral; botões seguidos ficam lado a lado
    const iMenu = blocos.findIndex((b) => b.tipo === "menu");
    const iTopo = blocos.findIndex((b) => b.tipo === "topo");
    const menu = iMenu >= 0 ? blocos[iMenu] : null;
    const topo = iTopo >= 0 ? blocos[iTopo] : null;
    const resto = blocos.filter((_, i) => i !== iMenu && i !== iTopo);
    let corpo = "", grupo = [];
    const fechaGrupo = () => { if (grupo.length) { corpo += `<div class="tb tb-botoes">${grupo.join("")}</div>`; grupo = []; } };
    resto.forEach((b) => {
      if (b.tipo === "botao" || b.tipo === "botao2") grupo.push(telaBlocoHtml(b).replace('class="tb tb-botao', 'class="tb-botao'));
      else { fechaGrupo(); corpo += telaBlocoHtml(b); }
    });
    fechaGrupo();
    const lateral = menu
      ? `<nav class="tela-side">${(menu.texto || "").split("|").map((x) => x.trim()).filter(Boolean).map((a, i) => `<span class="${i === 0 ? "on" : ""}"><i></i>${esc(a)}</span>`).join("")}</nav>`
      : "";
    return `<div class="tela tela-w"><div class="tela-web" style="width:${WEB_LARGURA}px"><div class="tela-web-barra"><i></i><i></i><i></i><span>faiston.one</span></div>` +
      `<div class="tela-web-head"><span class="tela-web-logo">faiston</span><span class="tela-web-titulo">${esc(topo ? topo.texto : "")}</span><i class="tela-web-avatar"></i></div>` +
      `<div class="tela-web-shell">${lateral}<div class="tela-corpo">${corpo}</div></div></div>` +
      `<div class="tela-tag">Protótipo · não é a tela real</div></div>`;
  }

  // A tela web tem largura lógica fixa; reduz pra caber no espaço onde foi colocada (prévia, viewer, painel).
  function ajustaEscalaTelas(raiz) {
    (raiz || document).querySelectorAll(".tela-web").forEach((w) => {
      const pai = (w.closest(".tela") || {}).parentElement;
      let disp = 0;
      if (pai) {
        const cs = getComputedStyle(pai);
        disp = pai.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0) - 2;
      }
      w.style.zoom = disp > 40 ? String(Math.min(1, disp / WEB_LARGURA)) : "";
    });
  }

  // ---- onde o modal abre: em tela cheia nativa só o elemento em tela cheia é exibido, então o modal
  //      precisa estar dentro dele; ao fechar, volta pro body (o card pode ser redesenhado).
  function modalAbre(modal) { (fsEl || document.body).appendChild(modal); modal.hidden = false; }
  function modalFecha(modal) { modal.hidden = true; if (modal.parentNode !== document.body) document.body.appendChild(modal); }

  function diagramaIdDoCanvas(canvas) {
    if (canvas.dataset && canvas.dataset.canvas) return Number(canvas.dataset.canvas);
    if (canvas.id === "guia-diagrama-canvas") return guiaDiagramaAtivo;
    return null;
  }

  // texto da caixa (o que aparece no desenho), pra mostrar "Etapa: 03 · Tec. Aceitou"
  function rotuloDoNo(diagId, noId) {
    const canvas = document.querySelector(`.diagram-canvas[data-canvas="${diagId}"]`)
      || ($("#guia-diagrama-canvas") && guiaDiagramaAtivo === diagId ? $("#guia-diagrama-canvas") : null);
    const svg = canvas && canvas.querySelector(":scope > svg");
    const g = svg && svg.__fx && svg.__fx.nodes.get(noId);
    const txt = g && g.querySelector(".nodeLabel") ? g.querySelector(".nodeLabel").textContent.trim() : "";
    return txt || noId;
  }

  // ---- selo na caixa (SVG): clicar abre a tela grande
  function atualizaSelosTelas(canvas) {
    const svg = canvas.querySelector(":scope > svg");
    if (!svg || !svg.__fx) return;
    svg.querySelectorAll(".fx-tela-selo").forEach((e) => e.remove());
    const diagId = diagramaIdDoCanvas(canvas);
    if (diagId == null) return;
    const NS = "http://www.w3.org/2000/svg";
    svg.__fx.nodes.forEach((g, noId) => {
      const tela = telaDe(diagId, noId);
      if (!tela) return;
      let bb;
      try { bb = g.getBBox(); } catch (_) { return; }   // card recolhido: sem layout, tenta no próximo redesenho
      if (!bb.width) return;
      const losango = !!g.querySelector("polygon");
      // caixa: canto superior esquerdo; losango: meio da aresta superior esquerda
      const x = losango ? bb.x + bb.width * 0.27 : bb.x + 2, y = losango ? bb.y + bb.height * 0.27 : bb.y + 2;
      const sg = document.createElementNS(NS, "g");
      sg.setAttribute("class", "fx-tela-selo");
      sg.setAttribute("transform", `translate(${x} ${y})`);
      sg.innerHTML =
        `<title>Ver a tela desta etapa${tela.titulo ? ": " + tela.titulo.replace(/[<&]/g, "") : ""}</title>` +
        `<circle r="11" class="fx-tela-selo-bg"/>` +
        `<rect x="-3.6" y="-6.2" width="7.2" height="12.4" rx="1.6" class="fx-tela-selo-ic"/>` +
        `<line x1="-1.4" y1="4" x2="1.4" y2="4" class="fx-tela-selo-ic"/>`;
      sg.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      sg.addEventListener("click", (ev) => { ev.stopPropagation(); abreViewerTela(diagId, noId); });
      g.appendChild(sg);
    });
  }

  // ---- visualizador (tela grande)
  let viewerCtx = null;   // { diagId, noId }
  function abreViewerTela(diagId, noId) {
    const tela = telaDe(diagId, noId);
    if (!tela) return;
    viewerCtx = { diagId, noId };
    $("#tela-view-titulo").textContent = tela.titulo || "Tela da etapa";
    $("#tela-view-etapa").textContent = rotuloDoNo(diagId, noId);
    $("#tela-view-tela").innerHTML = telaHtml(tela);
    const leg = $("#tela-view-legenda");
    leg.textContent = tela.legenda || ""; leg.hidden = !tela.legenda;
    modalAbre($("#tela-viewer"));
    ajustaEscalaTelas($("#tela-view-tela"));
  }
  const fechaViewerTela = () => { modalFecha($("#tela-viewer")); viewerCtx = null; };
  $("#tela-view-close").addEventListener("click", fechaViewerTela);
  $("#tela-view-ok").addEventListener("click", fechaViewerTela);
  $("#tela-viewer").addEventListener("click", (e) => { if (e.target.id === "tela-viewer") fechaViewerTela(); });
  $("#tela-view-editar").addEventListener("click", () => {
    const c = viewerCtx; if (!c) return;
    fechaViewerTela();
    abreConstrutorTela(c.diagId, c.noId);
  });

  // ---- construtor
  const TELA_MODELOS = {
    "tec-chamado": { nome: "App do técnico — chamado", dispositivo: "celular", blocos: [
      { tipo: "topo", texto: "Chamado #1234" },
      { tipo: "status", texto: "Aguardando aceite", extra: "ambar" },
      { tipo: "texto", texto: "Instalação de ponto de rede\nAv. Paulista, 1000 · hoje, 14h" },
      { tipo: "mapa", texto: "Av. Paulista, 1000" },
      { tipo: "botao", texto: "Aceitar chamado" },
      { tipo: "botao2", texto: "Recusar" },
    ] },
    "tec-lista": { nome: "App do técnico — lista de chamados", dispositivo: "celular", blocos: [
      { tipo: "topo", texto: "Meus chamados" },
      { tipo: "abas", texto: "Abertos | Agendados | Concluídos" },
      { tipo: "lista", texto: "#1234 | Av. Paulista · hoje 14h\n#1235 | Rua Augusta · amanhã 09h\n#1236 | Rua Oscar Freire · sexta 10h" },
    ] },
    "tec-notif": { nome: "Notificação para o técnico", dispositivo: "celular", blocos: [
      { tipo: "notificacao", texto: "Novo chamado perto de você: Instalação de ponto de rede" },
      { tipo: "botao", texto: "Ver chamado" },
    ] },
    "web-painel": { nome: "Web — painel de chamados", dispositivo: "web", blocos: [
      { tipo: "topo", texto: "Dispatcher · Chamados" },
      { tipo: "menu", texto: "Chamados | Técnicos | Agenda | Relatórios | Configurações" },
      { tipo: "kpis", texto: "Abertos | 12\nEm atendimento | 8 | verde\nAguardando RAT | 5 | ambar\nAtrasados | 3 | vermelho" },
      { tipo: "filtros", texto: "Cliente | Período | Status | Região" },
      { tipo: "tabela", texto: "Chamado | Cliente | Técnico | Status\n#1234 | Cliente A | Carlos Lima | {verde}Em atendimento\n#1235 | Cliente B | — | {ambar}Buscando técnico\n#1236 | Cliente C | Ana Souza | {vermelho}Atrasado" },
      { tipo: "botao", texto: "Criar OS" },
      { tipo: "botao2", texto: "Exportar" },
    ] },
    "web-criar-os": { nome: "Web — criar OS (formulário)", dispositivo: "web", blocos: [
      { tipo: "topo", texto: "Dispatcher · Criar OS" },
      { tipo: "menu", texto: "Chamados | Técnicos | Agenda | Relatórios | Configurações" },
      { tipo: "formulario", texto: "Cliente: Cliente Exemplo\nTipo de serviço: Instalação de ponto de rede\nEndereço: Av. Paulista, 1000 — São Paulo\nPrazo: 3 dias úteis\nContato no local: Maria · (11) 90000-0000\nObservações: Levar escada" },
      { tipo: "botao", texto: "Criar OS" },
      { tipo: "botao2", texto: "Cancelar" },
    ] },
    "web-detalhe": { nome: "Web — detalhe do chamado", dispositivo: "web", blocos: [
      { tipo: "topo", texto: "Chamado #1234" },
      { tipo: "menu", texto: "Chamados | Técnicos | Agenda | Relatórios | Configurações" },
      { tipo: "abas", texto: "Resumo | Histórico | Evidências | RAT" },
      { tipo: "status", texto: "Em atendimento", extra: "verde" },
      { tipo: "cartao", texto: "Dados do chamado\nCliente A · Instalação de ponto de rede\nAv. Paulista, 1000 — São Paulo" },
      { tipo: "cartao", texto: "Técnico responsável\nCarlos Lima · chegou às 14h05" },
      { tipo: "botao", texto: "Acompanhamento concluído" },
    ] },
    "web-revisao": { nome: "Web — revisão da RAT", dispositivo: "web", blocos: [
      { tipo: "topo", texto: "Revisão da RAT · Chamado #1234" },
      { tipo: "menu", texto: "Chamados | Técnicos | Agenda | Relatórios | Configurações" },
      { tipo: "aviso", texto: "A RAT está aguardando revisão do operador.", extra: "ambar" },
      { tipo: "tabela", texto: "Item | Previsto | Executado | Situação\nPonto de rede | 4 | 4 | {verde}OK\nPatch cord | 4 | 3 | {vermelho}Divergente" },
      { tipo: "botao", texto: "Aprovar RAT" },
      { tipo: "botao2", texto: "Reprovar" },
      { tipo: "dialogo", texto: "Reprovar a RAT?\nO técnico será avisado e precisará corrigir.\n> Voltar | Reprovar" },
    ] },
  };

  const telaModal = $("#tela-modal");
  let telaSt = null;   // { diagId, noId, existe, dispositivo, titulo, legenda, blocos }

  const novoBloco = (tipo) => ({ tipo, texto: "", extra: TELA_BLOCOS[tipo].cor ? (tipo === "aviso" ? "ambar" : "azul") : null });

  function renderPreviaTela() {
    if (!telaSt) return;
    $(".tela-body").classList.toggle("tela-modo-web", telaSt.dispositivo === "web");   // dá mais largura à prévia web
    $("#tela-previa").innerHTML = telaHtml({ dispositivo: telaSt.dispositivo, blocos: telaSt.blocos });
    ajustaEscalaTelas($("#tela-previa"));
  }

  function renderBlocosTela() {
    const wrap = $("#tela-blocos");
    if (!telaSt.blocos.length) {
      wrap.innerHTML = `<div class="tela-vazio">Nenhum bloco ainda. Comece por um modelo ou adicione os blocos abaixo.</div>`;
      return;
    }
    wrap.innerHTML = telaSt.blocos.map((b, i) => {
      const def = TELA_BLOCOS[b.tipo];
      const campo = def.multi
        ? `<textarea rows="3" data-i="${i}" placeholder="${esc(def.dica)}">${esc(b.texto)}</textarea>`
        : `<input data-i="${i}" value="${esc(b.texto)}" placeholder="${esc(def.dica)}" maxlength="800">`;
      const cor = def.cor
        ? `<select class="tela-cor" data-i="${i}" aria-label="Cor">${TELA_CORES.map(([k, n]) => `<option value="${k}"${corTela(b) === k ? " selected" : ""}>${n}</option>`).join("")}</select>`
        : "";
      return `<div class="tela-bloco" data-i="${i}">
        <div class="tela-bloco-cab"><span class="tela-bloco-tipo">${esc(def.nome)}</span>${cor}
          <span class="tela-bloco-acoes">
            <button type="button" data-ac="up" data-i="${i}" title="Subir" ${i === 0 ? "disabled" : ""}>▲</button>
            <button type="button" data-ac="down" data-i="${i}" title="Descer" ${i === telaSt.blocos.length - 1 ? "disabled" : ""}>▼</button>
            <button type="button" data-ac="del" data-i="${i}" title="Remover bloco" class="del">✕</button>
          </span></div>${campo}</div>`;
    }).join("");
  }

  function abreConstrutorTela(diagId, noId) {
    const atual = telaDe(diagId, noId);
    // etapa do técnico → app (celular); as demais (operador, financeiro, sistema) → web
    const padrao = atorDoRotulo(rotuloDoNo(diagId, noId)) === "tec" ? "celular" : "web";
    telaSt = {
      diagId, noId, existe: !!atual,
      dispositivo: atual ? atual.dispositivo : padrao,
      titulo: atual ? atual.titulo || "" : "",
      legenda: atual ? atual.legenda || "" : "",
      blocos: atual ? atual.blocos.map((b) => ({ tipo: b.tipo, texto: b.texto || "", extra: b.extra || null })) : [],
    };
    $("#tela-modal-title").textContent = atual ? "Editar tela da etapa" : "Nova tela da etapa";
    $("#tela-modal-etapa").textContent = rotuloDoNo(diagId, noId);
    $("#tela-titulo").value = telaSt.titulo;
    $("#tela-legenda").value = telaSt.legenda;
    $("#tela-excluir").hidden = !atual;
    $$("#tela-modal .tela-disp button").forEach((b) => b.classList.toggle("on", b.dataset.disp === telaSt.dispositivo));
    // modelos e "copiar de outra etapa"
    const optModelos = (disp) => Object.entries(TELA_MODELOS).filter(([, m]) => m.dispositivo === disp)
      .map(([k, m]) => `<option value="${k}">${esc(m.nome)}</option>`).join("");
    $("#tela-modelo").innerHTML = `<option value="">Começar de um modelo…</option>` +
      `<optgroup label="Celular (app do técnico)">${optModelos("celular")}</optgroup>` +
      `<optgroup label="Web (sistema do operador)">${optModelos("web")}</optgroup>`;
    const outras = telasDoDiagrama(diagId).filter((t) => t.no_id !== noId);
    $("#tela-copiar").innerHTML = `<option value="">Copiar de outra etapa…</option>` +
      outras.map((t) => `<option value="${esc(t.no_id)}">${esc(rotuloDoNo(diagId, t.no_id))}</option>`).join("");
    $("#tela-copiar").hidden = !outras.length;
    renderBlocosTela();
    modalAbre(telaModal);
    renderPreviaTela();   // depois de abrir: com o modal oculto a largura medida é zero e a tela web não reduz
    setTimeout(() => $("#tela-titulo").focus(), 50);
  }

  // paleta
  const btnPaleta = ([tipo, d]) => `<button type="button" data-tipo="${tipo}">+ ${esc(d.nome)}</button>`;
  $("#tela-paleta").innerHTML =
    Object.entries(TELA_BLOCOS).filter(([, d]) => !d.web).map(btnPaleta).join("") +
    `<span class="tela-paleta-rot">Web</span>` +
    Object.entries(TELA_BLOCOS).filter(([, d]) => d.web).map(btnPaleta).join("");
  $("#tela-paleta").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tipo]");
    if (!b || !telaSt) return;
    telaSt.blocos.push(novoBloco(b.dataset.tipo));
    renderBlocosTela(); renderPreviaTela();
    const rows = $$("#tela-blocos .tela-bloco"); const last = rows[rows.length - 1];
    if (last) { last.scrollIntoView({ block: "nearest" }); const f = last.querySelector("input, textarea"); if (f) f.focus(); }
  });

  // edição dos blocos (delegação: digitar só atualiza a prévia, sem redesenhar os campos)
  $("#tela-blocos").addEventListener("input", (e) => {
    const i = Number(e.target.dataset.i);
    if (!telaSt || Number.isNaN(i) || !telaSt.blocos[i]) return;
    if (e.target.classList.contains("tela-cor")) telaSt.blocos[i].extra = e.target.value;
    else telaSt.blocos[i].texto = e.target.value;
    renderPreviaTela();
  });
  $("#tela-blocos").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ac]");
    if (!b || !telaSt) return;
    const i = Number(b.dataset.i), ac = b.dataset.ac, arr = telaSt.blocos;
    if (ac === "del") arr.splice(i, 1);
    else if (ac === "up" && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
    else if (ac === "down" && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
    renderBlocosTela(); renderPreviaTela();
  });

  $$("#tela-modal .tela-disp button").forEach((b) => b.addEventListener("click", () => {
    if (!telaSt) return;
    telaSt.dispositivo = b.dataset.disp;
    $$("#tela-modal .tela-disp button").forEach((x) => x.classList.toggle("on", x === b));
    renderPreviaTela();
  }));
  $("#tela-titulo").addEventListener("input", (e) => { if (telaSt) telaSt.titulo = e.target.value; });
  $("#tela-legenda").addEventListener("input", (e) => { if (telaSt) telaSt.legenda = e.target.value; });

  function substituiBlocosTela(origem) {
    if (telaSt.blocos.length && !confirm("Substituir os blocos atuais da tela?")) return false;
    telaSt.dispositivo = origem.dispositivo;
    telaSt.blocos = origem.blocos.map((b) => ({ tipo: b.tipo, texto: b.texto || "", extra: b.extra || null }));
    $$("#tela-modal .tela-disp button").forEach((x) => x.classList.toggle("on", x.dataset.disp === telaSt.dispositivo));
    renderBlocosTela(); renderPreviaTela();
    return true;
  }
  $("#tela-modelo").addEventListener("change", (e) => {
    const m = TELA_MODELOS[e.target.value];
    if (m && telaSt) { substituiBlocosTela(m); if (!telaSt.titulo) { telaSt.titulo = ""; } }
    e.target.value = "";
  });
  $("#tela-copiar").addEventListener("change", (e) => {
    const t = e.target.value && telaDe(telaSt.diagId, e.target.value);
    if (t && telaSt) substituiBlocosTela(t);
    e.target.value = "";
  });

  const fechaConstrutorTela = () => { modalFecha(telaModal); telaSt = null; };
  $("#tela-close").addEventListener("click", fechaConstrutorTela);
  $("#tela-cancelar").addEventListener("click", fechaConstrutorTela);
  telaModal.addEventListener("click", (e) => { if (e.target.id === "tela-modal") fechaConstrutorTela(); });

  function atualizaTelasDoDiagrama(diagId) {
    $$(".diagram-canvas, .guia-diagrama-canvas").forEach((cv) => {
      if (diagramaIdDoCanvas(cv) === diagId) atualizaSelosTelas(cv);
    });
  }

  $("#tela-salvar").addEventListener("click", async () => {
    if (!telaSt) return;
    const st = telaSt;
    const blocos = st.blocos.filter((b) => (b.texto || "").trim() || b.tipo === "mapa");
    if (!blocos.length) { toast("Adicione pelo menos um bloco com texto.", true); return; }
    const btn = $("#tela-salvar"); btn.disabled = true;
    try {
      const salva = await api(`/api/diagramas/${st.diagId}/telas/${encodeURIComponent(st.noId)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dispositivo: st.dispositivo, titulo: st.titulo, legenda: st.legenda,
          blocos: blocos.map((b) => ({ tipo: b.tipo, texto: b.texto || "", extra: b.extra || null })),
          atualizado_por: testerName() || undefined,
        }),
      });
      TELAS = TELAS.filter((t) => !(t.diagrama_id === salva.diagrama_id && t.no_id === salva.no_id)).concat(salva);
      fechaConstrutorTela();
      atualizaTelasDoDiagrama(st.diagId);
      toast("Tela salva");
    } catch (err) {
      toast("Erro ao salvar a tela: " + err.message, true);
    } finally { btn.disabled = false; }
  });

  $("#tela-excluir").addEventListener("click", async () => {
    if (!telaSt || !telaSt.existe) return;
    if (!confirm("Excluir a tela desta etapa?")) return;
    const st = telaSt;
    try {
      await api(`/api/diagramas/${st.diagId}/telas/${encodeURIComponent(st.noId)}`, { method: "DELETE" });
      TELAS = TELAS.filter((t) => !(t.diagrama_id === st.diagId && t.no_id === st.noId));
      fechaConstrutorTela();
      atualizaTelasDoDiagrama(st.diagId);
      toast("Tela excluída");
    } catch (err) {
      toast("Erro ao excluir a tela: " + err.message, true);
    }
  });

  // Esc fecha o modal aberto (e não sai da tela cheia junto)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#tela-viewer").hidden) { e.preventDefault(); fechaViewerTela(); }
    else if (!telaModal.hidden) { e.preventDefault(); fechaConstrutorTela(); }
  }, true);

  // ---------------- ambientes: chips da barra, gerenciador e redesenho ----------------
  // amostra do estilo de um ambiente (a mesma da legenda)
  const amostraAmb = (a) => {
    const P = paletaAmbiente(a.cor);
    return `<i class="fx-leg-amb fx-leg-amb-${a.estilo}" style="--c:${P.base};--t:${P.tinta};--g:linear-gradient(135deg,${P.escuro},${P.claro})"></i>`;
  };

  // chips "Onde acontece" da barra do editor (todos os cards re-desenham a lista ao mudar o catálogo)
  function chipsAmbientesHtml() {
    if (!AMBIENTES.length) return `<span class="amb-vazio">nenhum ambiente — crie em ⚙</span>`;
    return AMBIENTES.map((a) =>
      `<button type="button" class="inline-add-amb amb-chip" data-slug="${esc(a.slug)}" title="Adicionar uma etapa em: ${esc(a.nome)}">${amostraAmb(a)}<span>${esc(a.nome)}</span></button>`).join("");
  }
  function atualizaChipsAmbientes() {
    $$(".amb-chips").forEach((el) => { el.innerHTML = chipsAmbientesHtml(); });
  }

  // redesenha os fluxogramas abertos (o catálogo mudou). Quem está em edição inline é redesenhado no lugar.
  function redesenhaTodosDiagramas() {
    $$(".diagram").forEach((art) => {
      const canvas = art.querySelector(".diagram-canvas");
      if (!canvas || !canvas.dataset.rendered) return;
      const id = Number(art.dataset.id), st = inlineState.get(id);
      if (st) { renderInlineCanvas(art, st); return; }
      const d = DIAGRAMS.find((x) => x.id === id);
      if (d) renderMermaidInto(canvas, d.mermaid);
    });
    if (typeof desenharDiagramaDoGuia === "function" && $("#guia-diagrama-canvas") && !$("#guia-modal").hidden) desenharDiagramaDoGuia();
  }

  const ambModal = $("#amb-modal");
  let ambSt = null;   // cópia de trabalho do catálogo: [{slug|null, nome, cor, estilo}]

  // quantos diagramas carregados usam o ambiente (a classe amb_<slug> aparece no código)
  const usosDoAmbiente = (slug) => {
    const re = new RegExp(`\\bamb_${slug}\\b`);
    return { diagramas: DIAGRAMS.filter((d) => re.test(d.mermaid || "")).length };
  };

  function renderAmbLista() {
    const wrap = $("#amb-lista");
    if (!ambSt.length) { wrap.innerHTML = `<div class="tela-vazio">Nenhum ambiente. Crie o primeiro abaixo.</div>`; return; }
    wrap.innerHTML = ambSt.map((a, i) => `
      <div class="amb-linha" data-i="${i}">
        <span class="amb-amostra">${amostraAmb(a)}</span>
        <input class="amb-nome" data-i="${i}" value="${esc(a.nome)}" maxlength="40" placeholder="Nome (ex.: Faiston One)" aria-label="Nome do ambiente">
        <input class="amb-cor" type="color" data-i="${i}" value="${esc(a.cor)}" aria-label="Cor">
        <select class="amb-estilo" data-i="${i}" aria-label="Estilo">${AMBIENTE_ESTILOS.map(([k, n]) => `<option value="${k}"${a.estilo === k ? " selected" : ""}>${n}</option>`).join("")}</select>
        <span class="amb-acoes">
          <button type="button" data-ac="up" data-i="${i}" title="Subir" ${i === 0 ? "disabled" : ""}>▲</button>
          <button type="button" data-ac="down" data-i="${i}" title="Descer" ${i === ambSt.length - 1 ? "disabled" : ""}>▼</button>
          <button type="button" data-ac="del" data-i="${i}" title="Excluir ambiente" class="del">✕</button>
        </span>
      </div>`).join("");
  }

  function abreGerenciadorAmbientes() {
    ambSt = AMBIENTES.map((a) => ({ ...a }));
    renderAmbLista();
    modalAbre(ambModal);
  }
  const fechaGerenciadorAmbientes = () => { modalFecha(ambModal); ambSt = null; };
  $("#amb-close").addEventListener("click", fechaGerenciadorAmbientes);
  $("#amb-cancelar").addEventListener("click", fechaGerenciadorAmbientes);
  ambModal.addEventListener("click", (e) => { if (e.target.id === "amb-modal") fechaGerenciadorAmbientes(); });

  // edição por delegação: digitar/escolher só atualiza a amostra, sem redesenhar a lista (o foco não se perde)
  const ambCampo = (e) => {
    const i = Number(e.target.dataset.i);
    if (!ambSt || Number.isNaN(i) || !ambSt[i]) return;
    if (e.target.classList.contains("amb-nome")) ambSt[i].nome = e.target.value;
    else if (e.target.classList.contains("amb-cor")) ambSt[i].cor = e.target.value;
    else if (e.target.classList.contains("amb-estilo")) ambSt[i].estilo = e.target.value;
    else return;
    const am = e.target.closest(".amb-linha").querySelector(".amb-amostra");
    if (am) am.innerHTML = amostraAmb(ambSt[i]);
  };
  $("#amb-lista").addEventListener("input", ambCampo);
  $("#amb-lista").addEventListener("change", ambCampo);
  $("#amb-lista").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ac]");
    if (!b || !ambSt) return;
    const i = Number(b.dataset.i), ac = b.dataset.ac;
    if (ac === "del") {
      const a = ambSt[i];
      if (a.slug) {
        const u = usosDoAmbiente(a.slug);
        if (u.diagramas && !confirm(`"${a.nome}" está em ${u.diagramas} diagrama(s). As caixas continuam no fluxograma, mas perdem a cor e o estilo. Excluir mesmo?`)) return;
      }
      ambSt.splice(i, 1);
    } else if (ac === "up" && i > 0) [ambSt[i - 1], ambSt[i]] = [ambSt[i], ambSt[i - 1]];
    else if (ac === "down" && i < ambSt.length - 1) [ambSt[i + 1], ambSt[i]] = [ambSt[i], ambSt[i + 1]];
    renderAmbLista();
  });
  const CORES_NOVAS = ["#0054ec", "#0d9d6c", "#ea580c", "#7c3aed", "#d6286f", "#0e7490", "#b45309", "#64748b"];
  $("#amb-novo").addEventListener("click", () => {
    if (!ambSt) return;
    if (ambSt.length >= 24) { toast("Máximo de 24 ambientes.", true); return; }
    ambSt.push({ slug: null, nome: "", cor: CORES_NOVAS[ambSt.length % CORES_NOVAS.length], estilo: "pilula" });
    renderAmbLista();
    const ult = $$("#amb-lista .amb-nome").pop(); if (ult) ult.focus();
  });

  // identificador estável (vai no código do diagrama): a partir do nome, único, só [a-z0-9_]
  const slugDe = (nome, usados) => {
    let base = (nome || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24) || "ambiente";
    let s = base, n = 2;
    while (usados.has(s)) s = `${base}_${n++}`;
    return s;
  };

  $("#amb-salvar").addEventListener("click", async () => {
    if (!ambSt) return;
    const nomes = new Set();
    for (const a of ambSt) {
      const nm = (a.nome || "").trim();
      if (!nm) { toast("Todo ambiente precisa de um nome.", true); return; }
      if (nomes.has(nm.toLowerCase())) { toast(`Há dois ambientes chamados "${nm}".`, true); return; }
      nomes.add(nm.toLowerCase());
    }
    const usados = new Set(ambSt.filter((a) => a.slug).map((a) => a.slug));
    const itens = ambSt.map((a) => {
      const slug = a.slug || slugDe(a.nome, usados);
      usados.add(slug);
      return { slug, nome: a.nome.trim(), cor: a.cor, estilo: a.estilo };
    });
    const btn = $("#amb-salvar"); btn.disabled = true;
    try {
      const r = await api("/api/diagramas-ambientes", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itens, atualizado_por: testerName() || undefined }),
      });
      AMBIENTES = r.itens || [];
      fechaGerenciadorAmbientes();
      atualizaChipsAmbientes();
      redesenhaTodosDiagramas();
      toast("Ambientes salvos");
    } catch (err) {
      toast("Erro ao salvar os ambientes: " + err.message, true);
    } finally { btn.disabled = false; }
  });

  // ---- apresentação passo a passo ----
  // O fluxo vai aparecendo na ordem real: a cada passo entra um "nível" (as caixas à mesma distância
  // do início — os ramos de uma decisão aparecem juntos) e as setas que ficam completas, desenhadas
  // do início ao fim. Setas de retorno (loops) aparecem quando as duas pontas já estão na tela.
  const PLAY_VEL = [0.5, 1, 2];
  const PLAY_BASE_MS = 1400;

  function planoApresentacao(fx) {
    if (fx.plano) return fx.plano;
    const ids = [...fx.nodes.keys()];
    const recebe = new Set(fx.arestas.filter((a) => a.de !== a.para).map((a) => a.para));
    let fontes = ids.filter((i) => !recebe.has(i));
    if (!fontes.length) fontes = ids.slice(0, 1);
    const dist = new Map(fontes.map((f) => [f, 0]));
    const fila = [...fontes];
    while (fila.length) {
      const u = fila.shift();
      fx.arestas.forEach((a) => { if (a.de === u && !dist.has(a.para)) { dist.set(a.para, dist.get(u) + 1); fila.push(a.para); } });
    }
    const max = Math.max(0, ...dist.values());
    ids.forEach((i) => { if (!dist.has(i)) dist.set(i, max + 1); });   // o que o início não alcança entra por último
    const niveis = Math.max(...dist.values()) + 1;
    // uma seta fica completa quando as duas pontas estão na tela
    const passoDaSeta = (a) => Math.max(dist.get(a.de), dist.get(a.para));
    fx.plano = { dist, niveis, passoDaSeta };
    return fx.plano;
  }

  function aplicaPasso(canvas, passo, anima, enquadrar) {
    if (enquadrar === undefined) enquadrar = anima;
    const svg = canvas.querySelector(":scope > svg");
    const st = canvas.__play;
    if (!svg || !svg.__fx || !st) return;
    const fx = svg.__fx, plano = planoApresentacao(fx);
    st.step = Math.max(-1, Math.min(plano.niveis - 1, passo));
    svg.classList.add("fx-play");
    fx.nodes.forEach((g, id) => {
      const d = plano.dist.get(id);
      g.classList.toggle("fx-shown", d <= st.step);
      g.classList.toggle("fx-current", d === st.step);
    });
    fx.arestas.forEach((a) => {
      const ps = plano.passoDaSeta(a);
      const mostra = ps <= st.step;
      const nova = anima && ps === st.step;
      a.path.classList.toggle("fx-shown", mostra);
      if (a.rotulo) a.rotulo.classList.toggle("fx-shown", mostra);
      a.path.classList.remove("fx-draw");
      a.path.style.removeProperty("marker-end");
      if (nova) {
        // a ponta da seta só aparece quando a linha termina de ser desenhada
        a.path.setAttribute("pathLength", "1");
        a.path.style.setProperty("marker-end", "none");
        void a.path.getBoundingClientRect();   // reinicia a animação
        a.path.classList.add("fx-draw");
        setTimeout(() => {   // terminou de desenhar: devolve a ponta da seta e o estilo normal (tracejado, "correr")
          if (!a.path.classList.contains("fx-draw")) return;
          a.path.style.removeProperty("marker-end");
          a.path.classList.remove("fx-draw");
        }, 520);
      }
    });
    atualizaBarra(canvas);
    atualizaPainelTela(canvas);
    if (enquadrar && st.step >= 0) enquadraPasso(canvas, svg);
  }

  // Painel da telinha: mostra a tela da etapa mais recente que já apareceu (e tenha tela). Se várias
  // caixas do mesmo passo têm tela (ramos de uma decisão), vira abas.
  function atualizaPainelTela(canvas) {
    const el = canvas.closest(".diagram, .guia-diagrama-wrap");
    const painel = el && el.querySelector(".fs-tela-panel");
    if (!painel) return;
    const st = canvas.__play, svg = canvas.querySelector(":scope > svg");
    const diagId = diagramaIdDoCanvas(canvas);
    const lista = diagId == null ? [] : telasDoDiagrama(diagId);
    if (!st || !st.aberto || !svg || !svg.__fx || !lista.length) { painel.hidden = true; painel.innerHTML = ""; return; }
    const fx = svg.__fx, plano = planoApresentacao(fx);
    painel.hidden = false;
    const alcancadas = lista.filter((t) => fx.nodes.has(t.no_id) && plano.dist.get(t.no_id) <= st.step);
    if (!alcancadas.length) {
      painel.innerHTML = `<div class="fs-tela-vazio">A tela de cada etapa aparece aqui conforme o fluxo avança.</div>`;
      return;
    }
    const nivel = Math.max(...alcancadas.map((t) => plano.dist.get(t.no_id)));
    const grupo = alcancadas.filter((t) => plano.dist.get(t.no_id) === nivel);
    const sel = grupo.find((t) => t.no_id === st.telaSel) || grupo[0];
    st.telaSel = sel.no_id;
    const rot = (t) => { const g = fx.nodes.get(t.no_id); const n = g && g.querySelector(".nodeLabel"); return (n && n.textContent.trim()) || t.no_id; };
    painel.classList.toggle("fs-tela-web", sel.dispositivo === "web");   // tela web precisa de mais largura pra ser legível
    painel.innerHTML =
      `<div class="fs-tela-cab"><span class="fs-tela-passo">Etapa ${nivel + 1}</span><span class="fs-tela-nome">${esc(rot(sel))}</span></div>` +
      (grupo.length > 1 ? `<div class="fs-tela-abas">${grupo.map((t) => `<button type="button" data-no="${esc(t.no_id)}" class="${t === sel ? "on" : ""}">${esc(rot(t))}</button>`).join("")}</div>` : "") +
      `<button type="button" class="fs-tela-corpo" title="Ver a tela em tamanho grande">${telaHtml(sel)}</button>` +
      (sel.titulo ? `<div class="fs-tela-titulo">${esc(sel.titulo)}</div>` : "") +
      (sel.legenda ? `<p class="fs-tela-legenda">${esc(sel.legenda)}</p>` : "");
    ajustaEscalaTelas(painel);
    painel.querySelectorAll(".fs-tela-abas button").forEach((b) => b.addEventListener("click", () => { st.telaSel = b.dataset.no; atualizaPainelTela(canvas); }));
    painel.querySelector(".fs-tela-corpo").addEventListener("click", () => abreViewerTela(diagId, sel.no_id));
  }

  // Câmera da apresentação: enquadra só o que já apareceu (caixas + setas), com zoom limitado pra o
  // texto continuar legível. Conforme o fluxo cresce a câmera se afasta, até mostrar tudo acima da barra.
  const CAM_ZOOM_MAX = 2.4, CAM_ZOOM_MIN = 0.5, CAM_MARGEM = 48, CAM_RESERVA_BAIXO = 70;   // reserva = altura da barra de controles
  function enquadraPasso(canvas, svg) {
    const fx = svg.__fx;
    // medir no meio de uma transição anterior dá posições falsas: assenta a câmera no destino atual primeiro
    svg.style.transition = "none";
    applyView(canvas);
    void svg.getBoundingClientRect();
    const vis = [...fx.nodes.values()].filter((g) => g.classList.contains("fx-shown"))
      .concat(fx.arestas.map((a) => a.path).filter((pa) => pa.classList.contains("fx-shown")));
    if (!vis.length) return;
    const rs = vis.map((e) => e.getBoundingClientRect());
    const L = Math.min(...rs.map((r) => r.left)), R = Math.max(...rs.map((r) => r.right));
    const T = Math.min(...rs.map((r) => r.top)), B = Math.max(...rs.map((r) => r.bottom));
    const bw = Math.max(1, R - L), bh = Math.max(1, B - T);
    const c = canvas.getBoundingClientRect();
    const v = views.get(canvas) || { k: 1, x: 0, y: 0 };
    const sr = svg.getBoundingClientRect();
    const ox = sr.left - v.x, oy = sr.top - v.y;               // onde o svg ficaria sem o transform
    const util = c.height - 2 * CAM_MARGEM - CAM_RESERVA_BAIXO;   // altura livre acima da barra de controles
    const el = canvas.closest(".diagram, .guia-diagrama-wrap");
    const painel = el && el.querySelector(".fs-tela-panel");
    const resDir = painel && !painel.hidden ? painel.offsetWidth + 24 : 0;   // o painel da tela ocupa a direita
    const larg = c.width - 2 * CAM_MARGEM - resDir;
    const f = Math.min(larg / bw, util / bh);
    const k2 = Math.min(CAM_ZOOM_MAX, Math.max(CAM_ZOOM_MIN, v.k * f));
    // ponto do desenho (coordenadas locais) que está no centro do que apareceu
    const lx = ((L + R) / 2 - ox - v.x) / v.k, ly = ((T + B) / 2 - oy - v.y) / v.k;
    const alvoX = c.left + CAM_MARGEM + larg / 2, alvoY = c.top + CAM_MARGEM + util / 2;
    views.set(canvas, { k: k2, x: alvoX - ox - lx * k2, y: alvoY - oy - ly * k2 });
    void svg.getBoundingClientRect();   // fixa o ponto de partida antes de ligar a transição
    svg.style.transition = "transform .6s cubic-bezier(.4,0,.2,1)";
    applyView(canvas);
    clearTimeout(svg.__camT);
    svg.__camT = setTimeout(() => { svg.style.transition = ""; }, 650);
    updateZoomLabel(canvas.closest(".diagram, .guia-diagrama-wrap") || canvas);
  }

  function atualizaBarra(canvas) {
    const el = canvas.closest(".diagram, .guia-diagrama-wrap");
    const st = canvas.__play;
    const svg = canvas.querySelector(":scope > svg");
    if (!el || !st || !svg || !svg.__fx) return;
    const total = planoApresentacao(svg.__fx).niveis;
    const cnt = el.querySelector(".fs-play-count");
    if (cnt) cnt.textContent = st.step < 0 ? `— / ${total}` : `${st.step + 1} / ${total}`;
    const main = el.querySelector(".fs-play-main");
    if (main) main.textContent = st.playing ? "⏸" : "▶";
    const sp = el.querySelector(".fs-play-speed");
    if (sp) sp.textContent = PLAY_VEL[st.vel] + "×";
    el.querySelector('[data-p="prev"]')?.toggleAttribute("disabled", st.step < 0);
    el.querySelector('[data-p="next"]')?.toggleAttribute("disabled", st.step >= total - 1);
  }

  function pausaApresentacao(canvas) {
    const st = canvas.__play;
    if (!st) return;
    clearTimeout(st.timer);
    st.playing = false;
    atualizaBarra(canvas);
  }

  function tocaApresentacao(canvas) {
    const st = canvas.__play;
    const svg = canvas.querySelector(":scope > svg");
    if (!st || !svg || !svg.__fx) return;
    const total = planoApresentacao(svg.__fx).niveis;
    if (st.step >= total - 1) { views.delete(canvas); applyView(canvas); aplicaPasso(canvas, -1, false); st.manual = false; }   // já terminou: recomeça do zero
    st.playing = true;
    const proximo = () => {
      if (!st.playing) return;
      if (st.step >= total - 1) { pausaApresentacao(canvas); return; }
      aplicaPasso(canvas, st.step + 1, true, !st.manual);
      if (st.step >= total - 1) { pausaApresentacao(canvas); return; }
      st.timer = setTimeout(proximo, PLAY_BASE_MS / PLAY_VEL[st.vel]);
    };
    clearTimeout(st.timer);
    proximo();
  }

  function ligaApresentacao(el, canvas) {
    if (el.classList.contains("editing")) { toast("Conclua a edição pra apresentar o fluxo.", true); return false; }
    const st = canvas.__play || (canvas.__play = { step: -1, playing: false, vel: 1, timer: null, aberto: false, manual: false });
    st.aberto = true; st.manual = false;
    views.delete(canvas);
    el.classList.add("fx-presenting");
    const b = el.querySelector(".fs-play-btn");
    if (b) { b.setAttribute("aria-pressed", "true"); b.textContent = "✕ Sair da apresentação"; }
    aplicaPasso(canvas, -1, false);
    tocaApresentacao(canvas);
    return true;
  }

  function desligaApresentacao(el, canvas) {
    const st = canvas && canvas.__play;
    if (st) { clearTimeout(st.timer); st.playing = false; st.aberto = false; st.step = -1; }
    el.classList.remove("fx-presenting");
    const painel = el.querySelector(".fs-tela-panel");
    if (painel) { painel.hidden = true; painel.innerHTML = ""; }
    const b = el.querySelector(".fs-play-btn");
    if (b) { b.setAttribute("aria-pressed", "false"); b.textContent = "🎬 Apresentar"; }
    const svg = canvas && canvas.querySelector(":scope > svg");
    if (svg) {
      svg.classList.remove("fx-play");
      svg.querySelectorAll(".fx-shown, .fx-current, .fx-draw").forEach((e) => e.classList.remove("fx-shown", "fx-current", "fx-draw"));
      svg.querySelectorAll(".edgePaths path").forEach((p) => p.style.removeProperty("marker-end"));
    }
  }

  // ---- destaque ao passar o mouse ----
  // Caixa sob o mouse + quem entra e quem sai dela (e as setas entre elas); o resto esmaece.
  // Só nas telas de leitura: com a edição inline ligada o hover é do editor.
  function destacaVizinhos(svg, id) {
    const fx = svg.__fx;
    if (!fx || !fx.nodes.has(id)) return;
    const on = new Set([id]);
    fx.arestas.forEach((a) => { if (a.de === id) on.add(a.para); if (a.para === id) on.add(a.de); });
    fx.nodes.forEach((g, nid) => { g.classList.toggle("fx-on", on.has(nid)); g.classList.toggle("fx-hot", nid === id); });
    fx.arestas.forEach((a) => {
      const liga = a.de === id || a.para === id;
      a.path.classList.toggle("fx-on", liga);
      if (a.rotulo) a.rotulo.classList.toggle("fx-on", liga);
    });
    svg.classList.add("fx-focus");
  }

  function limpaDestaque(svg) {
    if (!svg || !svg.classList.contains("fx-focus")) return;
    svg.classList.remove("fx-focus");
    svg.querySelectorAll(".fx-on, .fx-hot").forEach((e) => e.classList.remove("fx-on", "fx-hot"));
  }

  function ligaDestaque(container) {
    if (container.dataset.fxHover) return;   // o canvas é o mesmo a cada redesenho: liga uma vez só
    container.dataset.fxHover = "1";
    const emEdicao = () => !!container.closest(".diagram.editing") || container.classList.contains("panning");
    container.addEventListener("mouseover", (ev) => {
      const svg = container.querySelector(":scope > svg");
      if (!svg) return;
      if (emEdicao() || svg.classList.contains("fx-play")) { limpaDestaque(svg); return; }
      const g = ev.target.closest && ev.target.closest("g.node");
      const id = g && inlineNodeId(g);
      if (id) destacaVizinhos(svg, id); else limpaDestaque(svg);
    });
    container.addEventListener("mouseleave", () => limpaDestaque(container.querySelector(":scope > svg")));
  }

  function estilizaDiagrama(container) {
    const svg = container.querySelector(":scope > svg");
    if (!svg) return;
    const nodes = new Map();   // id do Mermaid -> <g>
    svg.querySelectorAll("g.node").forEach((g) => {
      const id = inlineNodeId(g);
      if (id) nodes.set(id, g);
    });
    if (!nodes.size) return;

    // graus de entrada/saída pelas setas visíveis (id do tipo "L_origem_destino_0")
    const entra = new Set(), sai = new Set();
    const rotulos = new Map();   // data-id da seta -> <g.edgeLabel>
    svg.querySelectorAll(".edgeLabels .edgeLabel .label[data-id]").forEach((l) => rotulos.set(l.dataset.id, l.closest(".edgeLabel")));
    const arestas = [];          // { de, para, path, rotulo } — base do destaque ao passar o mouse
    svg.querySelectorAll(".edgePaths path[data-id]").forEach((path) => {
      if (/invisible/.test(path.getAttribute("class") || "")) return;   // elo "~~~" do lado a lado
      const m = /^L_(.+)_\d+$/.exec(path.dataset.id || "");
      if (!m) return;
      const partes = m[1].split("_");
      for (let i = 1; i < partes.length; i++) {      // ids podem ter "_": acha o corte em que os dois lados existem
        const de = partes.slice(0, i).join("_"), para = partes.slice(i).join("_");
        if (nodes.has(de) && nodes.has(para)) {
          sai.add(de); entra.add(para);
          arestas.push({ de, para, path, rotulo: rotulos.get(path.dataset.id) || null });
          break;
        }
      }
    });
    svg.__fx = { nodes, arestas };
    atualizaSelosTelas(container);
    ligaDestaque(container);
    // redesenhou no meio da apresentação (zoom na edição, tamanho da tela…): reaplica o passo atual
    if (container.__play && container.__play.aberto) aplicaPasso(container, container.__play.step, false);

    const gradId = svg.id + "-fx";
    const grads = new Map();   // degradês que este desenho usa: sufixo ("s", "e", "p-<cor>", "a-<slug>") -> [cor inicial, cor final]
    const usados = new Set();
    const ambUsados = new Set();   // slugs dos ambientes que aparecem (pra legenda)
    nodes.forEach((g, id) => {
      const rect = g.querySelector(":scope > rect.basic.label-container, :scope > rect.label-container");
      const cls = g.classList;
      const comum = rect && cls.contains("default") && !cls.contains("botao")
        && ![...cls].some((c) => /^notif/.test(c));
      if (!comum) return;
      cls.add("fx-step");
      const h = parseFloat(rect.getAttribute("height")) || 0;
      // pílula: raio = meia altura, com teto pra não espremer o texto de caixas altas
      const pilula = (suf, a, b) => {
        const r = Math.min(h / 2, 18);
        rect.style.setProperty("rx", r + "px"); rect.style.setProperty("ry", r + "px");
        rect.style.setProperty("fill", `url(#${gradId}-${suf})`, "important");
        grads.set(suf, [a, b]);
      };
      // ambiente (onde a ação acontece): vale sobre tudo — é o que o time marcou de propósito
      const slugAmb = [...cls].map((c) => /^amb_(\w+)$/.exec(c)).filter(Boolean).map((m) => m[1]).find((k) => ambienteDe(k));
      if (slugAmb) {
        const amb = ambienteDe(slugAmb), P = paletaAmbiente(amb.cor);
        cls.add("fx-amb", "fx-amb-" + amb.estilo);
        ambUsados.add(slugAmb);
        // cores variáveis pro CSS (o contorno sai por CSS pra o realce de hover/seleção do editor continuar valendo)
        g.style.setProperty("--amb-cor", P.base);
        g.style.setProperty("--amb-tinta", P.tinta);
        const textoDe = (c) => g.querySelectorAll(".label, .label div, .nodeLabel, .nodeLabel p").forEach((e) => e.style.setProperty("color", c, "important"));
        if (amb.estilo === "pilula") {
          cls.add("fx-pill");
          g.style.setProperty("--pill-glow", `rgba(${P.glow},.38)`);
          pilula("a-" + slugAmb, P.escuro, P.claro);
          textoDe(textoSobre(P.base));
        } else if (amb.estilo === "solido") {
          rect.style.setProperty("fill", P.base, "important");
          textoDe(textoSobre(P.base));
        } else if (amb.estilo === "faixa") {
          rect.style.setProperty("fill", "#ffffff", "important");
          // barra de cor na lateral esquerda, recortada pelo contorno arredondado da caixa
          const NS = "http://www.w3.org/2000/svg";
          const x = parseFloat(rect.getAttribute("x")) || 0, y = parseFloat(rect.getAttribute("y")) || 0;
          const w = parseFloat(rect.getAttribute("width")) || 0, rr = 9;
          const cid = `${gradId}-clip-${id}`;
          const clip = document.createElementNS(NS, "clipPath"); clip.id = cid;
          clip.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" ry="${rr}"/>`;
          const barra = document.createElementNS(NS, "rect");
          barra.setAttribute("class", "fx-amb-faixa");
          barra.setAttribute("x", x); barra.setAttribute("y", y); barra.setAttribute("width", 8); barra.setAttribute("height", h);
          barra.setAttribute("clip-path", `url(#${cid})`);
          // inline com prioridade: o tema do Mermaid pinta todo rect de caixa (fundo claro + contorno azul)
          barra.style.setProperty("fill", P.base, "important");
          barra.style.setProperty("stroke", "none", "important");
          g.insertBefore(clip, rect.nextSibling); g.insertBefore(barra, clip.nextSibling);
        } else {   // suave e tracejado: fundo claro, contorno na cor; o texto escurece pra manter o contraste
          rect.style.setProperty("fill", amb.estilo === "suave" ? P.tinta : "#ffffff", "important");
          textoDe(P.texto);
        }
        return;
      }
      // caixa de destaque escolhida no editor (classe pill_<cor>): vale sobre o automático
      const cor = [...cls].map((c) => /^pill_(\w+)$/.exec(c)).filter(Boolean).map((m) => m[1]).find((k) => DESTAQUES[k]);
      if (cor) {
        cls.add("fx-pill", "fx-pill-" + cor);
        g.style.setProperty("--pill-glow", `rgba(${DESTAQUES[cor].glow},.38)`);
        pilula("p-" + cor, DESTAQUES[cor].a, DESTAQUES[cor].b);
        return;
      }
      const ator = atorDoRotulo(g.querySelector(".nodeLabel")?.textContent);
      if (!entra.has(id) && sai.has(id)) {
        cls.add("fx-start"); pilula("s", "#1a3fd1", "#12b5d6");   // início: degradê da marca
      } else if (entra.has(id) && !sai.has(id)) {
        cls.add("fx-end"); pilula("e", "#2b2f55", "#4a4f7a");     // fim: índigo escuro, neutro (fim nem sempre é "sucesso")
      } else if (ator) {
        cls.add("fx-ator", "fx-ator-" + ator);
        usados.add(ator);
      }
    });

    if (grads.size) {
      const NS = "http://www.w3.org/2000/svg";
      let defs = svg.querySelector("defs");
      if (!defs) { defs = document.createElementNS(NS, "defs"); svg.insertBefore(defs, svg.firstChild); }
      const grad = (suf, a, b) => {
        const g = document.createElementNS(NS, "linearGradient");
        g.id = `${gradId}-${suf}`;
        g.setAttribute("x1", "0"); g.setAttribute("y1", "0"); g.setAttribute("x2", "1"); g.setAttribute("y2", "1");
        [[0, a], [1, b]].forEach(([o, c]) => {
          const st = document.createElementNS(NS, "stop");
          st.setAttribute("offset", o); st.setAttribute("stop-color", c); g.appendChild(st);
        });
        defs.appendChild(g);
      };
      grads.forEach(([a, b], suf) => grad(suf, a, b));
    }

    // legenda: só o que aparece no desenho, e só nas telas de leitura (não na prévia do editor)
    if (!container.matches(".diagram-canvas, .guia-diagrama-canvas")) return;
    const itens = [];
    if (svg.querySelector(".fx-start")) itens.push(`<span class="fx-leg-item"><i class="fx-leg-dot fx-leg-start"></i>Início</span>`);
    Object.keys(ATORES).filter((k) => usados.has(k)).forEach((k) => {
      const a = ATORES[k];
      itens.push(`<span class="fx-leg-item"><i class="fx-leg-dot" style="background:${a.fundo};border-color:${a.cor}"></i>${a.nome}</span>`);
    });
    if (svg.querySelector(".fx-end")) itens.push(`<span class="fx-leg-item"><i class="fx-leg-dot fx-leg-end"></i>Fim</span>`);
    // onde a ação acontece: só os ambientes que aparecem neste desenho, na ordem do catálogo
    const ambs = AMBIENTES.filter((a) => ambUsados.has(a.slug));
    if (ambs.length) {
      itens.push(`<span class="fx-leg-grupo">Onde acontece</span>`);
      ambs.forEach((a) => {
        const P = paletaAmbiente(a.cor);
        itens.push(`<span class="fx-leg-item"><i class="fx-leg-amb fx-leg-amb-${a.estilo}" style="--c:${P.base};--t:${P.tinta};--g:linear-gradient(135deg,${P.escuro},${P.claro})"></i>${esc(a.nome)}</span>`);
      });
    }
    if (itens.length >= 2 || ambs.length) container.insertAdjacentHTML("afterbegin", `<div class="fx-legend" aria-label="Legenda">${itens.join("")}</div>`);
  }

  function switchView(view) {
    currentView = view;
    $$(".view-tab").forEach((t) => {
      const on = t.dataset.view === view;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("#view-testes").hidden = view !== "testes";
    $("#view-fluxos").hidden = view !== "fluxos";
    $("#view-situacoes").hidden = view !== "situacoes";
    $("#view-pendencias").hidden = view !== "pendencias";
    if (view === "fluxos") loadDiagrams();
    if (view === "situacoes") loadSituacoes();
    if (view === "pendencias" && currentModule === "dispatcher") abrirPendenciasDoFluxo();
    loadActivities();   // o "fluxo" das Novidades muda quando a visão é a de pendências
  }

  // Quais visões cada aba de fluxo tem: o Projetos só desenha processo e acompanha
  // pendências; o Fluxo A ganha as pendências da finalização; B e C ficam como eram.
  function visoesDoFluxo(flow) {
    const base = flow === "projetos" ? ["fluxos"] : ["testes", "fluxos", "situacoes"];
    return moduloDoFluxo(flow) ? [...base, "pendencias"] : base;
  }
  function mostraAbasDeVisao() {
    const validas = visoesDoFluxo(currentFlow);
    $$(".view-tab").forEach((t) => { t.hidden = !validas.includes(t.dataset.view); });
    return validas;
  }
  function ajustaVisoesDoFluxo() {
    const validas = mostraAbasDeVisao();
    if (validas.includes(currentView)) switchView(currentView);   // refaz a visão pro fluxo novo
    else switchView(currentFlow === "projetos" ? "pendencias" : "situacoes");
    atualizaContadorAba();
  }

  function onFlowChangedForDiagrams() {
    $("#diagrams-title").textContent = FLOW_NOMES[currentFlow] ? "Fluxos do " + FLOW_NOMES[currentFlow] : "Fluxos do Fluxo " + currentFlow;
    $("#diagrams-empty-badge").textContent = flowLabel(currentFlow);
    if (currentView === "fluxos") renderDiagrams();
  }

  async function loadDiagrams() {
    if (!diagramsLoaded) $("#diagrams-loading").hidden = false;
    try {
      DIAGRAMS = await api("/api/diagramas");
      await Promise.all([loadTelas(), garanteAmbientes()]);
      diagramsLoaded = true;
    } catch (e) {
      $("#diagrams-loading").textContent = "Erro ao carregar diagramas: " + e.message;
      if (diagramaModulo()) toast("Erro ao carregar diagramas: " + e.message, true);
      return;
    }
    $("#diagrams-loading").hidden = true;
    renderDiagrams();
  }

  function diagramCard(d) {
    const open = expandedDiagrams.has(d.id);
    return `<article class="diagram kind-${esc(d.kind)} ${open ? "" : "collapsed"}" data-id="${d.id}">
      <div class="diagram-head">
        <button type="button" class="diagram-toggle" aria-label="Abrir/recolher" aria-expanded="${open ? "true" : "false"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <span class="diagram-kind">${esc(KIND_LABEL[d.kind] || d.kind)}</span>
        <span class="diagram-title">${esc(d.titulo)}</span>
        <span class="diagram-actions">
          <button type="button" class="case-icon-btn diagram-fs" title="Tela cheia (Esc pra sair)" aria-label="Tela cheia" aria-pressed="false">${FS_ICONS}</button>
          <button type="button" class="case-icon-btn diagram-export" title="Exportar como imagem (PNG)" aria-label="Exportar imagem">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          <button type="button" class="case-icon-btn diagram-inline-toggle" title="Editar direto no desenho" aria-label="Editar aqui" aria-pressed="false">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            <span class="inline-toggle-label">Editar aqui</span>
          </button>
          <button type="button" class="case-icon-btn diagram-edit" title="Editor completo (título, tipo, código)" aria-label="Editor completo">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button type="button" class="case-icon-btn danger diagram-del" title="Excluir diagrama" aria-label="Excluir">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </span>
      </div>
      <div class="diagram-body">
        ${d.descricao ? `<div class="diagram-desc">${esc(d.descricao)}</div>` : ""}
        <div class="inline-toolbar" data-toolbar="${d.id}" hidden>
          <span class="inline-tb-hint">Renomear: clique na caixa · Ligar perto: <b>arraste o +</b> · Ligar longe: <b>Shift+clique</b> na origem e no destino e use <b>Ligar</b> (também junta caixas <b>Lado a lado</b>) · seta: clique traceja, <b>Aa</b> rotula (Sim/Não), <b>⇄</b>/<b>×</b> inverte/exclui · <b>Delete</b> apaga o que está sob o mouse</span>
          <span class="inline-tb-spacer"></span>
          <button type="button" class="inline-link-btn" title="Shift+clique na caixa de origem e depois na de destino — funciona a qualquer distância" disabled>→ Ligar</button>
          <button type="button" class="inline-group-btn" title="Shift+clique em 2 ou mais caixas e junte-as lado a lado" disabled>▭▭ Lado a lado</button>
          <button type="button" class="inline-undo" title="Desfazer (Ctrl+Z)" disabled>↶ Desfazer</button>
          <div class="inline-dir" role="group" aria-label="Sentido do fluxo">
            <button type="button" class="inline-dir-btn" data-dir="TD" title="Vertical">↓</button>
            <button type="button" class="inline-dir-btn" data-dir="LR" title="Horizontal">→</button>
          </div>
          <div class="inline-palette" role="group" aria-label="Adicionar caixa">
            <span class="inline-palette-label">Adicionar:</span>
            <button type="button" class="inline-add-node palette-btn" title="Etapa — caixa retangular do fluxo">
              <svg viewBox="0 0 34 20" width="30" height="18" aria-hidden="true"><rect x="2" y="4" width="30" height="12" rx="2.5" fill="rgba(0,84,236,.10)" stroke="#0054ec" stroke-width="1.6"/></svg>
              <span>Etapa</span>
            </button>
            <button type="button" class="inline-add-botao palette-btn" title="Botão — ação/botão dentro do sistema">
              <svg viewBox="0 0 34 20" width="30" height="18" aria-hidden="true"><rect x="2" y="4" width="30" height="12" rx="4.5" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.6"/></svg>
              <span>Botão</span>
            </button>
            <button type="button" class="inline-add-decision palette-btn" title="Decisão — losango com saídas Sim / Não">
              <svg viewBox="0 0 34 20" width="30" height="18" aria-hidden="true"><polygon points="17,2 32,10 17,18 2,10" fill="rgba(150,10,156,.10)" stroke="#960a9c" stroke-width="1.6"/></svg>
              <span>Decisão</span>
            </button>
            <button type="button" class="inline-add-notif palette-btn" title="Notificação — aviso (push / WhatsApp)">
              <svg viewBox="0 0 34 20" width="30" height="18" aria-hidden="true"><rect x="2" y="4" width="30" height="12" rx="6" fill="rgba(245,158,11,.14)" stroke="#f59e0b" stroke-width="1.6"/></svg>
              <span>🔔 Notificação</span>
            </button>
          </div>
          <div class="inline-palette inline-palette-amb" role="group" aria-label="Adicionar etapa por ambiente (onde a ação acontece)">
            <span class="inline-palette-label">Onde acontece:</span>
            <span class="amb-chips">${chipsAmbientesHtml()}</span>
            <button type="button" class="inline-amb-manage" title="Gerenciar ambientes: nome, cor e estilo">⚙ Ambientes</button>
          </div>
          <div class="inline-palette inline-palette-destaque" role="group" aria-label="Adicionar caixa de destaque">
            <span class="inline-palette-label">Destaque:</span>
            ${Object.entries(DESTAQUES).map(([k, d]) =>
              `<button type="button" class="inline-add-destaque pill-btn" data-cor="${k}" title="Caixa de destaque ${d.nome.toLowerCase()}" aria-label="Adicionar caixa ${d.nome.toLowerCase()}" style="background:linear-gradient(135deg,${d.a},${d.b})"></button>`).join("")}
          </div>
          <span class="inline-save-state" aria-live="polite"></span>
          <button type="button" class="inline-done">Concluir</button>
        </div>
        <div class="diagram-stage">
          <div class="diagram-canvas" data-canvas="${d.id}"><div class="diagram-preview-empty">Renderizando…</div></div>
          ${ZOOM_CTRL}
        </div>
        <div class="diagram-meta-foot">${d.atualizado_por ? `Atualizado por <span class="who">${esc(d.atualizado_por)}</span> · ` : ""}${fmtWhen(d.updated_at)}${d.seeded ? " · <span class=\"who\">modelo inicial</span>" : ""}</div>
      </div>
    </article>`;
  }

  // ---- tela cheia ----
  // Usa a Fullscreen API quando existe e, como reserva (iPhone/iframes), um overlay em CSS (.fs).
  // O elemento ganha a classe .fs nos dois casos; o CSS cuida do layout.
  const FS_ICONS = `
    <svg class="fs-on" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
    <svg class="fs-off" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  let fsEl = null;   // elemento em tela cheia agora

  function fullscreenAtual() { return document.fullscreenElement || document.webkitFullscreenElement || null; }

  function setFs(el, on) {
    if (on) {
      if (fsEl && fsEl !== el) setFs(fsEl, false);
      fsEl = el;
      el.classList.add("fs");
      document.body.classList.add("fs-open");
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { const r = req.call(el); if (r && r.catch) r.catch(() => {}); } catch (_) { /* fica no overlay CSS */ } }
    } else {
      if (fsEl === el) fsEl = null;
      el.classList.remove("fs");
      if (!fsEl) document.body.classList.remove("fs-open");
      if (fullscreenAtual() === el) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) { try { const r = exit.call(document); if (r && r.catch) r.catch(() => {}); } catch (_) { /* já saiu */ } }
      }
    }
    el.querySelectorAll(".diagram-fs, .guia-fs").forEach((b) => b.setAttribute("aria-pressed", on ? "true" : "false"));
    const cv = fsCanvas(el);
    if (cv) { views.delete(cv); updateZoomLabel(el); if (on) setupPanZoom(el, cv); }
    if (!on) {   // a animação é um recurso de apresentação: sai junto com a tela cheia
      if (cv) desligaApresentacao(el, cv);
      el.classList.remove("fx-anim");
      const ab = el.querySelector(".fs-anim-btn");
      if (ab) { ab.setAttribute("aria-pressed", "false"); ab.textContent = "▶ Animar"; }
    }
    // o tamanho do desenho mudou: refaz o desenho (e as alças, se estiver em edição inline)
    if (el.classList.contains("diagram")) refreshDiagramAfterFs(el);
    else if (el.id === "guia-diagrama-wrap") desenharDiagramaDoGuia();
  }

  function toggleFs(el) { setFs(el, !el.classList.contains("fs")); }

  // ---- zoom + "mãozinha" (arrastar pra navegar) na tela cheia ----
  // O estado (escala k e deslocamento x,y) fica por canvas e é reaplicado como CSS transform
  // no <svg> a cada redesenho. k = 1 é "ajustado à tela". Só vale dentro da tela cheia.
  const ZOOM_CTRL = `
    <div class="fs-zoom" role="group" aria-label="Zoom do fluxograma">
      <button type="button" data-z="out" title="Diminuir (−)" aria-label="Diminuir zoom">−</button>
      <span class="fs-zoom-pct" aria-live="polite">100%</span>
      <button type="button" data-z="in" title="Aumentar (+)" aria-label="Aumentar zoom">+</button>
      <button type="button" data-z="fit" class="fs-zoom-fit" title="Ajustar à tela (0)">Ajustar</button>
      <button type="button" data-z="anim" class="fs-zoom-fit fs-anim-btn" aria-pressed="false" title="Animar o sentido do fluxo (A)">▶ Animar</button>
      <button type="button" data-z="play" class="fs-zoom-fit fs-play-btn" aria-pressed="false" title="Apresentar passo a passo (P)">🎬 Apresentar</button>
    </div>
    <div class="fs-play" role="group" aria-label="Apresentação passo a passo">
      <button type="button" data-p="restart" title="Recomeçar (R)" aria-label="Recomeçar">⏮</button>
      <button type="button" data-p="prev" title="Passo anterior (←)" aria-label="Passo anterior">◀</button>
      <button type="button" data-p="toggle" class="fs-play-main" title="Reproduzir / pausar (Espaço)" aria-label="Reproduzir ou pausar">▶</button>
      <button type="button" data-p="next" title="Próximo passo (→)" aria-label="Próximo passo">▶|</button>
      <span class="fs-play-count" aria-live="polite">—</span>
      <button type="button" data-p="speed" class="fs-play-speed" title="Velocidade">1×</button>
    </div>
    <div class="fs-pan-hint">Arraste pra mover · role pra dar zoom</div>
    <aside class="fs-tela-panel" hidden aria-label="Tela da etapa"></aside>`;
  const views = new WeakMap();   // canvas -> { k, x, y }
  const ZOOM_MIN = 0.3, ZOOM_MAX = 8;

  function fsCanvas(el) { return el.querySelector(".diagram-canvas, .guia-diagrama-canvas"); }

  function applyView(canvas) {
    const svg = canvas.querySelector(":scope > svg");
    if (!svg) return;
    const v = views.get(canvas);
    if (!v) { svg.style.transform = ""; svg.style.transformOrigin = ""; return; }
    svg.style.transformOrigin = "0 0";
    svg.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
  }

  function updateZoomLabel(el) {
    const cv = fsCanvas(el);
    const v = cv && views.get(cv);
    const lbl = el.querySelector(".fs-zoom-pct");
    if (lbl) lbl.textContent = Math.round((v ? v.k : 1) * 100) + "%";
  }

  // Zoom mantendo fixo o ponto (cx, cy) em coordenadas da tela.
  function zoomAt(canvas, cx, cy, factor) {
    const svg = canvas.querySelector(":scope > svg");
    if (!svg) return;
    const v = views.get(canvas) || { k: 1, x: 0, y: 0 };
    const k2 = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.k * factor));
    if (k2 === v.k) return;
    const r = svg.getBoundingClientRect();
    const ox = r.left - v.x, oy = r.top - v.y;      // onde o svg estaria sem o transform
    const ratio = k2 / v.k;
    v.x = (cx - ox) - ((cx - ox) - v.x) * ratio;
    v.y = (cy - oy) - ((cy - oy) - v.y) * ratio;
    v.k = k2;
    views.set(canvas, v);
    applyView(canvas);
  }

  function zoomCentered(canvas, factor) {
    const r = canvas.getBoundingClientRect();
    zoomAt(canvas, r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  // Com a edição inline ligada as alças são posicionadas em coordenadas da tela: depois do gesto,
  // redesenha pra elas acompanharem. Durante o gesto, esconde-as.
  const settleTimers = new WeakMap();
  function viewChanged(el, canvas) {
    updateZoomLabel(el);
    if (canvas.__play && canvas.__play.aberto) canvas.__play.manual = true;   // câmera da apresentação respeita a mão do usuário
    const st = el.classList.contains("diagram") ? inlineState.get(Number(el.dataset.id)) : null;
    if (!st) return;
    const fx = canvas.querySelector(".inline-fx");
    if (fx) fx.style.visibility = "hidden";
    clearTimeout(settleTimers.get(canvas));
    settleTimers.set(canvas, setTimeout(() => renderInlineCanvas(el, st), 180));
  }

  // Roda do mouse = zoom no ponto do cursor. O listener é um só, no document: um listener
  // no próprio canvas não é entregue de forma confiável quando o SVG vira camada composta.
  document.addEventListener("wheel", (ev) => {
    if (!fsEl) return;
    const cv = fsCanvas(fsEl);
    if (!cv || !cv.contains(ev.target)) return;
    ev.preventDefault();
    const px = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    zoomAt(cv, ev.clientX, ev.clientY, Math.exp(-px * 0.0015));
    viewChanged(fsEl, cv);
  }, { passive: false });

  function setupPanZoom(el, canvas) {
    if (canvas.dataset.panzoom) return;
    canvas.dataset.panzoom = "1";
    const ptrs = new Map();          // pointerId -> {x, y}
    let pinch = null;                // { dist }
    let panning = false;

    const emEdicao = () => el.classList.contains("editing");
    // na edição, caixas/setas/alças continuam clicáveis: a mão só pega o fundo
    const ehInterativo = (t) => emEdicao() && t.closest && t.closest("g.node, .inline-edge, .inline-edge-hit, .edgeLabel, .inline-fx *, .inline-rename, input, textarea, button");

    canvas.addEventListener("pointerdown", (ev) => {
      if (!el.classList.contains("fs")) return;
      if (ev.pointerType === "mouse" && ev.button !== 0 && ev.button !== 1) return;
      if (ev.target.closest && ev.target.closest(".fx-tela-selo")) return;   // o selo abre a tela: não vira "arrastar"
      if (ev.button !== 1 && ehInterativo(ev.target)) return;
      ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      try { canvas.setPointerCapture(ev.pointerId); } catch (_) { /* sem captura: segue assim mesmo */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) }; }
      panning = true;
      canvas.classList.add("panning");
      ev.preventDefault();
    });

    canvas.addEventListener("pointermove", (ev) => {
      const p = ptrs.get(ev.pointerId);
      if (!panning || !p) return;
      if (ptrs.size === 2 && pinch) {
        ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        const [a, b] = [...ptrs.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.dist > 0) zoomAt(canvas, (a.x + b.x) / 2, (a.y + b.y) / 2, dist / pinch.dist);
        pinch.dist = dist;
        viewChanged(el, canvas);
        return;
      }
      const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
      p.x = ev.clientX; p.y = ev.clientY;
      const v = views.get(canvas) || { k: 1, x: 0, y: 0 };
      v.x += dx; v.y += dy;
      views.set(canvas, v);
      applyView(canvas);
      viewChanged(el, canvas);
    });

    const solta = (ev) => {
      if (!ptrs.delete(ev.pointerId)) return;
      try { canvas.releasePointerCapture(ev.pointerId); } catch (_) { /* já solto */ }
      if (ptrs.size < 2) pinch = null;
      if (!ptrs.size) { panning = false; canvas.classList.remove("panning"); }
    };
    canvas.addEventListener("pointerup", solta);
    canvas.addEventListener("pointercancel", solta);

    // duplo clique no fundo = ajustar à tela
    canvas.addEventListener("dblclick", (ev) => {
      if (!el.classList.contains("fs") || ehInterativo(ev.target)) return;
      views.delete(canvas); applyView(canvas); viewChanged(el, canvas);
    });

    el.querySelectorAll(".fs-play [data-p]").forEach((b) => b.addEventListener("click", () => {
      const st = canvas.__play;
      if (!st) return;
      const a = b.dataset.p;
      if (a === "toggle") { if (st.playing) pausaApresentacao(canvas); else tocaApresentacao(canvas); return; }
      if (a === "speed") { st.vel = (st.vel + 1) % PLAY_VEL.length; atualizaBarra(canvas); return; }
      pausaApresentacao(canvas);
      st.manual = false;   // passo pedido pelo usuário: a câmera volta a acompanhar
      if (a === "restart") { views.delete(canvas); applyView(canvas); aplicaPasso(canvas, -1, false); tocaApresentacao(canvas); }
      else if (a === "next") aplicaPasso(canvas, st.step + 1, true);
      else if (a === "prev") aplicaPasso(canvas, st.step - 1, false, true);
    }));
    el.querySelectorAll(".fs-zoom [data-z]").forEach((b) => b.addEventListener("click", () => {
      const z = b.dataset.z;
      if (z === "play") {
        if (el.classList.contains("fx-presenting")) desligaApresentacao(el, canvas); else ligaApresentacao(el, canvas);
        return;
      }
      if (z === "anim") {
        const on = !el.classList.contains("fx-anim");
        el.classList.toggle("fx-anim", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.textContent = on ? "⏸ Animando" : "▶ Animar";
        return;
      }
      if (z === "fit") { views.delete(canvas); applyView(canvas); }
      else zoomCentered(canvas, z === "in" ? 1.25 : 1 / 1.25);
      viewChanged(el, canvas);
    }));
  }

  function refreshDiagramAfterFs(art) {
    const id = Number(art.dataset.id);
    const st = inlineState.get(id);
    if (st) { renderInlineCanvas(art, st); return; }
    const d = DIAGRAMS.find((x) => x.id === id);
    const canvas = art.querySelector(".diagram-canvas");
    if (d && canvas && canvas.dataset.rendered) renderMermaidInto(canvas, d.mermaid);
  }

  // Esc nativo sai da Fullscreen API sem passar pelo nosso toggle: sincroniza a classe .fs.
  function onFullscreenChange() {
    if (fsEl && !fullscreenAtual() && fsEl.dataset.fsNative === "1") {
      delete fsEl.dataset.fsNative;
      setFs(fsEl, false);
    } else if (fsEl && fullscreenAtual() === fsEl) {
      fsEl.dataset.fsNative = "1";
    }
  }
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);
  // No overlay em CSS (sem Fullscreen API) o Esc precisa ser tratado aqui.
  document.addEventListener("keydown", (e) => {
    if (!fsEl || e.defaultPrevented) return;
    if (!$("#tela-modal").hidden || !$("#tela-viewer").hidden) return;   // modal da tela aberto: os atalhos são dele
    if (e.target && e.target.closest && e.target.closest("input, textarea, select")) return;   // renomeando uma caixa
    // atalhos de zoom: + / − / 0
    // apresentação em andamento: Espaço/←/→/R conduzem os passos
    if (fsEl.classList.contains("fx-presenting") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const pb = (a) => fsEl.querySelector(`.fs-play [data-p="${a}"]`);
      const mapa = { " ": "toggle", ArrowRight: "next", ArrowLeft: "prev", r: "restart", R: "restart" };
      if (mapa[e.key] && pb(mapa[e.key])) { e.preventDefault(); pb(mapa[e.key]).click(); return; }
    }
    const z = e.key === "+" || e.key === "=" ? "in" : e.key === "-" || e.key === "_" ? "out" : e.key === "0" ? "fit"
      : e.key === "a" || e.key === "A" ? "anim" : e.key === "p" || e.key === "P" ? "play" : null;
    if (z && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const btn = fsEl.querySelector(`.fs-zoom [data-z="${z}"]`);
      if (btn) { e.preventDefault(); btn.click(); }
      return;
    }
    if (e.key !== "Escape" || fullscreenAtual()) return;
    e.preventDefault();   // sinaliza "tratado": o guia não deve fechar junto com a tela cheia
    setFs(fsEl, false);
  });

  // Se o elemento em tela cheia sair do DOM (guia fechado, lista redesenhada), não deixa o
  // body travado em overflow:hidden.
  function fsLimpaSeSumiu() {
    if (fsEl && !fsEl.isConnected) {
      fsEl = null;
      document.body.classList.remove("fs-open");
      if (fullscreenAtual()) { try { document.exitFullscreen && document.exitFullscreen(); } catch (_) { /* ok */ } }
    }
  }

  // renderiza o Mermaid de um card só quando ele está aberto (lazy)
  function renderDiagramCanvas(d, wrap) {
    const canvas = (wrap || document).querySelector(`.diagram-canvas[data-canvas="${d.id}"]`);
    if (canvas && !canvas.dataset.rendered) {
      canvas.dataset.rendered = "1";
      renderMermaidInto(canvas, d.mermaid);
    }
  }

  // Os mesmos diagramas servem a dois lugares: a visão "Fluxos" do Dispatcher (fluxo A/B/C)
  // e a aba de um módulo com processo a desenhar (Financeiro, Projetos), onde o "fluxo" do
  // diagrama é a chave do módulo. Esta função diz em qual dos dois a tela está agora.
  function diagramaModulo() {
    const m = moduloEmTela();
    return m && moduloMeta(m).processo ? m : null;
  }
  const diagramaFluxo = () => diagramaModulo() || currentFlow;

  function renderDiagrams() {
    const modulo = diagramaModulo();
    const list = DIAGRAMS.filter((d) => (d.fluxo || "C") === diagramaFluxo())
      .sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : (a.ordem || 0) - (b.ordem || 0)));
    // cancela edições inline pendentes antes de recriar os cards
    inlineState.forEach((st) => { if (st.saveTimer) clearTimeout(st.saveTimer); });
    inlineState.clear();
    const emptyEl = modulo ? $("#ajustes-diagramas-vazio") : $("#diagrams-empty");
    const wrap = modulo ? $("#ajustes-diagramas") : $("#diagrams");
    if (!list.length) {
      wrap.innerHTML = ""; fsLimpaSeSumiu();
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    wrap.innerHTML = list.map(diagramCard).join("");
    fsLimpaSeSumiu();
    // só desenha os que estão abertos
    list.forEach((d) => { if (expandedDiagrams.has(d.id)) renderDiagramCanvas(d, wrap); });
    // abrir/recolher pelo cabeçalho (menos os botões de ação)
    $$(".diagram", wrap).forEach((art) => {
      const id = Number(art.dataset.id);
      const d = list.find((x) => x.id === id);
      art.querySelector(".diagram-head").addEventListener("click", (ev) => {
        if (ev.target.closest(".diagram-actions")) return;
        const nowOpen = art.classList.toggle("collapsed") === false;
        art.querySelector(".diagram-toggle").setAttribute("aria-expanded", nowOpen ? "true" : "false");
        if (nowOpen) { expandedDiagrams.add(id); if (d) renderDiagramCanvas(d, wrap); }
        else { expandedDiagrams.delete(id); if (art.classList.contains("editing")) exitInlineEdit(art); }
      });
    });
    $$(".diagram-fs", wrap).forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const art = btn.closest(".diagram");
        const id = Number(art.dataset.id);
        const d = DIAGRAMS.find((x) => x.id === id);
        // card recolhido: abre e desenha antes de ir pra tela cheia
        if (art.classList.contains("collapsed")) {
          art.classList.remove("collapsed");
          art.querySelector(".diagram-toggle").setAttribute("aria-expanded", "true");
          expandedDiagrams.add(id);
          if (d) renderDiagramCanvas(d, wrap);
        }
        toggleFs(art);
      });
    });
    $$(".diagram-inline-toggle", wrap).forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const art = btn.closest(".diagram");
        const id = Number(art.dataset.id);
        const d = DIAGRAMS.find((x) => x.id === id);
        if (!d) return;
        // abrir o card se estiver recolhido antes de editar
        if (art.classList.contains("collapsed")) {
          art.classList.remove("collapsed");
          art.querySelector(".diagram-toggle").setAttribute("aria-expanded", "true");
          expandedDiagrams.add(id);
        }
        if (art.classList.contains("editing")) exitInlineEdit(art);
        else enterInlineEdit(art, d);
      });
    });
    $$(".diagram-export", wrap).forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const art = btn.closest(".diagram");
        const id = Number(art.dataset.id);
        const d = DIAGRAMS.find((x) => x.id === id);
        if (!d) return;
        // card recolhido: abre e desenha antes de exportar (o PNG sai do desenho da tela)
        if (art.classList.contains("collapsed")) {
          art.classList.remove("collapsed");
          art.querySelector(".diagram-toggle").setAttribute("aria-expanded", "true");
          expandedDiagrams.add(id);
          renderDiagramCanvas(d, wrap);
        }
        exportaDiagramaPng(art, d, btn);
      });
    });
    $$(".diagram-edit", wrap).forEach((btn) => {
      btn.addEventListener("click", (ev) => { ev.stopPropagation(); openDiagramModal("edit", btn.closest(".diagram").dataset.id); });
    });
    $$(".diagram-del", wrap).forEach((btn) => {
      btn.addEventListener("click", (ev) => { ev.stopPropagation(); deleteDiagram(btn.closest(".diagram").dataset.id); });
    });
  }

  // ---- exportar fluxograma como imagem (PNG) ----
  // O PNG sai do desenho que está na tela (com ambientes, pílulas e legenda), não do código:
  // o acabamento visual vem do CSS da página, que não viaja com o SVG. Por isso cada elemento
  // leva os estilos calculados inline, e a Roboto vai embutida (sem ela o navegador desenha a
  // imagem com a fonte de reserva e o texto passa da caixa).
  const EXPORT_SVG_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap",
    "stroke-linejoin", "stroke-opacity", "opacity", "visibility", "display", "filter", "rx", "ry",
    "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-anchor", "dominant-baseline"];
  const EXPORT_HTML_PROPS = ["color", "background-color", "font-family", "font-size", "font-weight", "font-style",
    "line-height", "letter-spacing", "text-align", "white-space", "display", "padding", "margin", "border-radius", "max-width"];
  const FONTES_URL = "https://fonts.googleapis.com/css2?family=Roboto+Slab:wght@400;600;700;800&family=Roboto:wght@300;400;500;600&display=swap";
  let fontesEmbutidas = null;

  const blobParaDataUrl = (blob) => new Promise((ok, erro) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(blob);
  });

  // @font-face da Roboto/Roboto Slab com os arquivos em base64 (só os subconjuntos latinos)
  function fontesParaExportar() {
    if (!fontesEmbutidas) {
      fontesEmbutidas = (async () => {
        const css = await (await fetch(FONTES_URL)).text();
        const blocos = css.split("}").filter((b) => b.includes("@font-face") && /U\+0000-00FF/.test(b));
        const saida = await Promise.all(blocos.map(async (b) => {
          const m = /url\((https:[^)]+)\)/.exec(b);
          if (!m) return "";
          const data = await blobParaDataUrl(await (await fetch(m[1])).blob());
          return b.replace(m[1], data) + "}";
        }));
        return saida.join("\n");
      })().catch(() => { fontesEmbutidas = null; return ""; });
    }
    return fontesEmbutidas;
  }

  function copiaEstilos(orig, clone) {
    if (!orig || !clone || orig.nodeType !== 1) return;
    const cs = getComputedStyle(orig);
    const props = orig instanceof SVGElement ? EXPORT_SVG_PROPS : EXPORT_HTML_PROPS;
    props.forEach((pr) => {
      const v = cs.getPropertyValue(pr);
      if (v && !(pr === "filter" && v === "none")) clone.style.setProperty(pr, v);
    });
    for (let i = 0; i < orig.children.length; i++) copiaEstilos(orig.children[i], clone.children[i]);
  }

  async function esperaSvg(canvas, ms = 8000) {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const svg = canvas.querySelector(":scope > svg");
      if (svg) return svg;
      if (canvas.querySelector(".diagram-error")) return null;
      await new Promise((ok) => setTimeout(ok, 120));
    }
    return null;
  }

  const nomeArquivo = (t) => (t || "fluxograma").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_").slice(0, 80) || "fluxograma";

  function baixa(href, nome) {
    const a = document.createElement("a");
    a.href = href; a.download = nome;
    document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
  }

  async function montaSvgExportacao(svg, titulo) {
    const NS = "http://www.w3.org/2000/svg";
    const vb = (svg.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
    const bb = svg.getBBox();
    const [vx, vy, vw, vh] = vb.length === 4 && vb[2] > 0 ? vb : [bb.x, bb.y, bb.width, bb.height];
    const clone = svg.cloneNode(true);
    copiaEstilos(svg, clone);
    // desfaz zoom/posição da tela cheia e o "max-width" responsivo do Mermaid
    clone.style.removeProperty("transform"); clone.style.removeProperty("transform-origin");
    clone.style.removeProperty("max-width");
    // o id fica: o CSS interno do Mermaid é preso a ele (#mmd-N p { margin: 0 } etc.)
    // na imagem o texto pode sair 1-2 px mais largo que na medição da tela: não deixa cortar a última letra
    clone.querySelectorAll("foreignObject").forEach((fo) => {
      fo.setAttribute("overflow", "visible"); fo.style.setProperty("overflow", "visible");
      fo.querySelectorAll("*").forEach((el) => el.style.setProperty("overflow", "visible"));
    });

    const PAD = 40, TOPO = 112;
    const W = Math.max(Math.ceil(vw) + PAD * 2, 640), H = Math.ceil(vh) + TOPO + PAD;
    const raiz = document.createElementNS(NS, "svg");
    raiz.setAttribute("xmlns", NS);
    raiz.setAttribute("width", W); raiz.setAttribute("height", H);
    raiz.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const fontes = await fontesParaExportar();
    raiz.innerHTML = `<defs><style>${fontes}</style>
        <linearGradient id="fx-export-brand" x1="0" x2="1"><stop offset="0" stop-color="#2226C0"/><stop offset=".55" stop-color="#FD11A4"/><stop offset="1" stop-color="#FD5665"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="#ffffff"/>
      <rect x="${PAD}" y="66" width="${W - PAD * 2}" height="4" rx="2" fill="url(#fx-export-brand)"/>
      <text x="${PAD}" y="100" font-family="'Roboto Slab', serif" font-weight="700" font-size="20" fill="#151720">${esc(titulo)}</text>`;
    // logo da Faiston (o mesmo do cabeçalho da página)
    const logo = document.querySelector(".brand svg");
    if (logo) {
      const l = logo.cloneNode(true);
      l.setAttribute("x", PAD); l.setAttribute("y", 22); l.setAttribute("height", 32); l.setAttribute("width", 127);
      l.removeAttribute("class"); l.removeAttribute("style");
      raiz.appendChild(l);
    }
    const data = new Date().toLocaleDateString("pt-BR");
    raiz.insertAdjacentHTML("beforeend", `<text x="${W - PAD}" y="44" text-anchor="end" font-family="Roboto, sans-serif" font-size="12" fill="#6B6B6B">Exportado em ${data}</text>`);
    clone.setAttribute("x", PAD); clone.setAttribute("y", TOPO);
    clone.setAttribute("width", vw); clone.setAttribute("height", vh);
    clone.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh}`);
    raiz.appendChild(clone);
    return { texto: new XMLSerializer().serializeToString(raiz), W, H };
  }

  async function exportaDiagramaPng(art, d, btn) {
    const canvas = art.querySelector(".diagram-canvas");
    if (btn) btn.disabled = true;
    try {
      const svg = canvas && await esperaSvg(canvas);
      if (!svg) { toast("Não deu pra exportar: o diagrama não desenhou.", true); return; }
      const { texto, W, H } = await montaSvgExportacao(svg, d.titulo);
      const nome = nomeArquivo(d.titulo);
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(texto);
      const img = new Image();
      await new Promise((ok, erro) => { img.onload = ok; img.onerror = () => erro(new Error("imagem")); img.src = url; });
      // 2x pra ficar nítido em apresentação/documento, com teto pro navegador conseguir gerar
      const escala = Math.max(1, Math.min(2, 8000 / Math.max(W, H)));
      const cv = document.createElement("canvas");
      cv.width = Math.round(W * escala); cv.height = Math.round(H * escala);
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.scale(escala, escala);
      ctx.drawImage(img, 0, 0, W, H);
      try {
        const blob = await new Promise((ok) => cv.toBlob(ok, "image/png"));
        if (!blob) throw new Error("png");
        const href = URL.createObjectURL(blob);
        baixa(href, nome + ".png");
        setTimeout(() => URL.revokeObjectURL(href), 4000);
        toast("Fluxograma exportado em PNG.");
      } catch (e) {
        // navegador que bloqueia o PNG (ex.: Safari com texto em HTML no SVG): entrega o SVG
        baixa(url, nome + ".svg");
        toast("Esse navegador não gerou o PNG — baixei em SVG (abre em qualquer navegador).");
      }
    } catch (e) {
      toast("Erro ao exportar o fluxograma: " + e.message, true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---- editor modal (builder por formulário) ----
  let editingDiagramId = null;
  const diagramModal = $("#diagram-modal");
  const diagramForm = $("#diagram-form");
  const diagramSource = $("#diagram-source");
  let previewTimer = null;
  let syncingCode = false;   // evita loop builder <-> código
  let manualCode = false;    // usuário editou o código à mão (modo avançado)
  // estado do builder: { dir, nodes:[{id,label,shape}], edges:[{id,from,to,label,dotted}],
  //                       groups:[{id,label,dir,nodes:[idDaEtapa]}] }
  let builder = { dir: "TD", nodes: [], edges: [], groups: [], nSeq: 0, eSeq: 0, gSeq: 0 };

  function newNodeId(state) {
    const s = state || builder;
    let id;
    do { id = "n" + (++s.nSeq); } while (s.nodes.some((n) => n.id === id));
    return id;
  }

  function newEdgeId(state) {
    const s = state || builder;
    return "e" + (++s.eSeq);
  }

  // ids de grupo vivem em outra sequência ("g1") pra nunca colidirem com etapas ("n1")
  function newGroupId(state) {
    const s = state || builder;
    s.gSeq = s.gSeq || 0;
    let id;
    do { id = "g" + (++s.gSeq); } while ((s.groups || []).some((g) => g.id === id));
    return id;
  }

  // sentido "cruzado": num desenho vertical o grupo deita as caixas lado a lado
  const crossDir = (dir) => (dir === "LR" || dir === "RL" ? "TB" : "LR");

  function groupOfNode(s, nodeId) {
    return (s.groups || []).find((g) => (g.nodes || []).includes(nodeId)) || null;
  }

  // tira a etapa de qualquer grupo (ao excluir a caixa ou ao regrupar)
  function detachFromGroups(s, nodeId) {
    (s.groups || []).forEach((g) => { g.nodes = (g.nodes || []).filter((id) => id !== nodeId); });
  }

  // grupo com menos de 2 etapas vira só uma moldura sobrando — descarta
  function pruneGroups(s) {
    s.groups = (s.groups || []).map((g) => {
      g.nodes = (g.nodes || []).filter((id) => s.nodes.some((n) => n.id === id));
      return g;
    }).filter((g) => g.nodes.length >= 2);
    return s;
  }

  // --- gerar código Mermaid a partir do estado ---
  function cleanLabel(s) { return (s || "").replace(/["|]/g, " ").replace(/\s+/g, " ").trim(); }
  // destinatários possíveis de uma notificação e a cor de cada um
  const NOTIF_RECIPIENTS = ["Técnico", "Operador", "Cliente", "Todos"];
  // frase natural mostrada na caixa por destinatário
  const NOTIF_PHRASE = {
    "Técnico": "Notifica o técnico", "Operador": "Notifica o operador",
    "Cliente": "Notifica o cliente", "Todos": "Notifica a todos",
  };
  const NOTIF_CLASS = { "Técnico": "notifTec", "Operador": "notifOpr", "Cliente": "notifCli" };
  const NOTIF_CLASSDEF = {
    notif:    "classDef notif fill:#fff7e6,stroke:#f59e0b,stroke-width:1.5px,color:#7c4a03;",
    notifTec: "classDef notifTec fill:#e8f0ff,stroke:#0054ec,stroke-width:1.5px,color:#0b2e75;",
    notifOpr: "classDef notifOpr fill:#f3e8ff,stroke:#9333ea,stroke-width:1.5px,color:#5b1699;",
    notifCli: "classDef notifCli fill:#e7f8ef,stroke:#0d9d6c,stroke-width:1.5px,color:#075e40;",
  };

  // Caixas de destaque: pílula com degradê, escolhida no editor. A cor é uma propriedade da caixa
  // (node.estilo) e vai pro código Mermaid como `class n1 pill_verde;`, então sobrevive ao salvar.
  const DESTAQUES = {
    azul:     { nome: "Azul",     a: "#1a3fd1", b: "#12b5d6", glow: "0,84,236" },
    verde:    { nome: "Verde",    a: "#0a8a5f", b: "#34d399", glow: "13,157,108" },
    turquesa: { nome: "Turquesa", a: "#0e7490", b: "#2dd4bf", glow: "14,116,144" },
    roxo:     { nome: "Roxo",     a: "#6d28d9", b: "#c084fc", glow: "109,40,217" },
    magenta:  { nome: "Magenta",  a: "#960a9c", b: "#f472b6", glow: "150,10,156" },
    vermelho: { nome: "Vermelho", a: "#c81e3a", b: "#fb7185", glow: "200,30,58" },
    laranja:  { nome: "Laranja",  a: "#ea580c", b: "#fbbf24", glow: "234,88,12" },
    grafite:  { nome: "Grafite",  a: "#2b2f55", b: "#4a4f7a", glow: "43,47,85" },
  };

  // ---- ambientes: "onde a ação acontece" (Faiston One, Tiflux, app do técnico...) ----
  // O catálogo (nome, cor livre, estilo) vem de /api/diagramas-ambientes e é editável pelo time. A caixa
  // só guarda QUAL ambiente é (node.ambiente → `class n1 amb_<slug>;` no código); a aparência sai sempre
  // do catálogo atual — por isso trocar a cor de um ambiente repinta todos os fluxogramas que o usam.
  const AMBIENTE_ESTILOS = [
    ["pilula", "Pílula (degradê)"], ["solido", "Sólido"], ["suave", "Suave (contorno)"],
    ["tracejado", "Tracejado"], ["faixa", "Faixa lateral"],
  ];
  let AMBIENTES = [];   // [{slug, nome, cor, estilo}]
  const ambienteDe = (slug) => AMBIENTES.find((a) => a.slug === slug) || null;
  async function loadAmbientes() {
    try { AMBIENTES = (await api("/api/diagramas-ambientes")).itens || []; } catch (e) { AMBIENTES = []; }
  }
  // carrega uma vez só; todo desenho espera por ele (o guia desenha sem passar pela tela de Fluxos)
  let ambientesPromise = null;
  const garanteAmbientes = () => ambientesPromise || (ambientesPromise = loadAmbientes());

  // cor livre -> as variações que cada estilo precisa
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgb2hex = (v) => "#" + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("");
  const mixCor = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((x, i) => x + (B[i] - x) * t)); };
  const luminancia = (h) => {
    const [r, g, b] = hex2rgb(h).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const textoSobre = (h) => (luminancia(h) > 0.42 ? "#171a2e" : "#ffffff");   // texto legível sobre a cor
  function paletaAmbiente(cor) {
    return {
      base: cor, escuro: mixCor(cor, "#000000", 0.14), claro: mixCor(cor, "#ffffff", 0.34),
      tinta: mixCor(cor, "#ffffff", 0.88), texto: mixCor(cor, "#000000", 0.55), glow: hex2rgb(cor).join(","),
    };
  }

  // uma etapa em código Mermaid (a forma decide os delimitadores)
  function nodeMermaidLine(n) {
    const label = cleanLabel(n.label) || n.id;
    if (n.shape === "decision") return `${n.id}{"${label}"}`;
    if (n.shape === "botao") return `${n.id}("${label}")`;
    if (n.shape === "notif") {
      const phrase = NOTIF_PHRASE[n.to];
      const msg = cleanLabel(n.label);
      const inner = phrase ? (msg ? `🔔 ${phrase}: ${msg}` : `🔔 ${phrase}`) : `🔔 ${msg || "Notificação"}`;
      return `${n.id}(["${inner}"])`;
    }
    return `${n.id}["${label}"]`;
  }

  function generateMermaid(s) {
    const lines = ["flowchart " + (s.dir || "TD")];
    // grupos = subgraph com "direction" próprio: é o que coloca caixas lado a lado
    const groups = (s.groups || []).filter(
      (g) => (g.nodes || []).filter((id) => s.nodes.some((n) => n.id === id)).length >= 2
    );
    const groupByNode = new Map();
    groups.forEach((g) => g.nodes.forEach((id) => { if (!groupByNode.has(id)) groupByNode.set(id, g); }));
    const drawn = new Set();
    s.nodes.forEach((n) => {
      const g = groupByNode.get(n.id);
      if (!g) { lines.push("    " + nodeMermaidLine(n)); return; }
      if (drawn.has(g.id)) return;          // o grupo inteiro sai na posição do 1º membro
      drawn.add(g.id);
      const members = g.nodes.filter((id) => s.nodes.some((x) => x.id === id));
      lines.push(`    subgraph ${g.id}["${cleanLabel(g.label) || " "}"]`);
      lines.push(`    direction ${g.dir || "LR"}`);
      members.forEach((id) => lines.push("      " + nodeMermaidLine(s.nodes.find((x) => x.id === id))));
      // corrente invisível entre os membros: sem ela o Mermaid ignora o "direction"
      // de um subgraph cujas caixas só se ligam por fora, e elas voltam a empilhar.
      for (let i = 0; i + 1 < members.length; i++) {
        const a = members[i], b = members[i + 1];
        const linked = s.edges.some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
        if (!linked) lines.push(`      ${a} ~~~ ${b}`);
      }
      lines.push("    end");
    });
    s.edges.forEach((e) => {
      if (!e.from || !e.to) return;
      const lbl = cleanLabel(e.label);
      if (e.dotted) lines.push(lbl ? `    ${e.from} -. ${lbl} .-> ${e.to}` : `    ${e.from} -.-> ${e.to}`);
      else lines.push(lbl ? `    ${e.from} -->|${lbl}| ${e.to}` : `    ${e.from} --> ${e.to}`);
    });
    // notificações ganham cor por destinatário (âmbar quando sem destinatário)
    const byClass = {};
    s.nodes.filter((n) => n.shape === "notif").forEach((n) => {
      const cls = NOTIF_CLASS[n.to] || "notif";
      (byClass[cls] = byClass[cls] || []).push(n.id);
    });
    Object.keys(byClass).forEach((cls) => {
      lines.push("    " + NOTIF_CLASSDEF[cls]);
      lines.push("    class " + byClass[cls].join(",") + " " + cls + ";");
    });
    // ambiente (onde a ação acontece): só a classe, sem classDef — a aparência vem do catálogo na hora de
    // desenhar, então apagar/recolorir um ambiente não deixa cor antiga guardada no diagrama
    const porAmb = {};
    s.nodes.filter((n) => n.shape === "step" && n.ambiente).forEach((n) => { (porAmb[n.ambiente] = porAmb[n.ambiente] || []).push(n.id); });
    Object.keys(porAmb).forEach((k) => lines.push(`    class ${porAmb[k].join(",")} amb_${k};`));
    // caixas de destaque (só etapas comuns): uma cor por classe. O classDef é um preenchimento sólido
    // de reserva; na tela o degradê é aplicado por estilizaDiagrama.
    const porCor = {};
    s.nodes.filter((n) => n.shape === "step" && DESTAQUES[n.estilo]).forEach((n) => { (porCor[n.estilo] = porCor[n.estilo] || []).push(n.id); });
    Object.keys(porCor).forEach((k) => {
      // sem stroke aqui: o Mermaid o emite como estilo inline !important e isso apagaria o realce de hover/seleção do editor
      lines.push(`    classDef pill_${k} fill:${DESTAQUES[k].a},color:#fff;`);
      lines.push(`    class ${porCor[k].join(",")} pill_${k};`);
    });
    // botões do sistema ganham cor própria (ciano) pra se distinguir das etapas
    const botaoIds = s.nodes.filter((n) => n.shape === "botao").map((n) => n.id);
    if (botaoIds.length) {
      lines.push("    classDef botao fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#075985;");
      lines.push("    class " + botaoIds.join(",") + " botao;");
    }
    // moldura do grupo: tracejada e discreta, é só um apoio visual
    if (groups.length) {
      lines.push("    classDef grupo fill:none,stroke:#c9cee4,stroke-width:1px,stroke-dasharray:5 4,color:#565b78;");
      lines.push("    class " + groups.map((g) => g.id).join(",") + " grupo;");
    }
    return lines.join("\n");
  }

  // --- interpretar código Mermaid simples de volta pro estado (best-effort) ---
  function parseMermaid(code) {
    const s = { dir: "TD", nodes: [], edges: [], groups: [], nSeq: 0, eSeq: 0, gSeq: 0 };
    const map = new Map();
    let group = null;               // subgraph aberto no momento
    const ensure = (id) => {
      if (!map.has(id)) { const n = { id, label: id, shape: "step" }; map.set(id, n); s.nodes.push(n); }
      // no Mermaid, toda etapa citada dentro de um subgraph pertence a ele
      if (group && !group.nodes.includes(id)) group.nodes.push(id);
      return map.get(id);
    };
    // extrai definições de nó (inclusive inline numa aresta, ex.: A[x] --> B[y]),
    // registra rótulo/forma e devolve a linha só com os ids (ex.: A --> B).
    // ordem importa: o formato estádio ([...]) precisa sair antes de [...],
    // senão o colchete interno seria lido como uma etapa comum.
    const extractNodes = (line) => {
      line = line.replace(/([A-Za-z0-9_]+)\(\[\s*"?(.*?)"?\s*\]\)/g, (full, id, label) => {
        const n = ensure(id); n.shape = "notif";
        const txt = label.replace(/^🔔\s*/, "").trim();
        n.to = ""; n.label = txt;
        for (const k of NOTIF_RECIPIENTS) {
          const ph = NOTIF_PHRASE[k];
          if (txt === ph) { n.to = k; n.label = ""; break; }
          if (txt.startsWith(ph + ": ")) { n.to = k; n.label = txt.slice(ph.length + 2); break; }
        }
        if (n.label === "Notificação") n.label = "";
        return id;
      });
      // botão: (...) — precisa vir depois do estádio ([...]) e antes de [...],
      // senão o parêntese externo do estádio seria lido como botão
      line = line.replace(/([A-Za-z0-9_]+)\(\s*"?(.*?)"?\s*\)/g, (full, id, label) => {
        const n = ensure(id); n.shape = "botao"; n.label = label; return id;
      });
      line = line.replace(/([A-Za-z0-9_]+)\{\s*"?(.*?)"?\s*\}/g, (full, id, label) => {
        const n = ensure(id); n.shape = "decision"; n.label = label; return id;
      });
      line = line.replace(/([A-Za-z0-9_]+)\[\s*"?(.*?)"?\s*\]/g, (full, id, label) => {
        const n = ensure(id); n.shape = "step"; n.label = label; return id;
      });
      return line;
    };
    (code || "").split("\n").forEach((raw) => {
      let line = raw.trim();
      if (!line) return;
      let m;
      if ((m = line.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i))) {
        s.dir = m[1].toUpperCase() === "TB" ? "TD" : m[1].toUpperCase();
        return;
      }
      // --- grupos (subgraph): precisam sair antes do extractNodes, senão o
      // rótulo do grupo (g1["..."]) seria lido como uma etapa comum ---
      if (/^end\b/i.test(line)) { group = null; return; }
      if (/^subgraph\b/i.test(line)) {
        let id = null, label = "";
        if ((m = line.match(/^subgraph\s+([A-Za-z0-9_]+)\s*\[\s*"?([\s\S]*?)"?\s*\]\s*$/))) { id = m[1]; label = m[2]; }
        else if ((m = line.match(/^subgraph\s+([A-Za-z0-9_]+)\s*$/))) { id = m[1]; }
        else { label = line.replace(/^subgraph\s*/i, "").replace(/^\[|\]$/g, "").replace(/^"|"$/g, ""); }
        if (!id || s.groups.some((g) => g.id === id)) id = "g" + (++s.gSeq);
        group = { id, label: (label || "").trim(), dir: crossDir(s.dir), nodes: [] };
        s.groups.push(group);
        return;
      }
      if ((m = line.match(/^direction\s+(TD|TB|LR|RL|BT)/i))) {
        if (group) group.dir = m[1].toUpperCase();
        return;
      }
      // caixa de destaque: `class n1,n2 pill_verde;` (vem depois das definições dos nós)
      if ((m = line.match(/^class\s+([\w,\s]+?)\s+pill_(\w+)\s*;?\s*$/))) {
        if (DESTAQUES[m[2]]) m[1].split(",").map((x) => x.trim()).forEach((id) => { const n = map.get(id); if (n && n.shape === "step") n.estilo = m[2]; });
        return;
      }
      // ambiente: `class n1,n2 amb_faiston_one;` — guarda o slug mesmo se o catálogo não o conhecer (mais)
      if ((m = line.match(/^class\s+([\w,\s]+?)\s+amb_(\w+)\s*;?\s*$/))) {
        m[1].split(",").map((x) => x.trim()).forEach((id) => { const n = map.get(id); if (n && n.shape === "step") n.ambiente = m[2]; });
        return;
      }
      line = extractNodes(line);   // nós (inline ou soltos) já registrados; sobra "A --> B"
      // ligação invisível (~~~): só alinha, não é seta — registra os nós e sai
      if (/~~~/.test(line)) {
        line.split(/~~~+/).forEach((part) => { const mm = /^\s*(\w+)\s*$/.exec(part); if (mm) ensure(mm[1]); });
        return;
      }
      // arestas (checar variações com rótulo antes da simples)
      if ((m = line.match(/^(\w+)\s*-\.\s*(.+?)\s*\.->\s*(\w+)/))) { ensure(m[1]); ensure(m[3]); s.edges.push({ id: "e" + (++s.eSeq), from: m[1], to: m[3], label: m[2], dotted: true }); return; }
      if ((m = line.match(/^(\w+)\s*-\.->\s*(\w+)/))) { ensure(m[1]); ensure(m[2]); s.edges.push({ id: "e" + (++s.eSeq), from: m[1], to: m[2], label: "", dotted: true }); return; }
      if ((m = line.match(/^(\w+)\s*-->\s*\|([^|]*)\|\s*(\w+)/))) { ensure(m[1]); ensure(m[3]); s.edges.push({ id: "e" + (++s.eSeq), from: m[1], to: m[3], label: m[2], dotted: false }); return; }
      if ((m = line.match(/^(\w+)\s*--\s*(.+?)\s*-->\s*(\w+)/))) { ensure(m[1]); ensure(m[3]); s.edges.push({ id: "e" + (++s.eSeq), from: m[1], to: m[3], label: m[2], dotted: false }); return; }
      if ((m = line.match(/^(\w+)\s*-->\s*(\w+)/))) { ensure(m[1]); ensure(m[2]); s.edges.push({ id: "e" + (++s.eSeq), from: m[1], to: m[2], label: "", dotted: false }); return; }
    });
    // nSeq/gSeq altos o suficiente pra novos ids não colidirem
    s.nodes.forEach((n) => { const mm = /^n(\d+)$/.exec(n.id); if (mm) s.nSeq = Math.max(s.nSeq, +mm[1]); });
    s.groups.forEach((g) => { const mm = /^g(\d+)$/.exec(g.id); if (mm) s.gSeq = Math.max(s.gSeq, +mm[1]); });
    pruneGroups(s);
    return s;
  }

  // --- opções de <select> dos grupos (etapas do mesmo grupo saem lado a lado) ---
  function groupOptions(current) {
    const gs = builder.groups || [];
    const opts = [`<option value="" ${!current ? "selected" : ""}>— sem grupo —</option>`];
    gs.forEach((g, i) => {
      const txt = cleanLabel(g.label) || `Grupo ${i + 1}`;
      opts.push(`<option value="${g.id}" ${current && current.id === g.id ? "selected" : ""}>${esc(txt)}</option>`);
    });
    opts.push(`<option value="__new">+ novo grupo</option>`);
    return opts.join("");
  }

  // --- opções de <select> das etapas (usadas nas ligações) ---
  function nodeOptions(selected) {
    if (!builder.nodes.length) return `<option value="">— sem etapas —</option>`;
    return builder.nodes.map((n, i) => {
      const txt = `${i + 1}. ${cleanLabel(n.label) || n.id}`;
      return `<option value="${n.id}" ${n.id === selected ? "selected" : ""}>${esc(txt)}</option>`;
    }).join("");
  }

  function renderNodes() {
    const el = $("#nodes-list");
    if (!builder.nodes.length) { el.innerHTML = `<div class="builder-empty">Nenhuma etapa ainda. Clique em “+ Etapa”.</div>`; return; }
    el.innerHTML = builder.nodes.map((n, i) => `
      <div class="builder-row ${n.shape === "decision" ? "is-decision" : ""} ${n.shape === "notif" ? "is-notif" : ""}" data-id="${n.id}">
        <span class="b-num">${i + 1}</span>
        <input type="text" class="b-label" value="${esc(n.label)}" placeholder="texto da etapa">
        <select class="b-shape">
          <option value="step" ${n.shape === "step" ? "selected" : ""}>Etapa</option>
          <option value="botao" ${n.shape === "botao" ? "selected" : ""}>Botão</option>
          <option value="decision" ${n.shape === "decision" ? "selected" : ""}>Decisão</option>
          <option value="notif" ${n.shape === "notif" ? "selected" : ""}>Notificação</option>
        </select>
        <select class="b-recipient" title="Destinatário da notificação">
          <option value="" ${!n.to ? "selected" : ""}>— destinatário —</option>
          ${NOTIF_RECIPIENTS.map((r) => `<option value="${r}" ${n.to === r ? "selected" : ""}>${r}</option>`).join("")}
        </select>
        <select class="b-group" title="Grupo — etapas do mesmo grupo ficam lado a lado">
          ${groupOptions(groupOfNode(builder, n.id))}
        </select>
        <button type="button" class="builder-del" title="Remover etapa" aria-label="Remover">×</button>
      </div>`).join("");
    $$(".builder-row", el).forEach((row) => {
      const id = row.dataset.id;
      const node = builder.nodes.find((n) => n.id === id);
      row.querySelector(".b-label").addEventListener("input", (ev) => { node.label = ev.target.value; scheduleSync(); });
      row.querySelector(".b-label").addEventListener("change", () => renderEdges());
      row.querySelector(".b-shape").addEventListener("change", (ev) => {
        node.shape = ev.target.value;
        row.classList.toggle("is-decision", ev.target.value === "decision");
        row.classList.toggle("is-notif", ev.target.value === "notif");
        scheduleSync();
      });
      row.querySelector(".b-recipient").addEventListener("change", (ev) => { node.to = ev.target.value; scheduleSync(); });
      row.querySelector(".b-group").addEventListener("change", (ev) => {
        const v = ev.target.value;
        detachFromGroups(builder, id);
        if (v === "__new") {
          builder.groups = builder.groups || [];
          builder.groups.push({ id: newGroupId(builder), label: "", dir: crossDir(builder.dir), nodes: [id] });
        } else if (v) {
          const g = (builder.groups || []).find((x) => x.id === v);
          if (g) g.nodes.push(id);
        }
        // grupo vazio some da lista; com 1 etapa ainda espera a segunda
        builder.groups = (builder.groups || []).filter((g) => g.nodes.length);
        renderNodes(); scheduleSync();
      });
      row.querySelector(".builder-del").addEventListener("click", () => {
        builder.nodes = builder.nodes.filter((n) => n.id !== id);
        builder.edges = builder.edges.filter((e) => e.from !== id && e.to !== id);
        detachFromGroups(builder, id);
        renderNodes(); renderEdges(); scheduleSync();
      });
    });
  }

  function renderEdges() {
    const el = $("#edges-list");
    if (!builder.edges.length) { el.innerHTML = `<div class="builder-empty">Nenhuma ligação ainda. Clique em “+ Ligação”.</div>`; return; }
    el.innerHTML = builder.edges.map((e) => `
      <div class="builder-row" data-eid="${e.id}">
        <select class="b-from">${nodeOptions(e.from)}</select>
        <span class="b-arrow">→</span>
        <select class="b-to">${nodeOptions(e.to)}</select>
        <input type="text" class="b-edge-label" value="${esc(e.label || "")}" placeholder="rótulo (ex.: Sim)">
        <label class="b-dotted"><input type="checkbox" ${e.dotted ? "checked" : ""}> tracejada</label>
        <button type="button" class="builder-del" title="Remover ligação" aria-label="Remover">×</button>
      </div>`).join("");
    $$(".builder-row", el).forEach((row) => {
      const eid = row.dataset.eid;
      const edge = builder.edges.find((x) => x.id === eid);
      row.querySelector(".b-from").addEventListener("change", (ev) => { edge.from = ev.target.value; scheduleSync(); });
      row.querySelector(".b-to").addEventListener("change", (ev) => { edge.to = ev.target.value; scheduleSync(); });
      row.querySelector(".b-edge-label").addEventListener("input", (ev) => { edge.label = ev.target.value; scheduleSync(); });
      row.querySelector(".b-dotted input").addEventListener("change", (ev) => { edge.dotted = ev.target.checked; scheduleSync(); });
      row.querySelector(".builder-del").addEventListener("click", () => {
        builder.edges = builder.edges.filter((x) => x.id !== eid);
        renderEdges(); scheduleSync();
      });
    });
  }

  // gera o código a partir do builder, joga no textarea avançado e atualiza o preview
  function scheduleSync() {
    manualCode = false;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      const code = generateMermaid(builder);
      syncingCode = true;
      diagramSource.value = code;
      syncingCode = false;
      renderPreview(code);
    }, 300);
  }

  function setBuilderState(state) {
    builder = state;
    const dirInput = diagramForm.querySelector(`input[name="builder-dir"][value="${builder.dir}"]`) ||
                     diagramForm.querySelector('input[name="builder-dir"][value="TD"]');
    if (dirInput) dirInput.checked = true;
    renderNodes(); renderEdges();
    const code = generateMermaid(builder);
    syncingCode = true; diagramSource.value = code; syncingCode = false;
    renderPreview(code);
  }

  function starterState() {
    return {
      dir: "TD", nSeq: 2, eSeq: 1, gSeq: 0,
      nodes: [{ id: "n1", label: "Início", shape: "step" }, { id: "n2", label: "Fim", shape: "step" }],
      edges: [{ id: "e1", from: "n1", to: "n2", label: "", dotted: false }],
      groups: [],
    };
  }

  function openDiagramModal(mode, id) {
    editingDiagramId = mode === "edit" ? Number(id) : null;
    $("#diagram-modal-title").textContent = mode === "edit" ? "Editar diagrama" : "Novo diagrama";
    $("#diagram-flow-label").textContent = diagramaModulo() ? moduloMeta(diagramaModulo()).label : flowLabel(currentFlow);
    let state;
    if (mode === "edit") {
      const d = DIAGRAMS.find((x) => x.id === editingDiagramId);
      if (!d) return;
      diagramForm.titulo.value = d.titulo || "";
      diagramForm.kind.value = d.kind || "atual";
      diagramForm.descricao.value = d.descricao || "";
      state = parseMermaid(d.mermaid || "");
      if (!state.nodes.length) { state = starterState(); diagramSource.value = d.mermaid || ""; }
    } else {
      diagramForm.reset();
      // processo ainda não desenhado: o que se desenha é como ele deve funcionar
      diagramForm.kind.value = diagramaModulo() ? "ideal" : "atual";
      state = starterState();
    }
    const adv = $(".builder-advanced"); if (adv) adv.open = false;
    closeNodePopover();
    setBuilderState(state);
    diagramModal.hidden = false;
    setTimeout(() => { try { diagramForm.titulo.focus(); } catch (e) {} }, 30);
  }
  function closeDiagramModal() { diagramModal.hidden = true; editingDiagramId = null; closeNodePopover(); }

  // ---- clique-para-editar direto na pré-visualização ----
  const nodePop = $("#node-popover");
  let popNodeId = null;
  let pendingSelectId = null;   // etapa a selecionar no popover após o próximo render

  // renderiza o preview e (re)liga os cliques nas caixas
  function renderPreview(code) {
    renderMermaidInto($("#diagram-preview"), code).then(() => {
      attachPreviewEditing();
      if (pendingSelectId) {
        const g = findNodeG(pendingSelectId);
        if (g) openNodePopover(pendingSelectId, g);
        pendingSelectId = null;
      }
    });
  }

  function nodeIdFromG(g) {
    const m = /-flowchart-([A-Za-z0-9_]+)-\d+$/.exec(g.id || "");
    return m ? m[1] : null;
  }
  function findNodeG(id) {
    return $$("#diagram-preview svg g.node").find((g) => nodeIdFromG(g) === id) || null;
  }
  function attachPreviewEditing() {
    const svg = $("#diagram-preview svg");
    if (!svg) return;
    $$("g.node", svg).forEach((g) => {
      const id = nodeIdFromG(g);
      if (!id) return;
      g.addEventListener("click", (ev) => { ev.stopPropagation(); openNodePopover(id, g); });
    });
  }

  function openNodePopover(id, g) {
    const node = builder.nodes.find((n) => n.id === id);
    if (!node) return;
    popNodeId = id;
    $("#mm-pop-label").value = node.label || "";
    $("#mm-pop-shape").value = node.shape || "step";
    nodePop.hidden = false;
    const col = $(".diagram-preview-col");
    const cr = col.getBoundingClientRect();
    const gr = g.getBoundingClientRect();
    let left = gr.left - cr.left + gr.width / 2 - nodePop.offsetWidth / 2;
    let top = gr.bottom - cr.top + 8;
    left = Math.max(6, Math.min(left, col.clientWidth - nodePop.offsetWidth - 6));
    top = Math.max(6, Math.min(top, col.clientHeight - nodePop.offsetHeight - 6));
    nodePop.style.left = left + "px";
    nodePop.style.top = top + "px";
    setTimeout(() => { try { const el = $("#mm-pop-label"); el.focus(); el.select(); } catch (e) {} }, 20);
  }
  function closeNodePopover() { if (nodePop) { nodePop.hidden = true; } popNodeId = null; }

  async function submitDiagramForm(e) {
    e.preventDefault();
    const payload = {
      fluxo: diagramaFluxo(),
      kind: diagramForm.kind.value,
      titulo: diagramForm.titulo.value.trim(),
      descricao: diagramForm.descricao.value.trim(),
      mermaid: (manualCode ? diagramSource.value : generateMermaid(builder)).trim(),
      atualizado_por: testerName() || undefined,
    };
    if (!payload.titulo) { toast("Informe o título.", true); return; }
    if (!payload.mermaid) { toast("Informe o diagrama.", true); return; }
    const saveBtn = $("#diagram-save");
    saveBtn.disabled = true;
    try {
      if (editingDiagramId) {
        await api(`/api/diagramas/${editingDiagramId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        expandedDiagrams.add(editingDiagramId);   // deixa aberto pra ver o resultado
        toast("Diagrama atualizado");
      } else {
        const created = await api("/api/diagramas", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        if (created && created.id) expandedDiagrams.add(created.id);
        toast("Diagrama criado");
      }
      await loadDiagrams();
      closeDiagramModal();
    } catch (err) {
      toast("Erro ao salvar: " + err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deleteDiagram(id) {
    if (!confirm("Excluir este diagrama?")) return;
    try {
      await api(`/api/diagramas/${id}`, { method: "DELETE" });
      DIAGRAMS = DIAGRAMS.filter((d) => String(d.id) !== String(id));
      renderDiagrams();
      toast("Diagrama excluído");
    } catch (err) {
      toast("Erro ao excluir: " + err.message, true);
    }
  }

  // ---------------- edição inline direto no card (sem modal) ----------------
  // Cada card guarda seu próprio estado de builder enquanto está em edição.
  // As alterações regeram o Mermaid, redesenham o SVG e salvam sozinhas (debounce).
  const inlineState = new Map();   // id do diagrama -> { d, state, saveTimer, renaming }

  function enterInlineEdit(art, d) {
    // sai de qualquer outro card em edição (um de cada vez, evita confusão)
    $$(".diagram.editing").forEach((other) => { if (other !== art) exitInlineEdit(other); });
    const state = parseMermaid(d.mermaid || "");
    if (!state.nodes.length) { toast("Esse desenho é complexo demais pra editar aqui — use o editor completo.", true); return; }
    const st = { d, state, saveTimer: null, dirty: false, history: [cloneState(state)], hoverNodeId: null, hoverEdgeId: null, sel: new Set() };
    inlineState.set(d.id, st);
    art.classList.add("editing");
    const tb = art.querySelector(".inline-toolbar");
    if (tb) { tb.hidden = false; wireInlineToolbar(art, st); }
    const toggle = art.querySelector(".diagram-inline-toggle");
    if (toggle) { toggle.setAttribute("aria-pressed", "true"); toggle.classList.add("active"); const lbl = toggle.querySelector(".inline-toggle-label"); if (lbl) lbl.textContent = "Editando"; }
    syncInlineDirButtons(art, st);
    renderInlineCanvas(art, st);
  }

  function exitInlineEdit(art) {
    const id = Number(art.dataset.id);
    const st = inlineState.get(id);
    if (st && st.saveTimer) { clearTimeout(st.saveTimer); saveInline(art, st, true); }
    inlineState.delete(id);
    art.classList.remove("editing");
    const tb = art.querySelector(".inline-toolbar");
    if (tb) tb.hidden = true;
    const toggle = art.querySelector(".diagram-inline-toggle");
    if (toggle) { toggle.setAttribute("aria-pressed", "false"); toggle.classList.remove("active"); const lbl = toggle.querySelector(".inline-toggle-label"); if (lbl) lbl.textContent = "Editar aqui"; }
    // volta ao desenho estático limpo
    const canvas = art.querySelector(".diagram-canvas");
    const d = DIAGRAMS.find((x) => x.id === id);
    if (canvas && d) { canvas.dataset.rendered = "1"; renderMermaidInto(canvas, d.mermaid); }
  }

  function wireInlineToolbar(art, st) {
    const tb = art.querySelector(".inline-toolbar");
    if (!tb || tb.dataset.wired) return;
    tb.dataset.wired = "1";
    tb.addEventListener("click", (e) => e.stopPropagation());
    $$(".inline-dir-btn", tb).forEach((b) => b.addEventListener("click", () => {
      const before = st.state.dir;
      st.state.dir = b.dataset.dir;
      // grupo que estava cruzado com o desenho continua cruzado (segue lado a lado)
      (st.state.groups || []).forEach((g) => { if (g.dir === crossDir(before)) g.dir = crossDir(st.state.dir); });
      syncInlineDirButtons(art, st);
      commitInline(art, st);
    }));
    const addBtn = tb.querySelector(".inline-add-node");
    if (addBtn) addBtn.addEventListener("click", () => {
      const id = newNodeId(st.state);
      st.state.nodes.push({ id, label: "Nova etapa", shape: "step" });
      commitInline(art, st, id);
    });
    const addBotao = tb.querySelector(".inline-add-botao");
    if (addBotao) addBotao.addEventListener("click", () => {
      const id = newNodeId(st.state);
      st.state.nodes.push({ id, label: "Botão", shape: "botao" });
      commitInline(art, st, id);
    });
    const addDecision = tb.querySelector(".inline-add-decision");
    if (addDecision) addDecision.addEventListener("click", () => {
      const id = newNodeId(st.state);
      st.state.nodes.push({ id, label: "Decisão?", shape: "decision" });
      commitInline(art, st, id);
    });
    const addNotif = tb.querySelector(".inline-add-notif");
    if (addNotif) addNotif.addEventListener("click", () => {
      const id = newNodeId(st.state);
      // já entra endereçada ao técnico; o 👤 troca o destinatário
      st.state.nodes.push({ id, label: "", shape: "notif", to: "Técnico" });
      commitInline(art, st);
    });
    // chips "Onde acontece" e ⚙ (por delegação: a lista de chips é redesenhada quando o catálogo muda)
    tb.addEventListener("click", (e) => {
      const chip = e.target.closest(".inline-add-amb");
      if (chip) {
        const id = newNodeId(st.state);
        st.state.nodes.push({ id, label: "Nova etapa", shape: "step", ambiente: chip.dataset.slug });
        commitInline(art, st, id);
        return;
      }
      if (e.target.closest(".inline-amb-manage")) abreGerenciadorAmbientes();
    });
    $$(".inline-add-destaque", tb).forEach((b) => b.addEventListener("click", () => {
      const id = newNodeId(st.state);
      st.state.nodes.push({ id, label: "Destaque", shape: "step", estilo: b.dataset.cor });
      commitInline(art, st, id);   // já abre o nome pra renomear
    }));
    const linkBtn = tb.querySelector(".inline-link-btn");
    if (linkBtn) linkBtn.addEventListener("click", () => linkSelection(art, st));
    const groupBtn = tb.querySelector(".inline-group-btn");
    if (groupBtn) groupBtn.addEventListener("click", () => toggleGroupSelection(art, st));
    const undoBtn = tb.querySelector(".inline-undo");
    if (undoBtn) undoBtn.addEventListener("click", () => undoInline(art, st));
    const doneBtn = tb.querySelector(".inline-done");
    if (doneBtn) doneBtn.addEventListener("click", () => exitInlineEdit(art));
  }

  // ---- histórico (desfazer) ----
  const cloneState = (s) => JSON.parse(JSON.stringify(s));
  function pushHistory(st) {
    if (st._restoring) return;
    st.history = st.history || [];
    st.history.push(cloneState(st.state));
    if (st.history.length > 60) st.history.shift();
  }
  function updateUndoBtn(art, st) {
    const b = art.querySelector(".inline-undo");
    if (b) b.disabled = !st.history || st.history.length < 2;
  }
  function undoInline(art, st) {
    if (!st.history || st.history.length < 2) { toast("Nada pra desfazer"); return; }
    st.history.pop();                                   // descarta o estado atual
    st._restoring = true;
    st.state = cloneState(st.history[st.history.length - 1]);
    st._restoring = false;
    st.dirty = true;
    renderInlineCanvas(art, st);
    scheduleInlineSave(art, st);
    updateUndoBtn(art, st);
    toast("Desfeito");
  }

  // ---- seleção de caixas (Shift+clique) e agrupamento lado a lado ----
  function toggleSelect(art, st, nid) {
    try { window.getSelection().removeAllRanges(); } catch (e) { /* navegador sem seleção ativa */ }
    st.sel = st.sel || new Set();
    if (st.sel.has(nid)) st.sel.delete(nid); else st.sel.add(nid);
    paintSelection(art, st);
  }

  function clearSelection(art, st) {
    if (!st.sel || !st.sel.size) return false;
    st.sel.clear();
    paintSelection(art, st);
    return true;
  }

  function paintSelection(art, st) {
    // etapa apagada (ou desfeita) não continua selecionada
    if (st.sel) [...st.sel].forEach((id) => { if (!st.state.nodes.some((n) => n.id === id)) st.sel.delete(id); });
    const svg = art.querySelector(".diagram-canvas svg");
    if (svg) $$("g.node", svg).forEach((g) => {
      const nid = inlineNodeId(g);
      g.classList.toggle("inline-selected", !!(nid && st.sel && st.sel.has(nid)));
    });
    syncGroupBtn(art, st);
  }

  // grupo em que TODAS as caixas selecionadas já estão (aí o botão vira "desagrupar")
  function selectedGroup(st) {
    const sel = [...(st.sel || [])];
    if (sel.length < 2) return null;
    const g = groupOfNode(st.state, sel[0]);
    if (!g) return null;
    return sel.every((id) => g.nodes.includes(id)) ? g : null;
  }

  function syncGroupBtn(art, st) {
    const sel = [...(st.sel || [])];
    const n = sel.length;
    const b = art.querySelector(".inline-group-btn");
    if (b) {
      const g = selectedGroup(st);
      b.disabled = n < 2;
      b.classList.toggle("is-ungroup", !!g);
      b.textContent = g ? "⤫ Desagrupar" : n >= 2 ? `▭▭ Lado a lado (${n})` : "▭▭ Lado a lado";
    }
    // ligar só faz sentido com um par: a 1ª marcada é a origem, a 2ª o destino
    const lb = art.querySelector(".inline-link-btn");
    if (lb) {
      lb.disabled = n !== 2;
      lb.textContent = n === 2 ? `→ Ligar (${nodeShort(st, sel[0])} → ${nodeShort(st, sel[1])})` : "→ Ligar";
    }
  }

  // nome curto de uma etapa, pro rótulo do botão de ligar
  function nodeShort(st, id) {
    const n = st.state.nodes.find((x) => x.id === id);
    const txt = cleanLabel(n && n.label) || id;
    return txt.length > 11 ? txt.slice(0, 10) + "…" : txt;
  }

  // liga as duas caixas marcadas — o caminho sem arrastar, pra caixas distantes
  function linkSelection(art, st) {
    const sel = [...(st.sel || [])];
    if (sel.length !== 2) { toast("Marque 2 caixas com Shift+clique: primeiro a origem, depois o destino.", true); return; }
    const res = addEdgeBetween(st, sel[0], sel[1]);
    if (res === "dup") { toast("Essas caixas já estão ligadas."); return; }
    if (!res) return;
    st.sel.clear();
    commitInline(art, st);
    toast(res === "dotted" ? "Notificação ligada" : "Ligação criada");
  }

  function toggleGroupSelection(art, st) {
    const sel = [...(st.sel || [])];
    if (sel.length < 2) { toast("Selecione 2 ou mais caixas com Shift+clique.", true); return; }
    const existing = selectedGroup(st);
    if (existing) {
      st.state.groups = (st.state.groups || []).filter((g) => g.id !== existing.id);
      st.sel.clear();
      commitInline(art, st);
      toast("Grupo desfeito");
      return;
    }
    sel.forEach((id) => detachFromGroups(st.state, id));
    // a ordem dentro do grupo segue a ordem das etapas no desenho
    const members = st.state.nodes.filter((n) => sel.includes(n.id)).map((n) => n.id);
    st.state.groups = st.state.groups || [];
    st.state.groups.push({ id: newGroupId(st.state), label: "", dir: crossDir(st.state.dir), nodes: members });
    pruneGroups(st.state);
    st.sel.clear();
    commitInline(art, st);
    toast("Caixas alinhadas lado a lado");
  }

  // renomear o grupo direto sobre a moldura
  function startGroupRename(art, st, gid, rect, fxRect) {
    const fx = art.querySelector(".diagram-canvas .inline-fx");
    const g = (st.state.groups || []).find((x) => x.id === gid);
    if (!fx || !g) return;
    fx.querySelector(".inline-rename")?.remove();
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "inline-rename";
    inp.value = g.label || "";
    inp.placeholder = "nome do grupo (opcional)";
    inp.style.left = (rect.left - fxRect.left + rect.width / 2 - 90) + "px";
    inp.style.top = (rect.top - fxRect.top - 14) + "px";
    inp.style.width = "180px";
    fx.appendChild(inp);
    setTimeout(() => { inp.focus(); inp.select(); }, 10);
    let done = false;
    const commit = (save) => {
      if (done) return; done = true;
      if (save) { g.label = inp.value; commitInline(art, st); }
      else { inp.remove(); }
    };
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); commit(false); }
      ev.stopPropagation();
    });
    inp.addEventListener("blur", () => commit(true));
    inp.addEventListener("click", (ev) => ev.stopPropagation());
  }

  function syncInlineDirButtons(art, st) {
    $$(".inline-dir-btn", art).forEach((b) => b.classList.toggle("active", b.dataset.dir === st.state.dir));
  }

  // regenera código, redesenha e agenda salvamento. focusNodeId: renomeia essa etapa após desenhar.
  function commitInline(art, st, focusNodeId) {
    st.dirty = true;
    pushHistory(st);
    updateUndoBtn(art, st);
    renderInlineCanvas(art, st, focusNodeId);
    scheduleInlineSave(art, st);
  }

  function scheduleInlineSave(art, st) {
    setSaveState(art, "saving");
    if (st.saveTimer) clearTimeout(st.saveTimer);
    st.saveTimer = setTimeout(() => saveInline(art, st), 650);
  }

  async function saveInline(art, st, silent) {
    st.saveTimer = null;
    const mermaid = generateMermaid(st.state).trim();
    if (!mermaid) return;
    try {
      const updated = await api(`/api/diagramas/${st.d.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mermaid, atualizado_por: testerName() || undefined }),
      });
      st.d.mermaid = updated.mermaid;
      st.d.updated_at = updated.updated_at;
      st.d.atualizado_por = updated.atualizado_por;
      st.d.seeded = updated.seeded;
      const idx = DIAGRAMS.findIndex((x) => x.id === updated.id);
      if (idx >= 0) DIAGRAMS[idx] = Object.assign(DIAGRAMS[idx], { mermaid: updated.mermaid, updated_at: updated.updated_at, atualizado_por: updated.atualizado_por, seeded: updated.seeded });
      const foot = art.querySelector(".diagram-meta-foot");
      if (foot) foot.innerHTML = `${updated.atualizado_por ? `Atualizado por <span class="who">${esc(updated.atualizado_por)}</span> · ` : ""}${fmtWhen(updated.updated_at)}`;
      st.dirty = false;
      if (!silent) setSaveState(art, "saved");
    } catch (e) {
      setSaveState(art, "error");
      if (!silent) toast("Erro ao salvar: " + e.message, true);
    }
  }

  function setSaveState(art, s) {
    const el = art.querySelector(".inline-save-state");
    if (!el) return;
    el.className = "inline-save-state " + s;
    el.textContent = s === "saving" ? "salvando…" : s === "saved" ? "salvo ✓" : s === "error" ? "erro ao salvar" : "";
    if (s === "saved") { clearTimeout(setSaveState._t); setSaveState._t = setTimeout(() => { if (el.textContent === "salvo ✓") el.textContent = ""; }, 1600); }
  }

  // desenha o SVG editável e (re)constrói a camada de affordances por cima
  function renderInlineCanvas(art, st, focusNodeId) {
    const canvas = art.querySelector(".diagram-canvas");
    if (!canvas) return;
    canvas.dataset.rendered = "1";
    const code = generateMermaid(st.state);
    renderMermaidInto(canvas, code).then(() => {
      buildInlineAffordances(art, st);
      if (focusNodeId) startRename(art, st, focusNodeId);
    });
  }

  function inlineNodeId(g) {
    const m = /-flowchart-([A-Za-z0-9_]+)-\d+$/.exec(g.id || "");
    return m ? m[1] : null;
  }

  function buildInlineAffordances(art, st) {
    const canvas = art.querySelector(".diagram-canvas");
    const svg = canvas.querySelector("svg");
    if (!svg) return;
    canvas.classList.add("inline-canvas");
    // camada de overlay cobrindo exatamente o SVG
    let fx = canvas.querySelector(".inline-fx");
    if (fx) fx.remove();
    fx = document.createElement("div");
    fx.className = "inline-fx";
    canvas.appendChild(fx);
    fx.style.left = svg.offsetLeft + "px";
    fx.style.top = svg.offsetTop + "px";
    fx.style.width = svg.offsetWidth + "px";
    fx.style.height = svg.offsetHeight + "px";
    const fxRect = fx.getBoundingClientRect();

    // ---- nós: renomear no clique + botões +, forma e excluir ----
    $$("g.node", svg).forEach((g) => {
      const nid = inlineNodeId(g);
      const node = st.state.nodes.find((n) => n.id === nid);
      if (!node) return;
      g.classList.add("inline-node");
      // Shift+clique, pro navegador, estende a seleção de texto da página —
      // aqui ele marca a caixa, então a seleção nativa é cortada no mousedown
      g.addEventListener("mousedown", (ev) => {
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) ev.preventDefault();
      });
      g.addEventListener("click", (ev) => {
        if (ev.target.closest && ev.target.closest(".inline-node-fx")) return;
        ev.stopPropagation();
        // Shift/Ctrl+clique marca a caixa pra juntar lado a lado; clique simples renomeia
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey) { toggleSelect(art, st, nid); return; }
        startRename(art, st, nid);
      });
      const r = g.getBoundingClientRect();
      const left = r.left - fxRect.left, top = r.top - fxRect.top;
      const grp = document.createElement("div");
      grp.className = "inline-node-fx";
      grp.style.left = left + "px";
      grp.style.top = top + "px";
      grp.style.width = r.width + "px";
      grp.style.height = r.height + "px";
      grp.innerHTML =
        `<button type="button" class="ifx ifx-add" title="Clique: nova etapa · Arraste até uma caixa pra ligar">+</button>
         <button type="button" class="ifx ifx-shape" title="Alternar tipo: etapa / decisão / notificação"></button>
         <button type="button" class="ifx ifx-del" title="Excluir etapa">×</button>
         <button type="button" class="ifx ifx-tela" title="Tela desta etapa (protótipo)">🖼</button>
         ${node.shape === "step" ? `<button type="button" class="ifx ifx-cor" title="Cor da caixa">🎨</button>` : ""}`;
      const SHAPE_GLYPH = { step: "▭", botao: "▢", decision: "◇", notif: "🔔" };
      const shapeBtn = grp.querySelector(".ifx-shape");
      shapeBtn.textContent = SHAPE_GLYPH[node.shape] || "▭";
      // destinatário: só faz sentido em notificação
      if (node.shape === "notif") {
        const recBtn = document.createElement("button");
        recBtn.type = "button";
        recBtn.className = "ifx ifx-recipient";
        recBtn.textContent = "👤";
        recBtn.title = (node.to ? NOTIF_PHRASE[node.to] : "Sem destinatário") + " — clique pra trocar";
        grp.appendChild(recBtn);
        recBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const order = ["", ...NOTIF_RECIPIENTS];
          node.to = order[(order.indexOf(node.to || "") + 1) % order.length];
          commitInline(art, st);
        });
      }
      fx.appendChild(grp);
      // manter os botões visíveis enquanto o mouse está no nó ou no grupo;
      // e registrar qual caixa está sob o cursor (pra tecla Delete).
      // caixa agrupada acende junto os controles da moldura — a borda tracejada
      // é fina demais pra ser o único alvo de hover.
      const ownGroup = groupOfNode(st.state, nid);
      const groupBox = () => (ownGroup ? fx.querySelector(`.inline-group-fx[data-gid="${ownGroup.id}"]`) : null);
      const show = () => { grp.classList.add("hot"); st.hoverNodeId = nid; groupBox()?.classList.add("hot"); };
      const hide = () => { grp.classList.remove("hot"); if (st.hoverNodeId === nid) st.hoverNodeId = null; groupBox()?.classList.remove("hot"); };
      g.addEventListener("mouseenter", show); g.addEventListener("mouseleave", hide);
      grp.addEventListener("mouseenter", show); grp.addEventListener("mouseleave", hide);
      // + : clique cria uma etapa ligada; arrastar até outra caixa liga nela
      grp.querySelector(".ifx-add").addEventListener("mousedown", (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault(); ev.stopPropagation();
        startConnectDrag(art, st, nid, ev);
      });
      shapeBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const order = ["step", "botao", "decision", "notif"];
        node.shape = order[(order.indexOf(node.shape) + 1) % order.length];
        if (node.shape !== "step") { delete node.estilo; delete node.ambiente; }   // cor de destaque e ambiente só existem em etapa comum
        commitInline(art, st);
      });
      grp.querySelector(".ifx-tela").addEventListener("click", (ev) => {
        ev.stopPropagation();
        abreConstrutorTela(st.d.id, nid);
      });
      const corBtn = grp.querySelector(".ifx-cor");
      if (corBtn) corBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const jaAberto = $$(".ifx-pop").length > 0;
        $$(".ifx-pop").forEach((e) => e.remove());
        if (jaAberto && corBtn._aberto) { corBtn._aberto = false; return; }   // segundo clique no 🎨 fecha
        corBtn._aberto = true;
        const pop = document.createElement("div");
        pop.className = "ifx-pop";
        const ambAtual = AMBIENTES.find((a) => a.slug === node.ambiente);
        pop.innerHTML =
          `<div class="ifx-pop-sec">Onde acontece</div>` +
          `<div class="ifx-pop-amb">${AMBIENTES.length ? AMBIENTES.map((a) =>
            `<button type="button" class="ifx-pop-ambbtn${node.ambiente === a.slug ? " on" : ""}" data-amb="${esc(a.slug)}" title="${esc(a.nome)}">${amostraAmb(a)}<span>${esc(a.nome)}</span></button>`).join("")
            : `<span class="amb-vazio">nenhum ambiente — crie em ⚙ Ambientes</span>`}` +
          (node.ambiente && !ambAtual ? `<span class="amb-vazio">ambiente "${esc(node.ambiente)}" não existe mais</span>` : "") + `</div>` +
          `<div class="ifx-pop-sec">Destaque (só cor)</div>` +
          `<div class="ifx-pop-row">` + Object.entries(DESTAQUES).map(([k, d]) =>
            `<button type="button" class="ifx-pop-cor${node.estilo === k ? " on" : ""}" data-cor="${k}" title="${d.nome}" aria-label="${d.nome}" style="background:linear-gradient(135deg,${d.a},${d.b})"></button>`).join("") + `</div>` +
          `<button type="button" class="ifx-pop-auto${node.estilo || node.ambiente ? "" : " on"}" data-auto="1" title="Automático: cor do ator, início ou fim">Automático</button>`;
        pop.addEventListener("click", (e) => {
          const b = e.target.closest("button");
          if (!b || !pop.contains(b)) return;
          e.stopPropagation();
          // ambiente, destaque e automático são exclusivos entre si
          if (b.dataset.amb) { node.ambiente = b.dataset.amb; delete node.estilo; }
          else if (b.dataset.cor) { node.estilo = b.dataset.cor; delete node.ambiente; }
          else if (b.dataset.auto) { delete node.estilo; delete node.ambiente; }
          else return;
          pop.remove(); corBtn._aberto = false;
          commitInline(art, st);
        });
        pop.addEventListener("mousedown", (e) => e.stopPropagation());
        // camada fixa na tela (a área do fluxograma tem overflow e cortaria o seletor); em tela cheia nativa
        // só o elemento em tela cheia é exibido, então ele entra lá dentro
        (fsEl || document.body).appendChild(pop);
        const rb = corBtn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
        pop.style.left = Math.max(8, Math.min(rb.left + rb.width / 2 - pw / 2, window.innerWidth - pw - 8)) + "px";
        const abaixo = rb.bottom + 12;
        pop.style.top = (abaixo + ph > window.innerHeight - 8 ? Math.max(8, rb.top - ph - 12) : abaixo) + "px";
        // fecha ao clicar fora ou rolar a página (o seletor é fixo e não acompanharia a caixa)
        const fecha = () => { pop.remove(); corBtn._aberto = false; document.removeEventListener("click", fora, true); window.removeEventListener("scroll", fecha, true); };
        function fora(e2) { if (!pop.contains(e2.target) && e2.target !== corBtn) fecha(); }
        setTimeout(() => { document.addEventListener("click", fora, true); window.addEventListener("scroll", fecha, true); }, 0);
      });
      grp.querySelector(".ifx-del").addEventListener("click", (ev) => {
        ev.stopPropagation();
        st.state.nodes = st.state.nodes.filter((n) => n.id !== nid);
        st.state.edges = st.state.edges.filter((e) => e.from !== nid && e.to !== nid);
        detachFromGroups(st.state, nid); pruneGroups(st.state);
        if (st.sel) st.sel.delete(nid);
        commitInline(art, st);
      });
    });

    // ---- arestas: clicar tracejа/solta; botão de inverter no meio ----
    const edgePaths = $$(".edgePaths path.flowchart-link, .edgePaths path", svg);
    const usedEdge = new Set();
    edgePaths.forEach((path) => {
      // a corrente invisível dos grupos não é seta: não ganha controles
      if (path.classList.contains("edge-thickness-invisible")) return;
      const edge = edgeForPath(path, st.state, usedEdge);
      if (!edge) return;
      path.classList.add("inline-edge");
      path.style.cursor = "pointer";
      // caminho invisível "gordo" pra facilitar o clique na seta fina
      const hit = path.cloneNode();
      hit.classList.add("inline-edge-hit");
      hit.removeAttribute("id");
      hit.style.stroke = "transparent";
      hit.style.strokeWidth = "12px";
      hit.style.fill = "none";
      hit.style.pointerEvents = "stroke";
      hit.style.cursor = "pointer";
      path.parentNode.insertBefore(hit, path.nextSibling);
      // controles da seta no meio dela (rótulo / inverter / excluir) — só aparecem ao passar o mouse nessa aresta
      try {
        const p = path.getPointAtLength(path.getTotalLength() / 2);
        const sp = svg.createSVGPoint(); sp.x = p.x; sp.y = p.y;
        const scr = sp.matrixTransform(path.getScreenCTM());
        const lx = scr.x - fxRect.left, ly = scr.y - fxRect.top;
        // 1 clique traceja/solta na hora; o rótulo fica no botão "Aa"
        const onClick = (ev) => { ev.stopPropagation(); edge.dotted = !edge.dotted; commitInline(art, st); };
        [hit, path].forEach((el) => el.addEventListener("click", onClick));
        const ctrls = document.createElement("div");
        ctrls.className = "inline-edge-fx";
        ctrls.style.left = lx + "px";
        ctrls.style.top = ly + "px";
        ctrls.innerHTML =
          `<button type="button" class="ifx ifx-edge-label" title="Rótulo da seta (ex.: Sim / Não)">Aa</button>
           <button type="button" class="ifx ifx-reverse" title="Inverter o sentido da seta">⇄</button>
           <button type="button" class="ifx ifx-edge-del" title="Excluir esta ligação">×</button>`;
        fx.appendChild(ctrls);
        ctrls.querySelector(".ifx-edge-label").addEventListener("click", (ev) => {
          ev.stopPropagation();
          startEdgeLabelEdit(art, st, edge.id, lx, ly);
        });
        ctrls.querySelector(".ifx-reverse").addEventListener("click", (ev) => {
          ev.stopPropagation();
          const t = edge.from; edge.from = edge.to; edge.to = t;
          commitInline(art, st);
        });
        ctrls.querySelector(".ifx-edge-del").addEventListener("click", (ev) => {
          ev.stopPropagation();
          st.state.edges = st.state.edges.filter((x) => x.id !== edge.id);
          commitInline(art, st);
        });
        let hideT = null;
        const showRev = () => { clearTimeout(hideT); ctrls.classList.add("hot"); st.hoverEdgeId = edge.id; };
        const hideRev = () => { hideT = setTimeout(() => ctrls.classList.remove("hot"), 120); if (st.hoverEdgeId === edge.id) st.hoverEdgeId = null; };
        [hit, path, ctrls].forEach((el) => { el.addEventListener("mouseenter", showRev); el.addEventListener("mouseleave", hideRev); });
      } catch (e) { /* getPointAtLength pode falhar em curvas raras — segue sem os controles */ }
    });

    // ---- molduras de grupo: nome, sentido, ordem e desagrupar ----
    $$("g.cluster", svg).forEach((c) => {
      const g = (st.state.groups || []).find((x) => (c.id || "") === x.id || (c.id || "").endsWith("-" + x.id));
      if (!g) return;
      const r = c.getBoundingClientRect();
      const box = document.createElement("div");
      box.className = "inline-group-fx";
      box.dataset.gid = g.id;
      box.style.left = (r.left - fxRect.left) + "px";
      box.style.top = (r.top - fxRect.top) + "px";
      box.style.width = r.width + "px";
      box.style.height = r.height + "px";
      box.innerHTML =
        `<div class="grp-tools">
           <button type="button" class="ifx ifx-grp-label" title="Nome do grupo">Aa</button>
           <button type="button" class="ifx ifx-grp-dir" title="Virar o grupo: lado a lado / empilhado">${(g.dir || "LR") === "LR" ? "↔" : "↕"}</button>
           <button type="button" class="ifx ifx-grp-order" title="Inverter a ordem das caixas">⇄</button>
           <button type="button" class="ifx ifx-grp-del" title="Desagrupar (as caixas continuam no fluxo)">⤫</button>
         </div>`;
      fx.appendChild(box);
      const show = () => box.classList.add("hot");
      const hide = () => box.classList.remove("hot");
      c.addEventListener("mouseenter", show); c.addEventListener("mouseleave", hide);
      box.addEventListener("mouseenter", show); box.addEventListener("mouseleave", hide);
      box.querySelector(".ifx-grp-label").addEventListener("click", (ev) => {
        ev.stopPropagation(); startGroupRename(art, st, g.id, r, fxRect);
      });
      box.querySelector(".ifx-grp-dir").addEventListener("click", (ev) => {
        ev.stopPropagation();
        g.dir = (g.dir || "LR") === "LR" ? "TB" : "LR";
        commitInline(art, st);
      });
      box.querySelector(".ifx-grp-order").addEventListener("click", (ev) => {
        ev.stopPropagation();
        g.nodes.reverse();
        commitInline(art, st);
      });
      box.querySelector(".ifx-grp-del").addEventListener("click", (ev) => {
        ev.stopPropagation();
        st.state.groups = (st.state.groups || []).filter((x) => x.id !== g.id);
        commitInline(art, st);
      });
    });

    paintSelection(art, st);
  }

  // cria a ligação entre duas caixas — usada pelo arrasto do "+" e pelo botão "Ligar".
  // devolve "dup" se a seta já existe, "dotted" quando envolve notificação (aviso
  // lateral, não fluxo principal) ou "ok".
  function addEdgeBetween(st, from, to) {
    if (!from || !to || from === to) return null;
    if (st.state.edges.some((e) => e.from === from && e.to === to)) return "dup";
    const isNotif = (id) => { const n = st.state.nodes.find((x) => x.id === id); return n && n.shape === "notif"; };
    const dotted = isNotif(from) || isNotif(to);
    st.state.edges.push({ id: newEdgeId(st.state), from, to, label: "", dotted });
    return dotted ? "dotted" : "ok";
  }

  // arrastar do "+" de uma caixa até outra pra criar a ligação.
  // sem arrastar (só clique) mantém o atalho de criar uma etapa nova já ligada.
  function startConnectDrag(art, st, sourceId, downEv) {
    const canvas = art.querySelector(".diagram-canvas");
    const fx = canvas && canvas.querySelector(".inline-fx");
    const svg = canvas && canvas.querySelector("svg");
    if (!fx || !svg) return;
    // tudo em coordenadas de documento: a página rola durante o arrasto (caixa
    // longe, fora da tela) e retângulos de viewport ficariam desatualizados.
    const docRect = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left + window.scrollX, top: r.top + window.scrollY,
               right: r.right + window.scrollX, bottom: r.bottom + window.scrollY,
               width: r.width, height: r.height };
    };
    const fxRect = docRect(fx);
    const toLocal = (cx, cy) => [cx + window.scrollX - fxRect.left, cy + window.scrollY - fxRect.top];
    const nodes = $$("g.node", svg).map((g) => {
      const id = inlineNodeId(g); if (!id) return null;
      return { id, g, r: docRect(g) };
    }).filter(Boolean);
    const src = nodes.find((n) => n.id === sourceId);
    if (!src) return;
    const nodeAt = (cx, cy) => {
      const x = cx + window.scrollX, y = cy + window.scrollY;
      return nodes.find((n) => x >= n.r.left && x <= n.r.right && y >= n.r.top && y <= n.r.bottom);
    };

    // linha-fantasma que segue o cursor. Um <div> girado (não um <svg> aninhado,
    // que a regra global ".diagram-canvas svg { height:auto }" colapsava pra 0×0).
    const sx = src.r.left - fxRect.left + src.r.width / 2;
    const sy = src.r.top - fxRect.top + src.r.height / 2;
    const line = document.createElement("div");
    line.className = "inline-drag-line";
    line.style.left = sx + "px";
    line.style.top = sy + "px";
    fx.appendChild(line);
    const drawLine = (lx, ly) => {
      const dx = lx - sx, dy = ly - sy;
      line.style.width = Math.hypot(dx, dy) + "px";
      line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    };
    document.body.classList.add("inline-connecting");

    let dragging = false, hovered = null, last = downEv;
    // redesenha a linha e marca a caixa sob o cursor (a partir da última posição
    // conhecida — vale tanto pro mousemove quanto pra rolagem automática)
    const apply = () => {
      const [lx, ly] = toLocal(last.clientX, last.clientY);
      drawLine(lx, ly);
      const tgt = nodeAt(last.clientX, last.clientY);
      if (hovered && (!tgt || tgt.g !== hovered)) hovered.classList.remove("inline-drop-target");
      if (tgt && tgt.id !== sourceId) { tgt.g.classList.add("inline-drop-target"); hovered = tgt.g; }
      else if (!tgt) hovered = null;
    };
    // perto da borda da janela a página rola sozinha, senão não dá pra alcançar
    // uma caixa que está fora da tela sem soltar o arrasto.
    // o "scroll-behavior:smooth" do CSS anima cada scrollBy e uma rolagem de
    // 16 em 16ms ficaria travada — durante o arrasto ela volta a ser instantânea.
    const rootStyle = document.documentElement.style;
    const prevBehavior = rootStyle.scrollBehavior;
    rootStyle.scrollBehavior = "auto";
    const EDGE = 80, SPEED = 16;
    const autoScroll = () => {
      if (!dragging) return;
      const y = last.clientY, h = window.innerHeight;
      let dy = 0;
      if (y < EDGE) dy = -SPEED * (1 - y / EDGE) - 3;
      else if (y > h - EDGE) dy = SPEED * (1 - (h - y) / EDGE) + 3;
      if (dy) { window.scrollBy(0, dy); apply(); }
    };
    const autoTimer = setInterval(autoScroll, 16);

    const move = (e) => {
      last = e;
      const dx = e.clientX - downEv.clientX, dy = e.clientY - downEv.clientY;
      if (!dragging && Math.hypot(dx, dy) < 5) return;
      dragging = true;
      apply();
    };
    const up = (e) => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      clearInterval(autoTimer);
      rootStyle.scrollBehavior = prevBehavior;
      document.body.classList.remove("inline-connecting");
      if (hovered) hovered.classList.remove("inline-drop-target");
      line.remove();
      if (!dragging) {
        // clique puro: cria etapa nova já ligada (atalho antigo)
        const id = newNodeId(st.state);
        st.state.nodes.push({ id, label: "Nova etapa", shape: "step" });
        st.state.edges.push({ id: newEdgeId(st.state), from: sourceId, to: id, label: "", dotted: false });
        commitInline(art, st, id);
        return;
      }
      const tgt = nodeAt(e.clientX, e.clientY);
      if (!tgt || tgt.id === sourceId) return;   // soltou no vazio (ou nela mesma): cancela
      const res = addEdgeBetween(st, sourceId, tgt.id);
      if (res === "dup") { toast("Essas caixas já estão ligadas."); return; }
      if (!res) return;
      commitInline(art, st);
      toast(res === "dotted" ? "Notificação ligada ao lado" : "Ligação criada");
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  }

  // casa um <path> de aresta renderizado com a aresta do estado.
  // o Mermaid expõe o par origem/destino em data-id (ex.: "L_B_B_0"); o id do
  // elemento vem prefixado ("mmd-2-L_B_B_0"), então preferimos o data-id.
  function edgeForPath(path, state, used) {
    const raw = path.getAttribute("data-id") || path.id || "";
    const m = /L[_-](.+?)[_-](.+?)[_-]\d+$/.exec(raw);
    let from = null, to = null;
    if (m) { from = m[1]; to = m[2]; }
    let cands = state.edges;
    if (from && to) cands = state.edges.filter((e) => e.from === from && e.to === to);
    const pick = cands.find((e) => !used.has(e.id)) || cands[0];
    if (pick) used.add(pick.id);
    return pick || null;
  }

  // renomear uma etapa direto sobre a caixa (input flutuante, sem janelinha)
  function startRename(art, st, nid) {
    const canvas = art.querySelector(".diagram-canvas");
    const fx = canvas.querySelector(".inline-fx");
    const svg = canvas.querySelector("svg");
    if (!fx || !svg) return;
    const g = $$("g.node", svg).find((x) => inlineNodeId(x) === nid);
    const node = st.state.nodes.find((n) => n.id === nid);
    if (!g || !node) return;
    fx.querySelector(".inline-rename")?.remove();
    const fxRect = fx.getBoundingClientRect();
    const r = g.getBoundingClientRect();
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "inline-rename";
    inp.value = node.label || "";
    inp.style.left = (r.left - fxRect.left - 6) + "px";
    inp.style.top = (r.top - fxRect.top + r.height / 2 - 15) + "px";
    inp.style.width = Math.max(120, r.width + 12) + "px";
    fx.appendChild(inp);
    setTimeout(() => { inp.focus(); inp.select(); }, 10);
    let done = false;
    const commit = (save) => {
      if (done) return; done = true;
      if (save) { node.label = inp.value; commitInline(art, st); }
      else { inp.remove(); }
    };
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); commit(false); }
      ev.stopPropagation();
    });
    inp.addEventListener("blur", () => commit(true));
    inp.addEventListener("click", (ev) => ev.stopPropagation());
  }

  // rotular uma seta direto no meio dela (ex.: Sim / Não numa decisão)
  function startEdgeLabelEdit(art, st, edgeId, lx, ly) {
    const canvas = art.querySelector(".diagram-canvas");
    const fx = canvas && canvas.querySelector(".inline-fx");
    const edge = st.state.edges.find((e) => e.id === edgeId);
    if (!fx || !edge) return;
    fx.querySelector(".inline-rename")?.remove();
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "inline-rename inline-edge-input";
    inp.value = edge.label || "";
    inp.placeholder = "rótulo (ex.: Sim)";
    inp.style.left = (lx - 55) + "px";
    inp.style.top = (ly - 14) + "px";
    inp.style.width = "110px";
    fx.appendChild(inp);
    setTimeout(() => { inp.focus(); inp.select(); }, 10);
    let done = false;
    const commit = (save) => {
      if (done) return; done = true;
      if (save) { edge.label = inp.value; commitInline(art, st); }
      else { inp.remove(); }
    };
    inp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); commit(false); }
      ev.stopPropagation();
    });
    inp.addEventListener("blur", () => commit(true));
    inp.addEventListener("click", (ev) => ev.stopPropagation());
  }

  // atalhos de teclado enquanto um card está em edição inline
  document.addEventListener("keydown", (e) => {
    const art = $(".diagram.editing");
    if (!art) return;
    const st = inlineState.get(Number(art.dataset.id));
    if (!st) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
    // Esc solta a seleção de caixas
    if (e.key === "Escape" && !typing) { if (clearSelection(art, st)) e.preventDefault(); return; }
    // Ctrl/Cmd+Z desfaz
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z")) {
      if (typing) return;   // deixa o desfazer nativo do campo de texto
      e.preventDefault(); undoInline(art, st); return;
    }
    // Delete/Backspace apaga a caixa (ou a seta) sob o mouse
    if ((e.key === "Delete" || e.key === "Backspace") && !typing) {
      if (st.hoverNodeId) {
        e.preventDefault();
        const nid = st.hoverNodeId; st.hoverNodeId = null;
        st.state.nodes = st.state.nodes.filter((n) => n.id !== nid);
        st.state.edges = st.state.edges.filter((ed) => ed.from !== nid && ed.to !== nid);
        detachFromGroups(st.state, nid); pruneGroups(st.state);
        if (st.sel) st.sel.delete(nid);
        commitInline(art, st);
      } else if (st.hoverEdgeId) {
        e.preventDefault();
        const eid = st.hoverEdgeId; st.hoverEdgeId = null;
        st.state.edges = st.state.edges.filter((ed) => ed.id !== eid);
        commitInline(art, st);
      }
    }
  });

  $$(".view-tab").forEach((t) => t.addEventListener("click", () => switchView(t.dataset.view)));
  $("#btn-add-diagram").addEventListener("click", () => openDiagramModal("create"));
  $("#diagrams-empty-add").addEventListener("click", () => openDiagramModal("create"));
  $("#btn-add-diagram-modulo").addEventListener("click", () => openDiagramModal("create"));
  $("#ajustes-diagramas-add").addEventListener("click", () => openDiagramModal("create"));
  diagramForm.addEventListener("submit", submitDiagramForm);
  // builder: adicionar etapa / ligação
  $("#add-node").addEventListener("click", () => {
    builder.nodes.push({ id: newNodeId(), label: "Nova etapa", shape: "step" });
    renderNodes(); renderEdges(); scheduleSync();
  });
  $("#add-edge").addEventListener("click", () => {
    if (!builder.nodes.length) { toast("Adicione ao menos uma etapa primeiro.", true); return; }
    const first = builder.nodes[0].id;
    const second = (builder.nodes[1] || builder.nodes[0]).id;
    builder.edges.push({ id: "e" + (++builder.eSeq), from: first, to: second, label: "", dotted: false });
    renderEdges(); scheduleSync();
  });
  // builder: sentido (vertical/horizontal)
  $$('input[name="builder-dir"]', diagramForm).forEach((r) => {
    r.addEventListener("change", (ev) => { if (ev.target.checked) { builder.dir = ev.target.value; scheduleSync(); } });
  });
  // modo avançado: edição manual do código volta pro builder (best-effort)
  diagramSource.addEventListener("input", () => {
    if (syncingCode) return;
    manualCode = true;
    const state = parseMermaid(diagramSource.value);
    if (state.nodes.length) { builder = state; renderNodes(); renderEdges(); }
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => renderPreview(diagramSource.value), 300);
  });
  // popover de edição direto no desenho
  $("#mm-pop-label").addEventListener("input", (ev) => {
    const node = builder.nodes.find((n) => n.id === popNodeId);
    if (!node) return;
    node.label = ev.target.value;
    const inp = document.querySelector(`#nodes-list .builder-row[data-id="${popNodeId}"] .b-label`);
    if (inp) inp.value = ev.target.value;
    scheduleSync();
  });
  $("#mm-pop-shape").addEventListener("change", (ev) => {
    const node = builder.nodes.find((n) => n.id === popNodeId);
    if (!node) return;
    node.shape = ev.target.value;
    renderNodes(); scheduleSync();
  });
  $("#mm-pop-add").addEventListener("click", () => {
    if (!popNodeId) return;
    const id = newNodeId();
    builder.nodes.push({ id, label: "Nova etapa", shape: "step" });
    builder.edges.push({ id: "e" + (++builder.eSeq), from: popNodeId, to: id, label: "", dotted: false });
    renderNodes(); renderEdges();
    pendingSelectId = id;   // abre o popover já na nova etapa
    scheduleSync();
  });
  $("#mm-pop-del").addEventListener("click", () => {
    if (!popNodeId) return;
    const id = popNodeId;
    builder.nodes = builder.nodes.filter((n) => n.id !== id);
    builder.edges = builder.edges.filter((e) => e.from !== id && e.to !== id);
    closeNodePopover();
    renderNodes(); renderEdges(); scheduleSync();
  });
  $("#mm-pop-close").addEventListener("click", closeNodePopover);
  // clicar no fundo da pré-visualização fecha o popover (clique numa caixa não borbulha)
  $("#diagram-preview").addEventListener("click", () => closeNodePopover());

  $("#diagram-close").addEventListener("click", closeDiagramModal);
  $("#diagram-cancel").addEventListener("click", closeDiagramModal);
  diagramModal.addEventListener("click", (e) => { if (e.target.id === "diagram-modal") closeDiagramModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || diagramModal.hidden) return;
    if (!nodePop.hidden) { closeNodePopover(); return; }   // Esc fecha o popover antes do modal
    closeDiagramModal();
  });
  // título/badge iniciais coerentes com o fluxo atual
  onFlowChangedForDiagrams();

  // ---------------- situações (cenários com estágios do chamado) ----------------
  // Cada Situação descreve um cenário completo (ex.: "chamado sem aceite") e se
  // desdobra em vários estágios do chamado — cada estágio é um mini caso de teste
  // (status, observações e prints próprios). Vive dentro do fluxo, ao lado dos
  // Grupos A/B/C/D, sem misturar com eles.
  let SITUACOES = [];
  let situacoesLoaded = false;
  const expandedSituacoes = new Set();   // codes das situações abertas (recolhidas por padrão)
  const sitActiveFilters = { situacao: "", frente: "", status: "" };
  const forcedOpenSituacoes = new Set();   // codes abertas TEMPORARIAMENTE por um filtro ativo (não mexe em expandedSituacoes)
  const STANDARD_STAGES = [
    "01 · Criar OS", "02 · Buscando Técnico", "03 · Téc. Aceitou", "04 · Agendado",
    "05 · Téc. em Deslocamento", "06 · Aguardando Liberação", "07 · Téc. em Atendimento",
    "08 · Acompanhamento N2", "09 · Aguardando RAT", "10 · Em Revisão",
    "11 · Atividade Concluída", "12 · Notificações (transversal)",
  ];

  function situacaoFlow(s) { return s.fluxo || "C"; }
  function findSituacao(code) { return SITUACOES.find((s) => s.code === code); }
  function findEstagio(sitCode, estagioId) {
    const s = findSituacao(sitCode);
    return s ? s.estagios.find((e) => e.id === estagioId) : null;
  }

  async function loadSituacoes() {
    if (!situacoesLoaded) $("#situacoes-loading").hidden = false;
    try {
      SITUACOES = await api("/api/situacoes");
      situacoesLoaded = true;
      $("#situacoes-loading").hidden = true;
      renderSituacoes();
    } catch (e) {
      $("#situacoes-loading").textContent = "Erro ao carregar situações: " + e.message;
    }
  }

  function estagioShotThumb(shot, sitCode, estagioId) {
    return `<div class="shot-thumb" data-shot="${shot.id}">
      <img src="/api/situacao-screenshots/${shot.id}" alt="${esc(shot.filename)}" loading="lazy">
      <button class="del" data-del-sit-shot="${shot.id}" data-sit="${esc(sitCode)}" data-estagio="${estagioId}" title="Remover print">✕</button>
    </div>`;
  }

  function estagioObsList(observations) {
    if (!observations || !observations.length) {
      return `<div class="obs-empty">Nenhuma observação ainda.</div>`;
    }
    return observations.map(obsItemHtml).join("");
  }

  function estagioCard(sit, e, idx) {
    const stCode = STATUS_CODE[statusGeral(e)] || "nt";
    const frontCode = FRONT_CODE[e.frente] || "trv";
    const shots = (e.screenshots || []).map((s) => estagioShotThumb(s, sit.code, e.id)).join("");
    // o texto da situação (título/descrição) entra no search de cada estágio —
    // assim buscar pelo nome do cenário mostra todos os estágios dele, mesmo que
    // o texto buscado não apareça no estágio em si
    const search = (sit.titulo + " " + sit.descricao + " " + e.nome + " " + e.resultado_esperado).toLowerCase();
    return `<article class="estagio st-${stCode}" data-sit="${esc(sit.code)}" data-estagio-id="${e.id}"
        data-paste-key="estagio:${e.id}"
        data-frente="${esc(e.frente)}" data-status="${esc(statusGeral(e))}" data-search="${esc(search)}">
      <div class="estagio-head">
        <span class="estagio-num">Estágio ${idx}</span>
        <span class="tag front-${frontCode}">${esc(e.frente)}</span>
        <span class="estagio-nome">${esc(e.nome)}</span>
        ${statusGeralHtml(e)}
        <div class="estagio-actions">
          <button type="button" class="case-icon-btn" data-edit-estagio title="Editar estágio" aria-label="Editar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" class="case-icon-btn danger" data-del-estagio title="Excluir estágio" aria-label="Excluir">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
      ${e.passos ? `<div class="blk wide"><div class="k">Passos</div><div class="v">${esc(e.passos)}</div></div>` : ""}
      <div class="blk wide result"><div class="k">Resultado esperado</div><div class="v">${esc(e.resultado_esperado)}</div></div>
      <div class="estagio-foot">
        <div class="status-niveis">
          ${NIVEIS.map((n) => nivelStatusHtml(e, n)).join("")}
        </div>
        ${statusGeral(e) === "Reprovado" ? `<div class="status-row">
          <button type="button" class="adjust-btn" data-adjust title="Limpa os dois níveis e devolve pra fila de reteste">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
            Ajustado, retestar
          </button>
        </div>` : ""}
        <div class="obs-row">
          <div class="obs-list">${estagioObsList(e.observations)}</div>
          <div class="obs-add">
            <textarea class="obs-input" rows="1" placeholder="Adicionar observação..."></textarea>
            <button type="button" class="obs-add-btn">Adicionar</button>
          </div>
          <div class="obs-add-meta">
            ${nivelPickerHtml()}
            ${corPickerHtml("", "obs-cores-add")}
          </div>
        </div>
        <div class="shots-row">
          <div class="shots-grid">${shots}</div>
          <label class="upload-zone" title="Anexar print">
            +
            <input type="file" accept="image/*" class="shot-input">
          </label>
        </div>
      </div>
    </article>`;
  }

  function situacaoProgress(sit) {
    const total = sit.estagios.length;
    // "testado" aqui é o estágio com os DOIS níveis fechados — é o que a barra promete
    const done = sit.estagios.filter((e) => ["Aprovado", "N/A"].includes(statusGeral(e))).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }

  function situacaoCard(sit) {
    const { total, done, pct } = situacaoProgress(sit);
    const open = expandedSituacoes.has(sit.code);
    const stages = sit.estagios.map((e, i) => estagioCard(sit, e, i + 1)).join("");
    return `<section class="situacao ${open ? "" : "collapsed"}" data-code="${esc(sit.code)}">
      <div class="situacao-head">
        <button type="button" class="situacao-toggle" aria-label="Abrir/recolher" aria-expanded="${open ? "true" : "false"}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <span class="situacao-badge">Situação</span>
        <span class="situacao-title">${esc(sit.titulo)}</span>
        <span class="situacao-progress-mini">${done}/${total}</span>
        <div class="case-actions">
          <button type="button" class="case-icon-btn" data-edit-situacao="${esc(sit.code)}" title="Editar situação" aria-label="Editar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" class="case-icon-btn danger" data-del-situacao="${esc(sit.code)}" title="Excluir situação" aria-label="Excluir">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
        <span class="situacao-code-mini">${esc(sit.code)}</span>
      </div>
      <div class="situacao-body">
        <p class="situacao-desc">${esc(sit.descricao)}</p>
        <div class="situacao-progress">
          <div class="situacao-bar"><i style="width:${pct}%"></i></div>
          <span class="situacao-progress-label">${done}/${total} estágios validados nos dois níveis</span>
        </div>
        <div class="reg-row">
          <label class="reg-field">
            <span class="reg-k">Chamado testado</span>
            <input class="situacao-chamado" type="text" value="${esc(sit.chamado || "")}" placeholder="qual chamado foi testado nesta situação" autocomplete="off">
          </label>
        </div>
        <div class="tiflux-bloco">
          <span class="reg-k">Nome do chamado no Tiflux</span>
          ${nomeTifluxHtml(sit.code, "interno", "Técnica")}
          ${nomeTifluxHtml(sit.code, "operacao", "Operação")}
        </div>
        <div class="situacao-stages">${stages}</div>
        <button type="button" class="add-btn situacao-add-estagio" data-add-estagio="${esc(sit.code)}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Estágio
        </button>
      </div>
    </section>`;
  }

  function renderSituacoes() {
    const flowSits = SITUACOES.filter((s) => situacaoFlow(s) === currentFlow);
    const emptyEl = $("#situacoes-empty");
    if (!flowSits.length) {
      $("#situacoes").innerHTML = "";
      $("#situacoes-empty-badge").textContent = flowLabel(currentFlow);
      emptyEl.hidden = false;
      buildSituacaoFilters(flowSits);
      updateSituacaoStats(flowSits);
      return;
    }
    emptyEl.hidden = true;
    $("#situacoes").innerHTML = flowSits.map(situacaoCard).join("");
    attachSituacaoHandlers();
    aplicarAlvoPrint();
    buildSituacaoFilters(flowSits);
    applySituacaoFilters();
    updateSituacaoStats(flowSits);
  }

  // ---------------- situações: KPIs + filtros ----------------
  function allEstagios(flowSits) {
    return flowSits.flatMap((s) => s.estagios);
  }

  function updateSituacaoStats(flowSits) {
    const counts = {};
    STATUS_GERAIS.forEach((st) => { counts[st] = 0; });
    allEstagios(flowSits).forEach((e) => { const st = statusGeral(e); counts[st] = (counts[st] || 0) + 1; });
    $("#sit-stat-nt").textContent = counts["Não testado"];
    $("#sit-stat-pend-op").textContent = counts["Pendente na operação"];
    $("#sit-stat-pend-tec").textContent = counts["Pendente na técnica"];
    $("#sit-stat-ok").textContent = counts["Aprovado"];
    $("#sit-stat-bad").textContent = counts["Reprovado"];
    $("#sit-stat-warn").textContent = counts["Bloqueado"];
    $("#sit-stat-na").textContent = counts["N/A"];
    $$("#sit-stat-strip .stat").forEach((t) => t.classList.toggle("active", t.dataset.k === sitActiveFilters.status));
  }
  $$("#sit-stat-strip .stat").forEach((tile) => {
    tile.addEventListener("click", () => {
      const k = tile.dataset.k;
      sitActiveFilters.status = sitActiveFilters.status === k ? "" : k;
      $$("#sit-chips-status .chip").forEach((b) => b.classList.toggle("active", b.dataset.val === sitActiveFilters.status));
      $$("#sit-stat-strip .stat").forEach((t) => t.classList.toggle("active", t.dataset.k === sitActiveFilters.status));
      applySituacaoFilters();
    });
  });

  function buildSitChipGroup(containerId, filterKey, values, colorMap) {
    const el = document.getElementById(containerId);
    el.innerHTML = values.map(({ label, val }) => {
      const colorClass = colorMap && colorMap[label] ? colorMap[label] : "";
      const active = sitActiveFilters[filterKey] === val;
      return `<button type="button" class="chip ${colorClass} ${active ? "active" : ""}" data-key="${filterKey}" data-val="${esc(val)}">${esc(label)}</button>`;
    }).join("");
    $$(".chip", el).forEach((btn) => {
      btn.addEventListener("click", () => {
        sitActiveFilters[btn.dataset.key] = btn.dataset.val;
        $$(".chip", el).forEach((b) => b.classList.toggle("active", b.dataset.val === btn.dataset.val));
        if (filterKey === "status") $$("#sit-stat-strip .stat").forEach((t) => t.classList.toggle("active", t.dataset.k === sitActiveFilters.status));
        applySituacaoFilters();
      });
    });
  }

  function buildSituacaoFilters(flowSits) {
    const uniq = (arr) => [...new Set(arr)];
    buildSitChipGroup("sit-chips-situacao", "situacao",
      [{ label: "Todas", val: "" }, ...flowSits.map((s) => ({ label: s.titulo, val: s.code }))]);
    buildSitChipGroup("sit-chips-frente", "frente",
      [{ label: "Todas", val: "" }, ...uniq(allEstagios(flowSits).map((e) => e.frente)).map((v) => ({ label: v, val: v }))],
      FRENT_CHIP_CLASS);
    buildSitChipGroup("sit-chips-status", "status",
      [{ label: "Todos", val: "" }, ...STATUS_GERAIS.map((v) => ({ label: v, val: v }))],
      STATUS_CHIP_CLASS);
  }

  function updateSituacaoFiltersActiveCount() {
    const n = ["situacao", "frente", "status"].filter((k) => sitActiveFilters[k]).length;
    const el = $("#sit-filters-active-count");
    if (el) { el.textContent = n; el.hidden = n === 0; }
  }

  function applySituacaoFilters() {
    const { situacao: sitSel, frente: fr, status: st } = sitActiveFilters;
    const q = $("#sit-f-busca").value.trim().toLowerCase();
    const anyActive = !!(sitSel || fr || st || q);

    $$(".situacao").forEach((card) => {
      const sitCode = card.dataset.code;
      if (sitSel && sitCode !== sitSel) {
        card.classList.add("sit-hidden");
        return;
      }
      card.classList.remove("sit-hidden");

      let anyVisible = false;
      $$(".estagio", card).forEach((row) => {
        let ok = true;
        if (fr && row.dataset.frente !== fr) ok = false;
        if (st && row.dataset.status !== st) ok = false;
        if (q && !row.dataset.search.includes(q)) ok = false;
        row.classList.toggle("hidden", !ok);
        if (ok) anyVisible = true;
      });

      if (anyActive && !anyVisible) card.classList.add("sit-hidden");

      // enquanto um filtro está ativo, abre temporariamente os cards com resultado
      // (sem mexer no estado de aberto/fechado que o usuário escolheu)
      if (anyActive && anyVisible) {
        card.classList.add("filter-open");
        forcedOpenSituacoes.add(sitCode);
      } else if (forcedOpenSituacoes.has(sitCode)) {
        card.classList.remove("filter-open");
        forcedOpenSituacoes.delete(sitCode);
      }
    });

    updateSituacaoFiltersActiveCount();
  }
  $("#sit-f-busca").addEventListener("input", applySituacaoFilters);

  const sitFiltersToggle = $("#sit-filters-toggle");
  const sitFiltersBody = $("#sit-filters-body");
  sitFiltersToggle.addEventListener("click", () => {
    const open = sitFiltersBody.hidden;
    sitFiltersBody.hidden = !open;
    sitFiltersToggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  function attachSituacaoHandlers() {
    $$(".situacao").forEach((card) => {
      const sitCode = card.dataset.code;

      const editBtn = $(`[data-edit-situacao="${cssEscape(sitCode)}"]`, card);
      if (editBtn) editBtn.addEventListener("click", () => openSituacaoModal("edit", sitCode));
      const delBtn = $(`[data-del-situacao="${cssEscape(sitCode)}"]`, card);
      if (delBtn) delBtn.addEventListener("click", () => deleteSituacao(sitCode));
      const addEstBtn = $(`[data-add-estagio="${cssEscape(sitCode)}"]`, card);
      if (addEstBtn) addEstBtn.addEventListener("click", () => openEstagioModal("create", sitCode));

      // um único "chamado testado" vale pra situação inteira (não por estágio)
      const chamadoInput = $(".situacao-chamado", card);
      if (chamadoInput) chamadoInput.addEventListener("change", async () => {
        try {
          await api(`/api/situacoes/${encodeURIComponent(sitCode)}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chamado: chamadoInput.value.trim() }),
          });
          await refreshSituacao(sitCode);
          toast("Chamado salvo");
        } catch (e) { toast("Erro ao salvar: " + e.message, true); }
      });

      // abrir/recolher pelo cabeçalho (menos os botões de ação)
      $(".situacao-head", card).addEventListener("click", (ev) => {
        if (ev.target.closest(".case-actions")) return;
        const nowOpen = card.classList.toggle("collapsed") === false;
        card.querySelector(".situacao-toggle").setAttribute("aria-expanded", nowOpen ? "true" : "false");
        if (nowOpen) expandedSituacoes.add(sitCode); else expandedSituacoes.delete(sitCode);
      });

      $$(".estagio", card).forEach((row) => attachOneEstagioHandlers(row, sitCode));
    });
  }

  function attachOneEstagioHandlers(row, sitCode) {
    const estagioId = parseInt(row.dataset.estagioId, 10);

    const editBtn = $("[data-edit-estagio]", row);
    if (editBtn) editBtn.addEventListener("click", () => openEstagioModal("edit", sitCode, estagioId));
    const delBtn = $("[data-del-estagio]", row);
    if (delBtn) delBtn.addEventListener("click", () => deleteEstagio(sitCode, estagioId));

    $$(".sbtn", row).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const s = btn.dataset.s;
        const nivel = NIVEIS.find((n) => n.key === btn.dataset.nivel) || NIVEIS[0];
        const corpo = { [nivel.campo]: s };
        corpo[nivel.quem] = testerName() || undefined;
        try {
          await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
          });
          await refreshSituacao(sitCode);
          toast(`Estágio · ${nivel.label} → ${s}`);
        } catch (e) { toast("Erro ao salvar: " + e.message, true); }
      });
    });

    const adjustBtn = $("[data-adjust]", row);
    if (adjustBtn) adjustBtn.addEventListener("click", async () => {
      adjustBtn.disabled = true;
      try {
        await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "Não testado", status_operacao: "Não testado" }),
        });
        await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}/observacoes`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto: "Ajustado, pronto para novo teste.", autor: testerName() || "LP Digital" }),
        });
        await refreshSituacao(sitCode);
        toast("Marcado como ajustado — volta pra fila de teste");
      } catch (e) { toast("Erro ao marcar como ajustado: " + e.message, true); adjustBtn.disabled = false; }
    });

    const obsInput = $(".obs-input", row);
    const obsBtn = $(".obs-add-btn", row);
    const obsCor = wireCorPicker($(".obs-cores-add", row));
    const obsNivel = wireNivelPicker($(".nivel-picker", row));
    const submitObs = async () => {
      const texto = obsInput.value.trim();
      if (!texto) return;
      obsBtn.disabled = true;
      try {
        await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}/observacoes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto, cor: obsCor.get(), nivel: obsNivel.get(), autor: testerName() || undefined }),
        });
        await refreshSituacao(sitCode);
        toast("Observação adicionada");
      } catch (e) {
        toast("Erro ao salvar observação: " + e.message, true);
      } finally {
        obsBtn.disabled = false;
      }
    };
    obsBtn.addEventListener("click", submitObs);
    obsInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitObs(); }
    });

    wireObsItems(row, (id) => `/api/situacao-observacoes/${id}`, () => refreshSituacao(sitCode));

    row.addEventListener("click", () => marcarAlvoPrint("estagio", estagioId));

    const fileInput = $(".shot-input", row);
    const zone = $(".upload-zone", row);
    fileInput.addEventListener("change", () => { if (fileInput.files[0]) uploadEstagioShot(sitCode, estagioId, fileInput.files[0], zone); });
    ["dragover", "dragenter"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("dragover"); }));
    ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("dragover"); }));
    zone.addEventListener("drop", (e) => {
      const f = e.dataTransfer.files[0];
      if (f) uploadEstagioShot(sitCode, estagioId, f, zone);
    });

    $$(".shots-grid .shot-thumb", row).forEach((thumb) => {
      const img = $("img", thumb);
      if (!img) return;
      img.addEventListener("click", () => {
        const shotId = parseInt(thumb.dataset.shot, 10);
        const e = findEstagio(sitCode, estagioId);
        const slides = (e.screenshots || []).map((s) => ({ id: s.id, filename: s.filename, estagio: e.nome }));
        const idx = slides.findIndex((s) => s.id === shotId);
        openSituacaoCarousel(slides, idx < 0 ? 0 : idx, `Evidências — ${e.nome}`);
      });
    });
    $$(".del[data-del-sit-shot]", row).forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!confirm("Remover este print?")) return;
        try {
          await api(`/api/situacao-screenshots/${btn.dataset.delSitShot}`, { method: "DELETE" });
          await refreshSituacao(sitCode);
          toast("Print removido");
        } catch (err) { toast("Erro ao remover: " + err.message, true); }
      });
    });
  }

  // Prints não têm um carrossel de apresentação próprio como os casos de teste
  // (evidências por situação são poucas) — abre no lightbox simples em sequência.
  function openSituacaoCarousel(slides, startIndex, title) {
    if (!slides.length) return;
    openLightbox(`/api/situacao-screenshots/${slides[Math.max(0, startIndex)].id}`);
  }

  async function refreshSituacao(sitCode) {
    const updated = await api(`/api/situacoes/${encodeURIComponent(sitCode)}`);
    const i = SITUACOES.findIndex((s) => s.code === sitCode);
    if (i >= 0) SITUACOES[i] = updated; else SITUACOES.push(updated);
    renderSituacoes();
  }

  ENVIAR_PRINT.estagio = (estagioId, file) => {
    const row = $$(".estagio").find((el) => el.dataset.estagioId === String(estagioId));
    if (row) uploadEstagioShot(row.dataset.sit, Number(estagioId), file, $(".upload-zone", row));
  };

  async function uploadEstagioShot(sitCode, estagioId, file, zone) {
    zone.textContent = "…";
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (testerName()) fd.append("uploaded_by", testerName());
      await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}/screenshots`, { method: "POST", body: fd });
      await refreshSituacao(sitCode);
      toast("Print anexado");
    } catch (e) {
      toast("Erro ao subir print: " + e.message, true);
      zone.textContent = "+";
    }
  }

  async function deleteEstagio(sitCode, estagioId) {
    if (!confirm("Excluir este estágio da situação?")) return;
    try {
      await api(`/api/situacoes/${encodeURIComponent(sitCode)}/estagios/${estagioId}`, { method: "DELETE" });
      await refreshSituacao(sitCode);
      toast("Estágio excluído");
    } catch (e) { toast("Erro ao excluir: " + e.message, true); }
  }

  function onFlowChangedForSituacoes() {
    $("#situacoes-title").textContent = "Situações do Fluxo " + currentFlow;
    $("#situacoes-empty-badge").textContent = flowLabel(currentFlow);
    if (currentView === "situacoes") renderSituacoes();
  }

  // ---------------- modal: criar / editar / excluir situação ----------------
  let editingSituacaoCode = null;
  const situacaoModal = $("#situacao-modal");
  const situacaoForm = $("#situacao-form");
  const situacaoStubRow = $("#situacao-stub-row");

  function fillSituacaoStubSource() {
    const sel = $("#situacao-stub-source");
    sel.querySelectorAll("option[data-copy]").forEach((o) => o.remove());
    if (!SITUACOES.length) return;
    const group = document.createElement("optgroup");
    group.label = "Copiar estágios de…";
    SITUACOES.slice().sort((a, b) => a.titulo.localeCompare(b.titulo)).forEach((s) => {
      const o = document.createElement("option");
      o.value = "copiar:" + s.code;
      o.dataset.copy = "1";
      o.textContent = `${s.titulo} (${s.code}, ${s.estagios.length} estágio${s.estagios.length === 1 ? "" : "s"})`;
      group.appendChild(o);
    });
    sel.appendChild(group);
  }

  function openSituacaoModal(mode, code) {
    editingSituacaoCode = mode === "edit" ? code : null;
    $("#situacao-modal-title").textContent = mode === "edit" ? "Editar situação" : "Nova situação";
    const codeEl = $("#situacao-modal-code");
    situacaoStubRow.hidden = mode === "edit";
    if (mode === "edit") {
      const s = findSituacao(code);
      if (!s) return;
      codeEl.textContent = s.code; codeEl.hidden = false;
      situacaoForm.fluxo.value = situacaoFlow(s);
      situacaoForm.titulo.value = s.titulo || "";
      situacaoForm.descricao.value = s.descricao || "";
    } else {
      situacaoForm.reset();
      codeEl.hidden = true;
      situacaoForm.fluxo.value = currentFlow;
      fillSituacaoStubSource();
      $("#situacao-stub-source").value = "padrao";
    }
    situacaoModal.hidden = false;
    setTimeout(() => { try { situacaoForm.titulo.focus(); } catch (e) {} }, 30);
  }
  function closeSituacaoModal() { situacaoModal.hidden = true; editingSituacaoCode = null; }

  async function submitSituacaoForm(e) {
    e.preventDefault();
    const payload = {
      fluxo: situacaoForm.fluxo.value,
      titulo: situacaoForm.titulo.value.trim(),
      descricao: situacaoForm.descricao.value.trim(),
    };
    if (!payload.titulo) { toast("Informe o título da situação.", true); return; }
    if (!payload.descricao) { toast("Descreva o cenário.", true); return; }
    const stubSource = editingSituacaoCode ? "" : $("#situacao-stub-source").value;
    const copySourceCode = stubSource.startsWith("copiar:") ? stubSource.slice(7) : null;
    const saveBtn = $("#situacao-modal-save");
    saveBtn.disabled = true;
    try {
      let code = editingSituacaoCode;
      if (editingSituacaoCode) {
        await api(`/api/situacoes/${encodeURIComponent(editingSituacaoCode)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        toast("Situação atualizada");
      } else {
        const created = await api("/api/situacoes", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        code = created.code;
        if (copySourceCode) {
          const source = findSituacao(copySourceCode);
          for (const e of (source ? source.estagios : [])) {
            await api(`/api/situacoes/${encodeURIComponent(code)}/estagios`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                nome: e.nome, frente: e.frente, passos: e.passos || "",
                resultado_esperado: e.resultado_esperado,
              }),
            });
          }
        } else if (stubSource === "padrao") {
          for (const nome of STANDARD_STAGES) {
            await api(`/api/situacoes/${encodeURIComponent(code)}/estagios`, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                nome, frente: "A definir",
                resultado_esperado: "[PREENCHER] O que deve acontecer neste estágio, neste cenário.",
              }),
            });
          }
        }
        toast("Situação criada");
      }
      const targetFlow = payload.fluxo;
      await loadSituacoes();
      if (targetFlow !== currentFlow) setFlow(targetFlow);
      closeSituacaoModal();
    } catch (err) {
      toast("Erro ao salvar: " + err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deleteSituacao(code) {
    if (!confirm(`Excluir a situação ${code}? Ela sai da lista (dá pra recriar depois).`)) return;
    try {
      await api(`/api/situacoes/${encodeURIComponent(code)}`, { method: "DELETE" });
      SITUACOES = SITUACOES.filter((s) => s.code !== code);
      renderSituacoes();
      toast("Situação excluída");
    } catch (err) {
      toast("Erro ao excluir: " + err.message, true);
    }
  }

  situacaoForm.addEventListener("submit", submitSituacaoForm);
  $("#situacao-modal-close").addEventListener("click", closeSituacaoModal);
  $("#situacao-modal-cancel").addEventListener("click", closeSituacaoModal);
  situacaoModal.addEventListener("click", (e) => { if (e.target.id === "situacao-modal") closeSituacaoModal(); });
  $("#btn-add-situacao").addEventListener("click", () => openSituacaoModal("create"));
  $("#situacoes-empty-add").addEventListener("click", () => openSituacaoModal("create"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !situacaoModal.hidden) closeSituacaoModal(); });

  // ---------------- modal: adicionar / editar estágio dentro de uma situação ----------------
  let editingEstagio = null;   // { sitCode, estagioId } | null
  let estagioModalSitCode = null;   // situação-alvo ao criar um estágio novo
  const estagioModal = $("#estagio-modal");
  const estagioForm = $("#estagio-form");

  function openEstagioModal(mode, sitCode, estagioId) {
    estagioModalSitCode = sitCode;
    editingEstagio = mode === "edit" ? { sitCode, estagioId } : null;
    $("#estagio-modal-title").textContent = mode === "edit" ? "Editar estágio" : "Novo estágio";
    const sit = findSituacao(sitCode);
    $("#estagio-modal-sit").textContent = sit ? sit.titulo : sitCode;
    if (mode === "edit") {
      const e = findEstagio(sitCode, estagioId);
      if (!e) return;
      estagioForm.nome.value = e.nome || "";
      estagioForm.frente.value = e.frente || "A definir";
      estagioForm.passos.value = e.passos || "";
      estagioForm.resultado_esperado.value = e.resultado_esperado || "";
    } else {
      estagioForm.reset();
      estagioForm.frente.value = "A definir";
    }
    estagioModal.hidden = false;
    setTimeout(() => { try { estagioForm.nome.focus(); } catch (e) {} }, 30);
  }
  function closeEstagioModal() { estagioModal.hidden = true; editingEstagio = null; }

  async function submitEstagioForm(e) {
    e.preventDefault();
    const payload = {
      nome: estagioForm.nome.value.trim(),
      frente: estagioForm.frente.value,
      passos: estagioForm.passos.value.trim(),
      resultado_esperado: estagioForm.resultado_esperado.value.trim(),
    };
    if (!payload.nome) { toast("Informe o nome do estágio.", true); return; }
    if (!payload.resultado_esperado) { toast("Informe o resultado esperado.", true); return; }
    const saveBtn = $("#estagio-modal-save");
    saveBtn.disabled = true;
    try {
      if (editingEstagio) {
        await api(`/api/situacoes/${encodeURIComponent(editingEstagio.sitCode)}/estagios/${editingEstagio.estagioId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        await refreshSituacao(editingEstagio.sitCode);
        toast("Estágio atualizado");
      } else {
        await api(`/api/situacoes/${encodeURIComponent(estagioModalSitCode)}/estagios`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
        await refreshSituacao(estagioModalSitCode);
        toast("Estágio criado");
      }
      closeEstagioModal();
    } catch (err) {
      toast("Erro ao salvar: " + err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  }

  estagioForm.addEventListener("submit", submitEstagioForm);
  $("#estagio-modal-close").addEventListener("click", closeEstagioModal);
  $("#estagio-modal-cancel").addEventListener("click", closeEstagioModal);
  estagioModal.addEventListener("click", (e) => { if (e.target.id === "estagio-modal") closeEstagioModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !estagioModal.hidden) closeEstagioModal(); });

  // ---------------- perfil (LP Digital / Faiston) ----------------
  const PERFIL_KEY = "fluxoc_perfil";
  const PERFIL_LABEL = { LP: "LP Digital", Faiston: "Faiston" };
  let PERFIL = localStorage.getItem(PERFIL_KEY) || "";
  const perfilModal = $("#perfil-modal");

  function applyPerfilChip() {
    const nameEl = $("#perfil-name"), dot = $("#perfil-dot");
    if (nameEl) nameEl.textContent = PERFIL ? PERFIL_LABEL[PERFIL] : "escolher";
    if (dot) dot.className = "perfil-dot" + (PERFIL ? (PERFIL === "LP" ? " lp" : " fai") : "");
  }
  function openPerfilGate(dismissable) {
    $("#perfil-modal-close").hidden = !dismissable;
    perfilModal.dataset.dismissable = dismissable ? "1" : "";
    perfilModal.hidden = false;
  }
  function closePerfilGate() { perfilModal.hidden = true; }

  function setPerfil(p) {
    PERFIL = p;
    localStorage.setItem(PERFIL_KEY, p);
    applyPerfilChip();
    closePerfilGate();
    loadActivities();   // recarrega o "visto" do time escolhido
    if (typeof applyModuleVisibility === "function") applyModuleVisibility();
  }

  // Escolher o time é só identificação (não é login): define de quem são as
  // Novidades e quais abas aparecem. Sem senha — quem tem o link, entra.
  $$(".perfil-choice").forEach((b) => {
    b.addEventListener("click", () => setPerfil(b.dataset.perfil));
  });

  $("#perfil-chip").addEventListener("click", () => openPerfilGate(true));
  $("#perfil-modal-close").addEventListener("click", closePerfilGate);
  perfilModal.addEventListener("click", (e) => {
    if (e.target.id === "perfil-modal" && perfilModal.dataset.dismissable) closePerfilGate();
  });

  // ---------------- guia "como usar o sistema" ----------------
  // Quem chega pela primeira vez (sem time e sem nome) cai neste passo a passo:
  // explica o console, mostra os fluxogramas de verdade (puxados da API, não uma
  // imagem) e termina na identificação. Depois disso, o botão "Como usar" no topo
  // reabre o guia quando quiser.
  const GUIA_KEY = "fluxoc_guia_visto";
  const guiaModal = $("#guia-modal");
  const guiaBody = $("#guia-body");
  let guiaPasso = 0;
  let guiaDiagramas = null;        // cache do /api/diagramas, só dentro do guia
  let guiaDiagramaAtivo = null;    // id do diagrama sendo mostrado no passo dos fluxogramas

  const GUIA_PASSOS = [
    {
      titulo: "O que é este console",
      html: `
        <p class="guia-lead">Aqui a <b>Faiston</b> acompanha, junto com a <b>LP Digital</b>, os testes do
        <b>NEXO Despacho</b>: o que já foi validado, o que voltou reprovado e o que ainda precisa de ajuste.</p>
        <ul class="guia-lista">
          <li><b>Não tem login nem senha.</b> Quem tem o link, entra. Você só diz de que time é, pra tela saber o que te mostrar.</li>
          <li><b>Tudo é salvo na hora e é compartilhado.</b> Status, observação e print que você registra aparecem pra todo mundo que abrir o link.</li>
          <li><b>Nada aqui mexe no NEXO de verdade.</b> Este console é o registro do teste — o sistema testado é o NEXO, à parte.</li>
        </ul>
        <p class="guia-nota">Leva menos de um minuto: como se identificar, onde ficam os módulos, os fluxogramas do processo e a rotina do dia a dia.</p>`,
    },
    {
      titulo: "Quem está entrando",
      html: `
        <p class="guia-lead">Escolha o seu time e deixe seu nome. Isso não é senha — é só pra saber de quem é cada registro.</p>
        <div class="guia-perfis" id="guia-perfis">
          <button type="button" class="perfil-choice" data-perfil="LP">
            <span class="perfil-choice-dot lp"></span>
            <span class="perfil-choice-name">LP Digital</span>
            <span class="perfil-choice-sub">Time que desenvolve o NEXO</span>
          </button>
          <button type="button" class="perfil-choice" data-perfil="Faiston">
            <span class="perfil-choice-dot fai"></span>
            <span class="perfil-choice-name">Faiston</span>
            <span class="perfil-choice-sub">Cliente que valida os testes</span>
          </button>
        </div>
        <label class="fld fld-wide guia-nome">Seu nome
          <input type="text" id="guia-nome-input" placeholder="ex.: Rafael" autocomplete="off">
          <span class="fld-hint">Vai junto de cada status e observação que você registrar. Dá pra mudar depois no topo da tela, em "Testando como".</span>
        </label>
        <ul class="guia-lista">
          <li>O time define de quem são as <b>Novidades</b>: cada time vê só o que mudou desde a última vez que <i>aquele time</i> olhou.</li>
          <li>No time <b>Faiston</b> aparece também a aba <b>Técnicos</b>, que é da operação.</li>
        </ul>`,
      after: montarPassoPerfil,
    },
    {
      titulo: "Os módulos",
      html: `
        <p class="guia-lead">As abas lá no alto trocam de módulo. Cada uma é um assunto diferente:</p>
        <div class="guia-cards">
          <div class="guia-card-item">
            <span class="guia-card-tag">Dispatcher</span>
            <p>O despacho NEXO: os fluxogramas do processo, as situações reais de campo e os casos de teste.
            É onde você passa a maior parte do tempo.</p>
          </div>
          <div class="guia-card-item">
            <span class="guia-card-tag">Gestão de Ativos</span>
            <p>A lista de ajustes pedidos na tela de ativos — cada ajuste com status e responsável.</p>
          </div>
          <div class="guia-card-item">
            <span class="guia-card-tag">Técnicos</span>
            <p>Só no time Faiston: a base dos técnicos do piloto, com o convite de WhatsApp, o formulário de
            feedback e o painel que diz se já dá pra liberar geral.</p>
          </div>
        </div>`,
    },
    {
      titulo: "Dentro do Dispatcher",
      html: `
        <p class="guia-lead">Primeiro você escolhe o <b>fluxo</b> (A, B ou C — o C é o Despacho NEXO, o que está em teste),
        depois alterna entre duas visões:</p>
        <div class="guia-cards">
          <div class="guia-card-item">
            <span class="guia-card-tag">Fluxos (diagramas)</span>
            <p>O desenho do processo: <b>como está hoje</b> e <b>como deveria funcionar</b>.
            Dá pra editar direto no desenho — arrastar caixa, renomear etapa, ligar seta.</p>
          </div>
          <div class="guia-card-item">
            <span class="guia-card-tag">Situações</span>
            <p>Cada situação real do campo, aberta em estágios (01, 02, 03…), com o que o operador vê e o que o
            técnico vê em cada um.</p>
          </div>
        </div>
        <p class="guia-nota">Dentro de uma situação, o botão <b>Ver evidências em sequência</b> passa print a print,
        agrupado por estágio — é o modo de apresentar numa reunião.</p>`,
    },
    {
      titulo: "Os fluxogramas",
      html: `
        <p class="guia-lead">Estes são os fluxogramas que estão no sistema agora — os mesmos que você abre na visão
        <b>Fluxos (diagramas)</b>. Clique num deles pra ver:</p>
        <div class="guia-diagramas" id="guia-diagramas"><span class="guia-nota">Carregando fluxogramas…</span></div>
        <div class="guia-diagrama-desc" id="guia-diagrama-desc" hidden></div>
        <div class="guia-diagrama-wrap" id="guia-diagrama-wrap">
          <button type="button" class="case-icon-btn guia-fs" title="Tela cheia (Esc pra sair)" aria-label="Tela cheia" aria-pressed="false">${FS_ICONS}</button>
          <div class="guia-diagrama-canvas" id="guia-diagrama-canvas"></div>
          ${ZOOM_CTRL}
        </div>
        <button type="button" class="btn-ghost guia-abrir-fluxos" id="guia-abrir-fluxos">
          Abrir este fluxograma em tamanho grande
        </button>
        <p class="guia-nota">Ler o fluxograma antes de testar economiza tempo: ele mostra onde entra o operador,
        onde entra o técnico e quais são os pontos de decisão (escalonamento N2, aprovação da RAT).
        Em tamanho grande — e pra editar — eles ficam na visão <b>Fluxos (diagramas)</b> do Dispatcher.</p>`,
      after: montarPassoDiagramas,
    },
    {
      titulo: "A rotina do dia a dia",
      html: `
        <ol class="guia-passos">
          <li><b>Abra o caso ou o estágio</b> que você vai testar e execute no NEXO.</li>
          <li><b>Marque o status no nível certo</b>: <b>Técnica</b> é a validação de quem acompanha o projeto; <b>Operação</b> é o mesmo caso rodado por quem usa o sistema no dia a dia. Aprovado, Reprovado, Bloqueado ou N/A em cada um — o seu nome vai junto.</li>
          <li><b>O caso só fica Aprovado quando os dois níveis passam.</b> Aprovado só na técnica aparece como "Pendente na operação" — funciona pra quem testou e ainda não foi provado na operação.</li>
          <li><b>Escreva o que aconteceu</b> na observação — principalmente quando reprovar. Uma linha objetiva já ajuda muito.</li>
          <li><b>Cole o print</b> com <span class="guia-kbd">Ctrl</span> + <span class="guia-kbd">V</span>: clique antes no card que vai receber a imagem (ele fica com a borda azul).</li>
          <li><b>Confira as Novidades</b> pra ver o que o outro time mexeu desde a sua última visita.</li>
        </ol>
        <p class="guia-nota"><b>Pra reunião:</b> <i>Pauta da reunião</i> monta a lista do que não está aprovado, e
        <i>Exportar tudo</i> baixa um Excel com todos os dados do sistema, cada tipo na sua aba.</p>
        <p class="guia-nota">Precisou rever alguma coisa? O botão <b>Como usar</b>, lá no topo, reabre este guia a qualquer momento.</p>`,
    },
  ];

  function montarPassoPerfil() {
    const nomeInput = $("#guia-nome-input");
    nomeInput.value = localStorage.getItem(TESTER_KEY) || "";
    nomeInput.addEventListener("input", () => {
      const nome = nomeInput.value.trim();
      localStorage.setItem(TESTER_KEY, nome);
      const topo = $("#input-tester");
      if (topo) topo.value = nome;
    });
    function marcarEscolhido() {
      $$("#guia-perfis .perfil-choice").forEach((b) => {
        b.classList.toggle("escolhido", b.dataset.perfil === PERFIL);
      });
    }
    $$("#guia-perfis .perfil-choice").forEach((b) => {
      b.addEventListener("click", () => {
        setPerfil(b.dataset.perfil);
        marcarEscolhido();
        toast("Entrando como " + PERFIL_LABEL[PERFIL]);
      });
    });
    marcarEscolhido();
  }

  async function montarPassoDiagramas() {
    const lista = $("#guia-diagramas");
    if (!guiaDiagramas) {
      try {
        // só os fluxos do Dispatcher (A/B/C): os desenhos de processo dos módulos não são do tutorial
        guiaDiagramas = (await api("/api/diagramas")).filter((d) => ["A", "B", "C"].includes(d.fluxo || "C"));
      } catch (e) {
        lista.innerHTML = `<span class="guia-nota">Não consegui carregar os fluxogramas agora (${esc(e.message)}). Eles ficam na visão <b>Fluxos (diagramas)</b>.</span>`;
        return;
      }
    }
    if (!guiaDiagramas.length) {
      lista.innerHTML = `<span class="guia-nota">Ainda não há fluxograma cadastrado. Dá pra criar o primeiro na visão <b>Fluxos (diagramas)</b>.</span>`;
      return;
    }
    // abre no "como deveria funcionar" do fluxo em foco, que é o desenho de referência
    if (!guiaDiagramas.some((d) => d.id === guiaDiagramaAtivo)) {
      const pref = guiaDiagramas.find((d) => d.fluxo === currentFlow && d.kind === "ideal")
        || guiaDiagramas.find((d) => d.fluxo === currentFlow)
        || guiaDiagramas[0];
      guiaDiagramaAtivo = pref.id;
    }
    lista.innerHTML = guiaDiagramas.map((d) => `
      <button type="button" class="guia-diagrama-chip ${d.id === guiaDiagramaAtivo ? "active" : ""}" data-id="${d.id}">
        <span class="guia-diagrama-fluxo">Fluxo ${esc(d.fluxo)}</span>
        <span class="guia-diagrama-kind k-${esc(d.kind)}">${esc(KIND_LABEL[d.kind] || d.kind)}</span>
        <span class="guia-diagrama-titulo">${esc(d.titulo)}</span>
      </button>`).join("");
    $$(".guia-diagrama-chip", lista).forEach((b) => {
      b.addEventListener("click", () => {
        guiaDiagramaAtivo = Number(b.dataset.id);
        $$(".guia-diagrama-chip", lista).forEach((o) => o.classList.toggle("active", o === b));
        desenharDiagramaDoGuia();
      });
    });
    const abrir = $("#guia-abrir-fluxos");
    if (abrir) abrir.addEventListener("click", abrirDiagramaNaVisaoFluxos);
    const gfs = $(".guia-fs");
    if (gfs) gfs.addEventListener("click", () => toggleFs($("#guia-diagrama-wrap")));
    desenharDiagramaDoGuia();
  }

  // Dentro do guia o desenho cabe inteiro na caixa (fica pequeno). Este atalho
  // fecha o guia e leva pro mesmo diagrama aberto na visão Fluxos, em tamanho real.
  async function abrirDiagramaNaVisaoFluxos() {
    const d = (guiaDiagramas || []).find((x) => x.id === guiaDiagramaAtivo);
    if (!d) return;
    closeGuia();
    if (d.fluxo !== currentFlow) setFlow(d.fluxo);
    switchModule("dispatcher");
    expandedDiagrams.add(d.id);
    switchView("fluxos");
    await loadDiagrams();
    const art = $(`.diagram[data-id="${d.id}"]`);
    if (art) art.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function desenharDiagramaDoGuia() {
    const d = (guiaDiagramas || []).find((x) => x.id === guiaDiagramaAtivo);
    const canvas = $("#guia-diagrama-canvas");
    const desc = $("#guia-diagrama-desc");
    if (!d || !canvas) return;
    if (desc) {
      desc.textContent = d.descricao || "";
      desc.hidden = !d.descricao;
    }
    canvas.innerHTML = `<div class="diagram-preview-empty">Desenhando…</div>`;
    renderMermaidInto(canvas, d.mermaid);
  }

  function renderGuia() {
    const passo = GUIA_PASSOS[guiaPasso];
    $("#guia-passo").textContent = `${guiaPasso + 1}/${GUIA_PASSOS.length}`;
    $("#guia-titulo").textContent = passo.titulo;
    guiaBody.innerHTML = passo.html;
    guiaBody.scrollTop = 0;
    $("#guia-trilha").innerHTML = GUIA_PASSOS.map((p, i) => `
      <button type="button" class="guia-trilha-item ${i === guiaPasso ? "active" : ""} ${i < guiaPasso ? "feito" : ""}"
              data-i="${i}" role="tab" aria-selected="${i === guiaPasso}" title="${esc(p.titulo)}">
        <span class="guia-trilha-n">${i + 1}</span>
        <span class="guia-trilha-t">${esc(p.titulo)}</span>
      </button>`).join("");
    $$("#guia-trilha .guia-trilha-item").forEach((b) => {
      b.addEventListener("click", () => irParaPassoGuia(Number(b.dataset.i)));
    });
    $("#guia-voltar").disabled = guiaPasso === 0;
    const ultimo = guiaPasso === GUIA_PASSOS.length - 1;
    $("#guia-avancar").textContent = ultimo ? "Começar a usar" : "Avançar";
    if (typeof passo.after === "function") passo.after();
  }

  function irParaPassoGuia(i) {
    guiaPasso = Math.max(0, Math.min(GUIA_PASSOS.length - 1, i));
    renderGuia();
  }

  function openGuia(passo) {
    guiaPasso = passo || 0;
    guiaModal.hidden = false;
    renderGuia();
  }

  // Fechar o guia (de qualquer jeito) já conta como visto — ninguém quer levar o
  // mesmo passo a passo na cara toda vez que abre o link.
  function closeGuia() {
    guiaModal.hidden = true;
    guiaBody.innerHTML = "";
    fsLimpaSeSumiu();
    localStorage.setItem(GUIA_KEY, "1");
    if (!PERFIL) openPerfilGate(false);
  }

  $("#btn-guia").addEventListener("click", () => openGuia(0));
  $("#guia-close").addEventListener("click", closeGuia);
  $("#guia-pular").addEventListener("click", closeGuia);
  $("#guia-voltar").addEventListener("click", () => irParaPassoGuia(guiaPasso - 1));
  $("#guia-avancar").addEventListener("click", () => {
    if (guiaPasso === GUIA_PASSOS.length - 1) closeGuia();
    else irParaPassoGuia(guiaPasso + 1);
  });
  guiaModal.addEventListener("click", (e) => { if (e.target.id === "guia-modal") closeGuia(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented && !guiaModal.hidden) closeGuia(); });
  $("#perfil-abrir-guia").addEventListener("click", () => {
    closePerfilGate();
    openGuia(0);
  });

  // ---------------- novidades (trilha de atividades) ----------------
  // Cada mudança vira um evento no servidor. O "novo" é por TIME (perfil): o
  // servidor guarda até que id de evento cada perfil já viu — o "login" da LP /
  // Faiston — então vale pra todo o time, em qualquer computador.
  let ACTIVITIES = [];
  let LAST_SEEN_ID = 0;
  const activityModal = $("#activity-modal");

  // A Gestão de Ativos não tem Fluxo A/B/C — reaproveita a mesma trilha de
  // Novidades (activity_log/team_views) com essa chave fixa como "fluxo".
  const FLUXO_ATIVOS = "ATIVOS";
  function activityFluxo() { return moduloEmTela() ? FLUXO_ATIVOS : currentFlow; }

  async function loadActivities() {
    const badges = ["#activity-count", "#activity-count-ativos"];
    if (!PERFIL) { badges.forEach((sel) => { const el = $(sel); if (el) el.hidden = true; }); return; }
    const fluxo = activityFluxo();
    try {
      const [acts, seen] = await Promise.all([
        api(`/api/atividades?fluxo=${encodeURIComponent(fluxo)}`),
        api(`/api/atividades/visto?perfil=${encodeURIComponent(PERFIL)}&fluxo=${encodeURIComponent(fluxo)}`),
      ]);
      ACTIVITIES = acts;
      LAST_SEEN_ID = (seen && seen.last_seen_id) || 0;
    } catch (e) { ACTIVITIES = []; LAST_SEEN_ID = 0; }
    updateActivityCount();
  }

  function actIsNew(a) { return a.id > LAST_SEEN_ID; }

  function updateActivityCount() {
    const n = ACTIVITIES.filter(actIsNew).length;
    ["#activity-count", "#activity-count-ativos"].forEach((sel) => {
      const el = $(sel);
      if (el) { el.textContent = n > 99 ? "99+" : n; el.hidden = n === 0; }
    });
  }

  const ACT_ICON = { status: "◉", obs: "💬", print: "🖼️", teste: "🧪", ponto: "📋", diagrama: "🗺️", ajuste: "🛠️" };

  // rótulo do "ir para" conforme o prefixo do case_code do evento.
  function goCodeLabel(code) {
    if (String(code).startsWith("SIT-")) return "a situação";
    if (String(code).startsWith("AJT-")) return "o ajuste";
    return "o teste";
  }

  function renderActivityList(boundary) {
    const el = $("#activity-list");
    const vazio = moduloEmTela()
      ? "Nenhuma atividade registrada ainda nos ajustes."
      : "Nenhuma atividade registrada ainda neste fluxo.";
    if (!ACTIVITIES.length) {
      el.innerHTML = `<div class="notes-empty">${vazio}</div>`;
      return;
    }
    let html = "", divided = false, anyNew = false;
    ACTIVITIES.forEach((a) => {
      const isNew = a.id > boundary;
      if (isNew) anyNew = true;
      else if (anyNew && !divided) {
        html += `<div class="act-divider">acima: novo pra ${esc(PERFIL_LABEL[PERFIL] || "você")} · abaixo: já visto</div>`;
        divided = true;
      }
      // eventos de caso/situação/ajuste levam ao card; os de diagrama (case_code "diagrama:ID") não
      const goCode = a.case_code && !String(a.case_code).startsWith("diagrama:") ? a.case_code : "";
      const rotulo = goCode ? goCodeLabel(goCode) : "";
      html += `<div class="act-item ${isNew ? "is-new" : ""} ${goCode ? "act-go" : ""}" ${goCode ? `data-go="${esc(goCode)}" role="button" tabindex="0" title="Ir para ${rotulo}"` : ""}>
        <span class="act-icon">${ACT_ICON[a.tipo] || "•"}</span>
        <div class="act-body">
          <div class="act-text">${esc(a.texto)}</div>
          <div class="act-meta">${a.autor ? esc(a.autor) + " · " : ""}${fmtWhen(a.created_at)}${isNew ? ' · <b class="act-new">novo</b>' : ""}</div>
        </div>
        ${goCode ? `<span class="act-goto" aria-hidden="true">ver ${rotulo} →</span>` : ""}
      </div>`;
    });
    el.innerHTML = html;
    $$(".act-item.act-go", el).forEach((item) => {
      const go = () => goToCase(item.dataset.go);
      item.addEventListener("click", go);
      item.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
  }

  // leva da trilha de novidades até o card do teste: garante o fluxo/sub-aba
  // certos, limpa filtro que poderia esconder o card, rola até ele e destaca.
  // Atividades de Situação e de ajuste reaproveitam o mesmo campo case_code
  // (códigos SIT-xx e AJT-id) — vivem nas abas "Situações" e "Gestão de Ativos".
  function goToCase(code) {
    if (String(code).startsWith("SIT-")) { goToSituacao(code); return; }
    if (String(code).startsWith("AJT-")) { goToAjuste(code.slice(4)); return; }
    const c = findCase(code);
    closeActivityModal();
    if (!(c && irParaTestesDoModulo(caseFlow(c)))) {   // senão o teste é de um fluxo do Dispatcher
      if (currentModule !== "dispatcher") switchModule("dispatcher");
      if (c && caseFlow(c) !== currentFlow) setFlow(caseFlow(c));
      switchView("testes");
    }
    if (activeFilters.status) {
      activeFilters.status = "";
      $$("#chips-status .chip").forEach((b) => b.classList.toggle("active", b.dataset.val === ""));
      applyFilters();
    }
    setTimeout(() => {
      const card = document.querySelector(`.case[data-code="${cssEscape(code)}"]`);
      if (!card) { toast("Esse teste não está mais na lista (pode ter sido excluído)."); return; }
      card.classList.remove("hidden");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("case-flash");
      setTimeout(() => card.classList.remove("case-flash"), 1800);
    }, 80);
  }

  // mesma ideia de goToCase, mas pra Situação: troca de fluxo/aba, limpa
  // filtro e re-renderiza na hora (sem esperar o fetch que o switchView
  // dispara) pra garantir que o card já esteja no DOM quando for rolar até ele.
  function goToSituacao(code) {
    const s = findSituacao(code);
    closeActivityModal();
    if (s && situacaoFlow(s) !== currentFlow) setFlow(situacaoFlow(s));
    switchView("situacoes");
    expandedSituacoes.add(code);
    sitActiveFilters.situacao = sitActiveFilters.frente = sitActiveFilters.status = "";
    const sitBusca = $("#sit-f-busca");
    if (sitBusca) sitBusca.value = "";
    renderSituacoes();
    setTimeout(() => {
      const card = document.querySelector(`.situacao[data-code="${cssEscape(code)}"]`);
      if (!card) { toast("Essa situação não está mais na lista (pode ter sido excluída)."); return; }
      card.classList.remove("sit-hidden");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("case-flash");
      setTimeout(() => card.classList.remove("case-flash"), 1800);
    }, 80);
  }

  // mesma ideia de goToCase, mas pro ajuste (de qualquer módulo): troca pra
  // aba do módulo dele, recarrega a lista (o ajuste pode ter sido criado numa leva que
  // ainda não tinha sido aberta nesta tela), abre a versão certa e destaca.
  async function goToAjuste(id) {
    closeActivityModal();
    await loadAjustes();   // AJUSTES traz todos os módulos: dá pra descobrir em qual aba o ajuste mora
    const a = AJUSTES.find((x) => String(x.id) === String(id));
    if (!a) { toast("Esse ajuste não está mais na lista (pode ter sido excluído)."); return; }
    const modulo = moduloDoAjuste(a);
    // vai pro lugar do módulo do ajuste — aba própria ou Pendências do Dispatcher (a lista já
    // está carregada, não busca de novo)
    if (moduloEmTela() !== modulo) irParaModulo(modulo, { recarregar: false });
    ajusteVersao = a.versao;
    resetAjusteFiltros();
    renderAjustes();
    setTimeout(() => {
      const card = document.querySelector(`.ajuste-item[data-id="${cssEscape(String(id))}"]`);
      if (!card) return;
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("case-flash");
      setTimeout(() => card.classList.remove("case-flash"), 1800);
    }, 80);
  }

  async function markSeen() {
    if (!PERFIL || !ACTIVITIES.length) return;
    const maxId = ACTIVITIES.reduce((m, a) => Math.max(m, a.id), 0);
    if (maxId <= LAST_SEEN_ID) return;
    try {
      await api("/api/atividades/visto", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfil: PERFIL, fluxo: activityFluxo(), last_seen_id: maxId }),
      });
      LAST_SEEN_ID = maxId;   // marca visto pro time todo; badge zera
      updateActivityCount();
    } catch (e) {}
  }

  function openActivityModal() {
    const emAtivos = !!moduloEmTela();
    $("#activity-flow-label").textContent = (emAtivos ? "Ajustes · " + moduloMeta(moduloEmTela()).label : flowLabel(currentFlow))
      + " · " + (PERFIL_LABEL[PERFIL] || "");
    $("#activity-hint").innerHTML = emAtivos
      ? 'Tudo que mudou nos ajustes de todos os módulos (Gestão de Ativos e pendências da LPD) — criação, mudança de situação e edição — do mais recente pro mais antigo. O que você ainda não tinha visto aparece marcado como <b>novo</b>.'
      : 'Tudo que mudou neste fluxo — status, observações, prints, testes, pontos e diagramas — do mais recente pro mais antigo. O que você ainda não tinha visto aparece marcado como <b>novo</b>.';
    const boundary = LAST_SEEN_ID;       // fronteira do que era novo ao abrir
    renderActivityList(boundary);
    markSeen();                          // dá o "visto" pro time no servidor
    activityModal.hidden = false;
  }
  function closeActivityModal() { activityModal.hidden = true; }

  $("#btn-activity").addEventListener("click", async () => {
    if (!PERFIL) { openPerfilGate(true); return; }
    await loadActivities(); openActivityModal();
  });
  $("#btn-activity-ativos").addEventListener("click", async () => {
    if (!PERFIL) { openPerfilGate(true); return; }
    await loadActivities(); openActivityModal();
  });
  $("#activity-close").addEventListener("click", closeActivityModal);
  activityModal.addEventListener("click", (e) => { if (e.target.id === "activity-modal") closeActivityModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !activityModal.hidden) closeActivityModal(); });

  // ---------------- módulos (Dispatcher / Gestão de Ativos / Técnicos) ----------------
  // Gestão de Ativos é compartilhada: a Faiston levanta os ajustes, a LP é quem
  // desenvolve — sem ver a lista, a LP dependia de alguém repassar cada item.
  // Técnicos continua só da Faiston: é o planejamento interno do time, não tem
  // nada que a LP precise acompanhar.
  let currentModule = "dispatcher";

  const MODULOS_FAISTON = ["tecnicos"];

  // Agenda e Todo saíram da barra de módulos: o time deixou de tocar o
  // planejamento por aqui, e aba que ninguém abre só polui a tela. O módulo, a
  // API e os dados continuam de pé — pra trazer de volta é só esvaziar a lista.
  const MODULOS_OCULTOS = ["agenda", "todo"];

  function moduloVisivel(mod) {
    if (MODULOS_OCULTOS.includes(mod)) return false;
    if (MODULOS_FAISTON.includes(mod)) return PERFIL === "Faiston";
    return true;
  }

  // Módulos do backlog de ajustes (Gestão de Ativos e as pendências da LPD). O
  // catálogo vem de GET /api/ativos/modulos (app/modulos.py) — as abas são geradas
  // daqui, então módulo novo é uma entrada lá, sem HTML novo. Até a resposta chegar
  // (ou se ela falhar) vale só o módulo original, que já tem aba no index.html.
  let MODULOS_AJUSTE = [{
    key: "ativos", label: "Gestão de Ativos", titulo: "Gestão de Ativos — ajustes",
    descricao: "", versao_padrao: "v2",
  }];
  const ehModuloAjuste = (key) => MODULOS_AJUSTE.some((m) => m.key === key);
  const moduloMeta = (key) => MODULOS_AJUSTE.find((m) => m.key === key) || MODULOS_AJUSTE[0];
  const moduloDoAjuste = (a) => (ehModuloAjuste(a.modulo) ? a.modulo : "ativos");
  // módulos que moram dentro do Dispatcher (sem aba própria na barra): a visão "Pendências"
  // da aba de fluxo indicada no catálogo (`dispatcher_fluxo`)
  const moduloDoFluxo = (flow) => (MODULOS_AJUSTE.find((m) => m.dispatcher_fluxo === flow) || {}).key || null;

  // o módulo de ajustes que está na tela agora: a aba de um módulo, ou a visão Pendências
  // do fluxo aberto no Dispatcher. null quando a tela não é de ajustes.
  function moduloEmTela() {
    if (currentModule === "dispatcher") return currentView === "pendencias" ? moduloDoFluxo(currentFlow) : null;
    const m = MODULOS_AJUSTE.find((x) => x.key === currentModule);
    return m && !m.dispatcher_fluxo ? m.key : null;
  }

  // O painel de ajustes é um só (ids únicos). Na visão Pendências do Dispatcher ele é montado
  // dentro de #view-pendencias; nas abas de módulo, volta pro topo da página.
  const painelAjustes = $("#module-ativos");
  const painelNoTopo = painelAjustes.parentNode;
  const painelMarco = $("#module-agenda");
  function montarPainelAjustes(noDispatcher) {
    const slot = $("#view-pendencias");
    if (noDispatcher) { if (painelAjustes.parentNode !== slot) slot.appendChild(painelAjustes); }
    else if (painelAjustes.parentNode !== painelNoTopo) painelNoTopo.insertBefore(painelAjustes, painelMarco);
  }

  // Testes dentro da aba de um módulo (catálogo: `testes_fluxo`, ex.: Financeiro). O painel de
  // testes do Dispatcher (#view-testes: indicadores, filtros, cartões) é um só, com ids únicos:
  // na aba do módulo ele é montado dentro de #modulo-testes-slot; no Dispatcher, volta pro lugar.
  const painelTestes = $("#view-testes");
  const testesOrigem = painelTestes.parentNode;
  const testesMarco = $("#view-fluxos");
  let secaoModulo = "testes";   // "testes" | "fluxograma" | "pendencias" — a seção aberta nos módulos com testes
  const moduloDoTestes = (fluxo) => (MODULOS_AJUSTE.find((m) => m.testes_fluxo === fluxo) || {}).key || null;
  function aplicaSecoesDoModulo() {
    const m = currentModule !== "dispatcher" ? MODULOS_AJUSTE.find((x) => x.key === currentModule) : null;
    const comTestes = !!(m && m.testes_fluxo && !m.dispatcher_fluxo);
    const slot = $("#modulo-testes-slot");
    let trocouDeFluxo = false;   // os testes mostrados passaram a ser de outro fluxo: filtros do anterior não valem
    if (comTestes) { if (painelTestes.parentNode !== slot) { slot.appendChild(painelTestes); trocouDeFluxo = true; } }
    else if (painelTestes.parentNode !== testesOrigem) { testesOrigem.insertBefore(painelTestes, testesMarco); trocouDeFluxo = true; }
    if (trocouDeFluxo) {
      activeFilters.grupo = activeFilters.estagio = activeFilters.frente = activeFilters.status = "";
      const busca = $("#f-busca");
      if (busca) busca.value = "";
      render();
    }
    // aba Fluxograma: só nos módulos com processo a desenhar (catálogo: processo=true)
    const comFluxograma = comTestes && !!m.processo;
    if (secaoModulo === "fluxograma" && !comFluxograma) secaoModulo = "pendencias";
    const secao = comTestes ? secaoModulo : "";
    const verTestes = secao === "testes";
    $("#modulo-secoes").hidden = !comTestes;
    $$("#modulo-secoes .secao-tab").forEach((t) => {
      if (t.dataset.secao === "fluxograma") t.hidden = !comFluxograma;
      const on = t.dataset.secao === secao;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    slot.hidden = !verTestes;
    $("#ajustes-corpo").hidden = verTestes;
    // Fluxograma mostra só o processo; Pendências, só as levas de ajustes (sem seção: tudo junto, como antes)
    $("#ajustes-corpo").dataset.secao = comFluxograma && !verTestes ? secao : "";
    // no Dispatcher, quem manda é a visão aberta; na aba do módulo, a seção
    painelTestes.hidden = comTestes ? !verTestes : currentView !== "testes";
    if (verTestes) render();
  }
  $("#modulo-secoes").addEventListener("click", (e) => {
    const t = e.target.closest(".secao-tab");
    if (!t) return;
    secaoModulo = t.dataset.secao;
    aplicaSecoesDoModulo();
  });
  // leva a tela até os testes de um fluxo que mora na aba de um módulo; false se o fluxo é do Dispatcher
  function irParaTestesDoModulo(fluxo) {
    const mod = moduloDoTestes(fluxo);
    if (!mod) return false;
    secaoModulo = "testes";
    if (currentModule !== mod) switchModule(mod); else aplicaSecoesDoModulo();
    return true;
  }

  // levar a tela até um módulo, onde quer que ele more: aba própria ou visão Pendências do Dispatcher
  let pularRecargaAjustes = false;   // irParaModulo(..., {recarregar:false}): a lista já está na mão
  function irParaModulo(key, opts) {
    const fluxo = moduloMeta(key).dispatcher_fluxo;
    if (!fluxo) { switchModule(key, opts); return; }
    pularRecargaAjustes = !!opts && opts.recarregar === false;
    try {
      entrarNoModuloDeAjustes(key);
      if (currentModule !== "dispatcher") switchModule("dispatcher", { semAjustes: true });
      if (currentFlow !== fluxo) setFlow(fluxo);
      switchView("pendencias");
    } finally { pularRecargaAjustes = false; }
  }
  function entrarNoModuloDeAjustes(key) {
    if (key === ajusteModulo) return;
    // cada módulo tem as próprias levas: ao trocar, abre a mais nova dele
    ajusteModulo = key;
    ajusteVersao = "";
    resetAjusteFiltros();
  }
  function abrirPendenciasDoFluxo() {
    const key = moduloDoFluxo(currentFlow);
    if (!key) return;
    entrarNoModuloDeAjustes(key);
    montarPainelAjustes(true);
    painelAjustes.hidden = false;
    if (pularRecargaAjustes) renderAjustes(); else loadAjustes();
  }

  // as abas dos módulos novos entram logo depois da Gestão de Ativos; visíveis
  // pros dois perfis (a LP também acompanha as pendências dela)
  function renderModuloTabs() {
    $$(".module-tab[data-gerada]").forEach((t) => t.remove());
    let ancora = $("#module-tab-ativos");
    MODULOS_AJUSTE.filter((m) => m.key !== "ativos" && !m.dispatcher_fluxo).forEach((m) => {
      const t = document.createElement("button");
      t.type = "button";
      t.className = "module-tab";
      t.dataset.module = m.key;
      t.dataset.gerada = "1";
      t.id = `module-tab-${m.key}`;
      t.setAttribute("aria-selected", currentModule === m.key ? "true" : "false");
      t.innerHTML = `${esc(m.label)} <span class="module-tab-count" id="module-tab-${esc(m.key)}-count" hidden>0</span>`;
      if (currentModule === m.key) t.classList.add("active");
      ancora.after(t);
      ancora = t;
    });
    // o select do modal de ajuste lista os mesmos módulos
    $("#ajuste-modulo-sel").innerHTML = MODULOS_AJUSTE
      .map((m) => `<option value="${esc(m.key)}">${esc(m.label)}</option>`).join("");
  }

  async function loadModulos() {
    try {
      const lista = await api("/api/ativos/modulos");
      if (Array.isArray(lista) && lista.some((m) => m.key === "ativos")) MODULOS_AJUSTE = lista;
    } catch (e) {
      toast("Não consegui carregar os módulos de ajustes: " + e.message, true);
    }
    renderModuloTabs();
    aplicaSecoesDoModulo();
    atualizaContadorAba();
    // se a tela já estava numa visão que depende do catálogo (ex.: Pendências), refaz
    mostraAbasDeVisao();
  }

  function applyModuleVisibility() {
    $$(".module-tab").forEach((t) => { t.hidden = !moduloVisivel(t.dataset.module); });
    if (!moduloVisivel(currentModule)) switchModule("dispatcher");
  }

  function switchModule(mod, opts) {
    opts = opts || {};
    const abaDeAjustes = ehModuloAjuste(mod) && !moduloMeta(mod).dispatcher_fluxo;
    if (abaDeAjustes) entrarNoModuloDeAjustes(mod);
    currentModule = mod;
    $$(".module-tab").forEach((t) => {
      const on = t.dataset.module === mod;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("#module-dispatcher").hidden = mod !== "dispatcher";
    // um painel só serve a todos os módulos de ajustes; o módulo corrente decide o conteúdo.
    // No Dispatcher ele só aparece (dentro de #view-pendencias) quando a visão é a de pendências.
    montarPainelAjustes(mod === "dispatcher" && currentView === "pendencias");
    painelAjustes.hidden = !(abaDeAjustes || (mod === "dispatcher" && currentView === "pendencias"));
    $("#module-agenda").hidden = mod !== "agenda";
    $("#module-todo").hidden = mod !== "todo";
    $("#module-tecnicos").hidden = mod !== "tecnicos";
    if (mod === "dispatcher" && currentView === "pendencias" && !opts.semAjustes) abrirPendenciasDoFluxo();
    if (abaDeAjustes) {
      if (opts.recarregar === false) renderAjustes(); else loadAjustes();
      if (moduloMeta(mod).processo) {
        // o desenho do processo mora na própria aba; enquanto carrega, não deixa os cards do módulo anterior
        if (diagramsLoaded) renderDiagrams();
        else { $("#ajustes-diagramas").innerHTML = ""; $("#ajustes-diagramas-vazio").hidden = true; }
        loadDiagrams();
      }
    }
    aplicaSecoesDoModulo();
    if (mod === "agenda") loadAgenda();
    if (mod === "todo") loadTodo();
    if (mod === "tecnicos") { loadTecnicos(); loadApkInfo(); }
    loadActivities();   // o badge de Novidades segue o "fluxo" do módulo aberto
  }

  // delegado na barra: as abas dos módulos de ajustes são criadas depois, a partir do catálogo
  $("#module-tabs").addEventListener("click", (e) => {
    const t = e.target.closest(".module-tab");
    if (!t || t.hidden) return;
    switchModule(t.dataset.module);
  });

  // ---------------- Agenda (compromissos do time Faiston — semana ou mês) ----------------
  let AGENDA_EVENTS = [];
  const DIA_NOMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const DIA_NOMES_SEG = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const TIPO_META = {
    marco:       { label: "Marco",       color: "var(--f-purple)" },
    relatorio:   { label: "Relatório",   color: "var(--f-blue)" },
    revisao:     { label: "Revisão",     color: "var(--warn)" },
    checkpoint:  { label: "Checkpoint",  color: "var(--f-magenta)" },
    reuniao:     { label: "Reunião",     color: "var(--f-cyan)" },
    teste:       { label: "Teste",       color: "var(--ok)" },
    compromisso: { label: "Compromisso", color: "var(--text-3)" },
  };
  const agendaTipoFiltro = new Set(Object.keys(TIPO_META));

  function startOfWeek(d) {
    const date = new Date(d);
    const day = date.getDay();               // 0 = domingo
    const diff = (day === 0 ? -6 : 1) - day;  // volta pra segunda-feira
    date.setDate(date.getDate() + diff);
    date.setHours(0, 0, 0, 0);
    return date;
  }
  function addDays(d, n) { const r = new Date(d); r.setDate(r.getDate() + n); return r; }
  function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function endOfMonth(d) { return new Date(d.getFullYear(), d.getMonth() + 1, 0); }
  function addMonths(d, n) { return new Date(d.getFullYear(), d.getMonth() + n, 1); }
  function isoDate(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function fmtShort(d) { return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; }
  function monthGridRange(cursor) {
    const start = startOfWeek(startOfMonth(cursor));
    const end = addDays(startOfWeek(endOfMonth(cursor)), 6);
    return [start, end];
  }

  let agendaView = "mes"; // "mes" | "semana"
  let agendaWeekStart = startOfWeek(new Date());
  let agendaMonthCursor = startOfMonth(new Date());

  async function loadAgenda() {
    const [start, end] = agendaView === "mes" ? monthGridRange(agendaMonthCursor) : [agendaWeekStart, addDays(agendaWeekStart, 6)];
    try {
      AGENDA_EVENTS = await api(`/api/agenda?inicio=${isoDate(start)}&fim=${isoDate(end)}`);
    } catch (e) { AGENDA_EVENTS = []; }
    renderAgenda();
  }

  async function toggleConcluido(id, concluido) {
    const ev = AGENDA_EVENTS.find((e) => e.id === id);
    if (ev) ev.concluido = concluido;
    renderAgenda();
    try {
      await api(`/api/agenda/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ concluido }),
      });
    } catch (err) {
      if (ev) ev.concluido = !concluido;
      renderAgenda();
      toast("Erro ao atualizar: " + err.message, true);
    }
  }

  function renderLegend() {
    const legend = $("#agenda-legend");
    legend.innerHTML = Object.entries(TIPO_META).map(([key, meta]) => `
      <button type="button" class="agenda-legend-chip ${agendaTipoFiltro.has(key) ? "is-active" : ""}" data-tipo="${key}" style="--tipo-color:${meta.color}">
        <span class="agenda-legend-dot"></span>${meta.label}
      </button>`).join("");
    $$(".agenda-legend-chip", legend).forEach((b) => b.addEventListener("click", () => {
      const t = b.dataset.tipo;
      if (agendaTipoFiltro.has(t)) agendaTipoFiltro.delete(t); else agendaTipoFiltro.add(t);
      b.classList.toggle("is-active");
      renderAgenda();
    }));
  }

  function eventoCard(ev) {
    const hora = ev.hora_inicio ? esc(ev.hora_inicio) + (ev.hora_fim ? "–" + esc(ev.hora_fim) : "") : "";
    const meta = TIPO_META[ev.tipo] || TIPO_META.compromisso;
    return `<div class="agenda-evento ${ev.concluido ? "is-concluido" : ""}" data-id="${ev.id}" style="--tipo-color:${meta.color}">
      <span class="agenda-evento-check"><input type="checkbox" data-toggle-id="${ev.id}" ${ev.concluido ? "checked" : ""} title="Marcar como concluído"></span>
      <div class="agenda-evento-body">
        ${hora ? `<div class="agenda-evento-hora">${hora}</div>` : ""}
        <div class="agenda-evento-titulo">${esc(ev.titulo)}</div>
      </div>
    </div>`;
  }

  function renderAgenda() {
    if (agendaView === "mes") {
      const label = agendaMonthCursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      $("#agenda-week-label").textContent = label.charAt(0).toUpperCase() + label.slice(1);
      renderMonthGrid();
    } else {
      const end = addDays(agendaWeekStart, 6);
      $("#agenda-week-label").textContent = `${fmtShort(agendaWeekStart)} — ${fmtShort(end)}`;
      renderWeekGrid();
    }
  }

  function renderWeekGrid() {
    const start = agendaWeekStart;
    const todayIso = isoDate(new Date());
    const visible = AGENDA_EVENTS.filter((e) => agendaTipoFiltro.has(e.tipo));
    let html = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const iso = isoDate(d);
      const dayEvents = visible.filter((e) => e.data === iso)
        .sort((a, b) => (a.hora_inicio || "").localeCompare(b.hora_inicio || ""));
      html += `<div class="agenda-day ${iso === todayIso ? "is-today" : ""}">
        <button type="button" class="agenda-day-add" data-date="${iso}" aria-label="Adicionar compromisso em ${iso}" title="Adicionar">+</button>
        <div class="agenda-day-head">
          <span class="agenda-day-name">${DIA_NOMES[d.getDay()]}</span>
          <span class="agenda-day-num">${d.getDate()}</span>
        </div>
        <div class="agenda-day-events">${dayEvents.map(eventoCard).join("")}</div>
      </div>`;
    }
    const grid = $("#agenda-grid");
    grid.innerHTML = html;
    grid.hidden = false;
    $("#agenda-grid-month").hidden = true;
    $$(".agenda-day-add", grid).forEach((b) => b.addEventListener("click", () => openEventoModal(null, b.dataset.date)));
    $$(".agenda-evento", grid).forEach((el) => el.addEventListener("click", () => openEventoModal(Number(el.dataset.id))));
    $$(".agenda-evento-check", grid).forEach((el) => el.addEventListener("click", (e) => e.stopPropagation()));
    $$(".agenda-evento-check input", grid).forEach((cb) => cb.addEventListener("change", () => toggleConcluido(Number(cb.dataset.toggleId), cb.checked)));
  }

  function monthEventChip(ev) {
    const meta = TIPO_META[ev.tipo] || TIPO_META.compromisso;
    const hora = ev.hora_inicio ? esc(ev.hora_inicio) + " " : "";
    return `<div class="agenda-month-evento ${ev.concluido ? "is-concluido" : ""}" data-id="${ev.id}" style="--tipo-color:${meta.color}" title="${esc(ev.titulo)}">
      <span class="agenda-month-evento-check"><input type="checkbox" data-toggle-id="${ev.id}" ${ev.concluido ? "checked" : ""} title="Marcar como concluído"></span>
      <span class="agenda-month-evento-title">${hora}${esc(ev.titulo)}</span>
    </div>`;
  }

  function goToWeekOf(iso) {
    agendaWeekStart = startOfWeek(new Date(iso + "T00:00:00"));
    setAgendaView("semana");
  }

  function renderMonthGrid() {
    const [gridStart, gridEnd] = monthGridRange(agendaMonthCursor);
    const totalDias = Math.round((gridEnd - gridStart) / 86400000) + 1;
    const todayIso = isoDate(new Date());
    const curMonth = agendaMonthCursor.getMonth();
    const visible = AGENDA_EVENTS.filter((e) => agendaTipoFiltro.has(e.tipo));
    const MAX_SHOW = 3;

    let html = `<div class="agenda-month-weekdays">${DIA_NOMES_SEG.map((n) => `<div>${n}</div>`).join("")}</div>`;
    html += `<div class="agenda-month-days">`;
    for (let i = 0; i < totalDias; i++) {
      const d = addDays(gridStart, i);
      const iso = isoDate(d);
      const inMonth = d.getMonth() === curMonth;
      const dayEvents = visible.filter((e) => e.data === iso)
        .sort((a, b) => (a.hora_inicio || "").localeCompare(b.hora_inicio || ""));
      const shown = dayEvents.slice(0, MAX_SHOW);
      const extra = dayEvents.length - shown.length;
      html += `<div class="agenda-month-day ${inMonth ? "" : "is-outside"} ${iso === todayIso ? "is-today" : ""}">
        <button type="button" class="agenda-month-day-add" data-date="${iso}" aria-label="Adicionar compromisso em ${iso}" title="Adicionar">+</button>
        <button type="button" class="agenda-month-day-num" data-date="${iso}" title="Ver semana">${d.getDate()}</button>
        <div class="agenda-month-day-events">
          ${shown.map(monthEventChip).join("")}
          ${extra > 0 ? `<button type="button" class="agenda-month-more" data-date="${iso}">+${extra} mais</button>` : ""}
        </div>
      </div>`;
    }
    html += `</div>`;
    const grid = $("#agenda-grid-month");
    grid.innerHTML = html;
    grid.hidden = false;
    $("#agenda-grid").hidden = true;
    $$(".agenda-month-day-add", grid).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); openEventoModal(null, b.dataset.date); }));
    $$(".agenda-month-day-num", grid).forEach((b) => b.addEventListener("click", () => goToWeekOf(b.dataset.date)));
    $$(".agenda-month-more", grid).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); goToWeekOf(b.dataset.date); }));
    $$(".agenda-month-evento", grid).forEach((el) => el.addEventListener("click", (e) => { e.stopPropagation(); openEventoModal(Number(el.dataset.id)); }));
    $$(".agenda-month-evento-check", grid).forEach((el) => el.addEventListener("click", (e) => e.stopPropagation()));
    $$(".agenda-month-evento-check input", grid).forEach((cb) => cb.addEventListener("change", () => toggleConcluido(Number(cb.dataset.toggleId), cb.checked)));
  }

  function setAgendaView(view) {
    agendaView = view;
    $$("#agenda-view-toggle .agenda-view-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    loadAgenda();
  }
  $$("#agenda-view-toggle .agenda-view-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === agendaView);
    b.addEventListener("click", () => setAgendaView(b.dataset.view));
  });

  $("#agenda-prev").addEventListener("click", () => {
    if (agendaView === "mes") agendaMonthCursor = addMonths(agendaMonthCursor, -1);
    else agendaWeekStart = addDays(agendaWeekStart, -7);
    loadAgenda();
  });
  $("#agenda-next").addEventListener("click", () => {
    if (agendaView === "mes") agendaMonthCursor = addMonths(agendaMonthCursor, 1);
    else agendaWeekStart = addDays(agendaWeekStart, 7);
    loadAgenda();
  });
  $("#agenda-today").addEventListener("click", () => {
    agendaWeekStart = startOfWeek(new Date());
    agendaMonthCursor = startOfMonth(new Date());
    loadAgenda();
  });

  renderLegend();

  let editingEventoId = null;
  const eventoModal = $("#evento-modal");
  const eventoForm = $("#evento-form");

  function openEventoModal(id, presetDate) {
    editingEventoId = id || null;
    eventoForm.reset();
    $("#evento-delete").hidden = !id;
    const ev = id ? AGENDA_EVENTS.find((e) => e.id === id) : null;
    $("#evento-modal-title").textContent = id ? "Editar compromisso" : "Novo compromisso";
    if (ev) {
      eventoForm.titulo.value = ev.titulo;
      eventoForm.data.value = ev.data;
      eventoForm.hora_inicio.value = ev.hora_inicio || "";
      eventoForm.hora_fim.value = ev.hora_fim || "";
      eventoForm.descricao.value = ev.descricao || "";
      eventoForm.tipo.value = ev.tipo || "compromisso";
      eventoForm.concluido.checked = !!ev.concluido;
    } else {
      eventoForm.data.value = presetDate || isoDate(new Date());
      eventoForm.tipo.value = "compromisso";
    }
    eventoModal.hidden = false;
  }
  function closeEventoModal() { eventoModal.hidden = true; editingEventoId = null; }

  $("#btn-add-evento").addEventListener("click", () => openEventoModal(null, isoDate(new Date())));
  $("#evento-cancel").addEventListener("click", closeEventoModal);
  $("#evento-modal-close").addEventListener("click", closeEventoModal);
  eventoModal.addEventListener("click", (e) => { if (e.target.id === "evento-modal") closeEventoModal(); });

  eventoForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(eventoForm);
    const titulo = (fd.get("titulo") || "").trim();
    const data = fd.get("data");
    if (!titulo || !data) return;
    const payload = {
      titulo, data,
      hora_inicio: fd.get("hora_inicio") || null,
      hora_fim: fd.get("hora_fim") || null,
      descricao: fd.get("descricao") || "",
      tipo: fd.get("tipo") || "compromisso",
      concluido: fd.get("concluido") === "on",
    };
    try {
      if (editingEventoId) {
        await api(`/api/agenda/${editingEventoId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
      } else {
        payload.autor = testerName() || undefined;
        await api("/api/agenda", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
      }
      closeEventoModal();
      loadAgenda();
      toast("Compromisso salvo.");
    } catch (err) { toast("Erro ao salvar: " + err.message, true); }
  });

  $("#evento-delete").addEventListener("click", async () => {
    if (!editingEventoId || !confirm("Excluir este compromisso?")) return;
    try {
      await api(`/api/agenda/${editingEventoId}`, { method: "DELETE" });
      closeEventoModal();
      loadAgenda();
      toast("Compromisso excluído.");
    } catch (err) { toast("Erro ao excluir: " + err.message, true); }
  });

  // ---------------- Todo (quadro Kanban do time Faiston) ----------------
  let TODO_TASKS = [];
  const TODO_STATUS_LABEL = { a_fazer: "A Fazer", fazendo: "Fazendo", feito: "Feito" };
  const TODO_STATUS_ORDER = ["a_fazer", "fazendo", "feito"];

  async function loadTodo() {
    try {
      TODO_TASKS = await api("/api/todo");
    } catch (e) { TODO_TASKS = []; }
    renderTodo();
  }

  function tarefaCard(t, status) {
    const idx = TODO_STATUS_ORDER.indexOf(status);
    const canLeft = idx > 0, canRight = idx < TODO_STATUS_ORDER.length - 1;
    return `<div class="kanban-card" data-id="${t.id}">
      <div class="kanban-card-title">${esc(t.titulo)}</div>
      ${t.responsavel ? `<div class="kanban-card-resp">${esc(t.responsavel)}</div>` : ""}
      <div class="kanban-card-actions">
        <button type="button" class="kanban-move" data-dir="left" ${canLeft ? "" : "disabled"}
          title="${canLeft ? "Mover pra " + esc(TODO_STATUS_LABEL[TODO_STATUS_ORDER[idx - 1]]) : ""}">‹</button>
        <button type="button" class="kanban-move" data-dir="right" ${canRight ? "" : "disabled"}
          title="${canRight ? "Mover pra " + esc(TODO_STATUS_LABEL[TODO_STATUS_ORDER[idx + 1]]) : ""}">›</button>
        <button type="button" class="kanban-card-del" aria-label="Excluir tarefa">✕</button>
      </div>
    </div>`;
  }

  function renderTodo() {
    const board = $("#kanban-board");
    TODO_STATUS_ORDER.forEach((status) => {
      const tasks = TODO_TASKS.filter((t) => t.status === status).sort((a, b) => a.posicao - b.posicao);
      $(`#kanban-count-${status}`).textContent = tasks.length;
      $(`#kanban-list-${status}`).innerHTML = tasks.length
        ? tasks.map((t) => tarefaCard(t, status)).join("")
        : '<div class="kanban-empty">Nada por aqui</div>';
    });
    $$(".kanban-card", board).forEach((card) => {
      const id = Number(card.dataset.id);
      $(".kanban-card-title", card).addEventListener("click", () => openTarefaModal(id));
      $$(".kanban-move", card).forEach((btn) => btn.addEventListener("click", () => moveTarefa(id, btn.dataset.dir)));
      $(".kanban-card-del", card).addEventListener("click", () => deleteTarefa(id));
    });
  }

  async function moveTarefa(id, dir) {
    const t = TODO_TASKS.find((x) => x.id === id);
    if (!t) return;
    const idx = TODO_STATUS_ORDER.indexOf(t.status);
    const newIdx = dir === "left" ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= TODO_STATUS_ORDER.length) return;
    try {
      await api(`/api/todo/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: TODO_STATUS_ORDER[newIdx] }),
      });
      loadTodo();
    } catch (e) { toast("Erro ao mover: " + e.message, true); }
  }

  async function deleteTarefa(id) {
    if (!confirm("Excluir esta tarefa?")) return false;
    try {
      await api(`/api/todo/${id}`, { method: "DELETE" });
      loadTodo();
      toast("Tarefa excluída.");
      return true;
    } catch (e) { toast("Erro ao excluir: " + e.message, true); return false; }
  }

  let editingTarefaId = null;
  const tarefaModal = $("#tarefa-modal");
  const tarefaForm = $("#tarefa-form");

  function openTarefaModal(id) {
    editingTarefaId = id || null;
    tarefaForm.reset();
    $("#tarefa-delete").hidden = !id;
    const t = id ? TODO_TASKS.find((x) => x.id === id) : null;
    $("#tarefa-modal-title").textContent = id ? "Editar tarefa" : "Nova tarefa";
    if (t) {
      tarefaForm.titulo.value = t.titulo;
      tarefaForm.responsavel.value = t.responsavel || "";
      tarefaForm.descricao.value = t.descricao || "";
    }
    tarefaModal.hidden = false;
  }
  function closeTarefaModal() { tarefaModal.hidden = true; editingTarefaId = null; }

  $("#btn-add-tarefa").addEventListener("click", () => openTarefaModal(null));
  $("#tarefa-cancel").addEventListener("click", closeTarefaModal);
  $("#tarefa-modal-close").addEventListener("click", closeTarefaModal);
  tarefaModal.addEventListener("click", (e) => { if (e.target.id === "tarefa-modal") closeTarefaModal(); });

  tarefaForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(tarefaForm);
    const titulo = (fd.get("titulo") || "").trim();
    if (!titulo) return;
    const payload = {
      titulo,
      responsavel: fd.get("responsavel") || null,
      descricao: fd.get("descricao") || "",
    };
    try {
      if (editingTarefaId) {
        await api(`/api/todo/${editingTarefaId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
      } else {
        payload.autor = testerName() || undefined;
        await api("/api/todo", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        });
      }
      closeTarefaModal();
      loadTodo();
      toast("Tarefa salva.");
    } catch (err) { toast("Erro ao salvar: " + err.message, true); }
  });

  $("#tarefa-delete").addEventListener("click", async () => {
    if (!editingTarefaId) return;
    const ok = await deleteTarefa(editingTarefaId);
    if (ok) closeTarefaModal();
  });

  // ---------------- Gestão de Ativos — ajustes (v2 e as próximas levas) ----------------
  // Cada ajuste é um "como está hoje / como deve ser" classificado como Bug ou
  // Melhoria. A versão (v2, v3…) vem dos próprios dados: cadastrou um item numa
  // versão que ainda não existia, a aba dela aparece sozinha aqui.
  let AJUSTES = [];
  let ajusteModulo = "ativos";                   // módulo da aba aberta
  let ajusteVersao = "";                         // "" enquanto não carregou nada
  const ajusteFiltros = { tipo: "", status: "" };

  // O ciclo de vida do pedido vai até "Entregue" — daí pra frente quem fecha o
  // ajuste é a VALIDAÇÃO em dois níveis (técnica e operação), igual ao
  // Dispatcher: entregue e conferido só na técnica não é ajuste pronto.

  function resetAjusteFiltros() {
    ajusteFiltros.tipo = ajusteFiltros.status = "";
    $$("#ajustes-chips-tipo .chip").forEach((c) => c.classList.toggle("active", c.dataset.tipo === ""));
  }

  const AJUSTE_STATUS = [
    { key: "levantado",       label: "Levantado",         cls: "st-levantado" },
    { key: "analise",         label: "Em análise",        cls: "st-analise" },
    { key: "desenvolvimento", label: "Em desenvolvimento", cls: "st-dev" },
    { key: "entregue",        label: "Entregue",           cls: "st-entregue" },
    { key: "descartado",      label: "Descartado",         cls: "st-descartado" },
  ];
  const AJUSTE_STATUS_META = Object.fromEntries(AJUSTE_STATUS.map((s) => [s.key, s]));
  // os dois níveis de validação do ajuste — mesmos campos do caso de teste
  const AJUSTE_NIVEIS = [
    { key: "interno", label: "Validação técnica", curto: "Técnica",
      campo: "validacao", quem: "validado_por", quando: "validado_em" },
    { key: "operacao", label: "Validação na operação", curto: "Operação",
      campo: "validacao_operacao", quem: "validado_por_operacao", quando: "validado_em_operacao" },
  ];
  const ajusteValidacao = (a) => a.validacao_geral || "Não testado";
  // em aberto = ainda dá trabalho: nem descartado, nem validado dos dois lados
  const ajusteAberto = (a) => (
    "fechado" in a ? !a.fechado
      : a.status !== "descartado" && !["Aprovado", "N/A"].includes(ajusteValidacao(a))
  );
  // o rótulo que descreve o ajuste hoje: o passo do ciclo enquanto está sendo
  // feito; depois de entregue, o que a validação diz
  function ajusteSituacao(a) {
    if (a.status === "descartado") return "Descartado";
    const v = ajusteValidacao(a);
    if (v !== "Não testado") return v === "Aprovado" ? "Validado" : v;
    return (AJUSTE_STATUS_META[a.status] || AJUSTE_STATUS[0]).label;
  }

  // a lista sai por prioridade: Alta primeiro, "A definir" por último. O número
  // do item não muda — ele é a identidade do ajuste ("o ajuste 4"), não a ordem.
  const AJUSTE_PRIORIDADE_ORDEM = { "Alta": 0, "Média": 1, "Baixa": 2, "A definir": 3 };
  const prioridadeRank = (p) => (p in AJUSTE_PRIORIDADE_ORDEM ? AJUSTE_PRIORIDADE_ORDEM[p] : 3);
  const AJUSTE_PRIORIDADE_CLASS = { "Alta": "p-alta", "Média": "p-media", "Baixa": "p-baixa" };
  const prioridadeCls = (p) => AJUSTE_PRIORIDADE_CLASS[p] || "p-definir";

  // v10 depois de v9: ordena pelo número da versão, não pelo texto
  function versaoRank(v) {
    const n = parseInt(String(v).replace(/\D/g, ""), 10);
    return isNaN(n) ? 0 : n;
  }

  async function loadAjustes() {
    try {
      AJUSTES = await api("/api/ativos/ajustes");
    } catch (e) {
      AJUSTES = [];
      toast("Erro ao carregar ajustes: " + e.message, true);
    }
    const versoes = versoesDisponiveis();
    // módulo ainda sem itens: a leva corrente é a padrão dele (v2 em Ativos, v1 nos novos)
    if (!versoes.includes(ajusteVersao)) ajusteVersao = versoes[0] || moduloMeta(ajusteModulo).versao_padrao;
    renderAjustes();
  }

  // AJUSTES guarda os ajustes de todos os módulos (o badge de cada aba precisa deles);
  // estas duas funções recortam o que a aba aberta mostra
  function versoesDoModulo(modulo) {
    return Array.from(new Set(AJUSTES.filter((a) => moduloDoAjuste(a) === modulo).map((a) => a.versao)))
      .sort((a, b) => versaoRank(b) - versaoRank(a));
  }

  function versoesDisponiveis() { return versoesDoModulo(ajusteModulo); }

  // a leva "corrente" de um módulo: a mais nova que ele tem, ou a padrão do catálogo
  function versaoCorrenteDoModulo(modulo) {
    return versoesDoModulo(modulo)[0] || moduloMeta(modulo).versao_padrao;
  }

  function ajustesDaVersao() {
    return AJUSTES.filter((a) => moduloDoAjuste(a) === ajusteModulo && a.versao === ajusteVersao);
  }

  function renderAjusteCabecalho() {
    const m = moduloMeta(ajusteModulo);
    $("#ajustes-titulo").textContent = m.titulo || m.label;
    $("#ajustes-descricao").textContent = m.descricao || "";
    const comProcesso = !!m.processo;
    $("#ajustes-processo").hidden = !comProcesso;
    if (comProcesso) {
      $("#ajustes-processo-titulo").textContent = "Processo — " + m.label;
      $("#ajustes-diagramas-badge").textContent = m.label;
    }
  }

  function renderAjustes() {
    renderAjusteCabecalho();
    renderAjusteVersoes();
    renderAjusteStats();
    renderAjusteStatusChips();
    renderAjusteList();
    atualizaContadorAba();
    // datalist do modal: as versões que já existem, pra não digitar errado
    preencheOpcoesVersao(ajusteModulo);
  }

  function preencheOpcoesVersao(modulo) {
    $("#ajuste-versao-opts").innerHTML = versoesDoModulo(modulo).map((v) => `<option value="${esc(v)}">`).join("");
  }

  function renderAjusteVersoes() {
    const versoes = versoesDisponiveis();
    const nav = $("#ajustes-versoes");
    if (!versoes.length) { nav.innerHTML = ""; return; }
    nav.innerHTML = versoes.map((v) => {
      const itens = AJUSTES.filter((a) => moduloDoAjuste(a) === ajusteModulo && a.versao === v);
      const abertos = itens.filter(ajusteAberto).length;
      return `<button type="button" class="ajuste-versao${v === ajusteVersao ? " active" : ""}" data-versao="${esc(v)}">
        <span class="ajuste-versao-name">Ajustes ${esc(v)}</span>
        <span class="ajuste-versao-sub">${itens.length} ${itens.length === 1 ? "item" : "itens"} · ${abertos} em aberto</span>
      </button>`;
    }).join("");
    $$(".ajuste-versao", nav).forEach((b) => b.addEventListener("click", () => {
      ajusteVersao = b.dataset.versao;
      renderAjustes();
    }));
  }

  function renderAjusteStats() {
    const itens = ajustesDaVersao();
    const bugs = itens.filter((a) => a.tipo === "Bug").length;
    const melhorias = itens.filter((a) => a.tipo === "Melhoria").length;
    const abertos = itens.filter(ajusteAberto).length;
    const prontos = itens.filter((a) => ajusteValidacao(a) === "Aprovado").length;
    const esperandoOp = itens.filter((a) => ajusteValidacao(a) === "Pendente na operação").length;
    $("#ajustes-stats").innerHTML = `
      <div class="stat"><span class="stat-n">${itens.length}</span><span class="stat-l">Ajustes</span></div>
      <div class="stat bad"><span class="stat-n">${bugs}</span><span class="stat-l">Bugs</span></div>
      <div class="stat"><span class="stat-n">${melhorias}</span><span class="stat-l">Melhorias</span></div>
      <div class="stat warn"><span class="stat-n">${abertos}</span><span class="stat-l">Em aberto</span></div>
      <div class="stat part"><span class="stat-n">${esperandoOp}</span><span class="stat-l">Pendente na operação</span></div>
      <div class="stat ok"><span class="stat-n">${prontos}</span><span class="stat-l">Validados</span></div>`;
  }

  // Os chips misturam duas coisas de propósito, porque é assim que a pessoa
  // procura: o passo do ciclo ("em desenvolvimento") e o resultado da validação
  // ("pendente na operação"). Os de validação vêm prefixados com "v:".
  const AJUSTE_CHIPS_VALIDACAO = ["Pendente na operação", "Pendente na técnica",
                                  "Reprovado", "Validado"];
  const filtroValidacao = (f) => (f || "").startsWith("v:") ? f.slice(2) : "";

  function ajusteCasaFiltro(a) {
    const f = ajusteFiltros.status;
    if (!f) return true;
    const validacao = filtroValidacao(f);
    if (!validacao) return a.status === f;
    return validacao === "Validado"
      ? ajusteValidacao(a) === "Aprovado"
      : ajusteValidacao(a) === validacao;
  }

  function renderAjusteStatusChips() {
    const itens = ajustesDaVersao();
    const box = $("#ajustes-chips-status");
    const chips = [`<button type="button" class="chip${ajusteFiltros.status ? "" : " active"}" data-status="">Todas</button>`];
    AJUSTE_STATUS.forEach((st) => {
      const n = itens.filter((a) => a.status === st.key).length;
      if (!n && ajusteFiltros.status !== st.key) return;   // só mostra situação que existe na versão
      chips.push(`<button type="button" class="chip${ajusteFiltros.status === st.key ? " active" : ""}" data-status="${st.key}">${esc(st.label)} <b>${n}</b></button>`);
    });
    AJUSTE_CHIPS_VALIDACAO.forEach((v) => {
      const chave = "v:" + v;
      const n = itens.filter((a) => (v === "Validado" ? ajusteValidacao(a) === "Aprovado"
                                                      : ajusteValidacao(a) === v)).length;
      if (!n && ajusteFiltros.status !== chave) return;
      const cls = v === "Validado" ? "c-ok" : (v === "Reprovado" ? "c-bad" : "c-part");
      chips.push(`<button type="button" class="chip ${cls}${ajusteFiltros.status === chave ? " active" : ""}" data-status="${esc(chave)}">${esc(v)} <b>${n}</b></button>`);
    });
    box.innerHTML = chips.join("");
    $$(".chip", box).forEach((c) => c.addEventListener("click", () => {
      ajusteFiltros.status = c.dataset.status;
      renderAjustes();
    }));
  }

  function ajusteCard(a) {
    const tipoCls = a.tipo === "Bug" ? "t-bug" : "t-melhoria";
    const st = AJUSTE_STATUS_META[a.status] || AJUSTE_STATUS[0];
    const opts = AJUSTE_STATUS.map((s) =>
      `<option value="${s.key}"${s.key === a.status ? " selected" : ""}>${esc(s.label)}</option>`).join("");
    return `<article class="ajuste-item ${tipoCls} ${st.cls}" data-id="${a.id}" data-numero="${a.numero || ""}" data-paste-key="ajuste:${a.id}">
      <header class="ajuste-item-head">
        <span class="ajuste-num">${String(a.numero || 0).padStart(2, "0")}</span>
        <div class="ajuste-item-copy">
          <h3>${esc(a.titulo)}</h3>
          <div class="ajuste-tags">
            <span class="ajuste-tag ${tipoCls}">${esc(a.tipo)}</span>
            ${a.area ? `<span class="ajuste-tag t-area">${esc(a.area)}</span>` : ""}
            <span class="ajuste-tag t-prio ${prioridadeCls(a.prioridade)}">${esc(a.prioridade)}</span>
            ${a.responsavel ? `<span class="ajuste-tag t-resp">${esc(a.responsavel)}</span>` : ""}
            <span class="status-geral ${STATUS_CHIP_CLASS[ajusteValidacao(a)] || "c-nt"}"
              title="Validação consolidada — só fecha com a técnica e a operação aprovando">${esc(ajusteSituacao(a))}</span>
          </div>
        </div>
        <select class="ajuste-status ${st.cls}" title="Situação do ajuste">${opts}</select>
        <button type="button" class="ajuste-edit" aria-label="Editar ajuste" title="Editar">✎</button>
      </header>
      <div class="ajuste-cols">
        <div class="ajuste-col col-atual">
          <span class="ajuste-col-label">Como está hoje</span>
          <p>${esc(a.atual) || "<span class=\"ajuste-vazio\">—</span>"}</p>
        </div>
        <div class="ajuste-col col-esperado">
          <span class="ajuste-col-label">Como deve ser</span>
          <p>${esc(a.esperado) || "<span class=\"ajuste-vazio\">—</span>"}</p>
        </div>
      </div>
      ${a.observacao ? `<div class="ajuste-obs"><b>Obs.</b> ${esc(a.observacao)}</div>` : ""}
      ${retornoLinha(a)}
      <div class="status-niveis">
        ${AJUSTE_NIVEIS.map((n) => nivelStatusHtml(a, n)).join("")}
      </div>
      <div class="ajuste-notas obs-row">
        <div class="obs-list">${obsList(a.observations)}</div>
        <div class="obs-add">
          <textarea class="obs-input" rows="1" placeholder="Adicionar nota..."></textarea>
          <button type="button" class="obs-add-btn">Adicionar</button>
        </div>
        <div class="obs-add-meta">
          ${nivelPickerHtml()}
          ${corPickerHtml("", "obs-cores-add")}
        </div>
      </div>
      <div class="ajuste-shots">
        <div class="ajuste-shots-grid">${(a.prints || []).map(ajustePrintThumb).join("")}</div>
        <label class="ajuste-upload" title="Colar com Ctrl+V ou escolher um arquivo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          <span class="ajuste-upload-txt">${ehAlvoPrint("ajuste", a.id) ? "Ctrl+V pra colar aqui" : "Colar ou anexar print"}</span>
          <input type="file" accept="image/*" class="ajuste-shot-input">
        </label>
      </div>
    </article>`;
  }

  function ajustePrintThumb(pr) {
    return `<div class="ajuste-shot" data-print="${pr.id}">
      <img src="/api/ativos/prints/${pr.id}" alt="${esc(pr.filename)}" loading="lazy">
      <button type="button" class="del" data-del-print="${pr.id}" title="Remover print">✕</button>
    </div>`;
  }

  function renderAjusteList() {
    const lista = $("#ajustes-list");
    const itens = ajustesDaVersao()
      .filter((a) => !ajusteFiltros.tipo || a.tipo === ajusteFiltros.tipo)
      .filter(ajusteCasaFiltro)
      .sort((a, b) => prioridadeRank(a.prioridade) - prioridadeRank(b.prioridade)
                      || (a.numero || 0) - (b.numero || 0) || a.id - b.id);

    const semNada = !ajustesDaVersao().length;
    $("#ajustes-empty").hidden = !semNada;
    if (semNada) { lista.innerHTML = ""; return; }

    lista.innerHTML = itens.length
      ? itens.map(ajusteCard).join("")
      : '<div class="ajustes-nofilter">Nenhum ajuste com esses filtros.</div>';

    aplicarAlvoPrint();

    $$(".ajuste-item", lista).forEach((card) => {
      const id = Number(card.dataset.id);
      $(".ajuste-edit", card).addEventListener("click", () => openAjusteModal(id));
      $(".ajuste-item-copy h3", card).addEventListener("click", () => openAjusteModal(id));
      $(".ajuste-status", card).addEventListener("change", (e) => setAjusteStatus(id, e.target.value));
      // clicar no card o elege como destino do Ctrl+V
      card.addEventListener("click", () => marcarAlvoDeColagem(id));

      const notaInput = $(".obs-input", card);
      const notaBtn = $(".obs-add-btn", card);
      const notaCor = wireCorPicker($(".obs-cores-add", card));
      const notaNivel = wireNivelPicker($(".nivel-picker", card));

      $$(".sbtn", card).forEach((btn) => btn.addEventListener("click", async () => {
        const nivel = AJUSTE_NIVEIS.find((n) => n.key === btn.dataset.nivel) || AJUSTE_NIVEIS[0];
        const corpo = { [nivel.campo]: btn.dataset.s };
        corpo[nivel.quem] = testerName() || undefined;
        try {
          substituiAjusteLocal(await api(`/api/ativos/ajustes/${id}`, {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo),
          }));
          renderAjustes();
          toast(`#${card.dataset.numero || id} · ${nivel.label} → ${btn.dataset.s}`);
        } catch (e) { toast("Erro ao salvar: " + e.message, true); }
      }));
      const submitNota = async () => {
        const texto = notaInput.value.trim();
        if (!texto) return;
        notaBtn.disabled = true;
        try {
          substituiAjusteLocal(await api(`/api/ativos/ajustes/${id}/observacoes`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ texto, cor: notaCor.get(), nivel: notaNivel.get(), autor: testerName() || undefined }),
          }));
          renderAjustes();
          toast("Nota adicionada.");
        } catch (e) {
          toast("Erro ao salvar nota: " + e.message, true);
        } finally {
          notaBtn.disabled = false;
        }
      };
      notaBtn.addEventListener("click", submitNota);
      notaInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitNota(); }
      });

      wireObsItems(card, (obsId) => `/api/ativos/observacoes/${obsId}`, (updated) => {
        substituiAjusteLocal(updated);
        renderAjustes();
      });

      const zone = $(".ajuste-upload", card);
      $(".ajuste-shot-input", card).addEventListener("change", (e) => {
        if (e.target.files[0]) uploadAjustePrint(id, e.target.files[0]);
        e.target.value = "";
      });
      ["dragover", "dragenter"].forEach((ev) => zone.addEventListener(ev, (e) => {
        e.preventDefault(); zone.classList.add("dragover");
      }));
      ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => {
        e.preventDefault(); zone.classList.remove("dragover");
      }));
      zone.addEventListener("drop", (e) => {
        const f = e.dataTransfer.files[0];
        if (f) uploadAjustePrint(id, f);
      });

      $$(".ajuste-shot", card).forEach((thumb) => {
        const pid = Number(thumb.dataset.print);
        $("img", thumb).addEventListener("click", () => openLightbox(`/api/ativos/prints/${pid}`));
        $(".del", thumb).addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!confirm("Remover este print?")) return;
          try {
            substituiAjusteLocal(await api(`/api/ativos/prints/${pid}`, { method: "DELETE" }));
            renderAjustes();
            toast("Print removido.");
          } catch (err) { toast("Erro ao remover: " + err.message, true); }
        });
      });
    });
  }

  // o badge de cada aba conta só os ajustes em aberto do módulo dela
  function atualizaContadorAba() {
    MODULOS_AJUSTE.forEach((m) => {
      const badge = document.getElementById(`module-tab-${m.key}-count`);
      if (!badge) return;
      const abertos = AJUSTES.filter((a) => moduloDoAjuste(a) === m.key && ajusteAberto(a)).length;
      badge.textContent = abertos;
      badge.hidden = !abertos;
    });
    // a visão "Pendências" do Dispatcher conta as do módulo do fluxo aberto
    const doFluxo = moduloDoFluxo(currentFlow);
    const vb = $("#view-tab-pendencias-count");
    if (vb) {
      const n = doFluxo ? AJUSTES.filter((a) => moduloDoAjuste(a) === doFluxo && ajusteAberto(a)).length : 0;
      vb.textContent = n;
      vb.hidden = !n;
    }
  }

  function substituiAjusteLocal(atualizado) {
    const i = AJUSTES.findIndex((x) => x.id === atualizado.id);
    if (i >= 0) AJUSTES[i] = atualizado;
  }

  function marcarAlvoDeColagem(id) {
    if (ehAlvoPrint("ajuste", id)) return;
    marcarAlvoPrint("ajuste", id);
    renderAjusteList();   // o rótulo do botão do card muda junto
  }

  ENVIAR_PRINT.ajuste = (id, file) => uploadAjustePrint(Number(id), file);

  async function uploadAjustePrint(id, file) {
    if (!file || !file.type.startsWith("image/")) {
      toast("Só dá pra anexar imagem.", true);
      return;
    }
    try {
      const fd = new FormData();
      fd.append("file", file, file.name || "print.png");
      if (testerName()) fd.append("uploaded_by", testerName());
      substituiAjusteLocal(await api(`/api/ativos/ajustes/${id}/prints`, { method: "POST", body: fd }));
      marcarAlvoPrint("ajuste", id);
      renderAjustes();
      toast("Print anexado.");
    } catch (e) { toast("Erro ao anexar print: " + e.message, true); }
  }

  async function setAjusteStatus(id, status) {
    try {
      await api(`/api/ativos/ajustes/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const a = AJUSTES.find((x) => x.id === id);
      if (a) a.status = status;
      renderAjustes();
      toast("Situação atualizada.");
    } catch (e) { toast("Erro ao atualizar: " + e.message, true); }
  }

  let editingAjusteId = null;
  const ajusteModal = $("#ajuste-modal");
  const ajusteForm = $("#ajuste-form");

  // Quando o modal é aberto a partir do relato de um técnico, guarda de qual
  // observação ele veio: ao salvar, o item nasce pela rota que amarra os dois,
  // e não pela criação normal de ajuste.
  let ajusteOrigemObs = null;

  function openAjusteModal(id, prefill) {
    editingAjusteId = id || null;
    ajusteOrigemObs = (prefill && prefill.observacaoId) || null;
    ajusteForm.reset();
    const a = id ? AJUSTES.find((x) => x.id === id) : null;
    $("#ajuste-modal-title").textContent = id
      ? "Editar ajuste"
      : (ajusteOrigemObs ? "Levar relato pro backlog" : "Novo ajuste");
    const moduloSel = ajusteForm.modulo;
    moduloSel.disabled = false;
    // novo item nasce no módulo e na leva da aba aberta; editando, vale o do próprio item
    const moduloAlvo = a ? moduloDoAjuste(a) : (prefill ? "ativos" : ajusteModulo);
    const versaoAlvo = a ? a.versao
      : (prefill ? (versoesDoModulo("ativos")[0] || "") : (ajusteVersao || versaoCorrenteDoModulo(ajusteModulo)));
    moduloSel.value = moduloAlvo;
    preencheOpcoesVersao(moduloAlvo);
    ajusteForm.versao.dataset.auto = versaoAlvo;
    $("#ajuste-modal-code").textContent = a
      ? `${moduloMeta(moduloAlvo).label} · ${a.versao} · item ${String(a.numero || 0).padStart(2, "0")}`
      : `${moduloMeta(moduloAlvo).label} · ${versaoAlvo || "leva atual"} · novo item`;
    $("#ajuste-delete").hidden = !id;
    if (!id && prefill) {
      // relato de técnico sempre vira ajuste da Gestão de Ativos (o servidor decide
      // a leva ativa quando a versão fica em branco)
      moduloSel.disabled = true;
      ajusteForm.versao.value = versaoAlvo;
      ajusteForm.titulo.value = prefill.titulo || "";
      ajusteForm.tipo.value = prefill.tipo || "Melhoria";
      ajusteForm.area.value = prefill.area || "";
      ajusteForm.atual.value = prefill.atual || "";
      ajusteForm.observacao.value = prefill.observacao || "";
      ajusteModal.hidden = false;
      // o "como deve ser" é a única coisa que a Faiston precisa escrever aqui
      ajusteForm.esperado.focus();
      return;
    }
    if (a) {
      ajusteForm.titulo.value = a.titulo;
      ajusteForm.tipo.value = a.tipo;
      ajusteForm.versao.value = a.versao;
      ajusteForm.prioridade.value = a.prioridade;
      ajusteForm.area.value = a.area || "";
      ajusteForm.status.value = a.status;
      ajusteForm.responsavel.value = a.responsavel || "";
      ajusteForm.atual.value = a.atual || "";
      ajusteForm.esperado.value = a.esperado || "";
      ajusteForm.observacao.value = a.observacao || "";
      ajusteForm.prazo.value = a.prazo || "";
      ajusteForm.retorno.value = a.retorno || "";
    } else {
      ajusteForm.versao.value = versaoAlvo;
    }
    ajusteModal.hidden = false;
  }

  // trocar o módulo no modal leva a versão junto — a menos que a pessoa já tenha digitado a dela
  ajusteForm.modulo.addEventListener("change", () => {
    const novo = ajusteForm.modulo.value;
    const campo = ajusteForm.versao;
    const mexeu = campo.value.trim() && campo.value.trim() !== (campo.dataset.auto || "");
    const alvo = versaoCorrenteDoModulo(novo);
    if (!mexeu) campo.value = alvo;
    campo.dataset.auto = alvo;
    preencheOpcoesVersao(novo);
  });
  function closeAjusteModal() { ajusteModal.hidden = true; editingAjusteId = null; ajusteOrigemObs = null; }

  $("#btn-add-ajuste").addEventListener("click", () => openAjusteModal(null));
  $("#btn-add-ajuste-vazio").addEventListener("click", () => openAjusteModal(null));
  $("#ajuste-cancel").addEventListener("click", closeAjusteModal);
  $("#ajuste-modal-close").addEventListener("click", closeAjusteModal);
  ajusteModal.addEventListener("click", (e) => { if (e.target.id === "ajuste-modal") closeAjusteModal(); });

  $$("#ajustes-chips-tipo .chip").forEach((c) => c.addEventListener("click", () => {
    ajusteFiltros.tipo = c.dataset.tipo;
    $$("#ajustes-chips-tipo .chip").forEach((o) => o.classList.toggle("active", o === c));
    renderAjusteList();
  }));

  ajusteForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(ajusteForm);
    const titulo = (fd.get("titulo") || "").trim();
    if (!titulo) return;
    // select desabilitado (relato de técnico) não vai no FormData: o servidor usa "ativos"
    const modulo = fd.get("modulo") || (ajusteOrigemObs ? "ativos" : ajusteModulo);
    const original = editingAjusteId ? AJUSTES.find((x) => x.id === editingAjusteId) : null;
    let versao = (fd.get("versao") || "").trim();
    if (original && modulo !== moduloDoAjuste(original) && (!versao || versao === original.versao)) {
      // moveu de módulo sem escolher a leva: cai na leva corrente do módulo de destino
      versao = versaoCorrenteDoModulo(modulo);
    }
    if (!versao && !ajusteOrigemObs) versao = ajusteVersao || versaoCorrenteDoModulo(modulo);
    const payload = {
      titulo,
      tipo: fd.get("tipo"),
      modulo,
      versao,
      prioridade: fd.get("prioridade"),
      area: fd.get("area") || null,
      status: fd.get("status"),
      responsavel: fd.get("responsavel") || null,
      atual: fd.get("atual") || "",
      esperado: fd.get("esperado") || "",
      observacao: fd.get("observacao") || "",
      retorno: fd.get("retorno") || "",
      prazo: fd.get("prazo") || "",
      ufs: ufsMarcadas(),
    };
    try {
      if (ajusteOrigemObs) {
        // veio do relato de um técnico: nasce já amarrado à observação de origem
        const obsId = ajusteOrigemObs;
        substituiTecnicoLocal(await api(`/api/tecnicos/observacoes/${obsId}/virar-ajuste`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, autor: testerName() || null }),
        }));
        closeAjusteModal();
        renderTecnicos();
        await loadAjustes();
        toast("Relato virou ajuste no backlog.");
        return;
      }
      let salvo;
      if (editingAjusteId) {
        salvo = await api(`/api/ativos/ajustes/${editingAjusteId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        salvo = await api("/api/ativos/ajustes", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, autor: testerName() || null }),
        });
      }
      closeAjusteModal();
      // o item pode ter nascido (ou ido parar) em outro módulo/leva: a tela acompanha ele
      const moduloSalvo = moduloDoAjuste(salvo);
      if (moduloSalvo !== moduloEmTela()) irParaModulo(moduloSalvo, { recarregar: false });
      ajusteVersao = salvo.versao;
      await loadAjustes();
      toast(moduloSalvo !== modulo || (original && moduloSalvo !== moduloDoAjuste(original))
        ? `Ajuste salvo em ${moduloMeta(moduloSalvo).label}.` : "Ajuste salvo.");
    } catch (err) { toast("Erro ao salvar: " + err.message, true); }
  });

  $("#ajuste-delete").addEventListener("click", async () => {
    if (!editingAjusteId) return;
    if (!confirm("Excluir este ajuste?")) return;
    try {
      await api(`/api/ativos/ajustes/${editingAjusteId}`, { method: "DELETE" });
      closeAjusteModal();
      await loadAjustes();
      toast("Ajuste excluído.");
    } catch (e) { toast("Erro ao excluir: " + e.message, true); }
  });

  // ---------------- Técnicos — QA do Track One ----------------
  // convite, funil de instalação/teste e o feedback (bom / melhoria / problema)
  // de cada técnico/líder chamado pra testar o app antes de liberar geral.
  let TECNICOS = [];
  const TECNICO_STATUS_META = {
    a_contatar:  { label: "A contatar",       cls: "st-a-contatar" },
    convidado:   { label: "Convidado",        cls: "st-convidado" },
    instalado:   { label: "App instalado",    cls: "st-instalado" },
    em_teste:    { label: "Em teste",         cls: "st-em-teste" },
    concluido:   { label: "Teste concluído",  cls: "st-concluido" },
    sem_retorno: { label: "Sem retorno",      cls: "st-sem-retorno" },
  };
  const TECNICO_STATUS_ORDEM = Object.keys(TECNICO_STATUS_META);
  // responsavel: null = ainda não escolhido (abre em "Meus" se a pessoa tem
  // fila na fase), "" = todos, "__sem__" = sem responsável, ou o nome
  const tecnicoFiltros = { status: "", papel: "", vinculo: "", busca: "", responsavel: null };
  const PESSOAS_KEY = "fluxoc_pessoas_divisao";
  const normNome = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  // quantos cards ficam no DOM de uma vez (o resto entra no "mostrar mais")
  const PAGINA_CARDS = 40;
  let tecnicosVisiveis = PAGINA_CARDS;

  function linkFormulario(t) {
    return `${window.location.origin}/formulario/${t.token || ""}`;
  }

  // APK do Track One que vai embutido (como link de download) no convite — o
  // wa.me só leva texto, então é o link que substitui o anexo
  let APK_INFO = null;

  function formatBytes(n) {
    if (!n) return "0 MB";
    return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.ceil(n / 1024)} KB`;
  }

  function renderApkInfo() {
    const label = $("#apk-status");
    if (!label) return;
    label.textContent = APK_INFO ? `APK · ${formatBytes(APK_INFO.tamanho)}` : "Subir APK";
    label.closest("label").title = APK_INFO
      ? `${APK_INFO.filename} — vai como link no convite. Clique pra trocar pela build nova.`
      : "Subir o APK do Track One pra ir como link dentro do convite";
    label.closest("label").classList.toggle("tool-ok", !!APK_INFO);
  }

  async function loadApkInfo() {
    try { APK_INFO = await api("/api/tecnicos/apk"); } catch (e) { APK_INFO = null; }
    renderApkInfo();
  }

  function formatTelefone(digits) {
    const d = (digits || "").replace(/\D/g, "");
    if (d.startsWith("55") && d.length >= 12) {
      const ddd = d.slice(2, 4), resto = d.slice(4);
      return `+55 (${ddd}) ${resto.length >= 9 ? resto.slice(0, 5) + "-" + resto.slice(5) : resto.slice(0, 4) + "-" + resto.slice(4)}`;
    }
    return d ? "+" + d : "";
  }

  // ---------------- fases do piloto ----------------
  // O app não é liberado pra todo mundo de uma vez: entra uma região por vez.
  // A tela trabalha uma fase por vez também — é o que a mantém rápida com
  // milhares de cadastros na base, já que só os da fase viram card.
  let FASES = [];
  let FASE_ATUAL = null;          // id da fase; null = modo "base completa"
  let FASE_INICIALIZADA = false;  // já restaurou a fase salva/padrão uma vez?
  const FASE_KEY = "fluxoc_fase_tecnicos";

  async function loadFases() {
    try { FASES = await api("/api/piloto/fases"); }
    catch (e) { FASES = []; }
    // essa restauração só pode rodar na primeira carga: se rodasse toda vez,
    // clicar em "Base completa" (que também deixa FASE_ATUAL null) seria
    // desfeito no ato, voltando sempre pra fase em andamento.
    if (!FASE_INICIALIZADA) {
      FASE_INICIALIZADA = true;
      const salva = Number(localStorage.getItem(FASE_KEY) || 0);
      if (salva && FASES.some((f) => f.id === salva)) {
        FASE_ATUAL = salva;
      } else if (FASES.length) {
        // abre na fase que está rodando; se nenhuma, na primeira
        FASE_ATUAL = (FASES.find((f) => f.status === "em_andamento") || FASES[0]).id;
      }
    }
    renderFasesNav();
  }

  function renderFasesNav() {
    const nav = $("#fases-nav");
    const FASE_STATUS_LABEL = {
      planejada: "planejada", em_andamento: "em andamento",
      concluida: "concluída", liberada: "liberada",
    };
    const abas = FASES.map((f) => {
      // barrinha de progresso da fase: quanto do total já terminou o funil —
      // dá pra bater o olho na aba e ver quão perto cada fase está de fechar
      const pct = f.total_tecnicos ? Math.round((f.concluidos / f.total_tecnicos) * 100) : 0;
      return `
      <button type="button" class="fase-aba${f.id === FASE_ATUAL ? " active" : ""} st-${f.status}" data-fase="${f.id}">
        <span class="fase-nome">${esc(f.nome)}</span>
        <span class="fase-meta">
          <span class="fase-status"><i></i>${FASE_STATUS_LABEL[f.status] || f.status}</span>
          <span class="fase-sep"></span>
          <span>${f.total_tecnicos} técnico${f.total_tecnicos === 1 ? "" : "s"}</span>
          ${f.versao_app ? `<span class="fase-sep"></span><span>${esc(f.versao_app)}</span>` : ""}
          ${f.total_tecnicos ? `<span class="fase-pct">${pct}%</span>` : ""}
        </span>
        ${prazoFaseHtml(f)}
        <span class="fase-progress" title="${f.concluidos} de ${f.total_tecnicos} concluíram o teste (${pct}%)">
          <i style="width:${f.total_tecnicos ? Math.max(pct, f.concluidos ? 3 : 0) : 0}%"></i>
        </span>
        <span class="fase-editar" data-editar-fase="${f.id}" title="Editar ou excluir esta fase">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </span>
      </button>`;
    }).join("");
    nav.innerHTML = abas + `
      <button type="button" class="fase-aba fase-base${FASE_ATUAL === null ? " active" : ""}" data-fase="">
        <span class="fase-nome">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>
          Base completa
        </span>
        <span class="fase-meta"><span>quem ainda não entrou em fase</span></span>
      </button>`;
    // exportar segue a fase aberta: quem está numa fase quer a planilha dela
    const exportar = $("#btn-exportar-piloto");
    if (exportar) exportar.href = FASE_ATUAL ? `/api/tecnicos/exportar?fase_id=${FASE_ATUAL}` : "/api/tecnicos/exportar";
    // importar direto na fase só faz sentido com uma fase aberta
    const faseAberta = FASES.find((f) => f.id === FASE_ATUAL);
    $("#btn-importar-fase").hidden = !faseAberta;
    if (faseAberta) $("#importar-fase-label").textContent = `Importar na ${faseAberta.nome}`;
    $$(".fase-aba", nav).forEach((b) => b.addEventListener("click", () => {
      FASE_ATUAL = b.dataset.fase ? Number(b.dataset.fase) : null;
      localStorage.setItem(FASE_KEY, FASE_ATUAL || "");
      tecnicoFiltros.responsavel = null;   // fase nova: abre de novo na fila de quem está na tela
      renderFasesNav();
      loadTecnicos();
    }));
    $$("[data-editar-fase]", nav).forEach((el) => el.addEventListener("click", (e) => {
      e.stopPropagation();
      abrirFaseModal(Number(el.dataset.editarFase));
    }));
    renderMapa();
  }

  // dias corridos de hoje até "AAAA-MM-DD", no fuso de quem está olhando
  // (meia-noite local nos dois lados, senão o fuso do Brasil come um dia)
  function diasAte(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return null;
    const alvo = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    return Math.round((alvo - hoje) / 86400000);
  }

  // linha de prazo na aba da fase: a data e quanto falta. Fase já concluída ou
  // liberada não "atrasa" mais — o prazo vira só registro.
  function prazoFaseHtml(f) {
    if (!f.prazo && !f.data_inicio) return "";
    const janela = f.data_inicio && f.prazo
      ? `${fmtDia(f.data_inicio)} → ${fmtDia(f.prazo)}`
      : f.prazo ? `prazo ${fmtDia(f.prazo)}` : `início ${fmtDia(f.data_inicio)}`;
    let situacao = "";
    let classe = "";
    const fechada = f.status === "concluida" || f.status === "liberada";
    if (f.prazo && !fechada) {
      const d = diasAte(f.prazo);
      if (d < 0) { situacao = `atrasada ${-d} dia${d === -1 ? "" : "s"}`; classe = " atrasada"; }
      else if (d === 0) { situacao = "vence hoje"; classe = " vence"; }
      else if (d <= 3) { situacao = `faltam ${d} dia${d === 1 ? "" : "s"}`; classe = " vence"; }
      else situacao = `faltam ${d} dias`;
    }
    return `<span class="fase-prazo${classe}" title="Janela planejada da fase">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
      ${janela}${situacao ? ` · <b>${situacao}</b>` : ""}
    </span>`;
  }


  // ---------------- mapa do piloto ----------------
  // Responde "onde estamos atacando e quanto já andou": cada estado é pintado
  // pela fase que o cobre. Uma métrica só (% dos técnicos que concluíram) em
  // escala sequencial de um azul, do claro ao escuro; verde fica reservado pra
  // fase concluída/liberada (status, sempre com rótulo na legenda e no tooltip).
  const UFS_POR_REGIAO = {
    "Norte": ["AC", "AP", "AM", "PA", "RO", "RR", "TO"],
    "Nordeste": ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
    "Centro-Oeste": ["DF", "GO", "MT", "MS"],
    "Sudeste": ["ES", "MG", "RJ", "SP"],
    "Sul": ["PR", "RS", "SC"],
  };
  const FASE_STATUS_TXT = {
    planejada: "planejada", em_andamento: "em andamento",
    concluida: "concluída", liberada: "liberada",
  };
  // progresso em degradê contínuo nas cores da marca: azul-claro (0%) ->
  // azul Faiston (50%) -> índigo (100%). Contínuo em vez de faixas: 12% e 22%
  // não viram a mesma cor, e o mapa fica sem "degraus".
  const MAPA_GRAD = ["#bcd3fd", "#0054ec", "#2226c0"];
  const MAPA_COR = {
    sem_fase: "#eef0f6",     // fundo do mapa: some atrás do que importa
    planejada: "#dde3f2",    // um tom acima do fundo: já tem dono, não começou
    concluida: "#5fcfa0",
    liberada: "#0d9d6c",
  };
  // estados pequenos demais pra sigla caber dentro: o rótulo vai pro lado,
  // ligado por uma linha fina
  const MAPA_CHAMADAS = {
    RN: [34, -10], PB: [40, -2], PE: [46, 6], AL: [40, 14], SE: [36, 20],
    ES: [34, 4], RJ: [30, 18], DF: [26, -14],
  };
  let MAPA_ABERTO = localStorage.getItem("fluxoc_mapa_aberto") !== "0";

  const pctFase = (f) => (f.total_tecnicos ? Math.round((f.concluidos / f.total_tecnicos) * 100) : 0);
  const ufsDaFase = (f) => f.ufs || [];

  // quando o estado está em mais de uma fase (capital numa, interior em outra),
  // a cor é a da que está rodando agora; o tooltip lista todas
  const PRIORIDADE_STATUS = { em_andamento: 0, concluida: 1, liberada: 2, planejada: 3 };
  function fasesPorUf() {
    const mapa = {};
    FASES.forEach((f) => ufsDaFase(f).forEach((uf) => (mapa[uf] = mapa[uf] || []).push(f)));
    Object.values(mapa).forEach((lista) => lista.sort((a, b) =>
      (PRIORIDADE_STATUS[a.status] ?? 9) - (PRIORIDADE_STATUS[b.status] ?? 9) || a.ordem - b.ordem));
    return mapa;
  }

  // mistura dois hex por t (0..1)
  function misturaCor(a, b, t) {
    const ca = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    const cb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
    return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, "0")).join("");
  }
  function corProgresso(pct) {
    const t = Math.max(0, Math.min(100, pct)) / 100;
    return t <= 0.5
      ? misturaCor(MAPA_GRAD[0], MAPA_GRAD[1], t * 2)
      : misturaCor(MAPA_GRAD[1], MAPA_GRAD[2], (t - 0.5) * 2);
  }

  // barra de progresso que termina exatamente na cor que o estado tem no mapa
  function gradBarra(pct, status) {
    if (status === "liberada" || status === "concluida") {
      return `linear-gradient(90deg, ${MAPA_COR.concluida}, ${MAPA_COR[status]})`;
    }
    return `linear-gradient(90deg, ${MAPA_GRAD[0]}, ${corProgresso(pct)})`;
  }

  function estiloUf(f) {
    if (!f) return { fill: MAPA_COR.sem_fase, escuro: false };
    if (f.status === "liberada") return { fill: MAPA_COR.liberada, escuro: true };
    if (f.status === "concluida") return { fill: MAPA_COR.concluida, escuro: false };
    if (f.status === "planejada") return { fill: MAPA_COR.planejada, escuro: false };
    const pct = pctFase(f);
    return { fill: corProgresso(pct), escuro: pct >= 35 };
  }

  function renderMapa() {
    const secao = $("#mapa-piloto");
    const geo = window.BRASIL_MAPA;
    if (!geo || !FASES.length) { secao.hidden = true; return; }
    secao.hidden = false;
    $("#mapa-corpo").hidden = !MAPA_ABERTO;
    $("#mapa-toggle").textContent = MAPA_ABERTO ? "ocultar" : "mostrar";

    const porUf = fasesPorUf();
    const atual = FASES.find((f) => f.id === FASE_ATUAL);
    const ufsAtual = new Set(atual ? ufsDaFase(atual) : []);

    // resumo de uma linha: cobertura e andamento geral
    const cobertos = Object.keys(porUf).length;
    const liberados = Object.values(porUf).filter((l) => l.every((f) => f.status === "liberada")).length;
    const total = FASES.reduce((n, f) => n + f.total_tecnicos, 0);
    const concl = FASES.reduce((n, f) => n + f.concluidos, 0);
    $("#mapa-resumo").innerHTML = cobertos
      ? `<b>${cobertos}</b> de 27 estados com fase · <b>${liberados}</b> liberado${liberados === 1 ? "" : "s"} · `
        + `<b>${concl}</b> de ${total} técnicos concluíram (${total ? Math.round((concl / total) * 100) : 0}%)`
      : "Nenhuma fase tem estado marcado ainda — edite a fase (lápis) e escolha os estados.";

    const paths = [];
    const rotulos = [];
    Object.entries(geo.ufs).forEach(([uf, u]) => {
      const fase = (porUf[uf] || [])[0];
      const st = estiloUf(fase);
      const sel = ufsAtual.has(uf);
      paths.push(`<path class="mapa-uf${sel ? " sel" : ""}${fase ? " com-fase" : ""}" data-uf="${uf}" d="${u.d}"
        fill="${st.fill}"/>`);
      const chamada = MAPA_CHAMADAS[uf];
      if (chamada) {
        const x = u.cx + chamada[0], y = u.cy + chamada[1];
        rotulos.push(`<line class="mapa-chamada" x1="${u.cx}" y1="${u.cy}" x2="${x - 9}" y2="${y - 3}"/>
          <text class="mapa-rotulo" x="${x}" y="${y}" data-uf="${uf}">${uf}</text>`);
      } else {
        rotulos.push(`<text class="mapa-rotulo${st.escuro ? " no-escuro" : ""}" x="${u.cx}" y="${u.cy + 3}" data-uf="${uf}">${uf}</text>`);
      }
    });
    // sombra suave embaixo do país inteiro: dá volume sem contorno pesado
    $("#mapa-svg").innerHTML = `<svg viewBox="0 0 ${geo.largura + 50} ${geo.altura}" role="img"
      aria-label="Mapa do Brasil com as fases do piloto por estado">
      <defs><filter id="mapa-sombra" x="-5%" y="-5%" width="110%" height="115%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#1e2250" flood-opacity=".12"/>
      </filter></defs>
      <g filter="url(#mapa-sombra)">${paths.join("")}</g>${rotulos.join("")}</svg>`;

    $("#mapa-legenda").innerHTML = `
      <span class="ml-grad">
        <span class="ml-titulo">Progresso da fase</span>
        <span class="ml-barra" style="background:linear-gradient(90deg,${MAPA_GRAD.join(",")})"></span>
        <span class="ml-escala"><span>0%</span><span>50%</span><span>100%</span></span>
      </span>
      <span class="ml-itens">
        <span class="ml-item"><i style="background:${MAPA_COR.planejada}"></i>planejada</span>
        <span class="ml-item"><i style="background:${MAPA_COR.concluida}"></i>concluída</span>
        <span class="ml-item"><i style="background:${MAPA_COR.liberada}"></i>liberada</span>
        <span class="ml-item"><i style="background:${MAPA_COR.sem_fase}"></i>sem fase</span>
      </span>`;

    // por região: quantos estados já têm fase e quanto dos técnicos das fases
    // daquela região já concluíram (fase que pega duas regiões conta nas duas)
    $("#mapa-regioes").innerHTML = Object.entries(UFS_POR_REGIAO).map(([regiao, ufs]) => {
      const comFase = ufs.filter((uf) => porUf[uf]).length;
      const fasesReg = FASES.filter((f) => ufsDaFase(f).some((uf) => ufs.includes(uf)));
      const t = fasesReg.reduce((n, f) => n + f.total_tecnicos, 0);
      const c = fasesReg.reduce((n, f) => n + f.concluidos, 0);
      const pct = t ? Math.round((c / t) * 100) : 0;
      // região inteira fechada fica verde, como os estados dela no mapa
      const fechada = fasesReg.length && fasesReg.every((f) => f.status === "liberada" || f.status === "concluida");
      const stReg = fechada ? (fasesReg.every((f) => f.status === "liberada") ? "liberada" : "concluida") : null;
      return `<div class="mapa-reg${comFase ? "" : " vazia"}" title="${esc(regiao)}: ${c} de ${t} técnicos concluíram">
        <span class="mapa-reg-nome">${regiao}</span>
        <span class="mapa-reg-ufs">${comFase}/${ufs.length} estados</span>
        <span class="pb-trilho">${pct > 0 ? `<span class="pb-barra" style="width:${Math.max(pct, 2)}%;background:${gradBarra(pct, stReg)}"></span>` : ""}</span>
        <span class="mapa-reg-pct">${t ? `${pct}%` : "—"}</span>
      </div>`;
    }).join("");

    // a mesma informação do mapa em lista — leitura sem depender de cor
    $("#mapa-fases").innerHTML = FASES.map((f) => {
      const pct = pctFase(f);
      return `<button type="button" class="mapa-fase${f.id === FASE_ATUAL ? " active" : ""}" data-mapa-fase="${f.id}">
        <span class="mapa-fase-topo">
          <span class="mapa-fase-nome">${esc(f.nome)}</span>
          <span class="mapa-fase-pct">${f.total_tecnicos ? `${pct}%` : "—"}</span>
        </span>
        <span class="mapa-fase-meta">${FASE_STATUS_TXT[f.status] || f.status}
          · ${f.concluidos}/${f.total_tecnicos} técnicos
          ${f.prazo ? ` · prazo ${fmtDia(f.prazo)}` : ""}</span>
        <span class="mapa-fase-trilho"><i style="width:${pct}%;background:${gradBarra(pct, f.status)}"></i></span>
        <span class="mapa-fase-ufs">${ufsDaFase(f).length
          ? ufsDaFase(f).map((uf) => `<i>${uf}</i>`).join("")
          : `<em>sem estado marcado</em>`}</span>
      </button>`;
    }).join("");

    const svg = $("#mapa-svg svg");
    const tip = $("#mapa-tip");
    const area = $(".mapa-area");
    const abreFase = (id) => {
      FASE_ATUAL = id;
      localStorage.setItem(FASE_KEY, id);
      loadTecnicos();
    };
    svg.addEventListener("mousemove", (e) => {
      const uf = e.target.dataset && e.target.dataset.uf;
      if (!uf) { tip.hidden = true; return; }
      const u = geo.ufs[uf];
      const lista = porUf[uf] || [];
      tip.innerHTML = `<b>${esc(u.nome)} (${uf})</b><span class="mt-reg">${u.regiao}</span>`
        + (lista.length
          ? lista.map((f) => `<span class="mt-fase">${esc(f.nome)} — ${FASE_STATUS_TXT[f.status] || f.status},
              ${f.concluidos}/${f.total_tecnicos} concluíram (${pctFase(f)}%)${f.prazo ? `, prazo ${fmtDia(f.prazo)}` : ""}</span>`).join("")
          : `<span class="mt-fase">sem fase ainda</span>`);
      const r = area.getBoundingClientRect();
      tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - 250)}px`;
      tip.style.top = `${e.clientY - r.top + 14}px`;
      tip.hidden = false;
    });
    svg.addEventListener("mouseleave", () => { tip.hidden = true; });
    svg.addEventListener("click", (e) => {
      const uf = e.target.dataset && e.target.dataset.uf;
      const fase = uf && (porUf[uf] || [])[0];
      if (fase) abreFase(fase.id);
    });
    $$("[data-mapa-fase]").forEach((b) => b.addEventListener("click", () => abreFase(Number(b.dataset.mapaFase))));
  }

  $("#mapa-toggle").addEventListener("click", () => {
    MAPA_ABERTO = !MAPA_ABERTO;
    localStorage.setItem("fluxoc_mapa_aberto", MAPA_ABERTO ? "1" : "0");
    renderMapa();
  });

  // seletor de estados no modal da fase, agrupado por região
  function renderUfsPicker(marcadas) {
    const sel = new Set(marcadas || []);
    const box = $("#fase-ufs");
    box.innerHTML = Object.entries(UFS_POR_REGIAO).map(([regiao, ufs]) => `
      <div class="ufs-grupo">
        <button type="button" class="ufs-regiao" data-regiao="${regiao}">${regiao}</button>
        ${ufs.map((uf) => `<label class="ufs-chip"><input type="checkbox" value="${uf}"${sel.has(uf) ? " checked" : ""}>${uf}</label>`).join("")}
      </div>`).join("");
    $$(".ufs-regiao", box).forEach((b) => b.addEventListener("click", () => {
      const caixas = $$(`input`, b.parentElement);
      const todas = caixas.every((c) => c.checked);
      caixas.forEach((c) => { c.checked = !todas; });
    }));
  }
  const ufsMarcadas = () => $$("#fase-ufs input:checked").map((c) => c.value);

  async function loadTecnicos() {
    await loadFases();
    const modoBase = FASE_ATUAL === null;
    $("#base-sel").hidden = !modoBase;
    $("#tecnicos-list").hidden = modoBase;
    $("#tecnicos-empty").hidden = true;

    if (modoBase) {
      TECNICOS = [];
      renderTecnicoStats();
      $("#piloto-painel").hidden = true;
      await loadBase();
      return;
    }
    try {
      TECNICOS = await api(`/api/tecnicos?fase_id=${FASE_ATUAL}`);
      const fase = FASES.find((f) => f.id === FASE_ATUAL);
      if (fase && fase.total_tecnicos > TECNICOS.length) {
        toast(`Fase grande: mostrando ${TECNICOS.length} dos ${fase.total_tecnicos}. Use a busca pra achar alguém.`);
      }
    } catch (e) {
      TECNICOS = [];
      toast("Erro ao carregar técnicos: " + e.message, true);
    }
    renderTecnicos();
    loadPiloto();
  }

  // ---------------- base completa (lista leve, paginada) ----------------
  // Com quatro mil cadastros, mandar a lista inteira com observações era mais de
  // um mega por abertura e milhares de cards no DOM. Aqui só vem o necessário
  // pra escolher quem entra na fase, de 50 em 50.
  let BASE_PAGINA = 0;
  let BASE_TOTAL = 0;
  const BASE_POR_PAGINA = 50;
  const baseSelecao = new Set();
  let baseFiltro = { busca: "", regional: "", vinculo: "" };
  let baseBuscaTimer = null;

  async function loadRegionais() {
    const sel = $("#base-regional");
    if (sel.dataset.carregado) return;
    try {
      const regionais = await api("/api/tecnicos/regionais");
      sel.innerHTML = `<option value="">Todas as regionais</option>` + regionais
        .map((r) => `<option value="${esc(r.regional)}">${esc(r.regional)} (${r.total})</option>`).join("");
      sel.dataset.carregado = "1";
    } catch (e) { /* sem regionais, o filtro fica só com "todas" */ }
  }

  async function loadBase() {
    await loadRegionais();
    const params = new URLSearchParams({
      limite: BASE_POR_PAGINA, offset: BASE_PAGINA * BASE_POR_PAGINA,
    });
    // por padrão só mostra quem ainda não foi chamado — quem já testou outra
    // fase só aparece se o operador pedir explicitamente pra reaproveitar
    if (!$("#base-reaproveitar").checked) params.set("sem_fase", "1");
    if (baseFiltro.busca) params.set("busca", baseFiltro.busca);
    if (baseFiltro.regional) params.set("regional", baseFiltro.regional);
    if (baseFiltro.vinculo) params.set("vinculo", baseFiltro.vinculo);
    let dados;
    try { dados = await api(`/api/tecnicos/base?${params}`); }
    catch (e) { toast("Erro ao carregar a base: " + e.message, true); return; }
    BASE_TOTAL = dados.total;
    renderBase(dados.itens);
  }

  // direto / repasse / CLT na lista da base — é aqui que se escolhe quem entra
  // na fase, então tem que dar pra ver quem é quem
  function baseVinculo(t) {
    if (t.vinculo === "repasse") {
      const direto = t.direto_nome ? `${t.direto_nome}${t.direto_codigo ? ` (${t.direto_codigo})` : ""}` : "";
      return direto
        ? `<span class="base-vinculo repasse${t.direto_id ? "" : " sem-direto"}" title="Repasse de ${esc(direto)}${t.direto_id ? "" : " — direto não está na base"}">repasse · ${esc(direto)}</span>`
        : `<span class="base-vinculo repasse sem-direto">repasse · sem direto</span>`;
    }
    if (t.vinculo === "direto") return `<span class="base-vinculo direto">direto${t.repasses_qtd ? ` · ${t.repasses_qtd} repasse(s)` : ""}</span>`;
    if (t.vinculo === "clt") return `<span class="base-vinculo clt">CLT</span>`;
    return `<span class="base-vinculo-vazio">—</span>`;
  }

  function renderBase(itens) {
    const reaproveitando = $("#base-reaproveitar").checked;
    $("#base-sel-sub").textContent = BASE_TOTAL
      ? reaproveitando
        ? `${BASE_TOTAL} técnico(s) na base · quem já está marcado "em outra fase" será resetado pra testar do zero`
        : `${BASE_TOTAL} técnico(s) fora de fase · selecione quem entra na próxima leva`
      : reaproveitando ? "Base vazia." : "Todo mundo da base já está em alguma fase.";

    $("#base-lista").innerHTML = itens.length ? itens.map((t) => {
      const fase = t.fase_id ? FASES.find((f) => f.id === t.fase_id) : null;
      return `
      <label class="base-linha">
        <input type="checkbox" data-sel="${t.id}"${baseSelecao.has(t.id) ? " checked" : ""}>
        <span class="base-nome">${esc(t.nome)}</span>
        <span class="base-vinc">${baseVinculo(t)}</span>
        <span class="base-reg">${esc(t.regional || "—")}</span>
        <span class="base-cod">${esc(t.codigo || "—")}</span>
        <span class="base-tel${t.numero_do_direto ? " sem-numero" : ""}"${t.numero_do_direto ? ' title="Sem número próprio — este é o número do direto"' : ""}>${t.numero_do_direto ? "nº do direto · " : ""}${esc(formatTelefone(t.telefone))}</span>
        ${fase ? `<span class="base-fase-atual" title="Já testou nessa fase — reaproveitar reseta o progresso">em ${esc(fase.nome)}</span>` : ""}
      </label>`;
    }).join("") : `<p class="pb-vazio">Nenhum técnico com esse filtro.</p>`;

    $$("[data-sel]", $("#base-lista")).forEach((c) => c.addEventListener("change", () => {
      const id = Number(c.dataset.sel);
      if (c.checked) baseSelecao.add(id); else baseSelecao.delete(id);
      atualizaBotaoAdicionar();
    }));

    const paginas = Math.ceil(BASE_TOTAL / BASE_POR_PAGINA) || 1;
    $("#base-paginacao").innerHTML = `
      <button type="button" class="btn-ghost" id="base-prev"${BASE_PAGINA === 0 ? " disabled" : ""}>anterior</button>
      <span>página ${BASE_PAGINA + 1} de ${paginas}</span>
      <button type="button" class="btn-ghost" id="base-next"${BASE_PAGINA + 1 >= paginas ? " disabled" : ""}>próxima</button>
      ${BASE_TOTAL ? `<button type="button" class="btn-ghost base-todos" id="base-add-todos">adicionar todos os ${BASE_TOTAL} ${baseFiltro.regional || baseFiltro.busca || baseFiltro.vinculo ? "do filtro" : "da lista"} à fase</button>` : ""}`;
    $("#base-prev").addEventListener("click", () => { BASE_PAGINA--; loadBase(); });
    $("#base-next").addEventListener("click", () => { BASE_PAGINA++; loadBase(); });
    // o mesmo filtro da tela vai pro servidor: entra todo mundo que ele pega,
    // não só a página de 50 que está visível
    const addTodos = $("#base-add-todos");
    if (addTodos) addTodos.addEventListener("click", () => adicionarNaFase({
      regional: baseFiltro.regional || null, busca: baseFiltro.busca || null,
      vinculo: baseFiltro.vinculo || null, todos: true, incluir_de_outras_fases: reaproveitando,
    }, BASE_TOTAL));
    atualizaBotaoAdicionar();
  }

  // fase que recebe a seleção: o operador escolhe; se ainda não escolheu (ou a
  // escolhida foi excluída), cai na que está rodando, ou na última criada
  let baseDestinoId = null;

  function faseDestino() {
    return FASES.find((f) => f.id === baseDestinoId)
      || FASES.find((f) => f.status === "em_andamento")
      || FASES[FASES.length - 1];
  }

  function renderDestino() {
    const sel = $("#base-destino");
    const destino = faseDestino();
    sel.hidden = !FASES.length;
    sel.innerHTML = FASES.map((f) =>
      `<option value="${f.id}"${destino && f.id === destino.id ? " selected" : ""}>→ ${esc(f.nome)}</option>`).join("");
  }

  function atualizaBotaoAdicionar() {
    renderDestino();
    const btn = $("#base-add");
    btn.disabled = !baseSelecao.size || !FASES.length;
    btn.textContent = baseSelecao.size
      ? `Adicionar ${baseSelecao.size} à fase`
      : "Adicionar à fase";
  }

  async function adicionarNaFase(payload, quantos) {
    if (!FASES.length) { toast("Crie uma fase antes de escolher quem entra.", true); return; }
    const destino = faseDestino();
    const alvo = quantos ? `${quantos} técnico(s)` : "";
    const aviso = payload.incluir_de_outras_fases
      ? `Adicionar ${alvo} à "${destino.nome}"? Quem já testou outra fase tem o progresso resetado (status, nota, link do formulário) — o relato antigo continua guardado.`
      : `Adicionar ${alvo} à "${destino.nome}"?`;
    if (!confirm(aviso)) return;
    try {
      const res = await api(`/api/piloto/fases/${destino.id}/tecnicos`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      baseSelecao.clear();
      toast(`${res.adicionados} técnico(s) na fase (${res.na_fase} no total).`);
      await loadBase();
      await loadFases();
    } catch (e) { toast("Erro ao adicionar: " + e.message, true); }
  }

  $("#base-add").addEventListener("click", () => adicionarNaFase({
    tecnico_ids: [...baseSelecao], incluir_de_outras_fases: $("#base-reaproveitar").checked,
  }));
  $("#base-reaproveitar").addEventListener("change", () => { BASE_PAGINA = 0; loadBase(); });
  $("#base-destino").addEventListener("change", (e) => { baseDestinoId = Number(e.target.value); });
  $("#base-regional").addEventListener("change", (e) => {
    baseFiltro.regional = e.target.value; BASE_PAGINA = 0; loadBase();
  });
  $("#base-vinculo").addEventListener("change", (e) => {
    baseFiltro.vinculo = e.target.value; BASE_PAGINA = 0; loadBase();
  });
  $("#base-busca").addEventListener("input", (e) => {
    clearTimeout(baseBuscaTimer);
    baseBuscaTimer = setTimeout(() => {
      baseFiltro.busca = e.target.value.trim(); BASE_PAGINA = 0; loadBase();
    }, 300);
  });

  // ---------------- painel do piloto ----------------
  // Responde a pergunta que a diretoria faz: "já dá pra liberar pra todo mundo?".
  // Tudo aqui é barra horizontal de uma cor só: cada gráfico mostra UMA métrica
  // (quantos técnicos) em categorias diferentes — cor categórica aqui só criaria
  // um arco-íris sem significado. A exceção é a distribuição de notas, que usa a
  // escala de status (ruim/ok/bom) sempre acompanhada do rótulo em texto.
  let PILOTO_ABERTO = localStorage.getItem("fluxoc_piloto_aberto") !== "0";

  function barra(valor, maximo, classe, rotulo, detalhe) {
    const pct = maximo ? Math.round((valor / maximo) * 100) : 0;
    // zero não desenha barra: um tracinho mínimo com valor 0 faria parecer que
    // existe alguma coisa ali
    const marca = valor > 0
      ? `<span class="pb-barra ${classe}" style="width:${Math.max(pct, 2)}%"></span>`
      : "";
    return `<div class="pb-linha" title="${esc(detalhe || `${rotulo}: ${valor}`)}">
      <span class="pb-rotulo">${esc(rotulo)}</span>
      <span class="pb-trilho">${marca}</span>
      <span class="pb-valor">${valor}</span>
    </div>`;
  }

  async function loadPiloto() {
    const painel = $("#piloto-painel");
    if (!TECNICOS.length || FASE_ATUAL === null) { painel.hidden = true; return; }
    let d;
    try { d = await api(`/api/tecnicos/piloto?fase_id=${FASE_ATUAL}`); }
    catch (e) { painel.hidden = true; return; }
    painel.hidden = false;
    renderPiloto(d);
  }

  // ---------------- criar / editar fase ----------------
  let editandoFase = null;
  const faseModal = $("#fase-modal");
  const faseForm = $("#fase-form");

  function abrirFaseModal(id) {
    editandoFase = id || null;
    faseForm.reset();
    const f = id ? FASES.find((x) => x.id === id) : null;
    $("#fase-modal-title").textContent = f ? "Editar fase" : "Nova fase do piloto";
    $("#fase-excluir").hidden = !f;
    if (f) {
      faseForm.nome.value = f.nome;
      faseForm.descricao.value = f.descricao || "";
      faseForm.versao_app.value = f.versao_app || "";
      faseForm.meta_concluidos.value = f.meta_concluidos || "";
      faseForm.meta_nota.value = f.meta_nota || "";
      faseForm.meta_etapa.value = f.meta_etapa || "";
      faseForm.data_inicio.value = f.data_inicio || "";
      faseForm.prazo.value = f.prazo || "";
    }
    renderUfsPicker(f ? f.ufs : []);
    faseModal.hidden = false;
    faseForm.nome.focus();
  }
  function fecharFaseModal() { faseModal.hidden = true; editandoFase = null; }

  $("#btn-nova-fase").addEventListener("click", () => abrirFaseModal(null));
  $("#fase-cancel").addEventListener("click", fecharFaseModal);
  $("#fase-close").addEventListener("click", fecharFaseModal);
  faseModal.addEventListener("click", (e) => { if (e.target.id === "fase-modal") fecharFaseModal(); });

  faseForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(faseForm);
    const num = (v) => (String(v || "").trim() ? Number(v) : null);
    const payload = {
      nome: (fd.get("nome") || "").trim(),
      descricao: fd.get("descricao") || "",
      versao_app: (fd.get("versao_app") || "").trim(),
      meta_concluidos: num(fd.get("meta_concluidos")),
      meta_nota: num(fd.get("meta_nota")),
      meta_etapa: num(fd.get("meta_etapa")),
      // "" limpa a data no PATCH
      data_inicio: fd.get("data_inicio") || "",
      prazo: fd.get("prazo") || "",
      ufs: ufsMarcadas(),
    };
    if (!payload.nome) return;
    try {
      if (editandoFase) {
        await api(`/api/piloto/fases/${editandoFase}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const criada = await api("/api/piloto/fases", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, autor: testerName() || null }),
        });
        FASE_ATUAL = criada.id;
        localStorage.setItem(FASE_KEY, criada.id);
      }
      fecharFaseModal();
      await loadTecnicos();
      toast("Fase salva.");
    } catch (err) { toast("Erro ao salvar fase: " + err.message, true); }
  });

  $("#fase-excluir").addEventListener("click", async () => {
    if (!editandoFase) return;
    if (!confirm("Excluir esta fase? Os técnicos voltam pra base, sem perder nada.")) return;
    try {
      const res = await api(`/api/piloto/fases/${editandoFase}`, { method: "DELETE" });
      fecharFaseModal();
      FASE_ATUAL = null;
      localStorage.setItem(FASE_KEY, "");
      await loadTecnicos();
      toast(`Fase excluída — ${res.tecnicos_soltos} técnico(s) voltaram pra base.`);
    } catch (e) { toast("Erro ao excluir: " + e.message, true); }
  });

  async function mudarStatusFase(id, status) {
    try {
      await api(`/api/piloto/fases/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      await loadTecnicos();
      toast(status === "liberada" ? "Fase marcada como liberada." : "Fase atualizada.");
    } catch (e) { toast("Erro ao atualizar fase: " + e.message, true); }
  }

  function renderPiloto(d) {
    const veredito = $("#piloto-veredito");
    const faltando = d.criterios.filter((c) => !c.ok);
    const nomeFase = d.fase ? d.fase.nome : "piloto";
    if (d.fase && d.fase.status === "liberada") {
      veredito.innerHTML = `<b class="pv-ok">${esc(nomeFase)} liberada</b> — pode abrir a próxima região.`;
    } else if (d.liberado) {
      veredito.innerHTML = `<b class="pv-ok">Critérios batidos</b> — ${esc(nomeFase)} pronta pra liberar.`;
    } else {
      veredito.innerHTML = `Falta${faltando.length === 1 ? "" : "m"} <b>${faltando.length}</b> critério${faltando.length === 1 ? "" : "s"} pra liberar ${esc(nomeFase)}.`;
    }
    // o botão de liberar só aparece quando a régua da fase fechou — liberar
    // região com critério em aberto é decisão que precisa ser consciente, não
    // um clique disponível o tempo todo
    const acoes = $("#piloto-acoes");
    acoes.innerHTML = d.fase && d.fase.status !== "liberada" && d.liberado
      ? `<button type="button" class="btn-primary" id="piloto-liberar">Marcar ${esc(d.fase.nome)} como liberada</button>`
      : "";
    const btn = $("#piloto-liberar");
    if (btn) btn.addEventListener("click", () => mudarStatusFase(d.fase.id, "liberada"));

    const maxFunil = d.funil.length ? d.funil[0].total : 0;
    const funil = d.funil.map((f) =>
      barra(f.total, maxFunil, "b-azul", f.label, `${f.label}: ${f.total} de ${d.total} (${f.pct}%) · ${f.parados} parado(s) aqui`)).join("");

    const maxEtapa = Math.max(1, ...d.cobertura.map((c) => c.total));
    const cobertura = d.cobertura.map((c) =>
      barra(c.total, maxEtapa, c.ok ? "b-verde" : "b-ambar", c.curto || c.etapa,
        `${c.etapa}: ${c.total} técnico(s) — ${c.ok ? "cobertura ok" : "abaixo da meta"}`)).join("");

    const maxNota = Math.max(1, ...d.notas.distribuicao.map((n) => n.total));
    const NOTA_LABEL = { 1: "1 · Ruim", 2: "2 · Fraco", 3: "3 · Ok", 4: "4 · Bom", 5: "5 · Ótimo" };
    const NOTA_CLASSE = { 1: "b-vermelho", 2: "b-vermelho", 3: "b-ambar", 4: "b-verde", 5: "b-verde" };
    const notas = d.notas.distribuicao.map((n) =>
      barra(n.total, maxNota, NOTA_CLASSE[n.nota], NOTA_LABEL[n.nota],
        `Nota ${n.nota}: ${n.total} técnico(s)`)).join("");

    const maxTermo = Math.max(1, ...d.termos.map((t) => t.total));
    const termos = d.termos.length
      ? d.termos.map((t) => barra(t.total, maxTermo, "b-roxo", t.termo, `"${t.termo}" apareceu em ${t.total} relatos`)).join("")
      : `<p class="pb-vazio">Ainda não há relato suficiente pra achar padrão.</p>`;

    const ranking = d.ranking_ajustes.length
      ? d.ranking_ajustes.map((a) => `
        <div class="pb-item">
          <span class="pb-ref ${a.tipo === "Bug" ? "t-bug" : "t-melhoria"}">${esc(a.ref)}</span>
          <span class="pb-item-titulo">${esc(a.titulo)}</span>
          <span class="pb-item-n">${a.relatos} relato${a.relatos === 1 ? "" : "s"}</span>
        </div>`).join("")
      : `<p class="pb-vazio">Nenhum relato virou ajuste ainda.</p>`;

    const criterios = d.criterios.map((c) => `
      <div class="pc-item ${c.ok ? "ok" : "falta"}">
        <span class="pc-icone" aria-hidden="true">${c.ok ? "✓" : "•"}</span>
        <span class="pc-nome">${esc(c.nome)}</span>
        <span class="pc-valor">${c.atual}<span class="pc-meta">/${c.meta}</span></span>
      </div>`).join("");

    // quem travou no meio: cada linha já vem com a cobrança pronta pro ponto
    // onde a pessoa parou — cobrar instalação é diferente de cobrar o retorno
    const parados = d.parados.length
      ? d.parados.map((p) => `
        <div class="pb-item">
          <span class="pb-dias" title="Parado há ${p.dias} dia(s)">${p.dias}d</span>
          <span class="pb-item-titulo">${esc(p.nome)}</span>
          <span class="pb-item-n">${esc(p.status_label)}</span>
          <button type="button" class="pb-cobrar" data-cobrar="${p.id}">cobrar</button>
        </div>`).join("")
        + (d.parados_total > d.parados.length
            ? `<p class="pb-vazio">e mais ${d.parados_total - d.parados.length} parado(s).</p>` : "")
      : `<p class="pb-vazio">Ninguém parado há mais de ${d.dias_parado} dias.</p>`;

    $("#piloto-corpo").innerHTML = `
      <div class="pb-grid">
        <section class="pb-bloco pb-largo">
          <h4>Parados no funil</h4>
          <p class="pb-sub">sem avançar há ${d.dias_parado}+ dias — piloto morre de silêncio, não de bug</p>
          ${parados}
        </section>
        <section class="pb-bloco">
          <h4>Funil de adoção</h4>
          <p class="pb-sub">quantos chegaram em cada etapa, de ${d.total} cadastrados${d.sem_retorno ? ` · ${d.sem_retorno} sem retorno` : ""}</p>
          ${funil}
        </section>
        <section class="pb-bloco">
          <h4>Cobertura do fluxo</h4>
          <p class="pb-sub">quantos exercitaram cada etapa no atendimento real</p>
          ${cobertura}
        </section>
        <section class="pb-bloco">
          <h4>Notas dadas ao app</h4>
          <p class="pb-sub">${d.notas.media ? `média ${d.notas.media} · ${d.notas.respostas} resposta(s)` : "ninguém avaliou ainda"}</p>
          ${notas}
        </section>
        <section class="pb-bloco">
          <h4>Termos mais citados</h4>
          <p class="pb-sub">palavras que se repetem nos relatos de problema e melhoria</p>
          ${termos}
        </section>
        <section class="pb-bloco pb-largo">
          <h4>O que já virou trabalho pra LP</h4>
          <p class="pb-sub">ajustes gerados pelo piloto, do mais relatado pro menos · ${d.relatos.problema} problema(s) e ${d.relatos.melhoria} melhoria(s) relatados no total</p>
          ${ranking}
        </section>
        <section class="pb-bloco pb-largo">
          <h4>Critérios pra liberar geral</h4>
          <p class="pb-sub">o que precisa estar batido antes de tirar o app do piloto</p>
          <div class="pc-grid">${criterios}</div>
        </section>
      </div>`;

    $$("[data-cobrar]", $("#piloto-corpo")).forEach((b) =>
      b.addEventListener("click", () => abrirMensagemTecnico(Number(b.dataset.cobrar), "cobranca")));
    aplicaPilotoAberto();
  }

  function aplicaPilotoAberto() {
    $("#piloto-corpo").hidden = !PILOTO_ABERTO;
    $("#piloto-toggle").textContent = PILOTO_ABERTO ? "ocultar" : "mostrar";
  }

  $("#piloto-toggle").addEventListener("click", () => {
    PILOTO_ABERTO = !PILOTO_ABERTO;
    localStorage.setItem("fluxoc_piloto_aberto", PILOTO_ABERTO ? "1" : "0");
    aplicaPilotoAberto();
  });

  function bateVinculo(t, filtro) {
    if (!filtro) return true;
    if (filtro === "sem_vinculo") return !t.vinculo;
    if (filtro === "repasse_sem_direto") return t.vinculo === "repasse" && !t.direto_id;
    return t.vinculo === filtro;
  }

  // bloco próprio no card, separado do nome: o tipo (direto / repasse / CLT),
  // o código e, no repasse, quem é o direto dele
  function tecnicoVinculo(t) {
    if (!t.vinculo && !t.codigo) return "";
    const tipo = {
      direto: ["direto", "Direto"], repasse: ["repasse", "Repasse"], clt: ["clt", "CLT"],
    }[t.vinculo] || ["solo", "Sem tipo"];
    const itens = [];
    itens.push(`<div class="tv-item"><span class="tv-l">Código</span>${t.codigo
      ? `<span class="tv-v mono">${esc(t.codigo)}</span>`
      : `<span class="tv-v tv-alerta">sem código</span>`}</div>`);
    if (t.vinculo === "repasse") {
      itens.push(`<div class="tv-item"><span class="tv-l">Direto</span>${t.direto_nome
        ? `<span class="tv-v">${esc(t.direto_nome)}${t.direto_id ? "" : ' <span class="tv-alerta" title="O direto não está na base">· fora da base</span>'}</span>`
        : `<span class="tv-v tv-alerta">não informado</span>`}</div>`);
      itens.push(`<div class="tv-item"><span class="tv-l">Código do direto</span>${t.direto_codigo
        ? `<span class="tv-v mono">${esc(t.direto_codigo)}</span>`
        : `<span class="tv-v tv-alerta">não informado</span>`}</div>`);
      if (t.numero_do_direto) {
        itens.push(`<div class="tv-item"><span class="tv-l">Número</span><span class="tv-v tv-alerta" title="Sem número próprio na base">do direto: <span class="mono">${esc(formatTelefone(t.telefone))}</span></span></div>`);
      }
    }
    if (t.vinculo === "direto" && (t.repasses || []).length) {
      const nomes = t.repasses.map((r) => esc(r.nome)).join(", ");
      itens.push(`<div class="tv-item tv-wide"><span class="tv-l">Repasses (${t.repasses.length})</span><span class="tv-v">${nomes}</span></div>`);
    }
    return `<div class="tecnico-vinculo-bloco">
      <span class="tv-tipo ${tipo[0]}">${tipo[1]}</span>
      ${itens.join("")}
    </div>`;
  }

  function bateResponsavel(t) {
    const r = tecnicoFiltros.responsavel;
    if (!r) return true;
    if (r === "__sem__") return !t.responsavel;
    return normNome(t.responsavel) === normNome(r);
  }

  // pessoas com fila na fase, em ordem alfabética
  function responsaveisDaFase() {
    const nomes = new Set();
    TECNICOS.forEach((t) => { if (t.responsavel) nomes.add(t.responsavel); });
    return [...nomes].sort((a, b) => a.localeCompare(b));
  }

  function renderResponsaveis() {
    const pessoas = responsaveisDaFase();
    $("#tecnicos-resp-row").hidden = !pessoas.length;
    $("#tecnicos-resp-painel").hidden = !pessoas.length;
    if (!pessoas.length) return;
    const eu = pessoas.find((p) => normNome(p) === normNome(testerName()));
    if (tecnicoFiltros.responsavel === null) tecnicoFiltros.responsavel = eu || "";
    const semDono = TECNICOS.filter((t) => !t.responsavel).length;
    const chips = [`<button type="button" class="chip${tecnicoFiltros.responsavel ? "" : " active"}" data-resp="">Todos</button>`]
      .concat(pessoas.map((p) => {
        const n = TECNICOS.filter((t) => t.responsavel === p).length;
        const ativo = tecnicoFiltros.responsavel !== "__sem__" && normNome(tecnicoFiltros.responsavel) === normNome(p);
        return `<button type="button" class="chip${ativo ? " active" : ""}" data-resp="${esc(p)}">${p === eu ? "Meus" : esc(p)} <b>${n}</b></button>`;
      }));
    if (semDono) chips.push(`<button type="button" class="chip${tecnicoFiltros.responsavel === "__sem__" ? " active" : ""}" data-resp="__sem__">Sem responsável <b>${semDono}</b></button>`);
    const box = $("#tecnicos-chips-resp");
    box.innerHTML = chips.join("");
    $$(".chip", box).forEach((c) => c.addEventListener("click", () => {
      tecnicoFiltros.responsavel = c.dataset.resp;
      renderTecnicos();
    }));

    // painel: o andamento da fila de cada um — quem já chamou todo mundo, quem está atrasado
    const INSTALOU = new Set(["instalado", "em_teste", "concluido"]);
    $("#tecnicos-resp-painel").innerHTML = `<div class="resp-cards">${pessoas.map((p) => {
      const fila = TECNICOS.filter((t) => t.responsavel === p);
      const aContatar = fila.filter((t) => t.status === "a_contatar").length;
      const contatados = fila.length - aContatar;
      const instalaram = fila.filter((t) => INSTALOU.has(t.status)).length;
      const concluidos = fila.filter((t) => t.status === "concluido").length;
      const semRetorno = fila.filter((t) => t.status === "sem_retorno").length;
      const pct = fila.length ? Math.round((contatados / fila.length) * 100) : 0;
      const ufs = {};
      fila.forEach((t) => { const uf = (t.regional || "—").toUpperCase(); ufs[uf] = (ufs[uf] || 0) + 1; });
      const ufsTxt = Object.entries(ufs).sort((a, b) => b[1] - a[1]).map(([uf, n]) => `${uf} ${n}`).join(" · ");
      return `<div class="resp-card${p === eu ? " eu" : ""}">
        <div class="resp-topo"><b>${esc(p)}</b>${p === eu ? '<span class="resp-eu">você</span>' : ""}<span class="resp-total">${fila.length} técnicos</span></div>
        <div class="resp-barra" title="${contatados} de ${fila.length} contatados"><span style="width:${pct}%"></span></div>
        <div class="resp-nums">
          <span><b>${contatados}</b> contatados (${pct}%)</span>
          <span><b>${aContatar}</b> a contatar</span>
          <span><b>${instalaram}</b> instalaram</span>
          <span><b>${concluidos}</b> concluídos</span>
          ${semRetorno ? `<span class="resp-alerta"><b>${semRetorno}</b> sem retorno</span>` : ""}
        </div>
        <div class="resp-ufs">${esc(ufsTxt)}</div>
      </div>`;
    }).join("")}</div>`;
  }

  function tecnicosFiltrados() {
    const busca = tecnicoFiltros.busca.toLowerCase();
    return TECNICOS
      .filter(bateResponsavel)
      .filter((t) => !tecnicoFiltros.status || t.status === tecnicoFiltros.status)
      .filter((t) => !tecnicoFiltros.papel || t.papel === tecnicoFiltros.papel)
      .filter((t) => bateVinculo(t, tecnicoFiltros.vinculo))
      .filter((t) => !busca || t.nome.toLowerCase().includes(busca)
        || (t.codigo || "").toLowerCase().includes(busca)
        || (t.direto_codigo || "").toLowerCase().includes(busca));
  }

  function renderTecnicos() {
    tecnicosVisiveis = PAGINA_CARDS;   // recarregou a lista: volta pro primeiro pedaço
    renderResponsaveis();
    renderTecnicoStats();
    renderTecnicoStatusChips();
    renderTecnicoList();
    atualizaContadorTecnicos();
  }

  function renderTecnicoStats() {
    // o total é o da fase, não o do que foi carregado: a lista vem limitada e
    // mostrar "300" numa fase de 663 seria número errado na cara do usuário
    const fase = FASES.find((f) => f.id === FASE_ATUAL);
    const total = fase ? fase.total_tecnicos : TECNICOS.length;
    const emTeste = TECNICOS.filter((t) => t.status === "em_teste").length;
    const responderam = TECNICOS.filter((t) => t.respondido_em).length;
    const problemas = TECNICOS.reduce((n, t) => n + t.observacoes.filter((o) => o.tipo === "problema").length, 0);
    const notas = TECNICOS.map((t) => t.nota).filter(Boolean);
    const media = notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1) : "—";
    $("#tecnicos-stats").innerHTML = `
      <div class="stat"><span class="stat-n">${total}</span><span class="stat-l">Técnicos</span></div>
      <div class="stat warn"><span class="stat-n">${emTeste}</span><span class="stat-l">Em teste</span></div>
      <div class="stat ok"><span class="stat-n">${responderam}</span><span class="stat-l">Responderam</span></div>
      <div class="stat"><span class="stat-n">${media}</span><span class="stat-l">Nota média</span></div>
      <div class="stat bad"><span class="stat-n">${problemas}</span><span class="stat-l">Problemas relatados</span></div>`;
  }

  function renderTecnicoStatusChips() {
    const box = $("#tecnicos-chips-status");
    const chips = [`<button type="button" class="chip${tecnicoFiltros.status ? "" : " active"}" data-status="">Todas</button>`];
    TECNICO_STATUS_ORDEM.forEach((key) => {
      const n = TECNICOS.filter((t) => t.status === key).length;
      if (!n && tecnicoFiltros.status !== key) return;
      chips.push(`<button type="button" class="chip${tecnicoFiltros.status === key ? " active" : ""}" data-status="${key}">${esc(TECNICO_STATUS_META[key].label)} <b>${n}</b></button>`);
    });
    box.innerHTML = chips.join("");
    $$(".chip", box).forEach((c) => c.addEventListener("click", () => {
      tecnicoFiltros.status = c.dataset.status;
      renderTecnicos();
    }));
  }

  // tipo do feedback: rótulo curto + classe da etiqueta. Vira chip no card (em vez
  // da lista suspensa que era) e etiqueta na observação já registrada.
  const TECNICO_OBS_TIPOS = [
    { key: "",          label: "Nota geral", cls: "o-nota" },
    { key: "positivo",  label: "Achou bom",  cls: "o-pos" },
    { key: "melhoria",  label: "Melhoria",   cls: "o-melhoria" },
    { key: "problema",  label: "Problema",   cls: "o-problema" },
  ];
  const TECNICO_OBS_META = Object.fromEntries(TECNICO_OBS_TIPOS.map((t) => [t.key, t]));

  // cards com o bloco de anotação aberto e com a lista de feedback expandida —
  // guardado fora do HTML pra sobreviver ao re-render depois de cada ação
  const tecnicoAnotando = new Map();   // id -> tipo escolhido no chip
  const tecnicoExpandido = new Set();

  function tecnicoObsBadge(o) {
    const meta = TECNICO_OBS_META[o.tipo || ""] || TECNICO_OBS_META[""];
    return `<span class="tecnico-obs-tag ${meta.cls}">${esc(meta.label)}</span>`;
  }

  function tecnicoEstrelas(nota) {
    if (!nota) return "";
    const cheias = "★".repeat(nota) + "☆".repeat(5 - nota);
    return `<span class="tecnico-nota" title="Nota que ele deu no app">${cheias} <b>${nota}/5</b></span>`;
  }

  function tecnicoStepper(t) {
    // o funil vira uma trilha clicável: o que já passou fica marcado, o atual
    // destacado e o resto apagado — um clique move, sem abrir lista nenhuma.
    // "Sem retorno" saiu daqui pro menu: é exceção, não etapa do caminho.
    const atual = TECNICO_STATUS_ORDEM.indexOf(t.status);
    const passos = TECNICO_STATUS_ORDEM.filter((k) => k !== "sem_retorno").map((k, i) => {
      const estado = i < atual ? " feito" : (k === t.status ? " atual" : "");
      return `<button type="button" class="tecnico-passo${estado}" data-status="${k}"
        title="Marcar como ${esc(TECNICO_STATUS_META[k].label)}">${esc(TECNICO_STATUS_META[k].label)}</button>`;
    }).join("");
    if (t.status === "sem_retorno") {
      return `<div class="tecnico-stepper parado">
        ${passos}
        <span class="tecnico-sem-retorno" title="Não respondeu / desistiu">sem retorno</span>
      </div>`;
    }
    return `<div class="tecnico-stepper">${passos}</div>`;
  }

  // a ação que faz sentido agora, pelo ponto em que o técnico está no funil —
  // em vez de três botões iguais competindo em todo card
  function tecnicoAcaoPrincipal(t) {
    if (t.status === "a_contatar" || t.status === "sem_retorno") {
      return { tipo: "convite", label: "Chamar pra instalar" };
    }
    // convidou e ainda não confirmou: pergunta se instalou e fez o cadastro
    if (t.status === "convidado") return { tipo: "followup", label: "Follow-up instalação" };
    if (t.status === "concluido") return { tipo: "feedback", label: "Pedir novo retorno" };
    return { tipo: "feedback", label: "Pedir feedback" };
  }

  function tecnicoEtapas(t) {
    const etapas = (t.etapas_testadas || "").split("|").filter(Boolean);
    if (!etapas.length) return "";
    return `<div class="tecnico-etapas">
      <span class="tecnico-etapas-label">Testou no atendimento</span>
      ${etapas.map((e) => `<span class="tecnico-etapa-ok">✓ ${esc(e)}</span>`).join("")}
    </div>`;
  }

  function tecnicoCard(t) {
    const st = TECNICO_STATUS_META[t.status] || TECNICO_STATUS_META.a_contatar;
    const todas = (t.observacoes || []).slice().reverse();
    const expandido = tecnicoExpandido.has(t.id);
    const visiveis = expandido ? todas : todas.slice(0, 3);
    const obsHtml = visiveis.map((o) => {
      const meta = TECNICO_OBS_META[o.tipo || ""] || TECNICO_OBS_META[""];
      // problema e melhoria são os que viram trabalho pra LP — os únicos que
      // ganham o atalho pro backlog; elogio e nota geral não têm o que virar
      const podeVirar = (o.tipo === "problema" || o.tipo === "melhoria") && !o.ajuste_id;
      return `
      <div class="tecnico-obs-item ${meta.cls}">
        <p>${esc(o.texto)}</p>
        <div class="tecnico-obs-rodape">
          <span class="tecnico-obs-tag ${meta.cls}">${esc(meta.label)}</span>
          <span class="tecnico-obs-meta">${esc(o.autor || "—")} · ${fmtWhen(o.created_at)}</span>
          ${o.chamado ? `<span class="tecnico-obs-chamado" title="Chamado em que aconteceu">#${esc(o.chamado)}</span>` : ""}
          ${o.versao_app ? `<span class="tecnico-obs-versao" title="Versão do app testada">${esc(o.versao_app)}</span>` : ""}
          ${o.ajuste_ref ? `<span class="tecnico-obs-virou" title="Já virou item do backlog">→ ajuste ${esc(o.ajuste_ref)}</span>` : ""}
          ${podeVirar ? `<button type="button" class="tecnico-obs-acao" data-virar="${o.id}">levar pro backlog</button>` : ""}
          <button type="button" class="tecnico-obs-acao del" data-del-obs="${o.id}" title="Remover">remover</button>
        </div>
      </div>`;
    }).join("");
    const verMais = todas.length > 3
      ? `<button type="button" class="tecnico-ver-mais">${expandido ? "ver menos" : `ver todas (${todas.length})`}</button>`
      : "";

    const anotando = tecnicoAnotando.has(t.id);
    const tipoEscolhido = tecnicoAnotando.get(t.id) || "";
    const chips = TECNICO_OBS_TIPOS.map((tp) =>
      `<button type="button" class="tecnico-obs-chip ${tp.cls}${tp.key === tipoEscolhido ? " on" : ""}"
        data-tipo="${tp.key}">${esc(tp.label)}</button>`).join("");

    const acao = tecnicoAcaoPrincipal(t);
    const resumoFeedback = todas.length
      ? `${todas.length} anotaç${todas.length === 1 ? "ão" : "ões"}`
      : "sem feedback ainda";

    return `<article class="ajuste-item tecnico-item ${st.cls}" data-id="${t.id}">
      <header class="tecnico-head">
        <div class="tecnico-head-copy">
          <h3>${esc(t.nome)}</h3>
          <div class="tecnico-sub">
            <span>${t.papel === "lider" ? "Líder de equipe" : "Técnico"}</span>
            ${t.regional ? `<span>${esc(t.regional)}</span>` : ""}
            ${t.lider_nome ? `<span>responde a ${esc(t.lider_nome)}</span>` : ""}
            ${t.responsavel ? `<span class="tecnico-resp">com ${esc(t.responsavel)}</span>` : ""}
            ${t.numero_do_direto ? "" : `<span class="tecnico-tel">${esc(formatTelefone(t.telefone))}</span>`}
          </div>
        </div>
        ${tecnicoEstrelas(t.nota)}
        <button type="button" class="btn-ghost tecnico-acao-btn" data-tipo="${acao.tipo}">${esc(acao.label)}</button>
        <div class="tecnico-menu-wrap">
          <button type="button" class="tecnico-menu-btn" aria-label="Mais ações" title="Mais ações">⋯</button>
          <div class="tecnico-menu" hidden>
            <button type="button" data-acao="convite">Mensagem de convite</button>
            <button type="button" data-acao="followup">Follow-up: instalou e cadastrou?</button>
            <button type="button" data-acao="feedback">Pedir feedback</button>
            <button type="button" data-acao="link">Copiar link do formulário</button>
            <button type="button" data-acao="sem_retorno">Marcar sem retorno</button>
            <button type="button" data-acao="editar">Editar cadastro</button>
          </div>
        </div>
      </header>

      ${tecnicoVinculo(t)}
      ${tecnicoStepper(t)}
      ${tecnicoEtapas(t)}

      <div class="tecnico-obs-bloco">
        <div class="tecnico-obs-head">
          <span class="tecnico-obs-contagem">${resumoFeedback}</span>
          <button type="button" class="tecnico-anotar-btn">${anotando ? "cancelar" : "+ anotar"}</button>
        </div>
        <div class="tecnico-obs-add"${anotando ? "" : " hidden"}>
          <div class="tecnico-obs-chips">${chips}</div>
          <textarea class="tecnico-obs-texto" rows="2" placeholder="o que ele relatou no atendimento…"></textarea>
          <button type="button" class="btn-primary tecnico-obs-add-btn">Registrar</button>
        </div>
        ${obsHtml ? `<div class="tecnico-obs-list">${obsHtml}</div>` : ""}
        ${verMais}
      </div>
    </article>`;
  }

  function renderTecnicoList() {
    const lista = $("#tecnicos-list");
    const todos = tecnicosFiltrados();
    const semNada = !TECNICOS.length;
    $("#tecnicos-empty").hidden = !semNada;
    if (semNada) { lista.innerHTML = ""; return; }
    // desenhar tudo custa caro: uma fase com centenas de técnicos vira milhares de
    // nós no DOM e a aba trava. Mostra um pedaço e cresce sob demanda.
    const itens = todos.slice(0, tecnicosVisiveis);
    const restam = todos.length - itens.length;
    lista.innerHTML = itens.length
      ? itens.map(tecnicoCard).join("")
        + (restam > 0
            ? `<button type="button" class="tecnicos-mais" id="tecnicos-mais">mostrar mais ${Math.min(restam, PAGINA_CARDS)} (de ${restam} restantes)</button>`
            : "")
      : '<div class="ajustes-nofilter">Nenhum técnico com esses filtros.</div>';
    const btnMais = $("#tecnicos-mais");
    if (btnMais) btnMais.addEventListener("click", () => {
      tecnicosVisiveis += PAGINA_CARDS;
      renderTecnicoList();
    });

    $$(".tecnico-item", lista).forEach((card) => {
      const id = Number(card.dataset.id);
      $(".tecnico-head-copy h3", card).addEventListener("click", () => openTecnicoModal(id));
      $$(".tecnico-passo", card).forEach((p) => p.addEventListener("click", () => {
        const t = TECNICOS.find((x) => x.id === id);
        if (t && t.status === p.dataset.status) return;   // clicar no atual não faz nada
        setTecnicoStatus(id, p.dataset.status);
      }));
      $(".tecnico-acao-btn", card).addEventListener("click", (e) =>
        abrirMensagemTecnico(id, e.currentTarget.dataset.tipo));

      // menu de ações — o que não é o passo óbvio agora fica guardado aqui
      const menu = $(".tecnico-menu", card);
      $(".tecnico-menu-btn", card).addEventListener("click", (e) => {
        e.stopPropagation();
        const abrindo = menu.hidden;
        $$(".tecnico-menu", lista).forEach((m) => { m.hidden = true; });
        menu.hidden = !abrindo;
      });
      $$("button", menu).forEach((b) => b.addEventListener("click", () => {
        menu.hidden = true;
        const acao = b.dataset.acao;
        if (acao === "convite" || acao === "feedback" || acao === "followup") abrirMensagemTecnico(id, acao);
        else if (acao === "link") copiarLinkFormulario(id);
        else if (acao === "sem_retorno") setTecnicoStatus(id, "sem_retorno");
        else if (acao === "editar") openTecnicoModal(id);
      }));

      $$("[data-virar]", card).forEach((b) => b.addEventListener("click", () => levarParaBacklog(Number(b.dataset.virar))));
      $(".tecnico-anotar-btn", card).addEventListener("click", () => {
        if (tecnicoAnotando.has(id)) tecnicoAnotando.delete(id);
        else tecnicoAnotando.set(id, "");
        renderTecnicoList();
        const aberto = $(`.tecnico-item[data-id="${id}"] .tecnico-obs-texto`, lista);
        if (aberto) aberto.focus();
      });
      $$(".tecnico-obs-chip", card).forEach((chip) => chip.addEventListener("click", () => {
        const texto = $(".tecnico-obs-texto", card).value;
        tecnicoAnotando.set(id, chip.dataset.tipo);
        renderTecnicoList();
        const campo = $(`.tecnico-item[data-id="${id}"] .tecnico-obs-texto`, lista);
        if (campo) { campo.value = texto; campo.focus(); }
      }));
      $(".tecnico-obs-add-btn", card).addEventListener("click", () => addTecnicoObs(id, card));
      const verMais = $(".tecnico-ver-mais", card);
      if (verMais) verMais.addEventListener("click", () => {
        if (tecnicoExpandido.has(id)) tecnicoExpandido.delete(id);
        else tecnicoExpandido.add(id);
        renderTecnicoList();
      });
      $$("[data-del-obs]", card).forEach((btn) => btn.addEventListener("click", () => delTecnicoObs(Number(btn.dataset.delObs))));
    });
  }

  function atualizaContadorTecnicos() {
    const badge = $("#module-tab-tecnicos-count");
    if (!badge) return;
    const ativos = TECNICOS.filter((t) => t.status !== "concluido" && t.status !== "sem_retorno").length;
    badge.textContent = ativos;
    badge.hidden = !ativos;
  }

  function substituiTecnicoLocal(atualizado) {
    const i = TECNICOS.findIndex((x) => x.id === atualizado.id);
    if (i >= 0) TECNICOS[i] = atualizado;
  }

  async function setTecnicoStatus(id, status) {
    try {
      substituiTecnicoLocal(await api(`/api/tecnicos/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }),
      }));
      renderTecnicos();
      toast("Situação atualizada.");
    } catch (e) { toast("Erro ao atualizar: " + e.message, true); }
  }

  async function abrirMensagemTecnico(id, tipo) {
    const t = TECNICOS.find((x) => x.id === id);
    if (!t) return;
    if (tipo === "feedback" && !t.token) {
      toast("Esse técnico ainda não tem link de formulário — recarregue a página.", true);
      return;
    }
    let msg;
    try {
      msg = await api(`/api/tecnicos/${id}/mensagem?tipo=${encodeURIComponent(tipo || "convite")}`);
    } catch (e) { toast("Não deu pra montar a mensagem: " + e.message, true); return; }
    const TITULOS = { feedback: "Pedir feedback", cobranca: "Cobrar retorno", convite: "Convite pronto", followup: "Follow-up da instalação" };
    const DICAS = {
      followup: "Pergunta se ele conseguiu <b>instalar</b> o Track One e <b>fazer o cadastro</b> (competências e especialidades). Quando ele confirmar, avance o status pra <b>App instalado</b>."
        + (msg.apk_link ? " O link do APK vai junto, caso ele não tenha conseguido instalar." : ""),
      feedback: "O link abre o formulário no celular dele. O que ele responder cai direto aqui no card — nota, o que achou bom, o que precisa melhorar e os problemas.",
      cobranca: "A mensagem muda conforme onde ele parou: quem não instalou é chamado pra instalação (com o link do APK), quem instalou é lembrado de usar no próximo atendimento, e quem já usou recebe o link do formulário.",
      convite: msg.apk_link
        ? "O APK do Track One já vai <b>embutido na mensagem</b> como link de download — o técnico toca no link, baixa e instala. Só o <b>manual</b> continua indo como anexo."
        : "Ainda não tem APK no sistema — suba em <b>Subir APK</b> (no topo da tela) pra ele ir embutido na mensagem. Sem isso, envie o APK como anexo na conversa.",
    };
    $("#tecnico-msg-titulo").textContent = TITULOS[tipo] || TITULOS.convite;
    let dica = DICAS[tipo] || DICAS.convite;
    const comRepasses = t.vinculo === "direto" && (t.repasses || []).length
      && (tipo === "convite" || tipo === "acionamento" || !tipo);
    if (comRepasses) {
      dica += ` <br><br>Ele é <b>direto com ${t.repasses.length} repasse(s)</b> — a mensagem pergunta se pode chamar o pessoal dele. Quando ele mandar os contatos, atualize o telefone de cada repasse no card.`;
    }
    $("#tecnico-msg-dica").innerHTML = dica;
    $("#tecnico-msg-texto").value = msg.mensagem;
    $("#tecnico-msg-abrir").href = msg.wa_link;
    $("#tecnico-msg-modal").hidden = false;
    // primeira vez que o convite é gerado, já sai de "a contatar"
    if (tipo !== "feedback" && t.status === "a_contatar") setTecnicoStatus(id, "convidado");
  }

  async function copiarLinkFormulario(id) {
    const t = TECNICOS.find((x) => x.id === id);
    if (!t || !t.token) { toast("Esse técnico ainda não tem link de formulário.", true); return; }
    try {
      await navigator.clipboard.writeText(linkFormulario(t));
      toast("Link do formulário copiado.");
    } catch (e) { toast("Não deu pra copiar: " + linkFormulario(t), true); }
  }

  $("#tecnico-msg-close").addEventListener("click", () => { $("#tecnico-msg-modal").hidden = true; });
  $("#tecnico-msg-modal").addEventListener("click", (e) => { if (e.target.id === "tecnico-msg-modal") $("#tecnico-msg-modal").hidden = true; });
  $("#tecnico-msg-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("#tecnico-msg-texto").value); toast("Mensagem copiada."); }
    catch (e) { toast("Não deu pra copiar automaticamente — selecione o texto e copie manualmente.", true); }
  });

  async function addTecnicoObs(id, card) {
    const tipo = tecnicoAnotando.get(id) || "";
    const texto = $(".tecnico-obs-texto", card).value.trim();
    if (!texto) { toast("Escreva a observação antes de registrar.", true); return; }
    try {
      substituiTecnicoLocal(await api(`/api/tecnicos/${id}/observacoes`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto, tipo: tipo || null, autor: testerName() || null }),
      }));
      tecnicoAnotando.delete(id);   // registrou, fecha o bloco de anotação
      renderTecnicos();
      toast("Observação registrada.");
    } catch (e) { toast("Erro ao registrar: " + e.message, true); }
  }

  // relato do técnico -> item do backlog da Gestão de Ativos. Abre o modal de
  // ajuste já preenchido com o que ele contou; o item só nasce quando salvar.
  function levarParaBacklog(obsId) {
    let obs = null, dono = null;
    for (const t of TECNICOS) {
      const achada = (t.observacoes || []).find((o) => o.id === obsId);
      if (achada) { obs = achada; dono = t; break; }
    }
    if (!obs) return;
    const quando = obs.created_at ? fmtWhen(obs.created_at) : "durante o teste";
    openAjusteModal(null, {
      observacaoId: obsId,
      // título é um rascunho a partir do relato — a pessoa ajusta antes de salvar
      titulo: obs.texto.length > 70 ? obs.texto.slice(0, 69).trim() + "…" : obs.texto,
      tipo: obs.tipo === "problema" ? "Bug" : "Melhoria",
      area: "Track One (app do técnico)",
      atual: obs.texto,
      observacao: `Relatado por ${dono.nome} no teste do Track One (${quando}).`,
    });
    // sem trocar de aba: o modal abre por cima, e ao salvar o card do técnico já
    // mostra qual ajuste o relato virou — quem quiser ver o item vai na aba depois
  }

  async function delTecnicoObs(obsId) {
    if (!confirm("Remover esta observação?")) return;
    try {
      substituiTecnicoLocal(await api(`/api/tecnicos/observacoes/${obsId}`, { method: "DELETE" }));
      renderTecnicos();
      toast("Observação removida.");
    } catch (e) { toast("Erro ao remover: " + e.message, true); }
  }

  let editingTecnicoId = null;
  const tecnicoModal = $("#tecnico-modal");
  const tecnicoForm = $("#tecnico-form");
  // direto e código do direto só fazem sentido pra repasse
  function mostraCamposDireto() {
    $("#tecnico-direto-campos").hidden = tecnicoForm.vinculo.value !== "repasse";
  }
  tecnicoForm.vinculo.addEventListener("change", mostraCamposDireto);

  function openTecnicoModal(id) {
    editingTecnicoId = id || null;
    tecnicoForm.reset();
    const t = id ? TECNICOS.find((x) => x.id === id) : null;
    $("#tecnico-modal-title").textContent = id ? "Editar técnico" : "Novo técnico";
    $("#tecnico-delete").hidden = !id;
    if (t) {
      tecnicoForm.nome.value = t.nome;
      tecnicoForm.telefone.value = formatTelefone(t.telefone);
      tecnicoForm.papel.value = t.papel;
      tecnicoForm.regional.value = t.regional || "";
      tecnicoForm.lider_nome.value = t.lider_nome || "";
      tecnicoForm.vinculo.value = t.vinculo || "";
      tecnicoForm.responsavel.value = t.responsavel || "";
      tecnicoForm.codigo.value = t.codigo || "";
      tecnicoForm.direto_nome.value = t.direto_nome || "";
      tecnicoForm.direto_codigo.value = t.direto_codigo || "";
    }
    mostraCamposDireto();
    tecnicoModal.hidden = false;
  }
  function closeTecnicoModal() { tecnicoModal.hidden = true; editingTecnicoId = null; }

  $("#apk-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".apk")) { toast("Escolha o arquivo .apk do Track One.", true); return; }
    try {
      const fd = new FormData();
      fd.append("file", file, file.name);
      if (testerName()) fd.append("autor", testerName());
      toast(`Enviando ${file.name} (${formatBytes(file.size)})…`);
      APK_INFO = await api("/api/tecnicos/apk", { method: "POST", body: fd });
      renderApkInfo();
      toast("APK no ar — os convites já saem com o link de download.");
    } catch (err) { toast("Erro ao subir o APK: " + err.message, true); }
  });

  async function importarPlanilha(file, faseId) {
    try {
      const fd = new FormData();
      fd.append("file", file, file.name);
      if (testerName()) fd.append("autor", testerName());
      if (faseId) fd.append("fase_id", faseId);
      // importar normal: quem ficar sem fase já cai na fase da UF dele
      else fd.append("distribuir", "true");
      toast("Importando planilha…");
      const res = await api("/api/tecnicos/importar", { method: "POST", body: fd });
      if (res.distribuicao) await loadFases();
      await loadTecnicos();
      mostrarResultadoImportacao(res, file.name);
    } catch (err) { toast("Erro ao importar planilha: " + err.message, true); }
  }

  // importar normal: entra na base; se a planilha tiver coluna "fase", cada
  // linha já cai na fase com aquele nome
  $("#tecnico-import-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) importarPlanilha(file, null);
  });

  // importar na fase: a planilha inteira vai pra fase aberta — é a fase montada
  // de uma vez, sem escolher um por um na base completa
  $("#tecnico-import-fase-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    const fase = FASES.find((f) => f.id === FASE_ATUAL);
    if (!file || !fase) return;
    if (!confirm(`Colocar todo mundo de "${file.name}" na "${fase.nome}"? Quem estiver em outra fase é movido pra cá, com o progresso resetado.`)) return;
    importarPlanilha(file, fase.id);
  });

  // Numa base de milhares, "importou 4 mil de 6 mil" só ajuda se disser QUAIS
  // ficaram de fora e por quê — daí o resumo por motivo e o relatório baixável,
  // em vez do toast com três linhas que cabia antes.
  let ultimaImportacao = null;

  function mostrarResultadoImportacao(res, nomeArquivo) {
    ultimaImportacao = { res, arquivo: nomeArquivo };
    const entraram = (res.criados || 0) + (res.atualizados || 0);
    $("#import-stats").innerHTML = `
      <div class="stat"><span class="stat-n">${res.linhas_planilha || 0}</span><span class="stat-l">Linhas na planilha</span></div>
      <div class="stat ok"><span class="stat-n">${res.criados || 0}</span><span class="stat-l">Cadastrados</span></div>
      <div class="stat"><span class="stat-n">${res.atualizados || 0}</span><span class="stat-l">Atualizados</span></div>
      <div class="stat ${res.rejeitados ? "bad" : ""}"><span class="stat-n">${res.rejeitados || 0}</span><span class="stat-l">Ficaram de fora</span></div>`;

    const vinc = res.vinculos;
    if (vinc) {
      $("#import-stats").innerHTML += `
      <div class="stat"><span class="stat-n">${vinc.direto}</span><span class="stat-l">Direto</span></div>
      <div class="stat"><span class="stat-n">${vinc.repasse}</span><span class="stat-l">Repasse</span></div>
      <div class="stat"><span class="stat-n">${vinc.clt}</span><span class="stat-l">CLT</span></div>
      <div class="stat ${vinc.repasse_sem_direto ? "warn" : ""}"><span class="stat-n">${vinc.repasse_sem_direto}</span><span class="stat-l">Repasse sem direto achado</span></div>
      <div class="stat ${vinc.sem_codigo ? "warn" : ""}"><span class="stat-n">${vinc.sem_codigo}</span><span class="stat-l">Sem código</span></div>
      ${vinc.sem_tipo ? `<div class="stat warn"><span class="stat-n">${vinc.sem_tipo}</span><span class="stat-l">Sem tipo</span></div>` : ""}`;
    }

    const fases = res.fases || [];
    if (fases.length) {
      $("#import-stats").innerHTML += fases.map((f) =>
        `<div class="stat ok"><span class="stat-n">${f.tecnicos}</span><span class="stat-l">Em ${esc(f.nome)}</span></div>`).join("");
    }

    if (res.religacao && res.religacao.religados) {
      $("#import-stats").innerHTML += `<div class="stat ok"><span class="stat-n">${res.religacao.religados}</span><span class="stat-l">Repasses ligados ao direto</span></div>`;
    }
    const dist = res.distribuicao;
    if (dist) $("#import-stats").innerHTML += distribuicaoStats(dist);

    const motivos = Object.entries(res.resumo || {}).sort((a, b) => b[1] - a[1]);
    $("#import-rejeitados-box").hidden = !motivos.length;
    const avisos = {};
    (res.avisos || []).forEach((a) => {
      const chave = a.motivo.startsWith("direto ") ? "direto não encontrado na planilha nem na base" : a.motivo;
      avisos[chave] = (avisos[chave] || 0) + 1;
    });
    const listaAvisos = Object.entries(avisos).sort((a, b) => b[1] - a[1]);
    $("#import-avisos-box").hidden = !listaAvisos.length;
    $("#import-avisos").innerHTML = listaAvisos.map(([motivo, n]) =>
      `<div class="import-motivo"><span class="import-motivo-n">${n}</span><span>${esc(motivo)}</span></div>`).join("");
    $("#import-baixar").hidden = !motivos.length && !listaAvisos.length;
    $("#import-motivos").innerHTML = motivos.map(([motivo, n]) =>
      `<div class="import-motivo"><span class="import-motivo-n">${n}</span><span>${esc(motivo)}</span></div>`).join("");

    $("#tecnico-import-modal").hidden = false;
    const criadas = (res.fases_criadas || []).length
      ? ` Fase(s) criada(s) pela planilha: ${res.fases_criadas.join(", ")}.` : "";
    toast(entraram
      ? `${entraram} técnico(s) na base (${res.criados || 0} novo(s), ${res.atualizados || 0} atualizado(s)).${criadas}`
      : "Nenhum técnico entrou — veja o motivo no resultado.", !entraram);
  }

  // quantos caíram em cada fase pela UF, e o que ficou sem fase e por quê
  function distribuicaoStats(dist) {
    const semFase = Object.entries(dist.ufs_sem_fase || {});
    return (dist.fases || []).map((f) =>
      `<div class="stat ok"><span class="stat-n">${f.tecnicos}</span><span class="stat-l">${esc(f.nome)} (${esc(f.ufs.join(", "))})</span></div>`).join("")
      + (semFase.length ? `<div class="stat warn"><span class="stat-n">${semFase.reduce((n, [, q]) => n + q, 0)}</span><span class="stat-l">Sem fase pra UF: ${esc(semFase.map(([uf, q]) => `${uf} (${q})`).join(", "))}</span></div>` : "")
      + (dist.sem_uf ? `<div class="stat warn"><span class="stat-n">${dist.sem_uf}</span><span class="stat-l">Sem UF reconhecida</span></div>` : "")
      + ((dist.ufs_em_mais_de_uma_fase || []).length ? `<div class="stat warn"><span class="stat-n">${dist.ufs_em_mais_de_uma_fase.length}</span><span class="stat-l">UF em mais de uma fase (foi pra primeira): ${esc(dist.ufs_em_mais_de_uma_fase.map((r) => r.uf).join(", "))}</span></div>` : "");
  }

  $("#btn-distribuir").addEventListener("click", async () => {
    const comUf = FASES.filter((f) => (f.ufs || []).length && (f.status === "planejada" || f.status === "em_andamento"));
    if (!comUf.length) {
      toast("Nenhuma fase com UF marcada — edite as fases e marque os estados de cada uma.", true);
      return;
    }
    const plano = comUf.map((f) => `• ${f.nome}: ${f.ufs.join(", ")}`).join("\n");
    if (!confirm(`Colocar quem está sem fase na fase da UF dele?\n\n${plano}\n\nQuem já está em alguma fase não é mexido.`)) return;
    try {
      const dist = await api("/api/piloto/fases/distribuir", { method: "POST" });
      await loadFases();
      await loadTecnicos();
      const semFase = Object.values(dist.ufs_sem_fase || {}).reduce((n, q) => n + q, 0);
      toast(`${dist.distribuidos} técnico(s) distribuído(s) pelas fases.`
        + (semFase ? ` ${semFase} ficaram sem fase (UF sem fase: ${Object.keys(dist.ufs_sem_fase).join(", ")}).` : "")
        + (dist.sem_uf ? ` ${dist.sem_uf} sem UF reconhecida.` : ""));
    } catch (err) { toast("Erro ao distribuir: " + err.message, true); }
  });

  // divide a fase aberta entre as pessoas do time, por UF
  $("#btn-dividir").addEventListener("click", async () => {
    const fase = FASES.find((f) => f.id === FASE_ATUAL);
    if (!fase) { toast("Abra a fase que vai ser dividida.", true); return; }
    let padrao = "Luis, Rafael, Renato";
    try { padrao = localStorage.getItem(PESSOAS_KEY) || padrao; } catch (e) { /* sem storage */ }
    const resp = prompt(`Dividir os ${fase.total_tecnicos} técnicos da "${fase.nome}" por UF entre (separe por vírgula):`, padrao);
    if (resp === null) return;
    const pessoas = resp.split(",").map((p) => p.trim()).filter(Boolean);
    if (!pessoas.length) return;
    try { localStorage.setItem(PESSOAS_KEY, pessoas.join(", ")); } catch (e) { /* sem storage */ }
    const jaTem = TECNICOS.some((t) => t.responsavel);
    // padrão: quem já tem dono fica com ele (a pessoa pode já ter mandado mensagem)
    const refazer = jaTem && confirm("Já tem técnico com responsável nessa fase.\n\nOK = refazer a divisão do zero (todo mundo é redistribuído)\nCancelar = manter quem já tem dono e dividir só os sem responsável");
    try {
      const res = await api(`/api/piloto/fases/${fase.id}/dividir`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pessoas, manter_atribuidos: !refazer }),
      });
      tecnicoFiltros.responsavel = null;   // volta pro "Meus" de quem está na tela
      await loadTecnicos();
      toast("Fase dividida: " + res.pessoas.map((p) => `${p.pessoa} ${p.tecnicos}`).join(" · "));
    } catch (err) { toast("Erro ao dividir: " + err.message, true); }
  });

  // modo fila: abre o convite do próximo que ainda não foi contatado, dentro do
  // filtro atual (normalmente "Meus") — abrir já marca como convidado, então o
  // clique seguinte pega o próximo
  $("#btn-proximo").addEventListener("click", () => {
    const proximo = tecnicosFiltrados().find((t) => t.status === "a_contatar");
    if (!proximo) { toast("Ninguém a contatar nessa fila."); return; }
    abrirMensagemTecnico(proximo.id, "convite");
  });

  function baixarRelatorioImportacao() {
    if (!ultimaImportacao) return;
    const corpo = [
      ...(ultimaImportacao.res.erros || []).map((e) => [e.linha, e.nome || "", e.telefone || "", "não entrou", e.motivo]),
      ...(ultimaImportacao.res.avisos || []).map((e) => [e.linha, e.nome || "", e.telefone || "", "entrou com aviso", e.motivo]),
    ].sort((a, b) => a[0] - b[0]);
    const linhas = [["linha", "nome", "telefone", "situação", "motivo"], ...corpo];
    // ; como separador e BOM: é assim que o Excel em pt-BR abre o CSV já em colunas
    const csv = "﻿" + linhas.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "tecnicos-importacao.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---- zerar a base (pra reimportar do zero quando a planilha estava errada) ----
  const limparModal = $("#tecnico-limpar-modal");
  const limparInput = $("#limpar-input");
  const limparBtn = $("#limpar-confirmar");

  // escopo do que vai ser apagado: só a fase aberta (a base de teste em uso)
  // ou a base inteira. Dentro de uma fase, o padrão é a fase — apagar o resto
  // tem que ser escolha explícita
  let limparTotalBase = 0;
  let limparTotalFase = 0;

  function escopoLimpar() {
    const marcado = document.querySelector('input[name="limpar-escopo"]:checked');
    return marcado ? marcado.value : "base";
  }

  function atualizarAvisoLimpar() {
    const fase = FASES.find((f) => f.id === FASE_ATUAL);
    const soFase = escopoLimpar() === "fase" && fase;
    const total = soFase ? limparTotalFase : limparTotalBase;
    // anotação e formulário só dá pra contar quando a fase inteira está carregada
    // na tela (a lista vem limitada, e a base completa chega sem o feedback)
    const contaFeedback = soFase && TECNICOS.length === limparTotalFase;
    const anotacoes = contaFeedback ? TECNICOS.reduce((n, t) => n + (t.observacoes || []).length, 0) : null;
    const responderam = contaFeedback ? TECNICOS.filter((t) => t.respondido_em).length : null;
    // o alerta muda de tom quando há feedback de verdade em jogo: apagar cadastro
    // recém-importado é diferente de apagar o retorno que técnico já mandou
    $("#limpar-aviso").innerHTML = `
      <div class="limpar-numeros">
        <span><b>${total}</b> técnico(s)</span>
        ${contaFeedback ? `<span><b>${anotacoes}</b> anotaç(ões)</span>
        <span><b>${responderam}</b> que já respondeu(ram) o formulário</span>` : ""}
      </div>
      ${responderam ? `<p class="limpar-alerta">Atenção: ${responderam} técnico(s) já mandaram feedback pelo formulário. Esse retorno some junto.</p>` : ""}`;
    $("#limpar-explica").innerHTML = soFase
      ? `Isso apaga <b>só os técnicos da ${esc(fase.nome)}</b> e o feedback deles. A fase e o resto da base continuam. <b>Não tem como desfazer.</b>`
      : `Isso apaga <b>todos os técnicos de todas as fases e todo o feedback registrado</b>, deixando a base vazia pra você importar a planilha de novo. <b>Não tem como desfazer.</b>`;
    limparBtn.textContent = soFase ? "Apagar a fase" : "Apagar tudo";
    limparBtn.dataset.vazio = total ? "" : "1";
    limparBtn.disabled = !total || limparInput.value.trim().toUpperCase() !== "APAGAR";
  }

  async function abrirLimparModal() {
    const fase = FASES.find((f) => f.id === FASE_ATUAL);
    try {
      limparTotalBase = (await api("/api/tecnicos/base?limite=1")).total;
      limparTotalFase = fase ? (await api(`/api/tecnicos/base?limite=1&fase_id=${fase.id}`)).total : 0;
    } catch (e) { toast("Erro ao contar a base: " + e.message, true); return; }
    if (!limparTotalBase) { toast("A base já está vazia."); return; }
    $("#limpar-escopo").hidden = !fase;
    if (fase) $("#limpar-escopo-fase").textContent = `Só a ${fase.nome} (${limparTotalFase} técnico(s))`;
    document.querySelector(`input[name="limpar-escopo"][value="${fase ? "fase" : "base"}"]`).checked = true;
    limparInput.value = "";
    atualizarAvisoLimpar();
    limparModal.hidden = false;
    limparInput.focus();
  }

  document.querySelectorAll('input[name="limpar-escopo"]').forEach((r) =>
    r.addEventListener("change", atualizarAvisoLimpar));

  function fecharLimparModal() { limparModal.hidden = true; }

  limparInput.addEventListener("input", () => {
    limparBtn.disabled = limparBtn.dataset.vazio === "1" || limparInput.value.trim().toUpperCase() !== "APAGAR";
  });
  limparInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !limparBtn.disabled) limparBtn.click();
  });

  limparBtn.addEventListener("click", async () => {
    limparBtn.disabled = true;
    try {
      const res = await api("/api/tecnicos/limpar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmar: limparInput.value.trim().toUpperCase(),
          fase_id: escopoLimpar() === "fase" ? FASE_ATUAL : null,
        }),
      });
      fecharLimparModal();
      await loadTecnicos();
      toast(res.fase
        ? `${res.fase.nome} zerada — ${res.tecnicos_apagados} técnico(s) apagado(s).`
        : `Base zerada — ${res.tecnicos_apagados} técnico(s) apagado(s).`);
    } catch (e) {
      toast("Erro ao limpar: " + e.message, true);
      limparBtn.disabled = false;
    }
  });

  $("#btn-limpar-base").addEventListener("click", abrirLimparModal);
  $("#limpar-cancel").addEventListener("click", fecharLimparModal);
  $("#limpar-close").addEventListener("click", fecharLimparModal);
  limparModal.addEventListener("click", (e) => { if (e.target.id === "tecnico-limpar-modal") fecharLimparModal(); });

  $("#import-baixar").addEventListener("click", baixarRelatorioImportacao);
  $("#import-ok").addEventListener("click", () => { $("#tecnico-import-modal").hidden = true; });
  $("#tecnico-import-close").addEventListener("click", () => { $("#tecnico-import-modal").hidden = true; });
  $("#tecnico-import-modal").addEventListener("click", (e) => {
    if (e.target.id === "tecnico-import-modal") $("#tecnico-import-modal").hidden = true;
  });

  // clique fora fecha qualquer menu de ações aberto
  document.addEventListener("click", () => {
    $$(".tecnico-menu").forEach((m) => { m.hidden = true; });
  });

  $("#btn-add-tecnico").addEventListener("click", () => openTecnicoModal(null));
  $("#btn-add-tecnico-vazio").addEventListener("click", () => openTecnicoModal(null));
  $("#tecnico-cancel").addEventListener("click", closeTecnicoModal);
  $("#tecnico-modal-close").addEventListener("click", closeTecnicoModal);
  tecnicoModal.addEventListener("click", (e) => { if (e.target.id === "tecnico-modal") closeTecnicoModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!tecnicoModal.hidden) closeTecnicoModal();
    if (!$("#tecnico-msg-modal").hidden) $("#tecnico-msg-modal").hidden = true;
  });

  tecnicoForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(tecnicoForm);
    const nome = (fd.get("nome") || "").trim();
    const telefone = (fd.get("telefone") || "").trim();
    if (!nome || !telefone) return;
    const vinculo = fd.get("vinculo") || null;
    const payload = {
      nome, telefone,
      papel: fd.get("papel"),
      regional: fd.get("regional") || null,
      lider_nome: fd.get("lider_nome") || null,
      vinculo,
      codigo: (fd.get("codigo") || "").trim() || null,
      responsavel: (fd.get("responsavel") || "").trim() || null,
      // só repasse tem direto
      direto_nome: vinculo === "repasse" ? (fd.get("direto_nome") || "").trim() || null : null,
      direto_codigo: vinculo === "repasse" ? (fd.get("direto_codigo") || "").trim() || null : null,
    };
    try {
      if (editingTecnicoId) {
        substituiTecnicoLocal(await api(`/api/tecnicos/${editingTecnicoId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
        }));
      } else {
        TECNICOS.push(await api("/api/tecnicos", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, autor: testerName() || null }),
        }));
      }
      closeTecnicoModal();
      renderTecnicos();
      toast("Técnico salvo.");
    } catch (err) { toast("Erro ao salvar: " + err.message, true); }
  });

  $("#tecnico-delete").addEventListener("click", async () => {
    if (!editingTecnicoId) return;
    if (!confirm("Excluir este técnico?")) return;
    try {
      await api(`/api/tecnicos/${editingTecnicoId}`, { method: "DELETE" });
      TECNICOS = TECNICOS.filter((t) => t.id !== editingTecnicoId);
      closeTecnicoModal();
      renderTecnicos();
      toast("Técnico excluído.");
    } catch (e) { toast("Erro ao excluir: " + e.message, true); }
  });

  $$("#tecnicos-chips-vinculo .chip").forEach((c) => c.addEventListener("click", () => {
    tecnicoFiltros.vinculo = c.dataset.vinculo;
    $$("#tecnicos-chips-vinculo .chip").forEach((o) => o.classList.toggle("active", o === c));
    renderTecnicoList();
  }));

  $$("#tecnicos-chips-papel .chip").forEach((c) => c.addEventListener("click", () => {
    tecnicoFiltros.papel = c.dataset.papel;
    $$("#tecnicos-chips-papel .chip").forEach((o) => o.classList.toggle("active", o === c));
    renderTecnicoList();
  }));

  let tecnicoBuscaTimer = null;
  $("#tecnicos-busca").addEventListener("input", (e) => {
    clearTimeout(tecnicoBuscaTimer);
    tecnicoBuscaTimer = setTimeout(() => {
      tecnicoFiltros.busca = e.target.value.trim();
      renderTecnicoList();
    }, 200);
  });

  // na entrada: aplica o chip e decide o que mostrar pra quem chegou agora.
  // Sem time escolhido e sem nunca ter visto o guia = primeiro acesso: abre o
  // passo a passo (que termina na identificação). Quem já conhece cai direto na
  // escolha do time, como antes.
  applyPerfilChip();
  applyModuleVisibility();
  if (!PERFIL && !localStorage.getItem(GUIA_KEY)) openGuia(0);
  else if (!PERFIL) openPerfilGate(false);

  // ---------------- tester name ----------------
  const testerInput = $("#input-tester");
  testerInput.value = localStorage.getItem(TESTER_KEY) || "";
  testerInput.addEventListener("change", () => localStorage.setItem(TESTER_KEY, testerInput.value.trim()));

  // ---------------- resolvidos pra comunicar à operação ----------------
  // Teste que virou de Reprovado para Aprovado deixa um lembrete (criado pelo
  // servidor) com a mensagem já rascunhada. Fica aqui até alguém marcar que avisou.
  let RESOLVIDOS = [];
  const resolvidosModal = $("#resolvidos-modal");

  async function loadResolvidos() {
    try { RESOLVIDOS = await api("/api/resolvidos"); } catch (e) { RESOLVIDOS = []; }
    updateResolvidosCount();
    if (!resolvidosModal.hidden) renderResolvidos();
  }

  function updateResolvidosCount() {
    const n = RESOLVIDOS.filter((r) => !r.comunicado).length;
    ["#resolvidos-count", "#resolvidos-count-ativos"].forEach((sel) => {
      const el = $(sel);
      if (el) { el.textContent = n > 99 ? "99+" : n; el.hidden = n === 0; }
    });
  }

  function renderResolvidos() {
    const el = $("#resolvidos-list");
    if (!RESOLVIDOS.length) {
      el.innerHTML = '<div class="notes-empty">Nada por aqui ainda. Quando um teste reprovado passar para aprovado, ele aparece nesta lista com a mensagem pronta.</div>';
      return;
    }
    const card = (r) => `<div class="resolvido-item ${r.comunicado ? "feito" : ""}" data-id="${r.id}">
        <div class="resolvido-head">
          <span class="resolvido-titulo">${esc(r.titulo)}</span>
          ${r.comunicado ? '<span class="resolvido-ok">avisada</span>' : ""}
        </div>
        <div class="resolvido-meta">${esc(r.nivel_label)}${r.resolvido_por ? " · " + esc(r.resolvido_por) : ""} · ${fmtWhen(r.created_at)}${r.comunicado ? ` · avisada${r.comunicado_por ? " por " + esc(r.comunicado_por) : ""} ${fmtWhen(r.comunicado_em)}` : ""}</div>
        <pre class="resolvido-msg">${esc(r.mensagem)}</pre>
        <div class="resolvido-acoes">
          <button type="button" class="tiflux-btn primary" data-copiar>Copiar mensagem</button>
          ${r.comunicado
            ? '<button type="button" class="tiflux-btn" data-desfazer>Desfazer</button>'
            : '<button type="button" class="tiflux-btn" data-avisei>Já avisei a operação</button>'}
          <button type="button" class="tiflux-btn" data-ir>Ver ${r.origem === "ajuste" ? "o ajuste" : r.origem === "situacao" ? "a situação" : "o teste"} →</button>
        </div>
      </div>`;
    const abertos = RESOLVIDOS.filter((r) => !r.comunicado);
    const feitos = RESOLVIDOS.filter((r) => r.comunicado);
    el.innerHTML = (abertos.length ? abertos.map(card).join("")
        : '<div class="notes-empty">Tudo avisado. 👏</div>')
      + (feitos.length ? `<div class="act-divider">já avisadas</div>${feitos.map(card).join("")}` : "");
  }

  async function marcarResolvido(id, comunicado) {
    try {
      await api(`/api/resolvidos/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comunicado, comunicado_por: testerName() || null }),
      });
      await loadResolvidos();
      toast(comunicado ? "Anotado: operação avisada." : "Voltou pra lista.");
    } catch (e) { toast("Não foi possível atualizar: " + e.message, true); }
  }

  $("#resolvidos-list").addEventListener("click", (ev) => {
    const card = ev.target.closest(".resolvido-item");
    const btn = ev.target.closest("button");
    if (!card || !btn) return;
    const item = RESOLVIDOS.find((r) => String(r.id) === card.dataset.id);
    if (!item) return;
    if (btn.hasAttribute("data-copiar")) copiarTexto(item.mensagem, "Mensagem copiada.");
    else if (btn.hasAttribute("data-avisei")) marcarResolvido(item.id, true);
    else if (btn.hasAttribute("data-desfazer")) marcarResolvido(item.id, false);
    else if (btn.hasAttribute("data-ir")) { closeResolvidosModal(); goToCase(item.codigo); }
  });

  // Resgate: o que virou aprovado ANTES do lembrete existir, reconstruído pela
  // trilha de Novidades. Primeiro só simula (o servidor não grava nada); criar
  // os lembretes é um segundo clique, depois de ver a lista.
  let RESGATE_DESDE = "";

  function renderResgate(r) {
    const el = $("#resgate-resultado");
    if (!r.total) {
      el.innerHTML = '<div class="notes-empty">Não achei nenhum reprovado que virou aprovado nesse período.</div>';
      return;
    }
    const linha = (i) => `<div class="resgate-linha ${i.novo ? "" : "ja"}">
        <b>${esc(i.titulo)}</b> · ${i.nivel === "operacao" ? "operação" : "técnica"}${i.resolvido_por ? " · " + esc(i.resolvido_por) : ""} · ${fmtWhen(i.quando)}${i.novo ? "" : " · já está na lista"}
      </div>`;
    el.innerHTML = `<div class="resgate-resumo">Achei <b>${r.total}</b>: <b>${r.novos}</b> ${r.novos === 1 ? "novo" : "novos"}`
      + `${r.ja_existentes ? `, ${r.ja_existentes} já ${r.ja_existentes === 1 ? "está" : "estão"} na lista` : ""}`
      + `${r.ignorados ? ` (${r.ignorados} ignorado${r.ignorados === 1 ? "" : "s"}: teste excluído ou renomeado)` : ""}.</div>`
      + `<div class="resgate-lista">${r.itens.map(linha).join("")}</div>`
      + (r.novos ? `<button type="button" class="tiflux-btn primary" id="resgate-criar">Criar ${r.novos} ${r.novos === 1 ? "lembrete" : "lembretes"}</button>` : "");
    const criar = $("#resgate-criar");
    if (criar) criar.addEventListener("click", () => resgatar(true));
  }

  async function resgatar(aplicar) {
    const btn = aplicar ? $("#resgate-criar") : $("#resgate-buscar");
    if (!aplicar) RESGATE_DESDE = $("#resgate-desde").value;
    btn.disabled = true;
    try {
      const qs = new URLSearchParams({ aplicar: aplicar ? "true" : "false" });
      if (RESGATE_DESDE) qs.set("desde", RESGATE_DESDE);   // o mesmo filtro da simulação que o usuário viu
      const r = await api(`/api/resolvidos/resgatar?${qs}`, { method: "POST" });
      if (aplicar) {
        toast(`${r.novos} ${r.novos === 1 ? "lembrete criado" : "lembretes criados"}.`);
        $("#resgate-resultado").innerHTML = "";
        $("#resgate-painel").hidden = true;
        await loadResolvidos();
      } else {
        renderResgate(r);
      }
    } catch (e) { toast("Não foi possível puxar o histórico: " + e.message, true); }
    btn.disabled = false;
  }

  $("#resgate-abrir").addEventListener("click", () => { $("#resgate-painel").hidden = !$("#resgate-painel").hidden; });
  $("#resgate-buscar").addEventListener("click", () => resgatar(false));

  function openResolvidosModal() { renderResolvidos(); resolvidosModal.hidden = false; }
  function closeResolvidosModal() { resolvidosModal.hidden = true; }
  ["#btn-resolvidos", "#btn-resolvidos-ativos"].forEach((sel) => {
    $(sel).addEventListener("click", async () => { await loadResolvidos(); openResolvidosModal(); });
  });
  $("#resolvidos-close").addEventListener("click", closeResolvidosModal);
  resolvidosModal.addEventListener("click", (e) => { if (e.target.id === "resolvidos-modal") closeResolvidosModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !resolvidosModal.hidden) closeResolvidosModal(); });

  // ---------------- boot ----------------
  loadResolvidos();
  loadActivities();
  loadCases().catch((e) => {
    $("#cases-loading").textContent = "Erro ao carregar casos: " + e.message;
  });
  loadNotes();
  loadSituacoes();
  loadModulos().then(loadAjustes);
  loadTecnicos();
  loadApkInfo();
})();
