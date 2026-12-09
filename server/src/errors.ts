export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message: string, code = "BAD_REQUEST") =>
  new HttpError(400, code, message);

export const unauthorized = (message = "Please rejoin this room.", code = "UNAUTHORIZED") =>
  new HttpError(401, code, message);

export const forbidden = (message = "You cannot do that.", code = "FORBIDDEN") =>
  new HttpError(403, code, message);

export const notFound = (message = "Room not found.", code = "NOT_FOUND") =>
  new HttpError(404, code, message);

export const conflict = (message: string, code = "CONFLICT") =>
  new HttpError(409, code, message);
