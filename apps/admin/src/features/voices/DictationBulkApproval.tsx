import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Flex, Tag } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { dictationBulkApproval, useAuthStore } from "@/lib/auth";
import type { DictationBulkApprovalPlan } from "@/lib/dictation-bulk";
import { useVoiceTranslation } from "./i18n";

export function DictationBulkApproval({
  account,
  onApproved
}: {
  account: string;
  onApproved: () => void;
}) {
  const { t, i18n } = useVoiceTranslation();
  const client = useQueryClient();
  const [confirmation, setConfirmation] = useState<DictationBulkApprovalPlan>();
  const inFlight = useRef(false);
  const key = ["dictation-bulk-approval", account];
  const plan = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => dictationBulkApproval.read(signal),
    retry: false
  });
  const approval = useMutation({
    retry: false,
    mutationFn: (data: DictationBulkApprovalPlan) => {
      const current = useAuthStore.getState().profile;
      if (current?.id !== account || current.role !== "super_admin")
        throw new Error();
      return dictationBulkApproval.approve({
        manifest_hash: data.manifest_hash,
        max_characters: data.max_characters
      });
    },
    onSuccess: (value) => {
      client.setQueryData(key, value);
      setConfirmation(undefined);
      onApproved();
    },
    onSettled: () => {
      inFlight.current = false;
    }
  });
  const count = (value: number) => value.toLocaleString(i18n.language);
  const estimate = (value: number) => ((value * 15) / 1_000_000).toFixed(2);
  if (plan.isError)
    return (
      <Button onClick={() => void plan.refetch()}>
        {t("dictation_bulk_retry")}
      </Button>
    );
  const available = plan.data;
  if (!available) return null;
  if (available.approved)
    return <Tag color="success">{t("dictation_bulk_approved")}</Tag>;
  const data = confirmation;
  const changed = data?.manifest_hash !== available.manifest_hash;
  return (
    <>
      <Button
        disabled={approval.isPending}
        onClick={() => {
          approval.reset();
          setConfirmation(available);
        }}
      >
        {t("dictation_bulk_title")}
      </Button>
      {data && (
        <Modal
          open
          width="min(640px, calc(100vw - 32px))"
          title={t("dictation_bulk_title")}
          confirmLoading={approval.isPending}
          okButtonProps={{
            disabled: changed || approval.isPending || approval.isError
          }}
          okText={t("dictation_confirm")}
          cancelText={t("cancel")}
          onCancel={() => {
            if (!inFlight.current) setConfirmation(undefined);
          }}
          onOk={() => {
            if (inFlight.current || changed || approval.isError) return;
            inFlight.current = true;
            approval.mutate(data);
          }}
        >
          <Flex vertical gap={12}>
            <strong>
              {t("dictation_bulk_scope", {
                batches: data.batches.length,
                items: data.total
              })}
            </strong>
            <div>
              {t("dictation_bulk_quote", {
                characters: count(data.quoted_characters),
                usd: estimate(data.quoted_characters)
              })}
            </div>
            <div>
              {t("dictation_bulk_limit", {
                characters: count(data.max_characters),
                usd: estimate(data.max_characters)
              })}
            </div>
            <div>{t("dictation_rate")}</div>
            <Alert type="warning" title={t("dictation_bulk_effect")} />
            <details>
              <summary>{t("dictation_bulk_details")}</summary>
              <ul>
                {data.batches.map((batch) => (
                  <li key={batch.id}>
                    {t("dictation_bulk_row", {
                      id: batch.id,
                      items: batch.total,
                      cap: count(batch.max_characters)
                    })}
                  </li>
                ))}
              </ul>
            </details>
            {(changed || approval.isError) && (
              <Alert
                type="error"
                title={t("dictation_bulk_recheck")}
                action={
                  <Button
                    loading={plan.isFetching}
                    onClick={() => {
                      void plan.refetch().then((result) => {
                        if (!result.isSuccess || !result.data) return;
                        approval.reset();
                        setConfirmation(
                          result.data.approved ? undefined : result.data
                        );
                        if (result.data.approved) onApproved();
                      });
                    }}
                  >
                    {t("dictation_refresh")}
                  </Button>
                }
              />
            )}
          </Flex>
        </Modal>
      )}
    </>
  );
}
