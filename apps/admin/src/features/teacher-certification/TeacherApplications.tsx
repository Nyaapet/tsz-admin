import { usePermission } from "@/lib/auth";
import { Result } from "@nyaapet/ui/admin/display";
import { useTeacherTranslation } from "./i18n";
import { TeacherApplicationsList } from "./TeacherApplicationsList";

export function TeacherApplicationsPage() {
  const { t } = useTeacherTranslation();
  return usePermission("teacherapply.access") ? (
    <TeacherApplicationsList />
  ) : (
    <Result status="403" title={t("no_access")} />
  );
}
