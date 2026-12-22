-- One-time repair: a cut-off peer refresh could deactivate real seed accounts. The refresh
-- now deactivates only accounts confirmed gone, so it re-checks these safely.
UPDATE tracked_accounts SET active = 1 WHERE source = 'seed';
