-- Requires the existing tables and their deployed RLS policies.
-- A single statement keeps the ACL changes and checks atomic.
DO $migration$
DECLARE
  permission record;
  has_table_access boolean;
  has_column_access boolean;
BEGIN
  REVOKE ALL PRIVILEGES ON TABLE public.investment_requests FROM anon, authenticated RESTRICT;
  REVOKE ALL PRIVILEGES ON TABLE public.parcels FROM anon, authenticated RESTRICT;

  GRANT SELECT, INSERT, UPDATE ON TABLE public.investment_requests TO authenticated;
  GRANT SELECT ON TABLE public.parcels TO anon, authenticated;

  -- PostgreSQL combines direct, inherited, and PUBLIC grants. Abort on any
  -- mismatch so shared grants and role memberships can be reviewed separately.
  FOR permission IN
    SELECT target.role_name, target.table_name, operation.privilege,
           operation.privilege = ANY (target.allowed) AS expected
    FROM (VALUES
      ('anon', 'public.investment_requests', ARRAY[]::text[]),
      ('authenticated', 'public.investment_requests', ARRAY['SELECT', 'INSERT', 'UPDATE']),
      ('anon', 'public.parcels', ARRAY['SELECT']),
      ('authenticated', 'public.parcels', ARRAY['SELECT'])
    ) AS target(role_name, table_name, allowed)
    CROSS JOIN (VALUES
      ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
      ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
    ) AS operation(privilege)
    WHERE operation.privilege <> 'MAINTAIN'
       OR current_setting('server_version_num')::integer >= 170000
  LOOP
    has_table_access := has_table_privilege(
      permission.role_name, permission.table_name, permission.privilege
    );
    has_column_access := false;
    IF NOT permission.expected AND permission.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') THEN
      has_column_access := has_any_column_privilege(
        permission.role_name, permission.table_name, permission.privilege
      );
    END IF;

    IF has_table_access IS DISTINCT FROM permission.expected OR has_column_access THEN
      RAISE EXCEPTION 'Unexpected effective % on % for % (expected %, table %, any column %)',
        permission.privilege, permission.table_name, permission.role_name,
        permission.expected, has_table_access, has_column_access
        USING HINT = 'Inspect direct and inherited table and column grants, PUBLIC grants, and role ownership.';
    END IF;
  END LOOP;
END;
$migration$;
