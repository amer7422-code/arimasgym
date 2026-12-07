-- Posted money records are append-only.
-- payments: receipts and refunds are never edited or deleted; a mistake is corrected by a refund
-- or a new journal entry. The application never updates these rows.
CREATE TRIGGER payments_immutable BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- cash_sessions: the only allowed change is the single close of an open session, which fills the
-- closing fields and clears open_marker. Opening data never changes, a closed session never
-- changes again, and sessions are never deleted.
CREATE OR REPLACE FUNCTION guard_cash_session_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'cash_sessions is append-only: sessions are never deleted' USING ERRCODE = '55000';
  END IF;
  IF OLD.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'cash_sessions is append-only: a closed session cannot change' USING ERRCODE = '55000';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
     OR NEW.opening_float IS DISTINCT FROM OLD.opening_float
     OR NEW.opened_by_id IS DISTINCT FROM OLD.opened_by_id
     OR NEW.opened_at IS DISTINCT FROM OLD.opened_at THEN
    RAISE EXCEPTION 'cash_sessions is append-only: opening data cannot change' USING ERRCODE = '55000';
  END IF;
  IF NEW.closed_at IS NULL
     OR NEW.closed_by_id IS NULL
     OR NEW.expected_cash IS NULL
     OR NEW.counted_cash IS NULL
     OR NEW.difference IS NULL
     OR NEW.open_marker IS NOT NULL THEN
    RAISE EXCEPTION 'cash_sessions is append-only: the only allowed change is a complete close' USING ERRCODE = '55000';
  END IF;
  IF NEW.difference <> NEW.counted_cash - NEW.expected_cash THEN
    RAISE EXCEPTION 'cash_sessions close: difference must equal counted_cash - expected_cash' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cash_sessions_guarded BEFORE UPDATE OR DELETE ON "cash_sessions"
  FOR EACH ROW EXECUTE FUNCTION guard_cash_session_change();
