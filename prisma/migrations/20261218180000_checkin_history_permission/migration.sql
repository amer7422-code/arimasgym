-- Separate attendance-history visibility from the ability to record a check-in.
INSERT INTO "permission_catalog" ("code", "level", "kiosk_allowed")
VALUES ('checkin.history.read', 'BRANCH', false);
