import type { IncomingMessage, ServerResponse } from 'node:http'
export function createAccountApi(directory?:string, enabled?:boolean):
  (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>
