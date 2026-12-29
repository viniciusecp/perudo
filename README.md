# Perudo

O copo de Perudo no celular. Cada jogador usa o próprio celular como copo, e as apostas são sempre faladas. Há dois modos:

- **Offline:** o app é só o copo. Chacoalhe, espie os dados, tampe e, no fim da rodada, tire, mantenha ou ponha um dado. Funciona sem internet e não controla apostas nem turnos.
- **Online:** os celulares da mesa se ligam numa sala, por um código. O servidor sorteia os dados; quando alguém duvida, cada um revela os seus, o app conta e tira o dado de quem perdeu. Sem cadastro.

Feito com Next.js 16 e three.js, a partir do design "Perudo: telas" do Claude Design.

## Telas

| Espie seus dados | Tampe | Tire, mantenha ou ponha um dado |
| :-: | :-: | :-: |
| <img src="docs/screenshots/casino.jpg" width="240" alt="Sua mão: cinco dados sobre a mesa de feltro verde"> | <img src="docs/screenshots/covered.jpg" width="240" alt="Dados tampados pelo copo de couro"> | <img src="docs/screenshots/round-end.jpg" width="240" alt="Fim da rodada, com as opções de tirar um dado, manter ou pôr um"> |

Numa sala online:

| Início | A sala | Alguém duvidou | O resultado |
| :-: | :-: | :-: | :-: |
| <img src="docs/screenshots/home.jpg" width="190" alt="Início, com os botões Jogar online e Jogar offline"> | <img src="docs/screenshots/room.jpg" width="190" alt="Sala de espera, com o código e a ordem da mesa"> | <img src="docs/screenshots/bid.jpg" width="190" alt="O dono da sala anota a aposta que foi duvidada"> | <img src="docs/screenshots/result.jpg" width="190" alt="Os dados de todos revelados e quem perde um dado"> |

Três estilos para escolher:

| Escolha do estilo | Mono redondo | Vidro líquido |
| :-: | :-: | :-: |
| <img src="docs/screenshots/styles.jpg" width="240" alt="Tela de escolha entre os três estilos"> | <img src="docs/screenshots/mono.jpg" width="240" alt="Sua mão no estilo Mono redondo, em branco e preto"> | <img src="docs/screenshots/glass.jpg" width="240" alt="Sua mão no estilo Vidro líquido, com dados de vidro"> |

## Comandos

```bash
npm install
npm run redis     # Redis do modo online no computador, pelo Docker
npm run dev       # desenvolvimento em http://localhost:3000
npm test          # regras dos dois modos, partida salva e animação
npm run test:e2e  # telas, no build de produção (precisa do Google Chrome e do Docker)
npm run lint
npm run build && npm start
```

O service worker (uso offline) só é registrado no build de produção. Sem o Redis, só o modo online para de funcionar.

Para testar em celulares no mesmo Wi-Fi, use `npm run build && npm start` e abra `http://<endereço do computador>:3000`. Para publicar, siga [`docs/publishing.md`](docs/publishing.md). As variáveis de ambiente estão em `.env.example`.

## Decisões

### Nos dois modos e no offline

- A partida em andamento fica salva no aparelho (localStorage), sem prazo: ao reabrir, ela continua de onde parou, com os dados tampados. O sorteio é salvo no toque em "Chacoalhar", então recarregar não sorteia de novo. Sem partida, só o estilo é lembrado.
- "Corrigir dados" conserta a escolha da rodada passada sem mudar os números sorteados.
- Sem 3D (aparelho que não suporta ou que descartou o desenho), a mesa aparece em 2D.
- A tela do celular fica acesa durante todo o jogo, mesmo com os dados tampados. Se o aparelho recusar (bateria fraca, por exemplo), ela apaga normalmente.
- Com rede ruim, o app abre a cópia salva depois de 2 segundos.
- Sem tela de carregamento: o app abre direto no início, na partida salva ou na sala em que a pessoa está (tudo é baixado de uma vez, pouco mais de 400 KB na primeira visita).
- Três estilos: Mono redondo, Vidro líquido e Cassino noturno.
- Palifico só na rodada em que o jogador passa a ter 1 dado. Ficar com 1 dado nas rodadas seguintes não repete; ganhar dados e voltar a 1 repete. No offline a tela não diz se a rodada é palifico, porque o app só conhece os dados deste jogador, e o 1 é sempre colorido.
- Os botões que não podem ser apertados sem querer são de segurar. Arrastar para fora do botão não cancela; soltar antes do tempo, sim.
- "Voltar ao início", na folha "?", apaga a partida offline e mantém o estilo.
- Vibração quando os dados caem (Android; o iPhone não permite vibração pela web). Sem som.
- Código em inglês, textos da tela em português.

### No online

