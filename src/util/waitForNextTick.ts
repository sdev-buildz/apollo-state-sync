/** to asynchronously await for next tick of node.js event loop */
export const waitForNextTick = async () =>
  new Promise<void>((resolve) => process.nextTick(resolve))
