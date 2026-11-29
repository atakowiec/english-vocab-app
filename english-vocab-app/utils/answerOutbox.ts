import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApolloClient } from "@apollo/client";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { EndSessionDocument, GivenAnswerInput, SaveAnswersDocument } from "@/graphql/gql-generated";

const STORAGE_KEY = "answer-outbox";
/** Well below the server's 50 per batch and 40 per minute. */
const CHUNK_SIZE = 20;
/** The server takes answers for 24 hours after a session started; older ones can't be saved. */
const MAX_AGE_MS = 26 * 60 * 60 * 1000;

type OutboxSession = {
  answers: GivenAnswerInput[]
  /** The session was finished on the phone; end it on the server once its answers are in. */
  end: boolean
  createdAt: number
}

type Outbox = Record<string, OutboxSession>

/**
 * Answers (and session ends) waiting to reach the server. Kept on the phone, so nothing is lost
 * when the connection drops mid-session or the app is closed before they were sent.
 */
let outbox: Outbox = {};
let loaded: Promise<void> | null = null;
let flushing: Promise<FlushResult> | null = null;
const listeners = new Set<(pending: number) => void>();

/** "idle": nothing was waiting. "done": everything was sent. "offline": something still waits. */
export type FlushResult = "idle" | "done" | "offline"

function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(STORAGE_KEY)
    .then(raw => {
      const stored: Outbox = raw ? JSON.parse(raw) : {};
      // Merge: answers can be queued before loading finished.
      for (const [id, session] of Object.entries(stored)) {
        const current = outbox[id];
        outbox[id] = current
          ? { answers: [...session.answers, ...current.answers], end: session.end || current.end, createdAt: session.createdAt }
          : session;
      }
    })
    .catch(error => console.warn("Could not read saved answers:", error))
    .finally(notify);
  return loaded;
}

function persist() {
  const empty = Object.keys(outbox).length === 0;
  const write = empty ? AsyncStorage.removeItem(STORAGE_KEY) : AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(outbox));
  write.catch(error => console.warn("Could not save answers on the phone:", error));
}

function notify() {
  const pending = pendingAnswers();
  listeners.forEach(listener => listener(pending));
}

function entry(sessionId: number): OutboxSession {
  return outbox[sessionId] ??= { answers: [], end: false, createdAt: Date.now() };
}

/** Answers not on the server yet. */
export function pendingAnswers(): number {
  return Object.values(outbox).reduce((sum, session) => sum + session.answers.length, 0);
}

export function hasPending(sessionId: number): boolean {
  return (outbox[sessionId]?.answers.length ?? 0) > 0;
}

export function subscribePending(listener: (pending: number) => void): () => void {
  listeners.add(listener);
  void load();
  return () => listeners.delete(listener);
}

export function enqueueAnswer(sessionId: number, answer: GivenAnswerInput) {
  entry(sessionId).answers.push(answer);
  persist();
  notify();
  void load();
}

/** Ends the session on the server after its answers (when ending right away was not possible). */
export function enqueueEnd(sessionId: number) {
  entry(sessionId).end = true;
  persist();
  void load();
}

type Failure = "retry" | "drop"

/**
 * Network problems, rate limits and an expired login are worth retrying; anything else the server
 * rejected (an expired or unknown session, invalid answers) never will be accepted.
 */
function classify(error: unknown): Failure {
  if (!CombinedGraphQLErrors.is(error)) return "retry";
  const codes = error.errors.map(item => item.extensions?.code);
  return codes.some(code => code === "TOO_MANY_REQUESTS" || code === "UNAUTHORIZED" || code === "INTERNAL_SERVER_ERROR")
    ? "retry"
    : "drop";
}

/**
 * Sends everything that is waiting, oldest session first. Resolves "offline" when something is
 * still waiting because the server could not be reached. Concurrent calls share one run.
 */
export function flushOutbox(client: ApolloClient): Promise<FlushResult> {
  flushing ??= run(client).finally(() => {
    flushing = null;
  });
  return flushing;
}

async function run(client: ApolloClient): Promise<FlushResult> {
  await load();
  const sessions = Object.entries(outbox).sort(([, a], [, b]) => a.createdAt - b.createdAt);
  if (!sessions.length) return "idle";

  for (const [id, session] of sessions) {
    const sessionId = Number(id);
    if (Date.now() - session.createdAt > MAX_AGE_MS) {
      console.warn(`Dropping ${session.answers.length} answers of session ${sessionId}: too old for the server`);
      delete outbox[id];
      continue;
    }

    while (session.answers.length) {
      const chunk = session.answers.slice(0, CHUNK_SIZE);
      try {
        await client.mutate({ mutation: SaveAnswersDocument, variables: { sessionId, answers: chunk } });
      } catch (error) {
        if (classify(error) === "retry") {
          persist();
          notify();
          return "offline";
        }
        console.warn(`The server rejected answers of session ${sessionId}; dropping them:`, error);
      }
      // Saved (question indexes make a repeated chunk harmless) or rejected for good.
      session.answers.splice(0, chunk.length);
      persist();
      notify();
    }

    if (session.end) {
      try {
        await client.mutate({ mutation: EndSessionDocument, variables: { sessionId } });
      } catch (error) {
        if (classify(error) === "retry") {
          persist();
          return "offline";
        }
        // Already ended or unknown: nothing left to do.
      }
    }
    delete outbox[id];
    persist();
  }

  notify();
  return "done";
}
