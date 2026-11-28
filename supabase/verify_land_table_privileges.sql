-- Run before and after migration as a database administrator. These queries
-- inspect metadata without reading parcel or investment request rows.
BEGIN TRANSACTION READ ONLY;

-- Every matches_target value should be true after migration.
WITH targets(role_name, table_name, allowed) AS (
  VALUES
    ('anon', 'public.investment_requests', ARRAY[]::text[]),
    ('authenticated', 'public.investment_requests', ARRAY['SELECT', 'INSERT', 'UPDATE']),
    ('anon', 'public.parcels', ARRAY['SELECT']),
    ('authenticated', 'public.parcels', ARRAY['SELECT'])
), permissions AS (
  SELECT role_name, table_name, privilege, privilege = ANY (allowed) AS expected,
         CASE
           WHEN privilege <> 'MAINTAIN' OR current_setting('server_version_num')::integer >= 170000
           THEN has_table_privilege(role_name, table_name, privilege)
         END AS effective_table,
         CASE WHEN privilege IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
           THEN has_any_column_privilege(role_name, table_name, privilege)
         END AS effective_any_column
  FROM targets
  CROSS JOIN (VALUES
    ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
    ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
  ) AS operations(privilege)
)
SELECT *, effective_table = expected
          AND (expected OR NOT coalesce(effective_any_column, false)) AS matches_target
FROM permissions
WHERE effective_table IS NOT NULL
ORDER BY table_name, role_name, privilege;

-- ACL source and rollback baseline. NULL column_name denotes a table grant.
-- The last two columns flag grants immediately usable by each API role.
WITH tables AS (
  SELECT oid, relname, relowner, relacl
  FROM pg_class
  WHERE oid IN ('public.investment_requests'::regclass, 'public.parcels'::regclass)
), grants AS (
  SELECT t.relname, NULL::name AS column_name, acl.*
  FROM tables AS t
  CROSS JOIN LATERAL aclexplode(coalesce(t.relacl, acldefault('r', t.relowner))) AS acl
  UNION ALL
  SELECT t.relname, a.attname, acl.*
  FROM tables AS t
  JOIN pg_attribute AS a ON a.attrelid = t.oid
  CROSS JOIN LATERAL aclexplode(a.attacl) AS acl
  WHERE a.attnum > 0 AND NOT a.attisdropped
)
SELECT relname, column_name, pg_get_userbyid(grantor) AS grantor,
       CASE WHEN grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(grantee)::text END AS grantee,
       privilege_type, is_grantable,
       CASE WHEN grantee = 0 THEN true ELSE pg_has_role('anon', grantee, 'USAGE') END AS applies_to_anon,
       CASE WHEN grantee = 0 THEN true ELSE pg_has_role('authenticated', grantee, 'USAGE') END AS applies_to_authenticated
FROM grants
ORDER BY relname, column_name NULLS FIRST, grantee, privilege_type, grantor;

-- Compare these results before and after to confirm RLS is unchanged.
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class
WHERE oid IN ('public.investment_requests'::regclass, 'public.parcels'::regclass)
ORDER BY relname;

SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('investment_requests', 'parcels')
ORDER BY tablename, policyname;

COMMIT;
