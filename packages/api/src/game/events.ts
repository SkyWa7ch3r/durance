import { EventEmitter } from "node:events";

const emitter = new EventEmitter();

export const emitChanged = (sessionId: string) =>
  emitter.emit("changed", sessionId);

export function onChanged(fn: (sessionId: string) => void) {
  emitter.on("changed", fn);
  return () => emitter.off("changed", fn);
}
