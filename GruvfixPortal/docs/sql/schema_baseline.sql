-- Baseline schema of the live portal database (Supabase gruvfix-db), dumped read-only on 2027-01-01
-- with 'supabase db dump'. Applied as-is to the TEST database (gruvfix-portal-test). The part-drawings
-- storage bucket and its policies are in 2026-09-05_add_part_master_fields.sql. See spec FR-01.




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."announcements" (
    "id" "text" NOT NULL,
    "text" "text" NOT NULL,
    "date" "text" NOT NULL,
    "type" "text" DEFAULT 'bell'::"text" NOT NULL
);


ALTER TABLE "public"."announcements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customers" (
    "name" "text" NOT NULL,
    "code" "text" NOT NULL,
    "notes" "text",
    "contact" "text",
    "gst" "text",
    "created_by" "text",
    "updated_by" "text"
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."logs" (
    "id" "text" NOT NULL,
    "date" "text" NOT NULL,
    "hour" "text",
    "customer" "text" NOT NULL,
    "part" "text" NOT NULL,
    "component" "text" NOT NULL,
    "process" "text" NOT NULL,
    "qty" integer NOT NULL,
    "machine" "text" NOT NULL,
    "status" "text" NOT NULL,
    "file" "text" DEFAULT '—'::"text",
    "locked" boolean DEFAULT false NOT NULL,
    "employee" "text",
    "shift" "text" NOT NULL,
    "time_minutes" integer,
    CONSTRAINT "logs_status_check" CHECK (("status" = ANY (ARRAY['completed'::"text", 'pending'::"text", 'rework'::"text", 'hold'::"text"])))
);


ALTER TABLE "public"."logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."machines" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "condition" "text" DEFAULT 'Good'::"text" NOT NULL,
    "years_of_use" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."machines" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."parts" (
    "part_no" "text" NOT NULL,
    "component" "text" NOT NULL,
    "customer" "text" NOT NULL,
    "process" "text" NOT NULL,
    "created_by" "text",
    "updated_by" "text",
    "material" "text",
    "thickness" "text",
    "drawing_path" "text",
    "drawing_file_name" "text"
);


ALTER TABLE "public"."parts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."schedules" (
    "id" integer NOT NULL,
    "time" "text" NOT NULL,
    "text" "text" NOT NULL
);


ALTER TABLE "public"."schedules" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."schedules_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."schedules_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."schedules_id_seq" OWNED BY "public"."schedules"."id";



CREATE TABLE IF NOT EXISTS "public"."tool_requests" (
    "id" "text" NOT NULL,
    "employee_id" "text",
    "employee_name" "text" NOT NULL,
    "customer" "text" NOT NULL,
    "tool_name" "text" NOT NULL,
    "requirements" "text",
    "status" "text" NOT NULL,
    "condition_on_close" integer,
    CONSTRAINT "tool_requests_condition_on_close_check" CHECK ((("condition_on_close" IS NULL) OR (("condition_on_close" >= 0) AND ("condition_on_close" <= 100)))),
    CONSTRAINT "tool_requests_status_check" CHECK (("status" = ANY (ARRAY['Requested'::"text", 'Pending Close'::"text", 'Closed'::"text"])))
);


ALTER TABLE "public"."tool_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tools" (
    "name" "text" NOT NULL,
    "dia" "text",
    "flute_len" "text",
    "tool_len" "text",
    "tool_dia" "text",
    "qty" integer DEFAULT 0 NOT NULL,
    "condition" integer DEFAULT 100 NOT NULL,
    CONSTRAINT "tools_condition_check" CHECK ((("condition" >= 0) AND ("condition" <= 100)))
);


ALTER TABLE "public"."tools" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "empid" "text" NOT NULL,
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "password" "text" NOT NULL,
    "role" "text" NOT NULL,
    "active" boolean DEFAULT true NOT NULL,
    CONSTRAINT "users_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'employee'::"text"])))
);


ALTER TABLE "public"."users" OWNER TO "postgres";


ALTER TABLE ONLY "public"."schedules" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."schedules_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."announcements"
    ADD CONSTRAINT "announcements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("name");



ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."machines"
    ADD CONSTRAINT "machines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."parts"
    ADD CONSTRAINT "parts_pkey" PRIMARY KEY ("part_no");



ALTER TABLE ONLY "public"."schedules"
    ADD CONSTRAINT "schedules_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tool_requests"
    ADD CONSTRAINT "tool_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tools"
    ADD CONSTRAINT "tools_pkey" PRIMARY KEY ("name");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("empid");



ALTER TABLE ONLY "public"."logs"
    ADD CONSTRAINT "logs_employee_fkey" FOREIGN KEY ("employee") REFERENCES "public"."users"("empid") ON UPDATE CASCADE ON DELETE SET NULL;



