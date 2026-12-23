CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  username text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS account_name ON accounts(lower(username));
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS progress (
  account_id uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS exam_results (
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  paper_year smallint NOT NULL,
  deadline bigint NOT NULL,
  submitted bigint NOT NULL,
  answers jsonb NOT NULL,
  grades jsonb NOT NULL,
  objective smallint NOT NULL CHECK (objective BETWEEN 0 AND 80),
  subjective numeric(4,1) NOT NULL CHECK (subjective BETWEEN 0 AND 70),
  pending smallint NOT NULL CHECK (pending BETWEEN 0 AND 7),
  PRIMARY KEY (account_id, paper_year, deadline)
);
CREATE TABLE IF NOT EXISTS tutoring (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  question_id text NOT NULL,
  mode text NOT NULL,
  prompt text NOT NULL,
  reply text NOT NULL,
  model text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tutoring_thread ON tutoring(account_id,question_id,id DESC);
CREATE TABLE IF NOT EXISTS personal_ai (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  name text NOT NULL,
  base_url text NOT NULL,
  models text[] NOT NULL,
  vision boolean NOT NULL,
  token_field text NOT NULL CHECK (token_field IN ('max_tokens', 'max_completion_tokens')),
  credential bytea NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id,name)
);
