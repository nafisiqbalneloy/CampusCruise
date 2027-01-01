import { type ClientResponse, hc } from 'hono/client';
import type { Api } from '@/server/api';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** The API with every address, input and answer typed from the server code. */
export const api = hc<Api>('/').api;

/** Waits for an answer, and turns anything that went wrong into words for the person. */
export async function send<T>(request: Promise<ClientResponse<T>>): Promise<T> {
  let res: ClientResponse<T>;
  try { res = await request; } catch { throw new ApiError(0, 'No connection. Check your internet and try again.'); }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Something went wrong (${res.status}). Try again.`);
  return data as T;
}
