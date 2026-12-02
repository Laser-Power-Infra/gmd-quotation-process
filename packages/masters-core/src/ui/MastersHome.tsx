import { MASTERS } from "../registry";

/** Phase 1 progress: each master ticks when its task flips `live` in the registry. */
export function MastersHome() {
  const phase1 = MASTERS.filter((m) => m.phase === 1);
  const done = phase1.filter((m) => m.live).length;
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-baseline gap-3">
        <h1 className="text-lg font-semibold tracking-tight">Masters</h1>
        <span className="text-sm tabular-nums text-muted-foreground">
          Phase 1: {done} of {phase1.length} live
        </span>
      </header>
      <ul className="divide-y rounded-lg border">
        {phase1.map((m) => (
          <li key={m.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span aria-hidden className={m.live ? "text-primary" : "text-muted-foreground"}>
              {m.live ? "✓" : "○"}
            </span>
            {m.live ? (
              <a href={m.href} className="font-medium hover:underline">
                {m.label}
              </a>
            ) : (
              <span className="text-muted-foreground">{m.label}</span>
            )}
            <span className="ml-auto text-xs text-muted-foreground">{m.live ? "Live" : "Not built yet"}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
