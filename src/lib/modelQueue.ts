// Computers run background removal and tagging at the same time. Phones have far less
// memory per page, so there the models take turns and each is unloaded after its job.

export const savesMemory = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

let last: Promise<unknown> = Promise.resolve();

export function runModel<T>(job: () => Promise<T>): Promise<T> {
  if (!savesMemory()) return job();
  const result = last.then(job);
  // A failed job never blocks the next one.
  last = result.catch(() => {});
  return result;
}
