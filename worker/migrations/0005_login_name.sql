-- Login now takes a name as well as the passcode, so failed tries are counted per name too.
ALTER TABLE login_fails ADD COLUMN name TEXT;
CREATE INDEX IF NOT EXISTS login_fails_name_at ON login_fails (name, at);
