// The two failures of a request that the screens tell apart. A repository rejects with them; nothing here changes their text.

/** The server answered an error: the message is its exact text. */
export class RefusedError extends Error {}

/** The server could not be reached: the message is the one of the original failure, kept as the cause. */
export class UnreachableError extends Error {}
