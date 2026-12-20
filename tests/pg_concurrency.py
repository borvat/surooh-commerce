"""Independent sessions competing for the last two packs and a sync lease."""
import contextlib
import subprocess
import time

ORG = "60000000-0000-4000-8000-000000000010"
CHANNEL = "60000000-0000-4000-8000-000000000020"
CLAIM = """set request.jwt.claims to '{"role":"authenticated","sub":"60000000-0000-4000-8000-000000000001"}';"""
SETUP = CLAIM + f"""
insert into organizations(id,name,slug) values ('{ORG}','Race','race');
insert into organization_members(organization_id,user_id,role) values ('{ORG}',auth.uid(),'owner');
insert into sales_channels(id,organization_id,code,name,status,provider,is_demo)
values ('{CHANNEL}','{ORG}','T','Test','connected','bol',false);
select catalog_action('{ORG}','create','{{"name":"Last","sku":"LAST","on_hand":12,"ean":"90000007"}}');
update mother_child_offers set pieces_from_mother=6 where organization_id='{ORG}';
"""


def order(reference):
    return CLAIM + f"""
    set role authenticated;
    select create_manual_order('{ORG}', jsonb_build_object('ref','{reference}','lines',
        jsonb_build_array(jsonb_build_object('mother_id',mother_id,'child_id',id,'qty',2,'amount',4000))))
      from mother_child_offers where organization_id='{ORG}';
    """


def race(shell, env):
    cmd = [*shell, "-At"]
    opts = dict(env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    def query(sql):
        return subprocess.run([*cmd, "-c", sql], check=True, text=True, env=env,
                              stdout=subprocess.PIPE, timeout=15).stdout.strip()

    def compete(first, others):
        # Hold the first transaction open until the other backends are visibly waiting on locks.
        with contextlib.ExitStack() as stack:
            active = stack.enter_context(subprocess.Popen(cmd, stdin=subprocess.PIPE, **opts))
            active.stdin.write(f"begin; set local statement_timeout='10s'; {first}\n\\echo ready\n")
            active.stdin.flush()
            winner = active.stdout.readline().strip()
            if not winner or active.stdout.readline().strip() != "ready":
                active.stdin.close()
                raise RuntimeError(active.stderr.read())
            clients = [
                stack.enter_context(subprocess.Popen(
                    [*cmd, "-c", "set statement_timeout='15s'; set application_name='contender';" + sql],
                    **opts,
                )) for sql in others
            ]
            try:
                end = time.monotonic() + 8
                while time.monotonic() < end:
                    if int(query("select count(*) from pg_stat_activity where application_name="
                                 "'contender' and wait_event_type='Lock'")) == len(clients):
                        break
                else:
                    raise RuntimeError("No concurrent lock contention observed")
            finally:
                active.communicate("commit;\n", timeout=10)
            if active.returncode:
                raise RuntimeError("Initial transaction failed")
            results = []
            for client in clients:
                out, err = client.communicate(timeout=10)
                results.append((client.returncode, out.strip(), err))
            return winner, results

    query(SETUP)
    reserved, (retry, other) = compete(order("same"), [order("same"), order("another")])
    if retry[:2] != (0, reserved) or not other[0] or "المتاح" not in other[2]:
        raise AssertionError((reserved, retry, other))
    if query(f"select reserved, mother_available(m), (select count(*) from order_workflow "
             f"where organization_id='{ORG}') from mother_products m where organization_id='{ORG}'") != "12|0|1":
        raise AssertionError("Reservation drift or duplicate order")
    lease = f"set role service_role; select coalesce(claim_channel_sync('{CHANNEL}','cron')::text,'held');"
    run_id, (other,) = compete(lease, [lease])
    if run_id == "held" or other[:2] != (0, "held"):
        raise AssertionError("Duplicate scheduler acquired the channel")
    print("Concurrent orders, retries and scheduler leases passed.", flush=True)
