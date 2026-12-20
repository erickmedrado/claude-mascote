'use strict';
/** As 12 poses de um mascote feito de sprites, na ordem da folha (4 colunas x 3 linhas). */
const petPoses = (() => {
  const COLS = 4;
  const ROWS = 3;
  const POSES = [
    { id: 'idle', label: 'Parado', prompt: 'parado, de frente, olhos abertos, expressão simpática' },
    { id: 'blink', label: 'Piscando', prompt: 'idêntico à pose 1, só que com os olhos fechados' },
    { id: 'look', label: 'Olhando', prompt: 'idêntico à pose 1, só que olhando para a DIREITA da imagem' },
    { id: 'sleep', label: 'Dormindo', prompt: 'dormindo, deitado ou encolhido, olhos fechados' },
    { id: 'work1', label: 'Trabalhando 1', prompt: 'trabalhando concentrado, olhando para baixo, com uma pata ou mão erguida, como quem digita' },
    { id: 'work2', label: 'Trabalhando 2', prompt: 'idêntico à pose 5, só que com a outra pata ou mão erguida' },
    { id: 'attention', label: 'Chamando', prompt: 'chamando a atenção, de frente, olhos arregalados e uma pata ou braço acenando para cima' },
    { id: 'happy', label: 'Comemorando', prompt: 'comemorando, muito feliz, olhos sorrindo fechados e braços ou patas para cima' },
    { id: 'run1', label: 'Correndo 1', prompt: 'correndo de perfil para a DIREITA, pernas bem abertas' },
    { id: 'run2', label: 'Correndo 2', prompt: 'mesma corrida para a DIREITA, pernas recolhidas embaixo do corpo' },
    { id: 'run3', label: 'Correndo 3', prompt: 'mesma corrida para a DIREITA, pernas abertas com as pernas trocadas em relação à pose 9' },
    { id: 'held', label: 'Pendurado', prompt: 'pendurado, como se alguém o segurasse no ar por cima, pernas soltas balançando para baixo' },
  ];
  // se faltar uma pose, usa a mais parecida que houver
  const FALLBACK = {
    blink: 'idle', look: 'idle', sleep: 'blink', work1: 'idle', work2: 'work1', attention: 'idle',
    happy: 'idle', run1: 'idle', run2: 'run1', run3: 'run1', held: 'idle',
  };

  /** Pose que existe de verdade em `have` para mostrar no lugar de `id`. */
  function resolve(have, id) {
    while (id && !have[id]) id = FALLBACK[id];
    return id || null;
  }

  function buildPrompt(description) {
    const who = (description || '').replace(/\s+/g, ' ').trim();
    return `Crie UMA imagem horizontal (proporção 3:2, 1536x1024) com uma folha de sprites de um mascote para animação.

PERSONAGEM: ${who || 'o personagem da imagem que eu anexei'}.
Se eu anexei uma imagem, use o mesmo personagem e o mesmo estilo de desenho dela.

ORGANIZAÇÃO: ${COLS} colunas x ${ROWS} linhas, exatamente ${COLS * ROWS} desenhos, um por espaço, nesta ordem (da esquerda para a direita, de cima para baixo):
${POSES.map((p, i) => `${i + 1}. ${p.prompt}`).join('\n')}

REGRAS:
- O personagem é sempre o mesmo em todos os desenhos: mesmas cores, proporções, roupas e traço.
- Mesmo tamanho em todos os desenhos, de corpo inteiro, sem cortar orelhas, rabo ou pés.
- Em cada linha, os pés ficam na mesma altura. Nada de desenho pulando: o pulo é feito depois, por programa.
- Deixe bastante espaço vazio entre os desenhos. Nenhum desenho pode encostar em outro nem na borda da imagem.
- Fundo liso de uma cor só, verde puro (#00FF00), igual na imagem inteira. Se o personagem tiver verde, use magenta puro (#FF00FF).
- Sem sombra no chão, sem cenário, sem textura, sem degradê e sem xadrez no fundo.
- Sem linhas de grade, molduras, números, textos, balões ou símbolos (como "Zzz", "!" ou estrelinhas).`;
  }

  return { COLS, ROWS, POSES, resolve, buildPrompt };
})();
if (typeof module !== 'undefined') module.exports = petPoses;
