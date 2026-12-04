import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { hashPassword, requirePageUser, requireUser } from "@/lib/auth";
import { revokeUserSessions } from "@/lib/admin-session";
import { audit } from "@/lib/audit";
import { tr } from "@/lib/t";
import { formatDate, formDataObject } from "@/lib/utils";
import { ActionForm } from "@/components/form";
import { Badge, Card, PageHeader, Table, Td } from "@/components/ui";

const NewUser = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(200),
  role: z.enum(["admin", "staff"]),
  locale: z.string(),
});

async function addUser(fd: FormData) {
  "use server";
  const me = await requireUser("owner");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const d = NewUser.safeParse(formDataObject(fd));
  if (!d.success) redirect(`/${locale}/admin/users?error=invalid`);
  const exists = await db.query.users.findFirst({ where: eq(schema.users.email, d.data.email) });
  if (exists) redirect(`/${locale}/admin/users?error=exists`);
  await db.insert(schema.users).values({ name: d.data.name, email: d.data.email, role: d.data.role, passwordHash: await hashPassword(d.data.password) });
  audit("admin.user.created", { by: me.email, email: d.data.email, role: d.data.role });
  revalidatePath("/[locale]/admin/(panel)/users", "page");
  redirect(`/${locale}/admin/users?saved=1`);
}

async function updateUser(fd: FormData) {
  "use server";
  const me = await requireUser("owner");
  const locale = fd.get("locale") === "en" ? "en" : "ar";
  const id = String(fd.get("id"));
  if (id === me.id) redirect(`/${locale}/admin/users?error=self`);
  const patch: Partial<typeof schema.users.$inferInsert> = {};
  const role = String(fd.get("role") ?? "");
  if (role === "admin" || role === "staff") patch.role = role;
  if (fd.has("active")) patch.isActive = fd.get("active") === "1";
  const pw = String(fd.get("password") ?? "");
  if (pw) {
    if (pw.length < 8) redirect(`/${locale}/admin/users?error=invalid`);
    patch.passwordHash = await hashPassword(pw);
  }
  await db.update(schema.users).set(patch).where(eq(schema.users.id, id));
  // New password: the old one's sessions end on every device.
  if (patch.passwordHash) await revokeUserSessions(id);
  audit("admin.user.updated", { by: me.email, userId: id, role: patch.role, active: patch.isActive, passwordChanged: !!patch.passwordHash });
  revalidatePath("/[locale]/admin/(panel)/users", "page");
  redirect(`/${locale}/admin/users?saved=1`);
}

export default async function UsersPage({ params, searchParams }: PageProps<"/[locale]/admin/users">) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const me = await requirePageUser(locale, "owner");
  const t = tr(locale);
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.createdAt));
  const roles: Record<string, [string, string]> = { owner: ["مالك", "Owner"], admin: ["أدمن", "Admin"], staff: ["موظف", "Staff"] };
  const errors: Record<string, [string, string]> = {
    invalid: ["بيانات غير صحيحة (كلمة السر 8 أحرف على الأقل)", "Invalid data (password 8+ chars)"],
    exists: ["الإيميل مستخدم", "Email already used"],
    self: ["ما بتقدر تعدّل حسابك من هون", "You can't modify your own account here"],
  };

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={t("المستخدمين", "Users")}
        subtitle={t("الأدمن: كل شي إلا المستخدمين. الموظف: الطلبات والمخزن بس، وما بيشوف التكاليف والأرباح.", "Admin: everything except users. Staff: orders & stock only, no costs/profit.")}
      />
      {sp.error && errors[String(sp.error)] && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t(...errors[String(sp.error)])}</p>}
      {sp.saved && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">✓ {t("تم الحفظ", "Saved")}</p>}
      <Table head={[t("الاسم", "Name"), t("الإيميل", "Email"), t("الدور", "Role"), t("آخر دخول", "Last login"), ""]}>
        {users.map((u) => (
          <tr key={u.id} className={u.isActive ? "" : "opacity-50"}>
            <Td className="font-medium">{u.name}</Td>
            <Td>
              <span dir="ltr">{u.email}</span>
            </Td>
            <Td>
              <Badge color={u.role === "owner" ? "primary" : "gray"}>{t(...roles[u.role])}</Badge>
            </Td>
            <Td className="text-xs">{u.lastLoginAt ? formatDate(u.lastLoginAt, locale) : "—"}</Td>
            <Td>
              {u.id !== me.id && u.role !== "owner" && (
                <ActionForm action={updateUser} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={u.id} />
                  <input type="hidden" name="locale" value={locale} />
                  <select name="role" defaultValue={u.role} className="input w-24 py-1 text-xs">
                    <option value="admin">{t("أدمن", "Admin")}</option>
                    <option value="staff">{t("موظف", "Staff")}</option>
                  </select>
                  <select name="active" defaultValue={u.isActive ? "1" : "0"} className="input w-24 py-1 text-xs">
                    <option value="1">{t("فعّال", "Active")}</option>
                    <option value="0">{t("موقوف", "Disabled")}</option>
                  </select>
                  <input name="password" type="password" placeholder={t("كلمة سر جديدة", "New password")} className="input w-36 py-1 text-xs" />
                  <button className="btn-secondary px-3 py-1 text-xs">{t("حفظ", "Save")}</button>
                </ActionForm>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      <Card title={t("مستخدم جديد", "New user")}>
        <ActionForm action={addUser} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="locale" value={locale} />
          <input name="name" placeholder={t("الاسم", "Name")} required className="input" />
          <input name="email" type="email" placeholder={t("الإيميل", "Email")} required dir="ltr" className="input" />
          <input name="password" type="password" minLength={8} placeholder={t("كلمة السر", "Password")} required className="input" />
          <select name="role" className="input">
            <option value="staff">{t("موظف", "Staff")}</option>
            <option value="admin">{t("أدمن", "Admin")}</option>
          </select>
          <button className="btn-primary">{t("إضافة", "Add")}</button>
        </ActionForm>
      </Card>
    </div>
  );
}
