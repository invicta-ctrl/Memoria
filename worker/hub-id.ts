/** A hub is named by the start of its token's hash: enough to tell five apart, useless alone. */
export const hubIdOf = (tokenHash: string) => tokenHash.slice(0, 16);