ALTER TABLE ONLY "public"."parts"
    ADD CONSTRAINT "parts_customer_fkey" FOREIGN KEY ("customer") REFERENCES "public"."customers"("name") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."tool_requests"
    ADD CONSTRAINT "tool_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("empid") ON UPDATE CASCADE ON DELETE SET NULL;



CREATE POLICY "Allow all on announcements" ON "public"."announcements" USING (true);



CREATE POLICY "Allow all on machines" ON "public"."machines" USING (true);



CREATE POLICY "Allow all on schedules" ON "public"."schedules" USING (true);



CREATE POLICY "Allow public read access on announcements" ON "public"."announcements" FOR SELECT USING (true);



CREATE POLICY "Allow public read access on machines" ON "public"."machines" FOR SELECT USING (true);



CREATE POLICY "Allow public read access on schedules" ON "public"."schedules" FOR SELECT USING (true);



CREATE POLICY "Public Delete" ON "public"."customers" FOR DELETE USING (true);



CREATE POLICY "Public Delete" ON "public"."logs" FOR DELETE USING (true);



CREATE POLICY "Public Delete" ON "public"."parts" FOR DELETE USING (true);



CREATE POLICY "Public Delete" ON "public"."tool_requests" FOR DELETE USING (true);



CREATE POLICY "Public Delete" ON "public"."tools" FOR DELETE USING (true);



CREATE POLICY "Public Delete" ON "public"."users" FOR DELETE USING (true);



CREATE POLICY "Public Insert" ON "public"."customers" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Insert" ON "public"."logs" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Insert" ON "public"."parts" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Insert" ON "public"."tool_requests" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Insert" ON "public"."tools" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Insert" ON "public"."users" FOR INSERT WITH CHECK (true);



CREATE POLICY "Public Select" ON "public"."customers" FOR SELECT USING (true);



CREATE POLICY "Public Select" ON "public"."logs" FOR SELECT USING (true);



CREATE POLICY "Public Select" ON "public"."parts" FOR SELECT USING (true);



CREATE POLICY "Public Select" ON "public"."tool_requests" FOR SELECT USING (true);



CREATE POLICY "Public Select" ON "public"."tools" FOR SELECT USING (true);



CREATE POLICY "Public Select" ON "public"."users" FOR SELECT USING (true);



CREATE POLICY "Public Update" ON "public"."customers" FOR UPDATE USING (true);



CREATE POLICY "Public Update" ON "public"."logs" FOR UPDATE USING (true);



CREATE POLICY "Public Update" ON "public"."parts" FOR UPDATE USING (true);



CREATE POLICY "Public Update" ON "public"."tool_requests" FOR UPDATE USING (true);



CREATE POLICY "Public Update" ON "public"."tools" FOR UPDATE USING (true);



CREATE POLICY "Public Update" ON "public"."users" FOR UPDATE USING (true);



ALTER TABLE "public"."announcements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."machines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."parts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."schedules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tool_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tools" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "anon";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "service_role";


















GRANT ALL ON TABLE "public"."announcements" TO "anon";
GRANT ALL ON TABLE "public"."announcements" TO "authenticated";
GRANT ALL ON TABLE "public"."announcements" TO "service_role";



GRANT ALL ON TABLE "public"."customers" TO "anon";
GRANT ALL ON TABLE "public"."customers" TO "authenticated";
GRANT ALL ON TABLE "public"."customers" TO "service_role";



GRANT ALL ON TABLE "public"."logs" TO "anon";
GRANT ALL ON TABLE "public"."logs" TO "authenticated";
GRANT ALL ON TABLE "public"."logs" TO "service_role";



GRANT ALL ON TABLE "public"."machines" TO "anon";
GRANT ALL ON TABLE "public"."machines" TO "authenticated";
GRANT ALL ON TABLE "public"."machines" TO "service_role";



GRANT ALL ON TABLE "public"."parts" TO "anon";
GRANT ALL ON TABLE "public"."parts" TO "authenticated";
GRANT ALL ON TABLE "public"."parts" TO "service_role";



GRANT ALL ON TABLE "public"."schedules" TO "anon";
GRANT ALL ON TABLE "public"."schedules" TO "authenticated";
GRANT ALL ON TABLE "public"."schedules" TO "service_role";



GRANT ALL ON SEQUENCE "public"."schedules_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."schedules_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."schedules_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."tool_requests" TO "anon";
GRANT ALL ON TABLE "public"."tool_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."tool_requests" TO "service_role";



GRANT ALL ON TABLE "public"."tools" TO "anon";
GRANT ALL ON TABLE "public"."tools" TO "authenticated";
GRANT ALL ON TABLE "public"."tools" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";



































