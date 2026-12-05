# Câmara de sombras

Seis fases para jogar em sequência. Abra `index.html` no navegador para começar. Em cada fase, a geometria da peça tem duas silhuetas. De um lado você reconhece o objeto e, do lado do projetor, o ângulo certo revela outra figura.

- Arraste a peça e encaixe a sombra no contorno da parede. A porcentagem acompanha o encaixe da sombra inteira.
- Use `−` e `+` para ajustar cada eixo. No teclado, use as setas, `Q` e `E`. Segure `Shift` para ajuste fino.
- O botão `?` indica o próximo ajuste. A seta circular reinicia a peça atual.
- Ao resolver uma fase, selecione **Próxima peça**. Quando o navegador permite armazenamento local, ele guarda a última fase alcançada.

## GitHub Pages

Extraia o ZIP e publique o conteúdo da pasta. Mantenha `index.html`, os arquivos `.js` e `.css` e a pasta `assets` juntos. O jogo também funciona em uma subpasta do site do RPG e pode ser aberto offline.

## Ajustes para a mesa

Edite `ending` no começo de `game.js` para trocar a mensagem da última fase. A lista `levels`, no fim de `pecas.js`, define as peças, os ângulos iniciais e a tolerância de cada encaixe. Um valor maior em `match` exige mais precisão. Os desenhos das sombras ficam em `sombras.js`.
