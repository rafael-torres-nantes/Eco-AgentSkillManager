"""Gera os diagramas do README a partir do código: python docs/images/gerar_diagramas.py

Depende da skill `diagram-forge` em ~/.claude/skills e do Pillow. Modelos e views são lidos do código-fonte.
"""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path.home() / ".claude" / "skills" / "diagram-forge" / "scripts"))

from topologia import TopologyCanvas  # noqa: E402 — depende do sys.path acima

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]

manifesto = json.loads((RAIZ / "package.json").read_text(encoding="utf-8"))
views = manifesto["contributes"]["views"]["agentSkillManager"]
modelos = re.findall(
    r"provedor: '(\w+)', rotulo: '([^']+)'", (RAIZ / "src/hub/roteador.ts").read_text(encoding="utf-8")
)
assert views and modelos, "não achei as views ou os modelos no código"


def nomes(provedor: str) -> str:
    """Lista curta dos modelos de um provedor, na ordem do código."""
    achados = [rotulo for dono, rotulo in modelos if dono == provedor]
    assert achados, f"provedor sem modelo: {provedor}"
    return re.sub(r"(Claude|Gemini 4) ", "", ", ".join(achados))


def arquitetura() -> None:
    """Barra lateral e painel: de onde cada um lê e com quem fala."""
    tela = TopologyCanvas(
        "Como a extensão se liga ao ecossistema de IA",
        selo="Arquitetura do Agent Skill Manager",
        subtitulo="A barra lateral lê o disco; o painel conversa com os CLIs que já estão instalados.",
        colunas=4,
        linhas=3,
    )
    tela.no("disco", 0, 0, "cinza", "Fonte de dados", "~/.claude e ~/.gemini", "Skills, agentes, plugins, MCPs", "disco local", "Markdown e JSON")
    tela.no("servicos", 1, 0, "roxo", "Serviços", "src/services", "Localiza, lê e interpreta", "ConfigService", "SkillParser")
    tela.no("arvores", 2, 0, "azul", "Barra lateral", f"{len(views)} tree views", "Skills, MCPs, agentes e mais", "src/providers", "TreeDataProvider")
    tela.no("vscode", 3, 0, "azul", "Editor", "VS Code", "Activity Bar e barra de status", "extension.ts", "API do VS Code")
    tela.no("claude", 0, 1, "verde", "CLI da Anthropic", "claude", nomes("claude"), "claude -p", "stream-json")
    tela.no("agy", 0, 2, "verde", "CLI do Antigravity", "agy", nomes("antigravity"), "agy", "stream-json")
    tela.no("processos", 1, 1, "vermelho", "Execução", "processos.ts", "Abre, lê e encerra o CLI", "src/hub", "child_process")
    tela.no("codex", 1, 2, "verde", "CLI da OpenAI", "codex", nomes("codex"), "codex exec", "JSON")
    tela.no("painel", 2, 1, "vermelho", "Núcleo do painel", "HubPanel.ts", "Conversa, cota e permissão", "src/hub", "TypeScript")
    tela.no("roteador", 2, 2, "vermelho", "Modo Auto", "roteador.ts", "Escolhe o modelo pelo pedido", "src/hub", "sem rede")
    tela.no("tela", 3, 1, "azul", "Interface", "Painel de Agentes", "Missão e Chat", "media/hub.*", "Webview com CSP")
    tela.no("conversas", 3, 2, "cinza", "Histórico", "conversas.ts", "Uma conversa por arquivo", "por projeto", "JSON")

    tela.aresta("disco", "servicos", "arquivos")
    tela.aresta("servicos", "arvores", "itens")
    tela.aresta("arvores", "vscode", "árvore e contagens")
    tela.aresta("vscode", "tela", "Ctrl+Alt+D")
    tela.aresta("tela", "painel", "postMessage")
    tela.aresta("painel", "roteador", "pedido")
    tela.aresta("painel", "conversas", "salva")
    tela.aresta("painel", "processos", "comando")
    tela.aresta("processos", "claude", "por conta")
    tela.aresta("processos", "agy", "Gemini")
    tela.aresta("processos", "codex", "GPT")

    tela.legenda("azul", "Tela do VS Code")
    tela.legenda("roxo", "Leitura do disco")
    tela.legenda("vermelho", "Lógica do painel")
    tela.legenda("verde", "CLI externo")
    tela.legenda("cinza", "Dado gravado")
    tela.salvar(AQUI / "arquitetura.png")


def fluxo_do_chat() -> None:
    """Um pedido do envio à resposta, com o desvio da cota esgotada."""
    tela = TopologyCanvas(
        "O caminho de um pedido no chat",
        selo="Fluxo do modo Auto",
        subtitulo="O painel nunca troca de conta sozinho: sem cota, ele para e pergunta.",
        colunas=4,
        linhas=2,
    )
    tela.no("pedido", 0, 0, "azul", "Passo 1", "Você escreve", "Editar arquivos vem desligado", "Enter", "Chat")
    tela.no("roteador", 1, 0, "vermelho", "Passo 2", "Escolha do modelo", "Palavras do pedido decidem", "roteador.ts", "motivo na tela")
    tela.no("cota", 2, 0, "vermelho", "Passo 3", "Conferência da cota", "Só a conta Claude, no Auto", "HubPanel.ts", "última leitura")
    tela.no("cli", 3, 0, "verde", "Passo 4", "CLI responde", "Texto chega aos poucos", "claude, agy, codex", "stream")
    tela.no("historico", 0, 1, "cinza", "Continuidade", "Histórico da conversa", "Vai junto na troca de conta", "conversas.ts", "JSON")
    tela.no("opcoes", 2, 1, "ambar", "Sem cota", "Botões de continuação", "Outra conta, Gemini ou Codex", "sua escolha", "nada automático")
    tela.no("resposta", 3, 1, "azul", "Passo 5", "Resposta no chat", "Com o modelo e o motivo", "Parar", "interrompe")

    tela.aresta("pedido", "roteador", "pedido")
    tela.aresta("roteador", "cota", "modelo escolhido")
    tela.aresta("cota", "cli", "tem cota")
    tela.aresta("cota", "opcoes", "conta em 0%")
    tela.aresta("cli", "opcoes", "limite na execução")
    tela.aresta("cli", "resposta", "texto")
    tela.aresta("opcoes", "historico", "você escolhe")

    tela.legenda("azul", "O que você vê")
    tela.legenda("vermelho", "Decisão do painel")
    tela.legenda("verde", "CLI externo")
    tela.legenda("ambar", "Espera sua escolha")
    tela.legenda("cinza", "Dado gravado")
    tela.salvar(AQUI / "fluxo-chat.png")


arquitetura()
fluxo_do_chat()
