# Perudo

O copo de Perudo no celular. Cada jogador usa o próprio celular como copo: chacoalha, espia os dados, tampa e, no fim da rodada, tira, mantém ou põe um dado. As apostas são faladas na mesa; o app não controla apostas nem turnos.

Feito com Next.js 16 e three.js, a partir do design "Perudo: telas" do Claude Design.

## Comandos

```bash
npm install
npm run dev     # desenvolvimento em http://localhost:3000
npm test        # regras do jogo e animação
npm run lint
npm run build && npm start
```

O service worker (uso offline) só é registrado no build de produção.

## Decisões

- Nada é salvo no aparelho: recarregar a página volta para a escolha de estilo com uma partida nova.
- Sem tela de carregamento: o app abre direto na escolha de estilo (tudo é baixado de uma vez, cerca de 340 KB).
- Três estilos: Mono redondo, Vidro líquido e Cassino noturno.
- Palifico só na rodada em que o jogador passa a ter 1 dado. Ficar com 1 dado nas rodadas seguintes não repete; ganhar dados e voltar a 1 repete.
- Vibração quando os dados caem (Android; o iPhone não permite vibração pela web). Sem som.
- Código em inglês, textos da tela em português.

## Onde está cada coisa

- `lib/game.ts`: estado e regras do jogo.
- `lib/themes.ts`: os três estilos (cores, fontes, mesa, copo, dados).
- `lib/three/choreography.ts`: posição do copo e dos dados em cada momento da animação.
- `lib/three/tableScene.ts` e `tableRenderer.ts`: a cena 3D e o desenho na tela.
- `components/`: telas em React (escolha de estilo, jogo, regras).
- `public/sw.js` e `app/manifest.ts`: PWA.
- `scripts/generate-icons.mjs`: gera os ícones PNG (precisa do Google Chrome).
- `scripts/generate-thumbnails.mjs`: gera as imagens da tela de estilos com a cena 3D do jogo (precisa do Google Chrome). Rode de novo ao mudar o visual de um estilo.
- `scripts/generate-piles.ts`: gera as posições dos dados parados no copo. Rode de novo ao mudar a física do copo.
