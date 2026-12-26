# Perudo

O copo de Perudo no celular. Cada jogador usa o próprio celular como copo: chacoalha, espia os dados, tampa e, no fim da rodada, tira, mantém ou põe um dado. As apostas são faladas na mesa; o app não controla apostas nem turnos.

Feito com Next.js 16 e three.js, a partir do design "Perudo: telas" do Claude Design.

## Telas

| Espie seus dados | Tampe | Tire, mantenha ou ponha um dado |
| :-: | :-: | :-: |
| <img src="docs/screenshots/casino.jpg" width="240" alt="Sua mão: cinco dados sobre a mesa de feltro verde"> | <img src="docs/screenshots/covered.jpg" width="240" alt="Dados tampados pelo copo de couro"> | <img src="docs/screenshots/round-end.jpg" width="240" alt="Fim da rodada, com as opções de tirar um dado, manter ou pôr um"> |

Três estilos para escolher:

| Escolha do estilo | Mono redondo | Vidro líquido |
| :-: | :-: | :-: |
| <img src="docs/screenshots/styles.jpg" width="240" alt="Tela de escolha entre os três estilos"> | <img src="docs/screenshots/mono.jpg" width="240" alt="Sua mão no estilo Mono redondo, em branco e preto"> | <img src="docs/screenshots/glass.jpg" width="240" alt="Sua mão no estilo Vidro líquido, com dados de vidro"> |

## Comandos

```bash
npm install
npm run dev     # desenvolvimento em http://localhost:3000
npm test        # regras do jogo, partida salva e animação
npm run test:e2e  # telas, no build de produção (precisa do Google Chrome)
npm run lint
npm run build && npm start
```

O service worker (uso offline) só é registrado no build de produção.

## Decisões

- A partida em andamento fica salva no aparelho (localStorage), sem prazo: ao reabrir, ela continua de onde parou, com os dados tampados. O sorteio é salvo no toque em "Chacoalhar", então recarregar não sorteia de novo. Sem partida, só o estilo é lembrado.
- "Corrigir dados" conserta a escolha da rodada passada sem mudar os números sorteados.
- Sem 3D (aparelho que não suporta ou que descartou o desenho), a mesa aparece em 2D.
- A tela do celular fica acesa durante todo o jogo, mesmo com os dados tampados. Se o aparelho recusar (bateria fraca, por exemplo), ela apaga normalmente.
- Com rede ruim, o app abre a cópia salva depois de 2 segundos.
- Sem tela de carregamento: o app abre direto na escolha de estilo ou na partida salva (tudo é baixado de uma vez, cerca de 340 KB).
- Três estilos: Mono redondo, Vidro líquido e Cassino noturno.
- Palifico só na rodada em que o jogador passa a ter 1 dado. Ficar com 1 dado nas rodadas seguintes não repete; ganhar dados e voltar a 1 repete. A tela não diz se a rodada é palifico: o app só conhece os dados deste jogador, então esse aviso fica para o futuro modo online.
- Vibração quando os dados caem (Android; o iPhone não permite vibração pela web). Sem som.
- Código em inglês, textos da tela em português.

## Onde está cada coisa

- `lib/game.ts`: estado e regras do jogo.
- `lib/gameText.ts`: o que a tela do jogo diz em cada momento.
- `lib/savedGame.ts`: a partida salva no aparelho.
- `lib/themes.ts`: os três estilos (cores, fontes, mesa, copo, dados). `components/themeVariables.ts` leva essas cores para o `app/globals.css`.
- `lib/appInfo.ts`: nome, descrição e cor do app, usados na página e no PWA.
- `lib/three/choreography.ts`: posição do copo e dos dados em cada momento da animação.
- `lib/three/tableScene.ts` e `tableRenderer.ts`: a cena 3D e o desenho na tela.
- `app/(local)/`: as páginas do jogo neste aparelho: `/` (escolha de estilo), `/jogar` e `/estilo` (troca de estilo durante a partida).
- `app/error.tsx`: a tela que aparece se o app quebrar, com a saída para uma nova partida.
- `hooks/useTableRenderer.ts`: liga a mesa 3D ao jogo. `hooks/useWakeLock.ts`: mantém a tela acesa.
- `lib/device.ts`: vibração e preferência por menos movimento.
- `components/`: telas em React (escolha de estilo, jogo, regras, correção e a mesa 2D). `LocalGame.tsx` guarda a partida e o estilo entre as páginas, `AppShell.tsx` é a moldura com o estilo e `GameTable.tsx` é a mesa.
- `e2e/`: testes das telas.
- `public/sw.js` e `app/manifest.ts`: PWA.
- `scripts/generate-icons.mjs`: gera os ícones PNG (precisa do Google Chrome).
- `scripts/generate-thumbnails.mjs`: gera as imagens da tela de estilos com a cena 3D do jogo, desenhada por `scripts/thumbnails.ts` (precisa do Google Chrome). Rode de novo ao mudar o visual de um estilo.
- `scripts/generate-share-image.mjs`: gera a imagem que aparece ao compartilhar o link (precisa do Google Chrome). Rode depois do anterior ao mudar o Cassino noturno. O endereço da imagem vem do domínio de produção na Vercel; em outra hospedagem, defina `metadataBase` em `app/layout.tsx`.
- `scripts/generate-screenshots.ts`: tira os prints deste README, em `docs/screenshots/` (precisa do Google Chrome e de um `npx next build` antes). Rode de novo ao mudar o visual das telas.
- `scripts/generate-piles.ts`: gera as posições dos dados parados no copo. Rode de novo ao mudar a física do copo.
