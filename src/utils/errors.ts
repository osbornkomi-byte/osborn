export class OsbornError extends Error {
  public readonly code: string;

  public constructor(message: string, code = 'OSBORN_ERROR') {
    super(message);
    this.name = 'OsbornError';
    this.code = code;
  }
}