Os termos estão em [`GLOSSARY.md`](GLOSSARY.md). Por que a dúvida define a vez: [ADR 0001](docs/adr/0001-turn-from-challenge.md). Por que Vercel, Redis e SSE: [ADR 0002](docs/adr/0002-online-rooms-on-vercel-with-redis.md).

- O app não controla de quem é a vez. Quem duvida é o jogador da vez, e a aposta duvidada é a do anterior na ordem da mesa.
- Ninguém sabe quantos dados os outros têm até a revelação, porque isso faz parte da estratégia. Só o dono da sala vê quem falta chacoalhar e quem está sem conexão. O celular recebe do servidor só o que a pessoa pode saber.
- O 1 é coringa, menos na rodada de palifico: todos leem o aviso, sem dizer quem é, e o 1 fica preto.
- O dado sai sozinho. O dono pode corrigir a aposta até alguém chacoalhar de novo, ou até "Nova partida".
- Quem passa 1 minuto sem conexão fica fora da rodada, guarda os dados e volta na seguinte. Depois da dúvida ninguém sai por queda: o dono revela os dados de quem caiu.
- Se o dono sai, ou passa 1 minuto sem conexão, o próximo da mesa assume.
- Ninguém entra com a partida em andamento, e quem sai ou é removido dela não volta.
- Sem cadastro, histórico ou ranking. O lugar na sala fica no navegador: quem troca de celular o perde.
- A sala é apagada após 2 horas sem nenhum toque.

## Onde está cada coisa

### Modo online

- `lib/online/room.ts`: a sala e todas as regras. `view.ts`: o que cada pessoa pode saber dela.
- `lib/online/protocol.ts`: o que os celulares e o servidor dizem um ao outro. `roomText.ts`: os textos das telas.
- `lib/online/table.ts`: o que é só deste celular, como a animação e os dados tampados. `roomConnection.ts`: a conexão ao vivo.
- `lib/online/server/`: Redis, a chave de cada jogador e a conferência do que chega. `app/api/`: as rotas.
- `app/(online)/`: as páginas `/online` (criar ou entrar) e `/sala` (da espera ao vencedor). `components/online/`: as telas.
- `compose.yaml`: o Redis do computador. `vercel.json`: a região, a conexão ao vivo e a tarefa diária na Vercel.

### Jogo no aparelho e o que os dois usam

- `lib/game.ts`: estado e regras do jogo.
- `lib/gameText.ts`: o que a tela do jogo diz em cada momento.
- `lib/savedGame.ts`: a partida salva no aparelho.
- `lib/themes.ts`: os três estilos (cores, fontes, mesa, copo, dados). `components/themeVariables.ts` leva essas cores para o `app/globals.css`.
- `lib/appInfo.ts`: nome, descrição e cor do app, usados na página e no PWA.
- `lib/three/choreography.ts`: posição do copo e dos dados em cada momento da animação.
- `lib/three/tableScene.ts` e `tableRenderer.ts`: a cena 3D e o desenho na tela.
- `app/(local)/`: as páginas do jogo neste aparelho: `/` (o início dos dois modos), `/estilo` (escolha do estilo, antes ou durante a partida) e `/jogar`.
- `app/error.tsx`: a tela que aparece se o app quebrar, com a saída para recomeçar.
- `hooks/useTableRenderer.ts`: liga a mesa 3D ao jogo. `hooks/useWakeLock.ts`: mantém a tela acesa.
- `lib/device.ts`: vibração e preferência por menos movimento.
- `components/`: telas em React (escolha de estilo, jogo, regras, correção e a mesa 2D). `LocalGame.tsx` guarda a partida e o estilo entre as páginas, `AppShell.tsx` é a moldura com o estilo e `GameTable.tsx` é a mesa.
- `e2e/`: testes das telas.
- `public/sw.js` e `app/manifest.ts`: PWA.
- `scripts/generate-icons.mjs`: gera os ícones PNG (precisa do Google Chrome).
- `scripts/generate-thumbnails.mjs`: gera as imagens da tela de estilos com a cena 3D do jogo, desenhada por `scripts/thumbnails.ts` (precisa do Google Chrome). Rode de novo ao mudar o visual de um estilo.
- `scripts/generate-share-image.mjs`: gera a imagem que aparece ao compartilhar o link (precisa do Google Chrome). Rode depois do anterior ao mudar o Cassino noturno. O endereço da imagem vem do domínio de produção na Vercel; em outra hospedagem, defina `metadataBase` em `app/layout.tsx`.
- `scripts/generate-screenshots.ts`: tira os prints deste README, em `docs/screenshots/` (precisa do Google Chrome, do Redis e de um `npx next build` antes). Rode de novo ao mudar o visual das telas.
- `scripts/generate-piles.ts`: gera as posições dos dados parados no copo. Rode de novo ao mudar a física do copo.
