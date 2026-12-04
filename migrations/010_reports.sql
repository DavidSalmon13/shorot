-- Content reports (the ⚑ Report control on each lobby player row, server/reports.js):
-- any player can flag another player's uploaded sticker/photo or behaviour as objectionable.
-- Required for app-store user-generated-content policies (a way to report content + the user).
-- The admin reviews them in /admin's Reports tab and can act (kick/ban) from there.

CREATE TABLE reports (
  id              BIGSERIAL PRIMARY KEY,
  reported_name   TEXT NOT NULL,                                  -- the in-game name being reported
  reported_sticker TEXT,                                          -- their sticker filename at report time, if any
  reason          TEXT,                                           -- optional free text from the reporter
  reporter_name   TEXT,                                           -- the in-game name of whoever reported
  reporter_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, -- reporter's account, if signed in
  client_id       TEXT,                                           -- reporter's device id (localStorage)
  room_code       TEXT,
  handled         BOOLEAN NOT NULL DEFAULT false,                 -- admin marked it dealt-with
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX reports_created_at_idx ON reports (created_at DESC);
