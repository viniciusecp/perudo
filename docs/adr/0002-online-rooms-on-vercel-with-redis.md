# A partida online roda na Vercel, com as salas no Redis

O online fica no mesmo projeto Next.js, no plano grátis da Vercel. Lá, dois jogadores da mesma sala podem cair em instâncias que não enxergam a memória uma da outra. Por isso as salas ficam no Upstash Redis, e não na memória do servidor. O servidor manda as novidades por uma conexão SSE, que o Next.js atende sem servidor personalizado, e cada toque chega por POST.

## Opções consideradas

- **Salas na memória do servidor, na Fly.io em São Paulo**: o código seria mais simples, mas o app mudaria de endereço, e cada atualização apagaria as salas.
- **Cloudflare Durable Objects**: cada sala teria seu próprio servidor, mas seria mais um serviço para manter, fora do Next.js.
- **WebSocket**: seria um canal único de ida e volta, mas o Next.js não o oferece pronto, e o jogo tem poucos toques por minuto.
- **Consultas periódicas do celular**: dispensaria a conexão aberta, mas os outros veriam cada jogada com atraso.

## Consequências

- A Vercel grátis encerra cada conexão em 5 minutos. O celular abre a nova antes de a antiga cair, e toda conexão começa com a situação completa da sala.
- O Redis é acessado pelo protocolo comum (`REDIS_URL`), e não pela API REST do Upstash, para o mesmo código usar um Redis em Docker no desenvolvimento e nos testes.
- Não há versão de teste publicada: os limites da Vercel são simulados no computador e só aparecem de verdade na versão oficial.
- O Upstash apaga um banco grátis após cerca de 30 dias sem uso, então uma tarefa diária o acessa.
