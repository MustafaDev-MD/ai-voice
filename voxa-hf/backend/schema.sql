BEGIN;
CREATE TABLE IF NOT EXISTS calls (
 id uuid PRIMARY KEY, provider text NOT NULL CHECK(provider IN ('vapi','ollama','gemini')), time double precision NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 session uuid REFERENCES calls ON DELETE CASCADE NOT NULL, role text NOT NULL CHECK(role IN ('assistant','user')),
 text text NOT NULL, time double precision NOT NULL, learn boolean NOT NULL
);
CREATE INDEX IF NOT EXISTS message_session ON messages(session,id);
CREATE TABLE IF NOT EXISTS memories (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, slot text UNIQUE NOT NULL, text text NOT NULL,
 time double precision NOT NULL, source integer REFERENCES messages ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS preferences (
 id smallint PRIMARY KEY CHECK(id=1), memory boolean NOT NULL DEFAULT true
);
INSERT INTO preferences (id) VALUES(1) ON CONFLICT DO NOTHING;
COMMIT;
