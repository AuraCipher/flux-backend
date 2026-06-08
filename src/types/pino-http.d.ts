declare module 'pino-http' {
  import { IncomingMessage, ServerResponse } from 'http';
  import pino from 'pino';

  interface HttpLogger {
    (req: IncomingMessage, res: ServerResponse, next?: () => void): void;
    logger: pino.Logger;
  }

  interface Options {
    logger?: pino.Logger;
    autoLogging?: boolean;
    useLevel?: string;
  }

  export default function pinoHttp(opts?: Options): HttpLogger;
}
