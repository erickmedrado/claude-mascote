# Claude Pet

Um mascote do Claude que fica flutuando na tela do Windows (e também no Mac/Linux). Você arrasta para onde quiser e ele:

- **Fica vivo mesmo parado:** respira, pisca (às vezes duas vezes), olha em volta, segue o cursor com os olhos quando você passa por perto, balança as pernas, se espreguiça e dá pulinhos. Depois de 5 minutos sem nada acontecendo, ele dorme (`z z z`).
- **Corre para onde você arrasta:** puxe para a direita e ele trota para a direita, puxe para a esquerda e ele trota para a esquerda. Se você o segura parado ou arrasta para cima/baixo, ele fica com as perninhas penduradas.
- **Mostra o que o Claude Code está fazendo**, usando os *hooks* do Claude Code (sem API e sem custo):

| Situação | O que o mascote faz |
|---|---|
| Claude trabalhando | marcha no lugar, olhos "lendo" e três quadradinhos pulando ao lado da cabeça |
| Claude pede autorização | pula sem parar, olhos arregalados e balão laranja **"Preciso da sua autorização pra continuar!"** (fica até você resolver ou clicar nele) |
| Claude faz uma pergunta, ou termina a resposta com uma | a mesma animação, com o balão **"Tenho uma pergunta pra você!"** (fica até você responder ou clicar nele) |
| Claude terminou | comemora com olhos felizes `^ ^` e balão **"Terminei! Pode conferir."** |
| Claude esperando você há um tempo | pulinho e balão "Tô aqui te esperando." |

Com várias sessões esperando você ao mesmo tempo, o balão mostra quantas são além da primeira, por exemplo `(+1)`.

## Instalação (Windows)

Precisa do [Node.js](https://nodejs.org) (versão 18 ou mais nova).

1. Descompacte a pasta onde quiser (ex.: `C:\Users\SeuNome\claude-pet`).
2. Dê dois cliques em **`Iniciar Claude Pet.bat`**. Na primeira vez ele baixa as dependências (uns 100 MB, por causa do Electron) e abre o mascote no canto inferior direito.
3. Dê dois cliques em **`Instalar hooks.bat`**. Isso adiciona os hooks no arquivo `~/.claude/settings.json` do Claude Code. É seguro: ele faz backup antes, preserva seus outros hooks e pode ser repetido sem duplicar.
4. Reinicie as sessões do Claude Code que já estavam abertas. Pronto.

Pelo terminal: `npm install`, `npm start`, `npm run install-hooks`.

Para remover os hooks: `Remover hooks.bat` (ou `npm run uninstall-hooks`).

## Como usar

- **Arrastar:** segure o botão esquerdo no mascote e mova.
- **Clique:** ele "toma um susto", e o clique fecha o balão e dá o aviso como visto.
- **Botão direito** (ou ícone na bandeja do sistema): escolher ou personalizar o mascote, tamanho (Pequeno/Médio/Grande), ligar/desligar balões, sempre no topo, iniciar com o Windows, ocultar, sair e **Testar animações** para ver cada estado sem precisar do Claude Code.
- Áreas transparentes da janela não bloqueiam cliques: só o corpo do mascote e o balão "pegam" o mouse.

## Criar o seu mascote

Botão direito > **Mascote** > **Personalizar…**. Dá para criar quantos quiser, de dois jeitos:

- **Mudar a cor** do mascote original, que mantém todas as animações.
- **Usar seus sprites**, para ter um personagem próprio e animado. Envie uma folha com as 12 poses (4 colunas x 3 linhas) ou vários arquivos na mesma ordem. O app remove o fundo liso, acha cada desenho e recorta sozinho.

| | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| **Linha 1** | parado | piscando | olhando para a direita | dormindo |
| **Linha 2** | trabalhando 1 | trabalhando 2 | chamando você | comemorando |
| **Linha 3** | correndo 1 | correndo 2 | correndo 3 | pendurado |

Os desenhos de lado olham para a direita; o app espelha para a esquerda. Só a pose "parado" é obrigatória: se faltar outra, o mascote usa a mais parecida.

**Tem um pet do Codex?** Envie a folha completa dele (8 colunas de quadros de 192x208, com 9 ou 11 linhas). Ela é reconhecida sozinha e usada inteira: todos os quadros de corrida, trabalho, aceno e pulo e, nas folhas de 11 linhas, o olhar seguindo o cursor em 16 direções.

Não tem os sprites? Clique em **Copiar prompt para o ChatGPT**, cole lá (de preferência com uma imagem do personagem anexada) e envie a folha que ele gerar.

Seus mascotes e as configurações ficam só no seu computador, em `~/.claude-pet` (no Windows, `C:\Users\SeuNome\.claude-pet`). Essa pasta fica fora do projeto, então nada dela entra no Git.

## Como funciona

```
Claude Code ──(hooks)──► hooks/claude-hook.js ──HTTP local 127.0.0.1:47615──► app Electron ──► mascote
```

- Os hooks usados: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop`, `SessionEnd`.
- O script do hook envia só: nome do evento, id da sessão, pasta do projeto, tipo/texto da notificação do Claude Code, nome da ferramenta e um sim/não dizendo se o Claude terminou com uma pergunta. **Não envia o texto dos seus prompts, as respostas do Claude nem o conteúdo dos arquivos.** Tudo fica na sua máquina (127.0.0.1) e o servidor recusa chamadas vindas de páginas web.
- O hook nunca imprime nada e sempre termina com sucesso, então não atrapalha o Claude Code, mesmo com o mascote fechado.
- Porta diferente: defina a variável de ambiente `MASCOTE_PORT` (no app e nos hooks).
- Teste manual com o app aberto: `curl -H "Content-Type: application/json" -d "{\"text\":\"Olá!\",\"kind\":\"info\"}" http://127.0.0.1:47615/bubble`

## Limitações conhecidas

- Quando você interrompe o Claude com **Esc**, o Claude Code não dispara o hook `Stop`. O mascote volta ao normal sozinho depois de 2 minutos sem eventos.
- A pergunta no fim da resposta é reconhecida pelo "?" no último parágrafo. Um pedido sem "?" ("me diga qual prefere") aparece como "Terminei!".
- O mascote **não** acompanha o modo de voz do Claude (ouvindo/falando), porque o app do Claude não expõe esse estado para fora.
- É um app Electron que roda direto da pasta (não é um `.exe` único). Se quiser um instalador, dá para gerar com `electron-builder`.

## Mudar o projeto

- Trocar o desenho original: substitua `tools/sprite-original.png` (fundo transparente, mesmas proporções) e rode `python tools/make_assets.py` (precisa de Python + Pillow). Se mudar as proporções, ajuste as coordenadas no topo do script.
- Textos dos balões: `state.js`. Animações e tempos (piscar, olhar, dormir etc.): `renderer/renderer.js`.
- Poses dos sprites e texto do prompt: `renderer/poses.js`. Recorte da folha: `renderer/sheet.js`. Folhas do Codex: `renderer/codex.js`.
- Testes: `npm test`. Capturas dos estados (precisa de ambiente gráfico): `npm run shots`.
