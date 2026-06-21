export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export class QuotaExceededError extends Error {
  readonly remaining: number;
  readonly resetAt: string;

  constructor(resetAt: string) {
    super(`Scientist quota exhausted. Try again after ${resetAt}.`);
    this.name = "QuotaExceededError";
    this.remaining = 0;
    this.resetAt = resetAt;
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}
