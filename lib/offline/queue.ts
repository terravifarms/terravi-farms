// One offline queue for every form that saves farm records (NFR-07).
// A record is written to this device first, then sent. If the network is gone it waits here, in IndexedDB,
// and is sent when the network returns. Nothing typed on a tablet in the houses is lost.
// The farm's rules still run in the database when the record arrives, so a refused record is kept and shown
// with the database's message until someone removes it.

export type Kind = 'eggs' | 'birds' | 'water' | 'sale';

export type Job<P = unknown> = {
  id?: number;
  /** The login that typed it. A shared tablet only sends a person's records with their own login. */
  user: string;
  kind: Kind;
  /** What the "Not yet sent" list shows, e.g. "Room B2, 10 am: 200 eggs". */
  label: string;
  payload: P;
  /** When it was typed (ISO time). */
  at: string;
  /** The database refused it. It stays until removed, so the figure can be checked against the paper. */
  error?: string;
};

export type Outcome =
  | { status: 'sent'; message?: string }
  | { status: 'offline' }
  | { status: 'signed-out' }
  | { status: 'refused'; error: string };

export type Sender = (job: Job) => Promise<Outcome>;

export type FlushResult = {
  sent: number;
  refused: number;
  /** Still waiting for the network (or for the person to sign in again). */
  waiting: number;
  offline: boolean;
  signedOut: boolean;
  /** Messages from records that were sent, e.g. "Sale 41 saved. The eggs can go." */
  messages: string[];
  /** What happened to each record tried, by its id. */
  results: Map<number, Outcome>;
};

/** Where the queue keeps its records. IndexedDB in the browser, memory in tests. */
export interface Store {
  all(user: string): Promise<Job[]>;
  add(job: Job): Promise<number>;
  put(job: Job): Promise<void>;
  remove(id: number): Promise<void>;
}

/** Sorts a failed request into "try again later" or "the database said no". */
export function classify(
  error: { message?: string; code?: string; status?: number } | null | undefined,
  online = true,
): Outcome['status'] {
  if (!error) return 'sent';
  const msg = error.message ?? '';
  if (!online || /failed to fetch|fetch failed|network|load failed|timed? ?out|aborted/i.test(msg)) return 'offline';
  if (error.status === 401 || error.code === 'PGRST301' || /jwt|not authenticated|session/i.test(msg))
    return 'signed-out';
  if (error.status != null && error.status >= 500) return 'offline';
  return 'refused';
}

export function createQueue(store: Store) {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((fn) => fn());
  const running = new Map<string, Promise<FlushResult>>();

  async function sendAll(user: string, send: Sender): Promise<FlushResult> {
    const r: FlushResult = {
      sent: 0,
      refused: 0,
      waiting: 0,
      offline: false,
      signedOut: false,
      messages: [],
      results: new Map(),
    };
    for (const job of (await store.all(user)).filter((j) => !j.error)) {
      if (r.offline || r.signedOut) {
        r.waiting++;
        continue;
      }
      let out: Outcome;
      try {
        out = await send(job);
      } catch (e) {
        // fetch throws when the network is gone; anything else thrown is reported as it is
        const err = e instanceof Error ? e : new Error(String(e));
        const kind = classify(err, typeof navigator === 'undefined' || navigator.onLine);
        out =
          kind === 'refused'
            ? { status: 'refused', error: err.message }
            : { status: kind === 'signed-out' ? 'signed-out' : 'offline' };
      }
      r.results.set(job.id!, out);
      if (out.status === 'sent') {
        await store.remove(job.id!);
        r.sent++;
        if (out.message) r.messages.push(out.message);
      } else if (out.status === 'refused') {
        await store.put({ ...job, error: out.error });
        r.refused++;
      } else {
        r.waiting++;
        if (out.status === 'offline') r.offline = true;
        else r.signedOut = true;
      }
    }
    return r;
  }

  return {
    /** Everything this login has not yet sent, oldest first. */
    list: (user: string) => store.all(user),

    /** Keeps a record on this device. Call flush() after to try sending it. */
    async add<P>(job: Omit<Job<P>, 'at' | 'id'> & { at?: string }) {
      const id = await store.add({ ...job, at: job.at ?? new Date().toISOString() } as Job);
      changed();
      return id;
    },

    async remove(id: number) {
      await store.remove(id);
      changed();
    },

    /**
     * Sends what is waiting, oldest first. Stops at the first sign that the network is gone.
     * If a send is already running for this login, waits for it and then sends again, so a record just added
     * is always tried. Never sends the same record twice at once, also across tabs where the browser allows.
     */
    async flush(user: string, send: Sender): Promise<FlushResult> {
      while (running.has(user)) await running.get(user)!.catch(() => undefined);
      const go = () => sendAll(user, send);
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      // request() resolves with what go() resolves with; its types wrap it in a second Promise
      const p = locks ? (locks.request(`terravi-unsent-${user}`, go) as unknown as Promise<FlushResult>) : go();
      running.set(user, p);
      try {
        return await p;
      } finally {
        running.delete(user);
        changed();
      }
    },

    /** Calls fn whenever records are added, sent or removed. Returns the function that stops it. */
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },

    /** Lets other tabs on the same device know (for example the PC with two windows open). */
    changed,
  };
}

