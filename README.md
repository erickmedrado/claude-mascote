# Claude Mascote

Um mascote do Claude que fica flutuando na tela do Windows (e também no Mac/Linux). Você arrasta para onde quiser e ele:

- **Fica vivo mesmo parado:** respira, pisca (às vezes duas vezes), olha em volta, segue o cursor com os olhos quando você passa por perto, balança as pernas, se espreguiça e dá pulinhos. Depois de 5 minutos sem nada acontecendo, ele dorme (`z z z`).
- **Corre para onde você arrasta:** puxe para a direita e ele trota para a direita, puxe para a esquerda e ele trota para a esquerda. Se você o segura parado ou arrasta para cima/baixo, ele fica com as perninhas penduradas.
- **Mostra o que o Claude Code está fazendo**, usando os *hooks* do Claude Code (sem API e sem custo):

| Situação | O que o mascote faz |
|---|---|
| Claude trabalhando | marcha no lugar, olhos "lendo" e três quadradinhos pulando ao lado da cabeça |
| Claude pede autorização / faz uma pergunta | pula sem parar, olhos arregalados e balão laranja **"Projeto: preciso da sua autorização"** (fica até você resolver ou clicar nele) |
| Claude terminou | comemora com olhos felizes `^ ^` e balão **"Projeto: terminei!"** |
| Claude esperando você há um tempo | pulinho e balão "tô esperando você" |

O nome do projeto no balão é o nome da pasta onde o Claude Code está rodando, então com várias sessões abertas você sabe de qual é o aviso.

## Instalação (Windows)

Precisa do [Node.js](https://nodejs.org) (versão 18 ou mais nova).

1. Descompacte a pasta onde quiser (ex.: `C:\Users\SeuNome\claude-mascote`).
2. Dê dois cliques em **`Iniciar Mascote.bat`**. Na primeira vez ele baixa as dependências (uns 100 MB, por causa do Electron) e abre o mascote no canto inferior direito.
3. Dê dois cliques em **`Instalar hooks.bat`**. Isso adiciona os hooks no arquivo `~/.claude/settings.json` do Claude Code. É seguro: ele faz backup antes, preserva seus outros hooks e pode ser repetido sem duplicar.
4. Reinicie as sessões do Claude Code que já estavam abertas. Pronto.

Pelo terminal: `npm install`, `npm start`, `npm run install-hooks`.

Para remover os hooks: `Remover hooks.bat` (ou `npm run uninstall-hooks`).

## Como usar

- **Arrastar:** segure o botão esquerdo no mascote e mova.
- **Clique:** ele "toma um susto", e o clique fecha o balão e dá o aviso como visto.
- **Botão direito** (ou ícone na bandeja do sistema): tamanho (Pequeno/Médio/Grande), ligar/desligar balões, sempre no topo, iniciar com o Windows, ocultar, sair e **Testar animações** para ver cada estado sem precisar do Claude Code.
- Áreas transparentes da janela não bloqueiam cliques: só o corpo do mascote e o balão "pegam" o mouse.

## Como funciona

```
Claude Code ──(hooks)──► hooks/claude-hook.js ──HTTP local 127.0.0.1:47615──► app Electron ──► mascote
```

- Os hooks usados: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop`, `SessionEnd`.
- O script do hook envia só: nome do evento, id da sessão, pasta do projeto, tipo/texto da notificação do Claude Code e nome da ferramenta. **Não envia o texto dos seus prompts nem o conteúdo dos arquivos.** Tudo fica na sua máquina (127.0.0.1) e o servidor recusa chamadas vindas de páginas web.
- O hook nunca imprime nada e sempre termina com sucesso, então não atrapalha o Claude Code, mesmo com o mascote fechado.
- Porta diferente: defina a variável de ambiente `MASCOTE_PORT` (no app e nos hooks).
- Teste manual com o app aberto: `curl -H "Content-Type: application/json" -d "{\"text\":\"Olá!\",\"kind\":\"info\"}" http://127.0.0.1:47615/bubble`

## Limitações conhecidas

- Quando você interrompe o Claude com **Esc**, o Claude Code não dispara o hook `Stop`. O mascote volta ao normal sozinho depois de 2 minutos sem eventos.
- O mascote **não** acompanha o modo de voz do Claude (ouvindo/falando), porque o app do Claude não expõe esse estado para fora.
- É um app Electron que roda direto da pasta (não é um `.exe` único). Se quiser um instalador, dá para gerar com `electron-builder`.

## Personalizar

- Trocar o desenho: substitua `tools/sprite-original.png` (fundo transparente, mesmas proporções) e rode `python tools/make_assets.py` (precisa de Python + Pillow). Se mudar as proporções, ajuste as coordenadas no topo do script.
- Textos dos balões: `state.js`. Animações e tempos (piscar, olhar, dormir etc.): `renderer/renderer.js`.
- Testes: `npm test`. Capturas dos estados (precisa de ambiente gráfico): `npm run shots`.
