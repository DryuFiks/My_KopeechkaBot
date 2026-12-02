// MKB-064: 57P01 (admin_shutdown) on an idle client means Postgres is restarting — on the server that's
// routine after Ubuntu auto-updates, and the pool reconnects by itself, so the admin isn't alerted.
const ADMIN_SHUTDOWN = "57P01";

export function poolErrorLevel(err: Error & { code?: string }): "warn" | "error" {
  return err.code === ADMIN_SHUTDOWN ? "warn" : "error";
}
