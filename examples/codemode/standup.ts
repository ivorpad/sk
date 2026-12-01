export function formatStandup(ticket: { ownerId: string }, owner: { name: string }) {
  return `${owner.name} owns this ticket (${ticket.ownerId}).`;
}
