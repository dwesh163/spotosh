/** Failures the app anticipates. Only `code` (and a user-safe `message`) crosses to the client. */
export abstract class ExpectedError extends Error {
  abstract readonly code: string;
}

export class UnauthorizedError extends ExpectedError {
  readonly code = "unauthorized";
  constructor() {
    super("User not authenticated");
    this.name = "UnauthorizedError";
  }
}

export class NotFoundError extends ExpectedError {
  readonly code = "notFound";
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

export class BadRequestError extends ExpectedError {
  readonly code = "badRequest";
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

/** A business rule said no (queue full, audio engine down...). `message` is safe to show. */
export class RuleError extends ExpectedError {
  readonly code: string;
  constructor(
    readonly rule: string,
    message: string
  ) {
    super(message);
    this.name = "RuleError";
    this.code = `rules.${rule}`;
  }
}

/** A recognised infrastructure failure. `message` stays on the server. */
export class InternalServerError extends ExpectedError {
  readonly code = "internal";
  constructor(message: string) {
    super(message);
    this.name = "InternalServerError";
  }
}
