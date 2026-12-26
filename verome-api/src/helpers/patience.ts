/**
 * YouTube leaves the searches of a server that asks too often without an answer. Waiting for every one of them helps nobody, and to go on
 * asking makes it last longer: after two silences in a row nothing is asked for half a minute.
 */
const WAIT = 2500, PAUSE = 30_000;

export class Patience {
  private silences = 0;
  private until = 0;

  /** The answer (JSON). Throws when there is none, at once during a pause. */
  async ask(url: string, body: unknown): Promise<any> {
    for (let last = false; ; last = true) {
      if (Date.now() < this.until) throw new Error("YouTube does not answer searches at the moment");
      try {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT) });
        if (!response.ok) throw new Error(`YouTube ${response.status}`);
        const data = await response.json();
        this.silences = 0;
        return data;
      } catch (err) {
        const silent = (err as Error).name === "TimeoutError";
        if (silent && ++this.silences >= 2) this.until = Date.now() + PAUSE;
        if (silent || last) throw err; // an error page or a dropped connection: asking once more usually helps
      }
    }
  }
}
