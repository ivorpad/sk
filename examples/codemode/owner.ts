export default async ({ id }: { id: string }) => {
  const ticket = await tickets.lookup({ id });
  const owner = await directory.lookup({ id: ticket.ownerId });
  return { ticket: id, owner: owner.name };
};
