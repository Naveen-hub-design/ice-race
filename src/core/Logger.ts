export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: number;
  level: LogLevel;
  scope: string;
  message: string;
  data?: unknown;
}

const LOG_PRIORITY: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export class Logger {
  private level: LogLevel;
  private readonly history: LogEntry[] = [];
  private readonly maxHistory = 120;

  constructor(level: LogLevel = 'info') {
    this.level = level;
  }

  public setLevel(level: LogLevel): void {
    this.level = level;
  }

  public getHistory(): readonly LogEntry[] {
    return this.history;
  }

  public debug(scope: string, message: string, data?: unknown): void {
    this.write('debug', scope, message, data);
  }

  public info(scope: string, message: string, data?: unknown): void {
    this.write('info', scope, message, data);
  }

  public warn(scope: string, message: string, data?: unknown): void {
    this.write('warn', scope, message, data);
  }

  public error(scope: string, message: string, data?: unknown): void {
    this.write('error', scope, message, data);
  }

  private write(level: LogLevel, scope: string, message: string, data?: unknown): void {
    if (LOG_PRIORITY[level] < LOG_PRIORITY[this.level]) return;

    const entry: LogEntry = {
      timestamp: Date.now(),
      level,
      scope,
      message,
      data,
    };

    this.history.push(entry);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }

    const prefix = `[ICEBOUND:${scope}] ${message}`;
    if (level === 'error') {
      data !== undefined ? console.error(prefix, data) : console.error(prefix);
    } else if (level === 'warn') {
      data !== undefined ? console.warn(prefix, data) : console.warn(prefix);
    } else if (level === 'debug') {
      data !== undefined ? console.debug(prefix, data) : console.debug(prefix);
    } else {
      data !== undefined ? console.info(prefix, data) : console.info(prefix);
    }
  }
}
