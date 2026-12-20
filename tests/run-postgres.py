"""Replay the complete schema and SQL suite on a new, socket-only test cluster."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from pg_concurrency import race

ROOT = Path(__file__).resolve().parents[1]
AUTH = """
create role authenticated;
create role anon;
create role service_role bypassrls;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$
 select nullif(current_setting('request.jwt.claims', true),'')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create function auth.role() returns text language sql stable as $$ select auth.jwt()->>'role' $$;
grant usage on schema auth,public to anon,authenticated,service_role;
"""


def local_bin():
    installed = [p for p in Path("/usr/lib/postgresql").glob("[0-9]*/bin") if (p / "initdb").is_file()]
    if installed:
        return max(installed, key=lambda p: int(p.parent.name))
    if shutil.which("pg_config"):
        return Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
    raise SystemExit("Install PostgreSQL 15+ server binaries or specify --bindir.")


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bindir", type=Path)
    parser.add_argument("--psql", type=Path)
    options = parser.parse_args()
    binaries = options.bindir or local_bin()
    psql = options.psql or binaries / "psql"
    migrations = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))
    tests = sorted((ROOT / "tests" / "sql").glob("*.sql"))
    if not migrations or not tests:
        raise SystemExit("Expected migrations and SQL test files")
    # Ignore all inherited connection settings. Do not accept a URL or use an existing cluster.
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    env["PGOPTIONS"] = "-c client_min_messages=warning -c plpgsql.check_asserts=on"

    def execute(args, **kwargs):
        subprocess.run(args, env=env, check=True, **kwargs)

    with tempfile.TemporaryDirectory(prefix="commerce-pg-", dir="/tmp") as work:
        data = Path(work) / "data"
        ctl = [binaries / "pg_ctl", "-D", data, "-w"]
        shell = [psql, "-Xq", "-h", work, "-p", "5432", "-U", "postgres", "-d", "postgres",
                 "--set", "ON_ERROR_STOP=on"]
        execute([binaries / "initdb", "-D", data, "--auth-local=trust", "--auth-host=reject",
                 "--username=postgres", "--no-locale", "-E", "UTF8"], stdout=subprocess.DEVNULL)
        with (data / "postgresql.conf").open("a") as conf:
            conf.write(f"\nlisten_addresses = ''\nunix_socket_directories = '{work}'\n")
        execute([*ctl, "-l", Path(work) / "server.log", "start"])
        try:
            execute([*shell, "-c", AUTH])
            for file in migrations:
                execute([*shell, "--single-transaction", "-f", file])
            print(f"Applied {len(migrations)} migrations.", flush=True)
            for file in tests:
                print(file.name, flush=True)
                execute([*shell, "-f", file])
            print(f"Passed {len(tests)} SQL suites.", flush=True)
            race(shell, env)
        finally:
            execute([*ctl, "-m", "fast", "stop"])


if __name__ == "__main__":
    run()
