# Job queue

Location changes and resets are written to the local SQLite queue before the API returns. A separate worker claims jobs inside an immediate SQLite transaction so two workers cannot claim the same job. Transient failures are retried up to three attempts; terminal state and errors are visible in the dashboard. Device commands are revalidated against the local Mac before execution.

The queue contains device identifiers and coordinates only. It never stores account or provider credentials.
