// The order of the table as the host changes it, the same on the screen and on the server.

/** The players in the wanted order. Whoever it doesn't know comes last; whoever left is out. */
export function arrange<Player extends { id: string }>(players: Player[], order: readonly string[] | null): Player[] {
  if (!order) return players;
  const place = (player: Player) => {
    const index = order.indexOf(player.id);
    return index < 0 ? order.length : index;
  };
  return [...players].sort((a, b) => place(a) - place(b));
}
