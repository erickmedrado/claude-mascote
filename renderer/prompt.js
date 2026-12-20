'use strict';
/** Texto que a pessoa cola no ChatGPT, junto com a folha de exemplo, para criar a folha do seu mascote. */
const petPrompt = (description) => {
  const who = (description || '').replace(/\s+/g, ' ').trim();
  return `Crie UMA imagem vertical com a folha de sprites completa de um mascote para animação.

ANEXOS
- A folha do caranguejo laranja é só o EXEMPLO de organização: copie dela a grade, a ordem das linhas, a quantidade de quadros e o movimento de cada quadro. Não copie o personagem.
- Se houver outra imagem anexada, ela mostra o MEU personagem: use o mesmo personagem e o mesmo estilo de desenho dela.

PERSONAGEM: ${who || 'o personagem da outra imagem que eu anexei'}.

TAMANHO: 1536x2288 pixels, com 8 colunas x 11 linhas (cada espaço tem 192x208). Se não puder usar esse tamanho, use a maior imagem vertical 2:3 que conseguir, com as mesmas 8 colunas x 11 linhas.

LINHAS, de cima para baixo. Cada linha é uma animação, com os quadros da esquerda para a direita; os espaços que sobram no fim da linha ficam vazios:
1. Parado, de frente, respirando e piscando: 7 quadros
2. Correndo de perfil para a DIREITA: 8 quadros
3. Correndo de perfil para a ESQUERDA: 8 quadros
4. Acenando, com uma pata ou braço subindo e descendo: 4 quadros
5. Pulando de alegria: 5 quadros (agacha, sobe, ponto mais alto, desce, pousa). Aqui ele sobe dentro do espaço
6. Desanimado: 8 quadros. Vai se encolhendo, fica encolhido de olhos fechados nos quadros 4 e 5, e volta
7. Esperando, inclinando a cabeça ou o corpo com curiosidade: 6 quadros
8. Trabalhando concentrado, olhando para baixo e mexendo uma pata ou mão de cada vez, como quem digita: 6 quadros
9. Analisando, pensativo, piscando devagar: 6 quadros
10. Sentado ou em pé no mesmo lugar, acompanhando algo com os olhos e a cabeça: 8 quadros, olhando para cima, cima um pouco à direita, cima-direita, direita um pouco acima, DIREITA, direita um pouco abaixo, baixo-direita, baixo um pouco à direita
11. Continuação da linha 10: 8 quadros, olhando para BAIXO, baixo um pouco à esquerda, baixo-esquerda, esquerda um pouco abaixo, ESQUERDA, esquerda um pouco acima, cima-esquerda, cima um pouco à esquerda

REGRAS
- O personagem é sempre o mesmo em todos os quadros: mesmas cores, proporções, roupas, traço e tamanho.
- De corpo inteiro, sem cortar orelhas, rabo ou pés, e centralizado no seu espaço.
- Em cada linha, os pés ficam na mesma altura (menos no pulo). De um quadro para o outro muda só o movimento.
- Deixe espaço vazio em volta de cada desenho: nenhum pode encostar em outro nem na borda da imagem.
- Fundo liso de uma cor só, verde puro (#00FF00), igual na imagem inteira. Se o personagem tiver verde, use magenta puro (#FF00FF).
- Sem sombra no chão, cenário, textura, degradê ou xadrez no fundo.
- Sem linhas de grade, molduras, números, textos, balões ou símbolos (como "Zzz", "!" ou estrelinhas).`;
};
if (typeof module !== 'undefined') module.exports = petPrompt;
