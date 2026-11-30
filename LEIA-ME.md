# Câmara de sombras

Abra `index.html` no navegador. A textura, os controles e o som funcionam com os arquivos da pasta.

## Como jogar

- Arraste a peça até sobrepor a sombra ao contorno da mariposa.
- Use os botões de inclinação, giro e rotação para corrigir o encaixe. O botão `?` aponta o ajuste mais útil naquele momento.
- No teclado, as setas inclinam e giram a peça. `Q` e `E` ajustam a rotação. Segure `Shift` com essas teclas ou ao clicar num botão para ajustar de grau em grau. `Shift` com arrasto horizontal também roda a peça.
- Mantenha a peça no ângulo por um instante para abrir a passagem.

## GitHub Pages

Extraia o ZIP e suba o conteúdo na pasta publicada pelo Pages. Preserve `index.html`, `styles.css`, `game.js` e a pasta `assets` juntos. Para acrescentar o enigma a um site do RPG, coloque esses arquivos numa subpasta e compartilhe o endereço dela.

## Para a mesa

O bloco `puzzle` no começo de `game.js` contém a mensagem de vitória (`ending`), a posição inicial (`start`) e a tolerância do encaixe (`match`). Um valor maior em `match` exige mais precisão.
