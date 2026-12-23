-- Company names are unique ignoring case. Prisma cannot describe an index on an expression, so it lives only here.
CREATE UNIQUE INDEX workspace_name_lower_key ON workspace (lower(name));
