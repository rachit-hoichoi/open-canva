/// <reference lib="webworker" />
import { runTask, transferable, type Task } from "./tasks.ts";

/** One core's worth of work: takes a task, answers with its result. */
const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = async (e: MessageEvent<{ id: number; task: Task }>) => {
  const { id, task } = e.data;
  try {
    const result = await runTask(task);
    scope.postMessage({ id, result }, transferable(result));
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
