import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Table, Empty, Tag } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMyOrg, listMembers } from "@/lib/inventory";
import { usePermissions } from "@/lib/auth";

const db = supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const SECTIONS = [
  "الرئيسية",
  "المنتجات",
  "الطلبات",
  "التجار",
  "المالية",
  "المستودع",
  "المستخدمون",
  "الدردشة",
  "الإعدادات",
];

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "المستخدمون والصلاحيات · QNAN" }] }),
  component: UsersPage,
});

function UsersPage() {
  const perm = usePermissions();
  const qc = useQueryClient();
  const org = useQuery({ queryKey: ["org"], queryFn: getMyOrg });
  const orgId = org.data?.id;
  const members = useQuery({
    queryKey: ["members", orgId],
    queryFn: () => listMembers(orgId!),
    enabled: !!orgId,
  });
  const extra = useQuery({
    queryKey: ["users-extra", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [perms, status, reqs, activity] = await Promise.all([
        db.from("section_permissions").select("*").eq("organization_id", orgId),
        db.from("member_status").select("*").eq("organization_id", orgId),
        db
          .from("institution_requests")
          .select("*")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false }),
        db
          .from("mother_activity")
          .select("*")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      return {
        perms: (perms.data ?? []) as Row[],
        status: (status.data ?? []) as Row[],
        reqs: (reqs.data ?? []) as Row[],
        activity: (activity.data ?? []) as Row[],
      };
    },
  });
  const [institution, setInstitution] = useState("");
  const run = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => {
      toast.success("تم");
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = (fn: () => Promise<void>) => run.mutate(fn);
  const allowed = (uid: string, section: string) =>
    extra.data?.perms.find((p) => p.user_id === uid && p.section === section)?.allowed ?? true;

  return (
    <Page
      title="المستخدمون والصلاحيات"
      intro="المشرف العام فقط يعطي الصلاحيات ويزيلها. المشرف المخصص حسابه باسمه وصلاحياته بشركاته فقط، بلا كلمة سر مشتركة."
    >
      <Table head={["المستخدم", "الدور", "مشرف مخصص", "الحالة", "صلاحيات الأقسام", ""]}>
        {(members.data ?? []).length === 0 && <Empty cols={6} text="لا مستخدمين" />}
        {(members.data ?? []).map((u) => {
          const st = extra.data?.status.find((x) => x.user_id === u.user_id);
          return (
            <tr key={u.user_id}>
              <td className="px-4 py-3">{u.email}</td>
              <td className="px-4 py-3">
                {(u.role as string) === "owner" || u.role === "admin" ? "مشرف عام" : u.role}
              </td>
              <td className="px-4 py-3">{st?.supervisor_email ?? "—"}</td>
              <td className="px-4 py-3">
                {st?.disabled ? <Tag tone="danger">موقوف</Tag> : <Tag tone="success">نشط</Tag>}
              </td>
              <td className="px-4 py-3">
                <div className="flex max-w-md flex-wrap gap-1">
                  {SECTIONS.map((s) => (
                    <button
                      key={s}
                      disabled={!perm.isAdmin}
                      className={`rounded-full px-2 py-0.5 text-xs ${allowed(u.user_id, s) ? "bg-success/15" : "bg-destructive/10 line-through"}`}
                      onClick={() =>
                        act(async () => {
                          const { error } = await db.from("section_permissions").upsert({
                            organization_id: orgId,
                            user_id: u.user_id,
                            section: s,
                            allowed: !allowed(u.user_id, s),
                          });
                          if (error) throw new Error(error.message);
                        })
                      }
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </td>
              <td className="px-4 py-3">
                {perm.isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      act(async () => {
                        const { error } = await db.from("member_status").upsert({
                          organization_id: orgId,
                          user_id: u.user_id,
                          disabled: !st?.disabled,
                          supervisor_email: st?.supervisor_email ?? null,
                        });
                        if (error) throw new Error(error.message);
                      })
                    }
                  >
                    {st?.disabled ? "تفعيل" : "إيقاف بلا حذف"}
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">
            طلب إضافة مؤسسة (المشرف المخصص يطلب، العام يوافق/يرفض)
          </h2>
          <div className="flex gap-2">
            <Input
              placeholder="اسم المؤسسة"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
            />
            <Button
              onClick={() =>
                act(async () => {
                  const { error } = await db
                    .from("institution_requests")
                    .insert({ organization_id: orgId, institution_name: institution });
                  if (error) throw new Error(error.message);
                  setInstitution("");
                })
              }
            >
              طلب
            </Button>
          </div>
          {(extra.data?.reqs ?? []).map((r) => (
            <div key={r.id} className="flex items-center justify-between border-b py-2 text-sm">
              <span>
                {r.institution_name} · {r.status}
              </span>
              {perm.isAdmin && r.status === "pending" && (
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    onClick={() =>
                      act(async () => {
                        await db
                          .from("institution_requests")
                          .update({ status: "approved" })
                          .eq("id", r.id);
                      })
                    }
                  >
                    موافقة
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      act(async () => {
                        await db
                          .from("institution_requests")
                          .update({ status: "rejected" })
                          .eq("id", r.id);
                      })
                    }
                  >
                    رفض
                  </Button>
                </span>
              )}
            </div>
          ))}
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">سجل النشاط</h2>
          {(extra.data?.activity ?? []).length === 0 && (
            <p className="text-sm text-muted-foreground">لا نشاط مسجل بعد</p>
          )}
          {(extra.data?.activity ?? []).map((a) => (
            <div key={a.id} className="border-b py-2 text-sm">
              {String(a.created_at).slice(0, 16)} · {a.event} · {a.detail}
            </div>
          ))}
        </Card>
      </div>
    </Page>
  );
}
