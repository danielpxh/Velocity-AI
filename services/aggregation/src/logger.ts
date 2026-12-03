/**
 * Minimal structured logger. Writes JSON lines to stdout/stderr so logs are
 * machine-parseable downstream. Never log secrets — callers must pass only
 * safe fields.
 */

type LogLevel = "debug" | "info" | "warn" | "error";

interface LogFields {
  readonly [key: string]: unknown;
}

function emit(level: LogLevel, message: string, fields?: LogFields): void {
  const record = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(fields ?? {}),
  };
  const line = JSON.stringify(record);
  if (level === "error" || level === "warn") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  debug(message: string, fields?: LogFields): void {
    emit("debug", message, fields);
  },
  info(message: string, fields?: LogFields): void {
    emit("info", message, fields);
  },
  warn(message: string, fields?: LogFields): void {
    emit("warn", message, fields);
  },
  error(message: string, fields?: LogFields): void {
    emit("error", message, fields);
  },
};
