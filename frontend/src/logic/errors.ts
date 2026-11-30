export class ApiError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } }
/** The request may not have reached the server: we cannot know whether anything was saved. */
export class NetworkError extends Error {}
