-- must run before the schema migration that creates documents.embedding vector(N);
-- requires the pgvector/pgvector:pg18 image (stock postgres:18 lacks the extension)
CREATE EXTENSION IF NOT EXISTS vector;
