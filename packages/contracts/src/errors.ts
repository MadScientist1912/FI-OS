export class SafeDomainError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly recoveryAction: string,
  ) {
    super(message);
    this.name = "SafeDomainError";
  }
}

