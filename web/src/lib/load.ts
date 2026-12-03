import { unstable_rethrow } from "next/navigation";
import { ExpectedError, NotFoundError } from "@/constants/errors";
import { logError } from "@/lib/log";

export type Loaded<T> = { data: T; error: string | null };

// The stable code the UI keys a message off; anything unexpected is "unknown".
function code(error: unknown): string {
  return error instanceof ExpectedError ? error.code : "unknown";
}

// Non-critical read: the page still renders without the data, and says so.
async function soft<T>(promise: Promise<T>, fallback: T): Promise<Loaded<T>> {
  try {
    return { data: await promise, error: null };
  } catch (error) {
    // redirect(), notFound() and "this page is dynamic" are control flow, not failures.
    unstable_rethrow(error);
    logError("[load]", error);
    return { data: fallback, error: code(error) };
  }
}

// A missing record is `null`; every other failure still throws to the error boundary.
async function optional<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}

export const load = Object.assign(soft, { optional, code });