export type Queue = ReturnType<typeof createQueue>;

// ---------------------------------------------------------------- the stores

/** For tests and for browsers that block IndexedDB. Lost when the page closes. */
export function memoryStore(): Store {
  let next = 1;
  const rows = new Map<number, Job>();
  return {
    all: async (user) => [...rows.values()].filter((j) => j.user === user).sort((a, b) => a.id! - b.id!),
    add: async (job) => {
      const id = next++;
      rows.set(id, { ...job, id });
      return id;
    },
    put: async (job) => void rows.set(job.id!, job),
    remove: async (id) => void rows.delete(id),
  };
}

const DB = 'terravi';
const TABLE = 'unsent';

function idbStore(): Store {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opening ??= new Promise((ok, fail) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const t = req.result.createObjectStore(TABLE, { keyPath: 'id', autoIncrement: true });
        t.createIndex('user', 'user');
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => {
        opening = null;
        fail(req.error);
      };
    }));
  const run = async <T>(mode: IDBTransactionMode, work: (t: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((ok, fail) => {
      const tx = db.transaction(TABLE, mode);
      const req = work(tx.objectStore(TABLE));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  };
  return {
    all: async (user) =>
      ((await run('readonly', (t) => t.index('user').getAll(user))) as Job[]).sort((a, b) => a.id! - b.id!),
    add: async (job) => Number(await run('readwrite', (t) => t.add(job))),
    put: async (job) => void (await run('readwrite', (t) => t.put(job))),
    remove: async (id) => void (await run('readwrite', (t) => t.delete(id))),
  };
}

let shared: Queue | null = null;

/** The device's queue. Only call this in the browser. */
export function deviceQueue(): Queue {
  if (shared) return shared;
  const q = createQueue(typeof indexedDB === 'undefined' ? memoryStore() : idbStore());
  if (typeof BroadcastChannel !== 'undefined') {
    // Other tabs on the same device (the PC with two windows open) redraw their lists too.
    const channel = new BroadcastChannel('terravi-unsent');
    let fromOtherTab = false;
    channel.onmessage = () => {
      fromOtherTab = true;
      q.changed();
      fromOtherTab = false;
    };
    q.subscribe(() => {
      if (!fromOtherTab) channel.postMessage('changed');
    });
  }
  shared = q;
  return q;
}

/** Egg entries that the first version of the egg book kept in localStorage. Moved into the queue once. */
export async function moveOldEggEntries(q: Queue, user: string) {
  const key = `terravi-unsent-${user}`;
  type Old = { room_id: number; slot_id: number; date: string; eggs: number; broken: number; id?: number };
  let old: (Old & { reason?: string; label: string; error?: string })[] = [];
  try {
    old = JSON.parse(localStorage.getItem(key) ?? '[]');
  } catch {
    return;
  }
  if (!Array.isArray(old) || !old.length) return;
  for (const { label, error, ...payload } of old)
    await q.add({
      user,
      kind: 'eggs',
      label: `${label}: ${payload.eggs} eggs, ${payload.broken} broken`,
      payload,
      error,
    });
  // Removed only once they are safe in the queue. If two tabs copy them, the second copy is seen as
  // "already saved" when sent, because the figures match.
  localStorage.removeItem(key);
}
